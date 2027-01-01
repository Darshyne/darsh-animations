/**
 * Our guards (data/blfx-guards.mjs) laid in the custom Auto-Rec BLFX keeps in memory, on every client: BLFX looks there first
 * (`BlfxMacroExecutor.getCustomAutoRecognition()` returns the very list it reads). Nothing is written to the world, no BLFX function is
 * replaced, and neither BLFX's setting « Custom Auto-Rec Updates » nor a connected GM is needed: the guards are hidden properties
 * (core/blfx-guards.mjs, `layGuards`), which BLFX's lookups find and its saves, exports and lists do not see.
 *
 * BLFX may start a new list at any time (its manager opened, an import, a GM's own entry): so the list is checked, and the item used
 * is laid, just before each hook BLFX plays on. Our listeners are registered at `init`, BLFX's at `ready`: ours run first.
 */
import { guardKeyOf, layGuards } from "../core/blfx-guards.mjs";
import { BLFX_GUARDS } from "../data/blfx-guards.mjs";
import { engineActive, engineResolves } from "../adapter/engine.mjs";
import { blfxLegacy, loadBlfxLegacy, loadBlfxMap } from "./blfxmap.mjs";
import { BLFX, MODULE_ID, blfxActive, loc, log } from "./shared.mjs";

let executor = null;
let map = null;
/** The list the guards were last laid in. */
let laidIn = null;
let told = false;

/** What core/blfx-guards.mjs reads of a guarded item; null for any other. The names are those of this client, the ones BLFX reads here. */
function summaryOf(item) {
  const summary = { type: item?.type, name: item?.name ?? "", identifier: item?.system?.identifier ?? null };
  if ( !guardKeyOf(summary, BLFX_GUARDS, map) ) return null;
  return { ...summary, activities: (item.system.activities?.contents ?? []).map(a => ({ name: a.name, type: a.type, ownName: a._source?.name || null })) };
}

/**
 * The items of an unlinked token that has a guarded item of its own; none for any other token. Foundry builds the actor of an unlinked
 * token the first time `token.actor` or `token.delta` is read, some ten milliseconds each: over every token of a world, it froze a
 * player's page as it loaded. So what is stored is read first (an item changed on a token is stored whole there), and the actor is
 * built only for a guarded item.
 */
function itemsOfToken(token) {
  if ( token.actorLink ) return [];
  const own = token._source.delta?.items ?? [];
  const guarded = own.some(i => guardKeyOf({ type: i.type, name: i.name ?? "", identifier: i.system?.identifier ?? null }, BLFX_GUARDS, map));
  return guarded ? (token.actor?.items ?? []) : [];
}

/** Every item of the world: the directory, the actors, the tokens changed on their scene. */
function* everyItem() {
  yield* game.items;
  for ( const actor of game.actors ) yield* actor.items;
  for ( const scene of game.scenes ) for ( const token of scene.tokens ) yield* itemsOfToken(token);
}

/** The guards could not be laid: BLFX would act on the game beside DAS · Core. Said once, to the GMs. */
function failed(reason, err=null) {
  if ( told ) return;
  told = true;
  log(`BLFX: guards not laid, its macros still act on the game (${reason})`, err ?? "");
  if ( game.user.isGM && engineActive() ) ui.notifications.warn(loc("Gardes.Echec"), { permanent: true });
}

/** Lays the guards of these items; of the whole world when BLFX has a new list. */
function lay(items=[]) {
  if ( !executor || !map ) return;
  try {
    const list = executor.getCustomAutoRecognition();
    if ( !list || (typeof list !== "object") ) return failed("no list");
    const fresh = list !== laidIn;
    const guarded = [...(fresh ? everyItem() : items)].map(summaryOf).filter(Boolean);
    if ( !fresh && !guarded.length ) return;
    const added = layGuards(list, { items: guarded, guards: BLFX_GUARDS, map, legacy: blfxLegacy(), version: game.modules.get(MODULE_ID).version, ships: fresh });
    // A copy given back instead of the list itself: what was laid in it is lost.
    if ( executor.getCustomAutoRecognition() !== list ) return failed("BLFX gives a copy of its list");
    laidIn = list;
    if ( added ) log(`BLFX: ${added} guards laid${fresh ? "" : ` for ${[...new Set(guarded.map(i => i.name))].join(", ")}`}`);
  } catch(err) { failed("error", err); }
}

/** BLFX's setting: which areas it deletes after an animation (0 all, 1 the instantaneous ones, 2 none). */
const DELETES_AREAS = "blfxDeleteTemplateAutoRec";
const NO_AREA = 2;

/**
 * An instantaneous spell's area is removed by DAS · Core once resolved: BLFX's setting now starts at "None" while DAS · Core resolves the
 * actions. Only its default, in memory: nothing is written, and a value the GM chose himself stays his.
 */
function leaveAreas() {
  const setting = game.settings.settings.get(`${BLFX}.${DELETES_AREAS}`);
  if ( !setting ) return log(`BLFX: its setting "${DELETES_AREAS}" is gone, areas left to it`);
  const own = setting.default;
  Object.defineProperty(setting, "default", { get: () => engineResolves() ? NO_AREA : own, set: () => {}, enumerable: true, configurable: true });
}

/** At `ready`, on every client. */
export async function guardBlfx() {
  if ( !blfxActive() ) return;
  leaveAreas();
  try { executor = (await import(foundry.utils.getRoute(`modules/${BLFX}/scripts/apps/BlfxMacroExecutor.js`))).BlfxMacroExecutor; }
  catch(err) { return failed("BLFX's Auto-Rec unreadable", err); }
  map = await loadBlfxMap();
  await loadBlfxLegacy();
  if ( !map || !executor?.getCustomAutoRecognition ) return failed("BLFX's Auto-Rec has changed");
  lay();
}

export function registerBlfxList() {
  // An item laid as it is used: its name may be new (created, renamed, translated, enchanted), and BLFX plays on this client.
  Hooks.on("dnd5e.preUseActivity", activity => lay([activity?.item]));
  for ( const hook of ["dnd5e.postUseActivity", "dnd5e.activityConsumption"] ) Hooks.on(hook, activity => lay([activity?.item]));
  for ( const hook of ["dnd5e.rollAttack", "dnd5e.rollDamage", "dnd5e.rollFormula"] ) Hooks.on(hook, (_rolls, data) => lay([data?.subject?.item]));
  for ( const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect", "dnd5e.applyDamage"] ) Hooks.on(hook, () => lay());
  // For what BLFX plays without a use on this client (an effect placed by the GM from a player's card).
  Hooks.on("createItem", item => lay([item]));
  Hooks.on("updateItem", item => lay([item]));
  Hooks.on("createActor", actor => lay(actor.items));
  Hooks.on("createToken", token => lay(itemsOfToken(token)));
}

/** For the scenarios: the guards of this client's list, "item.activity.trigger". */
export function laidGuards() {
  const own = o => Object.getOwnPropertyNames(o ?? {});
  const items = executor?.getCustomAutoRecognition?.()?.[game.system.id];
  return own(items).flatMap(i => own(items[i]).flatMap(a => own(items[i][a]).filter(t => items[i][a][t]?.guards).map(t => `${i}.${a}.${t}`)));
}
