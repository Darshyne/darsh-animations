/**
 * SPEC §21: weapon attacks (lot 1), targeted spells and heals (lot 2) played by this module (free or Premium JB2A + PSFX sounds),
 * to do without Automated Animations. Recipes: data/strikes.mjs; choice: core/strikes.mjs.
 *
 * - **With DAS · Core** (Assisted or Full level, outside Theatre of the Mind): on the public hook `dnd5e-combat.resolution`. An
 *   attack (weapon or spell) plays once its verdict is known **after the reactions** (Shield included: no impact on the creature);
 *   a save spell, once all the saves are rolled (success: light impact, D8); a heal or damage without a roll, on the damage roll.
 *   Only once per resolution. Core has already waited for the 3D dice.
 * - **Without it**: on dnd5e's attack message (hit against the noted AC), or on the usage card of a save, heal or damage activity
 *   (full impact), on its author. Never both paths for the same action.
 * - We stay silent when BLFX plays the object (its Auto-Rec), or when Automated Animations plays it (lot 5: only its custom
 *   animations). World setting `strikes`. A player turns effects off on their end through Sequencer's setting.
 * - A trap that strikes is played by runtime/traps.mjs, on its own hook: its use is left alone here (core/trap-uses.mjs).
 * - Sequencer hides an effect according to the viewer's vision: in the dark, they only see what their tokens see (intended).
 */
import { MODULE_ID, jb2aActive, log } from "./shared.mjs";
import { RESOLUTION_HOOK, engineMessageFlags, engineResolves } from "../adapter/engine.mjs";
import { addSound, known } from "./sequencer.mjs";
import { itemSound } from "./psfx-presets.mjs";
import { blfxPlays } from "./blfxmap.mjs";
import { aaPlays, englishKeysOf } from "./aa.mjs";
import { identifiersOf, strikes as registeredStrikes, silenced } from "./registry.mjs";
import { PORTAL_ARRIVAL } from "../data/animations.mjs";
import { chain, domainOn, yieldBlfx } from "./sources.mjs";
import { trapsPlayed } from "./traps.mjs";
import { CRITICAL_SCALE, SAVED_IMPACT, applyAliases, carriesActivity, chooseAction, chooseRider, hitDelay, judgeAgainstAc, resolutionMoment, spellTimeline,
  strikeTimeline } from "../core/strikes.mjs";

const played = new Set();
/** The uses (id of the usage message) whose casting has already been played, before the dice. */
const casts = new Set();
/** The uses whose effect has been played (through the Core path or the card): never twice. */
const done = new Set();
/** Teleports in progress (Misty Step): token id → what plays on arrival, until `until`. */
const teleports = new Map();
/** The delay before playing a utility from its card when DAS · Core has not resolved it (it only opens a resolution with targets). */
const UTILITY_FALLBACK_MS = 1200;

const setting = key => { try { return game.settings.get(MODULE_ID, key); } catch { return true; } };


/** The summary core/strikes.mjs reads. */
export function strikeSummary(item, activity=null, { attackMode=null }={}) {
  const sys = item?.system ?? {};
  const parts = activity?.damage?.parts ?? [];
  const base = sys.damage?.base?.types ? [...sys.damage.base.types] : [];
  const damageTypes = [...new Set([...base, ...parts.flatMap(p => [...(p.types ?? [])])])];
  const named = englishKeysOf(item, activity);
  const { keys, own, ownKey } = applyAliases(named, registeredStrikes());
  return {
    itemType: item?.type, weaponType: sys.type?.value, baseItem: sys.type?.baseItem || null, own, ownKey,
    // Plays a recipe given for it, or as another object (applyAliases hands back the same list when nothing applies).
    given: !!own || (keys !== named) || (identifiersOf(item).length > 1),
    keys, properties: [...(sys.properties ?? [])], attackMode, activityType: activity?.type ?? null,
    attackType: activity?.attack?.type?.value ?? null, classification: activity?.attack?.type?.classification ?? null, damageTypes,
    affects: activity?.target?.affects?.type ?? null, school: sys.school ?? null
  };
}

