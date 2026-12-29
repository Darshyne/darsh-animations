/**
 * Animations from other modules — public API, two equivalent paths:
 *
 *   Hooks.once("darsh-animations.register", register => register("my-module", { animations, without, sources, strikes }));
 *   game.modules.get("darsh-animations")?.api?.register("my-module", { animations, without, sources });
 *
 * `animations`: `{ dnd5e identifier: [animation…] }`, the shape of data/animations.mjs; `without` (optional): the abilities
 * deliberately without animation; `sources` (optional): `module.pack` compendiums in which to look for the items that carry these
 * identifiers. The hook is called once, at `setup` (subscribe to it from your own `init`), so before the `ready` synchronization;
 * a later direct call requires `api.sync()` to be poured. Every animation is checked (core/registry.mjs): a wrong animation is set
 * aside and reported in the console. Registering the same source again replaces it.
 */

import { combine, checkRegistration } from "../core/registry.mjs";
import { aliasChain, resolveIn } from "../core/items.mjs";
import { ANIMATIONS, SOURCES, WITHOUT } from "../data/animations.mjs";
import { BEARER } from "../data/bearer.mjs";
import { MODULE_ID, log } from "./shared.mjs";

export const REGISTER_HOOK = `${MODULE_ID}.register`;

/** source (module id) → validated table, in registration order. */
const REGISTERED = new Map();
let current = combine({ animations: ANIMATIONS, without: WITHOUT, sources: SOURCES, bearer: BEARER }, []);

/**
 * @param {string} source
 * @param {{animations: object, without?: object, sources?: string[]}} data
 * @returns {{source: string, animations: string[], errors: string[]}}
 */
export function register(source, data) {
  if ( (typeof source !== "string") || !source ) throw new Error(`${MODULE_ID} | register: the source module id is required`);
  const { table, errors } = checkRegistration(data);
  REGISTERED.set(source, table);
  current = combine({ animations: ANIMATIONS, without: WITHOUT, sources: SOURCES, bearer: BEARER }, REGISTERED.values());
  if ( errors.length ) console.error(`${MODULE_ID} | animations from ${source}: rejected`, errors);
  log(`${Object.keys(table.animations).length} animation(s) registered by ${source}`);
  return { source, animations: Object.keys(table.animations), errors };
}

/** Withdraws a source's table (a preview, a module that turns its choices off). True when there was one. */
export function unregister(source) {
  const had = REGISTERED.delete(source);
  if ( had ) current = combine({ animations: ANIMATIONS, without: WITHOUT, sources: SOURCES, bearer: BEARER }, REGISTERED.values());
  return had;
}

/** At `setup`: the other modules give their animations through the hook. */
export function collectRegistrations() {
  Hooks.callAll(REGISTER_HOOK, register);
}

/** The table in force: shipped + registered. */
export const animations = () => current.animations;
export const sources = () => current.sources;
/** The exceptions of the module's own rendering (SPEC §21, lot 4) registered by other modules: `{ identifier: like | recipe }`. */
export const strikes = () => current.strikes;
/** `{ source: [identifiers] }`. */
/** Per-item choices other modules gave (`{ identifier: choice }`, core/items.mjs). */
export const items = () => current.items;
/** Identifier aliases from those choices (`{ identifier: identifier or English key }`). */
export const aliases = () => current.aliases;
/** What plays on the bearer of an object's effect when DAS · Core deals that effect's damage: `{ identifier: part }`. */
export const bearer = () => current.bearer;

/** Is this object silenced by a per-item choice (« none »)? Read by every family this module plays. */
export function silenced(item) {
  const id = item?.system?.identifier;
  return !!id && current.none.has(id);
}

/** The identifiers an object plays as, its own first (`["my-fire-bolt", "fire-bolt"]`): its aliases followed. */
export const identifiersOf = item => aliasChain(item?.system?.identifier ?? null, current.aliases).filter(Boolean);

/**
 * The identifier to look up in a table keyed by identifier (walls, areas, consumables, summon art): the object's own when the
 * table knows it, else the first of its aliases that it knows, else its own.
 */
export const identifierIn = (item, table) => resolveIn(item?.system?.identifier ?? null, current.aliases, table);

export const registered = () => Object.fromEntries(Array.from(REGISTERED, ([s, t]) => [s, Object.keys(t.animations)]));
