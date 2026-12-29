/**
 * Automated Animations (AA, `autoanimations`) in every language, without duplicating BLFX or what this module plays itself
 * (SPEC §17). Nothing is written: neither in AA's settings nor on objects.
 *
 * - **Names** (`aaNames` setting): on the `aa.getRequiredData` hook (dist/autoanimations.js:108874, called on the live object before
 *   the search), if AA finds nothing with its own names, its entry is found again through the object's English keys (Babele original
 *   name, language table `module/names/<language>.json`, dnd5e identifier, base weapon — core/aa.mjs) and its exact label is put
 *   first in `overrideNames`. Replaces the "Automated Animation for Babele" module.
 * - **Source order** (the « Animation sources » window, SPEC §23): at the hook `AutomatedAnimations-WorkflowStart` (15848), AA
 *   stops (`stopWorkflow`, read at 15850) before whatever comes first. Does not cover AA's critical-hit animation, played earlier
 *   (108966).
 * - **`aaPlays`**: the consumables, areas and walls this module plays itself stay silent when AA plays them (same computation,
 *   same world settings, on the GM's side).
 */

import { AA, MODULE_ID, aaActive, blfxActive, log } from "./shared.mjs";
import { blfxPlays } from "./blfxmap.mjs";
import { MENUS, englishKeys, normalize, resolveLabel, aaWhich } from "../core/aa.mjs";
import { renderer } from "./renderer.mjs";
import { before, chain, domainOf, pick } from "./sources.mjs";
import { summonsWouldPlay } from "./summons.mjs";
import { identifiersOf, silenced } from "./registry.mjs";

/**
 * "Will the attack rendering play this object?" (runtime/strikes.mjs, `strikesWouldPlay`), received in `registerAA`: that rendering
 * already imports this file (`aaPlays`, `englishKeysOf`), importing it back here would make a cycle.
 */
let strikesWouldPlay = () => false;

/** Mark set on the data of an AA call made by this module for a smite (read in `AutomatedAnimations-WorkflowStart`). */
export const SMITE_MARK = "darshAnimationsSmite";

/** Normalized name in the world's language → English name (module/names/<language>.json, plus what other modules add). */
const names = {};
const added = [];

/** Loads the table of the client's language (if there is one), then the additions. */
async function loadNames() {
  const lang = game.i18n.lang;
  if ( lang && (lang !== "en") ) {
    try {
      const response = await fetch(foundry.utils.getRoute(`modules/${MODULE_ID}/names/${lang}.json`));
      if ( response.ok ) Object.assign(names, (await response.json())?.names ?? {});
    } catch { /* no table for this language */ }
  }
  for ( const map of added ) Object.assign(names, map);
}

/**
 * Adds names (name in the world's language → English name), for a language without a table or homebrew objects:
 * `api.aa.addNames({ "Flèche de givre": "Ice Knife" })`.
 */
export function addNames(map={}) {
  const normalized = Object.fromEntries(Object.entries(map).map(([local, english]) => [normalize(local), String(english)]));
  added.push(normalized);
  Object.assign(names, normalized);
  return Object.keys(normalized).length;
}

/** AA's Auto-Rec menus (world settings). */
function autorec() {
  const out = {};
  for ( const menu of MENUS ) {
    try { out[menu] = game.settings.get(AA, `aaAutorec-${menu}`) ?? []; } catch { out[menu] = []; }
  }
  return out;
}

const setting = key => { try { return game.settings.get(MODULE_ID, key); } catch { return true; } };

/** The English keys of an object and its activity. */
function keysOf(item, activity=null) {
  // An object that plays as another (per-item choice, journal §34): the identifiers it plays as come first, so a variant reaches its
  // model's entry in AA (a GM's custom one; shipped entries give way to this module anyway).
  const playsAs = identifiersOf(item).slice(1).map(normalize).filter(Boolean);
  return [...new Set([...playsAs, ...englishKeys({
    name: item?.name, activityName: activity?.name, babeleName: item?.flags?.babele?.originalName,
    identifier: item?.system?.identifier, baseItem: item?.system?.type?.baseItem
  }, names)])];
}

/**
 * All the English keys of an object, its own name included (normalized): for the attack rendering (runtime/strikes.mjs), which
 * searches by identifier, Babele original name, language table, then name.
 */
export function englishKeysOf(item, activity=null) {
  // An object that plays as another (per-item choice, alias): the identifiers it plays as come first.
  const playsAs = identifiersOf(item).slice(1).map(normalize);
  return [...new Set([...playsAs, ...keysOf(item, activity), normalize(item?.system?.identifier), normalize(item?.name)].filter(Boolean))];
}

/** The names AA tries on its own: the activity (except "heal" / "summon", 108967), then the object. */
function nativeNamesOf(item, activity=null) {
  const out = [];
  if ( activity?.name && !["heal", "summon"].includes(activity.name.trim()) ) out.push(activity.name);
  if ( item?.name ) out.push(item.name);
  return out;
}

