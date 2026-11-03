# The module contract

What a buildabot marketplace module can or can't do. Normative source is `@buildabot/sdk` package (`defineModule` `assertFeatureCoverage` and `SlashModule` `ContextModule` `ButtonModule` `ModalModule` `SelectModule` `EventModule` handler interfaces). This is a restatement of the review passing rules you are going to bump into in order.

## Bundle layout

```
your-module/
├── module.ts          ← REQUIRED: the descriptor (defineModule)
├── commands/          ← slash & context-menu handlers (one default export per file)
├── buttons/           ← button handlers
├── modals/            ← modal-submit handlers
├── selects/           ← select-menu handlers
├── events/            ← event handlers ({ type: "event", id, execute })
└── utils/             ← private helpers (never walked for handlers)
```

- Directories other than `module.ts` are optional; include only what you use.
- Walk directories **recursively** to handler directories. Skip helpers files (start with `_`) Skip `.d.ts` files. Use `utils/` for shared code.
- **Never ship `tables/`** — see below.
- **Never ship secrets**: no `env.json`, no `modules.json`, no Discord tokens, no db creds, no API keys (in code/comments) Bundles checked, failures dismissed.
- Bundle size limits: 50 MB compressed and uncompressed, at most 2000 entries,
  no symlinks, no encrypted entries.

## The descriptor (`module.ts`)

```ts
import { defineModule } from "@buildabot/sdk";

export default defineModule({
  id: "counter",
  features: [
    { key: "counter.counting", label: "Guild counter", default: true, commands: ["counter", "countbtn"] },
  ],
});
```

The `defineModule` rule set (will be thrown on violation):

Rules it imposes:

- `id` has to be a non-empty string. It should match the name of the directory that contains your bundle. The host uses that directory to identify the attribution of the handler stamp.
- All the `key` features must be `"<moduleId>.<name>"` exactly 1 dot and keys must be unique in descriptor.
- Every feature needs a non-empty string `label` and a boolean `default`.
- QQLCQ`provides` / QQLCQ`consumes` - Declare capability wiring (eg, `provides: ["economy"]`). Optional QQLCQ`events` - Declare platform events to listen for. Module. Optional

### Claiming interactions — the rule reviewers check first

`features[].commands` needs to enumerate **ALL** the ids of interactions your module is 
registering (these are the slash/context-menu command names **as well 
as** the button/modal/select handler ids) (the registry keys, not the 
plain customIds). This is executed by the host at boot:

```ts
assertFeatureCoverage(descriptor, registeredInteractionIds);
```

and **won't even run** if there is no claimed id for any of the registered
ids.

your descriptor makes up the dispatch index, and if there's any unclaimed id
then it'd run without any feature gate.  the platform falls over (closed) if
that happens... so should your tests (`tests/module.test.ts`).

`features: []` (gating claims, does no gating) descriptor is a mistake.

`features` absent altogether (in the descriptor) means don't gate at all.
(for operator-only modules -- any third-party submissions need to declare features.)

(`features[].events`, optional) defines that an event has a name, which
is associated with the feature. It controls access to the
event handlers just as `commands` controls access to interactions.

## Handler files

All handler files export default a primitive object that implements one of the contract interfaces.

```ts
import { SlashCommandBuilder } from "discord.js";
import type { SlashModule } from "@buildabot/sdk";

export default {
  type: "slash",
  id: "counter",          // dispatch key; must equal data.name for slash/context
  module: "counter",      // REQUIRED by the type, but OVERWRITTEN by the host
  cooldown: 0,            // milliseconds, per user
  permissions: [],        // Discord permission strings the invoker must hold
  requiredRoles: [],      // [{ role: "<id or name>", explicit?: boolean }]
  data: new SlashCommandBuilder()...,
  execute: async interaction => { ... },
} satisfies SlashModule;
```

- Your directory name gets `module` stamped in when you load it, never a value coming from your bundle. So keep it == module id anyway.
- `slash`/`context` `data.name` **MUST EQUAL** `id`. Or the loader will choke. No `data` exists for component handlers.
- Component handlers receive `(interaction, params)`; see the customId grammar
  below.
