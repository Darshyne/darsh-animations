/**
 * The only file that knows DAS · Core (`dnd5e-combat`): its public API, its setting, its hooks and its flags. Every other file
 * asks here (`tests/das-tests.json`, rule `names`, keeps it so). The engine is optional for this module: every read falls back
 * to "no engine" (no targeting, no resolution, no flag), never to an error.
 *
 * No hook router: the engine's hooks are only named here, each file still listens to them itself (decision of 2026-12-07,
 * `prive/AUDIT_STRUCTURE_2026-12-07.md` §3.1).
 */

const ENGINE_ID = "dnd5e-combat";

/** A resolution of the engine opened, moved or closed (attacks, targeted spells, heals): `(resolution, event)`. */
export const RESOLUTION_HOOK = "dnd5e-combat.resolution";

/** A use of an activity begins or ends on this client (precast): `(event)`. */
export const USAGE_HOOK = "dnd5e-combat.usage";

/** A noise the engine announces on the active GM (each attempt to force a door): `({ token, point, scene, cause, wall })`. */
export const NOISE_HOOK = "dnd5e-combat.noise";

/** A door picked, forced or opened with its key, on the active GM: `({ door, token, method })`. */
export const DOOR_UNLOCKED_HOOK = "dnd5e-combat.doorUnlocked";

/** The engine is about to sound the return of an action (return false to silence it): `({ token, action, outcome })`. */
export const FEEDBACK_HOOK = "dnd5e-combat.feedback";

/** A creature moved of its own accord and took the effect's damage, on the active GM: `({ item, targetToken })`. */
export const MOVES_WILLINGLY_HOOK = "dnd5e-combat.movesWillingly";

/**
 * The engine's current targeting (`api.ui.targeting()`): `{ activity, kind, … }` while it aims, else null. Null too when the
 * engine is absent or inactive.
 */
export function engineTargeting() {
  const engine = game.modules.get(ENGINE_ID);
  return engine?.active ? engine.api?.ui?.targeting?.() : null;
}

/**
 * Does DAS · Core resolve the actions (and so announce the verdict through `RESOLUTION_HOOK`)? Not when it is absent or
 * inactive, in Theatre of the Mind, or at the « essentials » automation level.
 */
export function engineResolves() {
  const engine = game.modules.get(ENGINE_ID);
  if ( !engine?.active ) return false;
  try { if ( engine.api?.theater?.active?.() ) return false; } catch {}
  // The level in force; an older Core only has the setting.
  let level = "full";
  try { level = engine.api?.level?.() ?? game.settings.get(ENGINE_ID, "automationLevel"); } catch {}
  return level !== "essentials";
}

/** Is DAS · Core there (whatever its automation level)? */
export const engineActive = () => !!game.modules.get(ENGINE_ID)?.active;

/** Who writes the questions the engine could not answer (this file knows no other): the module's log, given at load. */
let say = () => {};
export const onUnanswered = fn => { say = fn; };

/** An answer the engine could not give: said once per question, and the reader falls back. */
const asked = new Set();
function unanswered(question, err) {
  if ( asked.has(question) ) return;
  asked.add(question);
  say(`DAS · Core did not answer: ${question}`, err);
}

/**
 * Is DAS · Core at this automation level at least? The level in force on this client (read once, when the page loads), not the setting: a
 * level just chosen acts after the reload Foundry asks for. A Core too old to say: its full level.
 */
const atLevel = (engine, min) => engine.api?.levelAtLeast?.(min) ?? true;

/** Is this use left to the table by choice: « without DAS », or during the Theatre of the Mind? */
const byHand = (engine, activity) => !!(engine.api?.theater?.active?.() || engine.api?.vanilla?.is?.(activity));

/**
 * Who moves the token of this teleport? "core": DAS · Core asks for the destination and moves it. "hand": it would, but this use is left to
 * the table (« without DAS », Theatre of the Mind, an item on the « without DAS » list). "elsewhere": it does, but from another activity of
 * the item; this one teleports nobody. Null: not DAS · Core — its aim is off on this
 * client ("teleportPlanning"), or it has no rule for the item at its level. It aims a native "teleport" activity at every level, what its
 * content declares (`api.content.of(item).entry.teleport`: a monster's « utility » activity) at the Full level only.
 */
export function engineTeleport(item, activity) {
  const engine = game.modules.get(ENGINE_ID);
  if ( !engine?.active || !item ) return null;
  try {
    if ( !game.settings.get(ENGINE_ID, "teleportPlanning") ) return null;
    if ( !((activity?.type === "teleport") && (activity.range?.units === "self")) ) {
      if ( !atLevel(engine, "full") ) return null;
      const content = engine.api?.content?.of?.(item);
      if ( content?.withoutDas ) return "hand";
      const rule = content?.entry?.teleport;
      if ( !rule ) return null;
      if ( rule.activity && (rule.activity !== activity?.id) ) return "elsewhere";
    }
    return byHand(engine, activity) ? "hand" : "core";
  } catch(err) { unanswered("does it aim a teleport?", err); return null; }
}

/** The same question for the jump offered once the attacks of a use are resolved (Steel Wind Strike: `projectiles.teleportNear`). */
export function engineTeleportAfterStrike(item, activity) {
  const engine = game.modules.get(ENGINE_ID);
  if ( !engine?.active || !item ) return null;
  try {
    if ( !atLevel(engine, "full") ) return null;
    const content = engine.api?.content?.of?.(item);
    if ( content?.withoutDas ) return "hand";
    if ( !content?.entry?.projectiles?.teleportNear ) return null;
    return byHand(engine, activity) ? "hand" : "core";
  } catch(err) { unanswered("does it teleport after a strike?", err); return null; }
}

/** Is DAS · Core there, at its Full level: the one where it applies the rules of each item? */
export function engineFull() {
  const engine = game.modules.get(ENGINE_ID);
  try { return !!engine?.active && atLevel(engine, "full"); }
  catch(err) { unanswered("its level", err); return false; }
}

/**
 * Does DAS · Core apply a rule of this kind for this item now (a key of its content: "light", "triggers", "takesFlight"…)? Below its Full
 * level it applies none. An item on the world's « without DAS » list counts as having it: the GM handles it by hand.
 */
export function engineHasRule(item, rule) {
  if ( !engineFull() ) return false;
  try {
    const content = game.modules.get(ENGINE_ID)?.api?.content?.of?.(item);
    return !!content?.withoutDas || !!content?.entry?.[rule];
  } catch(err) { unanswered(`has it the rule "${rule}"?`, err); return false; }
}

/** The smite the engine noted on a damage card (`flags.dnd5e-combat.smite`: `{ item, target, name, … }`), or undefined. */
export function smiteFlag(message) {
  return message.getFlag?.(ENGINE_ID, "smite");
}

/** The engine's flags on a chat card (`flags.dnd5e-combat`: riders such as `sneak`), or an empty object. */
export function engineMessageFlags(message) {
  return message.flags?.[ENGINE_ID] ?? {};
}

/** Is this active effect a mark the engine placed on a creature hit (`flags.dnd5e-combat.mark`)? */
export function isEngineMark(effect) {
  return !!effect?.flags?.[ENGINE_ID]?.mark;
}

/** The engine set an area burning in this region update (`flags.dnd5e-combat.area.burning`: oil on the ground, web). */
export function areaBurning(changes) {
  return foundry.utils.getProperty(changes, `flags.${ENGINE_ID}.area.burning`);
}