/** The first name Sequencer knows among candidates. */
const firstKnown = names => (names ?? []).find(known) ?? null;

/** The token of the acting actor, on the viewed scene. */
function sourceTokenOf(actor, speaker=null) {
  const scene = canvas.scene;
  if ( !scene ) return null;
  if ( (speaker?.scene === scene.id) && speaker.token ) return scene.tokens.get(speaker.token)?.object ?? null;
  return actor?.getActiveTokens?.(false, false)?.find(t => t.scene === scene) ?? null;
}

/* -------------------------------------------- */
/*  Renderers                                    */
/* -------------------------------------------- */

/** A weapon blow, shot or throw (lot 1). */
function playWeapon(sequence, choice, source, live, { swooshSound=null, impactSound=null }={}) {
  const file = firstKnown(choice.animation);
  if ( !file ) return { skipped: `no known animation for ${choice.family}`, tried: choice.animation };
  const back = firstKnown(choice.back);
  const sounds = [];
  const swoosh = swooshSound ?? choice.swoosh;
  if ( addSound(sequence, swoosh) ) sounds.push(swoosh);
  const impactFile = firstKnown(choice.impact?.animation);
  const at = hitDelay(choice.kind);
  for ( const step of strikeTimeline(live) ) {
    const target = step.token;
    const scale = step.critical ? CRITICAL_SCALE : 1;
    const fx = sequence.effect().file(file).delay(step.delay);
    if ( choice.kind === "onTarget" ) fx.atLocation(target).scaleToObject(1.4 * scale);
    else if ( choice.kind === "shot" ) fx.atLocation(source).stretchTo(target).missed(!step.hit);
    else {
      // Blow: the weapon starts from the attacker and turns towards the target, five squares wide per token square (size of JB2A animations).
      const size = (source.document.width ?? 1) * 5 * scale;
      fx.atLocation(source).rotateTowards(target).anchor({ x: 0.4, y: 0.5 }).size(size, { gridUnits: true }).randomizeMirrorY()
        .missed(!step.hit);
    }
    if ( back && (choice.kind === "shot") ) {
      sequence.effect().file(back).atLocation(target).stretchTo(source).delay(step.delay + at + 100);
    }
    if ( step.impact && impactFile ) {
      const impact = sequence.effect().file(impactFile).atLocation(target).scaleToObject((choice.impact.scale ?? 1) * scale)
        .delay(step.delay + at);
      if ( step.critical ) impact.repeats(2, 180);
      const sound = impactSound ?? choice.impact.sound;
      if ( addSound(sequence, sound, { delay: step.delay + at, volume: step.critical ? 1 : 0.7 }) ) sounds.push(sound);
    }
  }
  return { played: file, back, sounds };
}

