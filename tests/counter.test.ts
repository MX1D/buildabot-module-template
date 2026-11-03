import test from "node:test";
import assert from "node:assert/strict";
import type { ActionRowBuilder, ButtonBuilder, ButtonInteraction, ChatInputCommandInteraction } from "discord.js";
import counterCommand from "../commands/counter.js";
import counterButton from "../buttons/countbtn.js";
import { countStore } from "../utils/counter.js";

/**
 * Handler behaviour, with lightweight interaction stubs: the handlers only
 * call reply/update, so plain objects cast to the discord.js interaction
 * types are enough to assert what the example promises.
 */

type Payload = { content: string; components: ActionRowBuilder<ButtonBuilder>[] };

const chatInput = (guildId: string) => {
  const calls: Payload[] = [];
  const interaction = {
    guildId,
    async reply(payload: Payload) { calls.push(payload); },
  };
  return { interaction: interaction as unknown as ChatInputCommandInteraction, calls };
};

const buttonClick = (guildId: string) => {
  const calls: Payload[] = [];
  const interaction = {
    guildId,
    async update(payload: Payload) { calls.push(payload); },
  };
  return { interaction: interaction as unknown as ButtonInteraction, calls };
};

const customIds = (payload: Payload): string[] =>
  payload.components[0]!.toJSON().components.map(component => (component as { custom_id?: string }).custom_id ?? "");

test("/counter replies with the starting count and +1/-1 buttons", async () => {
  countStore.clear();
  const { interaction, calls } = chatInput("guild-1");
  await counterCommand.execute(interaction);
  assert.match(calls[0]!.content, /\*\*0\*\*/);
  assert.deepEqual(customIds(calls[0]!), ["countbtn:1", "countbtn:-1"]);
});

test("a click routes through its customId params and accumulates in memory", async () => {
  countStore.clear();
  const first = buttonClick("guild-1");
  await counterButton.execute(first.interaction, ["1"]);
  assert.match(first.calls[0]!.content, /\*\*1\*\*/);
  // the updated message keeps working buttons
  assert.deepEqual(customIds(first.calls[0]!), ["countbtn:1", "countbtn:-1"]);

  const second = buttonClick("guild-1");
  await counterButton.execute(second.interaction, ["1"]);
  assert.match(second.calls[0]!.content, /\*\*2\*\*/);
  assert.equal(countStore.get("guild-1"), 2);
});

test("-1 steps down and guilds are independent", async () => {
  countStore.clear();
  countStore.set("guild-1", 5);
  const one = buttonClick("guild-1");
  await counterButton.execute(one.interaction, ["-1"]);
  const two = buttonClick("guild-2");
  await counterButton.execute(two.interaction, ["1"]);
  assert.match(one.calls[0]!.content, /\*\*4\*\*/);
  assert.match(two.calls[0]!.content, /\*\*1\*\*/);
});

test("params are clamped and garbage falls back to a +1 step", async () => {
  countStore.clear();
  let click = buttonClick("guild-1");
  await counterButton.execute(click.interaction, ["999"]); // clamped to +10
  assert.match(click.calls[0]!.content, /\*\*10\*\*/);

  countStore.clear();
  click = buttonClick("guild-1");
  await counterButton.execute(click.interaction, ["banana"]); // unparsable → +1
  assert.match(click.calls[0]!.content, /\*\*1\*\*/);

  countStore.clear();
  click = buttonClick("guild-1");
  await counterButton.execute(click.interaction, []); // missing param → +1
  assert.match(click.calls[0]!.content, /\*\*1\*\*/);
});

test("slash reply and button click round-trip through the customId grammar", async () => {
  countStore.clear();
  const { interaction: slash, calls } = chatInput("guild-1");
  await counterCommand.execute(slash);

  // Resolve the first button's customId the way the router does: key before
  // the first ":", params after it.
  const [key, param] = customIds(calls[0]!)[0]!.split(":");
  assert.equal(key, "countbtn");
  const click = buttonClick("guild-1");
  await counterButton.execute(click.interaction, [param]);
  assert.match(click.calls[0]!.content, /\*\*1\*\*/);
});
