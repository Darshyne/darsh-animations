/**
 * What BLFX ("boss-loot-assets-premium" 3.5.2) expects of its custom Auto-Rec, as pure functions.
 *
 * Read from its sources:
 *  - lookup: `BlfxMacroExecutor.getCustomAutoRecognitionAnimation` (apps/BlfxMacroExecutor.js) reads
 *    `customAR[systemId][slugify(item.name)][slugify(activity.name)][attackMode].animationData.command`;
 *    `attackMode` is the trigger (`afterAttack`, `afterItemUse`…), or `afterThrown` for a thrown attack;
 *  - `slugify`: helperFunctions.js:825 — lowercase, everything that is not [a-z0-9 space] is REMOVED (« é » included);
 *  - entry saved by the editor: `saveCustomAutoRecognitionAnimation` — { animationName, itemName, activityName,
 *    triggerName, note, animationData: { command, eventType, macroType } };
 *  - trigger labels: `TRIGGER_MAP` (constants.js:94).
 *
 * No reference to `game`, `canvas`, `Hooks`, `CONFIG`, `foundry` here.
 */

/** The marker of our entries, in their `note`: what carries it is ours, the rest belongs to the GM. */
export const TAG = "darsh-animations";

/** The BLFX triggers and the label its editor gives them. */
export const TRIGGERS = Object.freeze({
  afterItemUse: "After Activity Use (Default)",
  afterAttack: "After Attack Roll",
  afterThrown: "After Attack Roll",
  afterDamage: "After Damage Roll",
  afterActiveEffects: "After Active Effects",
  afterSummon: "After Summon",
  createTemplate: "After Template Create"
});

/** The BLFX editor templates (compendium "blfx-macros") and the animation type it displays. */
export const TEMPLATES = Object.freeze({
  melee: { macro: "blfx | Attack Melee", macroType: "Attack Melee" },
  ranged: { macro: "blfx | Attack Ranged", macroType: "Attack Ranged" },
  target: { macro: "blfx | On Target or Token", macroType: "On Target or Token" },
  effect: { macro: "blfx | On Target or Token (AE)", macroType: "On Target or Token (AE)" },
  circle: { macro: "blfx | Template Circle", macroType: "Template Circle" },
  cone: { macro: "blfx | Template Cone", macroType: "Template Cone" },
  line: { macro: "blfx | Template Line", macroType: "Template Line" },
  square: { macro: "blfx | Template Square", macroType: "Template Square" },
  summon: { macro: "blfx | Summon", macroType: "Summon" },
  teleportSelf: { macro: "blfx | Teleport Source Token", macroType: "Teleport Source Token" },
  teleportTarget: { macro: "blfx | Teleport Target Token(s)", macroType: "Teleport Target Token(s)" }
});

/** BLFX's `slugify`, identical. */
export function slugify(input) {
  if ( !input ) return "";
  return String(input).toLowerCase().replace(/[^a-z0-9\s]/g, "").trim().split(/\s+/).join("-");
}

/** A JavaScript value written as a literal in a macro. */
function literal(value) {
  if ( typeof value === "string" ) return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  if ( (typeof value === "number") && Number.isFinite(value) ) return String(value);
  if ( typeof value === "boolean" ) return String(value);
  throw new Error(`unsupported value: ${JSON.stringify(value)}`);
}

/**
 * The template with our values: every `const NAME = …;` in its header receives the one from `params`.
 * A parameter the template does not declare is an error (never a silently ignored setting).
 * @param {string} command                The text of the BLFX template.
 * @param {Record<string, string|number|boolean>} params
 * @returns {string}
 */
export function applyParams(command, params={}) {
  let out = command;
  for ( const [key, value] of Object.entries(params) ) {
    const pattern = new RegExp(`^(const ${key} = )(.*?);([^\\n]*)$`, "m");
    if ( !pattern.test(out) ) throw new Error(`the template does not declare ${key}`);
    out = out.replace(pattern, (_, head, _old, tail) => `${head}${literal(value)};${tail}`);
  }
  return out;
}

/** The path of BLFX's Auto-Rec table (scripts/animationMap.js, `export const ANIMATION_MAP`). */
export const ANIMATION_MAP_PATH = "modules/boss-loot-assets-premium/scripts/animationMap.js";

/** The path of BLFX's table for some spells of the 2014 SRD, which it animates otherwise (scripts/animationMapLegacy.js, `export const ANIMATION_MAP_LEGACY`). */
export const ANIMATION_MAP_LEGACY_PATH = "modules/boss-loot-assets-premium/scripts/animationMapLegacy.js";

