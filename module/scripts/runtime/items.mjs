/**
 * Per-item animation choices (journal §34), the runtime side: what another module (DAS · Homebrew) needs to offer a GM a simple
 * « Animation and sound » panel without knowing how this module plays anything.
 *
 * - `describe({ item, choice? })`: what would play for this object (or with this choice, not saved), in a few plain facts.
 * - `previewChoice({ item, choice?, source?, targets?, part? })`: plays it on the canvas, on this client only, without a roll.
 * - `catalogue({ query?, groups? })`: the « same as… » models whose look is installed here, labelled in the GM's language.
 * - `media({ query, type })`: Sequencer names of the installed libraries (animations or sounds), for the Advanced settings.
 * - `playBearer({ item, token })`: what plays on the creature that carries an object's effect when DAS · Core deals that effect's
 *   damage (Booming Blade's target moving); played by itself from DAS · Core's moment and marks (see `registerItems`).
 *
 * A choice is never written here: the module that owns it registers it (`register(source, { items })`, runtime/registry.mjs).
 */
import { MODULE_ID, jb2aActive, log } from "./shared.mjs";
import { FEEDBACK_HOOK, MOVES_WILLINGLY_HOOK, isEngineMark } from "../adapter/engine.mjs";
import { addSound, known } from "./sequencer.mjs";
import { blfxPlays } from "./blfxmap.mjs";
import { aaPlays } from "./aa.mjs";
import { register, unregister, bearer, identifiersOf, identifierIn, silenced } from "./registry.mjs";
import { playStrike, strikeSummary } from "./strikes.mjs";
import { wallTable } from "./walls.mjs";
import { chooseAction } from "../core/strikes.mjs";
import { areaPreset } from "../core/areas.mjs";
import { checkChoice, models, searchWords, matchesAll, isFilePath } from "../core/items.mjs";
import { SPELLS, FEATURES, WEAPONS } from "../data/strikes.mjs";
import * as JB2A from "../data/jb2a.mjs";

/** The source a choice under test is registered under, for the time of one call. */
const PREVIEW = `${MODULE_ID}:preview`;

const firstKnown = names => (names ?? []).find(known) ?? null;

async function itemOf(ref) {
  if ( !ref ) return null;
  if ( typeof ref !== "string" ) return ref;
  return fromUuid(ref).catch(() => null);
}

/** Runs `fn` as if `choice` were registered for this object (nothing kept). */
function withChoice(item, choice, fn) {
  const id = item?.system?.identifier;
  if ( !choice || !id ) return fn();
  const bad = checkChoice(choice);
  if ( bad.length ) return { error: bad.join("; ") };
  register(PREVIEW, { items: { [id]: choice } });
  try { return fn(); }
  finally { unregister(PREVIEW); }
}

/** The activity that shows the object best: an area, an attack or effect, then a utility. */
function mainActivity(item) {
  const acts = [...(item?.system?.activities ?? [])];
  return acts.find(a => a.target?.template?.type && (a.type !== "attack"))
    ?? acts.find(a => ["attack", "save", "heal", "damage"].includes(a.type))
    ?? acts.find(a => ["utility", "teleport", "enchant", "transform", "check", "summon"].includes(a.type)) ?? null;
}

const isArea = activity => !!activity?.target?.template?.type && (activity.type !== "attack");

/** The area look of an object (JB2A tables), by identifier or damage type. */
function areaLook(item, activity) {
  const acts = [activity, ...(item.system?.activities ?? [])].filter(Boolean);
  const damageTypes = [...new Set(acts.flatMap(a => (a.damage?.parts ?? []).flatMap(p => [...(p.types ?? [])])))];
  const healing = acts.some(a => a.type === "heal");
  const preset = areaPreset({ identifier: identifierIn(item, JB2A.AREAS_BY_IDENTIFIER), damageTypes, healing },
    { byIdentifier: JB2A.AREAS_BY_IDENTIFIER, byDamage: JB2A.AREAS_BY_DAMAGE });
  if ( !preset ) return null;
  return { key: preset.key, animation: firstKnown([preset.circle, preset.cone, preset.line, preset.square].filter(Boolean)),
    sound: known(preset.sound) ? preset.sound : null, tint: preset.tint ?? null };
}

