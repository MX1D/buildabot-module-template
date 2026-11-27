import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { checkUpload, UPLOAD_FILES, type UploadCheckResult } from "@buildabot/sdk/upload";
import { createZip, readZip } from "./zip.js";

const execFileAsync = promisify(execFile);

export interface PackResult {
  id: string;
  zipPath: string;
  zipBytes: number;
  zipSha256: string;
  check: UploadCheckResult;
}

/**
 * Build the SDK 2 bundle with `buildabot-bundle`, pack `manifest.json` and
 * `bundle.js` into `<outDir>/<id>.zip`, and verify the archive with
 * `checkUpload` (without a load probe).
 */
export async function packAndCheck(options: {
  rootDir?: string;
  entry?: string;
  manifest?: string;
  outDir?: string;
} = {}): Promise<PackResult> {
  const rootDir = path.resolve(options.rootDir ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const entry = path.resolve(rootDir, options.entry ?? "src/index.ts");
  const manifestPath = path.resolve(rootDir, options.manifest ?? "manifest.json");
  const outDir = path.resolve(rootDir, options.outDir ?? "dist");

  const binName = process.platform === "win32" ? "buildabot-bundle.cmd" : "buildabot-bundle";
  const binPath = path.join(rootDir, "node_modules", ".bin", binName);

  try {
    const { stdout, stderr } = await execFileAsync(binPath, [
      "--entry", entry,
      "--manifest", manifestPath,
      "--out", outDir,
    ], { cwd: rootDir });
    if (stdout.trim()) process.stdout.write(stdout);
    if (stderr.trim()) process.stderr.write(stderr);
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; message?: string };
    if (err.stdout?.trim()) process.stdout.write(err.stdout);
    if (err.stderr?.trim()) process.stderr.write(err.stderr);
    throw new Error(err.stderr?.trim() || err.message || "buildabot-bundle failed");
  }

  const builtManifestBytes = await readFile(path.join(outDir, UPLOAD_FILES.manifest));
  const builtBundleBytes = await readFile(path.join(outDir, UPLOAD_FILES.bundle));
  const parsedManifest = JSON.parse(builtManifestBytes.toString("utf8")) as { id: string };
  const id = parsedManifest.id;

  const zipBuffer = createZip([
    { name: UPLOAD_FILES.manifest, bytes: new Uint8Array(builtManifestBytes) },
    { name: UPLOAD_FILES.bundle, bytes: new Uint8Array(builtBundleBytes) },
  ]);

  const zipPath = path.join(outDir, `${id}.zip`);
  await writeFile(zipPath, zipBuffer);

  // Read the zip back from bytes before passing it to checkUpload so the archive itself is verified.
  const entries = readZip(zipBuffer);
  const check = await checkUpload({
    zipBytes: zipBuffer.byteLength,
    entries,
  });

  const zipSha256 = createHash("sha256").update(zipBuffer).digest("hex");
  return { id, zipPath, zipBytes: zipBuffer.byteLength, zipSha256, check };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  try {
    const result = await packAndCheck();
    for (const warning of result.check.warnings) {
      console.warn(`warning: ${warning}`);
    }
    if (!result.check.ok) {
      console.error("Upload check failed:");
      for (const problem of result.check.problems) {
        console.error(`  - ${problem}`);
      }
      process.exitCode = 1;
    } else {
      console.log(`Packed ${path.relative(process.cwd(), result.zipPath)} (${result.zipBytes} bytes, sha256 ${result.zipSha256})`);
      console.log(`Upload check passed (kind: ${result.check.kind}, permissionsHash: ${result.check.permissionsHash})`);
    }
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
