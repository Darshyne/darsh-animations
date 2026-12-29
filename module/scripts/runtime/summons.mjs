/**
 * The appearance of a summoned creature without BLFX (data/summons.mjs). dnd5e announces the placement on the summoning client
 * (`dnd5e.postSummon` `(activity, profile, tokens, options)`, documents/activity/summon.mjs, after the tokens are created); we play
 * there through Sequencer, on each placed token — Sequencer broadcasts to all clients. With BLFX active, nothing: its Auto-Rec
 * ("After Summon") takes care of it, ours fills in the spells it does not know (data/animations.mjs).
 */

import { MODULE_ID, blfxActive } from "./shared.mjs";
import { chain, yieldBlfx } from "./sources.mjs";
import { JB2A_SUMMON } from "../data/summons.mjs";
import { addSound, known } from "./sequencer.mjs";
import { silenced } from "./registry.mjs";

/**
 * Will this module play the appearance of a summoned creature (so that a shipped Automated Animations entry stays silent on the
 * spell, runtime/aa.mjs)? JB2A usable for the domain, and no BLFX in front, which then plays its own "After Summon".
 */
export function summonsWouldPlay() {
  return chain("summons").includes("jb2a") && !(blfxActive() && yieldBlfx("summons", "jb2a"));
}

/** Plays the appearance on tokens (TokenDocument or Token). Returns what was launched, or the reason for playing nothing. */
export function playSummon(tokens, { force=false }={}) {
  if ( !chain("summons").includes("jb2a") ) return { skipped: "summons: JB2A not available or turned off" };
  if ( blfxActive() && yieldBlfx("summons", "jb2a") && !force ) return { skipped: "BLFX plays its own After Summon" };
  const placed = (tokens ?? []).map(t => t?.object ?? t).filter(t => t?.document?.parent === canvas.scene);
  if ( !placed.length ) return { skipped: "no summoned token on the viewed scene" };
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const played = [];
  for ( const token of placed ) {
    for ( const part of JB2A_SUMMON ) {
      if ( !known(part.animation) ) continue;
      const effect = sequence.effect().file(part.animation).atLocation(token).scaleToObject(part.scale ?? 1);
      if ( part.delay ) effect.delay(part.delay);
      if ( part.below ) effect.belowTokens();
      played.push(part.animation);
      if ( part.sound && addSound(sequence, part.sound, { delay: part.delay ?? 0 }) ) played.push(part.sound);
    }
  }
  if ( !played.length ) return { skipped: "animations unknown to Sequencer" };
  sequence.play();
  return { played };
}

/**
 * @param {(item: Item, activity: object) => boolean} [leftToAa]  Will Automated Animations play this spell with a custom animation
 *   (runtime/aa.mjs `aaPlays`, passed by the caller: importing it here would make a cycle)? Then the appearance is left to it, as
 *   attacks, consumables and areas already do — otherwise both played together (issue #8).
 */
export function registerSummons(leftToAa=() => false) {
  Hooks.on("dnd5e.postSummon", (activity, profile, tokens) => {
    try {
      if ( activity?.item && (leftToAa(activity.item, activity) || silenced(activity.item)) ) return;
      playSummon(tokens);
    }
    catch(err) { console.error(`${MODULE_ID} | summon animation`, err); }
  });
}

/** To check in game (MCP connector): plays the appearance on a token of the viewed scene, BLFX or not. */
export function previewSummon({ tokenId }={}) {
  const token = canvas.scene?.tokens.get(tokenId);
  if ( !token ) return { error: `token not found: ${tokenId}` };
  return playSummon([token], { force: true });
}
