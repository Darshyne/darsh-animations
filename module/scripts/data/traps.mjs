/**
 * Trap animations. A trap is not an ability BLFX knows how to play: its actor has no token (a token would be taken for a creature
 * by the combat engine), and all of BLFX's dnd5e hooks stop without a source token. The module that places the traps announces
 * their triggering through a public hook (`darsh-loot.trapFired`); we then play ourselves, through Sequencer, with the animations
 * and sounds of the BLFX pack (runtime/traps.mjs).
 *
 * Key: the trap actor — its id, or that of its source in a compendium (`_stats.compendiumSource`). The DMG 2024 traps all have the
 * same item name ("Trigger the Trap") and the identifier `new-item`: neither tells them apart.
 *
 * A part:
 *   at          "area": at the center of the effect area, at the size of its box; "targets": on each target
 *   animation   Sequencer name of the BLFX pack (prive/docs/catalogue-blfx.json); a group will do (Sequencer picks one)
 *   sound       optional, played once per part
 *   scale       optional: factor on the area, or on the token size (default 1 / 1.5)
 *   delay       optional, in ms from the triggering
 *   duration    optional, in ms: for a looping animation
 *   below       optional: below tokens
 *   prefer      optional: a better animation played instead of `animation` when it is installed (a newer assets pack);
 *               `animation` stays the one checked and played without it
 *
 * Without an entry for its actor, a trap receives the impact of the first damage type of its activity on each target (BY_DAMAGE);
 * without damage, nothing.
 */

const impact = (type, extra={}) => ({ at: "targets", animation: `blfx.spell.impact.damage.${type}.1.color1`, ...extra });

export const TRAPS = Object.freeze({
  // Darts burst from the walls: stings then poison on each target.
  dmgPoisonedDarts: [
    impact("piercing", { sound: "blfx.sound.weapon.range.dart_hit1" }),
    impact("poison", { delay: 350 })
  ],
  // A needle in a lock: small sting, poison.
  dmgPoisonedNeedl: [
    impact("piercing", { scale: 1, sound: "blfx.sound.weapon.range.blowgun_dart_hit1" }),
    impact("poison", { delay: 300, scale: 1.2 })
  ],
  // The statue spits fire on the area.
  dmgFireCastingSt: [
    { at: "area", animation: "blfx.spell.template.circle.explosion7.fire_flames_particles.2.color1",
      sound: "blfx.sound.spell.cast.burning_hands" },
    impact("fire", { delay: 500 })
  ],
  // The fly agaric explodes into a fireball.
  dmgFireballFungu: [
    { at: "area", animation: "blfx.spell.template.circle.explosion1.fireball1.orange", sound: "blfx.sound.misc.explosion.fire.1" },
    impact("fire", { delay: 600 })
  ],
  // The ceiling collapses: rubble, dust, blows.
  dmgCollapsingRoo: [
    { at: "area", animation: "blfx.spell.template.circle.explosion8.boulder_rock_debris1.2.color1", sound: "blfx.sound.misc.shock_wave" },
    { at: "area", animation: "blfx.spell.template.circle.explosion3.dust.smoke.puff.color1", delay: 400, scale: 1.2 },
    impact("bludgeoning", { delay: 300 })
  ],
  // The stone rolls down the corridor: shockwave and dust, blow on the targets.
  dmgRollingStoneT: [
    { at: "area", animation: "blfx.spell.template.circle.wave3.shockwave1.ring.smoke.orange", sound: "blfx.sound.misc.impact.ground.hit.1" },
    impact("bludgeoning", { delay: 250, sound: "blfx.sound.misc.impact.hit" })
  ],
  // The net falls on the targets.
  dmgFallingNetTra: [
    { at: "targets", animation: "blfx.spell.template.square.nature.web.1.color1", scale: 1.6, sound: "blfx.sound.misc.web.1" }
  ],
  // The floor gives way under the target: hole, dust, fall.
  dmgHiddenPitTrap: [
    { at: "targets", animation: "blfx.spell.template.circle.hole1.crack1.dust1.black", scale: 1.8, below: true,
      sound: "blfx.sound.misc.impact.ground.hit.1" },
    impact("bludgeoning", { delay: 500 })
  ],
  // Same fall, onto spikes.
  dmgSpikedPitTrap: [
    { at: "targets", animation: "blfx.spell.template.circle.hole1.crack1.dust1.black", scale: 1.8, below: true,
      sound: "blfx.sound.misc.impact.ground.hit.1" },
    impact("piercing", { delay: 500, sound: "blfx.sound.misc.bone_cracking" })
  ],
  // Toxic vapors (danger): a green puff bursts, then the gas pool stagnates over the whole area.
  dmgPoisonousGas0: [
    { at: "area", animation: "blfx.spell.template.circle.dust.puff.poison.gas.smoke.radial.1.color1", scale: 1.2,
      sound: "blfx.sound.ability.breath.1" },
    { at: "area", animation: "blfx.spell.template.circle.smoke1.mist1.storm1.color3", delay: 500, duration: 12000, scale: 1.4,
      below: true },
    impact("poison", { delay: 900 })
  ],
  // The sand opens and sucks in: whirlpool below the area.
  dmgQuicksandPit0: [
    { at: "area", animation: "blfx.spell.template.circle.hole1.crack1.dust1.black", below: true, sound: "blfx.sound.misc.wave.1" },
    { at: "targets", animation: "blfx.spell.cast.swirl1.liquid1.color1", delay: 300, scale: 1.4, below: true }
  ]
});

/** Pack 02 (1.0.4): a force shockwave, preferred over the plain force impact. */
const FORCE_SHOCKWAVE = "blfx02.impact.shockwave.01.color01";

/** Without an entry: the damage type's impact on each target (force: the shockwave when pack 02 has it). */
export const BY_DAMAGE = Object.freeze(Object.fromEntries(
  ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing",
    "thunder"].map(type => [type, [impact(type, { sound: "blfx.sound.misc.impact",
    ...(type === "force" ? { prefer: FORCE_SHOCKWAVE, sound: "blfx.sound.misc.shock_wave" } : {}) })]])));
