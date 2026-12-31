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
 *    `mover: "any"`: the feature may send another creature than its user (Balor).
 *  - "strike": `line` from the caster to each creature attacked, `impact` on it; then `teleport`, as above, for the move that follows.
 * BLFX's own macro runs, mechanic included, wherever DAS · Core does not do it now (owner's decision of 2026-12-31: below its Full level,
 * "Boss Loot, as before"). A teleport and a strike ask who moves the token (adapter/engine.mjs); the others name their rule:
 *  - `rule`: the key of DAS · Core's content that does the mechanic, applied at its Full level only; "full": it has none, the
 *    choice made for that level is that nobody does it.
 *  - `needs`: the same, for a rule recent enough to be missing at the Full level; a spell of the 2014 SRD keeps BLFX's former
 *    images until then (runtime/blfx-guards.mjs, `playLegacy`).
 *  - "silent": BLFX's macro only acts, there is nothing to see: nothing is played.
 *  - "like": another entry of BLFX plays ("type.key.trigger", one that does not act: prive/docs/blfx-actions.md), with its own
 *    parameters, or with `params` in place of them; `variants`: `{ effects, params }` (more
 *    parameters) or `{ effects, like }` (another entry) when the effect placed is one of these (their ids in the items of the books).
 *  - "burst": `steps`, once, on the token that uses the item.
 *  - "flight": `cast` when the spell lands on a creature still on the ground; `like` + `params`, as above, from the moment its token flies
 *    (movement mode "fly", whoever switched it) to its landing.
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

/** The entry whose macro plays on whoever gets an effect, for as long as it lasts, and writes nothing. */
const ON_EFFECT = "spell.guidance.afterActiveEffects";
const PUSHES = Object.freeze({ kind: "silent", rule: "triggers" });
const FLYING = Object.freeze({ kind: "flight", needs: "takesFlight", like: "spell.levitate.afterActiveEffects", params: { playIntro: false },
  cast: [{ file: "blfx.spell.template.circle.emanating.aura9.loop.air_wind2.color1", scale: 1.85, sound: "blfx.sound.spell.cast.fly.1" }] });
/** Fount of Moonlight's Blinded effect in the Player's Handbook. */
const BLINDED_BY_MOONLIGHT = "ZFQXpyq6qUlynwLq";

