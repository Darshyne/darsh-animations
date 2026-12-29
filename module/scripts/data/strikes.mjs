/**
 * The module's own rendering of attacks (SPEC §21, lot 1: weapons): the JB2A + PSFX recipes, with no reference to Foundry. The
 * choice is made in core/strikes.mjs, the reading in runtime/strikes.mjs.
 *
 * A recipe gives **lists of candidate names**: the first one Sequencer knows is played (`entryExists`). The JB2A Premium names
 * (`jb2a_patreon`, Sequencer names only, no file) come first, the free JB2A name last: a GM who has Premium gets the color, the
 * others the free white. Premium does not keep every name of the free one (SPEC §21.1): hence the list, and never a name assumed
 * common. `{color}` is replaced by the wanted color then its fallbacks (COLOR_FALLBACKS), `{element}` by the projectile family of
 * the damage type (ELEMENTS). The tests check that the last candidate of each list exists in free JB2A
 * (`docs/catalogue-jb2a.json`), and each Premium name against `prive/docs/catalogue-jb2a-premium.json` when `prive/` is there.
 *
 * Inspired, for the choice of families only (weapon → animation, blow that turns towards the target, stretched projectile, bite on
 * the target), by the JB2A classification of Automated Animations 7.1.10 (MIT); no code taken. The sounds come from PSFX: AA chooses
 * none.
 */

/** Color wanted by damage type (magic weapon: the type of its extra damage, D7). Absent: no tint (white). */
export const DAMAGE_COLORS = Object.freeze({
  acid: "green", cold: "blue", fire: "orange", force: "purple", lightning: "blue", necrotic: "dark_purple", poison: "green",
  psychic: "pink", radiant: "yellow", thunder: "blue"
});

/** Fallbacks of a color, in order (JB2A does not have every color for every animation). White is always tried last. */
export const COLOR_FALLBACKS = Object.freeze({
  orange: ["orange", "red", "yellow", "dark_orangepurple"],
  blue: ["blue", "bright_blue", "purple"],
  green: ["green", "bright_green", "dark_green"],
  purple: ["purple", "dark_purple", "pinkpurple", "pink"],
  dark_purple: ["dark_purple", "purple", "pinkpurple", "dark_orangepurple"],
  pink: ["pink", "pinkpurple", "purple"],
  yellow: ["yellow", "bright_yellow", "orange"],
  red: ["red", "dark_red", "orange"],
  white: ["white"]
});

/** The projectile family of a damage type (Premium arrows and bolts: `arrow.<element>.<color>`). */
export const ELEMENTS = Object.freeze({
  fire: "fire", cold: "cold", lightning: "lightning", thunder: "lightning", poison: "poison", acid: "poison"
});

/** The PSFX sounds. A group (no suffix): Sequencer picks one at random. */
export const SOUNDS = Object.freeze({
  light: "psfx.weapon-swooshes.light.v1",
  heavy: "psfx.weapon-swooshes.heavy.v1",
  fire: "psfx.weapon-swooshes.fire.v1.group01",
  cold: "psfx.weapon-swooshes.cold.v1.group01",
  necrotic: "psfx.weapon-swooshes.necrotic.v1.group01",
  psychic: "psfx.weapon-swooshes.psychic.v1.group01",
  lightning: "psfx.weapon-swooshes.lightning.v1.group01",
  bow: "psfx.ranged-weapons.longbow.v1.30ft",
  gun: "psfx.ranged-weapons.guns.single-fire.revolver",
  slashing: "psfx.impacts.slashing.v1",
  bludgeoning: "psfx.impacts.bludgeoning.v1",
  piercing: "psfx.impacts.slashing.v1"
});

/** A weapon's swoosh according to the extra damage type (magic weapon), otherwise light / heavy (Heavy property). */
export const SWOOSH_BY_DAMAGE = Object.freeze({
  fire: "fire", cold: "cold", necrotic: "necrotic", psychic: "psychic", lightning: "lightning", thunder: "lightning"
});

/** The impact on the target hit, by physical damage type (free JB2A), and its sound. */
export const STRIKE_IMPACTS = Object.freeze({
  slashing: { animation: ["jb2a.impact.008.orange"], scale: 0.9, sound: SOUNDS.slashing },
  piercing: { animation: ["jb2a.impact.007.yellow"], scale: 0.8, sound: SOUNDS.piercing },
  bludgeoning: { animation: ["jb2a.impact.005.orange"], scale: 0.9, sound: SOUNDS.bludgeoning }
});

/** Melee blow: a weapon that turns from the attacker towards the target. */
const melee = (...animation) => ({ kind: "swing", animation });
/** Projectile stretched from the attacker to the target (arrow, bolt, bullet). */
const shot = (sound, ...animation) => ({ kind: "shot", animation, sound });
/** Thrown weapon: it spins up to the target; `back` for a returning weapon ("ret" property). */
const throwing = (animation, back=null) => ({ kind: "shot", animation, ...(back ? { back } : {}), sound: "light" });
/** On the target (bite, claws). */
const onTarget = (...animation) => ({ kind: "onTarget", animation });

