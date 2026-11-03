/**
 * Local development host.
 *
 * Starts a discord.js client with YOUR bot token, registers this repo's slash
 * commands to TEST_GUILD_ID (guild-scoped, so edits appear instantly), and
 * dispatches interactions the way the BuildABot router does: commands on the
 * exact command name, components through the customId grammar (see
 * devhost/router.ts).
 *
 * Usage:
 *   pnpm dev             # needs DISCORD_TOKEN + TEST_GUILD_ID in .env
 *   pnpm devhost:check    # load + validate the bundle only; never connects
 *
 * This is a development convenience, NOT a mini-BuildABot. It does NOT
 * reproduce (see README "Local dev host" for the full list): feature gating,
 * permission/role/cooldown guards, the error pipeline, command-catalog tiering
 * and the global command cap, module enablement/entitlement, the platform
 * event bus and capabilities, or any persistence.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, Events, GatewayIntentBits, MessageFlags } from "discord.js";
import { createRegistry, route } from "./router.js";
import { loadBundle } from "./loader.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checkOnly = process.argv.includes("--check");

// Load first — even in --check mode a broken bundle must fail loudly.
const registry = createRegistry();
const { descriptor, interactionIds, events } = await loadBundle(repoRoot, registry);
console.log(`[devhost] module "${descriptor.id}" loaded — interactions: ${interactionIds.join(", ") || "(none)"}`);
if (events.length > 0) console.log(`[devhost] events: ${events.map(e => e.id).join(", ")}`);

if (checkOnly) {
  console.log("[devhost] --check: bundle loads, ids are unique and every interaction id is claimed by a feature. Not connecting to Discord.");
  process.exit(0);
}

const token = process.env.DISCORD_TOKEN;
const guildId = process.env.TEST_GUILD_ID;
if (!token || !guildId) {
  console.error("[devhost] DISCORD_TOKEN and TEST_GUILD_ID are required (copy .env.example to .env). Aborting before any connection.");
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async ready => {
  // Guild-scoped registration of ONLY this module's commands. The real host
  // registers globally, tiers core/official/marketplace commands and enforces
  // a hard global command cap before registering.
  const commands = [...registry.slash.values(), ...registry.context.values()]
    .map(mod => mod.data.toJSON());
  await ready.application.commands.set(commands, guildId);
  console.log(`[devhost] logged in as ${ready.user.tag}; registered ${commands.length} command(s) to guild ${guildId}`);
});

// Event modules attach plainly here. The host attaches them through its own
// dispatcher with a per-firing feature gate, error capture and (for
// platform-bus events) typed payloads — none of which exist in a bare client.
for (const event of events) {
  const handler = (...args: unknown[]) => {
    void Promise.resolve((event.execute as (...args: unknown[]) => unknown)(...args)).catch(error => {
      console.error(`[devhost] event "${event.id}" threw:`, error);
    });
  };
  if (event.once) client.once(event.id, handler as never);
  else client.on(event.id, handler as never);
}

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      const mod = registry.slash.get(interaction.commandName);
      if (!mod) return; // dispatch misses are dropped silently, like the host
      await mod.execute(interaction);
      return;
    }
    if (interaction.isAutocomplete()) {
      const mod = registry.slash.get(interaction.commandName);
      if (!mod?.autocomplete) return;
      await mod.autocomplete(interaction);
      return;
    }
    if (interaction.isButton()) {
      const routed = route(registry, "button", interaction.customId);
      if (!routed) return;
      const mod = registry.button.get(routed.key);
      if (!mod) return;
      await mod.execute(interaction, routed.params);
      return;
    }
    if (interaction.isModalSubmit()) {
      const routed = route(registry, "modal", interaction.customId);
      if (!routed) return;
      const mod = registry.modal.get(routed.key);
      if (!mod) return;
      await mod.execute(interaction, routed.params);
      return;
    }
    if (interaction.isAnySelectMenu()) {
      const routed = route(registry, "select", interaction.customId);
      if (!routed) return;
      const mod = registry.select.get(routed.key);
      if (!mod) return;
      await mod.execute(interaction, routed.params);
      return;
    }
    if (interaction.isContextMenuCommand()) {
      const mod = registry.context.get(interaction.commandName);
      if (!mod) return;
      await mod.execute(interaction);
    }
  } catch (error) {
    // The host captures errors into its pipeline and replies with a reference
    // id; here we just log it and tell the user something went wrong.
    console.error("[devhost] handler error:", error);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: "Something went wrong.", flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
});

client.login(token);