/** A targeted spell or heal (lot 2): casting on the caster, projectile or effect on the target, damage type impact. */
function playSpell(sequence, choice, source, live, { skipCast=false }={}) {
  const file = firstKnown(choice.animation);
  const castFile = skipCast ? null : firstKnown(choice.cast);
  const impactFile = firstKnown(choice.impact?.animation);
  if ( !file && !castFile && !impactFile ) return { skipped: `no known animation for ${choice.family}`, tried: choice.animation };
  const sounds = [];
  // Teleport: vanishing on the spot; the reappearance plays when the token arrives (updateToken).
  if ( choice.kind === "teleport" ) {
    if ( file ) sequence.effect().file(file).atLocation(source).scaleToObject(1.6);
    if ( choice.sound && addSound(sequence, choice.sound) ) sounds.push(choice.sound);
    teleports.set(source.document.id, { arrive: firstKnown(choice.arrive), sound: choice.arriveSound, until: Date.now() + 20000 });
    return { played: file, sounds, teleport: true };
  }
  let lead = 0;
  if ( castFile ) {
    sequence.effect().file(castFile).atLocation(source).scaleToObject(1.8).belowTokens();
    lead = 500;
  }
  if ( !skipCast && choice.castSound && addSound(sequence, choice.castSound) ) sounds.push(choice.castSound);
  const at = (choice.kind === "shot") ? hitDelay("shot") : 250;
  let first = true;
  for ( const step of spellTimeline(live) ) {
    const target = step.token;
    const scale = (step.critical ? CRITICAL_SCALE : 1) * (step.saved ? SAVED_IMPACT.scale : 1);
    const start = lead + step.delay;
    if ( file ) {
      const fx = sequence.effect().file(file).delay(start);
      if ( choice.kind === "shot" ) fx.atLocation(source).stretchTo(target).missed(!step.hit);
      else fx.atLocation(target).scaleToObject(1.5 * scale * (choice.scale ?? 1));
    }
    // The spell's sound on each projectile (Magic Missile), once otherwise.
    if ( choice.sound && (first || (choice.kind === "shot")) && addSound(sequence, choice.sound, { delay: start,
      volume: step.saved ? SAVED_IMPACT.volume : choice.volume }) ) sounds.push(choice.sound);
    if ( step.impact && impactFile ) {
      const impact = sequence.effect().file(impactFile).atLocation(target).scaleToObject((choice.impact.scale ?? 1) * scale)
        .delay(start + at);
      if ( choice.impact.tint ) impact.tint(choice.impact.tint);
      if ( step.critical ) impact.repeats(2, 180);
      if ( addSound(sequence, choice.impact.sound, { delay: start + at,
        volume: step.saved ? SAVED_IMPACT.volume : (step.critical ? 1 : 0.7) }) ) sounds.push(choice.impact.sound);
    }
    first = false;
  }
  return { played: file ?? castFile ?? impactFile, cast: castFile, impact: impactFile, sounds };
}

/** An object with a sound and no animation (an instrument): the sound alone, sent like those of the animations (every client, its volume). */
function playAlone(item, sound, { local=false }={}) {
  const sequence = new Sequence({ moduleName: MODULE_ID });
  if ( !addSound(sequence, sound) ) return { skipped: `unknown sound: ${sound}` };
  sequence.play(local ? { local: true } : undefined);
  log(`sound: ${item.name} (${sound})`);
  return { played: true, action: "sound", sounds: [sound] };
}

/**
 * Plays an action: weapon attack, targeted spell, heal. `targets`: `[{ token: Token, hit, critical, reason, save, times }]`. Returns
 * `{ played, family, … }` or `{ skipped }`.
 * @param {{ item: Item, activity?: object, source: Token, targets: object[], attackMode?: string }} action
 */
/** Is JB2A a usable source for attacks (present, not switched off in the "Animation sources" window)? */
const ownOn = () => chain("strikes").includes("jb2a");
/** Does BLFX play this object on its own, placed before JB2A? (Placed after: both play.) */
const blfxFirst = item => yieldBlfx("strikes", "jb2a") && blfxPlays(item);

/** What stops a rendering before even choosing: `{ skipped }`, or null. */
function gate({ item, activity, source }, force) {
  if ( !force && !domainOn("strikes") ) return { skipped: "strike animations turned off" };
  if ( !(force ? jb2aActive() : ownOn()) ) return { skipped: "JB2A (free or Premium) and Sequencer needed, and not turned off" };
  if ( !source ) return { skipped: "acting token not on the viewed scene" };
  if ( silenced(item) ) return { skipped: "no animation chosen for this object" };
  // Area spell: the area is played elsewhere (BLFX, or runtime/areas.mjs); no extra impact per target.
  if ( activity?.target?.template?.type && (activity.type !== "attack") ) return { skipped: "area spell (played with its area)" };
  if ( !force && blfxFirst(item) ) return { skipped: "played by BLFX" };
  if ( !force && aaPlays(item, { activity, domain: "strikes" }) ) return { skipped: "played by Automated Animations" };
  return null;
}

