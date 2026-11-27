import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import type {
  BundleContext,
  BundleDefinition,
  FindRequest,
  IncrementRequest,
  InsertRequest,
  InteractionData,
  MessagePayload,
} from "@buildabot/sdk/v2";
import { packAndCheck } from "../scripts/bundle.js";

/**
 * Handler behaviour tests run against the real compiled `bundle.js` inside a
 * Node `vm` context (matching how the SDK tests `example-v2`), with an
 * in-memory `ctx.db` and message recorder.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let tempDir: string;
let definition: BundleDefinition;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "template-counter-test-"));
  await packAndCheck({ rootDir: repoRoot, outDir: tempDir });
  const code = await readFile(path.join(tempDir, "bundle.js"), "utf8");
  const registered: BundleDefinition[] = [];
  vm.runInNewContext(
    code,
    { defineBundle: (def: BundleDefinition) => registered.push(def) },
    { filename: "bundle.js", timeout: 2000 },
  );
  assert.equal(registered.length, 1);
  definition = registered[0]!;
});

after(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

interface ButtonJson {
  type: number;
  style: number;
  label: string;
  custom_id: string;
}

interface RowJson {
  type: number;
  components: ButtonJson[];
}

function createHarness() {
  const rows = new Map<string, number>();
  const replies: MessagePayload[] = [];
  const updates: MessagePayload[] = [];
  const dbCalls: string[] = [];

  const ctx = {
    reply: async (message: MessagePayload) => {
      replies.push(JSON.parse(JSON.stringify(message)) as MessagePayload);
    },
    update: async (message: MessagePayload) => {
      updates.push(JSON.parse(JSON.stringify(message)) as MessagePayload);
    },
    db: {
      find: async (request: FindRequest) => {
        dbCalls.push(`find:${request.table}`);
        assert.equal(request.table, "Counter");
        const guildId = String(request.where?.guildId ?? "");
        const value = rows.get(guildId);
        return value === undefined ? [] : [{ guildId, count: value }];
      },
      insert: async (request: InsertRequest) => {
        dbCalls.push(`insert:${request.table}`);
        assert.equal(request.table, "Counter");
        const row = request.row as { guildId: string; count: number };
        if (rows.has(row.guildId) && request.onConflict === "ignore") {
          return { affected: 0, insertId: null };
        }
        rows.set(row.guildId, row.count);
        return { affected: 1, insertId: null };
      },
      increment: async (request: IncrementRequest) => {
        dbCalls.push(`increment:${request.table}`);
        assert.equal(request.table, "Counter");
        assert.equal(request.column, "count");
        const guildId = String(request.where?.guildId ?? "");
        if (!rows.has(guildId)) return { affected: 0 };
        rows.set(guildId, (rows.get(guildId) ?? 0) + Number(request.by));
        return { affected: 1 };
      },
    },
  } as unknown as BundleContext;

  return { ctx, rows, replies, updates, dbCalls };
}

function interactionEvent(overrides: Partial<InteractionData> = {}): InteractionData {
  return {
    id: "interaction-1",
    guildId: "guild-1",
    channelId: "channel-1",
    locale: "en-US",
    user: { id: "user-1", username: "ada", globalName: "Ada", bot: false },
    member: { roles: [], permissions: null, nickname: null },
    commandName: "counter",
    customId: null,
    params: [],
    targetId: null,
    values: [],
    options: [],
    fields: {},
    ...overrides,
  };
}

function buttonIds(payload: MessagePayload): string[] {
  const row = payload.components?.[0] as unknown as RowJson | undefined;
  assert.ok(row && row.type === 1, "expected an action row (type 1)");
  return row.components.map(button => button.custom_id);
}

test("/counter replies with the starting count and +1 / -1 buttons", async () => {
  const { ctx, replies, dbCalls } = createHarness();
  await definition.command!.counter!(interactionEvent({ guildId: "guild-1" }), ctx);

  assert.deepEqual(dbCalls, ["find:Counter"]);
  assert.equal(replies.length, 1);
  assert.match(replies[0]!.content ?? "", /\*\*0\*\*/);
  assert.deepEqual(buttonIds(replies[0]!), ["countbtn:1", "countbtn:-1"]);

  const row = replies[0]!.components![0] as unknown as RowJson;
  assert.equal(row.components[0]!.type, 2);
  assert.equal(row.components[0]!.style, 1);
  assert.equal(row.components[0]!.label, "+1");
  assert.equal(row.components[1]!.type, 2);
  assert.equal(row.components[1]!.style, 2);
  assert.equal(row.components[1]!.label, "-1");
});