const SWORD = melee("jb2a.sword.melee.01.{color}", "jb2a.sword.melee.01.white");
const SPEAR = melee("jb2a.spear.melee.01.{color}", "jb2a.spear.melee.01.white");
const MACE = melee("jb2a.mace.melee.01.{color}", "jb2a.mace.melee.01.white");
const HAMMER = melee("jb2a.hammer.melee.01.{color}", "jb2a.hammer.melee.01.white");
const WARHAMMER = melee("jb2a.warhammer.melee.01.{color}", "jb2a.warhammer.melee.01.white");
const ARROW = shot("bow", "jb2a.arrow.{element}.{color}", "jb2a.arrow.physical.{color}", "jb2a.arrow.physical.white.01");
const BOLT = shot("bow", "jb2a.bolt.{element}.{color}", "jb2a.bolt.physical.{color}", "jb2a.bolt.physical.white",
  "jb2a.bolt.physical.orange");
const BULLET = shot("light", "jb2a.bullet.01.{color}", "jb2a.bullet.01.orange");

/** "Fire" variant of the Premium weapons (`<weapon>.melee.fire.<color>`): taken first for a weapon with extra fire damage. */
const FIRE = Object.freeze({
  sword: "jb2a.sword.melee.fire.{color}", dagger: "jb2a.dagger.melee.fire.{color}", mace: "jb2a.mace.melee.fire.{color}",
  spear: "jb2a.spear.melee.fire.{color}", greataxe: "jb2a.greataxe.melee.fire.{color}", handaxe: "jb2a.handaxe.melee.fire.{color}",
  rapier: "jb2a.rapier.melee.fire.{color}", greatclub: "jb2a.greatclub.fire.{color}", maul: "jb2a.maul.melee.fire.{color}",
  greatsword: "jb2a.greatsword.melee.fire.{color}"
});

/**
 * The PHB 2024 weapons, by dnd5e base weapon (`system.type.baseItem`). `melee`: the blow; `thrown`: the throw ("thrown" mode);
 * `ranged`: the shot; `fire`: the fire variant (FIRE).
 */
export const WEAPONS = Object.freeze({
  club: { melee: melee("jb2a.club.melee.01.{color}", "jb2a.club.melee.01.white") },
  dagger: {
    melee: melee("jb2a.dagger.melee.02.white"), fire: FIRE.dagger,
    thrown: throwing(["jb2a.dagger.throw.01.{color}", "jb2a.dagger.throw.01.white"],
      ["jb2a.dagger.return.01.{color}", "jb2a.dagger.return.01.white"])
  },
  greatclub: { melee: melee("jb2a.greatclub.standard.white"), fire: FIRE.greatclub, heavy: true },
  handaxe: {
    melee: melee("jb2a.handaxe.melee.standard.white"), fire: FIRE.handaxe,
    thrown: throwing(["jb2a.handaxe.throw.01", "jb2a.dagger.throw.01.white"], ["jb2a.handaxe.return.01", "jb2a.dagger.return.01.white"])
  },
  javelin: { melee: SPEAR, thrown: throwing(["jb2a.javelin.01.throw", "jb2a.arrow.physical.white.01"], ["jb2a.javelin.01.return"]) },
  lighthammer: {
    melee: HAMMER, thrown: throwing(["jb2a.hammer.throw", "jb2a.dagger.throw.01.white"], ["jb2a.hammer.return", "jb2a.dagger.return.01.white"])
  },
  mace: { melee: MACE, fire: FIRE.mace },
  quarterstaff: { melee: melee("jb2a.quarterstaff.melee.01.{color}", "jb2a.quarterstaff.melee.01.white") },
  sickle: { melee: melee("jb2a.melee_attack.01.sickle.01") },
  spear: {
    melee: SPEAR, fire: FIRE.spear,
    thrown: throwing(["jb2a.spear.throw.01", "jb2a.arrow.physical.white.01"], ["jb2a.spear.return.01"])
  },
  dart: { ranged: shot("light", "jb2a.dart.01.throw.physical.white", "jb2a.bullet.02.orange") },
  lightcrossbow: { ranged: BOLT },
  handcrossbow: { ranged: BOLT },
  heavycrossbow: { ranged: BOLT },
  shortbow: { ranged: ARROW },
  longbow: { ranged: ARROW },
  sling: { ranged: shot("light", "jb2a.slingshot", "jb2a.bullet.01.orange") },
  blowgun: { ranged: shot("light", "jb2a.dart.01.throw.physical.white", "jb2a.bullet.02.orange") },
  musket: { ranged: shot("gun", "jb2a.bullet.Snipe.{color}", "jb2a.bullet.01.orange") },
  pistol: { ranged: shot("gun", "jb2a.bullet.01.{color}", "jb2a.bullet.01.orange") },
  battleaxe: { melee: melee("jb2a.melee_attack.02.battleaxe.01") },
  flail: { melee: melee("jb2a.melee_attack.01.flail.01") },
  glaive: { melee: melee("jb2a.glaive.melee.01.{color}", "jb2a.glaive.melee.01.white"), heavy: true },
  greataxe: { melee: melee("jb2a.greataxe.melee.standard.white"), fire: FIRE.greataxe, heavy: true },
  greatsword: { melee: melee("jb2a.greatsword.melee.standard.white"), fire: FIRE.greatsword, heavy: true },
  halberd: { melee: melee("jb2a.halberd.melee.01.{color}", "jb2a.halberd.melee.01.white"), heavy: true },
  lance: { melee: SPEAR, heavy: true },
  longsword: { melee: SWORD, fire: FIRE.sword },
  maul: { melee: melee("jb2a.maul.melee.standard.white"), fire: FIRE.maul, heavy: true },
  morningstar: { melee: MACE, fire: FIRE.mace },
  pike: { melee: SPEAR, heavy: true },
  rapier: { melee: melee("jb2a.rapier.melee.01.{color}", "jb2a.rapier.melee.01.white"), fire: FIRE.rapier },
  scimitar: { melee: melee("jb2a.scimitar.melee.01.{color}", "jb2a.scimitar.melee.01.white") },
  shortsword: { melee: melee("jb2a.melee_attack.01.shortsword.01") },
  trident: { melee: SPEAR, thrown: throwing(["jb2a.spear.throw.01", "jb2a.arrow.physical.white.01"], ["jb2a.spear.return.01"]) },
  warpick: { melee: WARHAMMER },
  warhammer: { melee: WARHAMMER },
  whip: { melee: melee("jb2a.melee_generic.slash.01.{color}", "jb2a.melee_generic.slash.01.orange") }
});