/**
 * The casting alone, on the caster, as soon as a spell is cast (before the dice: user decision, 2026-11-07). The rest (projectile,
 * effect, impact) follows at the verdict, without replaying it. Nothing for a weapon attack.
 */
export function playCast({ item, activity=null, source }, { force=false }={}) {
  const stop = gate({ item, activity, source }, force);
  if ( stop ) return stop;
  const choice = chooseAction(strikeSummary(item, activity));
  if ( choice?.action !== "spell" ) return { skipped: "not a spell" };
  const castFile = firstKnown(choice.cast);
  if ( !castFile ) return { skipped: `no known cast for ${choice.family}` };
  const sequence = new Sequence({ moduleName: MODULE_ID });
  sequence.effect().file(castFile).atLocation(source).scaleToObject(1.8).belowTokens();
  const sounds = (choice.castSound && addSound(sequence, choice.castSound)) ? [choice.castSound] : [];
  sequence.play();
  log(`cast (${choice.family}): ${item.name}`);
  return { cast: castFile, sounds, family: choice.family };
}

/**
 * Plays an action: weapon attack, targeted spell, heal. `targets`: `[{ token: Token, hit, critical, reason, save, times }]`.
 * `skipCast`: the casting is already played (playCast). Returns `{ played, family, … }` or `{ skipped }`.
 */
export function playStrike({ item, activity=null, source, targets=[], attackMode=null }, { force=false, skipCast=false, local=false }={}) {
  const stop = gate({ item, activity, source }, force);
  if ( stop ) return stop;
  const summary = strikeSummary(item, activity, { attackMode });
  const choice = chooseAction(summary);
  // A recipe or a « plays as » given for this object (a GM's choice, another module) keeps its sounds, silence included.
  const own = summary.given ? null : itemSound(item, [choice?.swoosh, choice?.impact?.sound, choice?.sound].filter(Boolean));
  if ( own?.alone && ["check", "utility"].includes(activity?.type) ) return playAlone(item, own.sound, { local });
  if ( !choice ) return { skipped: "nothing to animate for this activity" };
  const live = targets.filter(t => t.token);
  // A per-item recipe "on the caster": played on the caster, whatever was targeted.
  if ( choice.self ) live.splice(0, live.length, { token: source });
  // Boon, heal or teleport without a designated target: on the caster.
  if ( !live.length && ["onTarget", "heal", "teleport"].includes(choice.kind)
    && ["utility", "heal", "teleport", "enchant", "transform", "check"].includes(activity?.type) ) live.push({ token: source });
  if ( !live.length ) return { skipped: "no target on the viewed scene" };
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const dedicated = own?.alone ? null : own?.sound;
  const ranged = dedicated?.startsWith("psfx.ranged-weapons.");
  const result = (choice.action === "weapon")
    ? playWeapon(sequence, choice, source, live, { swooshSound: ranged ? dedicated : null, impactSound: ranged ? null : dedicated })
    : playSpell(sequence, dedicated ? { ...choice, sound: dedicated } : choice, source, live, { skipCast });
  if ( result.skipped ) return result;
  // `local`: on this client only (a preview the GM asks for while building an object: the table does not see it).
  sequence.play(local ? { local: true } : undefined);
  log(`${choice.action} (${choice.family}): ${item.name} → ${live.map(t => `${t.token.name}${t.hit === false ? " (miss)"
    : t.critical ? " (crit)" : t.save?.success ? " (saved)" : ""}${(t.times > 1) ? ` ×${t.times}` : ""}`).join(", ")}`);
  return { ...result, family: choice.family, action: choice.action, kind: choice.kind, targets: live.map(t => t.token.name) };
}

/**
 * Will this rendering play this object (so that a shipped Automated Animations entry stays silent, runtime/aa.mjs)? Setting on,
 * JB2A present, not an area, a recipe found, BLFX does not play it.
 */
export function strikesWouldPlay(item, activity=null) {
  if ( !domainOn("strikes") || !ownOn() ) return false;
  if ( activity?.target?.template?.type && (activity.type !== "attack") ) return false;
  if ( blfxFirst(item) ) return false;
  const acts = activity ? [activity] : [...(item?.system?.activities ?? [])];
  return acts.some(a => !!chooseAction(strikeSummary(item, a)));
}

