/**
 * The effects of potions and consumables (SPEC §13). BLFX recognizes none of them (its built-in Auto-Rec only has lanterns and
 * magic berries): we play them ourselves, on the usage card, with the first available renderer —
 *   blfx        animations and sounds of the BLFX pack, played by Sequencer;
 *   tokenmagic  Token Magic FX filters put on the token, which fade away by themselves;
 *   native      with neither: a ring pulsing around the token, in the mood's color (runtime/native.mjs).
 *
 * A consumable receives a **kind** (core/consumables.mjs, `classify`) from its dnd5e subtype and its activities, unless its
 * identifier is in BY_IDENTIFIER, a **color** (COLORS), a **mood** (positive, negative, neutral: the color of the standalone
 * rendering) and sometimes a **signature** (SIGNATURES: the effect specific to a notable potion, on top of that of its kind).
 *
 * Kinds:
 *   heal    potion that heals (or gives temporary HP): on the creature that drinks it or receives it
 *   potion  any other drunk potion (spell, effect): on the creature that drinks it
 *   poison  applied or ingested poison: on the poisoned creature
 *   thrown  thrown flask (alchemist's fire, acid, holy water, oil): from the user to the target, splash
 *   scroll  read scroll: on the reader
 *   drink   beverage: on the drinker
 *   food    food: on the eater
 */

/** The colors: healing glows of the BLFX pack (`…heal2.particles1.glow.<color>`), Token Magic tint and standalone rendering tint. */
export const COLORS = Object.freeze({
  red: 0xff3040,
  orange: 0xff9020,
  yellow: 0xffe040,
  green: 0x40ff70,
  blue: 0x40a0ff,
  purple: 0xb060ff,
  poison: 0x9ad000
});

/** The moods and their color in the standalone rendering (user decision, 2026-10-13). */
export const MOODS = Object.freeze({ positive: "green", negative: "red", neutral: "blue" });

/** The kinds: default color and mood. */
export const KINDS = Object.freeze({
  heal: { color: "red", mood: "positive" },
  potion: { color: "purple", mood: "positive" },
  poison: { color: "poison", mood: "negative" },
  thrown: { color: "orange", mood: "negative" },
  scroll: { color: "blue", mood: "neutral" },
  drink: { color: "blue", mood: "neutral" },
  food: { color: "yellow", mood: "neutral" }
});

/**
 * By dnd5e identifier (Player's Handbook, Dungeon Master's Guide, SRD — survey of 2026-10-13): the kind if the generic
 * classification would be wrong, the color, the mood, the signature, and for a thrown flask the damage type of the splash
 * (`damage`). Every potion surveyed is in it, so that none falls on the default purple without meaning to.
 */
