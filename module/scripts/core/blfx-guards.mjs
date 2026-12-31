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
function slotsOf(item, titles, trigger) {
  const names = item.activities.flatMap(a => activityNames(a, titles)).map(name => ({ slug: slugify(name), name }));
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

/**
 * The entries of the guarded items, added to those of the table (`buildEntries`), without changing them in place.
 * @param {object} args
 * @param {{type: string, name: string, identifier: string, activities: object[]}[]} args.items
 * @param {Record<string, object>} args.guards
 * @param {object|null} args.map
 * @param {object} args.entries       What `buildEntries` made.
 * @param {string} args.version
 * @param {Record<string, string[]>} [args.titles]
 * @param {Set<string>} [args.skip]  Item names left alone (`filedByGM`).
 * @param {boolean} [args.ships]      Also file the English names of data/blfx-guards.mjs.
 */
export function guardEntries({ items, guards, map, entries={}, version, titles={}, skip=new Set(), ships=true }) {
  const out = structuredClone(entries);
  for ( const item of [...(ships ? shipped(guards, map) : []), ...items] ) {
    const key = guardKeyOf(item, guards, map);
    const itemSlug = slugify(item.name);
    if ( !key || !itemSlug || skip.has(itemSlug) ) continue;
    const [type, base] = key.split(".");
    const note = `${TAG} ${version} · ${key}`;
    for ( const trigger of Object.keys(map.dnd5e[type][base]) ) {
      const guarded = !!guards[key].triggers[trigger];
      for ( const { slug, name: activityName } of slotsOf(item, titles, trigger) ) {
        const slot = ((out[itemSlug] ??= {})[slug] ??= {});
        const already = slot[trigger];
        if ( already && (!guarded || (already.note === note)) ) continue;
        slot[trigger] = {
          animationName: `${item.name} — ${activityName}`,
          itemName: item.name,
          activityName,
          triggerName: TRIGGERS[trigger] ?? trigger,
          note,
          animationData: { command: guarded ? guardCommand(key, trigger, already?.animationData?.command ?? null) : aliasCommand(key, trigger),
            eventType: TRIGGERS[trigger] ?? trigger, macroType: "" }
        };
      }
    }
  }
  return out;
}

/**
 * The entries the custom Auto-Rec does not have yet, added to it: an item with a new name that reached the world after the last
 * synchronization. Nothing is replaced; null when nothing is missing.
 */
export function addMissing(existing, entries, system="dnd5e") {
  const merged = structuredClone(existing ?? {});
  const target = (merged[system] ??= {});
  let added = 0;
  for ( const [itemSlug, activities] of Object.entries(entries) ) {
    for ( const [activitySlug, triggers] of Object.entries(activities) ) for ( const [trigger, entry] of Object.entries(triggers) ) {
      const slot = ((target[itemSlug] ??= {})[activitySlug] ??= {});
      if ( slot[trigger] ) continue;
      slot[trigger] = entry;
      added++;
    }
  }
  return added ? { merged, added } : null;
}