/* -------------------------------------------- */
/*  DAS · Core path                              */
/* -------------------------------------------- */

async function onResolution(resolution, event) {
  const usage = resolution?.origin ?? resolution?.carrier;
  const moment = resolutionMoment(resolution, event);
  const opening = (event?.type === "opened") && usage && !casts.has(usage);
  if ( !moment && !opening ) return;
  if ( trapsPlayed.has(usage, resolution.activity) ) return;
  if ( opening ) casts.add(usage);
  const activity = await fromUuid(resolution.activity).catch(() => null);
  const item = activity?.item ?? null;
  if ( !item ) return;
  // Potions and consumables without an attack roll: runtime/consumables.mjs plays them on the usage card (like `playUsage` without
  // Core). Playing them here too gave a casting on opening, then a second heal once the potion was resolved.
  if ( (item.type === "consumable") && !resolution.plan?.attack ) return;
  const message = game.messages.get(resolution.attack?.messageId ?? resolution.carrier);
  const source = sourceTokenOf(item.actor, message?.speaker);
  // Casting as soon as the resolution opens (the usage card), before the dice.
  if ( opening && !moment ) {
    if ( playCast({ item, activity, source }).skipped ) casts.delete(usage);
    return;
  }
  if ( opening ) casts.delete(usage);   // opened with its verdict (roll outside a card): everything plays at once
  const key = `${resolution.id}:${resolution.attack?.messageId ?? moment}`;
  if ( played.has(key) ) return;
  played.add(key);
  if ( usage ) done.add(usage);
  const targets = (resolution.targets ?? []).filter(t => !t.unaffected && ((resolution.plan.darts > 0) ? (t.times ?? 0) > 0 : true))
    .map(t => ({ token: fromUuidSync(t.token, { strict: false })?.object ?? null, hit: t.hit, critical: t.critical, reason: t.reason,
      save: t.save, times: (resolution.plan.darts > 0) ? t.times : 1 }))
    .filter(t => t.token && (t.token.scene === canvas.scene));
  const attackMode = message?.rolls?.[0]?.options?.attackMode ?? message?.system?.mode ?? null;
  const result = playStrike({ item, activity, source, targets, attackMode }, { skipCast: casts.has(usage) });
  if ( result.skipped ) log(`animation skipped (${item.name}): ${result.skipped}`);
}

/* -------------------------------------------- */
/*  dnd5e path (without DAS · Core)              */
/* -------------------------------------------- */

/** The targets noted on a dnd5e message (`system.targets`), on the viewed scene. */
function notedTargets(message) {
  return (message.system?.targets ?? []).map(t => {
    const doc = fromUuidSync(t.token ?? t.actor, { strict: false });
    return { token: doc?.object ?? doc?.getActiveTokens?.(false, false)?.[0] ?? null, ac: t.ac };
  });
}

