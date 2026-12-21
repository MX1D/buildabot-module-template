# Contributing to the module template

This is the public starter template for SDK 2 BuildABot marketplace bundles. Keep it clean, self-explaining, and free of platform internals (no host source paths, no credentials, no customer names).

## Bugs and improvements to the template itself

Open an issue or pull request. Keep PRs small and focused. If a PR changes both the template scaffolding and the example module, split them.

## Code style

- TypeScript with `strict: true`. `pnpm typecheck` must pass with zero errors.
- 2-space indent, double quotes, trailing commas.
- Keep `src/` free of Node built-ins and host packages (`discord.js`, `typeorm`, `ioredis`). Type-only imports (`import type`) are fine.
- Every command and component handler id registered in `src/index.ts` must be claimed in `manifest.json` under `features[].commands`, and every event listener under `features[].events`.

## Tests

Tests use `node:test` via `tsx` (see `docs/testing.md`). Add tests for any new behaviour. Before opening a PR, verify:

```sh
pnpm typecheck && pnpm test && pnpm bundle
```

CI runs the same three commands after `pnpm install --frozen-lockfile`, so commit `pnpm-lock.yaml` whenever a dependency changes.

## The SDK

`@buildabot/sdk` comes from npm. A change the template needs in the SDK itself (types, `buildabot-bundle`, `checkUpload`) is not made here: report it in an issue, and the template moves to the new SDK version once it is published.

## What does not belong here

- Platform internals: host source code, control-plane details, deployment configuration, credentials, or tokens.
- Real bot tokens, guild ids, or `.env` files (`.env` is gitignored).
- Legacy v1 module files (`module.ts`, `commands/`, `buttons/`, `tables/`).
