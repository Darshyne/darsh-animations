/**
 * SPEC §21: choosing a weapon attack recipe (lot 1), without Foundry. The runtime summarizes the object and the attack, then plays
 * what this module decides here: which form (blow, shot, throw, on the target), which candidate names (in order), which sound, which
 * impact.
 */
import { COLOR_FALLBACKS, DAMAGE_COLORS, DART_GAP, ELEMENTS, FEATURES, GENERIC, HEAL, NATURAL, RIDERS, SAVED, SMITES, SOUNDS, SPELLS,
  SPELL_CASTS, SPELL_PROJECTILES, SPELL_SOUNDS, STRIKE_IMPACTS, SWOOSH_BY_DAMAGE, TIMING, UNARMED, UTILITY, WEAPONS, ALIASES, RECIPE_KINDS,
  SCHOOLS, schoolRune, schoolSign } from "../data/strikes.mjs";
import { IMPACTS } from "../data/jb2a.mjs";

const PHYSICAL = new Set(["bludgeoning", "piercing", "slashing"]);

/**
 * @typedef {object} StrikeSummary
 * @property {string} itemType          "weapon", "spell", "feat"…
 * @property {string} [weaponType]      `system.type.value`: "simpleM", "martialR", "natural", "improv"…
 * @property {string} [baseItem]        `system.type.baseItem`
 * @property {string[]} [keys]          normalized English keys (core/aa.mjs `normalize`: identifier, Babele original name, name
 *                                      translated by the language table, object name)
 * @property {string[]} [properties]    weapon properties ("hvy", "ret", "two", "mgc", "thr"…)
 * @property {string} [attackMode]      dnd5e attack mode ("oneHanded", "twoHanded", "offhand", "thrown", "thrown-offhand", "ranged")
 * @property {string} [attackType]      `activity.attack.type.value`: "melee" or "ranged"
 * @property {string} [classification]  `activity.attack.type.classification`: "weapon", "spell", "unarmed"
 * @property {string[]} [damageTypes]   damage types of the attack (weapon then extra damage)
 */

/** The non-physical damage types on top (the first one gives a magic weapon its color, D7). */
export function extraDamage(damageTypes=[]) {
  return damageTypes.find(t => !PHYSICAL.has(t)) ?? null;
}

/** The attack's physical type (impact), slashing by default. */
export function physicalDamage(damageTypes=[]) {
  return damageTypes.find(t => PHYSICAL.has(t)) ?? "slashing";
}

/** A weapon attack that lot 1 plays? (not a spell, nor an object's spell attack) */
export function isWeaponAttack(s) {
  if ( s.classification === "spell" ) return false;
  if ( s.classification === "unarmed" ) return true;
  return (s.itemType === "weapon") || (s.classification === "weapon");
}

/** The form: "melee", "ranged", "thrown", or null. */
export function strikeForm(s) {
  if ( !isWeaponAttack(s) ) return null;
  if ( s.attackMode?.startsWith("thrown") ) return "thrown";
  if ( (s.attackMode === "ranged") || (s.attackType === "ranged") ) return "ranged";
  return "melee";
}

const natural = s => (s.weaponType === "natural") || ((s.itemType !== "weapon") && (s.classification === "weapon"));

/** The weapon's recipe: `{ recipe, family, fire }` (family: what designated it, for the log and the tests). */
export function weaponRecipe(s) {
  const form = strikeForm(s);
  if ( !form ) return null;
  const keys = s.keys ?? [];
  const physical = physicalDamage(s.damageTypes);
  if ( (s.classification === "unarmed") || keys.some(k => /unarmedstrike|flurryofblows/.test(k)) ) {
    return { form, family: "unarmed", recipe: UNARMED };
  }
  const weapon = WEAPONS[s.baseItem] ?? keys.map(k => WEAPONS[k]).find(Boolean) ?? null;
  if ( weapon ) {
    const recipe = weapon[form] ?? ((form === "thrown") ? (weapon.ranged ?? GENERIC.thrown) : null)
      ?? ((form === "ranged") ? (weapon.thrown ?? GENERIC.ranged) : weapon.melee);
    if ( recipe ) return { form, family: s.baseItem || keys[0], recipe, fire: weapon.fire ?? null, heavy: !!weapon.heavy };
  }
  if ( natural(s) && (form === "melee") ) {
    const words = keys.join(" ");
    const found = NATURAL.find(([word]) => words.includes(word));
    if ( found ) return { form, family: `natural:${found[0]}`, recipe: found[1] };
    return { form, family: `natural:${physical}`, recipe: (physical === "slashing") ? GENERIC.natural : GENERIC[physical] };
  }
  if ( form === "ranged" ) return { form, family: "generic:ranged", recipe: GENERIC.ranged };
  if ( form === "thrown" ) return { form, family: "generic:thrown", recipe: GENERIC.thrown };
  return { form, family: `generic:${physical}`, recipe: GENERIC[physical] };
}

