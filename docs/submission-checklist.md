# Submission checklist

Complete every item before uploading `dist/<id>.zip` on the BuildABot Creator Dashboard.

## How review and approval work

1. **At upload (website):** The upload endpoint validates your ZIP with `checkUpload` (archive shape, file allowlist, size limits, `manifest.json` schema, port-only key refusal, and `bundle.js` script syntax) and gives immediate feedback.
2. **At approval (bot):** The platform re-runs `checkUpload` with an **isolate load probe** (16 MB heap, 1 s CPU, empty environment) to verify that `bundle.js` calls `defineBundle()` and registers every handler declared in `manifest.json`. The approved ZIP's SHA-256 is pinned and checked again at tenant sync and install.
3. **What the reviewer sees:** From the stored manifest, the reviewer sees your requested Discord permissions in plain words, HTTP hostnames, secret names, declared tables and columns (including free-text columns), module imports and exports, events, commands, schedules, timers, a diff against the previous approved version's manifest, and the single-file `bundle.js` source.
4. **What the bot owner sees and update consent:** Bot owners see the same permission summary on the module page and before install. **An update that adds any permission (Discord permission, HTTP host, secret, import, event, table, or column) is never auto-approved**: it requires staff review, and once approved it is not rolled out to existing installs until each bot owner explicitly accepts the new permissions (their bot stays on its currently pinned version until they accept).

## Hard rules (automatic rejection if violated)

- [ ] **SDK 2 zip shape only:** Flat ZIP with `manifest.json` and `bundle.js` at the root (optionally `schema.json`, `README.md`, and at most one icon). No folders, no `node_modules`, no extra `.js` files, no duplicate entries.
- [ ] **Within upload size limits:** ZIP <= 5 MB, `bundle.js` <= 2 MB, `manifest.json` <= 256 KB, optional `schema.json` / `README.md` <= 256 KB, optional icon <= 512 KB.
- [ ] **Valid `manifest.json`:** `sdk: 2`, valid `id` (not reserved like `platform`), semver `version`, no unknown keys.
- [ ] **No port-only permissions or keys:** No `permissions.ai`, `permissions.render`, `achievements`, or `placeholders`.
- [ ] **Full feature coverage:** Every command name and component handler id is listed under `features[].commands`, and every event listener under `features[].events`.
- [ ] **Declared handlers match `bundle.js`:** `bundle.js` calls `defineBundle()` once and implements every command, event, export, schedule, timer, and component guard declared in `manifest.json`.
- [ ] **Self-contained bundle:** No Node built-in imports, no `discord.js` / `typeorm` / `ioredis`, no dynamic `require()` or `import()`.
- [ ] **No hardcoded secrets:** No bot tokens, API keys, database credentials, or `.env` files anywhere in the bundle.

## Quality bar (reviewer judgement)

- [ ] `pnpm typecheck`, `pnpm test`, and `pnpm bundle` pass cleanly.
- [ ] Minimal permissions: only request the `permissions.discord`, `permissions.http`, and `permissions.secrets` entries your handlers actually use.
- [ ] Compact command surface: prefer subcommands and buttons/selects over registering many top-level commands.
- [ ] Interaction responsiveness: call `ctx.reply`, `ctx.update`, or `ctx.defer` within Discord's 3-second interaction window.
- [ ] Safe persistence: store state that matters in declared `tables` (`ctx.db`) or `ctx.kv`, not only in module-level memory.
- [ ] Resilient error handling: handle `ctx.http.fetch` failures and rate limits gracefully without leaking internal details to users.
- [ ] Accurate changelog: document any new permissions, tables, or columns clearly in your version's changelog notes.

## Before you upload, run one last check

```sh
pnpm install && pnpm typecheck && pnpm test && pnpm bundle
```

Then upload `dist/<id>.zip` through the Creator Dashboard.
