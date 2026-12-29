/**
 * Automated Animations (AA, `autoanimations` 7.1.8) in every language — what is decided without Foundry (SPEC §17).
 *
 * AA recognizes an object by its **name** (dist/autoanimations.js:15614-15706, `handleItem`): it tries, in order, the names in
 * `overrideNames` (the activity name, then what modules add on the `aa.getRequiredData` hook), the object's name, then
 * `extraNames`. For each name, `rinseName` (spaces removed, lowercase); first an "exact match" entry whose label equals the
 * name, otherwise the first entry — longest labels first — whose rinsed label is **contained** in the rinsed name, unless one of
 * its excluded terms is too. A French world therefore finds nothing: « Boule de feu » does not contain "fireball".
 *
 * The "Automated Animation for Babele" module adds the English name (`flags.babele.originalName`, otherwise the identifier turned
 * into a name) to `overrideNames`. Limits fixed here: the formatted identifier loses apostrophes ("hunters-mark" does not contain
 * "hunter'smark"), an activity's translated name comes first, the base weapon (`baseItem`) is ignored, and an area fails when the
 * English name lands on a melee, ranged or on-token entry (AA then searches the area entries with the **translated** name,
 * 15691-15696). Here we find AA's entry ourselves with keys that have no language or punctuation, and hand it its **exact
 * label**, first: AA is bound to land on that entry.
 */