/** The colors to try, in order, for a wanted color; white at the end. */
export function colorChain(color) {
  const chain = [...(COLOR_FALLBACKS[color] ?? [color])];
  if ( !chain.includes("white") ) chain.push("white");
  return chain;
}

/**
 * Expands candidate names: `{color}` by each color of the chain, `{element}` by the damage type family (otherwise "physical"),
 * `{hands}` by "two_handed" (two-handed weapon, or Heavy) or "one_handed". Duplicates removed, order kept.
 */
export function expand(names=[], { color="white", element="physical", hands="one_handed" }={}) {
  const out = [];
  for ( const name of names ) {
    const withVars = name.replaceAll("{element}", element).replaceAll("{hands}", hands);
    if ( withVars.includes("{color}") ) for ( const c of colorChain(color) ) out.push(withVars.replaceAll("{color}", c));
    else out.push(withVars);
  }
  return [...new Set(out)];
}

/**
 * What to play for a weapon attack: `{ form, family, kind, animation[], back[], swoosh, impact, color }`, or null.
 * `animation` and `back` are candidates (the first one Sequencer knows is played).
 */
export function chooseStrike(s) {
  const found = weaponRecipe(s);
  if ( !found ) return null;
  const { form, family, recipe, fire, heavy } = found;
  const extra = extraDamage(s.damageTypes);
  const color = (extra && DAMAGE_COLORS[extra]) ? DAMAGE_COLORS[extra] : "white";
  const props = new Set(s.properties ?? []);
  const twoHanded = heavy || props.has("hvy") || props.has("two") || (s.attackMode === "twoHanded");
  const vars = { color, element: ELEMENTS[extra] ?? "physical", hands: twoHanded ? "two_handed" : "one_handed" };
  const names = [...((extra === "fire") && fire ? [fire] : []), ...recipe.animation];
  const returning = (form === "thrown") && props.has("ret") && recipe.back;
  const swooshKey = SWOOSH_BY_DAMAGE[extra] ?? recipe.sound ?? (twoHanded ? "heavy" : "light");
  return {
    form, family, kind: recipe.kind, color,
    animation: expand(names, vars),
    back: returning ? expand(recipe.back, vars) : [],
    swoosh: SOUNDS[swooshKey] ?? SOUNDS.light,
    impact: STRIKE_IMPACTS[physicalDamage(s.damageTypes)]
  };
}

/**
 * The sequence, target by target: `[{ token, hit, critical, shielded, delay }]`. `targets`: `{ token, hit, critical, reason }`
 * (Core's verdict, or computed against AC). A target with an unknown verdict (`hit` null) is played as hit without impact. Shield
 * (`reason` "reaction"): the blow stops on the shield, no impact on the creature.
 */
export function strikeTimeline(targets=[]) {
  return targets.map((t, i) => ({
    token: t.token, hit: t.hit !== false, critical: !!t.critical && (t.hit === true),
    impact: t.hit === true, shielded: (t.hit === false) && (t.reason === "reaction"), delay: i * TIMING.between
  }));
}

/** The moment of impact in the animation, according to the form played. */
export function hitDelay(kind) {
  return { swing: TIMING.swingHit, shot: TIMING.shotHit, onTarget: TIMING.onTargetHit }[kind] ?? TIMING.swingHit;
}

/** Scale of a critical (D6, default kept: bigger, impact doubled). */
export const CRITICAL_SCALE = TIMING.criticalScale;

/**
 * The dnd5e messages whose activity is read: usage card and attack roll. The others are never queried —
 * `getAssociatedActivity()` on a dnd5e 6.1 combat turn card (type `turn`) throws "Receiver must be an instance of class
 * ChatMessage5e": without an item, `getAssociatedItem` reads `getOriginatingMessage()`, which returns `system.origin`, here
 * `{ combat, combatant }` and not a message (dnd5e.mjs, ChatMessage5e#getAssociatedItem and TurnMessageData).
 */
export function carriesActivity(message) {
  return ["usage", "attack"].includes(message?.type);
}

