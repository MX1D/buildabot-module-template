import type { ButtonModule } from "@buildabot/sdk";
import { countKey, countStore, counterButtons, describeCount, parseDelta } from "../utils/counter.js";

/**
 * One button handler serves every counter button: the router resolves a
 * customId like `countbtn:-1` to key `countbtn` with params `["-1"]`, and the
 * params tell this handler which step to apply.
 */
export default {
  type: "button",
  id: "countbtn",
  module: "counter", // overwritten by the host from the bundle directory name
  cooldown: 0,
  permissions: [],
  requiredRoles: [],
  execute: async (interaction, params) => {
    const delta = parseDelta(params);
    const key = countKey(interaction);
    const next = (countStore.get(key) ?? 0) + delta;
    countStore.set(key, next);
    await interaction.update({
      content: describeCount(next),
      components: counterButtons(),
    });
  },
} satisfies ButtonModule;
