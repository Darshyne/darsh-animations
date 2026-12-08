/**
 * Precast (journal §35): a loop under the token and a light sound while an action is being prepared — from the click to the card,
 * through the aiming, the slot, the legality window, a Counterspell being asked. DAS · Core says when a use begins and ends
 * (`dnd5e-combat.usage`, on the client that uses the activity); this client plays the loop through Sequencer (seen by all, following
 * the token's visibility) and stops it at the end, whatever the reason. Without DAS · Core nothing plays.
 *
 * What plays depends on the nature of the action (core/precast.mjs `precastCategory`): the school of a spell, a melee or ranged
 * attack, a heal, a feature, an item — each with the GM's choice from the « Precast » window (world setting `precast`), else the
 * shipped list (data/precast.mjs), first installed. A source switched off in « Animation sources » is skipped.
 *
 *  - Nothing shows for a use that ends within `PRECAST_TIMING.delay`: an instant action has its own animation.
 *  - The precast is independent of the animation of the action itself (user's decision, 2026-12-05): it plays whatever library
 *    animates the spell or the attack afterwards — the aiming is DAS's own moment, no library plays anything during it. At the
 *    launch the loop fades out (`PRECAST_TIMING.fadeOut`) while the action's own animation starts: one follows the other.
 *    It shows the nature of the action, not the item: a per-item choice « no animation » (journal §34) silences the item's own
 *    animations, never its precast (user's decision, 2026-12-05).
 *  - The effect is not persistent (nothing written in the world) and has a cap: a forgotten one ends by itself.
 *  - The sound is one shot, never a loop (a late-loaded loop survives its stop: runtime/casting.mjs). It is heard by all, except
 *    for a hidden or invisible token: then only by this client and the GMs (a sound does not follow the token's visibility).
 *  - The built-in drawing (no library) goes through the module's socket; each client draws it only on a token it sees.
 */

import { MODULE_ID, log } from "./shared.mjs";
import { USAGE_HOOK } from "../adapter/engine.mjs";
import { known } from "./sequencer.mjs";
import { sourcesValue } from "./sources.mjs";
import { PRECAST, PRECAST_TIMING } from "../data/precast.mjs";
import { colorNumber, firstPlayable, normalizePrecast, precastCategory, precastPlan, recolour } from "../core/precast.mjs";

export const PRECAST_SETTING = "precast";
const SOCKET = `module.${MODULE_ID}`;
const effectName = tokenId => `${MODULE_ID}.precast.${tokenId}`;

/** The uses open on this client: usage id → `{ id, token, category, plan, timer, playing }`. */
const open = new Map();
/** The built-in drawings on this client: id → `{ end() }`. */
const drawings = new Map();
/** What was decided for the last event of the engine (scenarios). */
let last = null;

/** The world setting, completed. */
export function precastValue() {
  try { return normalizePrecast(game.settings.get(MODULE_ID, PRECAST_SETTING)); }
  catch { return normalizePrecast(null); }
}

/** Save the setting (GM). */
export async function savePrecast(value) {
  await game.settings.set(MODULE_ID, PRECAST_SETTING, normalizePrecast(value));
}

/** For the scenarios: without argument returns the value; with `value`, applies it and returns the former one. */
export async function precastSetting({ value }={}) {
  const before = precastValue();
  if ( value !== undefined ) await savePrecast(value);
  return before;
}

/** The nature of this use. */
export function categoryOf(item, activity) {
  return precastCategory({
    itemType: item?.type ?? null,
    school: item?.system?.school ?? null,
    activityType: activity?.type ?? null,
    attackType: activity?.attack?.type?.value ?? null,
    thrown: false
  });
}

/** The source a Sequencer name belongs to, for the « Animation sources » switches. */
function sourceOf(name) {
  if ( name === "native" ) return "native";
  if ( /^blfx\d*\./.test(name) ) return "blfx";
  if ( /^(jb2a|psfx)\./.test(name) ) return "jb2a";
  return null;
}

