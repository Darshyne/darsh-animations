/**
 * Les tables d'animations d'autres modules (créatures d'une campagne, options d'un supplément), en fonctions pures : leur
 * validation et leur fusion avec la table livrée (data/animations.mjs). Le registre vivant est dans runtime/registry.mjs.
 *
 * Une table enregistrée a la forme de la table livrée :
 *   { animations: { identifiant: [animation…] }, without?: { identifiant: raison }, sources?: [id de compendium…],
 *     strikes?: { identifiant: "clé anglaise" | { like } | recette } }
 * `strikes` (SPEC §21, lot 4) sert au rendu propre JB2A + PSFX (sans BLFX) : « joue comme » une arme, une attaque naturelle, un sort
 * connus, ou une recette (core/strikes.mjs, `checkStrikes`).
 *
 * Aucune référence à `game`, `canvas`, `Hooks`, `CONFIG`, `foundry` ici.
 */

import { TEMPLATES, TRIGGERS } from "./blfx.mjs";
import { checkStrikes } from "./strikes.mjs";
import { checkItems, expandItems } from "./items.mjs";

/** Les types d'activité dnd5e 6 qu'une animation peut viser. */
export const ACTIVITY_TYPES = Object.freeze(["attack", "cast", "check", "damage", "enchant", "forward", "heal", "save", "summon",
  "transform", "utility"]);

/** Les erreurs de forme d'une animation (sans le catalogue BLFX, que seuls les tests du dépôt lisent). */
export function checkAnimation(a, at="") {
  const errors = [];
  if ( !a || (typeof a !== "object") ) return [`${at}: object expected`];
  if ( !(a.trigger in TRIGGERS) ) errors.push(`${at}.trigger: expected one of ${Object.keys(TRIGGERS).join(", ")}`);
  if ( a.activity && !ACTIVITY_TYPES.includes(a.activity) ) errors.push(`${at}.activity: expected one of ${ACTIVITY_TYPES.join(", ")}`);
  if ( ("activityId" in a) && !/^[a-zA-Z0-9]{16}$/.test(String(a.activityId)) ) errors.push(`${at}.activityId: a 16-character activity id`);
  if ( !!a.alias === !!a.template ) errors.push(`${at}: alias OR template (exactly one)`);
  if ( a.alias && !/^[a-z]+\.[\w-]+$/.test(a.alias) ) errors.push(`${at}.alias: expected "type.key"`);
  if ( a.template && !(a.template in TEMPLATES) ) errors.push(`${at}.template: expected one of ${Object.keys(TEMPLATES).join(", ")}`);
  if ( a.params && ((typeof a.params !== "object") || Object.keys(a.params).some(k => !/^[A-Z_]+\d$/.test(k))) ) {
    errors.push(`${at}.params: template constants expected (ANIMATION1, SOUND3…)`);
  }
  return errors;
}

/**
 * Valide une table enregistrée. Les animations fausses sont écartées, le reste est gardé.
 * @returns {{ table: {animations: object, without: object, sources: string[]}, errors: string[] }}
 */
export function checkRegistration(data) {
  const errors = [];
  const table = { animations: {}, without: {}, sources: [], strikes: {}, items: {}, aliases: {}, none: [], bearer: {} };
  if ( !data || (typeof data !== "object") ) return { table, errors: ["{ animations, without?, sources?, strikes?, items? } expected"] };
  // Per-item choices (core/items.mjs): kept as given, and expanded into aliases, silenced identifiers, recipes and bearer parts.
  const items = checkItems(data.items);
  errors.push(...items.errors);
  table.items = items.table;
  Object.assign(table, expandItems(items.table));
  const strikeErrors = checkStrikes(data.strikes);
  if ( strikeErrors.length ) errors.push(...strikeErrors);
  else table.strikes = { ...(data.strikes ?? {}), ...table.strikes };
  for ( const [id, list] of Object.entries(data.animations ?? {}) ) {
    if ( !Array.isArray(list) ) { errors.push(`${id}: list of animations expected`); continue; }
    const bad = list.flatMap((a, i) => checkAnimation(a, `${id}[${i}]`));
    if ( bad.length ) errors.push(...bad);
    else table.animations[id] = list;
  }
  for ( const [id, why] of Object.entries(data.without ?? {}) ) {
    if ( typeof why === "string" ) table.without[id] = why;
    else errors.push(`without.${id}: a reason (text) expected`);
  }
  for ( const id of data.sources ?? [] ) {
    if ( (typeof id === "string") && /^[\w-]+\.[\w-]+$/.test(id) ) table.sources.push(id);
    else errors.push(`sources: "module.pack" expected (${id})`);
  }
  return { table, errors };
}

/**
 * La table livrée et les tables enregistrées, fusionnées dans l'ordre d'enregistrement : une table enregistrée remplace
 * l'entrée livrée de même identifiant.
 * @param {{animations: object, without: object, sources: string[]}} base
 * @param {Iterable<{animations: object, without: object, sources: string[]}>} tables
 */
export function combine(base, tables) {
  const out = { animations: { ...base.animations }, without: { ...base.without }, sources: [...base.sources], strikes: { ...(base.strikes ?? {}) },
    items: {}, aliases: {}, none: new Set(), bearer: { ...(base.bearer ?? {}) } };
  for ( const t of tables ) {
    // A later table's choice for an identifier replaces an earlier one entirely (alias, silence, recipe).
    // (A bearer look already known — shipped, or from an earlier source — stays unless the new choice brings its own.)
    for ( const [id, choice] of Object.entries(t.items ?? {}) ) {
      delete out.aliases[id]; delete out.strikes[id]; out.none.delete(id);
      if ( choice.bearer || choice.none ) delete out.bearer[id];
    }
    Object.assign(out.items, t.items ?? {});
    Object.assign(out.aliases, t.aliases ?? {});
    for ( const id of t.none ?? [] ) out.none.add(id);
    Object.assign(out.bearer, t.bearer ?? {});
    Object.assign(out.strikes, t.strikes ?? {});
    Object.assign(out.animations, t.animations);
    Object.assign(out.without, t.without);
    for ( const id of t.sources ) if ( !out.sources.includes(id) ) out.sources.push(id);
  }
  return out;
}
