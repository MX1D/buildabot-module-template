import test from "node:test";
import assert from "node:assert/strict";
import type { ButtonModule } from "@buildabot/sdk";
import { createRegistry, route } from "../devhost/router.js";
import counterButton from "../buttons/countbtn.js";

/**
 * The dev host's router mirror, pinned to the same resolution order as the
 * platform router: whole id first, then the dash grammar (one opaque param),
 * then the colon grammar (split params).
 */

const registryWithCounter = () => {
  const registry = createRegistry();
  registry.button.set(counterButton.id, counterButton);
  return registry;
};

test("a whole-id match carries no params", () => {
  assert.deepEqual(route(registryWithCounter(), "button", "countbtn"), { key: "countbtn", params: [] });
});

test("an exact id is never shadowed by a prefix key", () => {
  const registry = registryWithCounter();
  registry.button.set("countbtn:1", counterButton as ButtonModule);
  assert.deepEqual(route(registry, "button", "countbtn:1"), { key: "countbtn:1", params: [] });
});

test("the colon grammar splits each segment into its own param", () => {
  assert.deepEqual(route(registryWithCounter(), "button", "countbtn:1:-1"), { key: "countbtn", params: ["1", "-1"] });
});

test("the dash grammar passes the remainder as ONE opaque param", () => {
  assert.deepEqual(route(registryWithCounter(), "button", "countbtn-abc:def"), { key: "countbtn", params: ["abc:def"] });
});

test("unknown ids resolve to null (a dispatch miss, not an error)", () => {
  assert.equal(route(registryWithCounter(), "button", "nope:1"), null);
  assert.equal(route(registryWithCounter(), "button", "countbtnish:1"), null);
});
