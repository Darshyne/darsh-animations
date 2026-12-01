/**
 * Per-item animation choices (« Homebrew ++ animations », journal §34): what a GM chose for one object, keyed on its dnd5e identifier,
 * as another module (DAS · Homebrew, a pack) hands it over through `register(source, { items })`. Pure functions: validation, and the
 * expansion into the tables this module already reads (identifier aliases, silenced identifiers, `strikes` recipes).
 *
 * A choice is exactly one of:
 *   { as: "<identifier or English key>" }  plays as that object: its strike recipe, area, wall, consumable look, summon art
 *                                           (an alias of identifiers, applied everywhere this module looks an identifier up)
 *   { none: true }                         nothing at all for this object (BLFX's own Auto-Rec excepted: it does not ask us)
 *   { play: { kind, animation, sound?, volume?, scale?, color? } }
 *                                           a recipe: a projectile ("shot"), an effect on the target ("onTarget"), a heal ("heal"),
 *                                           a burst on the caster ("self"); `animation` and `sound` are Sequencer database names
 *                                           (any installed library) or file paths
 * and may add `bearer: { animation, sound?, volume?, scale? }`: what plays on the creature that carries the object's effect when DAS ·
 * Core deals that effect's damage to it later (Booming Blade moving, a lingering burn). `as` and `play` may carry `bearer` too.
 *
 * No reference to `game`, `canvas`, `Hooks`, `CONFIG`, `foundry` here.
 */

/** The recipe kinds a `play` choice may take (core/strikes.mjs RECIPE_KINDS, plus "self": on the caster only). */
export const PLAY_KINDS = Object.freeze(["shot", "onTarget", "heal", "self"]);

const MEDIA = /\.(webm|webp|png|gif|jpg|jpeg|mp4|ogg|oga|mp3|wav|flac|m4a|opus)$/i;
const DATABASE = /^[\w-]+(\.[\w-]+)+$/;
const IDENTIFIER = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A Sequencer database name or a media file path. */
export const isMedia = v => (typeof v === "string") && !!v && (MEDIA.test(v) || DATABASE.test(v));
/** A media file path (not a database name). */
export const isFilePath = v => (typeof v === "string") && MEDIA.test(v);

const isObject = v => (typeof v === "object") && (v !== null) && !Array.isArray(v);

/** Errors of one visual part (`play` or `bearer`), at `at`. */
function checkPart(part, at, { kind=true }={}) {
  const errors = [];
  if ( !isObject(part) ) return [`${at}: object expected`];
  if ( kind && !PLAY_KINDS.includes(part.kind) ) errors.push(`${at}.kind: one of ${PLAY_KINDS.join(", ")}`);
  if ( !isMedia(part.animation) ) errors.push(`${at}.animation: a Sequencer name or a media file path`);
  if ( (part.sound !== undefined) && (part.sound !== null) && !isMedia(part.sound) ) errors.push(`${at}.sound: a Sequencer name or an audio file path`);
  if ( (part.volume !== undefined) && !(Number.isFinite(part.volume) && (part.volume >= 0) && (part.volume <= 1)) ) errors.push(`${at}.volume: 0 to 1`);
  if ( (part.scale !== undefined) && !(Number.isFinite(part.scale) && (part.scale >= 0.1) && (part.scale <= 5)) ) errors.push(`${at}.scale: 0.1 to 5`);
  if ( (part.color !== undefined) && (typeof part.color !== "string") ) errors.push(`${at}.color: text expected`);
  return errors;
}

