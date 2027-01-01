/**
 * Choosing the animations of a trap (data/traps.mjs): pure, testable outside the game.
 */

export const TRAP_PLACES = Object.freeze(["area", "targets"]);

/** The possible keys of a trap actor: its id, then the id of its compendium source (`Compendium.….Actor.<id>`). */
export function trapKeys({ id=null, sourceId=null }={}) {
  const keys = [];
  if ( id ) keys.push(id);
  const fromSource = String(sourceId ?? "").match(/\.Actor\.([^.]+)$/)?.[1];
  if ( fromSource && !keys.includes(fromSource) ) keys.push(fromSource);
  return keys;
}

/**
 * The parts to play: the actor's entry (by id or source), otherwise that of the first known damage type, otherwise nothing.
 * @param {{ id?: string, sourceId?: string, damageTypes?: string[] }} trap
 * @param {object} table       data/traps.mjs TRAPS
 * @param {object} byDamage    data/traps.mjs BY_DAMAGE
 */
export function trapParts(trap, table, byDamage) {
  for ( const key of trapKeys(trap) ) if ( table[key] ) return table[key];
  for ( const type of trap.damageTypes ?? [] ) if ( byDamage[type] ) return byDamage[type];
  return [];
}

const chosen = choice => (choice?.mode === "pick") && !!String(choice.src ?? "").trim();

/**
 * What is left for us to play, by what the GM chose for this trap. The module that places the trap plays the files chosen; a choice is
 * `{ mode: "auto" | "none" | "pick", src }`, absent or « pick » with no file yet: ours plays.
 *   `animation`, `sound`   in the zone it strikes, where ours plays too: a file there, or « none », replaces ours
 *   `onTrap`               on the trap's own token: its image is added to ours, which is elsewhere; its sound replaces ours, or two would be
 *                          heard at once. Without a token (a chest, a door), nothing of it is played
 * @returns {{ visual: boolean, sound: boolean }}
 */
export function trapLeft({ animation=null, sound=null, onTrap=null, token=null }={}) {
  const taken = choice => (choice?.mode === "none") || chosen(choice);
  return { visual: !taken(animation), sound: !taken(sound) && !(token && chosen(onTrap?.sound)) };
}

/** The prefixes of the Sequencer names of each renderer: BLFX (`blfx.*`), or free JB2A and PSFX (data/jb2a.mjs). */
const LIBRARIES = Object.freeze({
  blfx: { animation: ["blfx."], sound: ["blfx.sound."], label: "BLFX" },
  jb2a: { animation: ["jb2a."], sound: ["psfx."], label: "JB2A / PSFX" }
});

/** The shape errors of a part (empty if it is fine). `library`: "blfx" (data/traps.mjs) or "jb2a" (data/jb2a.mjs). */
export function checkTrapPart(part, label, library="blfx") {
  const lib = LIBRARIES[library] ?? LIBRARIES.blfx;
  const errors = [];
  if ( !TRAP_PLACES.includes(part?.at) ) errors.push(`${label}: "at" must be ${TRAP_PLACES.join(" or ")}`);
  if ( (typeof part?.animation !== "string") || !lib.animation.some(p => part.animation.startsWith(p)) ) {
    errors.push(`${label}: ${lib.label} animation expected`);
  }
  if ( (part?.sound !== undefined) && !lib.sound.some(p => String(part.sound).startsWith(p)) ) errors.push(`${label}: ${lib.label} sound expected`);
  if ( (part?.tint !== undefined) && !/^#[0-9a-f]{6}$/i.test(String(part.tint)) ) errors.push(`${label}: invalid tint`);
  for ( const key of ["scale", "delay", "duration"] ) {
    if ( (part?.[key] !== undefined) && !(Number.isFinite(part[key]) && (part[key] >= 0)) ) errors.push(`${label}: invalid ${key}`);
  }
  return errors;
}
