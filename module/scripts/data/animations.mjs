/**
 * The animations, by dnd5e identifier (`item.system.identifier`): the only key that does not depend on the language.
 * Synchronization finds, in the world and the SOURCES compendiums, the items that carry these identifiers, and files each
 * animation under their name and their activity's, as BLFX looks them up.
 *
 * An animation:
 *   trigger      BLFX trigger: afterAttack, afterThrown, afterDamage, afterItemUse, afterActiveEffects, afterSummon,
 *                createTemplate (core/blfx.mjs, TRIGGERS)
 *   activity     optional: only the activities of this type (attack, save, damage, heal, utility, summon…)
 *   activityId   optional: only this activity (its id), when the item has several of the same type (Channel Divinity)
 *   and EITHER
 *   alias        "type.key" of an animation BLFX already has (weapon.claw, feat.deathly-touch, spell.command);
 *                aliasTrigger if its trigger differs from ours. Only towards a macro VERIFIED to be purely visual:
 *                some of BLFX's write (the vampire's misty escape deletes the token, shape change alters its image,
 *                `demonicRestoration` hides it) — see SPEC §3.
 *   OR
 *   template     a BLFX editor template (core/blfx.mjs, TEMPLATES) and
 *   params       the template constants to change (ANIMATION1, SOUND2, ENABLED3…); animation and sound names taken from the
 *                BLFX catalogue (`npm run catalogue` → prive/docs/catalogue-blfx.json, not published), or a group of lengths
 *                (ray: Sequencer chooses according to the distance)
 *   note         optional: why this choice
 *
 * Choosing triggers with the combat engine:
 *  - a placed area (spell, breath, area "on self" that the engine places automatically) → createTemplate, BLFX plays on the region;
 *  - a REACTION with an area has no region (the engine uses it without a template, `measuredTemplate: false`) → afterItemUse,
 *    animation on self, at the area's scale (18 m radius = 24 squares in diameter for a one-square token);
 *  - an attack → afterAttack (BLFX waits for the dice to finish); a save without an area → afterItemUse on the targets.
 *
 * Other modules add their own entries (a campaign's creatures, a supplement's options) without touching this file: the
 * `darsh-animations.register` hook or `api.register` (runtime/registry.mjs).
 */

/** The compendiums browsed on top of the world items (actors and standalone items). */
export const SOURCES = Object.freeze([
  "dnd-ravenloft-horrors-within.actors",
  "dnd-ravenloft-horrors-within.options",
  "dnd-ravenloft-horrors-within.items",
  "dnd-ravenloft-horrors-within.bastions",
  "dnd-players-handbook.spells",
  // The Cleric's Channel Divinity and Sear Undead (class features).
  "dnd-players-handbook.classes",
  // The lanterns (PHB 2024, dnd5e SRD): their entries replace BLFX's built-in macro as soon as a sheet receives one.
  "dnd-players-handbook.equipment",
  // The dnd5e 2024 SRD: the same spells, class features and objects under the same English names, for a world without the
  // Player's Handbook (without them, synchronization only found the items already placed on sheets).
  "dnd5e.spells24",
  "dnd5e.classes24",
  "dnd5e.equipment24",
  "dnd5e.items"
]);

/* -------------------------------------------- */
/*  Recurring moves                              */
/* -------------------------------------------- */

const sound = (n, file) => file ? { [`SOUND_ENABLED${n}`]: true, [`SOUND${n}`]: file } : {};

/** A template entry: `extra` gives other template constants, and possibly its `note`. */
const entry = (trigger, template, params, { note, ...extra }={}) =>
  ({ trigger, template, ...(note ? { note } : {}), params: { ...params, ...extra } });

/** An animation on the caster ("On Target or Token" template, part 1), nothing on the targets. */
const onSelf = (animation, file, scale=2, extra={}) => entry("afterItemUse", "target",
  { ANIMATION1: animation, SCALE1: scale, ENABLED1: true, ...sound(1, file), ENABLED2: false, ENABLED3: false }, extra);

