import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

/**
 * Shared state and customId helpers for the example module.
 *
 * Third-party bundles CANNOT ship database tables — the host refuses bundles
 * containing a `tables/` directory because there is no versioned migration
 * contract for third-party schemas yet (see docs/module-contract.md). This
 * example therefore demonstrates the supported path: state lives in a plain
 * in-memory Map and resets when the bot restarts. If you need persistence,
 * keep it in an external service you operate and call it from your handlers.
 */

/** Handler id of the button handler. customIds are built as `countbtn:<delta>`. */
export const COUNTER_BUTTON_ID = "countbtn";

/** In-memory per-guild counts. Keys fall back to "dm" outside guilds. */
export const countStore = new Map<string, number>();

/** Largest single step a click may move the counter (guards hand-edited customIds). */
export const MAX_STEP = 10;

export function countKey(interaction: { guildId: string | null }): string {
  return interaction.guildId ?? "dm";
}

/**
 * The colon grammar: `countbtn:<delta>`. The router passes everything after
 * the first `:` as separate params. Note the id contains no `-`: a dash would
 * engage the router's dash grammar (`<id>-<opaque remainder>`), which passes
 * the remainder as ONE param instead of splitting it.
 */
export function countButtonCustomId(delta: number): string {
  return `${COUNTER_BUTTON_ID}:${delta}`;
}

/**
 * Parse the router params handed to the button handler. Anything missing,
 * unparsable or zero falls back to a +1 step; the step is clamped to
 * ±MAX_STEP so a hand-edited customId cannot jump the counter arbitrarily.
 */
export function parseDelta(params: string[]): number {
  const raw = params.length > 0 ? params[0] : undefined;
  if (raw === undefined) return 1;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed === 0) return 1;
  return Math.max(-MAX_STEP, Math.min(MAX_STEP, Math.trunc(parsed)));
}

export function describeCount(count: number): string {
  return `The counter for this server is at **${count}**.`;
}

/** The +1/-1 button row shared by the slash reply and the button updates. */
export function counterButtons(): ActionRowBuilder<ButtonBuilder>[] {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(countButtonCustomId(1)).setLabel("+1").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(countButtonCustomId(-1)).setLabel("-1").setStyle(ButtonStyle.Secondary),
  );
  return [row];
}
