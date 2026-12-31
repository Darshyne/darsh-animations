/**
 * The entries of BLFX's custom Auto-Rec that stand in for a BLFX macro acting on the game (data/blfx-guards.mjs), as pure functions.
 *
 * BLFX looks in its custom Auto-Rec before its own table, and as soon as an item's name has one entry there, it plays none of its
 * built-in ones for that item (apps/BlfxMacroExecutor.js, `getCustomAutoRecognitionAnimation`: an empty entry is returned). So an
 * item gets an entry for every trigger BLFX has for it: ours for those that act, a replay of BLFX's (`aliasCommand`) for those that
 * only play; and an activity under a name we did not foresee stays silent, it never acts.
 *
 * No reference to `game`, `canvas`, `Hooks`, `CONFIG`, `foundry` here (inside the macros written, yes).
 */

import { TAG, TRIGGERS, activityNames, aliasCommand, isOurs, slugify } from "./blfx.mjs";

/**
 * The guard of an item, found as BLFX finds its own entry (`getBaseItem`: the identifier when BLFX knows it, else the name).
 * @param {{type: string, name: string, identifier?: string|null}} item
 * @param {Record<string, object>} guards   data/blfx-guards.mjs
 * @param {object|null} map                 BLFX's `ANIMATION_MAP`.
 * @returns {string|null}  "type.key"
 */
export function guardKeyOf(item, guards, map) {
  const known = map?.dnd5e?.[item?.type];
  if ( !known ) return null;
  const base = (item.identifier && known[item.identifier]) ? item.identifier : slugify(item.name);
  const key = `${item.type}.${base}`;
  return (known[base] && guards[key]) ? key : null;
}

/**
 * Is this item of the 2014 SRD, as BLFX tells it (`helpers.getItemSource`)? It then animates some spells from another table
 * (`ANIMATION_MAP_LEGACY`), whose macros only play: Fly, Mirror Image…
 * @param {{ slug?: string, label?: string }} source   `item.system.source`
 */
export function fromSrd2014(source) {
  return (source?.slug || String(source?.label ?? "").replace(/(\d)\.(?=\d)/g, "$1").toLowerCase().replace(/[^a-z0-9]+/g, "-")) === "srd-51";
}

/**
 * The macro of a guarded trigger. On an item of the guarded type: this module plays; if it is not there, or DAS · Core is not (nobody
 * would do the mechanic), BLFX's own macro as before. On another type of item under the same name (the spell Teleport beside the
 * monsters' feature): what was filed there (`previous`), or nothing.
 */
export function guardCommand(key, trigger, previous=null) {
  const type = key.split(".")[0];
  return `// ${TAG}: "${key}" (${trigger}) without BLFX's macro, which acts on the game
if ( item?.type === ${JSON.stringify(type)} ) {
  const play = game.modules.get(${JSON.stringify(TAG)})?.api?.playGuarded;
  if ( play && (await play({ key: ${JSON.stringify(key)}, trigger: ${JSON.stringify(trigger)}, sourceToken, targetTokens, item, activity, roll, effect, data })) ) return;
${aliasCommand(key, trigger)}
} else {
${previous ?? "// nothing filed here"}
}`;
}

/** The triggers BLFX sends for an effect: its activity is not always found, and the entry is then looked for under an empty name. */
const OF_EFFECTS = new Set(["afterActiveEffects", "deleteActiveEffects", "applyDamage"]);

/** The activity names an item is filed under for a trigger: `{ slug, name }`. */
function slotsOf(item, trigger) {
  const names = item.activities.flatMap(a => activityNames(a)).map(name => ({ slug: slugify(name), name }));
  return OF_EFFECTS.has(trigger) ? [...names, { slug: "", name: "" }] : names;
}

