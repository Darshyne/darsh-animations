/**
 * The table poured into BLFX's custom Auto-Rec, on the active GM.
 *
 * BLFX's public entry point (bossLootFx.js:19): `Hooks.callAll("blfx.register.CustomAutoRec", resources, module, version)`. BLFX
 * only listens to it if its world setting « BLFX Custom Auto-Rec Updates » (`blfxCustomAutoRecUpdates`, default: no) is checked,
 * and only for a version newer than the last recorded one (`blfxCustomAutoRecVersion`); it then REPLACES the whole custom Auto-Rec
 * (apps/CustomAutoRecApi.js, `importFromJson`). Hence the merge done here (core/blfx.mjs, `mergeInto`): we give it back its own,
 * plus ours. End of the import: its hook `boss-loot-assets-premium.customAutoRecChanged`.
 */

import { buildEntries, fingerprint, mergeInto, tableForBlfx, TEMPLATES } from "../core/blfx.mjs";
import { animations, sources } from "./registry.mjs";
import { loadBlfxMap } from "./blfxmap.mjs";
import { BLFX, MODULE_ID, loc, log } from "./shared.mjs";

/** BLFX's assets pack 02 and the version that brought the names our table uses (portal, transmutation circle). */
const PACK02 = { id: "blfx-assets-pack02", prefix: "blfx02.", minimum: "1.0.4" };

/** Is this Sequencer name from pack 02 while that pack is missing, off or older? Its entry then takes its `fallback`. */
function missingAsset(name) {
  if ( !name.startsWith(PACK02.prefix) ) return false;
  const pack = game.modules.get(PACK02.id);
  return !pack?.active || foundry.utils.isNewerVersion(PACK02.minimum, pack.version ?? "0");
}

/**
 * The table sent to BLFX (core/blfx.mjs, `tableForBlfx`): without what BLFX now animates itself, with the fallbacks of a missing
 * pack. Read from BLFX's map and the installed pack, so a world where BLFX or its pack is updated later gets a new signature.
 */
export async function blfxTable() {
  return tableForBlfx(animations(), { map: await loadBlfxMap(), missing: missingAsset });
}

/** The fingerprint of what would be sent: the table as BLFX gets it (shipped and registered, runtime/registry.mjs) and our version. */
export async function currentSignature() {
  const { table } = await blfxTable();
  return `${game.modules.get(MODULE_ID)?.version}+${fingerprint({ animations: table, sources: sources() })}`;
}

/** The items that carry an identifier of the table: those of the world, of the world actors and of the source compendiums. */
export async function collectItems(table=animations()) {
  const wanted = new Set(Object.keys(table));
  const found = new Map();
  const take = item => {
    const identifier = item?.system?.identifier;
    if ( !wanted.has(identifier) ) return;
    const activities = (item.system.activities?.contents ?? []).map(a => ({ id: a.id, name: a.name, type: a.type,
      ownName: a._source?.name || null }));
    found.set(`${identifier}|${item.name}|${activities.map(a => a.name).join(",")}`, { name: item.name, identifier, activities });
  };
  for ( const item of game.items ) take(item);
  for ( const actor of game.actors ) for ( const item of actor.items ) take(item);
  for ( const id of sources() ) {
    const pack = game.packs.get(id);
    if ( !pack ) continue;
    // The full documents: Babele translates names and activities on load, and it is the translated name BLFX will read.
    for ( const doc of await pack.getDocuments() ) {
      if ( doc.documentName === "Actor" ) for ( const item of doc.items ) take(item);
      else take(doc);
    }
  }
  return [...found.values()];
}

/**
 * The default title of each activity type in each installed language (language files of the system and of the active modules): the
 * name an activity without a name takes on a client of that language (core/blfx.mjs, `activityNames`).
 */
export async function activityTitles() {
  const keys = Object.entries(CONFIG.DND5E?.activityTypes ?? {}).map(([type, c]) => [type, c?.documentClass?.metadata?.title]).filter(([, k]) => k);
  const titles = Object.fromEntries(keys.map(([type, key]) => [type, [game.i18n.localize(key)]]));
  const files = [game.system, ...game.modules.filter(m => m.active)].flatMap(p => Array.from(p.languages ?? []).map(l => l.path)).filter(Boolean);
  for ( const path of new Set(files) ) {
    let flat;
    try { flat = foundry.utils.flattenObject(await foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(path))); }
    catch(err) { continue; }
    for ( const [type, key] of keys ) {
      const value = flat[key];
      if ( (typeof value === "string") && value.trim() && !value.includes("{") ) titles[type].push(value);
    }
  }
  return Object.fromEntries(Object.entries(titles).map(([type, list]) => [type, [...new Set(list)]]));
}

/** The BLFX editor templates, read from its macro compendium. */
export async function loadTemplates() {
  const pack = game.modules.get(BLFX)?.packs?.find(p => p.type === "Macro");
  const macros = pack ? await game.packs.get(pack.id)?.getDocuments() : [];
  const byName = new Map((macros ?? []).map(m => [m.name, m.command]));
  return Object.fromEntries(Object.entries(TEMPLATES).map(([key, t]) => [key, byName.get(t.macro)]).filter(([, c]) => c));
}

/**
 * Pours the table into BLFX. Without `force`, does nothing if it has not changed since last time.
 * @returns {Promise<object>}  The report (also written to the console).
 */
export async function sync({ force=false }={}) {
  if ( !game.user.isActiveGM ) return { skipped: "not the active GM" };
  if ( !game.modules.get(BLFX)?.active ) return { skipped: "BLFX inactive" };
  const signature = await currentSignature();
  if ( !force && (game.settings.get(MODULE_ID, "applied") === signature) ) return { skipped: "up to date", signature };
  if ( !game.settings.get(BLFX, "blfxCustomAutoRecUpdates") ) {
    ui.notifications.warn(loc("Sync.Interdit"), { permanent: true });
    return { skipped: "BLFX setting \"Custom Auto-Rec Updates\" is off" };
  }

  const { table, yielded } = await blfxTable();
  const items = await collectItems(table);
  const templates = await loadTemplates();
  const version = game.modules.get(MODULE_ID).version;
  const titles = await activityTitles();
  const { entries, problems } = buildEntries({ items, table, templates, version, titles });
  const existing = game.settings.get(BLFX, "blfxCustomAutoRecognition") ?? {};
  const { merged, added, removed, kept } = mergeInto(existing, entries, game.system.id);

  // BLFX requires a version newer than the last recorded one: the time as the last segment makes it always new.
  const stamp = `${version}.${Date.now()}`;
  const done = new Promise(resolve => {
    const id = Hooks.once(`${BLFX}.customAutoRecChanged`, resolve);
    setTimeout(() => { Hooks.off(`${BLFX}.customAutoRecChanged`, id); resolve(null); }, 10000);
  });
  Hooks.callAll("blfx.register.CustomAutoRec", { flags: { [BLFX]: { customAutoRecognition: true } }, customAutoRecognition: merged },
    MODULE_ID, stamp);
  const changed = await done;

  const report = { items: items.length, added, removed, kept, yielded, problems, imported: !!changed };
  if ( changed ) await game.settings.set(MODULE_ID, "applied", signature);
  log("BLFX sync", report);
  if ( problems.length ) ui.notifications.warn(loc("Sync.Problemes", { n: problems.length }));
  if ( !changed ) ui.notifications.error(loc("Sync.Echec"));
  return report;
}