/** Hit, miss, critical against the AC noted on the message (dnd5e 6: `system.targets[].ac`). */
export function judgeAgainstAc(roll, targets=[]) {
  return targets.map(t => {
    if ( roll?.isFumble ) return { ...t, hit: false, critical: false, reason: "fumble" };
    if ( roll?.isCritical ) return { ...t, hit: true, critical: true, reason: "critical" };
    if ( !Number.isFinite(t.ac) || !Number.isFinite(roll?.total) ) return { ...t, hit: null, critical: false, reason: null };
    const hit = roll.total >= t.ac;
    return { ...t, hit, critical: false, reason: hit ? "hit" : "miss" };
  });
}

/* -------------------------------------------- */
/*  Lot 2: targeted spells and heals              */
/* -------------------------------------------- */

/** A table key as a normalized key (no hyphens: core/aa.mjs `normalize`). */
const norm = k => k.replace(/[^a-z0-9]/g, "");
/** The exception spells and features (lots 2 and 3), by normalized key. */
const SPELLS_BY_KEY = Object.fromEntries([...Object.entries(SPELLS), ...Object.entries(FEATURES)].map(([k, v]) => [norm(k), v]));

/**
 * The form of a spell or of a heal / save / damage activity: "shot", "onTarget", "heal", or null (weapon attack: lot 1;
 * activity with no target and no damage: nothing). `s.activityType`: "attack", "save", "heal", "damage", "utility"…
 */
export function spellForm(s) {
  if ( s.activityType === "heal" ) return "heal";
  // dnd5e 6 teleport activity (Misty Step, Dimension Door…).
  if ( s.activityType === "teleport" ) return "teleport";
  // Lot 3: utility — an exception by identifier (feature, spell), otherwise a spell only (never a base action or an object).
  // Weapon enchantment, transformation, check (Maze): like a utility.
  if ( ["enchant", "transform", "check"].includes(s.activityType) ) return spellForm({ ...s, activityType: "utility" });
  if ( s.activityType === "utility" ) {
    const own = s.own ?? (s.keys ?? []).map(k => SPELLS_BY_KEY[k]).find(Boolean);
    if ( own ) return own.kind;
    return (s.itemType === "spell") ? "utility" : null;
  }
  if ( s.activityType === "attack" ) {
    // A recipe given by another module (lot 4, per-item choices) plays as given, even on a weapon attack.
    if ( s.own?.kind ) return s.own.kind;
    // A "weapon-like" attack that carries a spell exception (lot 4: Radiant darts → Guiding Bolt) plays like the spell.
    const spellLike = (s.keys ?? []).map(k => SPELLS_BY_KEY[k]).find(Boolean);
    if ( spellLike && isWeaponAttack(s) && (s.itemType !== "weapon") ) return spellLike.kind;
    if ( isWeaponAttack(s) ) return null;
    return (s.attackType === "melee") ? "onTarget" : "shot";
  }
  if ( ["save", "damage"].includes(s.activityType) ) return "onTarget";
  return null;
}

/**
 * What to play for a spell (or an object's heal, save or damage activity): `{ family, kind, color, animation[], cast[], castSound,
 * sound, impact, saveScale }`, or null.
 */