/** Unarmed strike (dnd5e identifier `unarmed-strike`), Flurry of Blows. */
export const UNARMED = melee("jb2a.unarmed_strike.physical.01.{color}", "jb2a.unarmed_strike.physical.01.blue");

/**
 * Natural attacks: a word of the English identifier (or of the English name) → recipe. The first word found wins, in this order.
 */
export const NATURAL = Object.freeze([
  ["bite", onTarget("jb2a.bite.400px.{color}", "jb2a.bite.400px.red")],
  ["fang", onTarget("jb2a.bite.400px.{color}", "jb2a.bite.400px.red")],
  ["beak", onTarget("jb2a.bite.400px.{color}", "jb2a.bite.400px.red")],
  ["claw", onTarget("jb2a.claws.400px.{color}", "jb2a.claws.400px.red")],
  ["talon", onTarget("jb2a.claws.400px.{color}", "jb2a.claws.400px.red")],
  ["rend", onTarget("jb2a.claws.400px.{color}", "jb2a.claws.400px.red")],
  ["pincer", melee("jb2a.melee_generic.creature_attack.pincer.001.{color}", "jb2a.melee_generic.creature_attack.pincer.001.red")],
  ["slam", melee("jb2a.melee_generic.creature_attack.fist.001.{color}", "jb2a.melee_generic.creature_attack.fist.001.red")],
  ["fist", melee("jb2a.melee_generic.creature_attack.fist.001.{color}", "jb2a.melee_generic.creature_attack.fist.001.red")],
  ["punch", UNARMED],
  ["unarmed", UNARMED],
  ["tentacle", melee("jb2a.melee_generic.creature_attack.fist.002.{color}", "jb2a.melee_generic.creature_attack.fist.002.blue")],
  ["tail", melee("jb2a.melee_generic.creature_attack.fist.002.{color}", "jb2a.melee_generic.creature_attack.fist.002.blue")],
  ["sting", SPEAR], ["horn", SPEAR], ["gore", SPEAR], ["tusk", SPEAR]
]);

/**
 * Fallback by damage type, for a weapon without a family (homebrew weapon without a base weapon) or a natural attack without a
 * recognized word. Premium has a generic blow per type, one- or two-handed (`melee_generic.<type>.one_handed|two_handed`).
 */
export const GENERIC = Object.freeze({
  slashing: melee("jb2a.melee_generic.slashing.{hands}", "jb2a.melee_generic.slash.01.orange"),
  piercing: melee("jb2a.melee_generic.piercing.{hands}", "jb2a.spear.melee.01.white"),
  bludgeoning: melee("jb2a.melee_generic.bludgeoning.{hands}", "jb2a.club.melee.01.white"),
  natural: onTarget("jb2a.claws.400px.{color}", "jb2a.claws.400px.red"),
  ranged: ARROW,
  thrown: throwing(["jb2a.dagger.throw.01.{color}", "jb2a.dagger.throw.01.white"])
});

