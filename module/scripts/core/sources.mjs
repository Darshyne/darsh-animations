/**
 * Animation sources and their order (SPEC §23): which source plays each domain, according to what is installed and the order the GM
 * set in the "Animation sources" window. Pure: module detection is done by runtime/sources.mjs.
 *
 * - **Order**: a list of sources, the first available one able to handle the domain plays. "Automated Animations" only plays its
 *   **custom** animations, object by object: placed before a source, it goes over it; placed after, the source silences it.
 * - **BLFX always first** (user decision, 2026-11-07): it plays on its own what its Auto-Rec recognizes (attacks, spells, areas,
 *   summons, a few conditions), and every other source stays silent for those objects. Its checkbox only governs what this module
 *   asks of it (consumables, traps, walls, doors, smites).
 * - **Domain switched off**: nothing from DAS · Animations plays there (BLFX and AA carry on with what they do on their own).
 */

/** The sources, in default order. BLFX is always the first (`PINNED`); a custom AA animation goes before this module's own
 * rendering (SPEC §21.5, D2). */
export const SOURCES = Object.freeze(["blfx", "aa", "jb2a", "tokenmagic", "native"]);

/** The source pinned at the head of the order: it cannot be moved. */
export const PINNED = "blfx";

/** The domains of the window, and the sources able to play them (in default order). */
export const DOMAINS = Object.freeze({
  strikes: ["aa", "blfx", "jb2a"],
  conditions: ["blfx", "jb2a"],
  consumables: ["aa", "blfx", "jb2a", "tokenmagic", "native"],
  traps: ["blfx", "jb2a", "tokenmagic", "native"],
  walls: ["aa", "blfx", "jb2a"],
  areas: ["aa", "blfx", "jb2a", "tokenmagic"],
  doors: ["blfx", "jb2a"],
  summons: ["blfx", "jb2a"]
});

/** The domains where BLFX plays on its own (its Auto-Rec), without this module asking it. */
export const BLFX_OWN = Object.freeze(["strikes", "conditions", "areas", "summons"]);

/** The orders of the old "renderer" setting ("starting from…"). */
const LEGACY_CHAIN = Object.freeze(["blfx", "jb2a", "tokenmagic", "native"]);

/** The default value: default order, everything on. */
export function defaultSources() {
  return { order: [...SOURCES], off: [], domains: Object.fromEntries(Object.keys(DOMAINS).map(d => [d, true])) };
}

/**
 * A read value, completed: order with no duplicate or unknown, missing sources added at their default place, missing domains
 * switched on. Accepts null (returns the default).
 */
export function normalizeSources(value) {
  const base = defaultSources();
  if ( !value || (typeof value !== "object") ) return base;
  const order = [...new Set((Array.isArray(value.order) ? value.order : []).filter(s => SOURCES.includes(s)))];
  for ( const s of SOURCES ) {
    if ( order.includes(s) ) continue;
    // A forgotten source takes its default place back: after the source preceding it in the default order.
    const before = SOURCES.slice(0, SOURCES.indexOf(s)).reverse().find(p => order.includes(p));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, s);
  }
  // BLFX always first.
  order.splice(order.indexOf(PINNED), 1);
  order.unshift(PINNED);
  const off = [...new Set((Array.isArray(value.off) ? value.off : []).filter(s => SOURCES.includes(s)))];
  const domains = { ...base.domains };
  for ( const d of Object.keys(DOMAINS) ) if ( value.domains?.[d] === false ) domains[d] = false;
  return { order, off, domains };
}

/**
 * The value drawn from the old settings (before the window): `renderer` (« auto », « from… » or « none »), `strikes`,
 * `conditions`.
 */
export function migrateSources({ renderer="auto", strikes=true, conditions=true }={}) {
  const value = defaultSources();
  // "Starting from JB2A": the sources before it are switched off; "none": the domains it governed are switched off.
  if ( renderer === "none" ) {
    for ( const d of ["consumables", "traps", "walls", "areas", "doors", "summons"] ) value.domains[d] = false;
  } else if ( LEGACY_CHAIN.includes(renderer) ) {
    value.off = LEGACY_CHAIN.slice(0, LEGACY_CHAIN.indexOf(renderer));
  }
  if ( strikes === false ) value.domains.strikes = false;
  if ( conditions === false ) value.domains.conditions = false;
  // BLFX stays first: the old « AA custom yields to BLFX » and « conditions even with BLFX » settings are gone (2026-12-07).
  return value;
}

/** Does `a` come before `b` in the order? */
export function ranksBefore(value, a, b) {
  const order = normalizeSources(value).order;
  return order.indexOf(a) < order.indexOf(b);
}

/**
 * The sources usable for a domain, in the set order: switched on, present (`available`) and able to do it. Empty when the domain
 * is switched off. "native" is always present.
 * @param {string} domain
 * @param {object} value                 the `sources` setting
 * @param {Record<string, boolean>} available
 */
export function sourceChain(domain, value, available={}) {
  const v = normalizeSources(value);
  if ( !DOMAINS[domain] || (v.domains[domain] === false) ) return [];
  return v.order.filter(s => DOMAINS[domain].includes(s) && !v.off.includes(s) && ((s === "native") || available[s]));
}

/**
 * The source that plays a domain **for what this module plays itself**: the first of the chain, without Automated Animations (which
 * only plays its custom animations, object by object). null: nothing.
 */
