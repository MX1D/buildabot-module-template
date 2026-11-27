# The SDK 2 module contract

This document describes what an SDK 2 BuildABot marketplace bundle may and may not do. The authoritative types live in `@buildabot/sdk/v2` and the upload checks in `@buildabot/sdk/upload`.

## Bundle format

An SDK 2 bundle compiles down to two files at the top level of a ZIP archive:

```text
counter.zip
├── manifest.json   (required: bundle contract, sdk: 2)
└── bundle.js       (required: single self-contained IIFE script calling defineBundle)
```

In your repository you author TypeScript in `src/` and `manifest.json` at the root, then run `pnpm bundle`:

```text
your-bundle/
├── manifest.json
└── src/
    └── index.ts    (calls bundle(...) from "@buildabot/sdk/v2")
```

`buildabot-bundle` bundles `src/index.ts` and everything it imports into `dist/bundle.js`, normalises and validates `manifest.json`, checks handler consistency, and rejects any import of a Node built-in, `discord.js`, `@discordjs/*`, `typeorm`, or `ioredis` (`import type` is allowed).

## Manifest fields (`manifest.json`)

Unknown keys anywhere in `manifest.json` are refused.

| Field | Required | Rules and limits |
| --- | --- | --- |
| `id` | yes | Lowercase letters, digits, and dashes, 2 to 32 characters, starting with a letter. Reserved ids (such as `platform`) are refused. Note: on upload, the platform keys a third-party bundle by its marketplace listing id for identity isolation. |
| `version` | yes | Semver `major.minor.patch`. |
| `sdk` | yes | Must be `2`. |
| `features` | required if you register handlers | Up to 64 feature descriptors (`{ key, label, default, commands?, events? }`). Each `key` must start with `"<id>."`. Every command name and component handler id must appear in a feature's `commands`, and every event listener in `features[].events`. The host refuses to load a bundle with unclaimed handlers. |
| `commands` | no | Up to 100 slash or context-menu command definitions as Discord API JSON (unique names, guild-only: `integration_types` and `contexts` may only be `[0]`, `dm_permission` only `false`). Each needs a matching `command` handler. |
| `events` | no | Up to 64 event names: a Discord/platform event (for example `messageCreate`) or another bundle's event (`<bundle-id>.<event>`). Each needs a matching `event` handler. |
| `tables` | no | Up to 32 declared tables. Names match `/^[A-Za-z][A-Za-z0-9_]{0,63}$/`, cannot contain `__`, cannot collide case-insensitively, cannot use reserved names (`SandboxKv`, `SandboxSecrets`), and `<id>__<name>` (with `-` replaced by `_`) must be at most 64 characters. |
| `permissions` | no | `{ discord?, http?, secrets? }`. See the Permissions section below. |
| `exports` | no | Map of function names to `{ params, result }` JSON Schemas (both required; write `{}` for any JSON value). Uses a strict JSON Schema subset (`type`, `properties`, `required`, `additionalProperties`, `items`, `enum`, `minimum`, `maximum`, `minLength`, `maxLength`, `maxItems`, `description`). Each needs a matching `export` handler. |
| `imports` | no | Map of `<module-id>` to up to 64 exported function names this bundle calls via `ctx.modules.call`. A bundle cannot import itself. |
| `guards` | no | Per-command bot-side checks applied before your handler runs: `permissions` (up to 16 Discord permission flag names) and `cooldown` (integer ms, `0` to `86400000`). Keys must match `commands[].name`. |
| `componentGuards` | no | Per-component cooldowns (`{ button?, select?, modal? }`, up to 32 entries per kind, `cooldown` `0` to `86400000` ms). Keys must match your registered component handler ids. |
| `schedules` | no | Up to 4 recurring host schedules (`{ everyMs }`, integer `60000` to `86400000` ms). Runs the matching `schedule` handler with no guild; overlapping ticks are skipped. |
| `timers` | no | Up to 8 unique one-shot `timer` handler names that `ctx.timers.set` may invoke. |

### Port-only manifest keys (refused on upload)

The following keys exist in the SDK types for BuildABot's own in-repo ports and are **refused for uploaded third-party bundles** by both `checkUpload` and the host:

- `permissions.ai` (host-run OpenAI chat completions and `job` handlers)
- `permissions.render` (host-run graphics template renders)
- `achievements` (grantable platform achievements)
- `placeholders` (automation placeholder resolvers)

## Storage and state

SDK 2 bundles have three supported storage mechanisms, all accessed through `ctx`:

1. **Declared tables (`manifest.json` `tables` + `ctx.db`)**: The example `counter` bundle uses this (`Counter` table). Each table declares 1 to 64 columns, a `primary` key of 1 to 8 non-`text`/non-`json` columns, and up to 16 optional `indexes`. Supported column types are `string` (VARCHAR 1..255, default 191), `text`, `int`, `bigint`, `double`, `float`, `decimal` (DECIMAL(10,2)), `boolean`, `json`, and `datetime`. Tables are created automatically with prefix `<bundle>__<Table>` in the tenant database and are never altered or dropped automatically.
2. **Private key-value store (`ctx.kv`)**: Per-bundle JSON storage for caches, cursors, or lightweight state (up to 1,000 keys per bundle, 16 KB per JSON value).
3. **Encrypted per-guild secrets (`permissions.secrets` + `ctx.secrets`)**: Encrypted API keys or tokens scoped by bundle, guild, and declared secret name.