test("a click increments the declared Counter table and updates the message", async () => {
  const { ctx, rows, updates } = createHarness();
  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", customId: "countbtn:1", params: ["1"] }), ctx);
  assert.match(updates[0]!.content ?? "", /\*\*1\*\*/);
  assert.deepEqual(buttonIds(updates[0]!), ["countbtn:1", "countbtn:-1"]);

  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", customId: "countbtn:1", params: ["1"] }), ctx);
  assert.match(updates[1]!.content ?? "", /\*\*2\*\*/);
  assert.equal(rows.get("guild-1"), 2);
});

test("-1 steps down including below zero and guilds are isolated", async () => {
  const { ctx, rows, updates } = createHarness();
  rows.set("guild-1", 5);

  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", customId: "countbtn:-1", params: ["-1"] }), ctx);
  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-2", customId: "countbtn:-1", params: ["-1"] }), ctx);

  assert.match(updates[0]!.content ?? "", /\*\*4\*\*/);
  assert.match(updates[1]!.content ?? "", /\*\*-1\*\*/);
  assert.equal(rows.get("guild-1"), 4);
  assert.equal(rows.get("guild-2"), -1);
});

test("outside a guild (guildId: null) state keys fall back to dm", async () => {
  const { ctx, rows, updates } = createHarness();
  rows.set("guild-1", 7);

  await definition.button!.countbtn!(interactionEvent({ guildId: null, customId: "countbtn:1", params: ["1"] }), ctx);
  assert.match(updates[0]!.content ?? "", /\*\*1\*\*/);
  assert.equal(rows.get("dm"), 1);
  assert.equal(rows.get("guild-1"), 7);
});

test("large positive and negative steps are clamped to +/-10 and truncated", async () => {
  const { ctx, rows, updates } = createHarness();

  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["999"] }), ctx);
  assert.match(updates[0]!.content ?? "", /\*\*10\*\*/);

  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["-999"] }), ctx);
  assert.match(updates[1]!.content ?? "", /\*\*0\*\*/);

  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["3.9"] }), ctx);
  assert.match(updates[2]!.content ?? "", /\*\*3\*\*/);
  assert.equal(rows.get("guild-1"), 3);
});

test("missing, zero, or non-numeric params fall back to a +1 step", async () => {
  const { ctx, rows, updates } = createHarness();

  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: [] }), ctx);
  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["0"] }), ctx);
  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["banana"] }), ctx);

  assert.match(updates[0]!.content ?? "", /\*\*1\*\*/);
  assert.match(updates[1]!.content ?? "", /\*\*2\*\*/);
  assert.match(updates[2]!.content ?? "", /\*\*3\*\*/);
  assert.equal(rows.get("guild-1"), 3);
});

test("/counter reads back the persisted count after button clicks", async () => {
  const { ctx, replies } = createHarness();

  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["1"] }), ctx);
  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["1"] }), ctx);
  await definition.button!.countbtn!(interactionEvent({ guildId: "guild-1", params: ["1"] }), ctx);
  await definition.command!.counter!(interactionEvent({ guildId: "guild-1" }), ctx);

  assert.equal(replies.length, 1);
  assert.match(replies[0]!.content ?? "", /\*\*3\*\*/);
});

test("slash reply and button click round-trip through the colon customId grammar", async () => {
  const { ctx, replies, updates } = createHarness();
  await definition.command!.counter!(interactionEvent({ guildId: "guild-1" }), ctx);

  const [plusId, minusId] = buttonIds(replies[0]!);
  const [plusHandler, ...plusParams] = plusId!.split(":");
  const [minusHandler, ...minusParams] = minusId!.split(":");

  assert.equal(plusHandler, "countbtn");
  assert.equal(minusHandler, "countbtn");
  assert.deepEqual(plusParams, ["1"]);
  assert.deepEqual(minusParams, ["-1"]);

  await definition.button![plusHandler!]!(interactionEvent({ guildId: "guild-1", customId: plusId!, params: plusParams }), ctx);
  assert.match(updates[0]!.content ?? "", /\*\*1\*\*/);

  await definition.button![minusHandler!]!(interactionEvent({ guildId: "guild-1", customId: minusId!, params: minusParams }), ctx);
  assert.match(updates[1]!.content ?? "", /\*\*0\*\*/);
});
