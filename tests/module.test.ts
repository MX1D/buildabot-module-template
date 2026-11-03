import test from "node:test";
import assert from "node:assert/strict";
import { assertFeatureCoverage } from "@buildabot/sdk";
import descriptor from "../module.js";
import counterCommand from "../commands/counter.js";
import counterButton from "../buttons/countbtn.js";

/**
 * Descriptor validity: importing module.ts already ran defineModule's
 * validation (it throws on a malformed descriptor), and these tests pin the
 * claiming rules the host additionally enforces at boot.
 */

const interactionIds = [counterCommand.id, counterButton.id];

test("the descriptor declares the module and its feature", () => {
  assert.equal(descriptor.id, "counter");
  const features = descriptor.features ?? [];
  assert.ok(features.length > 0, "at least one feature is declared");
  const feature = features.find(candidate => candidate.key === "counter.counting");
  assert.ok(feature, "feature counter.counting exists");
  assert.equal(feature!.default, true);
  assert.ok(typeof feature!.label === "string" && feature!.label.length > 0);
});

test("every registered interaction id is claimed by a feature", () => {
  // The exact boot-time assertion the host runs. If you add a handler file
  // and forget to claim its id in module.ts, THIS is the test that fails
  // first — fix it by adding the id to the feature's `commands`.
  assert.doesNotThrow(() => assertFeatureCoverage(descriptor, interactionIds));
});

test("an unclaimed interaction id fails the coverage assertion", () => {
  assert.throws(() => assertFeatureCoverage(descriptor, [...interactionIds, "sneaky"]));
});

test("handler ids are unique across registries and shapes are contract-valid", () => {
  assert.equal(new Set(interactionIds).size, interactionIds.length, "no duplicate ids");
  assert.equal(counterCommand.type, "slash");
  assert.equal(counterCommand.data.name, counterCommand.id, "slash data.name must equal id (host loader rule)");
  assert.equal(counterButton.type, "button");
  assert.equal(typeof counterCommand.execute, "function");
  assert.equal(typeof counterButton.execute, "function");
});