export function chooseSpell(s) {
  const form = spellForm(s);
  if ( !form ) return null;
  const keys = s.keys ?? [];
  const key = s.own ? (s.ownKey ?? "registered") : keys.find(k => SPELLS_BY_KEY[k]);
  // A recipe given by another module (lot 4), otherwise an exception; a teleport without an exception takes Misty Step.
  const own = s.own ?? (key ? SPELLS_BY_KEY[key] : ((form === "teleport") ? FEATURES["misty-step"] : null));
  const type = extraDamage(s.damageTypes) ?? (s.damageTypes ?? [])[0] ?? null;
  const school = SCHOOLS[s.school] ?? null;
  // Utility without an exception: the rune of its school on an ally or self (otherwise the boon), the curse on an enemy.
  let util = (!own && (form === "utility")) ? ((s.affects === "enemy") ? UTILITY.bane : UTILITY.boon) : null;
  if ( (util === UTILITY.boon) && school ) util = { ...UTILITY.boon, animation: [schoolRune(school)], color: school.color };
  const kind = own?.kind ?? util?.kind ?? form;
  const color = own?.color ?? util?.color ?? ((kind === "heal") ? HEAL.color : (DAMAGE_COLORS[type] ?? "white"));
  const vars = { color, element: ELEMENTS[type] ?? "physical" };
  let animation;
  if ( own ) animation = own.animation;
  else if ( util ) animation = util.animation;
  else if ( kind === "heal" ) animation = HEAL.animation;
  else if ( kind === "shot" ) animation = SPELL_PROJECTILES[type] ?? SPELL_PROJECTILES.none;
  else animation = [];   // on the target, without exception: the damage type's impact is enough
  const castKey = (kind === "heal") ? "heal" : (SPELL_CASTS[type] ? type : "none");
  // Casting on the caster for every spell: played as soon as it is cast, while the dice roll (user decision, 2026-11-07).
  // Without a damage type, the casting is the circle of the spell's school (if it has one).
  const schoolCast = (!type && school && (kind !== "heal")) ? [schoolSign(school)] : null;
  const cast = own?.noCast ? [] : (own?.cast ?? schoolCast ?? SPELL_CASTS[castKey].animation);
  // Without a damage type (Hold Person…): a neutral magic impact on the target.
  const impactOf = IMPACTS[type] ?? (school ? { animation: schoolRune(school), scale: 1.3, sound: SPELL_SOUNDS.magical }
    : { animation: "jb2a.impact.011.blue", scale: 0.9, sound: SPELL_SOUNDS.magical });
  // No impact for a heal, a utility, a teleport, or an exception without damage (its animation is enough).
  const noImpact = (own?.impact === false) || ["heal", "teleport"].includes(kind) || util || (form === "utility") || (own && !type);
  const impact = (noImpact || !impactOf) ? null
    : { animation: [impactOf.animation], scale: impactOf.scale ?? 1.2, tint: impactOf.tint ?? null, sound: impactOf.sound ?? SPELL_SOUNDS.magical };
  return {
    form, family: key ? `spell:${key}` : util ? `utility:${(util === UTILITY.bane) ? "bane" : "boon"}` : `${kind}:${type ?? "none"}`,
    kind, color,
    animation: expand(animation, vars), cast: expand(cast, vars),
    castSound: own?.noCast ? null : (own?.castSound ?? SPELL_CASTS[castKey].sound),
    sound: own?.sound ?? util?.sound ?? ((kind === "heal") ? HEAL.sound : (kind === "shot") ? SPELL_SOUNDS.projectile : null),
    arrive: own?.arrive ? expand(own.arrive, vars) : [], arriveSound: own?.arriveSound ?? null,
    impact,
    // Per-item choices (core/items.mjs): the sound's volume, a size factor, and "on the caster only".
    volume: Number.isFinite(own?.volume) ? own.volume : null, scale: Number.isFinite(own?.scale) ? own.scale : 1, self: !!own?.self
  };
}

/** Weapon attack (lot 1) or spell (lot 2): `{ ...choice, action: "weapon" | "spell" }`, or null. */
export function chooseAction(s) {
  // A complete recipe given by another module (lot 4): rendered as a spell, whatever the activity.
  if ( s.own ) {
    const spell = chooseSpell({ ...s, activityType: (s.activityType === "attack") ? "attack" : (s.activityType ?? "utility") });
    if ( spell ) return { ...spell, kind: s.own.kind, action: "spell" };
  }
  const spellLike = (s.itemType !== "weapon") && (s.keys ?? []).some(k => SPELLS_BY_KEY[k]);
  if ( ((s.activityType === "attack") || !s.activityType) && !spellLike ) {
    const weapon = chooseStrike(s);
    if ( weapon ) return { ...weapon, action: "weapon" };
  }
  const spell = chooseSpell(s);
  return spell ? { ...spell, action: "spell" } : null;
}

/**
 * The sequence of a spell, target by target and projectile by projectile: `[{ token, hit, critical, impact, saved, delay }]`.
 * `targets`: `{ token, hit, critical, reason, save, times }` — `hit` null without an attack roll; `save`: `{ success }` or null;
 * `times`: number of projectiles (Magic Missile: distributed by DAS · Core).
 */
export function spellTimeline(targets=[]) {
  const out = [];
  let delay = 0;
  for ( const t of targets ) {
    const times = Math.max(1, Number.isInteger(t.times) ? t.times : 1);
    for ( let i = 0; i < times; i++ ) {
      const hit = t.hit !== false;
      out.push({ token: t.token, hit, critical: !!t.critical && (t.hit === true), impact: hit, saved: t.save?.success === true,
        shielded: (t.hit === false) && (t.reason === "reaction"), delay });
      delay += (times > 1) ? DART_GAP : TIMING.between;
    }
  }
  return out;
}

/** Settings of an impact on a successful save (D8). */
export const SAVED_IMPACT = SAVED;

/* DAS · Core: when to play a resolution (hook `dnd5e-combat.resolution`). */
const AWAITING = new Set(["awaitingAttack", "awaitingReaction"]);

