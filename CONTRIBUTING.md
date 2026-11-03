# Contributing to the module template

This is the template repo for the BuildABot marketplace modules.
It's a public example. Try to keep it clean, self-explaining, and no platform internal (no paths, no references to host source, no credentials, no names of customers).

## Bugs and improvements to the template itself

Open issue/pr. Make small focused PR's. If your PR is changing the template
and also has a change to one of the example modules it will be requested to be
split.

## Code style

- TypeScript, `strict`. The typecheck must pass with zero errors.
- 4-space indent, double quotes, trailing commas — match the existing files.
- Handler files use `satisfies <Contract>Module` (not explicit type
  annotations) so the export stays inferable for tests.
- Every new handler id goes into the descriptor's `features[].commands` **in
  the same change**, and into `tests/module.test.ts`'s `interactionIds`.

## Tests

`node:test` via tsx see `docs/testing.md`
new stuff = new tests
green `pnpm typecheck && pnpm test && pnpm devhost:check` and then PR is fine.

## What does not belong here

- Platform internals: anything under the host's source tree, control-plane
  details, deployment configuration, credentials or tokens.
- Real bot tokens or guild ids — `.env` is gitignored; keep it that way.
- Database entities of any kind (`docs/module-contract.md`).
