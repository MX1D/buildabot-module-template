# Testing your SDK 2 bundle

This template uses the built-in Node test runner (`node:test`) via `tsx` so tests execute TypeScript directly with zero extra test frameworks.

```sh
pnpm typecheck    # tsc --noEmit across src/, scripts/, and tests/
pnpm test         # tsx --test tests/*.test.ts
pnpm bundle       # builds dist/manifest.json, dist/bundle.js, dist/<id>.zip and runs checkUpload
```

## The two test suites

| File | Asserts |
| --- | --- |
| `tests/bundle.test.ts` | `manifest.json` shape and fields, `buildabot-bundle` output (`manifest.json` + `bundle.js`), self-contained `bundle.js` (no Node or host imports), handler registration via `defineBundle`, `assertFeatureCoverage` over real registered handler ids, ZIP round-trip, `checkUpload` pass + permission summary/hash, and `checkUpload` rejection of port-only permissions and disallowed files |
| `tests/counter.test.ts` | `/counter` and `countbtn` handler behaviour run against the compiled `bundle.js` in a Node `vm` context: starting count, button JSON, `ctx.db` inserts/increments, guild isolation, DM fallback, param clamping/fallback, persisted reads, and a slash-to-button colon customId round-trip |

## Testing pattern for SDK 2 bundles

Follow the same pattern the SDK uses to test `example-v2`:

1. Build `bundle.js` into a temporary directory (`packAndCheck({ outDir })`).
2. Evaluate `bundle.js` in `vm.runInNewContext(code, { defineBundle })` to capture the real registered `BundleDefinition`.
3. Invoke handlers with plain `InteractionData` objects and an in-memory stub `BundleContext` (`ctx.db`, `ctx.reply`, `ctx.update`, etc.).

Because handlers only receive plain data and call async methods on `ctx`, there is no `discord.js` to mock, no token, and no network needed. Tests run in CI in a couple of seconds.

Keep the `assertFeatureCoverage` test in `tests/bundle.test.ts` up to date whenever you add or rename a command or component handler: the platform host runs the exact same check when loading your bundle and refuses to load unclaimed handlers.

## Live testing on Discord

`@buildbots/sdk` does not ship a local sandbox runtime or Discord dev host. Once `pnpm typecheck`, `pnpm test`, and `pnpm bundle` are green:

1. Upload `dist/<id>.zip` to your listing in the BuildABot Creator Dashboard.
2. Wait for staff review and approval (which also runs the platform's isolate load probe on `bundle.js`).
3. Install the approved release on a bot you own in a throwaway Discord server to verify end-to-end interactions on Discord. Never test unverified changes in a production or customer server.