/** The items under their English names, for a creature or a spell that reaches the world later. */
const shipped = (guards, map) => Object.entries(guards).map(([key, guard]) => {
  const [type, identifier] = key.split(".");
  return { type, identifier, name: guard.name, activities: guard.activities.map(name => ({ name, ownName: name, type: "" })) };
}).filter(item => guardKeyOf(item, guards, map));

/**
 * The item names (slugs) a GM filed in BLFX's custom Auto-Rec himself: BLFX plays his entries alone for them, none of its own table.
 * What his macros do is his choice: no guard there.
 */
export function filedByGM(existing, system="dnd5e") {
  return new Set(Object.entries(existing?.[system] ?? {}).filter(([, activities]) =>
    Object.values(activities ?? {}).some(triggers => Object.values(triggers ?? {}).some(entry => !isOurs(entry)))).map(([slug]) => slug));
}

/** A property BLFX's lookups find (`in`, `[key]`) and its copies, saves and lists do not see. One already there keeps its nature. */
function put(target, key, value) {
  if ( Object.hasOwn(target, key) ) target[key] = value;
  else Object.defineProperty(target, key, { value, enumerable: false, configurable: true, writable: true });
  return target[key];
}
const inside = (target, key) => Object.hasOwn(target, key) ? target[key] : put(target, key, {});

/**
 * Lays the guards of these items in the list BLFX reads, in place. Laid twice, nothing changes.
 * Where our table already filed an entry for the same name (the spell Teleport beside the monsters' feature), the guard takes its place
 * and keeps it for the other type of item; saved by BLFX in that state, the world holds a guard of ours, which the next
 * synchronization replaces (`isOurs`).
 * @param {object} list               BLFX's custom Auto-Rec, the object itself.
 * @param {object} args
 * @param {{type: string, name: string, identifier: string, activities: object[]}[]} args.items
 * @param {Record<string, object>} args.guards
 * @param {object|null} args.map
 * @param {string} args.version
 * @param {string} [args.system]
 * @param {object|null} [args.legacy]  BLFX's `ANIMATION_MAP_LEGACY`: a spell it has there is asked to this module at every trigger of both
 *   tables, the two editions of the item sharing one name (runtime/blfx-guards.mjs, `playLegacy`).
 * @param {boolean} [args.ships]      Also the English names of data/blfx-guards.mjs.
 * @returns {number}  How many entries were laid.
 */
export function layGuards(list, { items, guards, map, legacy=null, version, system="dnd5e", ships=true }) {
  const skip = filedByGM(list, system);
  let laid = 0;
  for ( const item of [...(ships ? shipped(guards, map) : []), ...items] ) {
    const key = guardKeyOf(item, guards, map);
    const itemSlug = slugify(item.name);
    if ( !key || !itemSlug || skip.has(itemSlug) ) continue;
    const [type, base] = key.split(".");
    const former = legacy?.dnd5e?.[type]?.[base] ?? null;
    for ( const trigger of new Set([...Object.keys(map.dnd5e[type][base]), ...Object.keys(former ?? {})]) ) {
      const guarded = !!former || !!guards[key].triggers[trigger];
      for ( const { slug, name: activityName } of slotsOf(item, trigger) ) {
        const slot = inside(inside(inside(list, system), itemSlug), slug);
        const already = Object.hasOwn(slot, trigger) ? slot[trigger] : null;
        if ( already && (!guarded || already.guards?.includes(key)) ) continue;
        put(slot, trigger, {
          animationName: `${item.name} — ${activityName}`,
          itemName: item.name,
          activityName,
          triggerName: TRIGGERS[trigger] ?? trigger,
          note: `${TAG} ${version} · ${key}`,
          guards: guarded ? [...(already?.guards ?? []), key] : [],
          animationData: { command: guarded ? guardCommand(key, trigger, already?.animationData?.command ?? null) : aliasCommand(key, trigger),
            eventType: TRIGGERS[trigger] ?? trigger, macroType: "" }
        });
        laid++;
      }
    }
  }
  return laid;
}
