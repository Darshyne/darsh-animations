/**
 * Small Sequencer tools shared by the "BLFX" and "JB2A + PSFX" renderers (consumables, traps, walls, areas): both play names from
 * Sequencer's database, with the same options.
 */
import { areaLevelPlacement } from "../core/levels.mjs";

/** Does Sequencer know this name (entry or group)? */
export const known = name => !!name && (MEDIA_FILE.test(name) || !!globalThis.Sequencer?.Database?.entryExists?.(name));

/** A media file path (a GM's own file, chosen under Advanced): Sequencer plays it as is. */
const MEDIA_FILE = /\.(webm|webp|png|gif|jpg|jpeg|mp4|ogg|oga|mp3|wav|flac|m4a|opus)$/i;

/**
 * Adds an animation to the sequence, on this token (or this point). Options: `scale` (times the token size), `delay`, `duration`
 * (for a loop, then fade), `below` (below tokens), `tint` (#rrggbb, retinted by Sequencer), `attach` (follows the token).
 */
export function addEffect(sequence, name, place, { scale=1.5, delay=0, duration=0, below=false, tint=null, attach=false }={}) {
  const effect = sequence.effect().file(name);
  if ( attach ) effect.attachTo(place);
  else effect.atLocation(place);
  effect.scaleToObject(scale);
  if ( delay ) effect.delay(delay);
  if ( duration ) effect.duration(duration).fadeOut(500);
  if ( below ) effect.belowTokens();
  if ( tint ) effect.tint(tint);
  return effect;
}

/** Adds a sound if it is known (without PSFX, JB2A sounds stay silent). Returns true if it was added. */
export function addSound(sequence, name, { delay=0, volume=null, users=null }={}) {
  if ( !known(name) ) return false;
  const sound = sequence.sound().file(name);
  if ( delay ) sound.delay(delay);
  if ( volume !== null ) sound.volume(volume);
  if ( users ) sound.forUsers(users);
  return true;
}

/** The first file of a database entry (a core ambient sound needs a path). */
export function fileOf(name) {
  const found = globalThis.Sequencer?.Database?.getEntry?.(name);
  const pick = Array.isArray(found) ? found[0] : found;
  return [pick?.file, pick?.file?.[0], pick].find(f => typeof f === "string") ?? null;
}

/** Puts an effect drawn at the place of a token (left or reached, not the token itself) on that token's level. Returns the effect. */
export function onTokenLevel(effect, level, scene) {
  if ( level && ((scene?.levels?.size ?? 0) > 1) && (typeof effect.onLevels === "function") ) effect.onLevels([level]);
  return effect;
}

/**
 * Puts an effect drawn at a point of a region (an area, a trap's area, a spell wall) on that region's level (core/levels.mjs): on a
 * V14 scene with levels, Sequencer otherwise shows it only on the level that holds elevation 0. Returns the effect.
 */
export function onRegionLevel(effect, region) {
  if ( !region || ((game.release?.generation ?? 0) < 14) ) return effect;
  const place = areaLevelPlacement({ levels: Array.from(region.levels ?? []), elevation: region.elevation ?? null,
    sceneLevels: Array.from(region.parent?.levels ?? []).map(l => l.id) });
  if ( place?.levels && (typeof effect.onLevels === "function") ) effect.onLevels(place.levels);
  else if ( place?.elevation && (typeof effect.elevation === "function") ) effect.elevation(place.elevation);
  return effect;
}