/** Timing (ms): when the blow lands in the animation (impact, sound), the gap between two targets, and a critical's scale (D6). */
export const TIMING = Object.freeze({ swingHit: 450, shotHit: 600, onTargetHit: 250, between: 250, criticalScale: 1.3 });

/* -------------------------------------------- */
/*  Lot 2: targeted spells and heals              */
/* -------------------------------------------- */

/** PSFX sounds of spells. */
export const SPELL_SOUNDS = Object.freeze({
  cast: "psfx.casting.generic.002.001",
  castFire: "psfx.casting.fire.001",
  castWater: "psfx.casting.water.001",
  castEarth: "psfx.casting.earth.001",
  castSound: "psfx.casting.sound.001",
  projectile: "psfx.ranged-magic.generic.projectile.ranged.001",
  beam: "psfx.ranged-magic.generic.beam.001",
  heal: "psfx.1st-level-spells.cure-wounds.v1.001",
  magical: "psfx.impacts.magicaleffects.generic.002.001"
});

/** Projectile of a ranged attack roll spell, by damage type (no exception by identifier). */
export const SPELL_PROJECTILES = Object.freeze({
  fire: ["jb2a.fire_bolt.{color}", "jb2a.fire_bolt.orange"],
  cold: ["jb2a.ray_of_frost.{color}", "jb2a.ray_of_frost.blue"],
  lightning: ["jb2a.witch_bolt.{color}", "jb2a.witch_bolt.blue"],
  thunder: ["jb2a.ranged.02.projectile.01.{color}", "jb2a.ranged.02.projectile.01.yellow"],
  acid: ["jb2a.ranged.04.projectile.01.{color}", "jb2a.ranged.04.projectile.01.green"],
  poison: ["jb2a.spell_projectile.poison.greenyellow", "jb2a.ranged.04.projectile.01.green"],
  necrotic: ["jb2a.ranged.01.projectile.01.dark_purple", "jb2a.eldritch_blast.{color}", "jb2a.eldritch_blast.purple"],
  radiant: ["jb2a.guiding_bolt.01.{color}", "jb2a.guiding_bolt.01.blueyellow"],
  force: ["jb2a.eldritch_blast.{color}", "jb2a.eldritch_blast.purple"],
  psychic: ["jb2a.ranged.03.projectile.01.pinkpurple", "jb2a.eldritch_blast.{color}", "jb2a.eldritch_blast.purple"],
  none: ["jb2a.ranged.02.projectile.01.{color}", "jb2a.ranged.02.projectile.01.yellow"]
});

/** Casting on the caster of a spell without a projectile (save, touch, heal), by damage type, and its sound. */
export const SPELL_CASTS = Object.freeze({
  fire: { animation: ["jb2a.cast_generic.fire.01.orange"], sound: SPELL_SOUNDS.castFire },
  cold: { animation: ["jb2a.cast_generic.ice.01.blue", "jb2a.cast_generic.water.02.blue"], sound: SPELL_SOUNDS.castWater },
  acid: { animation: ["jb2a.cast_generic.earth.01.browngreen"], sound: SPELL_SOUNDS.castEarth },
  poison: { animation: ["jb2a.cast_generic.earth.01.browngreen"], sound: SPELL_SOUNDS.castEarth },
  thunder: { animation: ["jb2a.cast_generic.sound.01.pinkteal"], sound: SPELL_SOUNDS.castSound },
  psychic: { animation: ["jb2a.cast_generic.sound.01.pinkteal"], sound: SPELL_SOUNDS.castSound },
  necrotic: { animation: ["jb2a.cast_generic.dark.01.red", "jb2a.cast_generic.01.yellow"], sound: SPELL_SOUNDS.cast },
  radiant: { animation: ["jb2a.cast_generic.01.yellow"], sound: SPELL_SOUNDS.cast },
  heal: { animation: ["jb2a.cast_generic.01.yellow"], sound: SPELL_SOUNDS.cast },
  none: { animation: ["jb2a.cast_generic.02.blue"], sound: SPELL_SOUNDS.cast }
});

/** Heal on each creature healed (without exception). */
export const HEAL = Object.freeze({
  kind: "heal", animation: ["jb2a.healing_generic.400px.{color}", "jb2a.healing_generic.400px.yellow"], color: "yellow",
  sound: SPELL_SOUNDS.heal
});

/**
 * Spells by dnd5e identifier (exceptions). `kind`: "shot" (projectile from caster to target), "onTarget" (on the target), "heal".
 * `color`: wanted color; `cast` / `castSound`: on the caster; `sound`: spell sound; `impact: false`: the animation already carries
 * the impact (no extra damage type impact).
 */
