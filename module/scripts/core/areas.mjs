/**
 * Area effects (SPEC §15) — what is decided without Foundry: which preset for an area, and will BLFX play it?
 */
import { slugify } from "./blfx.mjs";

/**
 * The Token Magic preset of an area: by spell identifier first, then by the first damage type that has one, then healing.
 * Returns `{ key, preset, tint, opacity }` or null.
 * @param {{ identifier?: string, damageTypes?: string[], healing?: boolean }} what
 * @param {{ byIdentifier: object, byDamage: object }} tables
 */
export function areaPreset({ identifier=null, damageTypes=[], healing=false }={}, { byIdentifier, byDamage }) {
  if ( identifier && byIdentifier[identifier] ) return { key: identifier, ...byIdentifier[identifier] };
  for ( const type of damageTypes ?? [] ) {
    if ( byDamage[type] ) return { key: type, ...byDamage[type] };
  }
  if ( healing && byDamage.healing ) return { key: "healing", ...byDamage.healing };
  return null;
}

/**
 * Will BLFX animate this item? Its key as BLFX computes it (`BlfxMacroExecutor.getBaseItem`): the base weapon, otherwise the
 * identifier if it is in its table, otherwise the name as a slug; a `blfx-…` identifier is always its own; and the custom
 * Auto-Rec (our entries, by identifier).
 * @param {object|null} map          BLFX's `ANIMATION_MAP` (scripts/animationMap.js), or null if it cannot be read
 * @param {{ type: string, name: string, identifier?: string, baseItem?: string }} item
 * @param {{ custom?: Set<string>|string[] }} [options]   identifiers of the custom Auto-Rec
 */
export function blfxKnows(map, { type, name, identifier=null, baseItem=null }, { custom=[] }={}) {
  if ( identifier?.startsWith("blfx-") ) return true;
  if ( identifier && [...custom].includes(identifier) ) return true;
  const table = map?.dnd5e?.[type];
  if ( !table ) return false;
  const valid = identifier && (identifier !== "new-item") && Object.hasOwn(table, identifier);
  const key = baseItem || (valid ? identifier : slugify(name));
  const entry = table[key];
  return !!entry && (typeof entry === "object") && (Object.keys(entry).length > 0);
}
