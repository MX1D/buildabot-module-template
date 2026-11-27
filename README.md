# BuildABot module template (SDK 2)

Starter repository for building, testing, and packaging an **SDK 2 BuildABot marketplace bundle**.

Every marketplace bundle runs inside an isolated V8 sandbox on the tenant bot, with no Node APIs, no `discord.js`, no database driver, and no direct filesystem or network access. Handlers receive plain JSON data (`InteractionData`, event payloads) and talk to Discord, declared database tables, HTTP hosts, KV storage, and other modules through asynchronous `ctx.*` host methods checked against `manifest.json`.

The included example module (`counter`) shows the minimum complete SDK 2 bundle:

- one **slash command** (`/counter`) and one **button handler** (`countbtn`) serving `+1` / `-1` clicks through `:` customId params;
- a **declared database table** (`Counter`) in `manifest.json`, read and updated atomically via `ctx.db`;
- **feature coverage** (`counter.counting`) claiming every command and component handler id;
- `pnpm bundle`, which compiles `src/index.ts` with `buildabot-bundle`, packs `dist/counter.zip`, and runs `checkUpload` from `@buildabot/sdk/upload`.

## Prerequisites

- Node.js 22+ (Node 24 works)
- pnpm 11 (`corepack enable`)
- A sibling checkout of the BuildABot platform repo named **`BuildABot`** (until `@buildabot/sdk` is published to npm; see below):

```text
your-projects-dir/
├── BuildABot/                  <- platform checkout (build packages/sdk once first)
└── buildabot-module-template/  <- this repo
```

## Quickstart

```sh
pnpm install      # resolves @buildabot/sdk from ../BuildABot/packages/sdk
pnpm typecheck    # tsc --noEmit
pnpm test         # node --test via tsx (16 tests)
pnpm bundle       # builds dist/manifest.json, dist/bundle.js, dist/counter.zip and runs checkUpload
```

Upload `dist/<id>.zip` (for the example, `dist/counter.zip`) on the BuildABot Creator Dashboard when you are ready for review (`docs/submission-checklist.md`).

## Repository layout

| Path | What it is | Included in `dist/<id>.zip`? |
| --- | --- | --- |
| `manifest.json` | Bundle contract: id, version, `sdk: 2`, features, commands, tables, permissions | **yes** (normalised by `buildabot-bundle`) |
| `src/index.ts` | Bundle entry point calling `bundle(...)` (`defineBundle`) | **yes** (compiled into `bundle.js`) |
| `src/counter.ts` | Pure helper functions imported by `src/index.ts` | **yes** (bundled into `bundle.js`) |
| `scripts/` | Local packaging (`pnpm bundle`) and ZIP helper | no (development tooling) |
| `tests/` | `node:test` suites verifying the built bundle, handlers, and upload checks | no (development tooling) |
| `docs/` | Module contract, permissions/host methods reference, testing guide, submission checklist | no |
| `dist/` | Build output (`manifest.json`, `bundle.js`, `<id>.zip`), gitignored | generated |

## How to test a bundle

There is **no local Discord dev host** in this template or in `@buildabot/sdk`. The sandbox runtime (V8 isolate child process, permission enforcement, SQL table creation, and Discord bridge) lives inside the BuildABot bot host rather than the SDK package.

Instead, verify your bundle in two stages:

1. **Locally (fast, no Discord needed):**
   - `pnpm typecheck` checks your TypeScript against `@buildabot/sdk/v2` types.
   - `pnpm test` builds `bundle.js`, loads it in a Node `vm` context with a stub `defineBundle` and `ctx`, checks feature coverage, and runs `checkUpload` on the packed zip.
   - `pnpm bundle` produces `dist/<id>.zip` and runs the same `checkUpload` rules that the website runs at upload time.
2. **Live on Discord:**
   - Upload `dist/<id>.zip` to your listing in the BuildABot Creator Dashboard.
   - After staff review and approval (where the platform also runs an isolate load probe to verify every declared handler exists), install the module on a bot you own in a throwaway Discord server to test live interactions.

## The SDK dependency (placeholder)

```json
"@buildabot/sdk": "file:../BuildABot/packages/sdk"
```

`@buildabot/sdk` is not published to npm yet, so this template points at a sibling checkout of the platform repo. Before running `pnpm install` here, build the SDK once in the platform checkout (`pnpm --filter @buildabot/sdk build`).

Notes for local development with a sibling checkout:

- pnpm copies `file:` dependencies on install. After rebuilding `@buildabot/sdk` in `../BuildABot`, re-run `pnpm install` here so you typecheck and bundle against the updated SDK.
- When `@buildabot/sdk` is published to npm, switch this dependency to an exact pinned version (for example `"1.2.3"`, not `^` or `~`).

## Submitting

See `docs/submission-checklist.md`. In brief: keep `pnpm typecheck`, `pnpm test`, and `pnpm bundle` green, declare only the permissions and tables your bundle actually uses, and upload `dist/<id>.zip` through the Creator Dashboard.

## License

MIT. See [LICENSE](LICENSE). Copy this template, rename it, ship your module, and sell it if you like; the licence only asks you to keep the copyright notice in copies of the template itself.

MIT covers the template scaffolding in this repository. The `@buildabot/sdk` package you depend on is distributed with the platform and carries its own terms, and nothing here licenses the BuildABot platform or the marketplace itself.
