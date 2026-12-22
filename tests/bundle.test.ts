import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { assertFeatureCoverage, type ModuleDescriptor } from "@buildbots/sdk";
import { checkUpload, UPLOAD_FILES } from "@buildbots/sdk/upload";
import type { BundleDefinition, BundleManifest } from "@buildbots/sdk/v2";
import { packAndCheck } from "../scripts/bundle.js";
import { createZip, readZip } from "../scripts/zip.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(repoRoot, "manifest.json");

async function withTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "template-bundle-test-"));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function evaluateBundle(code: string): BundleDefinition {
  const registered: BundleDefinition[] = [];
  vm.runInNewContext(
    code,
    { defineBundle: (definition: BundleDefinition) => registered.push(definition) },
    { filename: "bundle.js", timeout: 2000 },
  );
  assert.equal(registered.length, 1, "defineBundle must be called exactly once");
  return registered[0]!;
}

test("manifest.json declares counter, sdk 2, command, table, permissions, and feature", async () => {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as BundleManifest;
  assert.equal(manifest.id, "counter");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.sdk, 2);
  assert.deepEqual(
    manifest.commands?.map(command => command.name),
    ["counter"],
  );
  assert.deepEqual(manifest.permissions?.discord, ["reply"]);
  assert.ok(manifest.tables?.Counter, "Counter table is declared");
  assert.deepEqual(manifest.tables?.Counter?.primary, ["guildId"]);
  assert.equal(manifest.tables?.Counter?.columns.guildId?.type, "string");
  assert.equal(manifest.tables?.Counter?.columns.count?.type, "int");

  const features = (manifest.features ?? []) as Array<{
    key: string;
    label: string;
    default: boolean;
    commands?: string[];
  }>;
  assert.equal(features.length, 1);
  assert.equal(features[0]!.key, "counter.counting");
  assert.equal(features[0]!.default, true);
  assert.ok(features[0]!.label.length > 0);
  assert.deepEqual(features[0]!.commands, ["counter", "countbtn"]);
});

test("packAndCheck builds manifest.json, bundle.js, and counter.zip with matching hashes", async () => {
  await withTempDir(async outDir => {
    const result = await packAndCheck({ rootDir: repoRoot, outDir });
    const files = (await readdir(outDir)).sort();
    assert.deepEqual(files, ["bundle.js", "counter.zip", "manifest.json"]);
    assert.equal(result.id, "counter");
    assert.equal(result.check.ok, true, result.check.problems.join("\n"));
    assert.equal(result.check.kind, "sdk2");
    assert.equal(result.check.probed, false);
    assert.deepEqual(result.check.problems, []);
    assert.deepEqual(result.check.warnings, []);

    const zipBytes = await readFile(result.zipPath);
    assert.equal(result.zipBytes, zipBytes.byteLength);
    assert.equal(result.zipSha256, createHash("sha256").update(zipBytes).digest("hex"));
  });
});

