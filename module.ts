import { defineModule } from "@buildabot/sdk";

/**
 * The module descriptor, read by the BuildABot host to build the module's
 * feature index. Rules enforced by `defineModule` (see docs/module-contract.md):
 *
 * - `id` must be a non-empty string. It should match your bundle's directory
 *   name, because the host stamps handler attribution (`module`) from the
 *   directory the bundle is installed under.
 * - every feature `key` must be `"<id>.<name>"` with exactly one dot, and keys
 *   must be unique within the descriptor.
 * - `commands` must claim EVERY interaction id the module registers — slash
 *   command names AND button/modal/select handler ids. The host runs
 *   `assertFeatureCoverage(descriptor, registeredIds)` at boot and refuses to
 *   start if any registered id is unclaimed: the dispatch index is built from
 *   this list, so a missing entry would run ungated instead of failing loudly.
 */
export default defineModule({
  id: "counter",
  features: [
    {
      key: "counter.counting",
      label: "Guild counter",
      default: true,
      commands: ["counter", "countbtn"],
    },
  ],
});
