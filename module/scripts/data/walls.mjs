/**
 * Spell walls placed by points (the combat engine places them as regions of "line" shapes, or as a ring): a looping animation
 * along the wall, as long as the region is there (runtime/walls.mjs). BLFX does not play them: it sees no template.
 *
 * Key: the spell's dnd5e identifier. An entry has one way or the other of being drawn:
 *   animations  { length in feet: Sequencer name } — a thin wall, laid along each segment: for each segment, the one whose length is
 *               the closest is taken (the BLFX pack has 10, 20, 30, 60 and 90 ft walls, at 40 px per foot)
 *     native    the animation's height, in pixels (its thickness once laid along the wall)
 *     thickness the image's thickness, in squares (the flame only occupies the middle: 2 squares give a half-square fire)
 *     ring      optional: { animation, fill, module? } — a ready-made ring (its circle occupies `fill` of the image width), if its
 *               module is active when it names one; otherwise segments
 *   tile        { animation, scale? } — a thick wall, placed on the squares: this (square) loop on each square it covers, at
 *               `scale` times the square
 *   (neither: nothing drawn — Prismatic Wall, with no image in the pack — but `hit` plays)
 * And, in both cases:
 *   sound       optional: { name, volume, reach } — a looping ambience sound (Sequencer name of a BLFX pack sound) at the middle of
 *               each segment, or at the center of the ring, heard up to `reach` feet beyond the wall
 *   hit         optional: on each creature targeted by a damage roll of the spell (on appearing, when crossing, when ending its turn
 *               inside or on the burning side) — parts like those of traps: { animation, scale?, delay?, duration?, sound? }
 */

const thinFire = n => `blfx.spell.template.line.fire_wall.thin.1.color1.loop.width-${n}ft`;
const wind = n => `blfx.spell.template.line.wind_wall1.loop.width-${n}ft`;
const frost = n => `blfx.spell.template.line.ice.frost.ground1.color01.${n}ft`;
const impact = type => `blfx.spell.impact.damage.${type}.1.color1`;

export const WALLS = Object.freeze({
  "wall-of-fire": {
    // The thin wall of fire of pack 1.0.31 (made for this spell); the ring of fire, sized to the ring.
    animations: { 10: thinFire(10), 20: thinFire(20), 30: thinFire(30), 60: thinFire(60) },
    native: 400,
    thickness: 2,
    // The circle of flames of the image is 346 px from the center out of 600 (measured on a video frame): 58% of its width.
    ring: { animation: "blfx.spell.template.circle.fire.ring.1.loop.color1", fill: 0.58 },
    sound: { name: "blfx.sound.spell.loop_channel.fire_burning1.1", volume: 0.5, reach: 30 },
    // The fire impact, then the creature burning for a few seconds.
    hit: [
      { animation: "blfx.spell.impact.damage.fire.1.color1", scale: 1.5, sound: "blfx.sound.misc.fire.ignite1.1" },
      { animation: "blfx.misc.fire2.flame.burning.loop.color1", scale: 1.1, delay: 300, duration: 3000 }
    ]
  },
  // The pack's wind wall, laid along the wall; on appearing, the gust that strikes.
  "wind-wall": {
    animations: { 10: wind(10), 20: wind(20), 30: wind(30), 60: wind(60) },
    native: 400,
    thickness: 2,
    hit: [{ animation: impact("bludgeoning"), scale: 1.4 }]
  },
  // Frost on the ground, along the wall; on appearing, the biting cold.
  "wall-of-ice": {
    animations: { 5: frost("05"), 15: frost(15), 30: frost(30), 60: frost(60), 90: frost(90) },
    native: 400,
    thickness: 1,   // the frost fills the whole image (fire only occupies the middle): one square
    hit: [{ animation: impact("cold"), scale: 1.5, sound: "blfx.sound.misc.frost_ice.imapact.explosion.1" }]
  },
  // Prismatic Wall: no image in the pack (its light and blinding area are visible); on crossing, the five colors.
  "prismatic-wall": {
    hit: ["fire", "acid", "lightning", "poison", "cold"].map((type, i) => ({ animation: impact(type), scale: 1.4, delay: i * 250 }))
  },
  // Thorny brambles on each square; on each wound, thorns that scratch.
  "wall-of-thorns": {
    tile: { animation: "blfx.spell.template.square.nature.entangle1.vine_thorn.color1", scale: 1.1 },
    hit: [
      { animation: "blfx.misc.nature.hail_of_thorns1.vine.impact.color1", scale: 1.4 },
      { animation: "blfx.spell.impact.damage.slashing.1.color1", scale: 1.2, delay: 250, sound: "blfx.sound.weapon.melee.sword.slash.attack1" }
    ]
  },
  // A swarm of blades whirling on each square; on each wound, the force slash.
  "blade-barrier": {
    tile: { animation: "blfx.spell.template.square.cloud.daggers.1.color1", scale: 1 },
    hit: [
      { animation: "blfx.spell.impact.damage.force.1.color1", scale: 1.4, sound: "blfx.sound.weapon.melee.sword.slash.attack2" }
    ]
  }
});