/** Errors of one choice (empty when it is good). */
export function checkChoice(choice, at="choice") {
  if ( !isObject(choice) ) return [`${at}: object expected`];
  const modes = ["as", "none", "play"].filter(k => (choice[k] !== undefined) && (choice[k] !== false));
  if ( modes.length !== 1 ) return [`${at}: exactly one of as, none, play`];
  const errors = [];
  if ( modes[0] === "as" && !((typeof choice.as === "string") && /^[a-z0-9][a-z0-9 '-]*$/i.test(choice.as)) ) errors.push(`${at}.as: an identifier or English name`);
  if ( modes[0] === "none" && (choice.none !== true) ) errors.push(`${at}.none: true expected`);
  if ( modes[0] === "play" ) errors.push(...checkPart(choice.play, `${at}.play`));
  if ( choice.bearer !== undefined ) {
    if ( choice.none ) errors.push(`${at}.bearer: not with none`);
    else errors.push(...checkPart(choice.bearer, `${at}.bearer`, { kind: false }));
  }
  const unknown = Object.keys(choice).filter(k => !["as", "none", "play", "bearer"].includes(k));
  if ( unknown.length ) errors.push(`${at}: unknown key(s) ${unknown.join(", ")}`);
  return errors;
}

/**
 * Checks a table of choices: `{ table, errors }`, the bad ones left out (and said). Keys are dnd5e identifiers.
 * @param {object} items  `{ identifier: choice }`
 */
export function checkItems(items) {
  const table = {};
  const errors = [];
  if ( items === undefined ) return { table, errors };
  if ( !isObject(items) ) return { table, errors: ["items: { identifier: choice } expected"] };
  for ( const [id, choice] of Object.entries(items) ) {
    if ( !IDENTIFIER.test(id) ) { errors.push(`items.${id}: a dnd5e identifier (kebab-case) expected`); continue; }
    const bad = checkChoice(choice, `items.${id}`);
    if ( bad.length ) errors.push(...bad);
    else table[id] = structuredClone(choice);
  }
  return { table, errors };
}

/** A `play` part as a strike recipe (core/strikes.mjs `chooseSpell` reads `own`): kind "self" plays on the caster as an effect. */
export function recipeOf(play) {
  const recipe = { kind: (play.kind === "self") ? "onTarget" : play.kind, animation: [play.animation], impact: false, noCast: true };
  if ( play.sound ) recipe.sound = play.sound;
  if ( play.color ) recipe.color = play.color;
  if ( play.volume !== undefined ) recipe.volume = play.volume;
  if ( play.scale !== undefined ) recipe.scale = play.scale;
  if ( play.kind === "self" ) recipe.self = true;
  return recipe;
}

/**
 * The tables this module reads, from checked choices: `aliases` (identifier → identifier or English key), `none` (identifiers),
 * `strikes` (identifier → recipe, core/strikes.mjs), `bearer` (identifier → visual part).
 */
export function expandItems(table={}) {
  const out = { aliases: {}, none: [], strikes: {}, bearer: {} };
  for ( const [id, c] of Object.entries(table) ) {
    if ( c.none ) out.none.push(id);
    else if ( c.as ) out.aliases[id] = c.as;
    else if ( c.play ) out.strikes[id] = recipeOf(c.play);
    if ( c.bearer ) out.bearer[id] = structuredClone(c.bearer);
  }
  return out;
}

/**
 * The identifier an object plays as: its own, or where its aliases lead (several hops, a loop stops where it closes). An alias that
 * leads to an English key (not an identifier) ends there.
 * @param {string} identifier
 * @param {object} aliases  `{ identifier: identifier }`
 * @returns {string[]} the chain, own identifier first (`["my-fire-bolt", "fire-bolt"]`)
 */
export function aliasChain(identifier, aliases={}) {
  const chain = [];
  let id = identifier;
  while ( id && !chain.includes(id) && (chain.length < 6) ) {
    chain.push(id);
    id = aliases[id];
  }
  return chain;
}

/** The first identifier of the chain that a table knows, or the object's own. */
export function resolveIn(identifier, aliases, table) {
  const chain = aliasChain(identifier, aliases);
  return chain.find(id => table && Object.hasOwn(table, id)) ?? identifier;
}

/**
 * The models a GM can pick « same as… » from (Homebrew's animation panel): every object this module has a look of its own for —
 * targeted spells and features, weapons, areas, walls — with its candidate names (the first one Sequencer knows is played; the
 * runtime keeps only the models one of whose names is installed). `key` is what `{ as }` takes.
 * @param {{ spells: object, features: object, weapons: object, areas: object, walls: object }} tables
 * @returns {{ key: string, group: string, kind: string|null, candidates: string[] }[]}
 */
export function models({ spells={}, features={}, weapons={}, areas={}, walls={} }={}) {
  const out = [];
  const seen = new Set();
  const add = (key, group, kind, candidates) => {
    if ( seen.has(key) || !candidates.length ) return;
    seen.add(key);
    out.push({ key, group, kind, candidates: candidates.filter(c => typeof c === "string" && !c.includes("{")) });
  };
  for ( const [key, r] of Object.entries(spells) ) add(key, "spell", r.kind, r.animation ?? []);
  for ( const [key, r] of Object.entries(features) ) add(key, "feature", r.kind, r.animation ?? []);
  for ( const [key, w] of Object.entries(weapons) ) {
    const form = w.melee ? "melee" : (w.ranged ? "ranged" : "thrown");
    add(key, "weapon", form, (w.melee ?? w.ranged ?? w.thrown)?.animation ?? []);
  }
  for ( const [key, a] of Object.entries(areas) ) add(key, "area", "area", [a.circle, a.cone, a.line, a.square].filter(Boolean));
  for ( const [key, w] of Object.entries(walls) ) {
    const names = [...Object.values(w.animations ?? {}), w.ring?.animation ?? w.ring, w.tile?.animation ?? w.tile].filter(n => typeof n === "string");
    add(key, "wall", "wall", names);
  }
  return out.filter(m => m.candidates.length);
}

/** Words of a search (lower case, accents removed), and does a text hold them all? */
export function searchWords(query) {
  return String(query ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[\s._-]+/).filter(Boolean);
}
export function matchesAll(text, words) {
  const t = String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return words.every(w => t.includes(w));
}
