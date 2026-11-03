import { CUSTOM_ID_SEPARATOR } from "@buildabot/sdk";
import type { ButtonModule, ContextModule, ModalModule, SelectModule, SlashModule } from "@buildabot/sdk";

/**
 * A local mirror of the BuildABot router's customId resolution, so the dev
 * host dispatches component interactions exactly the way production does.
 *
 * A customId resolves to a handler in a FROZEN order:
 *
 *  1. the whole id matches a registered key → no params;
 *  2. the part before the first `-` matches → everything after that dash is
 *     passed as ONE opaque param;
 *  3. the part before the first `:` matches → every further `:`-separated
 *     segment is passed as its own param.
 *
 * A whole-id match always wins, so an exact id can never be shadowed by a
 * prefix key. Slash and context-menu commands dispatch on the exact command
 * name instead — no customId, no params. Unknown ids resolve to `null` and the
 * interaction is dropped silently (a dispatch miss is not an error).
 */

export type HandlerRegistry = {
  slash: Map<string, SlashModule>;
  context: Map<string, ContextModule>;
  button: Map<string, ButtonModule>;
  modal: Map<string, ModalModule>;
  select: Map<string, SelectModule>;
};

export function createRegistry(): HandlerRegistry {
  return {
    slash: new Map(),
    context: new Map(),
    button: new Map(),
    modal: new Map(),
    select: new Map(),
  };
}

/** Component types that resolve through the customId grammar. */
export type ComponentType = "button" | "modal" | "select";

export function route(
  registry: HandlerRegistry,
  type: ComponentType,
  id: string,
): { key: string; params: string[] } | null {
  const collection = registry[type];
  if (collection.has(id)) return { key: id, params: [] };
  const dashKey = id.split("-")[0];
  if (dashKey !== id && collection.has(dashKey)) {
    return { key: dashKey, params: [id.slice(dashKey.length + 1)] };
  }
  const colonKey = id.split(CUSTOM_ID_SEPARATOR)[0];
  if (colonKey !== id && collection.has(colonKey)) {
    return { key: colonKey, params: id.split(CUSTOM_ID_SEPARATOR).slice(1) };
  }
  return null;
}
