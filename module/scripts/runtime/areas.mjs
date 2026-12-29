/**
 * Area effects without BLFX (SPEC §15, §17): when BLFX is not there, or does not recognize the spell, and Automated Animations does
 * not play it either, an area placed by a dnd5e activity (region carrying `flags.dnd5e.activity`: Burning Hands, Fireball,
 * Moonbeam…) receives an effect chosen by the spell's identifier, otherwise by the damage type:
 *
 * - **JB2A + PSFX** (data/jb2a.mjs): a Sequencer animation placed on the shape of the area (a cone or a line stretched from the
 *   origin towards the end, the rest at the size of the region's box), with its sound; looping, named, as long as the area lasts
 *   for lasting spells (Moonbeam, Web…), and replayed when the area moves.
 * - **Token Magic FX** (data/areas.mjs): the effect lives in a **companion region** created by the active GM — same shapes, no
 *   behavior, visible to all, locked, marked `flags["darsh-animations"].areaFx = <area id>`, with the Token Magic options
 *   (`tmfxPreset`, `tmfxTint`, `tmfxRegionOpacity`) that Token Magic reads on its creation (module/placeables/region.js,
 *   `preCreateRegion`). It follows the area's shapes (a moved Moonbeam).
 *
 * The engine's and dnd5e's area is never modified. The effect disappears with it — not before `MIN_VISIBLE_MS` after it appears:
 * an instantaneous area is removed quickly by the engine.
 */
import { MODULE_ID, log } from "./shared.mjs";
import { areaBurning } from "../adapter/engine.mjs";
import { chain, pick, yieldBlfx } from "./sources.mjs";
import { areaPreset } from "../core/areas.mjs";
import { lineEnds } from "../core/walls.mjs";
import { BY_DAMAGE, BY_IDENTIFIER, MIN_VISIBLE_MS } from "../data/areas.mjs";
import * as JB2A from "../data/jb2a.mjs";
import { blfxPlays, loadBlfxMap } from "./blfxmap.mjs";
import { aaPlays } from "./aa.mjs";
import { wallTable } from "./walls.mjs";
import { identifierIn, silenced } from "./registry.mjs";
import { addSound, known, onRegionLevel } from "./sequencer.mjs";

const isExecutor = () => game.users.activeGM?.isSelf === true;
const isFx = region => !!region?.flags?.[MODULE_ID]?.areaFx;

/**
 * Area → `{ fx: id of the Token Magic companion or null, jb2a: name of the persistent JB2A effect or null, entry, at: timestamp }`.
 */
const companions = new Map();

/** The Sequencer name of an area's persistent JB2A effect. */
const fxName = regionId => `${MODULE_ID}.area.${regionId}`;

/**
 * The rendering of areas: JB2A + PSFX or Token Magic FX, the first of the two in the order of the "Animation sources" window
 * (runtime/sources.mjs). BLFX plays the spells it recognizes by itself; the standalone rendering does not animate areas.
 */
function areaBackend() {
  const backend = pick("areas");
  if ( backend !== "blfx" ) return backend;
  // BLFX first: for the spells it does not recognize, the next source.
  return ["jb2a", "tokenmagic"].find(s => chainHas(s)) ?? null;
}
const chainHas = s => chain("areas").includes(s);