/**
 * A macro that replays an animation BLFX already has in its own Auto-Rec, for an item it does not recognize by name (a « Lame
 * décapitante » played like its "longsword"). It calls the BLFX macro as BLFX does (`executeAutomaticRecognition`:
 * `macro({ sourceToken, targetTokens, templateDocument, item, roll, activity, effect, data, ...defaultParams })`); the names in
 * scope are those BLFX passes to a custom Auto-Rec macro.
 * @param {string} alias      "type.key" in ANIMATION_MAP.dnd5e (weapon.claw, feat.deathly-touch, spell.command…).
 * @param {string} trigger    The BLFX trigger to replay (afterAttack…).
 */
export function aliasCommand(alias, trigger) {
  const [type, key, ...rest] = String(alias).split(".");
  if ( !type || !key || rest.length ) throw new Error(`alias "${alias}": expected "type.key"`);
  const path = JSON.stringify([type, key, trigger]);
  return `// ${TAG}: BLFX animation "${alias}" (${trigger})
const { ANIMATION_MAP } = await import(foundry.utils.getRoute(${JSON.stringify(ANIMATION_MAP_PATH)}));
const [type, key, trigger] = ${path};
const anim = ANIMATION_MAP?.dnd5e?.[type]?.[key]?.[trigger];
if ( !(anim?.macro instanceof Function) ) return console.warn("${TAG} | BLFX animation not found:", ${JSON.stringify(`${alias}.${trigger}`)});
await anim.macro({ sourceToken, targetTokens, templateDocument, item, roll, activity, effect, data, ...(anim.defaultParams ?? {}) });`;
}

/**
 * The Auto-Rec entries of our animations for the items found in the world and the compendiums.
 * @param {object} args
 * @param {{name: string, identifier: string, activities: {id?: string, name: string, type: string}[]}[]} args.items
 * @param {Record<string, object[]>} args.table      dnd5e identifier → animations (data/animations.mjs).
 * @param {Record<string, string>} args.templates    TEMPLATES key → text of the BLFX template.
 * @param {string} args.version
 * @param {Record<string, string[]>} [args.titles]  Activity type → its title in each installed language (`activityNames`).
 * @returns {{ entries: Record<string, Record<string, Record<string, object>>>, problems: string[] }}
 */
export function buildEntries({ items, table, templates, version, titles={} }) {
  const entries = {};
  const problems = [];
  for ( const item of items ) {
    const animations = table[item.identifier];
    if ( !animations ) continue;
    const itemSlug = slugify(item.name);
    if ( !itemSlug ) { problems.push(`${item.identifier}: empty name`); continue; }
    for ( const animation of animations ) {
      const activities = item.activities.filter(a => (!animation.activity || (a.type === animation.activity))
        && (!animation.activityId || (a.id === animation.activityId)));
      // An activity designated by its id is missing: another item with the same identifier (the Paladin's Channel Divinity), not a flaw.
      if ( !activities.length ) { if ( !animation.activityId ) problems.push(`${item.name} (${item.identifier}): no "${animation.activity}" activity`); continue; }
      let command;
      try {
        if ( animation.alias ) command = aliasCommand(animation.alias, animation.aliasTrigger ?? animation.trigger);
        else {
          const template = templates[animation.template];
          if ( !template ) throw new Error(`BLFX template "${animation.template}" not found`);
          command = applyParams(template, animation.params);
        }
      } catch(err) { problems.push(`${item.name}: ${err.message}`); continue; }
      for ( const activity of activities ) for ( const activityName of activityNames(activity, titles) ) {
        const activitySlug = slugify(activityName);
        ((entries[itemSlug] ??= {})[activitySlug] ??= {})[animation.trigger] = {
          animationName: `${item.name} — ${activityName}`,
          itemName: item.name,
          activityName,
          triggerName: TRIGGERS[animation.trigger],
          note: `${TAG} ${version} · ${item.identifier}`,
          animationData: { command, eventType: TRIGGERS[animation.trigger], macroType: TEMPLATES[animation.template]?.macroType ?? "" }
        };
      }
    }
  }
  return { entries, problems };
}