/** `aa.getRequiredData`: gives AA the object's English label, first. */
function onRequiredData(data) {
  if ( !setting("aaNames") || data?.activeEffect ) return;
  const item = data?.item;
  if ( !item?.name || (item.documentName !== "Item") ) return;
  const nativeNames = [...(data.overrideNames ?? []), item.name, ...(data.extraNames ?? [])];
  const found = resolveLabel(autorec(), { keys: keysOf(item, data.activity), nativeNames, itemName: item.name,
    isTemplate: !!data.isTemplate });
  if ( !found ) return;
  data.overrideNames ??= [];
  data.overrideNames.unshift(found.label);
  log(`Automated Animations: ${item.name} → "${found.label}" (${found.menu}, by ${found.key})`);
}

/**
 * Will DAS · Animations (or BLFX) play this use? Then a **shipped** AA entry stays silent (SPEC §21.5 D1–D2): areas and consumables
 * by the current renderer (runtime/renderer.mjs), attacks, spells and features by runtime/strikes.mjs, a summoned creature's
 * appearance by runtime/summons.mjs (at the `dnd5e.postSummon` of the summon activity).
 */
function dasPlays(item, activity, isTemplate) {
  if ( blfxPlays(item) ) return true;
  if ( isTemplate ) return pick("areas") !== null;
  if ( item.type === "consumable" ) return renderer() !== null;
  if ( activity?.type === "summon" ) return summonsWouldPlay();
  return strikesWouldPlay(item, activity);
}

/**
 * `AutomatedAnimations-WorkflowStart`: AA only plays its **custom** animations (lot 5). A shipped entry stays silent as soon as
 * DAS · Animations or BLFX plays the object. A custom animation follows its place in the order of the "Animation sources" window
 * (SPEC §23): it stays silent before BLFX, always first (for an object BLFX recognizes), before a source of this module placed
 * ahead of it (which has something for the object), and always when AA is switched off in the window.
 */
function onWorkflowStart(data, animation) {
  // A smite this module itself entrusts to AA (runtime/smites.mjs): AA plays.
  if ( data?.[SMITE_MARK] || !animation ) return;
  if ( data?.activeEffect ) return onEffectStart(data);
  const item = data?.item;
  if ( item?.documentName !== "Item" ) return;
  const activity = data.activity ?? null;
  const isTemplate = !!data.isTemplate;
  const kind = aaKind(item, { activity, isTemplate });
  // A per-item choice « none »: AA's shipped entries stay quiet too (a GM's own custom animation still plays).
  if ( (kind !== "custom") && silenced(item) ) {
    data.stopWorkflow = true;
    log(`Automated Animations: ${item.name} (default entry) silenced by a per-item choice`);
    return;
  }
  if ( kind === "custom" ) {
    if ( aaPlays(item, { activity, isTemplate }) ) return;
    const off = !chain(domainOf(item, { isTemplate })).includes("aa");
    const other = blfxPlays(item) ? "BLFX" : (dasPlays(item, activity, isTemplate) ? "DAS · Animations" : null);
    if ( !off && !other ) return;
    data.stopWorkflow = true;
    log(`Automated Animations: ${item.name} (custom) ${off ? "turned off in the sources window" : `left to ${other}`}`);
    return;
  }
  if ( !dasPlays(item, activity, isTemplate) ) return;
  data.stopWorkflow = true;
  log(`Automated Animations: ${item.name} (default entry) left to ${blfxPlays(item) ? "BLFX" : "DAS · Animations"}`);
}

/**
 * The object an active effect comes from: the one that carries it, otherwise the one its `origin` names (a spell cast on self or
 * on a target; the origin may also be the object's activity). null: not found.
 */
function effectOriginItem(effect) {
  if ( effect?.parent?.documentName === "Item" ) return effect.parent;
  let origin = null;
  try { origin = effect?.origin ? fromUuidSync(effect.origin, { strict: false }) : null; } catch { origin = null; }
  if ( origin?.documentName === "Item" ) return origin;
  if ( origin?.item?.documentName === "Item" ) return origin.item;
  return (origin?.parent?.documentName === "Item") ? origin.parent : null;
}

/**
 * An AA **active effect** animation (its "Active Effects" menu, `createActiveEffect`): AA passes the effect itself, not the object,
 * to `AutomatedAnimations-WorkflowStart`. When BLFX plays the object the effect comes from (Detect Magic, issue #16, SPEC §32), AA
 * stays silent, shipped or custom: BLFX is always first (SPEC §23).
 */
function onEffectStart(data) {
  const item = effectOriginItem(data.item);
  if ( !item || !blfxPlays(item) ) return;
  data.stopWorkflow = true;
  log(`Automated Animations: effect ${data.item?.name ?? "?"} of ${item.name} left to BLFX`);
}

