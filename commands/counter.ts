import { SlashCommandBuilder } from "discord.js";
import type { SlashModule } from "@buildabot/sdk";
import { countKey, countStore, counterButtons, describeCount } from "../utils/counter.js";

const data = new SlashCommandBuilder()
  .setName("counter")
  .setDescription("Show this server's counter and offer +1 / -1 buttons");

export default {
  type: "slash",
  id: "counter",
  // `module` is required by the contract type but is OVERWRITTEN by the host at
  // load time — attribution is stamped from the bundle's directory name, and a
  // bundle-written value never wins. Keep it equal to the module id anyway.
  module: "counter",
  cooldown: 0,
  permissions: [],
  requiredRoles: [],
  data,
  execute: async interaction => {
    const count = countStore.get(countKey(interaction)) ?? 0;
    await interaction.reply({
      content: describeCount(count),
      components: counterButtons(),
    });
  },
} satisfies SlashModule;