function describeNow(item) {
  const activity = mainActivity(item);
  const playsAs = identifiersOf(item)[1] ?? null;
  const base = { identifier: item.system?.identifier ?? null, playsAs, bearer: bearer()[identifierIn(item, bearer())] ?? null };
  if ( silenced(item) ) return { ...base, by: "none" };
  if ( blfxPlays(item) ) return { ...base, by: "blfx" };
  if ( aaPlays(item, { activity, isTemplate: isArea(activity) }) ) return { ...base, by: "aa" };
  if ( wallTable()[identifierIn(item, wallTable())] ) return { ...base, by: "wall", key: identifierIn(item, wallTable()) };
  if ( isArea(activity) ) {
    const look = areaLook(item, activity);
    return look ? { ...base, by: "area", ...look } : { ...base, by: null };
  }
  if ( item.type === "consumable" ) return { ...base, by: "consumable" };
  if ( !jb2aActive() ) return { ...base, by: null, missing: "jb2a" };
  const c = chooseAction(strikeSummary(item, activity));
  if ( !c ) return { ...base, by: null };
  return { ...base, by: "jb2a", action: c.action, kind: c.kind, family: c.family,
    animation: firstKnown(c.animation) ?? firstKnown(c.cast) ?? firstKnown(c.impact?.animation),
    sound: [c.sound, c.swoosh, c.impact?.sound, c.castSound].find(known) ?? null };
}

/**
 * What would play for an object, with its choice in force or with `choice` (not saved): `{ by, … }` — `by` "none", "blfx", "aa",
 * "wall", "area", "consumable", "jb2a", or null (nothing installed plays it); `playsAs`: the identifier it plays as; `animation`,
 * `sound`: the names that would be played (JB2A path); `bearer`: what plays on the bearer of its effect.
 * @param {{ item: Item|string, choice?: object }} args
 */
export async function describe({ item, choice=null }={}) {
  const doc = await itemOf(item);
  if ( !doc ) return { error: `item not found: ${item}` };
  return withChoice(doc, choice, () => describeNow(doc));
}

/* -------------------------------------------- */
/*  Preview                                      */
/* -------------------------------------------- */

const tokenByRef = ref => {
  if ( !ref ) return null;
  if ( ref.document ) return ref;
  return canvas.scene?.tokens.find(t => (t.id === ref) || (t.name === ref) || (t.uuid === ref))?.object ?? null;
};

/** A token to play from: the one named, else the controlled one, else the object's owner on the scene, else the first token. */
function sourceFor(item, ref) {
  return tokenByRef(ref) ?? canvas.tokens?.controlled?.[0]
    ?? item?.actor?.getActiveTokens?.(false, false)?.find(t => t.scene === canvas.scene) ?? canvas.tokens?.placeables?.[0] ?? null;
}

/** Tokens to play on: those named, else this user's targets, else the closest other token, else the source itself. */
function targetsFor(source, refs=[]) {
  const named = refs.map(tokenByRef).filter(Boolean);
  if ( named.length ) return named;
  const aimed = [...(game.user?.targets ?? [])].filter(t => t.scene === canvas.scene);
  if ( aimed.length ) return aimed;
  const others = (canvas.tokens?.placeables ?? []).filter(t => t !== source);
  const dist = t => Math.hypot(t.center.x - source.center.x, t.center.y - source.center.y);
  const closest = others.sort((a, b) => dist(a) - dist(b))[0];
  return [closest ?? source];
}

/** Plays a bearer part on a token: `{ animation, sound?, volume?, scale? }`. */
function playPart(part, token, { local=false, delay=0 }={}) {
  if ( !globalThis.Sequence ) return { skipped: "Sequencer missing" };
  if ( !known(part?.animation) ) return { skipped: `animation not installed: ${part?.animation}` };
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const fx = sequence.effect().file(part.animation).atLocation(token).scaleToObject(1.6 * (part.scale ?? 1));
  if ( delay ) fx.delay(delay);
  const sounds = addSound(sequence, part.sound, { delay, volume: part.volume ?? null }) ? [part.sound] : [];
  sequence.play(local ? { local: true } : undefined);
  return { played: part.animation, sounds, on: token.name };
}

/**
 * Plays an object's look on the canvas, without a roll, on this client only: `{ played, … }` or `{ skipped }`. `part`: "use" (default:
 * the attack, spell, heal or area), "bearer" (what plays on the bearer of its effect). Tokens by id, name or uuid; by default the
 * controlled token and this user's targets (else the closest token).
 * @param {{ item: Item|string, choice?: object, source?: string, targets?: string[], part?: string }} args
 */