Do not rely on module-level in-memory variables for state that must survive a bot restart or isolate recycle.

## Handlers and customId grammar

Call `bundle({...})` (which calls the isolate global `defineBundle`) once at the top level of `src/index.ts`. Supported handler groups for third-party bundles:

- `command`: slash and context-menu commands, keyed by `commands[].name`.
- `button`, `modal`, `select`: component handlers, keyed by handler id (must match `/^[A-Za-z][A-Za-z0-9_]{0,47}$/`, no `-` or `:`).
- `autocomplete`: slash command option autocomplete, keyed by command name.
- `event`: listeners for names in `manifest.json` `events`.
- `export`: functions declared in `manifest.json` `exports` (receives `{ args, caller, origin, guildId }`).
- `schedule`: recurring handlers declared in `manifest.json` `schedules`.
- `timer`: one-shot handlers declared in `manifest.json` `timers`.

Every `custom_id` you send in a component or modal must belong to your bundle: either `<handlerId>` or `<handlerId>:<param1>:<param2>...`. Everything after the first `:` arrives in `event.params`. Reserved platform prefixes (`auto:`, `errreport:`, and the custom-button prefix) are refused.

## What a bundle may and may not do

A bundle **may**:

- Answer the interaction that triggered it with plain Discord API JSON (`content`, `embeds`, action rows of buttons or selects, modals, autocomplete choices).
- Read and write its own declared tables (`ctx.db`), private KV entries (`ctx.kv`), and declared per-guild secrets (`ctx.secrets`).
- Call Discord, HTTP hosts, other modules' exports, and timers allowed by `manifest.json`.
- Emit custom events (`ctx.events.emit`) and write to the host logger (`ctx.log`).

A bundle **may not**:

- Import Node built-ins (`fs`, `net`, `http`, `child_process`, etc.) or host libraries (`discord.js`, `typeorm`, `ioredis`), or use dynamic `require()` / `import()`.
- Touch another bundle's tables, KV keys, secrets, or settings.
- Send components with a `custom_id` it does not own, or use Components V2 flags.
- Call `ctx.http.fetch` against private/local network addresses, non-HTTPS URLs, or unlisted hosts.
- Answer an interaction other than the one that started the invocation, or call host methods after an invocation ends.
- Exceed runtime sandbox limits: **32 MB** V8 heap, **250 ms** CPU time per invocation, **30 s** wall time per invocation, **50** host calls per invocation (**16** in-flight), **256 KB** max payload per crossing, **2 s** load CPU time. Repeated limit hits disable the bundle.

## Permissions reference

Every permission below is taken from `@buildabot/sdk/v2` (`DISCORD_PERMISSIONS`, `BundlePermissions`) and shown to reviewers and server owners.

### `permissions.discord`

- `reply`: Answer the interaction that started the invocation (`ctx.reply`, `defer`, `editReply`, `followUp`, `update`, `respond`, `showModal`).
- `sendMessage`: Send a message to a text channel in the invocation's guild (`ctx.discord.sendMessage`).
- `fetchChannel`: Read basic metadata for a channel in the invocation's guild (`ctx.discord.fetchChannel`).
- `fetchMessage`: Read a message from a channel in the invocation's guild (`ctx.discord.fetchMessage`).
- `fetchMember`: Read a member's roles, nickname, and permissions in the invocation's guild (`ctx.discord.fetchMember`).
- `manageRoles`: Add or remove roles on a member in the invocation's guild (`ctx.discord.addRole`, `ctx.discord.removeRole`).
- `sendDirect`: Send at most one DM per root invocation to the non-bot member the handled message, interaction, or event is about (`ctx.discord.sendDirect`).
- `sendTyping`: Show the typing indicator at most once per root invocation in the channel of the handled message or interaction (`ctx.discord.sendTyping`).

### Other permission blocks

- `permissions.http`: Up to 32 lowercase public hostnames (no scheme, port, or path, e.g. `api.example.com`) that `ctx.http.fetch` may request over HTTPS.
- `permissions.secrets`: Up to 32 secret names (identifier format) that `ctx.secrets.get` and `ctx.secrets.set` may access per guild.
- `permissions.ai`: In-repo ports only (refused for uploaded bundles); enables `ctx.ai.complete` and `job` handlers.
- `permissions.render`: In-repo ports only (refused for uploaded bundles); enables `ctx.render.catalog` and `ctx.render.start`.

## Host methods reference

Every method listed in `HOST_METHODS` in `@buildabot/sdk/v2` (`ctx.call(method, args)` or the typed `ctx.*` helpers):

### Interaction (`ctx.*` / `ctx.interaction.*`, needs `permissions.discord: ["reply"]`)