/**
 * The names under which BLFX will look for an activity. An activity with its own name: that one. An activity without a name (most
 * "summon", "cast", "utility" activities of the premium modules) takes on each client the title of its type IN THAT CLIENT'S
 * LANGUAGE ("Summon" in English, « Invoquer » in French): BLFX, which searches by this name (`slugify(activity.name)`), found
 * nothing for a French player when the GM who poured the table played in English (issue dnd5e-combat#38). So it is filed under the
 * title of its type in every installed language (`titles`), in addition to the name seen here.
 * @param {{name: string, ownName?: string|null, type: string}} activity
 * @param {Record<string, string[]>} titles   Activity type → its titles, one language per entry.
 * @returns {string[]}
 */
export function activityNames(activity, titles={}) {
  if ( activity?.ownName ) return [activity.ownName];
  const names = [activity?.name, ...(titles[activity?.type] ?? [])].filter(n => (typeof n === "string") && n.trim());
  const seen = new Set();
  return names.filter(n => { const slug = slugify(n); if ( !slug || seen.has(slug) ) return false; seen.add(slug); return true; });
}

/** Is the entry ours? */
export const isOurs = entry => typeof entry?.note === "string" && entry.note.startsWith(TAG);

/**
 * Our Auto-Rec poured into the GM's, without removing anything from it: our old entries are replaced by the new ones, a GM entry in
 * the same place wins (reported in `kept`).
 * @param {object} existing    The current `blfxCustomAutoRecognition` setting.
 * @param {object} ours        `entries` from buildEntries.
 * @param {string} [system]
 * @returns {{ merged: object, added: number, removed: number, kept: string[] }}
 */
export function mergeInto(existing, ours, system="dnd5e") {
  const merged = structuredClone(existing ?? {});
  let removed = 0;
  for ( const items of Object.values(merged) ) {
    for ( const [itemSlug, activities] of Object.entries(items ?? {}) ) {
      for ( const [activitySlug, triggers] of Object.entries(activities ?? {}) ) {
        for ( const [trigger, entry] of Object.entries(triggers ?? {}) ) {
          if ( isOurs(entry) ) { delete triggers[trigger]; removed++; }
        }
        if ( !Object.keys(triggers ?? {}).length ) delete activities[activitySlug];
      }
      if ( !Object.keys(activities ?? {}).length ) delete items[itemSlug];
    }
  }
  const kept = [];
  let added = 0;
  const target = (merged[system] ??= {});
  for ( const [itemSlug, activities] of Object.entries(ours) ) {
    for ( const [activitySlug, triggers] of Object.entries(activities) ) {
      for ( const [trigger, entry] of Object.entries(triggers) ) {
        const slot = ((target[itemSlug] ??= {})[activitySlug] ??= {});
        if ( slot[trigger] ) { kept.push(`${itemSlug}.${activitySlug}.${trigger}`); continue; }
        slot[trigger] = entry;
        added++;
      }
    }
  }
  return { merged, added, removed, kept };
}

/**
 * The table as it is sent to BLFX. An animation marked `yieldTo: "<type>"` is left out once BLFX's own Auto-Rec has it
 * (`map.dnd5e[type][identifier][trigger]`): a custom entry wins over BLFX's built-in one, so ours would hide it. BLFX still plays
 * the spell (its built-in entry), so readers that ask whether BLFX plays an object keep the full table. An animation with
 * `fallback` (template constants) takes them when one of its animations or sounds is `missing` (an older assets pack).
 * @param {Record<string, object[]>} table
 * @param {{ map?: object|null, missing?: (name: string) => boolean }} [options]
 * @returns {{ table: Record<string, object[]>, yielded: string[] }}   `yielded`: "identifier.trigger" left to BLFX.
 */
export function tableForBlfx(table, { map=null, missing=() => false }={}) {
  const out = {};
  const yielded = [];
  for ( const [identifier, list] of Object.entries(table ?? {}) ) {
    const kept = [];
    for ( const animation of list ?? [] ) {
      if ( animation.yieldTo && map?.dnd5e?.[animation.yieldTo]?.[identifier]?.[animation.trigger] ) {
        yielded.push(`${identifier}.${animation.trigger}`);
        continue;
      }
      const names = Object.entries(animation.params ?? {}).filter(([k]) => /^(ANIMATION|SOUND)\d$/.test(k)).map(([, v]) => v);
      const fallback = animation.fallback && names.some(n => (typeof n === "string") && missing(n));
      kept.push(fallback ? { ...animation, params: { ...animation.params, ...animation.fallback } } : animation);
    }
    if ( kept.length ) out[identifier] = kept;
  }
  return { table: out, yielded };
}

/** A short, stable fingerprint of a JSON value (to know whether the table changed since the last synchronization). */
export function fingerprint(value) {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for ( let i = 0; i < text.length; i++ ) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(36);
}
