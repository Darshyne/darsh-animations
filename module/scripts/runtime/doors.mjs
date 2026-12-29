/**
 * Door lock animations (data/doors.mjs). An exception to "BLFX triggers, not us", like traps (SPEC §7): a door has neither object
 * nor activity. We listen to the public hooks of DAS · Core, emitted on the active GM after the dice (the engine waits for the end
 * of the Dice So Nice animation before judging the attempt), and play through Sequencer in the middle of the door — on all clients.
 *  - `dnd5e-combat.noise` `({ token, point, scene, cause, wall })`: `cause` "forceDoor" → a blow against the door;
 *  - `dnd5e-combat.doorUnlocked` `({ door, token, method })`: picked or with the key → the lock gives way; forced → the door bursts.
 * Rendering (runtime/renderer.mjs): BLFX, or JB2A + PSFX; without them, nothing (no token on which to put a ring or a filter).
 */

import { MODULE_ID } from "./shared.mjs";
import { DOOR_UNLOCKED_HOOK, FEEDBACK_HOOK, NOISE_HOOK } from "../adapter/engine.mjs";
import { pick } from "./sources.mjs";
import { doorMoment } from "../core/doors.mjs";
import { BLFX_DOORS, JB2A_DOORS } from "../data/doors.mjs";
import { addSound, known } from "./sequencer.mjs";


const TABLES = { blfx: BLFX_DOORS, jb2a: JB2A_DOORS };

/** The middle of a door (WallDocument). */
function doorCenter(wall) {
  const c = wall?.c;
  return c ? { x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2 } : null;
}

/**
 * Plays a lock moment ("unlock", "force", "burst") at the given point, on the viewed scene. Returns what was launched, or the
 * reason for playing nothing.
 */
export function playDoor(moment, { point=null, scene=null }={}) {
  const backend = pick("doors");
  const parts = TABLES[backend]?.[moment];
  if ( !parts ) return { skipped: backend ? `no door animation for ${backend}` : "doors turned off" };
  if ( !point ) return { skipped: "no door position" };
  if ( scene && (scene !== canvas.scene) ) return { skipped: "door on another scene" };
  const size = canvas.grid?.size ?? 100;
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const played = [];
  for ( const part of parts ) {
    if ( !known(part.animation) ) continue;
    const side = size * (part.scale ?? 1);
    const effect = sequence.effect().file(part.animation).atLocation(point).size({ width: side, height: side });
    if ( part.delay ) effect.delay(part.delay);
    if ( part.below ) effect.belowTokens();
    played.push(part.animation);
    if ( part.sound && addSound(sequence, part.sound, { delay: part.delay ?? 0 }) ) played.push(part.sound);
  }
  if ( !played.length ) return { skipped: "animations unknown to Sequencer" };
  sequence.play();
  return { backend, moment, played };
}

function safely(fn) {
  try { Promise.resolve(fn()).catch(err => console.error(`${MODULE_ID} | door animation`, err)); }
  catch(err) { console.error(`${MODULE_ID} | door animation`, err); }
}

/** On the client that emits the hooks (the active GM): Sequencer broadcasts to all. */
export function registerDoors() {
  Hooks.on(NOISE_HOOK, ({ point, scene, cause }={}) => safely(() => {
    const moment = doorMoment("noise", { cause });
    if ( moment ) playDoor(moment, { point, scene });
  }));
  Hooks.on(DOOR_UNLOCKED_HOOK, ({ door, method }={}) => safely(() => {
    const moment = doorMoment("doorUnlocked", { method });
    if ( moment ) playDoor(moment, { point: doorCenter(door), scene: door?.parent });
  }));
  // DAS · Core §252: the engine plays a core sound on the feedback of an action (`dnd5e-combat.feedback`, called before `doorUnlocked`);
  // when we play ourselves the lock giving way or the blow against the door, we silence it (return false): a single sound.
  Hooks.on(FEEDBACK_HOOK, ({ action, outcome }={}) => {
    const moment = (outcome === "success") ? doorMoment("doorUnlocked", { method: action })
      : (((action === "force") && (outcome === "failure")) ? doorMoment("noise", { cause: "forceDoor" }) : null);
    if ( moment && TABLES[pick("doors")]?.[moment]?.some(part => known(part.animation)) ) return false;
  });
}

/** To check in game (GM, or MCP connector): plays a moment on a door of the viewed scene, without unlocking anything. */
export function previewDoor({ wallId, moment="unlock" }={}) {
  const wall = canvas.scene?.walls.get(wallId);
  if ( !wall ) return { error: `wall not found: ${wallId}` };
  return playDoor(moment, { point: doorCenter(wall), scene: wall.parent });
}