export const BLFX_GUARDS = Object.freeze({
  "spell.misty-step": { name: "Misty Step", activities: ["Cast", "Use", "Teleport"], triggers: { afterItemUse: blink("color6") } },
  // The steed and the spirit of the Player's Handbook.
  "feat.fey-step": { name: "Fey Step", activities: ["Teleport", "Use", "Expend Use"], triggers: { afterItemUse: blink("color8") } },
  // The monsters' feature (Balor, Marilith, Blink Dog…), not the level 7 spell of the same name (data/animations.mjs).
  "feat.teleport": { name: "Teleport", activities: ["Expend Use", "Use", "Teleport"], triggers: { afterItemUse: { kind: "teleport", mover: "any",
    depart: [{ file: "blfx.spell.template.circle.emanating.aura2.loop.radial.color4", scale: 2.5, sound: `${CONJURE}5` }],
    arrive: [{ file: `${BLINK}color6`, scale: 4, hue: 25, sound: "blfx.sound.spell.cast.buff.1" }] } } },
  "spell.dimension-door": { name: "Dimension Door", activities: ["Cast", "Damage", "Teleport", "Use"], triggers: { afterItemUse: { kind: "teleport",
    depart: [{ file: "blfx.spell.cast.swirl1.magic1.light_wheels.1.color2", scale: 3, sound: `${CONJURE}1` },
      { file: DOOR, scale: 4, facing: 90 }],
    arrive: [{ file: DOOR, scale: 4, facing: -90, sound: `${CONJURE}11` }] } } },
  "spell.steel-wind-strike": { name: "Steel Wind Strike", activities: ["Cast", "Attack", "Use"], triggers: { afterAttack: { kind: "strike",
    line: { file: "blfx.spell.template.line.gust_of_wind1.color1.width-30ft", sound: "blfx.sound.spell.cast.fire_bolt" },
    impact: { file: "blfx.spell.impact.damage.slashing.1.color1", scale: 1.2, sound: "blfx.sound.weapon.melee.sword.slash", delay: 350 },
    teleport: { depart: [DUST], arrive: [DUST] } } } },

  // Pushes and pulls: DAS · Core moves the creature (content/triggers.mjs and spell-rules.mjs there).
  "spell.thunderwave": { name: "Thunderwave", activities: ["Save", "Cast", "Use"], triggers: { afterActiveEffects: PUSHES } },
  "spell.thunderous-smite": { name: "Thunderous Smite", activities: ["Damage", "Save", "Cast", "Use"], triggers: { afterActiveEffects: PUSHES } },
  "spell.gust-of-wind": { name: "Gust of Wind", activities: ["Save", "Cast", "Use"], triggers: { afterActiveEffects: PUSHES } },
  "spell.thorn-whip": { name: "Thorn Whip", activities: ["Attack", "Cast", "Use"], triggers: { afterActiveEffects: PUSHES } },
  "feat.vine-attack": { name: "Vine Attack", activities: ["Attack", "Use"], triggers: { afterAttack: { kind: "like", rule: "triggers", like: "spell.thorn-whip.afterAttack" } } },

  // Lights: DAS · Core's effect carries the light (content/lights.mjs there). BLFX's end of the effect is kept: it only puts back a light
  // BLFX wrote itself, on an effect older than this guard.
  "spell.shining-smite": { name: "Shining Smite", activities: ["Damage", "Cast", "Use"], triggers: { afterActiveEffects: { kind: "silent", rule: "light" } } },
  "spell.fire-shield": { name: "Fire Shield", activities: ["Cast", "Use", "Damage"], triggers: { afterActiveEffects: { kind: "like", rule: "light", like: ON_EFFECT,
    params: { SOUND_ENABLED1: true, SOUND1: "blfx.sound.spell.cast.fire.1", ENABLED1: true, ANIMATION1: "blfx.spell.cast.swirl1.fire1.yellow",
      WAIT_UNTIL_FINISHED1: -1100, SOUND_ENABLED3: true, SOUND3: "blfx.sound.misc.impact.fire1.3",
      ANIMATION3: "blfx.spell.melee.shield1.flame1.loop.orange", SCALE3: 5 },
    // Chill Shield: the Player's Handbook and the SRD 2024, then the SRD 2014.
    variants: [{ effects: ["CMEUOmIT16kjGT5J", "UUXwEKSPX4nYfDzo"], params: { COLORMATRIX_HUE1: 170, COLORMATRIX_HUE3: 170, MIRRORX3: true } }] } } },

  // Two effects: the light that wreathes the caster, and Blinded on the attacker.
  "spell.fount-of-moonlight": { name: "Fount of Moonlight", activities: ["Cast", "Blinding Reaction", "Use"], triggers: { afterActiveEffects: {
    kind: "like", needs: "light", like: ON_EFFECT,
    params: { SOUND_ENABLED1: true, SOUND1: "blfx.sound.spell.magic_light1.2", ENABLED1: true, ANIMATION1: "blfx.spell.cast.circles1.energy1.blue",
      WAIT_UNTIL_FINISHED1: -500, ANIMATION3: "blfx.spell.utility.moonlight.1.loop.color1", SCALE3: 4 },
    variants: [{ effects: [BLINDED_BY_MOONLIGHT], like: "spell.blinding-smite.afterActiveEffects" }] } } },

  // The flying mode, when the spell lands and when it ends: DAS · Core's rule "takesFlight". The creature lifted is Levitate's image; Fly
  // gives a Speed and its bearer takes off when it wants, so the image waits for it.
  "spell.fly": { name: "Fly", activities: ["Cast", "Use"], triggers: { afterActiveEffects: FLYING } },
  "feat.fly": { name: "Fly", activities: ["Use"], triggers: { afterActiveEffects: FLYING } },
  "spell.gaseous-form": { name: "Gaseous Form", activities: ["Cast", "Use"], triggers: { afterActiveEffects: { kind: "like", needs: "takesFlight", like: ON_EFFECT,
    params: { SOUND_ENABLED1: true, SOUND1: "blfx.sound.spell.prestidigitation.1", ENABLED1: true, ANIMATION1: "blfx.spell.cast.flash_rays1.color2",
      WAIT_UNTIL_FINISHED1: -1500, SOUND_ENABLED3: true, SOUND3: "blfx.sound.spell.cast.generic.7",
      ANIMATION3: "blfx.spell.template.circle.smoke2.mist2.storm2.color2", COLORMATRIX_HUE3: 90, BIND_ROTATION3: true } } } },

  // The demon or the devil is no longer hidden from the players: the GM does it, if it leaves (owner's decision of 2026-12-31).
  "feat.demonic-restoration": { name: "Demonic Restoration", activities: ["Use", "Expend Use"], triggers: { afterItemUse: { kind: "burst", rule: "full", steps: [
    { file: "blfx.spell.template.circle.emanating.impact.liquid.splatter.ink1.color1", scale: 1.5, sound: "blfx.sound.misc.impact.liquid1.4" }] } } },
  "feat.diabolical-restoration": { name: "Diabolical Restoration", activities: ["Use", "Expend Use"], triggers: { afterItemUse: { kind: "burst", rule: "full", steps: [
    { file: "blfx.spell.template.circle.smoke1.mist1.storm1.color1", scale: 2, sound: "blfx.sound.misc.spray1.1" }] } } },

  // The duplicate hit: DAS · Core rolls and removes it. BLFX's own duplicates around the token are left to it, they only play.
  "spell.mirror-image": { name: "Mirror Image", activities: ["Cast", "Use", "Roll"], triggers: { afterRollFormula: { kind: "silent", rule: "duplicates" } } },

  // The damage shared: DAS · Core deals it to the caster. BLFX posted a card to apply by hand.
  "spell.warding-bond": { name: "Warding Bond", activities: ["Cast", "Use"], triggers: { applyDamage: { kind: "silent", rule: "triggers" },
    afterActiveEffects: { kind: "like", rule: "triggers", like: ON_EFFECT, params: { SOUND_ENABLED1: true, SOUND1: "blfx.sound.spell.magic_light1.5", ENABLED1: true,
      ANIMATION1: "blfx.spell.cast.impact.holy_light2.color1", WAIT_UNTIL_FINISHED1: -1000, SOUND_ENABLED2: true,
      SOUND2: "blfx.sound.misc.impact.summon1.4", ENABLED2: true, ANIMATION2: "blfx.spell.range.beam.loop.sinusoidal1.color1", PERSIST2: true,
      SOUND_ENABLED3: true, SOUND3: "blfx.sound.spell.magic_light1.6", ANIMATION3: "blfx.spell.cast.impact.holy_light2.color1", SCALE3: 2,
      PERSIST3: false } } } }
});
