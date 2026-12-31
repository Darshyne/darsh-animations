/**
 * BLFX's built-in Auto-Rec table (`ANIMATION_MAP`, scripts/animationMap.js), read once at `ready` on each client: to know whether
 * BLFX will play an object (areas without BLFX, Automated Animations staying silent before BLFX).
 */
import { BLFX, blfxActive, log } from "./shared.mjs";
import { animations } from "./registry.mjs";
import { blfxKnows } from "../core/areas.mjs";
import { ANIMATION_MAP_LEGACY_PATH, ANIMATION_MAP_PATH } from "../core/blfx.mjs";

let blfxMap = null;

export async function loadBlfxMap() {
  if ( !blfxActive() ) return null;
  try { blfxMap = (await import(foundry.utils.getRoute(ANIMATION_MAP_PATH)))?.ANIMATION_MAP ?? null; }
  catch(err) { log("BLFX animation map unreadable", err); blfxMap = null; }
  return blfxMap;
}

let legacyMap = null;

/** BLFX's own table for some spells of the 2014 SRD; null in a BLFX without it. Read once at `ready`, then given by `blfxLegacy`. */
export async function loadBlfxLegacy() {
  if ( !blfxActive() ) return null;
  try { legacyMap = (await import(foundry.utils.getRoute(ANIMATION_MAP_LEGACY_PATH)))?.ANIMATION_MAP_LEGACY ?? null; }
  catch(err) { log("BLFX animation map of the 2014 SRD unreadable", err); legacyMap = null; }
  return legacyMap;
}
export const blfxLegacy = () => legacyMap;

/** BLFX's world setting « BLFX Status Condition Animation » (scripts/settings.js, visible, default on). */
export const BLFX_CONDITION_SETTING = "blfxConditionAnimation";

/**
 * Does BLFX play its own condition loops? With the setting on, its `createActiveEffect` hook (`_afterActiveEffect` →
 * `BlfxMacroExecutor.callConditionMacro`) puts a loop on a status set without an item (by hand, by DAS · Core…); with it off,
 * `callConditionMacro` returns at once (checked in BLFX 3.6.2). Read carefully: a missing setting counts as on, so nothing plays twice.
 */
export function blfxPlaysConditions() {
  if ( !blfxActive() ) return false;
  try { return game.settings.get(BLFX, BLFX_CONDITION_SETTING) !== false; } catch { return true; }
}

/** Will BLFX play this object (its Auto-Rec on, the object in its table or in the custom Auto-Rec)? */
export function blfxPlays(item) {
  if ( !blfxActive() || (item?.documentName !== "Item") ) return false;
  let auto = true;
  try { auto = game.settings.get(BLFX, "blfxAutoRecognition") !== false; } catch { auto = true; }
  const identifier = item.system?.identifier ?? null;
  if ( !auto && !identifier?.startsWith("blfx-") ) return false;
  return blfxKnows(blfxMap, { type: item.type, name: item.name, identifier, baseItem: item.system?.type?.baseItem ?? null },
    { custom: Object.keys(animations()) });
}
