/**
 * What this module plays in place of the BLFX macros that act on the game (data/blfx-guards.mjs): called by the entries
 * core/blfx-guards.mjs files in BLFX's custom Auto-Rec, on the client BLFX plays on (the one that uses the item). Nothing here moves,
 * rolls or writes: DAS · Core does the mechanic, and a teleport is played when its token has really moved — given up, it plays nothing.
 */
import { MODULE_ID, log } from "./shared.mjs";
import { engineActive, engineFull, engineHasRule, engineTeleport, engineTeleportAfterStrike, onUnanswered } from "../adapter/engine.mjs";
import { addSound, known, onTokenLevel } from "./sequencer.mjs";
import { BLFX_GUARDS } from "../data/blfx-guards.mjs";
import { fromSrd2014, guardKeyOf } from "../core/blfx-guards.mjs";
import { itemFrom } from "./items.mjs";
import { blfxLegacy, loadBlfxMap } from "./blfxmap.mjs";

/** Teleports whose token has not moved yet: token uuid → `{ step, item, actor, message, blink, departed }`; `actor`: who uses the item. */
const awaited = new Map();

/** How long a teleport the engine aims may take: the aim has no limit of its own; its card gone (given up), or another teleport begun, it is forgotten at once. */
const AIM_MS = 180000;
/** A use left to the table (« without DAS »), the token is moved by hand: its next move within this delay is taken for the teleport. */
const BY_HAND_MS = 60000;
/** The arrival follows the departure. */
const ARRIVAL_MS = 300;

/** The centre of a token at this position, in pixels, and its width. */
function spotOf(doc, at) {
  const size = canvas.grid.size;
  const width = at.width ?? doc._source.width;
  const height = at.height ?? doc._source.height;
  return { x: at.x + (width * size / 2), y: at.y + (height * size / 2), width: width * size, level: at.level ?? doc._source.level ?? null };
}

/** A hidden creature gives its place away to nobody: only the GMs see and hear it. */
const audience = doc => doc.hidden ? game.users.filter(u => u.isGM).map(u => u.id) : null;

/** The steps of one end of a teleport, at `at`, turned toward `other` when the file has a direction. */
function addSteps(sequence, steps, doc, at, other, wait=0) {
  const users = audience(doc);
  const files = [];
  for ( const step of steps ) {
    const delay = wait + (step.delay ?? 0);
    if ( known(step.file) ) {
      const effect = onTokenLevel(sequence.effect().file(step.file).atLocation({ x: at.x, y: at.y }).size(at.width * step.scale), at.level, doc.parent);
      if ( delay ) effect.delay(delay);
      if ( step.facing && other ) effect.rotateTowards({ x: other.x, y: other.y }).spriteRotation(step.facing);
      if ( step.hue ) effect.filter("ColorMatrix", { hue: step.hue });
      if ( users ) effect.forUsers(users);
      files.push(step.file);
    }
    addSound(sequence, step.sound, { delay, users });
  }
  return files;
}

/** These steps where the token stands. */
function playHere(steps, doc) {
  const sequence = new Sequence({ moduleName: MODULE_ID });
  addSteps(sequence, steps, doc, spotOf(doc, doc._source), null);
  sequence.play();
}

/** A teleport begins: played once the token has moved (`onMoved`). Moved by hand, the departure plays at once. */
function awaitTeleport(step, { sourceToken, item, blink }) {
  const doc = sourceToken.document;
  const pending = { step, item: item?.uuid ?? null, actor: doc.actor?.uuid ?? null, message: null, blink, departed: !blink };
  awaited.set(doc.uuid, pending);
  setTimeout(() => { for ( const [uuid, p] of awaited ) if ( p === pending ) awaited.delete(uuid); }, blink ? AIM_MS : BY_HAND_MS);
  if ( blink ) return;
  playHere(step.depart, doc);
  log(`${item?.name}: used without DAS — departure played, the token is to be moved by hand`);
}

/** The creatures of this attack: those noted on its card (one per attack for a spell with several), else those BLFX gives. */
function attacked(roll, targetTokens) {
  const noted = (roll?.parent?.system?.targets ?? []).map(t => fromUuidSync(t.token ?? "", { strict: false })?.object).filter(Boolean);
  return noted.length ? noted : Array.from(targetTokens ?? []);
}

function playStrike(guard, { sourceToken, targets, item }) {
  const users = audience(sourceToken.document);
  const { line, impact } = guard;
  const sequence = new Sequence({ moduleName: MODULE_ID });
  for ( const target of targets ) {
    if ( known(line.file) ) { const effect = sequence.effect().file(line.file).atLocation(sourceToken).stretchTo(target); if ( users ) effect.forUsers(users); }
    addSound(sequence, line.sound, { users });
    if ( known(impact.file) ) sequence.effect().file(impact.file).atLocation(target).scaleToObject(impact.scale).randomRotation().delay(impact.delay);
    addSound(sequence, impact.sound, { delay: impact.delay });
  }
  sequence.play();
  log(`${item?.name}: ${targets.map(t => t.name).join(", ")}`);
}

