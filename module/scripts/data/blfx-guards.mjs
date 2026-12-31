/**
 * The BLFX entries whose macro does more than play: it moves tokens, opens its own picker, rolls. DAS · Core does those mechanics, so
 * BLFX only lends its images and sounds (owner's decision of 2026-12-31). For each entry, what this module plays instead
 * (runtime/blfx-guards.mjs), with the names BLFX itself uses; its triggers that only play are left to BLFX (core/blfx-guards.mjs).
 *
 * Key: "type.key" of BLFX's own Auto-Rec table (`ANIMATION_MAP.dnd5e`). `name`, `activities`: the English names under which the entry
 * is filed even when no such item is in the world yet (a creature dragged from a compendium in the middle of a fight).
 *
 * `triggers`: BLFX trigger → `{ kind, … }`:
 *  - "teleport": `depart` where the token leaves, `arrive` where it lands, both once it has really moved.
 *  - "strike": `line` from the caster to each creature attacked, `impact` on it; then `teleport`, as above, for the move that follows.
 * A step: `{ file, scale (times the token's size), sound, delay, hue, facing }` — `facing`: this file looks along +y or -y (90 / -90),
 * turned toward the other end of the teleport.
 */

const BLINK = "blfx.spell.cast.blink.1.gravity.";
const CONJURE = "blfx.sound.misc.teleport1.conjure1.summon1.";

/** A blink of BLFX in one colour, the same where the token leaves and where it lands. */
const blink = color => ({ kind: "teleport",
  depart: [{ file: BLINK + color, scale: 3, sound: "blfx.sound.spell.cast.generic.7" }],
  arrive: [{ file: BLINK + color, scale: 3, sound: "blfx.sound.spell.cast.fire.1" }] });

const DOOR = "blfx.spell.misc.portal.3.dimension_door.1.color1";
const DUST = { file: "blfx.spell.template.circle.explosion3.dust.smoke.puff.color1", scale: 1.5, sound: "blfx.sound.spell.cast.fire_bolt.4" };

export const BLFX_GUARDS = Object.freeze({
  "spell.misty-step": { name: "Misty Step", activities: ["Cast", "Use", "Teleport"], triggers: { afterItemUse: blink("color6") } },
  // The steed and the spirit of the Player's Handbook.
  "feat.fey-step": { name: "Fey Step", activities: ["Teleport", "Use", "Expend Use"], triggers: { afterItemUse: blink("color8") } },
  // The monsters' feature (Balor, Marilith, Blink Dog…), not the level 7 spell of the same name (data/animations.mjs).
  "feat.teleport": { name: "Teleport", activities: ["Expend Use", "Use", "Teleport"], triggers: { afterItemUse: { kind: "teleport",
    depart: [{ file: "blfx.spell.template.circle.emanating.aura2.loop.radial.color4", scale: 2.5, sound: `${CONJURE}5` }],
    arrive: [{ file: `${BLINK}color6`, scale: 4, hue: 25, sound: "blfx.sound.spell.cast.buff.1" }] } } },
  "spell.dimension-door": { name: "Dimension Door", activities: ["Cast", "Damage", "Teleport", "Use"], triggers: { afterItemUse: { kind: "teleport",
    depart: [{ file: "blfx.spell.cast.swirl1.magic1.light_wheels.1.color2", scale: 3, sound: `${CONJURE}1` },
      { file: DOOR, scale: 4, facing: 90 }],
    arrive: [{ file: DOOR, scale: 4, facing: -90, sound: `${CONJURE}11` }] } } },
  "spell.steel-wind-strike": { name: "Steel Wind Strike", activities: ["Cast", "Attack", "Use"], triggers: { afterAttack: { kind: "strike",
    line: { file: "blfx.spell.template.line.gust_of_wind1.color1.width-30ft", sound: "blfx.sound.spell.cast.fire_bolt" },
    impact: { file: "blfx.spell.impact.damage.slashing.1.color1", scale: 1.2, sound: "blfx.sound.weapon.melee.sword.slash", delay: 350 },
    teleport: { depart: [DUST], arrive: [DUST] } } } }
});