/** What an area would show: `{ backend, key, item, … }` (Token Magic preset, or JB2A entry), or `{ skipped }`. */
export function areaPlan(region) {
  if ( !region || isFx(region) ) return { skipped: "not an activity area" };
  const activity = fromUuidSync(region.flags?.dnd5e?.activity ?? "", { strict: false });
  const item = activity?.item ?? fromUuidSync(region.flags?.dnd5e?.item ?? "", { strict: false });
  if ( !item ) return { skipped: "not an activity area" };
  const draw = areaBackend();
  if ( !draw ) return { skipped: `areas: no source (${pick("areas") ?? "turned off"})` };
  // A spell wall is drawn by runtime/walls.mjs.
  if ( silenced(item) ) return { skipped: "no animation chosen for this object" };
  if ( wallTable()[identifierIn(item, wallTable())] ) return { skipped: "wall drawn by runtime/walls.mjs" };
  if ( yieldBlfx("areas", draw) && blfxPlays(item) ) return { skipped: "played by BLFX" };
  if ( aaPlays(item, { activity, isTemplate: true, domain: "areas" }) ) return { skipped: "played by Automated Animations" };
  const activities = [activity, ...(item.system?.activities ?? [])].filter(Boolean);
  const damageTypes = [...new Set(activities.flatMap(a => (a.damage?.parts ?? []).flatMap(p => [...(p.types ?? [])])))];
  const healing = activities.some(a => a.type === "heal");
  const tables = (draw === "jb2a") ? { byIdentifier: JB2A.AREAS_BY_IDENTIFIER, byDamage: JB2A.AREAS_BY_DAMAGE }
    : { byIdentifier: BY_IDENTIFIER, byDamage: BY_DAMAGE };
  const preset = areaPreset({ identifier: identifierIn(item, tables.byIdentifier), damageTypes, healing }, tables);
  if ( !preset ) return { skipped: "no effect for this area" };
  return { ...preset, backend: draw, item: item.name, damageTypes };
}

/* -------------------------------------------- */
/*  JB2A + PSFX                                  */
/* -------------------------------------------- */

/** The first shape of a region, as data. */
function firstShape(region) {
  const shape = region.shapes?.[0];
  return shape ? (shape.toObject?.() ?? shape) : null;
}

/**
 * The JB2A animation of an area, placed on its shape: a cone or a line stretched from the origin towards the end (JB2A draws them
 * for that), the rest at the center of the region's box, at its size. Persistent (named) if the area lasts.
 */
async function playJb2aArea(region, entry, { persist=entry.persist }={}) {
  const shape = firstShape(region);
  const kind = ((shape?.type === "cone") && entry.cone) ? "cone" : ((shape?.type === "line") && entry.line) ? "line" : "circle";
  const file = entry[kind] ?? entry.circle ?? entry.cone ?? entry.line;
  if ( !known(file) ) return { skipped: `unknown animation ${file}` };
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const effect = sequence.effect().file(file);
  if ( kind === "cone" ) {
    const [a, b] = lineEnds({ x: shape.x, y: shape.y, rotation: shape.rotation ?? 0, length: shape.radius });
    effect.atLocation(a).stretchTo(b);
  }
  else if ( kind === "line" ) {
    const [a, b] = lineEnds(shape);
    effect.atLocation(a).stretchTo(b);
  }
  else {
    const box = region.bounds;
    effect.atLocation({ x: box.x + (box.width / 2), y: box.y + (box.height / 2) }).size({ width: box.width, height: box.height });
  }
  onRegionLevel(effect, region);
  if ( entry.tint ) effect.tint(entry.tint);
  if ( entry.below ) effect.belowTokens();
  if ( persist ) effect.persist().name(fxName(region.id)).fadeIn(500).fadeOut(500);
  addSound(sequence, entry.sound);
  await sequence.play();
  return { file, kind, persist: !!persist };
}

/** Stops an area's persistent JB2A effect. */
async function stopJb2aArea(regionId) {
  if ( !globalThis.Sequencer?.EffectManager ) return;
  await Sequencer.EffectManager.endEffects({ name: fxName(regionId) }).catch(() => null);
}

/* -------------------------------------------- */
/*  Token Magic FX                               */
/* -------------------------------------------- */

/** The data of the companion region. */
function companionData(region, plan) {
  const source = region.toObject();
  const data = { name: `${MODULE_ID} · ${plan.item}`, shapes: source.shapes, color: plan.tint ?? source.color,
    visibility: CONST.REGION_VISIBILITY.ALWAYS, locked: true, behaviors: [],
    flags: {
      [MODULE_ID]: { areaFx: region.id, key: plan.key },
      tokenmagic: { options: { tmfxPreset: plan.preset, ...(plan.tint ? { tmfxTint: plan.tint } : {}), tmfxRegionOpacity: plan.opacity } }
    } };
  // The companion follows the area's visibility (DAS · Core's `areaVisibility` setting, or a hand-made choice): an area hidden
  // from the players does not show its look to them either.
  for ( const key of ["elevation", "levels", "highlightMode", "restriction", "visibility"] ) if ( key in source ) data[key] = source[key];
  return data;
}

