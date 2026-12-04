/**
 * Foundry V14 scene levels: where an effect drawn at a point of an area must live. Sequencer 4.3+ hides an effect that is not on the
 * level being viewed (`CanvasEffect#_isOnViewedLevel`); an effect placed at a bare point has no document to inherit an elevation from
 * and counts as elevation 0 — on a scene with levels it only showed on the level whose range holds 0 (Discord report: a dragon's
 * breath invisible on an underground level from -3 m to 0 m, and on raised levels). The effect takes the area's levels, else its
 * elevation range, else every level of the scene (an area on no level and unbounded is seen on all of them).
 * Pure: no dependency on Foundry.
 */

/**
 * @param {{levels?: string[], elevation?: {bottom?: number|null, top?: number|null}|null, sceneLevels?: string[]}} area
 *   `levels`: the ids of the levels the area is on; `elevation`: its range; `sceneLevels`: the ids of the scene's levels.
 * @returns {{levels: string[]}|{elevation: [number, number]}|null}  For Sequencer's `onLevels` or `elevation`; null: nothing to set
 *   (a scene with one level or none).
 */
export function areaLevelPlacement({ levels=[], elevation=null, sceneLevels=[] }={}) {
  if ( levels.length ) return { levels: [...levels] };
  const bottom = Number.isFinite(elevation?.bottom) ? elevation.bottom : null;
  const top = Number.isFinite(elevation?.top) ? elevation.top : null;
  if ( (bottom !== null) || (top !== null) ) return { elevation: [bottom ?? -Infinity, top ?? Infinity] };
  if ( sceneLevels.length > 1 ) return { levels: [...sceneLevels] };
  return null;
}