/** What would play for a plan on this client: `{ animation: { name, recolor?, tint?, overlap? }|null, sound: name|null }`. */
export function resolvePlan(plan) {
  const off = sourcesValue().off;
  // A choice of the GM plays as chosen; the shipped lists skip a source that is switched off.
  const usable = (name, custom) => (name === "native") || (known(name) && (custom || !off.includes(sourceOf(name))));
  const animation = firstPlayable(plan.animations.filter(a => plan.custom.animation || !off.includes(sourceOf(a.name))),
    name => usable(name, plan.custom.animation));
  const sound = firstPlayable(plan.sounds, name => usable(name, plan.custom.sound));
  return { animation, sound: sound?.name ?? null };
}

/* -------------------------------------------- */
/*  The built-in drawing                          */
/* -------------------------------------------- */

/** Draws on this client, until `end()` or the cap. `shape`: `circle` (breathing disc, turning arc) or `pulse` (leaving rings). */
function drawNative({ id, token: uuid, color, shape }) {
  if ( !canvas?.ready || !canvas.interface || drawings.has(id) ) return false;
  const token = fromUuidSync(uuid, { strict: false })?.object;
  if ( !token || (token.scene !== canvas.scene) ) return false;
  const g = new PIXI.Graphics();
  canvas.interface.addChild(g);
  const still = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  const start = performance.now();
  let ending = null;
  const finish = () => {
    canvas.app.ticker.remove(tick);
    if ( !g.destroyed ) g.destroy();
    drawings.delete(id);
  };
  const tick = () => {
    const now = performance.now();
    const elapsed = now - start;
    if ( g.destroyed || token.destroyed || (elapsed > PRECAST_TIMING.cap) ) return finish();
    if ( ending && ((now - ending) >= PRECAST_TIMING.fadeOut) ) return finish();
    g.clear();
    g.visible = token.visible;
    if ( !g.visible ) return;
    const fade = Math.min(1, elapsed / PRECAST_TIMING.fadeIn) * (ending ? 1 - ((now - ending) / PRECAST_TIMING.fadeOut) : 1);
    const { x, y } = token.center;
    g.position.set(x, y);
    const size = Math.max(token.w, token.h) / 2;
    if ( shape === "circle" ) {
      const radius = size * PRECAST_TIMING.scale.circle * 0.62;
      const breath = still ? 0.5 : (0.5 + (0.5 * Math.sin((elapsed / PRECAST_TIMING.breath) * Math.PI * 2)));
      g.beginFill(color, (0.10 + (0.12 * breath)) * fade).drawCircle(0, 0, radius).endFill();
      g.lineStyle(2, color, (0.35 + (0.25 * breath)) * fade).drawCircle(0, 0, radius);
      const turn = still ? 0 : (elapsed / 4000) * Math.PI * 2;
      for ( const offset of [0, Math.PI] ) {
        g.lineStyle(3, color, 0.8 * fade);
        g.arc(0, 0, radius * 0.86, turn + offset, turn + offset + (Math.PI / 3));
        g.lineStyle(0);
      }
    } else {
      // Two rings, half a pulse apart: each leaves the token's edge bright and fades as it grows.
      const t = still ? 0.25 : ((elapsed % PRECAST_TIMING.pulse) / PRECAST_TIMING.pulse);
      const width = Math.max(3, size * 0.07);
      for ( const shift of [0, 0.5] ) {
        const p = (t + shift) % 1;
        const radius = size * (0.95 + ((PRECAST_TIMING.scale.pulse - 0.95) * p));
        const alpha = (1 - p) * fade;
        g.beginFill(color, 0.08 * alpha).drawCircle(0, 0, radius).endFill();
        g.lineStyle(width, color, 0.9 * alpha).drawCircle(0, 0, radius);
        g.lineStyle(0);
      }
    }
  };
  canvas.app.ticker.add(tick);
  drawings.set(id, { end: () => { ending ??= performance.now(); } });
  return true;
}

function endNative(id) {
  drawings.get(id)?.end();
}

/* -------------------------------------------- */
/*  Play and stop                                 */
/* -------------------------------------------- */