/** Another entry of BLFX, one that only plays: as it is, or with our parameters in place of its own. */
async function playLike(guard, scope) {
  // The effect on the creature is a copy: the item's own effect of the same name tells which one it is.
  const placed = scope.effect ? scope.item?.effects?.find(e => e.name === scope.effect.name)?.id : null;
  const variant = guard.variants?.find(v => v.effects.includes(placed));
  const { like, params=null } = variant?.like ? variant : guard;
  const [type, key, trigger] = like.split(".");
  const anim = (await loadBlfxMap())?.dnd5e?.[type]?.[key]?.[trigger];
  if ( !(anim?.macro instanceof Function) ) return void log(`BLFX animation "${like}" not found: nothing played`);
  await anim.macro({ ...scope, ...(params ?? anim.defaultParams ?? {}), ...(variant?.params ?? {}) });
}

/**
 * A spell BLFX also has in its table for the 2014 SRD: that item keeps those images, which only play, until DAS · Core has the rule its
 * guard waits for. True: this trigger is settled, played or not.
 */
async function playLegacy(former, { key, trigger, ...scope }) {
  const { triggers } = BLFX_GUARDS[key];
  const ruled = engineActive() && Object.values(triggers).some(g => g.needs && engineHasRule(scope.item, g.needs));
  if ( fromSrd2014(scope.item?.system?.source) && !ruled ) {
    const anim = former[trigger];
    if ( anim?.macro instanceof Function ) await anim.macro({ ...scope, templateDocument: null, ...(anim.defaultParams ?? {}) });
    return true;
  }
  // A trigger of the other table only: BLFX plays nothing there for this item.
  const [type, base] = key.split(".");
  return !triggers[trigger] && !(await loadBlfxMap())?.dnd5e?.[type]?.[base]?.[trigger];
}

/**
 * Who does the mechanic of this guard now? "core", "hand" (the table, by choice), "elsewhere" (not this activity), or null: nobody but BLFX. Asked at each use: it
 * depends on DAS · Core's level, on the item and on its use.
 */
function doneBy(guard, { item, activity }) {
  if ( !engineActive() ) return null;
  if ( guard.kind === "strike" ) return engineTeleportAfterStrike(item, activity);
  // A "cast" activity uses the spell itself, which has its own turn here.
  if ( guard.kind === "teleport" ) return (activity?.type === "cast") ? "elsewhere" : engineTeleport(item, activity);
  const rule = guard.needs ?? guard.rule;
  return ((rule === "full") ? engineFull() : engineHasRule(item, rule)) ? "core" : null;
}

/**
 * The entry of BLFX's custom Auto-Rec for a guarded trigger. False: BLFX's own macro is to run, mechanic included (DAS · Core does not do
 * it: absent, below its Full level, or without a rule for this item), or this module no longer guards the entry.
 */
export async function playGuarded({ key, trigger, sourceToken=null, targetTokens=[], item=null, activity=null, roll=null, effect=null, data=null }={}) {
  const [type, base] = String(key).split(".");
  const former = BLFX_GUARDS[key] ? blfxLegacy()?.dnd5e?.[type]?.[base] : null;
  if ( former && (await playLegacy(former, { key, trigger, sourceToken, targetTokens, item, activity, roll, effect, data })) ) return true;
  const guard = BLFX_GUARDS[key]?.triggers[trigger];
  const by = guard ? doneBy(guard, { item, activity }) : null;
  if ( !by ) return false;
  if ( guard.kind === "silent" ) return true;
  if ( guard.kind === "like" ) { await playLike(guard, { sourceToken, targetTokens, item, activity, roll, effect, data }); return true; }
  if ( guard.kind === "flight" ) {
    // Fly gives a Speed, it lifts nobody: on the ground, only the spell; the creature is lifted when it takes off (`onMode`).
    const doc = targetTokens?.[0]?.document;
    if ( doc?.movementAction === "fly" ) await playLike(guard, { sourceToken, targetTokens, item, activity, effect });
    else if ( doc ) playHere(guard.cast, doc);
    return true;
  }
  if ( !sourceToken?.document ) return true;
  if ( guard.kind === "burst" ) { playHere(guard.steps, sourceToken.document); return true; }
  if ( guard.kind === "strike" ) {
    // BLFX gives the damage and attack rolls as they come: one, or the list of the message.
    const targets = attacked(Array.isArray(roll) ? roll[0] : roll, targetTokens);
    if ( targets.length ) playStrike(guard, { sourceToken, targets, item });
    // The jump is a choice made after the attacks: moved by hand, nothing says that it will come.
    if ( by === "core" ) awaitTeleport(guard.teleport, { sourceToken, item, blink: true });
  }
  else if ( by !== "elsewhere" ) awaitTeleport(guard, { sourceToken, item, blink: by === "core" });
  return true;
}