export const SPELLS = Object.freeze({
  "fire-bolt": { kind: "shot", animation: ["jb2a.fire_bolt.{color}", "jb2a.fire_bolt.orange"], color: "orange",
    sound: "psfx.cantrips.fire-bolt.v1" },
  "ray-of-frost": { kind: "shot", animation: ["jb2a.ray_of_frost.{color}", "jb2a.ray_of_frost.blue"], color: "blue",
    sound: "psfx.cantrips.ray-of-frost.v1" },
  "eldritch-blast": { kind: "shot", animation: ["jb2a.eldritch_blast.{color}", "jb2a.eldritch_blast.purple"], color: "purple",
    sound: "psfx.cantrips.eldritch-blast.v1" },
  "guiding-bolt": { kind: "shot", animation: ["jb2a.guiding_bolt.01.{color}", "jb2a.guiding_bolt.01.blueyellow"], color: "yellow",
    sound: SPELL_SOUNDS.projectile },
  "magic-missile": { kind: "shot", animation: ["jb2a.magic_missile.{color}", "jb2a.magic_missile.purple"], color: "purple",
    sound: "psfx.1st-level-spells.magic-missile.v1", impact: false },
  "scorching-ray": { kind: "shot", animation: ["jb2a.scorching_ray.01.{color}", "jb2a.scorching_ray.01.orange"], color: "orange",
    sound: "psfx.2nd-level-spells.scorching-ray.v1" },
  "witch-bolt": { kind: "shot", animation: ["jb2a.witch_bolt.{color}", "jb2a.witch_bolt.blue"], color: "blue", sound: SPELL_SOUNDS.beam },
  "disintegrate": { kind: "shot", animation: ["jb2a.disintegrate.{color}", "jb2a.disintegrate.green"], color: "green",
    sound: SPELL_SOUNDS.beam },
  "sacred-flame": { kind: "onTarget", animation: ["jb2a.sacred_flame.target.{color}", "jb2a.sacred_flame.target.yellow"], color: "yellow",
    cast: ["jb2a.sacred_flame.source.{color}", "jb2a.sacred_flame.source.yellow"], castSound: "psfx.cantrips.sacred-flame.v1.001.caster",
    sound: "psfx.cantrips.sacred-flame.v1.001.target", impact: false },
  "toll-the-dead": { kind: "onTarget", animation: ["jb2a.toll_the_dead.{color}.complete", "jb2a.toll_the_dead.green.complete"],
    color: "green", sound: "psfx.cantrips.toll-the-dead.v1.001", impact: false },
  "shocking-grasp": { kind: "onTarget", animation: ["jb2a.static_electricity.01.{color}", "jb2a.static_electricity.01.blue"], color: "blue",
    sound: "psfx.cantrips.shocking-grasp.v1.001", impact: false },
  "mind-sliver": { kind: "onTarget", animation: ["jb2a.icon.runes.{color}", "jb2a.icon.runes.orange"], color: "pink",
    sound: "psfx.cantrips.mind-sliver.v1" },
  "vicious-mockery": { kind: "onTarget", animation: ["jb2a.icon.music_note.{color}", "jb2a.icon.music_note.blue"], color: "purple",
    sound: "psfx.1st-level-spells.dissonant-whispers.v1.001" },
  "dissonant-whispers": { kind: "onTarget", animation: ["jb2a.icon.music_note.{color}", "jb2a.icon.music_note.blue"], color: "purple",
    sound: "psfx.1st-level-spells.dissonant-whispers.v1.001" },
  "poison-spray": { kind: "onTarget", animation: ["jb2a.icon.poison.{color}", "jb2a.icon.poison.dark_green"], color: "dark_green",
    sound: "psfx.cantrips.poison-spray.v1" },
  "cure-wounds": { kind: "heal", animation: ["jb2a.cure_wounds.400px.{color}", "jb2a.cure_wounds.400px.blue"], color: "blue",
    sound: SPELL_SOUNDS.heal },
  "mass-cure-wounds": { kind: "heal", animation: ["jb2a.cure_wounds.400px.{color}", "jb2a.cure_wounds.400px.blue"], color: "blue",
    sound: SPELL_SOUNDS.heal },
  "healing-word": { kind: "heal", animation: ["jb2a.healing_generic.200px.{color}", "jb2a.healing_generic.200px.green"], color: "green",
    sound: SPELL_SOUNDS.heal },
  "mass-healing-word": { kind: "heal", animation: ["jb2a.healing_generic.200px.{color}", "jb2a.healing_generic.200px.green"], color: "green",
    sound: SPELL_SOUNDS.heal },
  "heal": { kind: "heal", animation: ["jb2a.healing_generic.burst.yellowwhite", "jb2a.healing_generic.400px.yellow"], color: "yellow",
    sound: SPELL_SOUNDS.heal },
  "mass-heal": { kind: "heal", animation: ["jb2a.healing_generic.burst.yellowwhite", "jb2a.healing_generic.400px.yellow"], color: "yellow",
    sound: SPELL_SOUNDS.heal },
  "prayer-of-healing": { kind: "heal", animation: ["jb2a.healing_generic.03.burst.bluegreen"], color: "green", sound: SPELL_SOUNDS.heal }
});