test("built bundle.js is self-contained with no Node or host imports", async () => {
  await withTempDir(async outDir => {
    await packAndCheck({ rootDir: repoRoot, outDir });
    const code = await readFile(path.join(outDir, UPLOAD_FILES.bundle), "utf8");
    assert.doesNotMatch(code, /require\(/);
    assert.doesNotMatch(code, /^\s*(import|export)[\s{*"']/m);
    assert.doesNotMatch(code, /\bimport\s*\(/);
    assert.doesNotMatch(code, /node:/);
    assert.doesNotMatch(code, /discord\.js/);
    assert.match(code, /defineBundle\(/);
  });
});

test("built bundle.js registers counter command and countbtn button handlers", async () => {
  await withTempDir(async outDir => {
    await packAndCheck({ rootDir: repoRoot, outDir });
    const code = await readFile(path.join(outDir, UPLOAD_FILES.bundle), "utf8");
    const definition = evaluateBundle(code);
    assert.deepEqual(Object.keys(definition).sort(), ["button", "command"]);
    assert.deepEqual(Object.keys(definition.command ?? {}), ["counter"]);
    assert.deepEqual(Object.keys(definition.button ?? {}), ["countbtn"]);
    assert.equal(typeof definition.command?.counter, "function");
    assert.equal(typeof definition.button?.countbtn, "function");
  });
});

test("every registered interaction id is claimed by a feature in manifest.json", async () => {
  await withTempDir(async outDir => {
    await packAndCheck({ rootDir: repoRoot, outDir });
    const manifest = JSON.parse(await readFile(path.join(outDir, UPLOAD_FILES.manifest), "utf8")) as BundleManifest;
    const code = await readFile(path.join(outDir, UPLOAD_FILES.bundle), "utf8");
    const definition = evaluateBundle(code);

    const interactionIds = [
      ...Object.keys(definition.command ?? {}),
      ...Object.keys(definition.button ?? {}),
      ...Object.keys(definition.modal ?? {}),
      ...Object.keys(definition.select ?? {}),
    ];
    const descriptor = {
      id: manifest.id,
      features: manifest.features,
    } as unknown as ModuleDescriptor;

    assert.doesNotThrow(() => assertFeatureCoverage(descriptor, interactionIds));
    assert.throws(() => assertFeatureCoverage(descriptor, [...interactionIds, "sneaky"]));
  });
});

test("checkUpload returns the expected permission summary and permissionsHash", async () => {
  await withTempDir(async outDir => {
    const result = await packAndCheck({ rootDir: repoRoot, outDir });
    assert.equal(result.check.ok, true);
    assert.deepEqual(result.check.summary?.discord, ["reply"]);
    assert.deepEqual(result.check.summary?.http, []);
    assert.deepEqual(result.check.summary?.secrets, []);
    assert.deepEqual(result.check.summary?.commands, ["counter"]);
    assert.deepEqual(result.check.summary?.tables, [
      { name: "Counter", columns: ["count", "guildId"], freeText: ["guildId"] },
    ]);
    assert.match(result.check.permissionsHash ?? "", /^[a-f0-9]{64}$/);
  });
});

test("createZip and readZip round-trip flat archive entries faithfully", async () => {
  await withTempDir(async outDir => {
    await packAndCheck({ rootDir: repoRoot, outDir });
    const manifestBytes = new Uint8Array(await readFile(path.join(outDir, UPLOAD_FILES.manifest)));
    const bundleBytes = new Uint8Array(await readFile(path.join(outDir, UPLOAD_FILES.bundle)));

    const archive = createZip([
      { name: UPLOAD_FILES.manifest, bytes: manifestBytes },
      { name: UPLOAD_FILES.bundle, bytes: bundleBytes },
    ]);
    assert.equal(archive[0], 0x50);
    assert.equal(archive[1], 0x4b);

    const extracted = readZip(archive);
    assert.deepEqual(
      extracted.map(entry => entry.name),
      [UPLOAD_FILES.manifest, UPLOAD_FILES.bundle],
    );
    assert.deepEqual(extracted[0]!.bytes, manifestBytes);
    assert.deepEqual(extracted[1]!.bytes, bundleBytes);
  });
});

test("checkUpload rejects port-only permissions and disallowed archive files", async () => {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
  const enc = new TextEncoder();
  const code = enc.encode("defineBundle({ command: { counter() {} }, button: { countbtn() {} } });");

  const withAi = await checkUpload({
    zipBytes: 512,
    entries: [
      { name: "manifest.json", bytes: enc.encode(JSON.stringify({ ...manifest, permissions: { discord: ["reply"], ai: true } })) },
      { name: "bundle.js", bytes: code },
    ],
  });
  assert.equal(withAi.ok, false);
  assert.match(withAi.problems.join("\n"), /permissions\.ai is not available to uploaded bundles/);

  const withRender = await checkUpload({
    zipBytes: 512,
    entries: [
      { name: "manifest.json", bytes: enc.encode(JSON.stringify({ ...manifest, permissions: { discord: ["reply"], render: true } })) },
      { name: "bundle.js", bytes: code },
    ],
  });
  assert.equal(withRender.ok, false);
  assert.match(withRender.problems.join("\n"), /permissions\.render is not available to uploaded bundles/);

  const withExtraFile = await checkUpload({
    zipBytes: 512,
    entries: [
      { name: "manifest.json", bytes: enc.encode(JSON.stringify(manifest)) },
      { name: "bundle.js", bytes: code },
      { name: "src/index.ts", bytes: enc.encode("// nested") },
      { name: "extra.js", bytes: enc.encode("// extra") },
    ],
  });
  assert.equal(withExtraFile.ok, false);
  assert.match(withExtraFile.problems.join("\n"), /folders are not allowed/);
  assert.match(withExtraFile.problems.join("\n"), /"extra\.js" is not allowed/);
});
