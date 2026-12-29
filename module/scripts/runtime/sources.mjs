/**
 * Animation sources in the game (SPEC §23): the world setting `sources` (order, sources turned off, domains), what is installed,
 * and the source of each domain. The choices are pure (core/sources.mjs). Until the GM saves the window, the value is drawn from the
 * old settings (`renderer`, `strikes`, `conditions`), kept hidden for that reading.
 */

import { AA, BLFX, JB2A, MODULE_ID, PSFX, aaActive, blfxActive, jb2aActive } from "./shared.mjs";
import { BLFX_CONDITION_SETTING } from "./blfxmap.mjs";
import { migrateSources, normalizeSources, pickSource, ranksBefore, sourceChain, yieldsToBlfx }
  from "../core/sources.mjs";

export const SOURCES_SETTING = "sources";
const TOKENMAGIC = "tokenmagic";
const tokenMagicOn = () => !!(game.modules.get(TOKENMAGIC)?.active && globalThis.TokenMagic);

const read = key => { try { return game.settings.get(MODULE_ID, key); } catch { return undefined; } };

/** What is there to play, by source. */
export function available() {
  return { blfx: blfxActive(), aa: aaActive(), jb2a: jb2aActive(), tokenmagic: tokenMagicOn(), native: true };
}

/** The value in force (completed), saved or drawn from the old settings. */
export function sourcesValue() {
  const stored = read(SOURCES_SETTING);
  if ( stored && (typeof stored === "object") && Array.isArray(stored.order) ) return normalizeSources(stored);
  return normalizeSources(migrateSources({ renderer: read("renderer"), strikes: read("strikes"), conditions: read("conditions") }));
}

/** The usable sources of a domain, in order. */
export const chain = domain => sourceChain(domain, sourcesValue(), available());
/** The source this module uses for a domain (without AA), or null. */
export const pick = domain => pickSource(domain, sourcesValue(), available());
/** Is the domain switched on? */
export const domainOn = domain => sourcesValue().domains[domain] !== false;
/** `a` before `b` in the set order? */
export const before = (a, b) => ranksBefore(sourcesValue(), a, b);
/** Does our source `own` stay silent before BLFX in this domain (for an object BLFX recognizes)? */
export const yieldBlfx = (domain, own) => yieldsToBlfx(domain, own);

/** The domain of a use seen by Automated Animations. */
export function domainOf(item, { isTemplate=false }={}) {
  if ( isTemplate ) return "areas";
  return (item?.type === "consumable") ? "consumables" : "strikes";
}

/** A module's state for the window. */
function moduleState(id) {
  const mod = game.modules.get(id);
  return { id, installed: !!mod, active: !!mod?.active, title: mod?.title ?? id, version: mod?.version ?? null };
}

/** What the window shows of the detection. */
export function detection() {
  const ids = ["sequencer", BLFX, ...JB2A, ...PSFX, TOKENMAGIC, AA];
  const modules = Object.fromEntries(ids.map(id => [id, moduleState(id)]));
  let blfxCustomUpdates = true, blfxAutoRec = true;
  // Read as the game reads it (runtime/blfxmap.mjs), without asking whether BLFX is active: the note shows only when it is.
  try { blfxCustomUpdates = !!game.settings.get(BLFX, "blfxCustomAutoRecUpdates"); } catch {}
  try { blfxAutoRec = game.settings.get(BLFX, "blfxAutoRecognition") !== false; } catch {}
  let blfxConditions = true;
  try { blfxConditions = game.settings.get(BLFX, BLFX_CONDITION_SETTING) !== false; } catch {}
  return { modules, sequencer: !!globalThis.Sequence, blfxCustomUpdates, blfxAutoRec, blfxConditions, available: available() };
}

/** Saves a value (GM). */
export async function saveSources(value) {
  await game.settings.set(MODULE_ID, SOURCES_SETTING, normalizeSources(value));
}

/** For the scenarios: without argument returns the value; with `value` (object or old renderer name) applies it and returns the old one. */
export async function sourcesSetting({ value }={}) {
  const before = sourcesValue();
  if ( value === undefined ) return before;
  const next = (typeof value === "string") ? { ...migrateSources({ renderer: value }), domains: before.domains } : value;
  if ( (typeof value === "string") && (value !== "none") ) {
    for ( const d of ["consumables", "traps", "walls", "areas", "doors", "summons"] ) next.domains[d] = true;
  }
  await saveSources(next);
  return before;
}

export function registerSources(onChange=() => {}) {
  game.settings.register(MODULE_ID, SOURCES_SETTING, {
    scope: "world", config: false, type: Object, default: null, onChange: () => onChange()
  });
}
