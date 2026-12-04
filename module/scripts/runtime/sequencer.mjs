/**
 * Petits outils Sequencer partagés par les rendus « BLFX » et « JB2A + PSFX » (consommables, pièges, murs, zones) : tous deux jouent
 * des noms de la base de Sequencer, avec les mêmes options.
 */
import { areaLevelPlacement } from "../core/levels.mjs";

/** Sequencer connaît-il ce nom (entrée ou groupe) ? */
export const known = name => !!name && (MEDIA_FILE.test(name) || !!globalThis.Sequencer?.Database?.entryExists?.(name));

/** A media file path (a GM's own file, chosen under Advanced): Sequencer plays it as is. */
const MEDIA_FILE = /\.(webm|webp|png|gif|jpg|jpeg|mp4|ogg|oga|mp3|wav|flac|m4a|opus)$/i;

/**
 * Ajoute une animation à la séquence, sur ce token (ou ce point). Options : `scale` (fois la taille du token), `delay`, `duration`
 * (pour une boucle, puis fondu), `below` (sous les tokens), `tint` (#rrggbb, reteinte par Sequencer), `attach` (suit le token).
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

/** Ajoute un son s'il est connu (sans PSFX, les sons JB2A se taisent). Rend vrai s'il a été ajouté. */
export function addSound(sequence, name, { delay=0, volume=null }={}) {
  if ( !known(name) ) return false;
  const sound = sequence.sound().file(name);
  if ( delay ) sound.delay(delay);
  if ( volume !== null ) sound.volume(volume);
  return true;
}

/** Le premier fichier d'une entrée de la base (un son d'ambiance du cœur a besoin d'un chemin). */
export function fileOf(name) {
  const found = globalThis.Sequencer?.Database?.getEntry?.(name);
  const pick = Array.isArray(found) ? found[0] : found;
  return [pick?.file, pick?.file?.[0], pick].find(f => typeof f === "string") ?? null;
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
