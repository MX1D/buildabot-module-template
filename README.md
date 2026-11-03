# BuildABot module template

Here's a starting repository to create a **BuildABot marketplace module**. It's a 3rd party add-on that can be installed by any BuildABot tenant on their bots. Just clone the repo, rename your module, keep tests green, and send the bundle in for marketplace review (`docs/submission-checklist.md`).

If you look at the sample module (`counter`) you get to see the full supported
way and the minimum surface area:

- one **slash command** (`/counter`) and one **button handler** (`countbtn`) that serves every button through customId params;
- every interaction id claimed in the module descriptor's `features`. The host refuses to start a module whose registered ids are unclaimed.
- **no database tables** — third-party bundles cannot use `tables/` (see `docs/module-contract.md`), so the example keeps its state in memory and the docs explain what to do instead;
- **local dev host** where your module is run with a real discord guild (with your own bot token) and it dispatches interactions just like in production.

## Prerequisites

- Node.js 22+ (24 works)
- pnpm 11 (`corepack enable`)
- Check out the BuildABot platform repo into **`BuildABot` as a sibling directory** (note how the SDK dependency refers to it. See below.)

```
your-projects-dir/
├── BuildABot/                  ← platform checkout (only needed until the SDK is published)
└── buildabot-module-template/  ← this repo
```

## Quickstart

```sh
pnpm install          # resolves @buildabot/sdk from ../BuildABot/packages/sdk
pnpm typecheck        # tsc --noEmit
pnpm test             # node --test via tsx — 14 tests
pnpm devhost:check    # loads + validates the bundle; never connects to Discord

# To try the module live in a guild you control:
cp .env.example .env  # then fill in DISCORD_TOKEN and TEST_GUILD_ID
pnpm dev              # registers /counter to the test guild and dispatches clicks
```

On Discord you need to be using `/counter` in your test guild and then click
+1 / -1

It's just a value that will reset if the dev host restarts. That's the honest 
no tables constraint.  Not a bug.

## Repository layout

| Path | What it is | Part of the submitted bundle? |
| --- | --- | --- |
| `module.ts` | the module descriptor (`defineModule`) | **yes** |
| `commands/` | slash & context-menu handlers | **yes** |
| `buttons/`, `modals/`, `selects/` | component handlers | **yes** (dirs are optional) |
| `events/` | gateway/platform event handlers | **yes** (optional; not used by the example) |
| `utils/` | module-private helpers | **yes** (never walked for handlers) |
| `devhost/` | local development host | no — development tooling |
| `tests/` | node:test suites | no — development tooling |
| `docs/` | module contract, testing, submission checklist | no |

loader finds handlers by walking `commands/` `buttons/` `modals/` `selects/` (recursively,
`_` prefixed files are helper files and ignored, also `.d.ts` files).
object's own `type` field is used to find the registry. It is not the
directory.
`utils/` is not walked for handlers.

## The SDK dependency (placeholder — read this)

```json
"@buildabot/sdk": "file:../BuildABot/packages/sdk"
```

Local development placeholder.

We don't publish `@buildabot/sdk` to npm yet so when you do it from the template it
is finding it in a sibling checkout of the platform repo.

When we get to marketplace release, then the SDK is a published npm package
and so that's what the dependency is.

```json
"@buildabot/sdk": "1.2.3"
```

Pin to exact version, not a `^`/`~` range. Your bundle executes inside the host's process. The host's contract version is used to compile. SDK version higher than host can cause load time failures. Always compile/submit with exact sdk version specified for submission in platform release notes.

for local development with sibling checkout

* note to self...

- pnpm will *copy* the `file:` dependency on install. You must rebuild the SDK in `../BuildABot`, then run `pnpm install` again here to avoid typing against a stale copy.
- Use a temporary dependency on `"link:../BuildABot/packages/sdk"` while you are working, so the SDK is live-synced rather than copied. Don't submit it in that form — ship the `file:` dependency.
- `dist/` from SDK is compiled from sources (`pnpm build` in `packages/sdk`). It requires this initial compile in new platform checkout before `pnpm install` from this repo can use it.

## Local dev host

`pnpm dev` creates a discord.js client with your token. Adds the commands from this repo to `TEST_GUILD_ID` (Guild scope for immediate edits).

Pushes interactions through like the platform router. By command name for commands and the customId grammar (`key:param:param` - see `devhost/router.ts`, mirror platform's order of resolution. Pinned by `tests/devhost-router.test.ts`) for components.

It's a convenience for development, **not** a mini-BuildABot. It does **not** replicate:

- **feature gating** — feature toggles and the disabled-feature replies;
- **guards** — `permissions`, `requiredRoles` and `cooldown` are parsed by the
  contract but ignored here;
- **the error pipeline** — handler errors are logged, not captured into error
  reports with reference ids;
- **command catalog tiering and the global command cap** — only your module's
  commands are registered, guild-scoped;
- **module enablement / entitlements** — the dev host always loads the bundle
  in this repo;
- **the platform event bus and capabilities** (economy, achievements, ...), nothing with a basic discord.js client. `events/ready.ts` handles without a platform object.
- **any persistence or config surface** — there is no database and no
  module-config API.

I would guess that if it works in dev host, but must differ from prod (esp.
feature gating), then yeah that's fine. Prod promises reside in host, not your
module.

## Submitting

See `docs/submission-checklist.md`.  In brief:  passes tests green.  no 
`tables/`.  all interaction ids claimed.  zip up the bundle files 
(`module.ts` + dirs for handlers + `utils/`) not the dev tools.  submit through 
marketplace publisher dash board.

## License

MIT — see [LICENSE](LICENSE). Copy this template, rename it, ship your module, sell it if you like; the
licence only asks you to keep the copyright notice in copies of the template itself.

MIT covers the template scaffolding in this repository. The `@buildabot/sdk` package you depend on
is distributed with the platform and carries its own terms, and nothing here licenses the BuildABot
platform or the marketplace itself.