/* -------------------------------------------- */
/*  Entries                                      */
/* -------------------------------------------- */

/** Set an area's effect. Returns the plan, with `fx` (id of the Token Magic companion) or `jb2a` (the animation) if it was set. */
export async function drawArea(region) {
  const plan = areaPlan(region);
  if ( plan.skipped ) return plan;
  if ( companions.has(region.id) ) return { ...plan, fx: companions.get(region.id).fx, jb2a: companions.get(region.id).jb2a };
  if ( plan.backend === "jb2a" ) {
    const played = await playJb2aArea(region, plan);
    if ( played.skipped ) return { ...plan, ...played };
    companions.set(region.id, { fx: null, jb2a: played.persist ? fxName(region.id) : null, entry: plan, at: Date.now() });
    log(`${plan.item}: area effect ${played.file} (${plan.key}) by jb2a`);
    return { ...plan, jb2a: played };
  }
  const [fx] = await region.parent.createEmbeddedDocuments("Region", [companionData(region, plan)]);
  if ( !fx ) return { ...plan, skipped: "not created" };
  companions.set(region.id, { fx: fx.id, jb2a: null, entry: plan, at: Date.now() });
  log(`${plan.item}: area effect ${plan.preset} (${plan.key}) by tokenmagic`);
  return { ...plan, fx: fx.id };
}

/**
 * An area DAS · Core has just set ablaze (`flags.dnd5e-combat.area.burning`: oil on the ground, web): its effect becomes fire's.
 * The engine is neither required nor called — we only read what it writes on the region.
 */
async function drawBurning(region) {
  const draw = areaBackend();
  if ( draw === "jb2a" ) {
    await stopJb2aArea(region.id);
    const played = await playJb2aArea(region, JB2A.BURNING, { persist: true });
    if ( !played.skipped ) companions.set(region.id, { fx: null, jb2a: fxName(region.id), entry: JB2A.BURNING, at: Date.now() });
    log(`${region.name}: burning, area effect ${played.file ?? played.skipped}`);
    return;
  }
  if ( (draw !== "tokenmagic") || !BY_DAMAGE.fire ) return;
  const old = companions.get(region.id)?.fx ?? region.parent.regions.find(r => r.flags?.[MODULE_ID]?.areaFx === region.id)?.id;
  companions.delete(region.id);
  if ( old && region.parent.regions.has(old) ) await region.parent.deleteEmbeddedDocuments("Region", [old]).catch(() => {});
  const item = fromUuidSync(region.flags?.dnd5e?.item ?? "", { strict: false });
  const plan = { key: "fire", ...BY_DAMAGE.fire, item: item?.name ?? region.name };
  const [fx] = await region.parent.createEmbeddedDocuments("Region", [companionData(region, plan)]);
  if ( fx ) companions.set(region.id, { fx: fx.id, jb2a: null, entry: plan, at: Date.now() });
  log(`${plan.item}: burning, area effect ${plan.preset}`);
}

/** Remove an area's effect (not before `MIN_VISIBLE_MS` after it appears). */
async function removeCompanion(scene, sourceId) {
  const entry = companions.get(sourceId);
  companions.delete(sourceId);
  const fxId = entry?.fx ?? scene.regions.find(r => r.flags?.[MODULE_ID]?.areaFx === sourceId)?.id;
  if ( !fxId && !entry?.jb2a ) return;
  const wait = entry ? Math.max(0, MIN_VISIBLE_MS - (Date.now() - entry.at)) : 0;
  if ( wait ) await new Promise(resolve => setTimeout(resolve, wait));
  if ( entry?.jb2a ) await stopJb2aArea(sourceId);
  if ( fxId && scene.regions.has(fxId) ) await scene.deleteEmbeddedDocuments("Region", [fxId]).catch(() => {});
}

