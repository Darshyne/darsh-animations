/**
 * Door lock animations (DAS · Core, engine SPEC §244): a door is not an ability BLFX knows how to play — no object, no activity.
 * The engine announces on the active GM `dnd5e-combat.noise` (each forcing attempt, successful or not) and
 * `dnd5e-combat.doorUnlocked` (picked, forced, opened with the key); we then play ourselves, through Sequencer, in the middle of
 * the door (runtime/doors.mjs). The core also plays the wall's door sound (opening, unlocking) if it has one.
 *
 * Moments:
 *   unlock   the lock gives way to picking or to the key
 *   force    a blow against the door (forcing attempt, successful or not)
 *   burst    the forced door gives way and opens
 *
 * A part: `animation` (Sequencer name; a group will do), optional `sound`, `scale` (times one square, default 1), `delay` (ms),
 * `below` (below tokens).
 */

export const DOOR_MOMENTS = Object.freeze(["unlock", "force", "burst"]);

/** With BLFX: BLFX's "Knock" (the spell that unlocks) and its lock sound; hammer blows; dust. */
export const BLFX_DOORS = Object.freeze({
  unlock: [{ animation: "blfx.misc.enchantment.17.knock1.color1", scale: 1.2, sound: "blfx.sound.spell.cast.arcane_lock" }],
  force: [{ animation: "blfx.spell.impact.damage.bludgeoning.1.color1", scale: 1, sound: "blfx.sound.weapon.melee.maul" }],
  burst: [
    { animation: "blfx.spell.template.circle.explosion3.dust.smoke.puff.color1", scale: 1.6, delay: 250, below: true,
      sound: "blfx.sound.misc.impact.ground.hit.1" }
  ]
});

/** Without BLFX, with free JB2A (+ PSFX sounds if it is active): a spray of runes, an impact, a puff of smoke. */
export const JB2A_DOORS = Object.freeze({
  unlock: [{ animation: "jb2a.particle_burst.01.rune.bluepurple", scale: 1, sound: "psfx.doors.clean.lock.unlock.wooden.01" }],
  force: [{ animation: "jb2a.impact.007.orange", scale: 1, sound: "psfx.impacts.bludgeoning.v1" }],
  burst: [{ animation: "jb2a.smoke.puff.centered.grey", scale: 1.6, delay: 250, below: true }]
});
