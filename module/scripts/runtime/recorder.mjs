/**
 * What Sequencer actually played (in-game check, MCP connector): between `start` and `stop`, the files of the effects and sounds
 * created — Sequencer's `createSequencerEffect` and `createSequencerSound` hooks (dist/sequencer.js, `Hooks.callAll`). A BLFX
 * animation often lasts less than a second: the list of running effects is not enough to say it happened.
 */

let recording = null;
let hooks = null;

const fileOf = x => {
  const f = x?.data?.file ?? x?.file ?? x?.data?.src ?? null;
  return Array.isArray(f) ? f.join(" | ") : (f ?? null);
};

/**
 * Where an effect is placed (source, target): Sequencer keeps the object itself (token, region) or a position; we return the
 * document uuid, or "x,y".
 */
const placeOf = p => {
  if ( !p ) return null;
  if ( typeof p === "string" ) return p;
  return p.uuid ?? p.document?.uuid ?? (("x" in p) ? `${Math.round(p.x)},${Math.round(p.y)}` : null);
};
const placesOf = x => [x?.data?.source, x?.data?.target].map(placeOf).filter(Boolean);

/** Starts a recording (the previous one is forgotten). */
export function startRecording() {
  recording = { effects: [], sounds: [], places: [], started: Date.now() };
  if ( !hooks ) hooks = {
    effect: Hooks.on("createSequencerEffect", effect => { recording?.effects.push(fileOf(effect)); recording?.places.push(...placesOf(effect)); }),
    sound: Hooks.on("createSequencerSound", sound => recording?.sounds.push(fileOf(sound)))
  };
  return { recording: true };
}

/** Stops the recording and returns what was played. */
export function stopRecording() {
  const out = recording ?? { effects: [], sounds: [], places: [], started: Date.now() };
  recording = null;
  if ( hooks ) {
    Hooks.off("createSequencerEffect", hooks.effect);
    Hooks.off("createSequencerSound", hooks.sound);
    hooks = null;
  }
  return { effects: out.effects, sounds: out.sounds, places: [...new Set(out.places)], ms: Date.now() - out.started };
}