export async function previewChoice({ item, choice=null, source=null, targets=[], part="use" }={}) {
  const doc = await itemOf(item);
  if ( !doc ) return { error: `item not found: ${item}` };
  if ( !canvas.scene ) return { skipped: "no scene viewed" };
  const from = sourceFor(doc, source);
  if ( !from ) return { skipped: "no token on the viewed scene" };
  const on = targetsFor(from, targets);
  return withChoice(doc, choice, () => {
    if ( silenced(doc) ) return { skipped: "no animation chosen for this object", by: "none" };
    if ( part === "bearer" ) {
      const look = bearer()[identifierIn(doc, bearer())];
      return look ? playPart(look, on[0], { local: true }) : { skipped: "nothing plays on the bearer for this object" };
    }
    const activity = mainActivity(doc);
    if ( isArea(activity) ) {
      const look = areaLook(doc, activity);
      if ( !look?.animation ) return { skipped: "no area look installed for this object" };
      const sequence = new Sequence({ moduleName: MODULE_ID });
      const fx = sequence.effect().file(look.animation).atLocation(on[0]).size(4, { gridUnits: true });
      if ( look.tint ) fx.tint(look.tint);
      const sounds = addSound(sequence, look.sound) ? [look.sound] : [];
      sequence.play({ local: true });
      return { played: look.animation, sounds, area: look.key, on: on[0].name };
    }
    const result = playStrike({ item: doc, activity, source: from,
      targets: on.map(token => ({ token, hit: (activity?.type === "attack") ? true : null, critical: false, reason: "hit", save: null, times: 1 })) },
    { force: true, local: true });
    return result;
  });
}

/* -------------------------------------------- */
/*  Catalogue and media                          */
/* -------------------------------------------- */

/** identifier → name in the GM's language, read from the item compendium indexes (built once per session). */
let names = null;
async function namesByIdentifier() {
  if ( names ) return names;
  names = new Map();
  for ( const pack of game.packs.filter(p => p.documentName === "Item") ) {
    let index;
    try { index = await pack.getIndex({ fields: ["system.identifier"] }); } catch { continue; }
    for ( const e of index ) {
      const id = e.system?.identifier;
      if ( id && !names.has(id) ) names.set(id, e.name);
    }
  }
  return names;
}

const titleCase = key => key.replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());

/**
 * The « same as… » models whose look is installed on this client: `[{ key, group, kind, label, animation }]`, by group then label.
 * `query`: words to find in the label or key; `groups`: "spell", "feature", "weapon", "area", "wall".
 */
export async function catalogue({ query="", groups=null }={}) {
  const all = models({ spells: SPELLS, features: FEATURES, weapons: WEAPONS, areas: JB2A.AREAS_BY_IDENTIFIER, walls: JB2A.WALLS });
  const byId = await namesByIdentifier();
  const words = searchWords(query);
  const order = ["spell", "feature", "weapon", "area", "wall"];
  return all
    .filter(m => !groups || groups.includes(m.group))
    .map(m => ({ key: m.key, group: m.group, kind: m.kind, label: byId.get(m.key) ?? titleCase(m.key), animation: firstKnown(m.candidates) }))
    .filter(m => m.animation && matchesAll(`${m.label} ${m.key}`, words))
    .sort((a, b) => (order.indexOf(a.group) - order.indexOf(b.group)) || a.label.localeCompare(b.label, game.i18n.lang));
}

const AUDIO = /\.(ogg|oga|mp3|wav|flac|m4a|opus)$/i;

/**
 * Sequencer names of the installed libraries for the Advanced settings: `type` "animation" or "sound"; at most `limit`, every word of
 * `query` in the name. A file path typed by the GM is accepted as is (said by `file: true`).
 */
export function media({ query="", type="animation", limit=40 }={}) {
  if ( isFilePath(query) ) return [{ name: query, file: true }];
  const db = globalThis.Sequencer?.Database;
  if ( !db ) return [];
  const words = searchWords(query);
  if ( !words.length ) return [];
  const out = [];
  for ( const name of db.publicFlattenedEntries ?? db.flattenedEntries ?? [] ) {
    if ( !matchesAll(name, words) ) continue;
    const entry = db.getEntry?.(name);
    const first = Array.isArray(entry) ? entry[0] : entry;
    const file = [first?.file, first?.file?.[0], first?.file?.file].find(f => typeof f === "string") ?? "";
    const isSound = AUDIO.test(file);
    if ( (type === "sound") !== isSound ) continue;
    out.push({ name });
    if ( out.length >= limit ) break;
  }
  return out;
}

