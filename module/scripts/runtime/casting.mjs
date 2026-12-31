/**
 * The BLFX casting that does not stop (bug reported by the user on 2026-10-13): for an area spell, BLFX plays on the caster a
 * **persistent** casting animation and sound (`Video-<item name>-<token id>`, `Sound-<…>`, in BLFX's `macros/spell/spellMacro.js`),
 * which it only stops when the area is placed (`onCircleTemplate` and the like). It only knows cancellation for V13 templates
 * (`destroyMeasuredTemplate` on right click): in V14, dnd5e 6 places a **region** (`canvas.regions.placeRegions`), and a cancelled
 * placement creates nothing — the casting runs forever on the token.
 *
 * Here, on the client that used the activity: after the use (`dnd5e.postUseActivity`), an area activity with no area placed
 * (`results.templates` empty) is watched. As long as the combat engine is still aiming an area for it (walls by points, aimed
 * areas: `api.ui.targeting()`, read only if it is there), we wait; without aiming, and with no region created for this activity
 * shortly after, the casting is stopped.
 *
 * Area placed right away (reported on Discord on 2026-11-17, Lightning Bolt): BLFX starts the casting sound with a delay
 * (`DELAY_SOUND12: 500` for Lightning Bolt, Wall of Fire) and only stops it on placement, by its name. When the engine places the
 * area as soon as it is used (aimed before casting: cone, line, self-range cube, walls by points), that stop arrives before the
 * sound exists, and the loop runs forever. On the client that created the region, the casting is therefore stopped a second time a
 * bit later (`LATE_END_MS`): no effect if BLFX already stopped it, never the area's own sound (different name).
 *
 * Still looping for others (reported again on 2026-11-19, Animations 0.16.1): Sequencer only stops a sound where it has already
 * loaded it (`SoundManager.endSounds` starts from the local list `RunningSounds`, and sends nothing if it is empty). A client that
 * is still loading the sound when the stop goes by keeps it. So, **on each client**: when the region is created, the casting sound's
 * name is awaited for `EXPECT_MS`; a sound of that name that starts (`createSequencerSound`, called before loading) is stopped
 * locally as soon as it is loaded, and each client also stops its own at `LOCAL_ENDS_MS`.
 */
import { MODULE_ID, blfxActive, log } from "./shared.mjs";
import { engineTargeting } from "../adapter/engine.mjs";

/** After the end of aiming, the time left for the region to appear. */
const GRACE_MS = 1500;
/** Beyond that, stop watching (a forgotten aim left open). */
const MAX_WATCH_MS = 5 * 60 * 1000;
const POLL_MS = 500;
/** After a region is created, the time left for BLFX's delayed casting to start before the second stop. */
const LATE_END_MS = 2000;
/** On each client, after a region is created: the local catch-up stops. */
const LOCAL_ENDS_MS = Object.freeze([2000, 5000, 10000]);
/** For how long a starting casting sound is stopped as soon as it loads. */
const EXPECT_MS = 15000;
/** How long to wait for a starting sound to be loaded. */
const LOAD_WAIT_MS = 10000;

/** The casting sounds to stop as soon as they load (name → deadline). */
const expected = new Map();

/** Activities whose region has just been placed (uuid → instant). */
const placed = new Map();

/** Is the engine aiming an area for this activity right now? */
function engineAiming(activity) {
  const state = engineTargeting();
  if ( !state ) return false;
  return (state.activity === activity.uuid) || (state.kind === "area");
}

/** The caster's token: that of the usage card, otherwise an active token of the actor on the viewed scene. */
function casterToken(activity, results) {
  const speaker = results?.message?.speaker;
  if ( speaker?.token && (speaker.scene === canvas.scene?.id) ) return canvas.scene.tokens.get(speaker.token) ?? null;
  return activity.actor?.getActiveTokens?.(false, true)?.find(t => t.parent === canvas.scene) ?? null;
}

/**
 * Stop BLFX's casting for this item on this token (the names BLFX gives it). Returns the number of effects and sounds stopped.
 * @param {string} itemName
 * @param {string} tokenId
 */