/** An animation on each target (part 3), with a ray from the caster if `beam`. */
const onTargets = (animation, file, { beam=null, scale=2, trigger="afterItemUse" }={}) => ({ trigger, template: "target",
  params: { ENABLED1: false, ...(beam ? { ENABLED2: true, ANIMATION2: beam } : { ENABLED2: false }),
    ENABLED3: true, ANIMATION3: animation, SCALE3: scale, ...sound(3, file) } });

/** A burst on the area placed around the caster (circle), with no throw or ray. */
const burst = (animation, file, extra={}) => entry("createTemplate", "circle",
  { ENABLED1: false, ENABLED2: false, ENABLED3: true, ANIMATION3: animation, ...sound(3, file) }, extra);

/** A cone from the caster. */
const cone = (animation, file, extra={}) => entry("createTemplate", "cone",
  { ENABLED1: false, ENABLED3: true, ANIMATION3: animation, ...sound(3, file) }, extra);

/** A line from the caster. */
const line = (animation, file, extra={}) => entry("createTemplate", "line",
  { ENABLED1: false, ENABLED2: false, ENABLED3: true, ANIMATION3: animation, ...sound(3, file) }, extra);

/**
 * Turn Undead (the Cleric's Channel Divinity): the combat engine casts it without an area, on the undead chosen in its list (its
 * SPEC §293) — a ring of sacred rays on the cleric (9 m), then on each target a burst of sacred light, or the sacred flame of Sear
 * Undead (radiant damage).
 */
const turnUndead = (activityId, sear) => ({ trigger: "afterItemUse", template: "target", activity: "save", activityId,
  note: sear ? "Sear Undead: holy ring on the cleric, sacred flame on each undead" : "Turn Undead: holy ring on the cleric, holy light on each undead",
  params: { ENABLED1: true, ANIMATION1: "blfx.spell.impact.ring_rays.1.color1", SCALE1: 3, ...sound(1, "blfx.sound.spell.cast.bless.1"),
    ENABLED2: false, ENABLED3: true, SCALE3: 1.5,
    ANIMATION3: sear ? "blfx.spell.impact.holy.sacred_flame1.color1" : "blfx.spell.cast.impact.holy_light1.color1",
    ...sound(3, sear ? "blfx.sound.spell.sacred_flame1.impact.1" : "blfx.sound.misc.impact.radiant1.1") } });

/**
 * A summon (BLFX "Summon" template, "After Summon" trigger): a whirlwind on the caster, then the creature appears (part 3:
 * `HIDDEN_TARGET3`, BLFX hides it and reveals it in the burst). No ray (part 2).
 */
const summon = (cast, castSound, appear, appearSound, { scale=2, note }={}) => entry("afterSummon", "summon",
  { ENABLED1: true, ANIMATION1: cast, SCALE1: 2, ...sound(1, castSound), ENABLED2: false,
    ENABLED3: true, ANIMATION3: appear, SCALE3: scale, ...sound(3, appearSound) }, note ? { note } : {});

/** An attack animation BLFX already has (weapon, natural attack). */
const strike = (alias, extra={}) => ({ trigger: "afterAttack", activity: "attack", alias, ...extra });

/**
 * An entry written before BLFX animated this spell itself: `yieldTo: "spell"` leaves it out of the sync once BLFX's own Auto-Rec
 * (`ANIMATION_MAP.dnd5e.spell[identifier][trigger]`) has it, since a custom entry would win over BLFX's built-in one (core/blfx.mjs,
 * `tableForBlfx`). An older BLFX without it keeps ours. Never on an entry meant to replace BLFX's (walls, lanterns).
 */
const untilBlfx = list => list.map(a => ({ ...a, yieldTo: "spell" }));

/*
 * High-level spells BLFX does not animate, with two internal loops of BLFX's assets pack 02 (1.0.4). Played once, never persisted:
 * the file runs through its intro, loop and end, then is gone. `fallback`: the pack 01 look when pack 02 is missing or older.
 */
const PORTAL = "blfx02.area.circle.portal.teleportation.01.internal_loop.color01";
const TRANSMUTATION = "blfx02.area.circle.sigil.school.custom.transmutation.01.internal_loop.color01";