/** Successful save (D8, default kept): smaller and lower impact. */
export const SAVED = Object.freeze({ scale: 0.6, volume: 0.35 });

/** Gap between two projectiles of the same spell (Magic Missile, Scorching Ray). */
export const DART_GAP = 220;

/* -------------------------------------------- */
/*  Lot 3: features, marks, blessings             */
/* -------------------------------------------- */

/** PSFX sounds of features. */
export const FEATURE_SOUNDS = Object.freeze({
  boon: "psfx.conditions.boon.002.01",
  bane: "psfx.conditions.generic-layer.002",
  bless: "psfx.1st-level-spells.bless.v1.001",
  shield: "psfx.1st-level-spells.shield-spell.intro.v1.003",
  mistyOut: "psfx.2nd-level-spells.misty-step.v1.intro.generic",
  mistyIn: "psfx.2nd-level-spells.misty-step.v1.outro.generic",
  inspiration: "psfx.class-features.bardic-inspiration.v1.keyOfC.001",
  smiteCaster: "psfx.class-features.divine-smite.v1.001.caster",
  smiteTarget: "psfx.class-features.divine-smite.v1.001.target"
});

/**
 * Features and spells without damage, by dnd5e identifier (exceptions, same shape as SPELLS). `kind` "onTarget": on each target
 * (the caster if none is designated); "teleport": vanishing in place, reappearing on arrival (Misty Step); `noCast`: no casting
 * (class feature, reaction).
 */
