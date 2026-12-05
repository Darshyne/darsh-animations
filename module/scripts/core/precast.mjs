/**
 * Precast (journal §35), the choices, pure: the nature of an action, the world setting completed, and what an entry plays once the
 * GM's choice is applied over the shipped one (data/precast.mjs).
 *
 * The setting (`precast`, world): `{ groups: { spell, attack, other }, volume, categories: { <key>: { animation?, sound?, color? } } }`.
 * A choice (`animation`, `sound`): absent or `"auto"` — the shipped list, first installed; `"none"`; `"native"` (animation only: the
 * built-in drawing); any other text — a Sequencer name or a media file of the GM. Only what differs from the default is kept.
 */

import { DEFAULT_VOLUME, GROUPS, PRECAST } from "../data/precast.mjs";

const SCHOOLS = Object.freeze(["abj", "con", "div", "enc", "evo", "ill", "nec", "trs"]);
const COLOR = /^#[0-9a-f]{6}$/i;

/**
 * The nature of an action, as a key of `PRECAST`.
 * @param {object} facts
 * @param {string|null} facts.itemType      dnd5e item type (`spell`, `weapon`, `feat`, `consumable`…)
 * @param {string|null} facts.school        `system.school` of a spell
 * @param {string|null} facts.activityType  `attack`, `save`, `heal`, `utility`…
 * @param {string|null} facts.attackType    `melee` / `ranged` (the activity's `attack.type.value`)
 * @param {boolean} [facts.thrown]          a melee weapon attack made as a throw
 */
export function precastCategory({ itemType=null, school=null, activityType=null, attackType=null, thrown=false }={}) {
  if ( itemType === "spell" ) return SCHOOLS.includes(school) ? `spell.${school}` : "spell.other";
  if ( activityType === "attack" ) return ((attackType === "ranged") || thrown) ? "attack.ranged" : "attack.melee";
  if ( activityType === "heal" ) return "other.heal";
  if ( ["consumable", "equipment", "tool", "loot", "container"].includes(itemType) ) return "other.item";
  return "other.feature";
}

const clean = text => ((typeof text === "string") ? text.trim() : "");

/** The default setting: every group on, nothing changed. */
export function defaultPrecast() {
  return { groups: Object.fromEntries(GROUPS.map(g => [g, true])), volume: DEFAULT_VOLUME, categories: {} };
}

/** A read value completed: unknown keys dropped, choices equal to the default dropped, volume kept in 0–1. Accepts null. */
export function normalizePrecast(value) {
  const base = defaultPrecast();
  if ( !value || (typeof value !== "object") ) return base;
  for ( const g of GROUPS ) if ( value.groups?.[g] === false ) base.groups[g] = false;
  const volume = Number(value.volume);
  if ( Number.isFinite(volume) ) base.volume = Math.min(1, Math.max(0, volume));
  for ( const key of Object.keys(PRECAST) ) {
    const given = value.categories?.[key];
    if ( !given || (typeof given !== "object") ) continue;
    const entry = {};
    const animation = clean(given.animation);
    if ( animation && (animation !== "auto") ) entry.animation = animation;
    const sound = clean(given.sound);
    if ( sound && (sound !== "auto") && (sound !== "native") ) entry.sound = sound;
    const color = clean(given.color).toLowerCase();
    if ( COLOR.test(color) && (color !== PRECAST[key].color) ) entry.color = color;
    if ( Object.keys(entry).length ) base.categories[key] = entry;
  }
  return base;
}

/**
 * What an entry plays with the GM's choices: `{ key, group, on, color, shape, animations: [{ name, tint? }], sounds: [name], custom }`
 * — lists to try in order (empty: nothing). `custom`: `{ animation, sound, color }` booleans, what the GM changed.
 */
export function precastPlan(value, key) {
  const shipped = PRECAST[key];
  if ( !shipped ) return null;
  const v = normalizePrecast(value);
  const mine = v.categories[key] ?? {};
  let animations = shipped.animations.map(a => ({ ...a }));
  if ( mine.animation === "none" ) animations = [];
  else if ( mine.animation ) animations = [{ name: mine.animation, tint: !!shipped.animations.find(a => a.name === mine.animation)?.tint }];
  let sounds = [...shipped.sounds];
  if ( mine.sound === "none" ) sounds = [];
  else if ( mine.sound ) sounds = [mine.sound];
  return { key, group: shipped.group, on: v.groups[shipped.group] !== false, color: mine.color ?? shipped.color, shape: shipped.shape,
    animations, sounds, custom: { animation: !!mine.animation, sound: !!mine.sound, color: !!mine.color } };
}

/**
 * The first name of a list that can play. `known(name)`: is it installed? `native` always is.
 * @param {{name: string, tint?: boolean}[]|string[]} list
 * @param {(name: string) => boolean} known
 */
export function firstPlayable(list=[], known=() => false) {
  for ( const entry of list ) {
    const name = (typeof entry === "string") ? entry : entry?.name;
    if ( !name ) continue;
    if ( (name === "native") || known(name) ) return (typeof entry === "string") ? { name } : entry;
  }
  return null;
}

/** One choice changed in a setting value (`field`: `animation` / `sound` / `color`; `choice` empty or `"auto"`: back to default). */
export function setPrecastChoice(value, key, field, choice) {
  const v = normalizePrecast(value);
  if ( !PRECAST[key] || !["animation", "sound", "color"].includes(field) ) return v;
  const entry = { ...(v.categories[key] ?? {}) };
  const text = clean(choice);
  if ( !text || (text === "auto") ) delete entry[field];
  else entry[field] = text;
  return normalizePrecast({ ...v, categories: { ...v.categories, [key]: entry } });
}

/** One entry back to its shipped choices. */
export function resetPrecastEntry(value, key) {
  const v = normalizePrecast(value);
  const { [key]: dropped, ...rest } = v.categories;
  return { ...v, categories: rest };
}

/** `#rrggbb` → 0xRRGGBB. */
export const colorNumber = hex => Number.parseInt(String(hex).replace("#", ""), 16);

export { SCHOOLS };
