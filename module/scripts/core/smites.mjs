/**
 * SPEC §18: the smites DAS · Core adds to a weapon attack (Divine Smite, Searing Smite…). The engine adds their dice to the
 * weapon's damage roll and notes the smite on the damage card (`flags.dnd5e-combat.smite`): BLFX, which waits for a use of the
 * spell, only sees the weapon and never plays the spell's animation (GitHub issue darsh-animations #1). What is decided without
 * Foundry: the BLFX "after damage" animation for that smite.
 */
import { slugify } from "./blfx.mjs";

/** The BLFX trigger replayed: the damage roll's, where the smite happens. */
export const SMITE_TRIGGER = "afterDamage";

/**
 * The BLFX animation for the smite's object, returned as in its table (`{ macro, defaultParams }`), or null. Its key as BLFX
 * computes it: the identifier if it is in the table, otherwise the name as a slug.
 * @param {object|null} map  BLFX's `ANIMATION_MAP` (scripts/animationMap.js)
 * @param {{ type: string, name?: string, identifier?: string }} item
 */
export function smiteAnimation(map, { type, name="", identifier=null }={}) {
  const table = map?.dnd5e?.[type];
  if ( !table ) return null;
  const key = (identifier && Object.hasOwn(table, identifier)) ? identifier : slugify(name);
  const anim = table[key]?.[SMITE_TRIGGER];
  return (typeof anim?.macro === "function") ? anim : null;
}