- `interaction.reply` (`ctx.reply`): Reply to the interaction that started the invocation.
- `interaction.defer` (`ctx.defer`): Defer the interaction reply (optionally ephemeral) to buy time beyond Discord's 3-second window.
- `interaction.editReply` (`ctx.editReply`): Edit the initial or deferred reply of the interaction.
- `interaction.followUp` (`ctx.followUp`): Send a follow-up message on the interaction.
- `interaction.update` (`ctx.update`): Edit the message that a button or select interaction is attached to.
- `interaction.respond` (`ctx.respond`): Return up to 25 choices for an autocomplete interaction.
- `interaction.showModal` (`ctx.showModal`): Open a modal dialog in response to an interaction.

### Discord (`ctx.discord.*`, scoped to the invocation's guild)

- `discord.sendMessage`: Send a message (or reply to a message) in a guild channel (needs `sendMessage`).
- `discord.fetchChannel`: Fetch channel metadata in the invocation's guild (needs `fetchChannel`).
- `discord.fetchMessage`: Fetch a message from a channel in the invocation's guild (needs `fetchMessage`).
- `discord.fetchMember`: Fetch a member's roles, nickname, and permissions in the invocation's guild (needs `fetchMember`).
- `discord.addRole`: Add a role to a guild member (needs `manageRoles`).
- `discord.removeRole`: Remove a role from a guild member (needs `manageRoles`).
- `discord.sendDirect`: Send a DM (at most one per root invocation, never to a bot) to the member the invocation handles (needs `sendDirect`).
- `discord.sendTyping`: Trigger the typing indicator in the handled channel, at most once per root invocation (needs `sendTyping`).

### Database (`ctx.db.*`, declared manifest tables only)

- `db.find`: Query up to 500 rows with structured `where`, `select`, `orderBy`, `limit`, and `offset`.
- `db.insert`: Insert 1 to 100 rows with optional `onConflict: "ignore" | "update"`.
- `db.update`: Update non-primary-key columns matching `where` (or `all: true`).
- `db.delete`: Delete rows matching `where` (or `all: true`).
- `db.increment`: Atomically add a positive or negative delta to a numeric non-key column, optionally guarded by `floor`.
- `db.transaction`: Run 1 to 20 insert/update/delete/increment operations atomically, rolling back if an `expect` count is not met.

### HTTP, secrets, KV, settings, UI, modules, events, timers, logging

- `http.fetch`: Make an HTTPS request to a public host listed in `permissions.http` (no redirects followed; size and timeout caps enforced).
- `secrets.get`: Read an encrypted per-guild secret listed in `permissions.secrets` (or `null` if unset).
- `secrets.set`: Store or remove (`value: null`) an encrypted per-guild secret listed in `permissions.secrets`.
- `ui.embed`: Build a shared preset embed or an owner-editable catalog embed registered under this bundle's module id.
- `ui.message`: Experimental (present in SDK types, not implemented on the host yet).
- `modules.call`: Call a schema-validated function exported by another enabled module listed in manifest `imports`.
- `modules.isEnabled`: Check whether another module is currently enabled on the bot.
- `events.emit`: Emit a custom event delivered as `<your-id>.<name>` to enabled bundles listening for it.
- `kv.get`: Read a JSON value from this bundle's private key-value store (or `null` if absent).
- `kv.set`: Write a JSON value (max 16 KB, max 1,000 keys per bundle) to this bundle's private key-value store.
- `kv.delete`: Delete a key from this bundle's private key-value store.
- `settings.get`: Read the read-only bot-level module settings saved by the bot owner on the website (`{}` when none).
- `timers.set`: Schedule a one-shot `timer` handler listed in manifest `timers` (in-memory on the bot process; does not survive restarts).
- `timers.cancel`: Cancel a pending one-shot timer by key in the current guild.
- `log.info`: Write an info-level entry to the host log.
- `log.warn`: Write a warning-level entry to the host log.
- `log.error`: Write an error-level entry to the host log.

### Port-only host methods (refused for uploaded bundles)

- `render.catalog`: In-repo ports only (`permissions.render`); list graphics templates.
- `render.start`: In-repo ports only (`permissions.render`); start a host-run graphics render.
- `ai.complete`: In-repo ports only (`permissions.ai`); start a host-run OpenAI chat completion job.

## Upload limits

Enforced by `checkUpload` (`UPLOAD_LIMITS` and `UPLOAD_FILES` in `@buildabot/sdk/upload`):

- **Allowed files (flat at the zip root; no folders, no nested paths, no duplicates):**
  - `manifest.json`: max **256 KB** (262,144 bytes)
  - `bundle.js`: max **2 MB** (2,097,152 bytes)
  - `schema.json` (optional; or standalone for a schema-only archive): max **256 KB** (262,144 bytes)
  - `README.md` (optional): max **256 KB** (262,144 bytes)
  - At most one icon (`icon.png`, `icon.jpg`, `icon.jpeg`, or `icon.webp`, optional): max **512 KB** (524,288 bytes)
- **Maximum total ZIP size:** **5 MB** (5,242,880 bytes).
- Note: `pnpm bundle` packs `manifest.json` and `bundle.js` only, matching the two files the sandbox runtime loads on the bot.