export const BY_IDENTIFIER = Object.freeze({
  // Thrown flasks: in 2024, Dexterity saves against a creature within throwing range.
  "alchemists-fire": { kind: "thrown", color: "orange", damage: "fire" },
  "acid": { kind: "thrown", color: "green", damage: "acid" },
  "holy-water": { kind: "thrown", color: "yellow", damage: "radiant" },
  "oil": { kind: "thrown", color: "orange" },
  // Heals.
  "potion-of-healing": { color: "red" },
  "greater-potion-of-healing": { color: "red" },
  "superior-potion-of-healing": { color: "red" },
  "supreme-potion-of-healing": { color: "red" },
  "potion-of-heroism": { color: "yellow", signature: "shield" },
  "elixir-of-health": { kind: "heal", color: "green" },
  "keoghtoms-ointment": { kind: "heal", color: "green" },
  "potion-of-vitality": { color: "green" },
  "potion-of-longevity": { color: "green" },
  "antitoxin": { color: "green" },
  // Giant strength: the giant's color.
  "hill-potion-of-giant-strength": { color: "orange", signature: "grow" },
  "stone-potion-of-giant-strength": { color: "orange", signature: "grow" },
  "frost-potion-of-giant-strength": { color: "blue", signature: "grow" },
  "fire-potion-of-giant-strength": { color: "red", signature: "grow" },
  "cloud-potion-of-giant-strength": { color: "blue", signature: "grow" },
  "storm-potion-of-giant-strength": { color: "purple", signature: "grow" },
  "potion-of-giant-strength": { color: "orange", signature: "grow" },
  // Potions with a notable effect.
  "potion-of-invisibility": { color: "blue", signature: "vanish" },
  "potion-of-greater-invisibility": { color: "purple", signature: "vanish" },
  "oil-of-etherealness": { color: "purple", signature: "ethereal" },
  "potion-of-gaseous-form": { color: "blue", signature: "mist" },
  "potion-of-fire-breath": { color: "orange", signature: "fire" },
  "potion-of-flying": { color: "blue", signature: "wings" },
  "potion-of-water-breathing": { color: "blue", signature: "bubbles" },
  "potion-of-invulnerability": { color: "yellow", signature: "shield" },
  "potion-of-resistance": { color: "purple", signature: "shield" },
  "potion-of-growth": { color: "orange", signature: "grow" },
  "potion-of-diminution": { color: "orange", signature: "shrink" },
  "potion-of-clairvoyance": { color: "purple", signature: "eye" },
  "potion-of-mind-reading": { color: "purple", signature: "eye" },
  "potion-of-comprehension": { color: "purple", signature: "eye" },
  "philter-of-love": { color: "red", mood: "neutral", signature: "heart" },
  "potion-of-speed": { color: "yellow" },
  "potion-of-climbing": { color: "green" },
  "potion-of-animal-friendship": { color: "green" },
  "potion-of-pugilism": { color: "red" },
  "oil-of-sharpness": { color: "yellow" },
  "oil-of-slipperiness": { color: "blue", mood: "neutral" },
  // Potions that harm whoever drinks them.
  "potion-of-poison": { kind: "poison" },
  "truth-serum": { color: "purple", mood: "negative", signature: "eye" },
  // Magic food.
  "fruit-of-restoration": { kind: "food", color: "green", mood: "positive" }
});

/**
 * What BLFX already plays on its own (its built-in Auto-Rec, `consumable` section: prive/docs/blfx-autorec.json): never twice with
 * the BLFX rendering.
 */
export const BLFX_BUILTIN = Object.freeze(["bullseye-lantern", "hooded-lantern", "magical-berries"]);

/**
 * BLFX rendering (Sequencer), by kind. `at`: "user" (the user), "targets" (each creature touched); `{color}` is replaced by the
 * consumable's color. `throw`: the projectile from the user to each target, then `splash` on the target.
 */
export const BLFX_RECIPES = Object.freeze({
  heal: [
    { at: "user", sound: "blfx.sound.misc.potion.drink" },
    { at: "targets", animation: "blfx.spell.melee.heal2.particles1.glow.{color}", scale: 1.6, delay: 500,
      sound: "blfx.sound.spell.cast.heal.1" }
  ],
  potion: [
    { at: "user", sound: "blfx.sound.misc.potion.drink" },
    { at: "targets", animation: "blfx.spell.melee.heal2.particles1.glow.{color}", scale: 1.6, delay: 500,
      sound: "blfx.sound.spell.cast.buff.1" }
  ],
  poison: [
    { at: "targets", animation: "blfx.spell.melee.heal2.particles1.glow.poison", scale: 1.5,
      sound: "blfx.sound.misc.impact.liquid1" },
    { at: "targets", animation: "blfx.spell.impact.damage.poison.1.color1", scale: 1.3, delay: 400 }
  ],
  thrown: [
    { at: "targets", throw: "blfx.misc.range.throw.concoction_flask_potion.1.color1", sound: "blfx.sound.misc.impact.liquid1",
      splash: "blfx.spell.impact.explosion.liquid_sphere.1.color1" }
  ],
  scroll: [
    { at: "user", animation: "blfx.misc.enchantment.3.paper_scroll_signet_sigil.1.color1", scale: 1.6,
      sound: "blfx.sound.spell.cast.buff.2" }
  ],
  drink: [
    { at: "user", sound: "blfx.sound.misc.potion.drink" }
  ],
  food: [
    { at: "user", animation: "blfx.spell.misc.heal.rings_particles.1.color1", scale: 1.2 }
  ]
});

