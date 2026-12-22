import type { Component, InteractionData } from "@buildbots/sdk/v2";

/**
 * Pure helpers for the counter SDK 2 bundle.
 *
 * Notice that this file imports only types from `@buildbots/sdk/v2` and uses
 * plain Discord API JSON for components. Inside the sandbox isolate there is
 * no Node API and no discord.js.
 */

export interface CounterRow {
  guildId: string;
  count: number;
}

/** Handler id of the button handler. customIds are built as `countbtn:<delta>`. */
export const COUNTER_BUTTON_ID = "countbtn";

/** Largest single step a click may move the counter (guards hand-edited customIds). */
export const MAX_STEP = 10;

/** Per-guild storage key; falls back to "dm" outside guilds. */
export function countKey(event: Pick<InteractionData, "guildId">): string {
  return event.guildId ?? "dm";
}

/**
 * Colon customId grammar: `countbtn:<delta>`.
 * Everything after the first `:` arrives in `event.params`.
 */
export function countButtonCustomId(delta: number): string {
  return `${COUNTER_BUTTON_ID}:${delta}`;
}

/**
 * Parse the router params handed to the button handler. Anything missing,
 * unparsable, or zero falls back to a +1 step; the step is clamped to
 * +/-MAX_STEP so a hand-edited customId cannot jump the counter arbitrarily.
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

/** The +1 / -1 button action row as Discord API JSON (type 1 row, type 2 buttons). */
export function counterButtons(): Component[] {
  return [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          label: "+1",
          custom_id: countButtonCustomId(1),
        },
        {
          type: 2,
          style: 2,
          label: "-1",
          custom_id: countButtonCustomId(-1),
        },
      ],
    },
  ];
}
