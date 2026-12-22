import { bundle } from "@buildbots/sdk/v2";
import type { BundleContext, InteractionData } from "@buildbots/sdk/v2";
import {
  countKey,
  counterButtons,
  describeCount,
  parseDelta,
  type CounterRow,
} from "./counter.js";

/**
 * Read the current count for one guild from the bundle's declared `Counter`
 * table (`counter__Counter` in the tenant database). Returns 0 when no row
 * exists yet.
 */
async function countOf(ctx: BundleContext, guildId: string): Promise<number> {
  const rows = await ctx.db.find<CounterRow>({
    table: "Counter",
    where: { guildId },
    limit: 1,
  });
  return rows[0]?.count ?? 0;
}

/**
 * Register the bundle's handlers once at the top level. `bundle()` wraps the
 * isolate's global `defineBundle()` with SDK 2 types.
 */
bundle({
  command: {
    // Matches `commands[].name` in manifest.json.
    counter: async (event: InteractionData, ctx: BundleContext) => {
      const count = await countOf(ctx, countKey(event));
      await ctx.reply({
        content: describeCount(count),
        components: counterButtons(),
      });
    },
  },
  button: {
    // Handles `countbtn` and `countbtn:<delta>`; segments after `:` arrive in event.params.
    countbtn: async (event: InteractionData, ctx: BundleContext) => {
      const delta = parseDelta(event.params);
      const guildId = countKey(event);
      await ctx.db.insert({
        table: "Counter",
        row: { guildId, count: 0 },
        onConflict: "ignore",
      });
      await ctx.db.increment({
        table: "Counter",
        where: { guildId },
        column: "count",
        by: delta,
      });
      const next = await countOf(ctx, guildId);
      await ctx.update({
        content: describeCount(next),
        components: counterButtons(),
      });
    },
  },
});
