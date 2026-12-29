/**
 * SPEC §21, lot 3 bis: a persistent animation on the token as long as a condition lasts (what Automated Animations did through its
 * "aefx" menu; its only default was Frightened). Key = dnd5e status (`actor.statuses`). Candidate JB2A names, the first one
 * Sequencer knows is played (Premium then free), as in data/strikes.mjs. Prone, Unconscious, Dead, Invisible and Concentrating are
 * not animated: the core, dnd5e or DAS · Core already show them (icon, token lying down or faded).
 *
 * `blfx: true`: BLFX has a loop for this condition (scripts/macros/spell/spellMacro.js, `addConditionAnimation`). It plays it when one
 * of its spells sets the condition, and also, since 3.6.x, for a condition set without an item (by hand, by DAS · Core…), under its
 * world setting « BLFX Status Condition Animation » (`blfxConditionAnimation`, default on). With BLFX active and that setting on,
 * these conditions are left to it; with the setting off, this module plays them (runtime/conditions.mjs).
 */
export const CONDITIONS = Object.freeze({
  frightened: { animation: ["jb2a.markers.fear.dark_purple.03"], scale: 1.6, blfx: true },
  charmed: { animation: ["jb2a.markers.heart.pink.03"], scale: 1.6, blfx: true },
  poisoned: { animation: ["jb2a.markers.poison.dark_green.03"], scale: 1.6, blfx: true },
  stunned: { animation: ["jb2a.markers.stun.purple.03"], scale: 1.6, blfx: true },
  incapacitated: { animation: ["jb2a.dizzy_stars.400px.blueorange"], scale: 1.2, blfx: true },
  paralyzed: { animation: ["jb2a.markers.chain.spectral_standard.loop.02.blue"], scale: 1.5, blfx: true },
  restrained: { animation: ["jb2a.markers.chain.standard.loop.02.red"], scale: 1.5, blfx: true },
  grappled: { animation: ["jb2a.markers.chain.standard.loop.01.red"], scale: 1.4, blfx: true },
  blinded: { animation: ["jb2a.markers.smoke.ring.loop.bluepurple"], scale: 1.4, blfx: true },
  deafened: { animation: ["jb2a.markers.mute.dark_red.03"], scale: 1.6, blfx: true },
  silenced: { animation: ["jb2a.markers.mute.dark_red.03"], scale: 1.6, blfx: true },
  petrified: { animation: ["jb2a.markers.shield_cracked.purple.03"], scale: 1.6, blfx: true },
  cursed: { animation: ["jb2a.markers.skull.purple.03"], scale: 1.6 }
});

/** Prefix of the Sequencer name of this module's condition effects (`darsh-condition-<status>`), to find and stop them. */
export const CONDITION_PREFIX = "darsh-condition-";

/** Opacity of the condition loops (they stay in view for the whole duration of the condition). */
export const CONDITION_OPACITY = 0.85;
