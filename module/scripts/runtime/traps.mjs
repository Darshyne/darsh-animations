/**
 * Trap animations (data/traps.mjs). A deliberate exception to "BLFX triggers, not us" (SPEC §7): BLFX plays nothing without a
 * source token, and a trap actor has none. We listen to the public hook `darsh-loot.trapFired`, emitted by the active GM at
 * triggering, and play through Sequencer — its effects and sounds go to all clients. This module does not know who emits the hook:
 * any module may call it with the same payload.
 *
 * Payload: `{ actor, activity, targets: TokenDocument[], region, effectRegion? }` (Actor, Activity, Region), and, when the emitter has them,
 * what the GM chose for this trap: `{ animation?, sound?, onTrap?, token? }` (core/traps.mjs `trapLeft`). The emitter plays those; ours
 * is silent in their place.
 */

import { MODULE_ID } from "./shared.mjs";
import { pick } from "./sources.mjs";
import { placeTokenMagic } from "./consumables.mjs";
import { playNative } from "./native.mjs";
import { COLORS } from "../data/consumables.mjs";
import { trapLeft, trapParts } from "../core/traps.mjs";
import { trapUses } from "../core/trap-uses.mjs";
import { BY_DAMAGE, TRAPS } from "../data/traps.mjs";
import * as JB2A from "../data/jb2a.mjs";
import { addSound, known, onRegionLevel } from "./sequencer.mjs";

/** The tables of each Sequencer renderer: BLFX (data/traps.mjs), JB2A + PSFX (data/jb2a.mjs). */
const TABLES = { blfx: { traps: TRAPS, byDamage: BY_DAMAGE }, jb2a: { traps: JB2A.TRAPS, byDamage: JB2A.TRAPS_BY_DAMAGE } };

export const TRAP_HOOK = "darsh-loot.trapFired";

/** The damage types of an activity, in the order of its parts. */
function damageTypes(activity) {
  return (activity?.damage?.parts ?? []).flatMap(p => [...(p.types ?? [])]);
}

/** The box of a region on the scene: center and size. */
function areaOf(region) {
  const b = region?.bounds;
  if ( !b || !(b.width > 0) ) return null;
  return { x: b.x + (b.width / 2), y: b.y + (b.height / 2), width: b.width, height: b.height };
}

/**
 * Plays a trap's animations. Returns what was launched (for checking), or the reason for playing nothing.
 * @param {{ actor: Actor, activity?: object, targets?: TokenDocument[], region?: Region, effectRegion?: Region, animation?: object,
 *   sound?: object, onTrap?: object, token?: TokenDocument }} payload
 */
export function playTrap({ actor, activity=null, targets=[], region=null, effectRegion=null, ...choices }={}) {
  const left = trapLeft(choices);
  if ( !left.visual && !left.sound ) return { skipped: "the GM's own choices for this trap" };
  // BLFX > JB2A + PSFX > Token Magic FX > standalone rendering by default ("Animation sources" window, runtime/sources.mjs): without
  // the first two, a red glow and a wave, or a red ring, on each victim — a trap is always bad news.
  const backend = pick("traps");
  if ( !backend ) return { skipped: "traps turned off" };
  if ( !TABLES[backend] ) return left.visual ? playTrapFallback(backend, targets) : { skipped: "the GM's own image for this trap" };
  const { traps, byDamage } = TABLES[backend];
  // Compendium source: `_stats.compendiumSource`, or the old flag `core.sourceId` (actor copied by hand).
  const sourceId = actor?._stats?.compendiumSource ?? actor?.flags?.core?.sourceId;
  const parts = trapParts({ id: actor?.id, sourceId, damageTypes: damageTypes(activity) }, traps, byDamage);
  if ( !parts.length ) return { skipped: "no animation for this trap" };
  const area = areaOf(effectRegion ?? region);
  const onScene = targets.map(t => t?.object).filter(Boolean);
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const played = [];
  for ( const part of parts ) {
    const places = (part.at === "area") ? (area ? [area] : []) : onScene;
    // A newer asset when it is installed (data/traps.mjs `prefer`), else the one every pack has.
    const file = known(part.prefer) ? part.prefer : part.animation;
    if ( !known(file) ) continue;
    if ( left.visual ) for ( const place of places ) {
      const effect = sequence.effect().file(file);
      if ( part.at === "area" ) {
        const scale = part.scale ?? 1;
        effect.atLocation({ x: place.x, y: place.y }).size({ width: place.width * scale, height: place.height * scale });
        onRegionLevel(effect, effectRegion ?? region);
      }
      else effect.atLocation(place).scaleToObject(part.scale ?? 1.5);
      if ( part.delay ) effect.delay(part.delay);
      if ( part.duration ) effect.duration(part.duration).fadeOut(400);
      if ( part.below ) effect.belowTokens();
      if ( part.tint ) effect.tint(part.tint);
      played.push(file);
    }
    if ( left.sound && part.sound && places.length && addSound(sequence, part.sound, { delay: part.delay ?? 0 }) ) played.push(part.sound);
  }
  if ( !played.length ) return { skipped: "no area or target on the viewed scene" };
  sequence.play();
  return { backend, played };
}

/** The trap without BLFX or JB2A: on each victim of the viewed scene. */
async function playTrapFallback(backend, targets) {
  const tokens = targets.map(t => t?.object).filter(Boolean);
  if ( !tokens.length ) return { skipped: "no target on the viewed scene" };
  if ( backend === "tokenmagic" ) {
    return { played: await placeTokenMagic(tokens, { glow: { strength: 6, loops: 1 }, wave: true }, COLORS.red, "trap") };
  }
  playNative(tokens, COLORS.red);
  return { played: tokens.map(t => `ring:red:${t.name}`) };
}

/** The uses of a trap's activity whose animation is dealt with here: runtime/strikes.mjs leaves them alone. */
export const trapsPlayed = trapUses();

/**
 * At a trap's triggering, on the client that emits the hook (the active GM), which then uses the activity. A trap we have nothing for, with
 * nothing chosen by the GM, is left to runtime/strikes.mjs.
 */
export function registerTraps() {
  Hooks.on(TRAP_HOOK, payload => {
    try {
      const result = playTrap(payload), left = trapLeft(payload);
      if ( !result?.skipped || !left.visual || !left.sound ) trapsPlayed.announce(payload?.activity?.uuid);
      Promise.resolve(result).catch(err => console.error(`${MODULE_ID} | trap animation`, err)); }
    catch(err) { console.error(`${MODULE_ID} | trap animation`, err); }
  });
}

/**
 * To check in game (GM, or MCP connector): plays a trap actor's animations on a region and tokens of the viewed scene, without
 * triggering anything. `actor`: id or uuid of an actor (world or compendium); `targets`: ids or names; `animation`, `sound`: the GM's choices, as in the payload.
 */
export async function previewTrap({ actor, regionId=null, targets=[], ...choices }={}) {
  const doc = String(actor).includes(".") ? await fromUuid(actor) : game.actors.get(actor);
  if ( !doc ) return { error: `actor not found: ${actor}` };
  const activity = doc.items.find(i => i.system.activities?.size)?.system.activities.contents[0] ?? null;
  const tokens = targets.map(ref => canvas.scene.tokens.get(ref) ?? canvas.scene.tokens.find(t => t.name === ref)).filter(Boolean);
  const region = regionId ? canvas.scene.regions.get(regionId) : null;
  return playTrap({ actor: doc, activity, targets: tokens, region, ...choices });
}