export function pickSource(domain, value, available={}) {
  return sourceChain(domain, value, available).find(s => s !== "aa") ?? null;
}

/**
 * Does this module's `own` source stay silent before BLFX, for an object BLFX's Auto-Rec recognizes? Yes in the domains where BLFX
 * plays on its own: BLFX is always first, even unchecked (its checkbox only governs what this module asks of it).
 */
export function yieldsToBlfx(domain, own) {
  return BLFX_OWN.includes(domain) && (own !== PINNED);
}

/**
 * The window's table: per domain, the source that will play what this module plays, and the remarks. `notes`: "blfxFirst" (active
 * BLFX first plays what its Auto-Rec recognizes), "aaFirst" (custom AA goes first), "off",
 * "nothing" (no usable source).
 */
export function sourceTable(value, available={}) {
  const v = normalizeSources(value);
  return Object.keys(DOMAINS).map(domain => {
    const capable = DOMAINS[domain];
    if ( v.domains[domain] === false ) return { domain, on: false, source: null, capable, notes: ["off"] };
    const chain = sourceChain(domain, v, available);
    const source = chain.find(s => s !== "aa") ?? null;
    const notes = [];
    if ( !source ) notes.push("nothing");
    if ( available.blfx && source && (source !== PINNED) && yieldsToBlfx(domain, source) ) notes.push("blfxFirst");
    if ( chain.includes("aa") && source && ranksBefore(v, "aa", source) ) notes.push("aaFirst");
    return { domain, on: true, source, capable, notes };
  });
}

/** Moves a source one step (`delta` −1 up, +1 down). Returns a new value. */
export function moveSource(value, source, delta) {
  const v = normalizeSources(value);
  const i = v.order.indexOf(source);
  const j = i + delta;
  if ( (i < 0) || (j < 0) || (j >= v.order.length) ) return v;
  const order = [...v.order];
  [order[i], order[j]] = [order[j], order[i]];
  return normalizeSources({ ...v, order });
}

/** Places a source before another (drag and drop). Returns a new value. */
export function placeSource(value, source, before) {
  const v = normalizeSources(value);
  if ( (source === before) || !v.order.includes(source) ) return v;
  const order = v.order.filter(s => s !== source);
  const at = before ? order.indexOf(before) : -1;
  order.splice(at < 0 ? order.length : at, 0, source);
  return normalizeSources({ ...v, order });
}

/**
 * The modules to show on a source's line: `groups` is a list of groups of ids, each group gathering the versions of one content
 * (Patreon then free). From a group, the installed versions are shown; none installed: the free one alone (the last), so that
 * "missing" is not displayed next to the version the GM uses.
 * @param {string[][]} groups
 * @param {Record<string, { installed?: boolean }>} modules
 * @returns {string[]}
 */
export function shownModules(groups=[], modules={}) {
  return groups.flatMap(group => {
    const installed = group.filter(id => modules[id]?.installed);
    return installed.length ? installed : group.slice(-1);
  });
}

/**
 * The detection remarks (pure, from the modules' state): `modules` by id → `{ installed, active }`, plus the settings read from
 * BLFX. Returns a list of `{ level: "warn"|"info", key, data? }` (language keys `DARSHANIM.Sources.Notes.<key>`).
 * `blfxConditions`: BLFX's setting « BLFX Status Condition Animation » (the conditions it animates follow it, runtime/conditions.mjs).
 */
export function detectionNotes({ modules={}, sequencer=false, blfxCustomUpdates=true, blfxAutoRec=true, blfxConditions=true }={}) {
  const on = id => !!modules[id]?.active;
  const installedOff = id => !!modules[id]?.installed && !modules[id]?.active;
  const notes = [];
  // PSFX exists as two modules (free `psfx`, Patreon `psfx-patreon`): either one is enough for sounds.
  const psfx = ["psfx", "psfx-patreon"];
  const needSequencer = ["boss-loot-assets-premium", "JB2A_DnD5e", "jb2a_patreon", ...psfx].filter(on);
  if ( needSequencer.length && !sequencer ) notes.push({ level: "warn", key: "NoSequencer" });
  if ( on("JB2A_DnD5e") && on("jb2a_patreon") ) notes.push({ level: "info", key: "BothJb2a" });
  if ( (on("JB2A_DnD5e") || on("jb2a_patreon")) && !psfx.some(on) ) notes.push({ level: "info", key: "NoPsfx" });
  if ( on("boss-loot-assets-premium") && !blfxCustomUpdates ) notes.push({ level: "warn", key: "BlfxUpdates" });
  if ( on("boss-loot-assets-premium") && !blfxAutoRec ) notes.push({ level: "info", key: "BlfxAutoRecOff" });
  if ( on("boss-loot-assets-premium") ) notes.push({ level: "info", key: blfxConditions ? "BlfxConditionsOn" : "BlfxConditionsOff" });
  if ( !["boss-loot-assets-premium", "JB2A_DnD5e", "jb2a_patreon", "tokenmagic"].some(on) ) notes.push({ level: "info", key: "OnlyNative" });
  for ( const id of ["boss-loot-assets-premium", "JB2A_DnD5e", "jb2a_patreon", ...psfx, "tokenmagic", "sequencer"] ) {
    if ( installedOff(id) ) notes.push({ level: "info", key: "InstalledOff", data: { id } });
  }
  return notes;
}