- You need to make sure id's are unique per registry (cannot use the same id for two buttons, but could use same id for a button and select since they go into different registries).

### The customId grammar

Let's define customId.component. It returns some handler:

It goes into frozen order.

A component's customId is frozenly mapped to some handler.

1. **whole id** matches a registered key → no params;
2. part before first **`-`** matches -> rest is passed as **one opaque param**;
3. the part before the first **`:``** matches → every further `:`-separated
   segment is passed as its own param.

Note that a whole-id match will always take precedence, so it's not possible to shadow exact id with a prefix key.
Commands use exact command name as dispatch (no customId, no params).
Unknown ids are silently discarded (no error on a miss of dispatch).

Use only **one** grammar per handler id. Don't use `-` in colon grammar ids.

For `countbtn:1`, colon grammar will be used (params `["1"]`), but if there's a dash in the prefix (ex: `my-btn:1`) then dash grammar will be used first and will give you your handler `["btn:1"]` as one string.
The example here of this template use only colon grammar.

## Events

`events/<name>.ts` default-exports `{ type: "event", id, once?, execute }`
discord.js's gateway events (`"ready"`, `"messageCreate"`, ...) are typed checked inline.
Platform events (`"levelUp"`, `"memberJoin"`, ... closed list from SDK's `PLATFORM_EVENT_NAMES`) are evented with typed payload. specify them in the descriptor's `events` array.

NB - platform events/features exist only in real host.  local dev host
just attaches gateway events raw.  There is no way to emit platform-bus
events (see README)

Every fact/number/unit/date/name/quotation should be kept.

## What a module may NOT do

### No database tables

Bundles from third parties **may not contain a `tables/` directory**. The host
will reject bundles that try to include it at install time. Third party
schemas don't have a versioned migration contract so having an unversioned
entity will cause your tenant db to be corrupt as soon as your module is
updated.

What this means in practice:

- Yes, because that state is stored in memory (like the counter in this template) and it gets wiped out when the bot restarts. That's what we currently consider the way to do module state.
- For persistent state, stick it in an **external service** that *you* control, and hit it via HTTPS in your handlers.
- You don't have a KV/config store for your modules individually. Check the next section :) So there isn't a module specific KV/config store for 3rd party modules yet.

No, this is an intentional platform limitation.  We will be removing it via a
versioned migration contract.  Don't attempt to sneak entities in through
dynamic imports; it is reviewed and the platform rejects the install time on
content basis rather than name basis.

### No configuration surface (yet) — how to request config

For third party modules, there is zero self-service configuration. 
Basically no way to register settings pages or per-guild options or 
environment variables.  The module config is platform curated.

If you have settings that you want on a per-guild basis (e.g. a channel to post in, a role to mention, ...), **ask for it in your submission**. Provide the description for each setting (key, label, type, default) in your submission notes. If it makes sense to add it to the shared config UX the marketplace team will add the setting descriptor on the platform side and your module will be able to read it after approval. Don't bother with some workaround storage (message pinned json, smuggle in channel topic, ...) as we will block them on review.

### Other hard rules

- Don't spawn processes. Don't write to filesystem outside your bundle dir. Don't `require`/`import` host internals (`apps/*`, CP clients, db connections). Your module is sandboxed-by-convention inside the tenant-bot's process. Anything you import needs to be specified on your `package.json` or come from the SDK.
- No tokens, no credentials, not even "example" ones. Secrets get flagged on review. No tokens, no credentials (of any kind).
- No global command spam: commands take up a slot in the host's command catalog. (Hard global limit.) Send your module's commands, not one command per sub-feature. (Subcommands, buttons etc. are preferred.) (Hence the example having one command and one button handler.)
- Handlers must answer interactions within Discord's 3-second window: reply or
  defer early, then edit.
- Gate the outbound API calls. Have a handler which is banging on some 3rd party API? It brings the whole reputation of the bot down with it. Rate-limit, etc.