/** The impact of a thrown flask's damage, on the target, after the splash. */
export const IMPACT = "blfx.spell.impact.damage.{damage}.1.color1";

/**
 * Token Magic FX rendering, by kind: the filters put on each concerned token (`at`, as above), which fade by themselves after
 * `loops` passes (`autoDestroy`). `glow`: pulsed glow of the color; `bloom`: burst; `wave`: shockwave.
 * Parameter shapes taken from the Token Magic FX 0.8.4 presets (fx/presets/defaultpresets.js).
 */
export const TOKENMAGIC_RECIPES = Object.freeze({
  heal: { at: "targets", glow: { strength: 6, loops: 2 }, bloom: true },
  potion: { at: "targets", glow: { strength: 5, loops: 2 } },
  poison: { at: "targets", glow: { strength: 5, loops: 3 } },
  thrown: { at: "targets", glow: { strength: 6, loops: 1 }, wave: true },
  scroll: { at: "user", glow: { strength: 5, loops: 2 }, bloom: true },
  drink: { at: "user", glow: { strength: 3, loops: 1 } },
  food: { at: "user", glow: { strength: 3, loops: 1 } }
});

/**
 * The signatures: what a notable potion plays **on top** of its kind, on the same creature, after the gulp.
 *   blfx        an animation from the pack (scale, duration if it loops, below the token)
 *   tokenmagic  one more filter: `fade` (the token fades and comes back: `adjustment.alpha`), `blur` (`blur.blur`),
 *               `scale` (grows or shrinks for a moment: `transform.scaleX/Y`), or nothing (the kind's glow is enough)
 * The standalone rendering ignores signatures: its ring only says the mood.
 */
export const SIGNATURES = Object.freeze({
  vanish: { blfx: { animation: "blfx.spell.cast.blink.1.gravity.color1", scale: 1.8 }, tokenmagic: { fade: 0.15 } },
  ethereal: { blfx: { animation: "blfx.misc.enchantment.25.ethereal1.blink.teleport.loop.color1", scale: 1.8, duration: 2500 },
    tokenmagic: { fade: 0.35, blur: 4 } },
  mist: { blfx: { animation: "blfx.spell.template.circle.smoke1.mist1.storm1.color1", scale: 2.4, duration: 3000, below: true },
    tokenmagic: { blur: 8, fade: 0.5 } },
  fire: { blfx: { animation: "blfx.misc.spell.bubble1.explosion1.fire.above.orange", scale: 1.6 }, tokenmagic: {} },
  wings: { blfx: { animation: "blfx.ability.wings1.attack1.fade-in-out.color1", scale: 2 }, tokenmagic: {} },
  bubbles: { blfx: { animation: "blfx.misc.nature.water.bubble1.loop.color1", scale: 1.6, duration: 2500 }, tokenmagic: {} },
  shield: { blfx: { animation: "blfx.spell.cast.impact.shield.center.color1", scale: 1.8 }, tokenmagic: {} },
  heart: { blfx: { animation: "blfx.misc.enchantment.4.heart_beat1.color1", scale: 1.4 }, tokenmagic: {} },
  eye: { blfx: { animation: "blfx.spell.cast.eye1.color1", scale: 1.4 }, tokenmagic: {} },
  grow: { blfx: null, tokenmagic: { scale: 1.25 } },
  shrink: { blfx: null, tokenmagic: { scale: 0.75 } }
});

/** Standalone rendering: the pulsing ring (runtime/native.mjs). Radius as a fraction of the token size. */
export const NATIVE = Object.freeze({ rings: 2, duration: 1100, from: 0.45, to: 0.95, width: 6 });