/** The token moved: the teleport is played where it left and where it landed. */
function onMoved(doc, movement) {
  const pending = awaited.get(doc.uuid);
  if ( !pending ) return;
  const passed = movement?.passed?.waypoints ?? [];
  if ( pending.blink && !passed.some(w => w.action === "blink") ) return;
  awaited.delete(doc.uuid);
  if ( doc.parent !== canvas.scene ) return;
  const from = spotOf(doc, movement.origin ?? doc._source);
  const to = spotOf(doc, passed.at(-1) ?? movement.destination ?? doc._source);
  const sequence = new Sequence({ moduleName: MODULE_ID });
  if ( !pending.departed ) addSteps(sequence, pending.step.depart, doc, from, to);
  addSteps(sequence, pending.step.arrive, doc, to, from, pending.departed ? 0 : ARRIVAL_MS);
  sequence.play();
  log(`teleport: ${doc.name} arrives`);
}

/**
 * The destination is chosen, on this client: a feature that may send someone else (`mover`) is awaited on the token that will jump. The
 * destination may still be refused, and asked again: nothing is played here.
 */
function onDestination(activity, plans) {
  const item = activity?.item?.uuid;
  const token = plans?.[0]?.token?.document;
  if ( !item || !token || awaited.has(token.uuid) ) return;
  for ( const [uuid, pending] of awaited ) if ( pending.blink && (pending.item === item) && (pending.step.mover === "any") ) {
    awaited.delete(uuid);
    awaited.set(token.uuid, pending);
    return;
  }
}

/** The spell a flight comes from, on this creature: `{ guard, effect, item }` for each effect of a guarded entry of kind "flight". */
async function flightsOf(actor) {
  const map = await loadBlfxMap();
  return (actor?.effects?.filter(e => e.active) ?? []).flatMap(effect => {
    const { activity, item: source } = effect.system?.origin ?? {};
    const item = itemFrom(activity ?? source ?? effect.origin);
    const key = item ? guardKeyOf({ type: item.type, name: item.name, identifier: item.system?.identifier }, BLFX_GUARDS, map) : null;
    const guard = key ? BLFX_GUARDS[key].triggers.afterActiveEffects : null;
    return ((guard?.kind === "flight") && engineHasRule(item, guard.needs)) ? [{ guard, effect, item }] : [];
  });
}

/** A token takes off or lands, on the client that switched its movement mode: the creature is lifted while it flies. */
async function onMode(doc, changes, _options, userId) {
  if ( (userId !== game.user.id) || !("movementAction" in changes) || !engineActive() || (doc.parent !== canvas.scene) || !doc.object ) return;
  const flying = changes.movementAction === "fly";
  for ( const { guard, effect, item } of await flightsOf(doc.actor) ) {
    // The name BLFX gives this image; tied to the effect, it also ends with it.
    const lifted = { name: `${effect.name}-${effect.id}`, object: doc.object };
    const there = Sequencer.EffectManager.getEffects(lifted).length > 0;
    if ( flying && !there ) await playLike(guard, { sourceToken: doc.object, targetTokens: [doc.object], item, effect });
    else if ( !flying && there ) await Sequencer.EffectManager.endEffects(lifted);
  }
}

/** The card of the use, to know when the use is given up. Another teleport of the same creature: the former one will not come any more. */
function onUsed(activity, _usage, results) {
  const item = activity?.item?.uuid;
  const actor = activity?.item?.actor?.uuid;
  if ( actor && (engineTeleport(activity.item, activity) === "core") ) {
    for ( const [uuid, pending] of awaited ) if ( (pending.actor === actor) && (pending.item !== item) ) awaited.delete(uuid);
  }
  if ( !item || !results?.message?.id ) return;
  for ( const pending of awaited.values() ) if ( (pending.item === item) && !pending.message ) pending.message = results.message.id;
}

/** The use is erased (given up): nothing will move. */
function onCardGone(message) {
  for ( const [uuid, pending] of awaited ) if ( pending.message === message.id ) awaited.delete(uuid);
}

/** For the scenarios: the teleports this client still waits for. */
export const awaitedTeleports = () => [...awaited].map(([token, p]) => ({ token, item: p.item, blink: p.blink }));

export function registerBlfxGuards() {
  onUnanswered(log);
  Hooks.on("dnd5e.teleport", (activity, plans) => { onDestination(activity, plans); });
  Hooks.on("moveToken", onMoved);
  Hooks.on("updateToken", (...args) => { onMode(...args).catch(err => log("take-off or landing: not animated", err)); });
  Hooks.on("dnd5e.postUseActivity", onUsed);
  Hooks.on("deleteChatMessage", onCardGone);
}