export async function endCasting(itemName, tokenId, { push=true }={}) {
  const video = `Video-${itemName}-${tokenId}`;
  const sound = soundName(itemName, tokenId);
  const effects = globalThis.Sequencer?.EffectManager?.getEffects?.({ name: video })?.length ?? 0;
  if ( push ) await globalThis.Sequencer?.EffectManager?.endEffects?.({ name: video });
  let sounds = 0;
  try {
    sounds = globalThis.Sequencer?.SoundManager?.getSounds?.({ name: sound })?.length ?? 0;
    if ( sounds ) await globalThis.Sequencer.SoundManager.endSounds({ name: sound }, push);
  } catch { /* sound manager absent */ }
  if ( effects || sounds ) log(`${itemName}: area placement cancelled, BLFX casting stopped (${effects} effect(s), ${sounds} sound(s))`);
  return { effects, sounds };
}

/**
 * The name BLFX gives the casting sound, as Sequencer keeps it: `.name()` drops the accents (`safe_str`), and `createSequencerSound`
 * gives that form (« Sound-Mains brulantes-… »). Compared with the item's own name, no accented item was ever recognized.
 */
const soundName = (itemName, tokenId) => `Sound-${itemName}-${tokenId}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** A Sequencer sound starts on this client (before loading): if it is an awaited casting, stop it once loaded. */
export async function onSoundStarting(data) {
  const name = data?.name;
  const until = name ? expected.get(name) : null;
  if ( !until ) return { skipped: "not expected" };
  if ( Date.now() > until ) { expected.delete(name); return { skipped: "expired" }; }
  const start = Date.now();
  while ( (Date.now() - start) < LOAD_WAIT_MS ) {
    if ( globalThis.Sequencer?.SoundManager?.getSounds?.({ name })?.length ) {
      await globalThis.Sequencer.SoundManager.endSounds({ name }, false);
      log(`${name}: late BLFX casting sound stopped on this client`);
      return { ended: name };
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  return { skipped: "never loaded" };
}

/** Watch an area activity whose area has not (yet) been placed. */
function watch(activity, token) {
  const started = Date.now();
  let aimEnded = null;
  const timer = setInterval(() => {
    const now = Date.now();
    const posed = placed.get(activity.uuid);
    if ( (posed && (posed >= started)) || ((now - started) > MAX_WATCH_MS) ) return clearInterval(timer);
    if ( engineAiming(activity) ) { aimEnded = null; return; }
    aimEnded ??= now;
    if ( (now - aimEnded) < GRACE_MS ) return;
    clearInterval(timer);
    endCasting(activity.item.name, token.id).catch(err => console.error(`${MODULE_ID} | casting cleanup`, err));
  }, POLL_MS);
}

/**
 * After a use: an area activity with no area placed is watched. Returns what was decided (scenarios).
 */
export function onPostUse(activity, usageConfig, results) {
  if ( !blfxActive() || !activity?.item ) return { skipped: "no BLFX" };
  if ( !activity.target?.template?.type ) return { skipped: "no area" };
  if ( results?.templates?.length ) return { skipped: "area placed" };
  const token = casterToken(activity, results);
  if ( !token ) return { skipped: "no caster token" };
  watch(activity, token);
  return { watching: activity.uuid, token: token.id };
}

/** The caster token of a region placed for an activity: its origin (`flags.dnd5e.origin`), otherwise a token of the actor on its scene. */
function regionCaster(region, activity) {
  const origin = region.flags?.dnd5e?.origin;
  const doc = origin ? fromUuidSync(origin, { strict: false }) : null;
  if ( (doc?.documentName === "Token") && (doc.parent === region.parent) ) return doc;
  return activity.actor?.getActiveTokens?.(false, true)?.find(t => t.parent === region.parent) ?? null;
}

/**
 * A region has just been placed for an activity (on each client): await BLFX's delayed casting sound to stop it as soon as it loads,
 * stop it locally at the catch-ups, and, on the client that placed the region, stop it everywhere a bit later (the race described at
 * the top of the file). Returns what was decided (scenarios).
 */
export async function onRegionPlaced(region, userId) {
  const uuid = region?.flags?.dnd5e?.activity;
  if ( !uuid ) return { skipped: "no activity" };
  placed.set(uuid, Date.now());
  if ( !blfxActive() ) return { skipped: "no BLFX" };
  const activity = await fromUuid(uuid).catch(() => null);
  const itemName = activity?.item?.name;
  const token = activity ? regionCaster(region, activity) : null;
  if ( !itemName || !token ) return { skipped: "no item or caster" };
  const fail = err => console.error(`${MODULE_ID} | casting cleanup`, err);
  expected.set(soundName(itemName, token.id), Date.now() + EXPECT_MS);
  for ( const ms of LOCAL_ENDS_MS ) setTimeout(() => endCasting(itemName, token.id, { push: false }).catch(fail), ms);
  const ours = userId === game.user.id;
  if ( ours ) setTimeout(() => endCasting(itemName, token.id).catch(fail), LATE_END_MS);
  return { lateEnd: ours ? LATE_END_MS : null, localEnds: LOCAL_ENDS_MS, expected: soundName(itemName, token.id), token: token.id };
}

export function registerCasting() {
  Hooks.on("dnd5e.postUseActivity", (activity, usageConfig, results) => { onPostUse(activity, usageConfig, results); });
  Hooks.on("createRegion", (region, options, userId) => {
    onRegionPlaced(region, userId).catch(err => console.error(`${MODULE_ID} | casting cleanup`, err));
  });
  Hooks.on("createSequencerSound", data => {
    onSoundStarting(data).catch(err => console.error(`${MODULE_ID} | casting cleanup`, err));
  });
}

/**
 * For the scenarios: play a persistent casting as BLFX names it, then watch it as after a cancelled placement (`watch: false`: only
 * play it, like BLFX's delayed sound that starts after the area is placed).
 */
export async function previewCancelledCast({ tokenId, identifier, animation, watch=true }={}) {
  const token = canvas.scene?.tokens.get(tokenId);
  const item = token?.actor?.items.find(i => i.system?.identifier === identifier);
  const activity = [...(item?.system?.activities ?? [])].find(a => a.target?.template?.type) ?? null;
  if ( !activity || !token ) return { error: "activity or token not found" };
  const name = `Video-${activity.item.name}-${token.id}`;
  await new Sequence({ moduleName: MODULE_ID }).effect().file(animation).atLocation(token.object).attachTo(token.object)
    .name(name).persist().play();
  const before = globalThis.Sequencer.EffectManager.getEffects({ name }).length;
  const decided = watch
    ? onPostUse(activity, {}, { templates: [], message: { speaker: { scene: token.parent.id, token: token.id } } })
    : { watching: null };
  return { name, before, decided, activity: activity.uuid };
}

/** For the scenarios: how many effects still carry this name; `end`: stop them. */
export async function castingEffects({ name, end=false }={}) {
  const count = globalThis.Sequencer?.EffectManager?.getEffects?.({ name })?.length ?? 0;
  if ( end && count ) await globalThis.Sequencer.EffectManager.endEffects({ name });
  return { count };
}

/**
 * For the scenarios: play on this client only (like a client loading the sound after the stop) a looping sound named like BLFX's
 * casting for this object and this token (or `name`, for a control). Returns its name.
 */
export async function previewCastingSound({ tokenId, identifier, file="sounds/notify.wav", name=null }={}) {
  const token = canvas.scene?.tokens.get(tokenId);
  const item = token?.actor?.items.find(i => i.system?.identifier === identifier);
  if ( !item || !token ) return { error: "item or token not found" };
  name ??= soundName(item.name, token.id);
  new Sequence({ moduleName: MODULE_ID }).sound().file(file).name(name).volume(0).duration(60000).locally().play();
  return { name };
}

/** For the scenarios: how many sounds still carry this name on this client; `end`: stop them (here only). */
export async function castingSounds({ name, end=false }={}) {
  const count = globalThis.Sequencer?.SoundManager?.getSounds?.({ name })?.length ?? 0;
  if ( end && count ) await globalThis.Sequencer.SoundManager.endSounds({ name }, false);
  return { count };
}
