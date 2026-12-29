/**
 * Spell walls placed by points (data/walls.mjs): a looping animation along each segment, or as a ring, as long as the wall's region
 * is there. Second exception to "BLFX triggers, not us" (SPEC §7, after traps): the combat engine places these walls as regions,
 * without a template, and BLFX does not see them. The active GM plays (Sequencer's persistent effects are kept by the scene and seen
 * by all); region redrawn (ring, moved wall), replay; region gone, stop. The noise (optional): core ambient sounds placed along the
 * wall, removed with it. And each creature targeted by a damage roll of the spell is hit (flames, thorns, blades). A thick wall
 * (placed on the squares): a loop on each square.
 * Only regions are read: their shapes and the item that placed them (`flags.dnd5e.item`) — no link with the engine.
 */

import { MODULE_ID } from "./shared.mjs";
import { wallShape, ringSegments, animationFor, soundSpots, cellCenters } from "../core/walls.mjs";
import { WALLS } from "../data/walls.mjs";
import * as JB2A from "../data/jb2a.mjs";
import { pick } from "./sources.mjs";
import { aaPlays } from "./aa.mjs";
import { identifierIn, silenced } from "./registry.mjs";
import { addSound, fileOf, known, onRegionLevel } from "./sequencer.mjs";

/**
 * The wall table in force: JB2A + PSFX if it is the chosen renderer; otherwise BLFX if it is there (walls stayed with it before
 * JB2A, whatever the consumables renderer); otherwise JB2A if it is there; otherwise none.
 */
export function wallTable() {
  let backend = null;
  try { backend = pick("walls"); } catch { backend = null; }
  if ( backend === "blfx" ) return WALLS;
  if ( backend === "jb2a" ) return JB2A.WALLS;
  return {};
}

const nameOf = region => `${MODULE_ID}.wall.${region.id}`;
const isExecutor = () => game.users.activeGM?.isSelf === true;

/** The table entry for the spell that placed this region, or null (also when Automated Animations plays this wall). */
function entryOf(region) {
  const uuid = region?.flags?.dnd5e?.item;
  if ( !uuid ) return null;
  const item = fromUuidSync(uuid, { strict: false });
  if ( silenced(item) ) return null;
  const entry = wallTable()[identifierIn(item, wallTable())] ?? null;
  if ( !entry ) return null;
  const activity = fromUuidSync(region.flags.dnd5e.activity ?? "", { strict: false });
  return aaPlays(item, { activity, isTemplate: true, domain: "walls" }) ? null : entry;
}

/** The ready-made ring animation, if its module is active and Sequencer knows it. */
function readyRing(entry) {
  const ring = entry.ring;
  if ( !ring || (ring.module && !game.modules.get(ring.module)?.active) ) return null;
  return known(ring.animation) ? ring : null;
}

/** The ambient sounds placed for this wall. */
const soundsOf = region => (region.parent?.sounds ?? []).filter(s => s.getFlag(MODULE_ID, "wall") === region.id);

/** Stops a wall's animation, and its noise. */
export async function stopWall(region) {
  const ids = soundsOf(region).map(s => s.id);
  if ( ids.length ) await region.parent.deleteEmbeddedDocuments("AmbientSound", ids).catch(() => null);
  if ( !globalThis.Sequencer?.EffectManager ) return;
  await Sequencer.EffectManager.endEffects({ name: nameOf(region) }).catch(() => null);
}

/**
 * The wall's noise: core ambient sounds, looping, spatialized (louder when approaching; core walls that let sound through let it
 * through). The file comes from Sequencer's database (BLFX pack). Returns the number of sounds placed.
 */
async function soundWall(region, shape, entry) {
  const sound = entry.sound;
  if ( !sound ) return 0;
  const file = known(sound.name) ? fileOf(sound.name) : null;
  if ( !file ) return 0;
  const scene = region.parent;
  const perFoot = scene.grid.size / scene.grid.distance;
  const spots = soundSpots(shape, sound.reach * perFoot);
  const created = await scene.createEmbeddedDocuments("AmbientSound", spots.map(p => ({
    x: Math.round(p.x), y: Math.round(p.y), radius: p.radius / perFoot, path: file, volume: sound.volume ?? 0.5, repeat: true,
    easing: true, walls: true, levels: Array.from(region.levels ?? []), flags: { [MODULE_ID]: { wall: region.id } }
  })));
  return created.length;
}