function onMessage(message) {
  if ( !message.isAuthor || played.has(message.id) ) return;
  if ( message.type === "damage" ) return onRiders(message);
  if ( !carriesActivity(message) ) return;   // turn card, rest card…: no activity to read (and dnd5e 6.1 throws on a turn card)
  const usageId = (message.type === "usage") ? message.id : (message.system?.origin ?? null);
  if ( trapsPlayed.has(usageId, message.getAssociatedActivity?.()?.uuid) ) return;
  awaitPortalArrival(message);
  // DAS · Core does not resolve a utility without a target: the card plays it, unless Core did it meanwhile.
  if ( engineResolves() ) {
    const activity = message.getAssociatedActivity?.() ?? null;
    if ( (message.type !== "usage") || !["utility", "teleport", "enchant", "transform", "check"].includes(activity?.type) ) return;
    played.add(message.id);
    setTimeout(() => { if ( !done.has(message.id) ) playUsage(message, activity); }, UTILITY_FALLBACK_MS);
    return;
  }
  const activity = message.getAssociatedActivity?.() ?? null;
  if ( message.type === "attack" ) {
    played.add(message.id);
    const item = activity?.item ?? message.getAssociatedItem?.() ?? null;
    if ( !item ) return;
    const roll = message.rolls?.[0];
    const targets = judgeAgainstAc(roll, notedTargets(message)).filter(t => t.token && (t.token.scene === canvas.scene));
    const usage = message.system?.origin ?? message.getFlag?.("dnd5e", "originatingMessage") ?? null;
    const result = playStrike({ item, activity, source: sourceTokenOf(item.actor, message.speaker), targets,
      attackMode: roll?.options?.attackMode ?? message.system?.mode ?? null }, { skipCast: !!usage && casts.has(usage) });
    if ( result.skipped ) log(`animation skipped (${item.name}): ${result.skipped}`);
    return;
  }
  // Usage card of an attack roll spell: the casting right away, before the roll; the projectile will follow on the attack message.
  if ( (message.type === "usage") && (activity?.type === "attack") ) {
    played.add(message.id);
    const item = activity.item;
    if ( !playCast({ item, activity, source: sourceTokenOf(item?.actor, message.speaker) }).skipped ) casts.add(message.id);
    return;
  }
  // Usage card of an activity without an attack roll: save (results unknown here), heal, damage, utility.
  if ( (message.type !== "usage") || !["save", "heal", "damage", "utility", "teleport", "enchant", "transform", "check"].includes(activity?.type) ) return;
  played.add(message.id);
  playUsage(message, activity);
}

/** Plays the effect of a usage card (save, heal, damage, utility), once. */
function playUsage(message, activity) {
  done.add(message.id);
  const item = activity.item;
  if ( item?.type === "consumable" ) return;   // potions and consumables: runtime/consumables.mjs
  const targets = notedTargets(message).filter(t => t.token && (t.token.scene === canvas.scene));
  const result = playStrike({ item, activity, source: sourceTokenOf(item.actor, message.speaker), targets });
  if ( result.skipped ) log(`animation skipped (${item.name}): ${result.skipped}`);
}

/** Damage added to a weapon's roll by DAS · Core (Sneak Attack: `flags.dnd5e-combat.sneak`), on the target. */
function onRiders(message) {
  const flags = engineMessageFlags(message);
  for ( const key of ["sneak"] ) {
    const rider = flags[key];
    if ( !rider?.target ) continue;
    played.add(message.id);
    const item = rider.item ? fromUuidSync(rider.item, { strict: false }) : null;
    if ( !domainOn("strikes") || !ownOn() || (item && blfxFirst(item)) ) continue;
    const doc = fromUuidSync(rider.target, { strict: false });
    const target = doc?.object ?? doc?.getActiveTokens?.(false, false)?.[0] ?? null;
    const choice = chooseRider(key);
    const file = firstKnown(choice?.animation);
    if ( !target || !file || (target.scene !== canvas.scene) ) continue;
    const sequence = new Sequence({ moduleName: MODULE_ID });
    sequence.effect().file(file).atLocation(target).scaleToObject(choice.scale);
    addSound(sequence, choice.sound);
    sequence.play();
    log(`rider ${key}: ${target.name}`);
  }
}

/**
 * A travel spell BLFX plays from our portal entry (departure only): the same portal where the caster arrives, if its token moves within
 * the teleport window. Set before the JB2A path, which replaces it when it plays its own teleport (BLFX placed after JB2A).
 */
function awaitPortalArrival(message) {
  if ( message.type !== "usage" ) return;
  const item = message.getAssociatedActivity?.()?.item ?? message.getAssociatedItem?.() ?? null;
  // The spells only: the monsters' feature "Teleport" has its own arrival (runtime/blfx-guards.mjs).
  if ( (item?.type !== "spell") || !PORTAL_ARRIVAL.spells.includes(item.system?.identifier) || !blfxPlays(item) ) return;
  const source = sourceTokenOf(item.actor, message.speaker);
  const arrive = firstKnown(PORTAL_ARRIVAL.files);
  if ( !source || !arrive ) return;
  teleports.set(source.document.id, { arrive, sound: PORTAL_ARRIVAL.sound, scale: PORTAL_ARRIVAL.scale, below: true,
    until: Date.now() + 20000 });
}