const PORTAL_SOUND = "blfx.sound.misc.teleport1.conjure1.summon1.7";
const PORTAL_FALLBACK = "blfx.spell.misc.portal.1.magic.below.color1";

/** A portal opening under the caster (travel spells). */
const portal = extra => ({ ...onSelf(PORTAL, PORTAL_SOUND, 2.5, { BELOW_TOKENS1: true }),
  fallback: { ANIMATION1: PORTAL_FALLBACK }, ...extra });

/**
 * Travel spells whose departure portal BLFX plays from our entry and that move the caster on the scene: the same portal opens where
 * the token arrives (runtime/strikes.mjs, the arrival path of a teleport). First known file wins.
 */
export const PORTAL_ARRIVAL = Object.freeze({ spells: Object.freeze(["teleport", "word-of-recall", "tree-stride"]),
  files: Object.freeze([PORTAL, PORTAL_FALLBACK]), sound: PORTAL_SOUND, scale: 2.5 });

/** The transmutation circle under the caster (spells on oneself). */
const sigilOnSelf = extra => ({ ...onSelf(TRANSMUTATION, "blfx.sound.spell.magic_light1.1", 2.5, { BELOW_TOKENS1: true }),
  fallback: { ANIMATION1: "blfx.spell.template.circle.school.generic1.loop.color1" }, ...extra });

/**
 * The transmutation circle under each target, after a short swirl on the caster (`intro`). Without intro for a spell used again
 * while it lasts (Telekinesis): BLFX plays the entry at every use, and its template cannot tell a new cast from a repeat.
 */
const sigilOnTargets = ({ intro=true, ...extra }={}) => {
  const base = onTargets(TRANSMUTATION, "blfx.sound.spell.magic_light1.1", { scale: 2 });
  const params = { ...base.params, BELOW_TOKENS3: true, ...(intro ? { ENABLED1: true,
    ANIMATION1: "blfx.spell.cast.swirl1.magic1.light_wheels.1.color1", SCALE1: 1.5, ...sound(1, "blfx.sound.spell.cast.buff2.4") } : {}) };
  return { ...base, params, fallback: { ANIMATION3: "blfx.spell.template.circle.school.generic1.loop.color1" }, ...extra };
};

/* -------------------------------------------- */
/*  The table                                     */
/* -------------------------------------------- */