/* -------------------------------------------- */
/*  The bearer of an object's effect             */
/* -------------------------------------------- */

/**
 * Plays what an object's choice sets for the bearer of its effect (`bearer`), on that creature, for every client. Returns `{ played }`
 * or `{ skipped }`. Called from DAS · Core's moment (see `registerItems`), or for a check.
 * @param {{ item: Item|string, token: Token|TokenDocument|string, local?: boolean }} args
 */
export async function playBearer({ item, token, local=false }={}) {
  const doc = await itemOf(item);
  if ( !doc ) return { skipped: "item not found" };
  if ( silenced(doc) ) return { skipped: "no animation chosen for this object" };
  const look = bearer()[identifierIn(doc, bearer())];
  if ( !look ) return { skipped: "nothing plays on the bearer for this object" };
  // A token: a document or placeable, a uuid, or an id / name on the viewed scene.
  const doc2 = (typeof token === "string") ? (fromUuidSync(token, { strict: false }) ?? tokenByRef(token)) : token;
  const placed = doc2?.object ?? doc2;
  if ( !placed?.document || (placed.scene !== canvas.scene) ) return { skipped: "bearer not on the viewed scene" };
  const result = playPart(look, placed, { local });
  if ( result.played ) log(`bearer: ${doc.name} on ${placed.name}`);
  return result;
}

/** The item a DAS · Core moment or a mark names: a document, a uuid, or an activity (its item). */
export function itemFrom(ref) {
  const doc = (typeof ref === "string") ? fromUuidSync(ref, { strict: false }) : ref;
  return doc?.documentName === "Item" ? doc : (doc?.item ?? null);
}

/**
 * Listens to DAS · Core (optional), for the bearer look of an object (`bearer`):
 * - `dnd5e-combat.movesWillingly` — announced once, after the damage, on the active GM's client, with `{ item, targetToken }` (Core
 *   §594: the bearer moved of its own accord and took the effect's damage): the look plays in full on that creature;
 * - a mark DAS · Core places on a creature hit (`flags.dnd5e-combat.mark`, its origin the object that declared it): the same look,
 *   smaller and softer, on the client that created the effect — the charge is set.
 * One client plays each; Sequencer shows it to everyone. The Core's own thud for that move is silenced when ours plays.
 */
export function registerItems() {
  Hooks.on(MOVES_WILLINGLY_HOOK, context => {
    const item = itemFrom(context?.item);
    const token = context?.targetToken ?? null;
    if ( !item || !token ) return;
    playBearer({ item, token }).catch(err => console.error(`${MODULE_ID} | bearer animation`, err));
  });
  // The Core sounds a thud for a willing move (`dnd5e-combat.feedback`, action `willingMove`, on every client): silenced (return
  // false) when the bearer carries a mark whose object has a bearer look — ours plays instead, one sound.
  Hooks.on(FEEDBACK_HOOK, ({ token, action }={}) => {
    if ( action !== "willingMove" ) return;
    const doc = token ? fromUuidSync(token, { strict: false }) : null;
    const marks = [...(doc?.actor?.effects ?? [])].filter(e => isEngineMark(e));
    const ours = marks.some(e => {
      const item = itemFrom(e.origin);
      return item && !silenced(item) && known(bearer()[identifierIn(item, bearer())]?.animation);
    });
    if ( ours ) return false;
  });
  Hooks.on("createActiveEffect", (effect, options, userId) => {
    if ( (userId !== game.user.id) || !isEngineMark(effect) ) return;
    const item = itemFrom(effect.origin);
    const actor = effect.parent?.documentName === "Actor" ? effect.parent : null;
    const token = actor?.getActiveTokens?.(false, false)?.find(t => t.scene === canvas.scene) ?? null;
    if ( !item || !token || silenced(item) ) return;
    const look = bearer()[identifierIn(item, bearer())];
    if ( !look ) return;
    try {
      playPart({ ...look, scale: (look.scale ?? 1) * 0.7, volume: (look.volume ?? 1) * 0.6 }, token);
      log(`mark: ${item.name} on ${token.name}`);
    }
    catch(err) { console.error(`${MODULE_ID} | mark animation`, err); }
  });
}