/** What AA will play: "custom", "default" or null (core/aa.mjs, `aaWhich`). */
export function aaKind(item, { activity=null, isTemplate=false }={}) {
  if ( !aaActive() || (item?.documentName !== "Item") ) return null;
  let autorecDisabled = false;
  try { autorecDisabled = !!game.settings.get(AA, "disableAutoRec"); } catch {}
  return aaWhich({
    itemFlags: item.flags?.autoanimations ?? null, activityFlags: activity?.flags?.autoanimations ?? null, autorecDisabled,
    settings: autorec(), keys: keysOf(item, activity), nativeNames: nativeNamesOf(item, activity), itemName: item.name, isTemplate,
    translate: !!setting("aaNames")
  });
}

/**
 * Will AA play this use **with a custom animation**? Then this module stays silent (attacks, spells, consumables, areas, walls,
 * smites). A shipped AA entry does not count: it is the one that stays silent (lot 5). According to the order of the "Animation
 * sources" window (SPEC §23): false when AA is switched off there, when BLFX (always first) recognizes the object, or when this
 * module's source for this domain (except BLFX, counted through its Auto-Rec) is placed before AA.
 * @param {Item} item
 * @param {{ activity?: object, isTemplate?: boolean, ignoreBlfx?: boolean, domain?: string }} [options]   `ignoreBlfx`: do not stay
 *   silent before BLFX (smites, which BLFX does not play when it has no damage animation for them); `domain`: that of the window
 *   (deduced from the object otherwise)
 */
export function aaPlays(item, { activity=null, isTemplate=false, ignoreBlfx=false, domain=null }={}) {
  if ( !aaActive() || (item?.documentName !== "Item") ) return false;
  const d = domain ?? domainOf(item, { isTemplate });
  if ( !chain(d).includes("aa") ) return false;
  if ( !ignoreBlfx && blfxActive() && blfxPlays(item) ) return false;
  if ( aaKind(item, { activity, isTemplate }) !== "custom" ) return false;
  const own = pick(d);
  return !(own && (own !== "blfx") && before(own, "aa"));
}

/**
 * The names to give AA when this module calls it itself (`AutomatedAnimations.playAnimation`, dist/autoanimations.js:18736): this
 * public function does not go through `aa.getRequiredData`, but its search reads `overrideNames` (15661). The English label found
 * through our keys first (`aaNames` setting), then the activity name as AA adds it itself.
 */
export function aaOverrideNames(item, activity=null) {
  const out = [];
  if ( setting("aaNames") ) {
    const nativeNames = nativeNamesOf(item, activity);
    const found = resolveLabel(autorec(), { keys: keysOf(item, activity), nativeNames, itemName: item?.name ?? "" });
    if ( found ) out.push(found.label);
  }
  if ( activity?.name && !["heal", "summon"].includes(activity.name.trim()) ) out.push(activity.name);
  return out;
}

/**
 * To check (GM, MCP connector): what AA will find for an object. `item`: uuid; `activity`: activity id (optional).
 * Returns the English keys, what AA finds on its own, our label, and whether this module will stay silent.
 */
export async function aaResolve({ item, activity=null, isTemplate=false }={}) {
  const doc = await fromUuid(item);
  if ( !doc ) return { error: `item not found: ${item}` };
  const act = activity ? doc.system?.activities?.get(activity) : null;
  const settings = autorec();
  const nativeNames = nativeNamesOf(doc, act);
  return {
    active: aaActive(), name: doc.name, keys: keysOf(doc, act), nativeNames,
    label: resolveLabel(settings, { keys: keysOf(doc, act), nativeNames, itemName: doc.name, isTemplate }),
    kind: aaKind(doc, { activity: act, isTemplate }), plays: aaPlays(doc, { activity: act, isTemplate }), blfx: blfxPlays(doc),
    names: Object.keys(names).length
  };
}

/** @param {{ strikesWouldPlay?: (item: Item, activity?: object) => boolean }} [options]   see `strikesWouldPlay` above */
export function registerAA({ strikesWouldPlay: wouldPlay=null }={}) {
  if ( wouldPlay ) strikesWouldPlay = wouldPlay;
  game.settings.register(MODULE_ID, "aaNames", {
    name: "DARSHANIM.Settings.AaNames.Name", hint: "DARSHANIM.Settings.AaNames.Hint",
    scope: "world", config: true, type: Boolean, default: true
  });
  Hooks.on("aa.getRequiredData", data => {
    try { onRequiredData(data); } catch(err) { console.error(`${MODULE_ID} | Automated Animations names`, err); }
  });
  Hooks.on("AutomatedAnimations-WorkflowStart", (data, animation) => {
    try { onWorkflowStart(data, animation); } catch(err) { console.error(`${MODULE_ID} | Automated Animations and BLFX`, err); }
  });
  Hooks.once("ready", () => loadNames());
}
