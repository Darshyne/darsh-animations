/**
 * Choosing the animations of a door lock (data/doors.mjs): pure, testable outside the game.
 */

/** The moment of an engine hook: `noise` from a forcing → "force"; `doorUnlocked` → "burst" (forced) or "unlock". */
export function doorMoment(hook, { method=null, cause=null }={}) {
  if ( hook === "noise" ) return (cause === "forceDoor") ? "force" : null;
  if ( hook === "doorUnlocked" ) return (method === "force") ? "burst" : (["pick", "key"].includes(method) ? "unlock" : null);
  return null;
}

const PREFIXES = Object.freeze({
  blfx: { animation: "blfx.", sound: "blfx.sound." },
  jb2a: { animation: "jb2a.", sound: "psfx." }
});

/** The shape errors of a part (empty if it is fine). */
export function checkDoorPart(part, label, library="blfx") {
  const lib = PREFIXES[library] ?? PREFIXES.blfx;
  const errors = [];
  if ( (typeof part?.animation !== "string") || !part.animation.startsWith(lib.animation) ) errors.push(`${label}: ${library} animation expected`);
  if ( (part?.sound !== undefined) && !String(part.sound).startsWith(lib.sound) ) errors.push(`${label}: ${library} sound expected`);
  for ( const key of ["scale", "delay"] ) {
    if ( (part?.[key] !== undefined) && !(Number.isFinite(part[key]) && (part[key] >= 0)) ) errors.push(`${label}: invalid ${key}`);
  }
  return errors;
}
