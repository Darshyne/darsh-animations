/**
 * Precast (journal §35): what plays on a token while its action is being prepared — between the click and the card (aiming, slot,
 * legality window…). One entry per nature of the action; the GM changes each in the « Precast » window (ui/precast-window.mjs).
 *
 * An entry: `group` (spell / attack / other), `color` (#rrggbb: the built-in drawing, and the tint of a tintable animation),
 * `shape` of the built-in drawing (`circle`: a soft disc that breathes with a thin turning arc; `pulse`: rings that leave the
 * token and fade), `animations` and `sounds`: Sequencer names tried in order — the first one installed plays; `native` is the
 * built-in drawing (always there). `tint: true` on an animation that is white and takes the entry's colour. An empty `sounds`
 * list: silent by default.
 */

const circle = (school, color) => `jb2a.magic_signs.circle.02.${school}.loop.${color}`;

/** The casting circle BLFX plays for its own spells (it recolours it too). */
const BLFX_SIGIL = "blfx.spell.cast.circles1.energy1.blue";

const SPELL_SOUNDS = Object.freeze(["psfx.casting.generic.001", "blfx.sound.spell.cast.generic.1"]);

const spell = (school, jb2aColor, color) => Object.freeze({ group: "spell", color, shape: "circle",
  animations: Object.freeze([{ name: circle(school, jb2aColor) }, { name: BLFX_SIGIL, tint: true }, { name: "native" }]),
  sounds: SPELL_SOUNDS });

// The pulses are the built-in drawing: it takes the entry's exact colour and needs no library (the free JB2A has no neutral
// pulse loop; its token borders are offered in the window's lists).
const pulse = (group, color) => Object.freeze({ group, color, shape: "pulse",
  animations: Object.freeze([{ name: "native" }]), sounds: Object.freeze([]) });

/** The natures of an action, in the order of the window. Keys of the eight schools: dnd5e's (`system.school`). */
export const PRECAST = Object.freeze({
  "spell.abj": spell("abjuration", "blue", "#4fa3ff"),
  "spell.con": spell("conjuration", "yellow", "#f2c94c"),
  "spell.div": spell("divination", "blue", "#d8ecff"),
  "spell.enc": spell("enchantment", "pink", "#ff7bc8"),
  "spell.evo": spell("evocation", "red", "#ff5a3c"),
  "spell.ill": spell("illusion", "purple", "#a070ff"),
  "spell.nec": spell("necromancy", "green", "#3fae6a"),
  "spell.trs": spell("transmutation", "yellow", "#d9893a"),
  // A spell without a school (homebrew): a neutral circle.
  "spell.other": Object.freeze({ group: "spell", color: "#c8c8ff", shape: "circle",
    animations: Object.freeze([{ name: BLFX_SIGIL, tint: true }, { name: "native" }]), sounds: SPELL_SOUNDS }),
  "attack.melee": pulse("attack", "#ffb347"),
  "attack.ranged": pulse("attack", "#bfe8d8"),
  "other.heal": pulse("other", "#7be08a"),
  "other.feature": pulse("other", "#e6e6e6"),
  // Potions, scrolls, wands: silent and still by default (consumables have their own animation at the use).
  "other.item": Object.freeze({ group: "other", color: "#e6e6e6", shape: "pulse", animations: Object.freeze([]), sounds: Object.freeze([]) })
});

export const GROUPS = Object.freeze(["spell", "attack", "other"]);

/** More names offered in the window's lists, beside each entry's own (shown only when installed). */
export const SUGGESTED = Object.freeze({
  animations: Object.freeze([
    ...["abjuration.loop.blue", "conjuration.loop.yellow", "divination.loop.blue", "enchantment.loop.pink", "evocation.loop.red",
      "illusion.loop.purple", "necromancy.loop.green", "transmutation.loop.yellow"].flatMap(s =>
      [`jb2a.magic_signs.circle.02.${s}`, `jb2a.magic_signs.rune.${s}`]),
    "jb2a.token_border.circle.spinning.blue.001", "jb2a.token_border.circle.static.blue.001", "jb2a.ui.indicator.bluegreen.02.01",
    "jb2a.energy_field.02.below.blue", BLFX_SIGIL
  ]),
  sounds: Object.freeze([
    ...SPELL_SOUNDS, "psfx.casting.generic.002.001", "psfx.casting.fire.001", "psfx.casting.water.001", "psfx.casting.earth.001",
    "psfx.casting.sound.001", "psfx.weapon-swooshes.light.v1.group01", "psfx.weapon-swooshes.heavy.v1.group01"
  ])
});

/** Timings (ms) and sizes. */
export const PRECAST_TIMING = Object.freeze({
  /** A use that ends sooner shows nothing: an instant action has its own animation. */
  delay: 250,
  /** The loop ends by itself after this, whatever happens. */
  cap: 60000,
  fadeIn: 300,
  fadeOut: 400,
  /** Times the token's size. */
  scale: Object.freeze({ circle: 1.7, pulse: 1.7 }),
  /** The built-in drawing: one breath of the circle, one pulse of the ring. */
  breath: 2000,
  pulse: 1600
});

export const DEFAULT_VOLUME = 0.3;