/** The moment to play a resolution, or null: "attack" (verdict known), "effect" (saves rolled, damage or heal thrown). */
export function resolutionMoment(resolution, event) {
  if ( !resolution?.plan || ["undone"].includes(resolution.step) ) return null;
  if ( resolution.plan.attack ) {
    if ( !resolution.attack || AWAITING.has(resolution.step) ) return null;
    return ["attackRolled", "reactionResolved", "opened"].includes(event?.type) ? "attack" : null;
  }
  const affected = (resolution.targets ?? []).filter(t => !t.unaffected);
  if ( !affected.length ) return null;
  if ( resolution.plan.save ) return affected.every(t => t.save) ? "effect" : null;
  if ( (resolution.plan.darts > 0) && !resolution.allocated ) return null;
  return ["damageRolled", "applied"].includes(event?.type) || (resolution.step === "done") ? "effect" : null;
}

/* -------------------------------------------- */
/*  Lot 3: damage added to a weapon's roll        */
/* -------------------------------------------- */

/** What to play for a DAS · Core rider (`sneak`…): `{ animation[], scale, sound }`, or null. */
export function chooseRider(key) {
  const rider = RIDERS[key];
  if ( !rider ) return null;
  return { animation: expand(rider.animation, { color: rider.color }), scale: rider.scale ?? 1.2, sound: rider.sound };
}

/**
 * A smite's own rendering (when neither BLFX nor AA plays it): `{ animation[], scale, sound }`, or null. By identifier (`SMITES`),
 * otherwise the impact of its damage type (`damageTypes` of the smite's object).
 */
export function chooseSmite(keys=[], damageTypes=[]) {
  const key = keys.find(k => Object.keys(SMITES).some(id => norm(id) === k));
  const own = key ? Object.entries(SMITES).find(([id]) => norm(id) === key)[1] : null;
  if ( own?.animation ) return { animation: expand(own.animation, { color: own.color }), scale: 1.4, sound: own.sound };
  const type = own?.damage ?? extraDamage(damageTypes) ?? damageTypes[0] ?? null;
  const impact = IMPACTS[type];
  if ( !impact ) return null;
  return { animation: [impact.animation], scale: (impact.scale ?? 1.2) * 1.2, tint: impact.tint ?? null, sound: impact.sound };
}

/* -------------------------------------------- */
/*  Lot 4: "plays like" and given recipes         */
/* -------------------------------------------- */

/**
 * Applies the exceptions by identifier: `{ keys, own, ownKey }`. `extra`: the tables registered by other modules,
 * `{ identifier: "English key" | { like } | recipe }`, taking priority over `ALIASES`. A "plays like" puts its English key
 * (normalized) first; a recipe becomes `own`.
 * @param {string[]} keys      normalized keys of the object
 * @param {object} [extra]
 */
export function applyAliases(keys=[], extra={}) {
  const table = { ...Object.fromEntries(Object.entries(ALIASES).map(([k, v]) => [norm(k), v])),
    ...Object.fromEntries(Object.entries(extra ?? {}).map(([k, v]) => [norm(k), v])) };
  const hit = keys.find(k => table[k] !== undefined);
  if ( !hit ) return { keys, own: null, ownKey: null };
  const entry = table[hit];
  const like = (typeof entry === "string") ? entry : entry?.like;
  if ( like ) return { keys: [norm(like), ...keys], own: null, ownKey: null };
  return { keys, own: entry, ownKey: hit };
}

/** The errors of a registered `strikes` table (empty if it is fine). */
export function checkStrikes(strikes) {
  const errors = [];
  if ( strikes === undefined ) return errors;
  if ( !strikes || (typeof strikes !== "object") ) return ["strikes: { identifier: like | recipe } expected"];
  for ( const [id, v] of Object.entries(strikes) ) {
    if ( typeof v === "string" ) continue;
    if ( typeof v?.like === "string" ) continue;
    if ( !RECIPE_KINDS.includes(v?.kind) ) { errors.push(`strikes.${id}.kind: one of ${RECIPE_KINDS.join(", ")}`); continue; }
    if ( !Array.isArray(v.animation) || !v.animation.length || v.animation.some(n => !/^jb2a\./.test(n)) ) {
      errors.push(`strikes.${id}.animation: a list of jb2a.* names`);
    }
    for ( const f of ["sound", "castSound", "arriveSound"] ) if ( (v[f] !== undefined) && !/^psfx\./.test(v[f]) ) errors.push(`strikes.${id}.${f}: a psfx.* name`);
  }
  return errors;
}