/** A comparison key: no accents, lowercase, letters and digits only ("Hunter's Mark" → "huntersmark"). */
export function normalize(text) {
  return String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** AA's `rinseName` (15512). */
export const rinse = text => String(text ?? "").replace(/\s+/g, "").toLowerCase();

/** AA's Auto-Rec menus, in the order it merges them (15519, `sortAndFilterMenus`). */
export const MENUS = Object.freeze(["melee", "range", "ontoken", "templatefx", "aura", "preset"]);

/** The menus where a placed area can find its entry without AA searching a second time (15691). */
export const AREA_MENUS = Object.freeze(["templatefx", "aura", "preset"]);

/**
 * The entries of these menus, sorted as AA sorts them: longest label first (spaces removed), stable sort.
 * @param {Record<string, object[]>} settings   `{ melee: [...], range: [...], ... }` (`aaAutorec-<menu>` settings)
 * @param {string[]} [menus]
 */
export function sortedEntries(settings, menus=MENUS) {
  const all = menus.flatMap(menu => (settings?.[menu] ?? []).filter(e => e?.label).map(e => ({ ...e, menu: e.menu ?? menu })));
  return all.sort((a, b) => b.label.replace(/\s+/g, "").length - a.label.replace(/\s+/g, "").length);
}

/** AA's search for a name (15528, `allMenuSearch`), on already sorted entries. Returns the entry, or null. */
export function aaSearch(entries, name) {
  if ( !name ) return null;
  const rinsed = rinse(name);
  const exact = entries.find(e => e.advanced?.exactMatch && (e.label === name));
  if ( exact ) return exact;
  return entries.find(e => !e.advanced?.exactMatch && rinsed.includes(rinse(e.label))
    && !(e.advanced?.excludedTerms ?? []).some(t => t && rinsed.includes(rinse(t)))) ?? null;
}

/**
 * What AA will find on its own with these names (activity, object…), area included: a melee, ranged or on-token entry found for an
 * area makes it search the area entries with the object name alone. Returns the entry, or null.
 * @param {Record<string, object[]>} settings
 * @param {{ names: string[], itemName: string, isTemplate?: boolean }} use
 */
export function aaNative(settings, { names=[], itemName="", isTemplate=false }) {
  const entries = sortedEntries(settings);
  let found = null;
  for ( const name of names ) if ( (found = aaSearch(entries, name)) ) break;
  if ( found && isTemplate && ["melee", "range", "ontoken"].includes(found.menu) ) {
    found = aaSearch(sortedEntries(settings, ["templatefx"]), itemName);
  }
  return found;
}

/**
 * Our search, on normalized keys: first an "exact" entry whose normalized label is the key, otherwise the first one (longest labels
 * first) whose normalized label is contained in the key, excluded terms honored.
 */
export function keySearch(entries, key) {
  if ( !key ) return null;
  const exact = entries.find(e => e.advanced?.exactMatch && (normalize(e.label) === key));
  if ( exact ) return exact;
  return entries.find(e => {
    if ( e.advanced?.exactMatch ) return false;
    const label = normalize(e.label);
    return label && key.includes(label) && !(e.advanced?.excludedTerms ?? []).some(t => normalize(t) && key.includes(normalize(t)));
  }) ?? null;
}

/**
 * The English keys of an object, in the order they are tried (normalized, no duplicate, without those AA already has: the displayed
 * name itself).
 *  1. the activity's English name (translated: found in the language table), like AA which tries the activity first;
 *  2. `flags.babele.originalName` (Babele sets it on every translated document);
 *  3. the object's English name from the language table (`module/names/<language>.json`);
 *  4. the dnd5e identifier (derived from the English name for the SRD and the official books);
 *  5. the base weapon, armor or tool (`system.type.baseItem`: "longsword").
 * @param {{ name?: string, activityName?: string, babeleName?: string, identifier?: string, baseItem?: string }} item
 * @param {Record<string, string>} [names]   normalized name in the world's language → English name
 */
export function englishKeys({ name="", activityName="", babeleName="", identifier="", baseItem="" }={}, names={}) {
  const own = new Set([normalize(name), normalize(activityName)]);
  const keys = [];
  const push = text => {
    const key = normalize(text);
    if ( key && !own.has(key) && !keys.includes(key) ) keys.push(key);
  };
  if ( activityName ) push(names[normalize(activityName)]);
  push(babeleName);
  push(names[normalize(name)]);
  if ( identifier && (identifier !== "new-item") ) push(identifier);
  push(baseItem);
  return keys;
}

/**
 * The entry label to give AA, or null if there is nothing to do.
 * - If AA already finds an entry with its own names (a French entry from the GM, an identical name), leave it to it.
 * - Otherwise, the first English key that finds an entry; for an area, among area entries only (AA would fail on the others, see
 *   above).
 * @param {Record<string, object[]>} settings   AA's Auto-Rec menus
 * @param {{ keys: string[], nativeNames: string[], itemName: string, isTemplate?: boolean }} use
 * @returns {{ label: string, menu: string, key: string } | null}
 */
export function resolveLabel(settings, { keys=[], nativeNames=[], itemName="", isTemplate=false }) {
  if ( aaNative(settings, { names: nativeNames, itemName, isTemplate }) ) return null;
  const entries = sortedEntries(settings, isTemplate ? AREA_MENUS : MENUS);
  for ( const key of keys ) {
    const entry = keySearch(entries, key);
    if ( entry ) return { label: entry.label, menu: entry.menu, key };
  }
  return null;
}

/**
 * SPEC §21.2 and §21.5 D1–D2 (lot 5): an entry shipped by AA carries `metaData: { default: true }`; its menu strips `metaData` from
 * an entry it saves (dist/autoanimations.js, `delete $animation.metaData`), so an entry added or edited by the GM no longer has it.
 * AA is no longer required: only its **custom** animations come before BLFX and this module.
 */
export const isDefaultEntry = entry => entry?.metaData?.default === true;

/**
 * What AA will play for this use: "custom" (`isCustomized` flags on the item or activity, or an Auto-Rec entry without the mark of
 * shipped entries), "default" (a shipped entry), or null (nothing). Its flags come first (activity, then item: `killAnim` or
 * `isEnabled: false` turn it off, `isCustomized` turns it on), then its Auto-Rec, with its own names or, when multilingual matching
 * is on, with our English keys.
 */
export function aaWhich({ itemFlags=null, activityFlags=null, autorecDisabled=false, settings={}, keys=[], nativeNames=[],
  itemName="", isTemplate=false, translate=true }) {
  for ( const flags of [activityFlags, itemFlags] ) {
    if ( !flags ) continue;
    if ( flags.killAnim || (flags.isEnabled === false) ) return null;
  }
  if ( activityFlags?.isCustomized || itemFlags?.isCustomized ) return "custom";
  if ( autorecDisabled ) return null;
  let entry = aaNative(settings, { names: nativeNames, itemName, isTemplate });
  if ( !entry && translate ) {
    const found = resolveLabel(settings, { keys, nativeNames: [], itemName, isTemplate });
    if ( found ) entry = sortedEntries(settings).find(e => (e.label === found.label) && (e.menu === found.menu)) ?? null;
  }
  if ( !entry ) return null;
  return isDefaultEntry(entry) ? "default" : "custom";
}