/** The effects left without their area (a reload during a spell): companions and persistent JB2A animations removed. */
async function sweep(scene) {
  if ( !scene ) return;
  const orphans = scene.regions.filter(r => isFx(r) && !scene.regions.has(r.flags[MODULE_ID].areaFx)).map(r => r.id);
  if ( orphans.length ) await scene.deleteEmbeddedDocuments("Region", orphans).catch(() => {});
  const prefix = `${MODULE_ID}.area.`;
  let effects = [];
  try { effects = globalThis.Sequencer?.EffectManager?.getEffects?.({ sceneId: scene.id }) ?? []; } catch { effects = []; }
  for ( const effect of effects ) {
    const name = effect?.data?.name ?? "";
    if ( name.startsWith(prefix) && !scene.regions.has(name.slice(prefix.length)) ) await stopJb2aArea(name.slice(prefix.length));
  }
}

export function registerAreas() {
  Hooks.once("ready", () => { loadBlfxMap(); if ( isExecutor() ) sweep(canvas.scene); });
  Hooks.on("canvasReady", () => { if ( isExecutor() ) sweep(canvas.scene); });
  Hooks.on("createRegion", region => {
    if ( !isExecutor() || isFx(region) || !region.flags?.dnd5e?.activity ) return;
    drawArea(region).catch(err => console.error(`${MODULE_ID} | area effect failed`, err));
  });
  Hooks.on("updateRegion", (region, changes) => {
    if ( !isExecutor() || isFx(region) ) return;
    if ( areaBurning(changes) ) {
      drawBurning(region).catch(err => console.error(`${MODULE_ID} | burning area effect failed`, err));
      return;
    }
    const entry = companions.get(region.id);
    if ( entry?.jb2a && ("shapes" in changes) ) {
      // The JB2A animation follows the moved area (Moonbeam): replayed on the new shape.
      stopJb2aArea(region.id).then(() => playJb2aArea(region, entry.entry, { persist: true }))
        .catch(err => console.error(`${MODULE_ID} | area effect failed`, err));
      return;
    }
    const fx = entry?.fx ? region.parent.regions.get(entry.fx) : null;
    if ( !fx || !["shapes", "elevation", "levels"].some(k => k in changes) ) return;
    const source = region.toObject();
    const update = { shapes: source.shapes };
    for ( const key of ["elevation", "levels"] ) if ( key in source ) update[key] = source[key];
    fx.update(update).catch(() => {});
  });
  Hooks.on("deleteRegion", region => {
    if ( !isExecutor() || isFx(region) ) return;
    if ( companions.has(region.id) || region.parent?.regions.some(r => r.flags?.[MODULE_ID]?.areaFx === region.id) ) {
      removeCompanion(region.parent, region.id).catch(() => {});
    }
  });
}

/** For the scenarios: the plan of an area and its effect. */
export function areaState({ regionId }={}) {
  const region = canvas.scene?.regions.get(regionId);
  if ( !region ) return { error: `region ${regionId} not found` };
  const fx = canvas.scene.regions.find(r => r.flags?.[MODULE_ID]?.areaFx === regionId) ?? null;
  const entry = companions.get(regionId) ?? null;
  let jb2aEffects = null;
  try { jb2aEffects = (globalThis.Sequencer?.EffectManager?.getEffects?.({ name: fxName(regionId) }) ?? []).length; } catch {}
  return {
    plan: areaPlan(region), jb2a: entry?.jb2a ?? null, jb2aEffects,
    fx: fx ? { id: fx.id, preset: fx.flags?.tokenmagic?.options?.tmfxPreset ?? null, filters: (fx.flags?.tokenmagic?.filters ?? []).map(f => f.tmFilters?.tmFilterId) } : null
  };
}