/** Arrival of a teleport: the reappearance on the new square. */
function onTokenMoved(doc, changes) {
  const pending = teleports.get(doc.id);
  if ( !pending || !(("x" in changes) || ("y" in changes)) ) return;
  teleports.delete(doc.id);
  if ( (Date.now() > pending.until) || !pending.arrive || (doc.parent !== canvas.scene) ) return;
  const size = canvas.grid.size;
  const at = { x: doc._source.x + (doc._source.width * size / 2), y: doc._source.y + (doc._source.height * size / 2) };
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const effect = sequence.effect().file(pending.arrive).atLocation(at).size(doc._source.width * (pending.scale ?? 1.6) * size).delay(150);
  if ( pending.below ) effect.belowTokens();
  addSound(sequence, pending.sound, { delay: 150 });
  sequence.play();
  log(`teleport: ${doc.name} arrives`);
}

/* -------------------------------------------- */
/*  Entries                                      */
/* -------------------------------------------- */

/**
 * To check in game (GM, MCP connector), without a roll: `previewStrike({ item, activity, source, targets, miss, critical, saved, times,
 * attackMode })`. `item`: uuid, or name / identifier of an object of the `source` actor; `activity`: id, or type ("attack", "save",
 * "heal"); `source`, `targets`: tokens of the viewed scene, by name or id.
 */
export async function previewStrike({ item, activity=null, source, targets=[], miss=false, critical=false, saved=false, times=1,
  attackMode=null }={}) {
  const find = ref => canvas.scene?.tokens.find(t => (t.id === ref) || (t.name === ref))?.object ?? null;
  const owned = find(source)?.actor?.items.find(i => (i.name === item) || (i.system?.identifier === item)) ?? null;
  const doc = owned ?? await fromUuid(item).catch(() => null);
  if ( !doc ) {
    const list = find(source)?.actor?.items.filter(i => [...(i.system?.activities ?? [])].length).map(i => i.name) ?? [];
    throw new Error(`item not found: ${item} (items with activities on ${source}: ${list.join(", ")})`);
  }
  const acts = doc.system?.activities;
  const act = (activity ? (acts?.get(activity) ?? acts?.find?.(a => a.type === activity)) : null)
    ?? acts?.find?.(a => ["attack", "save", "heal", "damage"].includes(a.type)) ?? acts?.find?.(a => ["utility", "teleport", "enchant", "transform", "check"].includes(a.type)) ?? null;
  return playStrike({ item: doc, activity: act, source: find(source), attackMode,
    targets: targets.map(find).filter(Boolean).map(token => ({ token, hit: (act?.type === "attack") ? !miss : null,
      critical: critical && !miss, reason: miss ? "miss" : "hit", save: (act?.type === "save") ? { success: saved } : null, times })) },
  { force: true });
}

export function registerStrikes() {
  game.settings.register(MODULE_ID, "strikes", {
    name: "DARSHANIM.Settings.Strikes.Name", hint: "DARSHANIM.Settings.Strikes.Hint",
    scope: "world", config: false, type: Boolean, default: true
  });
  Hooks.on(RESOLUTION_HOOK, (resolution, event) => {
    onResolution(resolution, event).catch(err => console.error(`${MODULE_ID} | strike animation`, err));
  });
  Hooks.on("createChatMessage", message => {
    try { onMessage(message); } catch(err) { console.error(`${MODULE_ID} | strike animation`, err); }
  });
  Hooks.on("updateToken", (doc, changes) => {
    try { onTokenMoved(doc, changes); } catch(err) { console.error(`${MODULE_ID} | teleport animation`, err); }
  });
}