/** Who hears the sound: everyone (null), or this client and the GMs for a token the others may not see. */
function audience(token) {
  const hidden = token.hidden || token.actor?.statuses?.has("invisible") || token.actor?.statuses?.has("hiding");
  if ( !hidden ) return null;
  return [...new Set([game.user.id, ...game.users.filter(u => u.isGM).map(u => u.id)])];
}

/**
 * Starts what a plan plays on a token. `local`: on this client only (the window's test button). Returns
 * `{ animation, sound, native, name }` (what plays; `animation` null: nothing to show).
 */
function start(token, plan, { id, local=false, volume }) {
  const { animation, sound } = resolvePlan(plan);
  const native = animation?.name === "native";
  const hasSequencer = !!globalThis.Sequence;
  const name = effectName(token.id);
  if ( native ) {
    const payload = { action: "precast", id, token: token.uuid, color: colorNumber(plan.color), shape: plan.shape };
    if ( !local ) game.socket.emit(SOCKET, payload);
    drawNative(payload);
  }
  let timer = null;
  if ( hasSequencer && ((animation && !native) || sound) ) {
    const copy = sequence => {
      const effect = sequence.effect().file(animation.name).name(name)
        .attachTo(token.object ?? token, { bindVisibility: true, bindAlpha: true })
        .scaleToObject(PRECAST_TIMING.scale[plan.shape] ?? 2).belowTokens()
        .fadeIn(PRECAST_TIMING.fadeIn).fadeOut(PRECAST_TIMING.fadeOut).duration(PRECAST_TIMING.cap);
      if ( animation.recolor ) {
        // Only what changes: a zero left in the filter is not neutral for every Sequencer version.
        const turn = Object.fromEntries(Object.entries(recolour(animation.recolor, plan.color)).filter(([, v]) => v));
        if ( Object.keys(turn).length ) effect.filter("ColorMatrix", turn);
      }
      else if ( animation.tone ) effect.filter("ColorMatrix", { saturate: -1 }).tint(plan.color);
      else if ( animation.tint ) effect.tint(plan.color);
      if ( local ) effect.locally();
    };
    const sequence = new Sequence({ moduleName: MODULE_ID });
    if ( animation && !native ) {
      copy(sequence);
      // A file that is not a seamless loop (it fades in and out) gets a second copy half a cycle later: one is bright while the
      // other fades, the token is never bare. Our own timer, cancelled by `stop` — a delayed effect would outlive a short aiming.
      if ( animation.overlap ) timer = setTimeout(() => {
        const second = new Sequence({ moduleName: MODULE_ID });
        copy(second);
        second.play();
      }, Math.round(animation.overlap / 2));
    }
    if ( sound && (volume > 0) ) {
      const section = sequence.sound().file(sound).volume(volume);
      const users = audience(token);
      if ( local ) section.locally();
      else if ( users ) section.forUsers(users);
    }
    sequence.play();
  }
  return { animation: (animation && (native || hasSequencer)) ? animation.name : null, sound: (hasSequencer && (volume > 0)) ? sound : null, native, name, timer };
}

/** Stops what `start` began. */
async function stop(token, playing, { id, local=false }) {
  if ( !playing ) return;
  clearTimeout(playing.timer);
  if ( playing.native ) {
    if ( !local ) game.socket.emit(SOCKET, { action: "precastEnd", id });
    endNative(id);
  } else if ( playing.animation ) {
    await globalThis.Sequencer?.EffectManager?.endEffects?.({ name: playing.name }, !local);
  }
}