export const ANIMATIONS = Object.freeze({

  /* ---- Priest (Monster Manual 2024) ---- */
  "radiant-flame": [strike("spell.guiding-bolt", { note: "ranged radiant bolt" })],

  /* ---- Dretch (Monster Manual 2024) ---- */
  // Stinking cloud: the 3 m emanation the engine places automatically around the Dretch, removed as soon as the saves are played — a
  // puff of gas that plays once (BLFX's Stinking Cloud animation is a loop, cut with the region).
  "fetid-cloud": [burst("blfx.spell.template.circle.dust.puff.poison.gas.smoke.radial.1.color1", "blfx.sound.ability.breath.1",
    { note: "puff of poison gas over the emanation" })],

  /* ---- Lanterns (Player's Handbook, SRD) ---- */
  // The combat engine lights them (light effect, duration, oil, free hand: its SPEC §121). BLFX's built-in Auto-Rec recognizes them
  // by identifier and WRITES the token's light (`EquipmentMacros.lanternBullseyeUse`, macros/equipment/equipmentMacros.js:150):
  // duplicating the engine's effect. The custom Auto-Rec comes before the built-in one (BlfxMacroExecutor.js:194) — these entries
  // replace it with a simple flash of light on the bearer, writing nothing.
  ...Object.fromEntries(["lantern-hooded", "lantern-bullseye", "bullseye-lantern"].map(id => [id, [{
    ...onSelf("blfx.spell.cast.light_flare.1.center.color1", null, 1), activity: "utility",
    note: "replaces BLFX's built-in lantern macro, which writes the token light (the combat engine owns it)" }]])),

  /* ---- Walls placed by points (runtime/walls.mjs) ---- */
  // BLFX recognizes Wind Wall when its template is placed and stretches it over the engine's region, from itself to itself
  // ("stretching over a distance of 0") — duplicating the wall we draw (data/walls.mjs). The custom Auto-Rec comes before the
  // built-in one (BlfxMacroExecutor.js:194): on the same trigger, a gust on the caster.
  "wind-wall": [{ ...entry("createTemplate", "target", { ANIMATION1: "blfx.misc.nature.air.wind.1.color1", SCALE1: 1.5, ENABLED1: true,
    ENABLED2: false, ENABLED3: false }), note: "replaces BLFX's built-in template animation: the wall itself is drawn along its points" }],
  // BLFX 3.5.4 also recognizes Wall of Fire: when its template is placed, a 60 ft wall that does not follow the path; on damage, an
  // impact duplicating ours (data/walls.mjs, `hit`). These two triggers: nothing. Its casting animation remains; its removal
  // (`destroyTemplate`) listens to `destroyMeasuredTemplate` (bossLootFx.js:77), which our regions do not fire.
  "wall-of-fire": ["createTemplate", "afterDamage"].map(trigger => ({ ...entry(trigger, "target",
    { ENABLED1: false, ENABLED2: false, ENABLED3: false }), note: "silences BLFX's built-in wall: drawn along its points, hits played on damage" })),

  /* ---- Dhampir (Ravenloft) ---- */
  // Vampiric bite: BLFX's fangs and bite sound on the target, on the attack only (not on the Drain and Vigor activities). No alias
  // to "blfx-bite-vampire": its afterDamage part places a reduced max HP effect (Boss Loot vampire's Infectious Bite), the engine
  // handles the drain. The premium module's item has no identifiant: dnd5e derives it from the name at creation, translated or not —
  // hence the two keys.
  ...Object.fromEntries(["vampiric-bite", "morsure-vampirique"].map(id => [id, [{ ...onTargets("blfx.ability.bite1.fangs1.attack1.color1",
    "blfx.sound.ability.bite.1", { scale: 1.5, trigger: "afterAttack" }), activity: "attack", note: "dhampir bite: fangs on the target" }]])),

  /* ---- Cleric (Player's Handbook) ---- */
  // BLFX animates neither Turn Undead nor Sear Undead. Channel Divinity has two save activities (Divine Spark, Turn Undead): the
  // Turn one alone. The dnd5e 6.1 SRD removes the activity from the Sear Undead item and makes it a third activity of Channel
  // Divinity, "Sear Undead" (rprxorXdFoHbRERZ); the Handbook and SRD 6.0 sheets keep the old one (fW3U8L8Ca9a6O9Wx): both are
  // animated.
  "channel-divinity": [turnUndead("aOptL5pMaj3WtR8S", false), turnUndead("rprxorXdFoHbRERZ", true)],
  "channel-divinity-cleric": [turnUndead("aOptL5pMaj3WtR8S", false), turnUndead("rprxorXdFoHbRERZ", true)],
  "sear-undead": [turnUndead("fW3U8L8Ca9a6O9Wx", true)],

  /* ---- Summons without a BLFX animation (issue dnd5e-combat#38) ---- */
  // BLFX 3.5.4 animates on placement ("After Summon") Beast, Fey, Undead, Aberration, Elemental, Construct, Animate Dead…
  // (animationMap.js), not these spells: the creature appeared with nothing. The chosen profile (Avenger / Defender…) changes nothing.
  // BLFX 3.6.3 animates Summon Celestial, Summon Dragon, Conjure Elemental, Animate Objects and Commune itself: ours yield to it.
  "summon-celestial": untilBlfx([summon("blfx.spell.cast.swirl1.magic1.light_wheels.1.color1", "blfx.sound.spell.cast.bless.1",
    "blfx.spell.cast.impact.holy_light2.color1", "blfx.sound.misc.impact.radiant1.1", { note: "celestial spirit: holy light" })]),
  "summon-fiend": [summon("blfx.spell.cast.swirl1.fire1.orange", "blfx.sound.spell.cast.fire.1",
    "blfx.misc.spell.bubble1.explosion1.fire.above.orange", "blfx.sound.misc.impact.fire1.2", { note: "fiendish spirit: hellfire" })],
  "summon-dragon": untilBlfx([summon("blfx.spell.cast.swirl1.magic1.light_wheels.1.color1", "blfx.sound.misc.impact.summon1.3",
    "blfx.spell.impact.thunderous_smite.1.color1", "blfx.sound.ability.roar.dragon.4", { scale: 2.5, note: "draconic spirit: roar" })]),
  "conjure-elemental": untilBlfx([summon("blfx.spell.cast.swirl1.magic1.light_wheels.1.color1", "blfx.sound.misc.impact.summon1.3",
    "blfx.spell.template.circle.school.conjuration1.loop.color1", "blfx.sound.misc.teleport1.conjure1.summon1.2")]),
  "animate-objects": untilBlfx([summon("blfx.spell.cast.swirl1.magic1.light_wheels.1.color1", "blfx.sound.misc.impact.summon1.1",
    "blfx.spell.template.circle.school.conjuration1.loop.color1", "blfx.sound.misc.teleport1.conjure1.summon1.4", { scale: 1.5 })]),
  "create-undead": [summon("blfx.spell.template.circle.school.necromancy1.loop.color1", "blfx.sound.spell.summon_undead1.complete.1",
    "blfx.spell.impact.damage.necrotic.1.color1", null, { note: "undead rising" })],

  /* ---- Spells without a BLFX animation (Xanathar's, high level) ---- */
  "absorb-elements": [onSelf("blfx.spell.misc.shield5.magic.protection.energy.fire1.loop.color1", "blfx.sound.spell.resistance.1", 1.5)],
  "cause-fear": [onTargets("blfx.condition.frightened1.dread.fear.skull.loop.red", "blfx.sound.spell.cast.bane.1")],
  "eyebite": [onSelf("blfx.spell.cast.eye1.color1", "blfx.sound.spell.cast.charm_person.3", 1.5)],
  "commune": untilBlfx([onSelf("blfx.spell.cast.divination.1.color1", "blfx.sound.spell.magic_light1.3")]),
  "raise-dead": [onTargets("blfx.spell.cast.revivify1.color1", "blfx.sound.spell.cast.heal.2")],
  "finger-of-death": [{ ...onTargets("blfx.spell.impact.damage.necrotic.1.color1", "blfx.sound.spell.cast.inflict_wounds.3",
    { beam: "blfx.spell.range.ray.burst5.missile.sinusoidal.impact.intro.black" }), activity: "save" }],

  /* ---- Travel spells (level 5 and up): a portal under the caster ---- */
  "teleport": [portal()],
  // Its second activity only designates the sanctuary.
  "word-of-recall": [portal({ activityId: "fErYiqUpSCDHfV61" })],
  "plane-shift": [portal()],
  "transport-via-plants": [portal()],
  "tree-stride": [portal()],

  /* ---- Transmutation spells (level 5 and up): the transmutation circle ---- */
  "telekinesis": [sigilOnTargets({ intro: false, activity: "save" })],
  "awaken": [sigilOnTargets()],
  "flesh-to-stone": [sigilOnTargets({ activity: "save" })],
  "regenerate": [sigilOnTargets({ activity: "heal" })],
  // The first transformation only, not the follow-up ones.
  "animal-shapes": [sigilOnTargets({ activityId: "sFpkfZbsgXmgIQFL" })],
  "true-polymorph": [sigilOnTargets({ activity: "save" })],
  "shapechange": [sigilOnSelf({ activityId: "4wdOr9lSUcfNLbuQ" })],
  "control-weather": [sigilOnSelf({ activityId: "VFttNSDq3q1qOwDJ" })],
  "time-stop": [sigilOnSelf()]
});

/**
 * The abilities deliberately without an animation: nothing to show (a movement, a rule), or an animation that would get in the way
 * more than help. `npm run inventaire` counts them as handled.
 */
export const WITHOUT = Object.freeze({
  "mask-of-the-wild": "species trait (hiding), nothing to show"
});