export const FEATURES = Object.freeze({
  "hunters-mark": { kind: "onTarget", animation: ["jb2a.hunters_mark.pulse.01.{color}", "jb2a.hunters_mark.pulse.01.green"], color: "green",
    sound: FEATURE_SOUNDS.bane },
  "hex": { kind: "onTarget", animation: ["jb2a.icon.skull.{color}", "jb2a.icon.skull.purple"], color: "purple", sound: FEATURE_SOUNDS.bane },
  "bless": { kind: "onTarget", animation: ["jb2a.bless.400px.intro.{color}", "jb2a.bless.400px.intro.yellow"], color: "yellow",
    sound: FEATURE_SOUNDS.bless },
  "bane": { kind: "onTarget", animation: ["jb2a.markers.fear.dark_purple.01"], color: "dark_purple", sound: FEATURE_SOUNDS.bane },
  "shield": { kind: "onTarget", animation: ["jb2a.shield.01.complete.01.{color}", "jb2a.shield.01.complete.01.blue"], color: "blue",
    sound: FEATURE_SOUNDS.shield, noCast: true },
  "shield-of-faith": { kind: "onTarget", animation: ["jb2a.shield.01.complete.01.{color}", "jb2a.shield.01.complete.01.blue"],
    color: "yellow", sound: FEATURE_SOUNDS.boon },
  "bardic-inspiration": { kind: "onTarget", animation: ["jb2a.bardic_inspiration.{color}", "jb2a.bardic_inspiration.greenorange"],
    color: "orange", sound: FEATURE_SOUNDS.inspiration, noCast: true },
  "misty-step": { kind: "teleport", animation: ["jb2a.misty_step.01.{color}", "jb2a.misty_step.01.blue"],
    arrive: ["jb2a.misty_step.02.{color}", "jb2a.misty_step.02.blue"], color: "blue", sound: FEATURE_SOUNDS.mistyOut,
    arriveSound: FEATURE_SOUNDS.mistyIn, noCast: true },
  "lay-on-hands": { kind: "heal", animation: ["jb2a.healing_generic.burst.yellowwhite", "jb2a.healing_generic.400px.yellow"],
    color: "yellow", sound: SPELL_SOUNDS.heal, noCast: true },
  "second-wind": { kind: "heal", animation: ["jb2a.healing_generic.burst.greenorange"], color: "orange", sound: SPELL_SOUNDS.heal,
    noCast: true },
  "eyebite": { kind: "onTarget", animation: ["jb2a.eyes.01.{color}.single", "jb2a.eyes.01.dark_green.single"], color: "dark_green",
    sound: FEATURE_SOUNDS.bane },
  "cause-fear": { kind: "onTarget", animation: ["jb2a.markers.fear.dark_purple.01"], color: "dark_purple", sound: FEATURE_SOUNDS.bane },
  "finger-of-death": { kind: "onTarget", animation: ["jb2a.toll_the_dead.{color}.skull_smoke", "jb2a.toll_the_dead.green.skull_smoke"],
    color: "green", sound: "psfx.impacts.magicaleffects.necrotic", impact: false },
  "absorb-elements": { kind: "onTarget", animation: ["jb2a.energy_strands.overlay.{color}.01", "jb2a.energy_strands.overlay.blue.01"],
    color: "blue", sound: FEATURE_SOUNDS.boon, noCast: true },
  "channel-divinity": { kind: "onTarget", animation: ["jb2a.sacred_flame.target.{color}", "jb2a.sacred_flame.target.yellow"],
    color: "yellow", cast: ["jb2a.sacred_flame.source.{color}", "jb2a.sacred_flame.source.yellow"],
    castSound: "psfx.cantrips.sacred-flame.v1.001.caster", sound: "psfx.cantrips.sacred-flame.v1.001.target", impact: false },
  "channel-divinity-cleric": { kind: "onTarget", animation: ["jb2a.sacred_flame.target.{color}", "jb2a.sacred_flame.target.yellow"],
    color: "yellow", cast: ["jb2a.sacred_flame.source.{color}", "jb2a.sacred_flame.source.yellow"],
    castSound: "psfx.cantrips.sacred-flame.v1.001.caster", sound: "psfx.cantrips.sacred-flame.v1.001.target", impact: false },
  "charm-person": { kind: "onTarget", animation: ["jb2a.markers.heart.pink.03"], color: "pink", sound: FEATURE_SOUNDS.bane },
  "charm-monster": { kind: "onTarget", animation: ["jb2a.markers.heart.pink.03"], color: "pink", sound: FEATURE_SOUNDS.bane },
  "friends": { kind: "onTarget", animation: ["jb2a.markers.heart.pink.01"], color: "pink", sound: FEATURE_SOUNDS.bane },
  "animal-friendship": { kind: "onTarget", animation: ["jb2a.markers.heart.pink.01"], color: "pink", sound: FEATURE_SOUNDS.boon },
  "hold-person": { kind: "onTarget", animation: ["jb2a.markers.chain.spectral_standard.complete.02.blue"], color: "blue",
    sound: FEATURE_SOUNDS.bane },
  "hold-monster": { kind: "onTarget", animation: ["jb2a.markers.chain.spectral_standard.complete.02.blue"], color: "blue",
    sound: FEATURE_SOUNDS.bane },
  "tashas-hideous-laughter": { kind: "onTarget", animation: ["jb2a.markers.music.greenorange"], color: "green", sound: FEATURE_SOUNDS.bane },
  "ottos-irresistible-dance": { kind: "onTarget", animation: ["jb2a.markers.music.greenorange"], color: "green", sound: FEATURE_SOUNDS.bane },
  "crown-of-madness": { kind: "onTarget", animation: ["jb2a.markers.horror.purple.03"], color: "purple", sound: FEATURE_SOUNDS.bane },
  "blindness-deafness": { kind: "onTarget", animation: ["jb2a.smoke.puff.centered.grey"], color: "white", sound: FEATURE_SOUNDS.bane },
  "banishment": { kind: "onTarget", animation: ["jb2a.portals.vertical.ring.bright_yellow"], color: "yellow", sound: FEATURE_SOUNDS.bane },
  "imprisonment": { kind: "onTarget", animation: ["jb2a.portals.vertical.ring.bright_yellow"], color: "yellow", sound: FEATURE_SOUNDS.bane },
  "maze": { kind: "onTarget", animation: ["jb2a.portals.vertical.ring.bright_yellow"], color: "yellow", sound: FEATURE_SOUNDS.bane },
  "polymorph": { kind: "onTarget", animation: ["jb2a.smoke.puff.centered.grey"], color: "white", sound: FEATURE_SOUNDS.bane },
  "true-polymorph": { kind: "onTarget", animation: ["jb2a.smoke.puff.centered.grey"], color: "white", sound: FEATURE_SOUNDS.bane },
  "flesh-to-stone": { kind: "onTarget", animation: ["jb2a.markers.shield_cracked.purple.03"], color: "purple", sound: FEATURE_SOUNDS.bane },
  "animal-shapes": { kind: "onTarget", animation: ["jb2a.smoke.puff.centered.grey"], color: "white", sound: FEATURE_SOUNDS.boon },
  "shapechange": { kind: "onTarget", animation: ["jb2a.smoke.puff.centered.grey"], color: "white", sound: FEATURE_SOUNDS.boon },
  "enlarge-reduce": { kind: "onTarget", animation: ["jb2a.energy_strands.complete.blue.01"], color: "blue", sound: FEATURE_SOUNDS.boon },
  "levitate": { kind: "onTarget", animation: ["jb2a.energy_strands.complete.blue.01"], color: "blue", sound: FEATURE_SOUNDS.boon },
  "telekinesis": { kind: "onTarget", animation: ["jb2a.energy_strands.complete.blue.01"], color: "blue", sound: FEATURE_SOUNDS.boon },
  // Booming Blade (Tasha's, DAS · Core §594): cast on the caster's own weapon — a thunder charge crackles on the caster (the
  // weapon's swing follows with the attack; the burst when the target moves: data/bearer.mjs).
  "booming-blade": { kind: "onTarget", animation: ["jb2a.static_electricity.01.{color}", "jb2a.static_electricity.01.blue"], color: "blue",
    sound: "psfx.impacts.magicaleffects.lightning" },
  "heat-metal": { kind: "onTarget", animation: ["jb2a.flames.01.orange"], color: "orange", sound: "psfx.impacts.magicaleffects.fire" },
  "ray-of-enfeeblement": { kind: "shot", animation: ["jb2a.ranged.04.projectile.01.{color}", "jb2a.ranged.04.projectile.01.green"],
    color: "green", sound: SPELL_SOUNDS.projectile },
  "divine-smite": { kind: "onTarget", animation: ["jb2a.divine_smite.target.{color}", "jb2a.divine_smite.target.blueyellow"],
    color: "yellow", cast: ["jb2a.divine_smite.caster.blueyellow"], castSound: FEATURE_SOUNDS.smiteCaster, sound: FEATURE_SOUNDS.smiteTarget,
    impact: false }
});

