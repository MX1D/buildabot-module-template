# Testing your module

Uses the standard Node test runner (with `tsx`) to run TypeScript directly (just like the test suites in the platform).

The template:

```sh
pnpm test          # tsx --test tests/*.test.ts
pnpm typecheck     # tsc --noEmit — run this too; tests don't catch type drift
```

## The three suites

| File | Asserts |
| --- | --- |
| `tests/module.test.ts` | the descriptor is valid, every registered interaction id is claimed by a feature (`assertFeatureCoverage` passes), an unclaimed id fails the assertion, ids are unique, `data.name === id` |
| `tests/counter.test.ts` | the handlers do what the example promises: reply content, button customIds, param parsing/clamping, in-memory accumulation, per-guild isolation, and a slash→click round-trip through the customId grammar |
| `tests/devhost-router.test.ts` | the dev host's router mirror resolves customIds exactly like the platform router (whole id → dash → colon; unknown → null) |

## Patterns

Do not mock the library. Stub your interactions. The handlers are only
doing `reply`/`update` on your interaction. So you can just have a basic
object cast as discord.js type:

```ts
const chatInput = (guildId: string) => {
  const calls: Payload[] = [];
  const interaction = {
    guildId,
    async reply(payload: Payload) { calls.push(payload); },
  };
  return { interaction: interaction as unknown as ChatInputCommandInteraction, calls };
};
```

No discord. No tokens. No network. Suites just run in CI in a matter of seconds.

Reset your shared state for every test.  In the example, `countStore` is
global for the module; the tests all begin with `countStore.clear()`.  Whatever your
module state, do the same.

Keep the coverage test first class.  The test that's worth most in the
repo is the one that uses your real handler ids in the test to `assertFeatureCoverage`.  If
you add a handler file and miss claiming the id you'll know before you ever
get to the review stage.  Make sure that `interactionIds` gets updated in `tests/module.test.ts` any
time you add or rename a handler.

Test the customId grammar you're using.

If your buttons have params pin the round trip: construct the customId, split it as the router (`key:params...`), provide the params to the handler. (See `slash reply and button click round-trip` test)

## Verifying without Discord

```sh
pnpm devhost:check
```

load bundle the same way as production (walk handler dirs, `module`
stamping, `assertFeatureCoverage` running) and then quit without connecting. use for
CI, quick smoke tests after renames.

## Verifying with a real guild

(see the README) `pnpm dev` will walk you through a full discord round-trip - registering commands, gateway dispatch, customId handling, component updates. Do it in your own guild (not a customer's or the platform's production guilds, please) and be aware that there is no feature gating or permission checks on the dev host, so behavior that is gated or permission-checked you will need to reason about, rather than testing locally.