/** Plays a wall's animation (after stopping the previous one). Returns what was launched, or the reason for playing nothing. */
export async function drawWall(region) {
  const entry = entryOf(region);
  if ( !entry ) return { skipped: "not a wall of the table" };
  if ( !entry.animations && !entry.tile && !entry.sound ) return { skipped: "nothing drawn for this wall" };
  if ( !globalThis.Sequence ) return { skipped: "Sequencer missing" };
  const shape = wallShape(region.shapes.map(s => s.toObject?.() ?? s));
  if ( !shape ) return { skipped: "no line nor ring" };
  await stopWall(region);
  const scene = region.parent;
  const cell = scene.grid.size;
  const perFoot = scene.grid.size / scene.grid.distance;
  const name = nameOf(region);
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const played = [];
  const ring = (shape.ring && !entry.tile) ? readyRing(entry) : null;
  if ( entry.tile ) {
    // A thick wall: the loop on each square it covers.
    const size = cell * (entry.tile.scale ?? 1);
    for ( const at of cellCenters(shape, cell) ) {
      onRegionLevel(sequence.effect().file(entry.tile.animation).atLocation(at).size({ width: size, height: size }).belowTokens()
        .persist().name(name).fadeIn(500), region);
      played.push(entry.tile.animation);
    }
  }
  else if ( ring ) {
    // The image's circle (`fill` of its width) on the wall's.
    const size = (2 * shape.ring.radius) / (ring.fill ?? 1);
    onRegionLevel(sequence.effect().file(ring.animation).atLocation({ x: shape.ring.x, y: shape.ring.y }).size({ width: size, height: size })
      .persist().name(name).fadeIn(500), region);
    played.push(ring.animation);
  }
  else {
    for ( const [a, b] of (shape.segments ?? ringSegments(shape.ring, 12)) ) {
      const file = animationFor(entry.animations, Math.hypot(b.x - a.x, b.y - a.y) / perFoot);
      // Stretched in length only: the thickness remains the one given (one square by default).
      onRegionLevel(sequence.effect().file(file).atLocation(a).stretchTo(b, { onlyX: true }).scale((cell * entry.thickness) / entry.native)
        .persist().name(name).fadeIn(500), region);
      played.push(file);
    }
  }
  await sequence.play();
  const sounds = await soundWall(region, shape, entry).catch(err => { console.warn(`${MODULE_ID} | wall sound`, err); return 0; });
  return { played, sounds };
}

/**
 * A damage roll of the spell (when the wall appears, when crossing it, when ending one's turn inside or on the burning side): the
 * targeted creature is hit — the table's `hit` parts, on each target of the roll present on the viewed scene.
 */
export function hitTargets(message) {
  if ( (message?.type !== "damage") || !globalThis.Sequence ) return { skipped: "not a damage roll, or Sequencer missing" };
  const item = message.getAssociatedActivity?.()?.item ?? message.getAssociatedItem?.() ?? null;
  const parts = silenced(item) ? null : wallTable()[identifierIn(item, wallTable())]?.hit;
  if ( !parts?.length ) return { skipped: "no hit for this item" };
  const tokens = (message.system?.targets ?? []).map(t => fromUuidSync(t.token ?? "", { strict: false })?.object).filter(Boolean);
  if ( !tokens.length ) return { skipped: "no target on the viewed scene" };
  const sequence = new Sequence({ moduleName: MODULE_ID });
  for ( const part of parts ) {
    if ( !known(part.animation) ) continue;
    for ( const token of tokens ) {
      const effect = sequence.effect().file(part.animation).atLocation(token).scaleToObject(part.scale ?? 1.5);
      if ( part.duration ) effect.attachTo(token).duration(part.duration).fadeOut(500);
      if ( part.delay ) effect.delay(part.delay);
      if ( part.tint ) effect.tint(part.tint);
    }
    if ( part.sound ) addSound(sequence, part.sound, { delay: part.delay ?? 0 });
  }
  sequence.play();
  return { burnt: tokens.map(t => t.name) };
}

/** The drawings of one wall, one after another: a region created then redrawn right away (ring) does not leave two fires. */
const queues = new Map();
function queued(region, task) {
  const next = (queues.get(region.id) ?? Promise.resolve()).then(task).catch(err => console.error(`${MODULE_ID} | wall animation`, err));
  queues.set(region.id, next);
  next.finally(() => { if ( queues.get(region.id) === next ) queues.delete(region.id); });
  return next;
}

export function registerWalls() {
  Hooks.on("createRegion", region => { if ( isExecutor() && entryOf(region) ) queued(region, () => drawWall(region)); });
  Hooks.on("updateRegion", (region, changes) => {
    if ( isExecutor() && ("shapes" in changes) && entryOf(region) ) queued(region, () => drawWall(region));
  });
  Hooks.on("deleteRegion", region => { if ( isExecutor() ) queued(region, () => stopWall(region)); });
  Hooks.on("createChatMessage", message => {
    if ( !isExecutor() ) return;
    try { hitTargets(message); } catch(err) { console.error(`${MODULE_ID} | wall hit`, err); }
  });
}
