/**
 * Precast (journal §35): what plays on a token while its action is being prepared — between the click and the card (aiming, slot,
 * legality window…). One entry per nature of the action; the GM changes each in the « Precast » window (ui/precast-window.mjs).
 *
 * An entry: `group` (spell / attack / other), `color` (#rrggbb: the built-in drawing, and the colour a recolourable animation
 * takes), `shape` of the built-in drawing (`circle`: a soft disc that breathes with a thin turning arc; `pulse`: rings that leave
 * the token and fade), `animations` and `sounds`: Sequencer names tried in order — the first one installed plays; `native` is the
 * built-in drawing (always there). An empty `sounds` list: silent by default.
 *
 * What is known of an animation (`LOOKS`, by name — it follows the name when the GM picks it by hand):
 *  - `recolor: "#rrggbb"` — the file's own mean colour: its hue is turned to the entry's colour (a tint would only darken a file
 *    that is not white);
 *  - `tint: true` — a white file that takes the entry's colour as a plain tint;
 *  - `tone: true` — a file of several hues (turning them would give several colours): drained to grey, then tinted;
 *  - `overlap: ms` — the file's length, for a file that is not a seamless loop (it fades in and out): a second copy plays half a
 *    cycle later, so the token is never bare while the action is aimed.
 * The defaults are the user's choices (2026-12-05, journal §35.2), JB2A first, then BLFX, then the built-in drawing.
 */

const circle = (school, color) => `jb2a.magic_signs.circle.02.${school}.loop.${color}`;

/** JB2A (free and Patreon): strands of energy turning around the token — every spell, in the colour of its school. */
const JB2A_STRANDS = "jb2a.energy_strands.complete.blue.01";
/** BLFX (assets pack 01): a flare of light at the centre — every spell without JB2A. */
const BLFX_FLARE = "blfx.spell.cast.light_flare.2.center.color1";
/** JB2A (free and Patreon): a marker turning around the token — weapon attacks. */
const JB2A_MARKER = "jb2a.markers.01.blueyellow";
/** BLFX (assets pack 01): wind rising around the token — weapon attacks without JB2A. */
const BLFX_WIND = "blfx.spell.template.circle.emanating.aura9.loop.air_wind2.color8";
/** The casting circle BLFX plays for its own spells. */
const BLFX_SIGIL = "blfx.spell.cast.circles1.energy1.blue";

/** What is known of an animation, by name (measured on the files, 2026-12-05). */
export const LOOKS = Object.freeze({
  [JB2A_STRANDS]: Object.freeze({ recolor: "#79abcf" }),
  // Cyan and yellow-green together: one hue turn cannot bring both to the school's colour.
  [BLFX_FLARE]: Object.freeze({ tone: true, overlap: 2000 }),
  // The attacks keep the colours of the files the user chose.
  [JB2A_MARKER]: Object.freeze({}),
  [BLFX_WIND]: Object.freeze({ overlap: 3000 }),
  [BLFX_SIGIL]: Object.freeze({ tint: true })
});

const SPELL_SOUNDS = Object.freeze(["psfx.casting.generic.001", "blfx.sound.spell.cast.generic.1"]);
const SPELL_ANIMATIONS = Object.freeze([{ name: JB2A_STRANDS }, { name: BLFX_FLARE }, { name: "native" }]);
const ATTACK_ANIMATIONS = Object.freeze([{ name: JB2A_MARKER }, { name: BLFX_WIND }, { name: "native" }]);

const spell = color => Object.freeze({ group: "spell", color, shape: "circle", animations: SPELL_ANIMATIONS, sounds: SPELL_SOUNDS });
const attack = color => Object.freeze({ group: "attack", color, shape: "pulse", animations: ATTACK_ANIMATIONS, sounds: Object.freeze([]) });

// Heals and features are the built-in drawing: it takes the entry's exact colour and needs no library.
const pulse = (group, color) => Object.freeze({ group, color, shape: "pulse",
  animations: Object.freeze([{ name: "native" }]), sounds: Object.freeze([]) });

/** The natures of an action, in the order of the window. Keys of the eight schools: dnd5e's (`system.school`). */
export const PRECAST = Object.freeze({
  "spell.abj": spell("#4fa3ff"),
  "spell.con": spell("#f2c94c"),
  "spell.div": spell("#d8ecff"),
  "spell.enc": spell("#ff7bc8"),
  "spell.evo": spell("#ff5a3c"),
  "spell.ill": spell("#a070ff"),
  "spell.nec": spell("#3fae6a"),
  "spell.trs": spell("#d9893a"),
  // A spell without a school (homebrew).
  "spell.other": spell("#c8c8ff"),
  "attack.melee": attack("#ffb347"),
  "attack.ranged": attack("#bfe8d8"),
  "other.heal": pulse("other", "#7be08a"),
  "other.feature": pulse("other", "#e6e6e6"),
  // Potions, scrolls, wands: silent and still by default (consumables have their own animation at the use).
  "other.item": Object.freeze({ group: "other", color: "#e6e6e6", shape: "pulse", animations: Object.freeze([]), sounds: Object.freeze([]) })
});

export const GROUPS = Object.freeze(["spell", "attack", "other"]);

/** The circle of each school (JB2A free): no longer the default, still offered on the school's own row. */
export const SCHOOL_CIRCLES = Object.freeze({
  "spell.abj": circle("abjuration", "blue"), "spell.con": circle("conjuration", "yellow"), "spell.div": circle("divination", "blue"),
  "spell.enc": circle("enchantment", "pink"), "spell.evo": circle("evocation", "red"), "spell.ill": circle("illusion", "purple"),
  "spell.nec": circle("necromancy", "green"), "spell.trs": circle("transmutation", "yellow")
});

/** More names offered in the window's lists, beside each entry's own (shown only when installed). */
export const SUGGESTED = Object.freeze({
  animations: Object.freeze([
    JB2A_STRANDS, BLFX_FLARE, JB2A_MARKER, BLFX_WIND,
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
  /** Times the token's size: the token hides most of a smaller effect (user's choice, 2026-12-05: 120 % of the former 1.7). */
  scale: Object.freeze({ circle: 2.04, pulse: 2.04 }),
  /** The built-in drawing: one breath of the circle, one pulse of the ring. */
  breath: 2000,
  pulse: 1600
});

export const DEFAULT_VOLUME = 0.3;
