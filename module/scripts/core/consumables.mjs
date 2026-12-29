/**
 * Choosing a consumable's effect (data/consumables.mjs): pure, testable outside the game.
 */

/** The order of renderers (user decisions, 2026-10-13 then 2026-10-18): BLFX > JB2A + PSFX > Token Magic FX > standalone. */
export const ORDER = Object.freeze(["blfx", "jb2a", "tokenmagic", "native"]);

/** Drinks among food: water and pints (beer, wine, mead…). */
const DRINKS = /(^|-)(water|pint|wine|beer|ale|mead|tea|milk)(-|$)/;

/**
 * A summarized item: `{ type, subtype, identifier, activities: [{ type, damageTypes, healingTypes }] }` (dnd5e item type,
 * `system.type.value`, `system.identifier`, and for each activity its type, damage types and healing types).
 * Returns `{ kind, color, mood, damage, signature }`, or null: not a consumable we animate.
 * @param {object} item
 * @param {{ kinds: object, byIdentifier: object }} data   data/consumables.mjs KINDS, BY_IDENTIFIER
 */
export function classify(item, { kinds, byIdentifier }) {
  if ( item?.type !== "consumable" ) return null;
  const known = byIdentifier[item.identifier] ?? {};
  const kind = known.kind ?? genericKind(item);
  if ( !kind || !kinds[kind] ) return null;
  return { kind, color: known.color ?? kinds[kind].color, mood: known.mood ?? kinds[kind].mood, damage: known.damage ?? null,
    signature: known.signature ?? null };
}

/** The kind of a consumable without its own entry, from its subtype and its activities. */
function genericKind({ subtype, identifier="", activities=[] }) {
  switch ( subtype ) {
    case "scroll": return "scroll";
    case "poison": return "poison";
    case "food": return DRINKS.test(identifier) ? "drink" : "food";
    case "potion": {
      if ( activities.some(a => (a.type === "heal") && (a.healingTypes ?? []).length) ) return "heal";
      // A potion that only does poison (Basic Poison, Potion of Poison) poisons whoever drinks it.
      const damage = activities.flatMap(a => a.damageTypes ?? []);
      if ( damage.length && damage.every(t => t === "poison") ) return "poison";
      return "potion";
    }
    default: return null;   // ammunition, trinkets (lanterns, rope, torches…), wands: others take care of them
  }
}

/**
 * The renderer to use. In "auto", the first available in the order; a requested but absent renderer falls back to the next one in
 * the order; the standalone renderer is always there. "none": nothing.
 * @param {string} setting            "auto" | "blfx" | "jb2a" | "tokenmagic" | "native" | "none"
 * @param {{ blfx?: boolean, jb2a?: boolean, tokenmagic?: boolean }} available
 */
export function pickBackend(setting, available={}) {
  if ( setting === "none" ) return null;
  const from = Math.max(0, ORDER.indexOf(setting));
  return ORDER.slice(from).find(b => (b === "native") || available[b]) ?? "native";
}

/** Replaces `{color}` and `{damage}` in an animation name (BLFX, or JB2A with the color variant). */
export function fill(name, { color, damage }={}) {
  return String(name).replaceAll("{color}", color ?? "").replaceAll("{damage}", damage ?? "");
}

/**
 * A Token Magic FX pulse: an unsynchronized `cosOscillation` starts at `val1`, reaches `val2` mid-loop and comes back
 * (fx/Anime.js, `Anime.oscillation`). `syncShift` must be given: without it the value becomes NaN. Types without `loopDuration`
 * (`move`) never finish their loops, so never `autoDestroy`.
 */
const PULSE = Object.freeze({ active: true, loopDuration: 1400, animType: "cosOscillation", syncShift: 0, val1: 0 });

/**
 * The Token Magic FX filters of a recipe (data/consumables.mjs TOKENMAGIC_RECIPES) for a color (number 0xRRGGBB).
 * Each filter carries `filterId` (to find it again) and `autoDestroy`: Token Magic removes it itself after its loops
 * (fx/Anime.js, `autoDisableCheck`), on the client that added it.
 */
export function tokenMagicFilters(recipe, color, filterId, signature=null) {
  const filters = [];
  const glow = recipe?.glow;
  if ( glow ) filters.push({
    filterType: "glow", filterId, autoDestroy: true, outerStrength: 0, innerStrength: 0, color, quality: 0.5, padding: 10,
    animated: { outerStrength: { ...PULSE, val2: glow.strength ?? 5, loops: glow.loops ?? 2 } }
  });
  if ( recipe?.bloom ) filters.push({
    filterType: "xbloom", filterId, autoDestroy: true, threshold: 0.35, bloomScale: 0, brightness: 1, blur: 0.1, padding: 10,
    quality: 15, blendMode: 0,
    animated: { bloomScale: { ...PULSE, val2: 1.5, loops: glow?.loops ?? 1 } }
  });
  if ( recipe?.wave ) filters.push({
    filterType: "shockwave", filterId, autoDestroy: true, time: 0, amplitude: 6, wavelength: 70, radius: 300, brightness: 1.3,
    speed: 25, padding: 0,
    // A single wave, from 0 to 2 over the loop (half oscillation: monotonic).
    animated: { time: { active: true, loopDuration: 1200, animType: "halfCosOscillation", syncShift: 0, val1: 0, val2: 2, loops: 1 } }
  });
  // Signature (data/consumables.mjs SIGNATURES): one more filter, over the same duration as the glow.
  const loops = glow?.loops ?? 1;
  if ( signature?.fade !== undefined ) filters.push({
    filterType: "adjustment", filterId, autoDestroy: true, alpha: 1,
    animated: { alpha: { ...PULSE, val1: 1, val2: signature.fade, loops } }
  });
  if ( signature?.blur !== undefined ) filters.push({
    filterType: "blur", filterId, autoDestroy: true, blur: 0, quality: 4, padding: 10,
    animated: { blur: { ...PULSE, val2: signature.blur, loops } }
  });
  if ( signature?.scale !== undefined ) filters.push({
    filterType: "transform", filterId, autoDestroy: true, scaleX: 1, scaleY: 1,
    animated: {
      scaleX: { ...PULSE, val1: 1, val2: signature.scale, loops },
      scaleY: { ...PULSE, val1: 1, val2: signature.scale, loops }
    }
  });
  return filters;
}

/** Duration of the longest animation in a list of filters, in ms (loops × loop duration). */
export function filtersDuration(filters) {
  return Math.max(0, ...filters.flatMap(f => Object.values(f.animated ?? {}).map(a => (a.loopDuration ?? 0) * (a.loops ?? 1))));
}
