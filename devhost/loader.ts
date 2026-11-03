import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { assertFeatureCoverage, type ModuleDescriptor, type RoutableModule } from "@buildabot/sdk";
import type { EventModule } from "@buildabot/sdk";
import type { HandlerRegistry } from "./router.js";

/**
 * A local mirror of the host's bundle loader. The real loader walks the same
 * handler directories (`commands/`, `buttons/`, `modals/`, `selects/`), skips
 * `_`-prefixed files and `.d.ts` files, requires every handler file to
 * default-export a contract module, throws on duplicate ids, requires
 * `data.name === id` for slash/context commands, and stamps the `module`
 * attribution from the bundle directory (mirrored here as a stamp from the
 * bundle root's directory name).
 */

/** Same skip rules as the host loader: `_`-prefixed files are helpers, `.d.ts` is not runtime code. */
function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(...walk(path.join(dir, entry.name)));
    else if (entry.name.startsWith("_")) continue;
    else if (/(?<!\.d)\.(js|ts)$/.test(entry.name)) files.push(path.join(dir, entry.name));
  }
  return files;
}

/** The one dynamic-import funnel, mirroring the host: fs paths become legal ESM specifiers. */
export async function importDefault<T = object>(file: string): Promise<T | undefined> {
  const loaded = (await import(pathToFileURL(file).href)) as { default?: T };
  return loaded.default;
}

function register(registry: HandlerRegistry, file: string, def: RoutableModule, stamp: string): void {
  if (def.type === "slash" || def.type === "context") {
    const data = def.data as { name?: unknown } | undefined;
    if (!data || data.name !== def.id) {
      throw new Error(`${file}: ${def.type} "${def.id}" needs data whose name matches id`);
    }
  }
  switch (def.type) {
    case "slash": registry.slash.set(def.id, { ...def, module: stamp }); break;
    case "context": registry.context.set(def.id, { ...def, module: stamp }); break;
    case "button": registry.button.set(def.id, { ...def, module: stamp }); break;
    case "modal": registry.modal.set(def.id, { ...def, module: stamp }); break;
    case "select": registry.select.set(def.id, { ...def, module: stamp }); break;
  }
}

export interface LoadedBundle {
  descriptor: ModuleDescriptor;
  /** Every registered interaction id, in load order — the same list the host feeds to assertFeatureCoverage. */
  interactionIds: string[];
  /** Contract event modules found in `events/` (attached by main.ts, NOT feature-gated). */
  events: EventModule[];
}

/** Load the bundle rooted at `root`: the descriptor, then every handler directory. */
export async function loadBundle(root: string, registry: HandlerRegistry): Promise<LoadedBundle> {
  const descriptor = await importDefault<ModuleDescriptor>(path.join(root, "module.ts"));
  if (!descriptor || typeof descriptor.id !== "string") {
    throw new Error(`${root}: module.ts must default-export defineModule({...})`);
  }
  const stamp = path.basename(path.resolve(root));

  const interactionIds: string[] = [];
  for (const dir of ["commands", "buttons", "modals", "selects"] as const) {
    for (const file of walk(path.resolve(root, dir))) {
      const def = await importDefault<RoutableModule>(file);
      if (!def || typeof def !== "object" || !["slash", "context", "button", "modal", "select"].includes(def.type)) {
        throw new Error(`${file}: expected a contract Module ({ type, id, execute })`);
      }
      if (registry[def.type].has(def.id)) throw new Error(`${file}: duplicate ${def.type} id "${def.id}"`);
      register(registry, file, def, stamp);
      interactionIds.push(def.id);
    }
  }

  const events: EventModule[] = [];
  const eventsDir = path.resolve(root, "events");
  if (fs.existsSync(eventsDir)) {
    for (const file of fs.readdirSync(eventsDir)) {
      if (!file.endsWith(".js") && !file.endsWith(".ts")) continue;
      const event = await importDefault<EventModule>(path.join(eventsDir, file));
      if (!event || event.type !== "event") {
        throw new Error(`${path.join(eventsDir, file)}: event files export contract EventModules ({ type: "event", id, execute })`);
      }
      events.push(event);
    }
  }

  // The same boot-time assertion the host runs: every interaction id must be
  // claimed by a feature's `commands`, or this throws.
  assertFeatureCoverage(descriptor, interactionIds);

  return { descriptor, interactionIds, events };
}