/** `dnd5e-combat.usage`: a use begins or ends on this client. Returns what was decided (scenarios). */
export function onUsage(event) {
  if ( !event?.id ) return { skipped: "no id" };
  if ( event.phase === "end" ) {
    const entry = open.get(event.id);
    if ( !entry ) return { skipped: "not open" };
    open.delete(event.id);
    clearTimeout(entry.timer);
    if ( entry.playing ) {
      stop(entry.token, entry.playing, { id: entry.id }).catch(err => console.error(`${MODULE_ID} | precast`, err));
      log(`precast (${entry.category}) on ${entry.token.name}: stopped — ${event.reason}`);
    }
    return { ended: entry.category, played: !!entry.playing, reason: event.reason };
  }
  const { token, item, activity } = event;
  if ( !token || !item || (token.parent !== canvas.scene) ) return { skipped: "no token on the viewed scene" };
  const category = categoryOf(item, activity);
  const value = precastValue();
  const plan = precastPlan(value, category);
  if ( !plan?.on ) return { skipped: `${plan?.group ?? category} switched off` };
  if ( !plan.animations.length && !plan.sounds.length ) return { skipped: `nothing set for ${category}` };
  const entry = { id: event.id, token, category, plan, playing: null, timer: null };
  entry.timer = setTimeout(() => {
    if ( !open.has(entry.id) ) return;
    // A use that follows another on the same token takes its place.
    for ( const other of open.values() ) {
      if ( (other !== entry) && (other.token === token) && other.playing ) {
        stop(other.token, other.playing, { id: other.id }).catch(() => {});
        other.playing = null;
      }
    }
    entry.playing = start(token, plan, { id: entry.id, volume: value.volume });
    log(`precast (${category}) on ${token.name}: ${entry.playing.animation ?? "no animation"}${entry.playing.sound ? `, ${entry.playing.sound}` : ""}`);
  }, PRECAST_TIMING.delay);
  open.set(entry.id, entry);
  return { waiting: category };
}

/**
 * The window's test button, and the scenarios: plays an entry on a token for `ms`, on this client only unless `local: false`.
 * `value`: a setting value not saved yet (the window's). Returns what plays.
 */
export async function previewPrecast({ tokenId=null, category, ms=3000, value=null, local=true }={}) {
  const token = (tokenId ? canvas.scene?.tokens.get(tokenId) : null) ?? canvas.tokens?.controlled?.[0]?.document
    ?? canvas.scene?.tokens.find(t => t.isOwner && t.actor) ?? null;
  if ( !token ) return { error: "no token" };
  const v = normalizePrecast(value ?? precastValue());
  const plan = precastPlan(v, category);
  if ( !plan ) return { error: `unknown category ${category}` };
  const id = `preview-${foundry.utils.randomID()}`;
  await globalThis.Sequencer?.EffectManager?.endEffects?.({ name: effectName(token.id) }, !local);
  const playing = start(token, plan, { id, local, volume: v.volume });
  setTimeout(() => stop(token, playing, { id, local }).catch(() => {}), ms);
  const { timer, ...played } = playing;
  return { token: token.id, category, ...played };
}

/** For the scenarios: what is open and what plays on this client. */
export function precastState() {
  const manager = globalThis.Sequencer?.EffectManager;
  return {
    open: [...open.values()].map(e => ({ id: e.id, token: e.token.id, category: e.category, playing: e.playing?.animation ?? null,
      sound: e.playing?.sound ?? null, native: !!e.playing?.native })),
    effects: [...new Set((manager?.getEffects?.() ?? []).map(e => e.data?.name).filter(n => n?.startsWith(`${MODULE_ID}.precast.`)))],
    copies: (manager?.getEffects?.() ?? []).filter(e => e.data?.name?.startsWith(`${MODULE_ID}.precast.`)).length,
    drawings: drawings.size,
    last,
    categories: Object.keys(PRECAST)
  };
}

export function registerPrecast() {
  game.settings.register(MODULE_ID, PRECAST_SETTING, { scope: "world", config: false, type: Object, default: null });
  Hooks.on(USAGE_HOOK, event => { last = { phase: event?.phase ?? null, ...onUsage(event) }; });
  game.socket.on(SOCKET, payload => {
    if ( payload?.action === "precast" ) drawNative(payload);
    else if ( payload?.action === "precastEnd" ) endNative(payload.id);
  });
  // A scene that goes away takes its drawings; Sequencer removes its own effects.
  Hooks.on("canvasTearDown", () => { for ( const d of drawings.values() ) d.end(); });
}
