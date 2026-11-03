# Submission checklist

So do all the items, and then submit for review in the marketplace.

Any entry that breaks a hard rule is a no go. The reviewer will re-apply
your own checks first.

## Hard rules (automatic rejection if violated)

- [ ] **No `tables/` directory** Anywhere in the bundle. There is no versioned migration contract for 3rd party schemas. Tables in bundles are rejected at install time (`docs/module-contract.md`).
- [ ] **No secrets**: no bot tokens, no api keys, no db creds, no `env.json` (no `modules.json` either, including commented out or "example" ones that are plausible)
- [ ] **`module.ts` exists** at the bundle root and default-exports
      `defineModule({...})` with your module's `id`.
- [ ] **`id` matches the bundle directory name** (there's a stamped on attribution; and `module` field for each handler has to be the same as the id).
- [ ] **Every interaction id is claimed** in some feature's `commands` —
      `pnpm test` runs `assertFeatureCoverage` over your real handler ids.
- [ ] **Feature keys** are `"<moduleId>.<name>"`, exactly one dot, unique.
- [ ] **Slash/context handlers**: `data.name === id`.
- [ ] **No duplicate ids** within a registry.
- [ ] **No host-internal imports** — only your own files, your declared
      dependencies, and `@buildabot/sdk`.
- [ ] **Bundle limits**: max: compress and uncompressed <=50MB <br/>entry count <=2000 <br/>no symlinks <br/>no encrypted entries <br/>no abs path

## Quality bar (reviewer judgement)

- [ ] `pnpm typecheck` and `pnpm test` pass on a clean checkout.
- [ ] Compact (host caps global commands); use subcommands and components instead of commands galore.
- [ ] Handlers reply or defer within Discord's 3-second interaction window.
- [ ] The fact that outbound API calls have a rate limit. They don't blow up; they give a message to the user. gracefully fail.
- [ ] No persistence tricks (json with pinned message, smuggling channel topic...etc). Add "requesting config" (`docs/module-contract.md` -> "Request config") in submission notes if you want per-guild configs. No, don't worry about persistence.
- [ ] Error paths do not leak stack traces or internal ids to users.
- [ ] So if you deploy `events/`, you have contract `{ type: "event", id, execute }` that is exported for every event file. descriptor lists events.

## Packaging

- [ ] Zip the **bundle files only**: `module.ts`, `commands/`, `buttons/`, `modals/`, `selects/`, `events/`, `utils/` as you have them. No `devhost/`, `tests/`, `docs/`, `node_modules/`, lockfiles, `.env*`, CI config.
- [ ] the zip root has to BE module root (open zip- module root is there. there is no "one level further in" - you have `module.ts` straight on the nose)
- [ ] `package.json` inform for reviewers (name, descr, pinned `@buildabot/sdk` (precise pin, no ranges)).
- [ ] If you want guild-specific configuration, you can add requested configuration parameters (key, label, type, default) in notes of your submission.

## Before you press submit, one last time

```sh
pnpm install && pnpm typecheck && pnpm test && pnpm devhost:check
```

and a manual `pnpm dev` smoke test in a throwaway guild.