/**
 * Utility spell or feature without exception (a spell's "utility" activity): boon on an ally or self, mark on an enemy. Base actions
 * (Dash, Dodge…) and objects are never animated by this rule.
 */
export const UTILITY = Object.freeze({
  boon: { kind: "onTarget", animation: ["jb2a.condition.boon.01.001.green"], color: "green", sound: FEATURE_SOUNDS.boon },
  bane: { kind: "onTarget", animation: ["jb2a.condition.curse.01.001.red"], color: "red", sound: FEATURE_SOUNDS.bane }
});

/**
 * Damage added to a weapon's roll by DAS · Core (damage card `flags.dnd5e-combat.<key>`): played on the target at the damage roll.
 * Smites (`smite`) go through runtime/smites.mjs (BLFX, otherwise AA, otherwise `SMITES`).
 */
export const RIDERS = Object.freeze({
  sneak: { animation: ["jb2a.sneak_attack.{color}", "jb2a.sneak_attack.dark_green"], color: "dark_green", scale: 1.3,
    sound: "psfx.impacts.slashing.v1" }
});

/** Smites played by this module when neither BLFX nor AA plays them, by identifier; otherwise the impact of their damage type. */
export const SMITES = Object.freeze({
  "divine-smite": { animation: ["jb2a.divine_smite.target.{color}", "jb2a.divine_smite.target.blueyellow"], color: "yellow",
    sound: FEATURE_SOUNDS.smiteTarget },
  "searing-smite": { damage: "fire" }, "thunderous-smite": { damage: "thunder" }, "wrathful-smite": { damage: "psychic" },
  "blinding-smite": { damage: "radiant" }, "shining-smite": { damage: "radiant" }, "staggering-smite": { damage: "psychic" },
  "branding-smite": { damage: "radiant" }, "banishing-smite": { damage: "force" }
});

/* -------------------------------------------- */
/*  Lot 4: exceptions by identifier               */
/* -------------------------------------------- */

/**
 * Identifier → English identifier that already has its recipe ("plays like"): a weapon (`scimitar`), a natural attack word (`bite`,
 * `claw`), a spell or feature of the tables above. For supplement abilities (Ravenloft) that resemble a known ability. Other
 * modules add some through the `strikes` field of the `darsh-animations.register` hook (campaign creatures, identifiers in their
 * language: `cos-morsure` → `bite`), or give a complete recipe there (same shape as `FEATURES`).
 */
export const ALIASES = Object.freeze({
  "radiant-flame": "guiding-bolt",
  "vampiric-bite": "bite",
  "morsure-vampirique": "bite",
  "sear-undead": "sacred-flame",
  "raise-dead": "heal"
});

/** The recipe forms a registered table can give (rendered by the spell rendering). */
export const RECIPE_KINDS = Object.freeze(["shot", "onTarget", "heal", "teleport"]);

/* -------------------------------------------- */
/*  Schools of magic (spells without damage)      */
/* -------------------------------------------- */

/**
 * By dnd5e school (`system.school`): the school's circle on the caster, the school's rune on the target. For spells without damage
 * or exception (Command, Suggestion, Detect Magic, Magic Weapon…), instead of a neutral casting and impact.
 */
export const SCHOOLS = Object.freeze({
  abj: { name: "abjuration", color: "blue" },
  con: { name: "conjuration", color: "yellow" },
  div: { name: "divination", color: "blue" },
  enc: { name: "enchantment", color: "pink" },
  evo: { name: "evocation", color: "red" },
  ill: { name: "illusion", color: "purple" },
  nec: { name: "necromancy", color: "green" },
  trs: { name: "transmutation", color: "yellow" }
});

/** The circle and rune of a school (free JB2A Sequencer names). */
export const schoolSign = s => `jb2a.magic_signs.circle.02.${s.name}.complete.${s.color}`;
export const schoolRune = s => `jb2a.magic_signs.rune.${s.name}.complete.${s.color}`;
