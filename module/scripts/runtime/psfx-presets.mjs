/**
 * The dedicated PSFX sound of an object, looked up by name in what Sequencer holds, so new PSFX sounds need no change here. PSFX is
 * optional: without it nothing is looked up, and the recipes stay as they are.
 *
 * Many PSFX entries hold the parts of one sound, not variants of it (`caster` / `target`, `intro` / `loop` / `outro` / `complete`,
 * layers). Only a number may therefore change: a part is never swapped for another, nor picked alone.
 */
import { known } from "./sequencer.mjs";

/** PSFX names that differ from the dnd5e identifier. */
const ALIASES = { "tashas-hideous-laughter": "hideous-laughter", "shield": "shield-spell" };
const SWORDS = ["longsword", "shortsword", "greatsword", "rapier", "scimitar"];

/**
 * The PSFX groups an item type may take its sound from (a pattern on the second path segment). `variantsOnly`: only another variant of
 * the sound the recipe already plays; an object whose recipe uses the sound of something else keeps it. `alone`: the sound is all there
 * is to play, for an object without an animation (an instrument).
 */
const INSTRUMENT = { group: /^musical-instruments$/, alone: true };
const TYPES = {
  spell: { group: /^(cantrips|\d+(st|nd|rd|th)-level-spells)$/, variantsOnly: true },
  feat: { group: /^class-features$/ },
  class: { group: /^class-features$/ },
  subclass: { group: /^class-features$/ },
  weapon: { group: /^(weapon-attacks|ranged-weapons)$/ },
  consumable: { group: /^consumables$/ },
  tool: INSTRUMENT,
  equipment: INSTRUMENT,
  loot: INSTRUMENT
};

/** A path segment that only numbers a variant (`v1`, `003`, `group02`, `30ft`): anything else may name a part or a layer. */
const NUMBERED = /^(v|group)?\d+(ft)?$/;

/** The names PSFX gives to a part or a layer of a sound. An instrument's sounds have names of their own (chords): only these are refused. */
const PART = /^(caster|target|cast|intro|loop|outro|beam|explosion|primary|secondary|reaction)(?![a-z])|layers?$/i;

/** Every PSFX branch by name: `name → ["psfx.group.name", …]`, built once from Sequencer's database. */
let index = null;
Hooks.on("sequencer.ready", () => { index = null; });

/** The database paths under a branch. Asked for a branch it does not have, Sequencer shows an error and returns `false`. */
const pathsUnder = branch => (known(branch) && Sequencer.Database.getPathsUnder?.(branch, { fullyQualified: true })) || [];

function branchesNamed(name) {
  if ( !index ) {
    const paths = pathsUnder("psfx");
    if ( !paths.length ) return [];
    index = new Map();
    for ( const path of paths ) {
      const parts = path.split(".");
      for ( let i = 2; i < parts.length; i++ ) {
        const branches = index.get(parts[i]) ?? index.set(parts[i], new Set()).get(parts[i]);
        branches.add(parts.slice(0, i + 1).join("."));
      }
    }
  }
  return [...index.get(name) ?? []].sort((a, b) => a.length - b.length);
}

const pickOne = list => list[Math.floor(Math.random() * list.length)] ?? null;

const segmentsUnder = (branch, path) => path.slice(branch.length + 1).split(".").filter(Boolean);

/** One sound (at random) of a branch that holds nothing but numbered variants, or null: a part would play alone. */
function numberedVariant(branch) {
  const paths = pathsUnder(branch).filter(known);
  return paths.every(path => segmentsUnder(branch, path).every(name => NUMBERED.test(name))) ? pickOne(paths) : null;
}

/** One sound (at random) of an instrument's branch, never a part of one; null if it holds only parts. */
function wholeSound(branch) {
  return pickOne(pathsUnder(branch).filter(path => known(path) && !segmentsUnder(branch, path).some(name => PART.test(name))));
}

/** The names an item may go by in PSFX, most specific first. */
function namesOf(item) {
  const id = item.system?.identifier;
  const base = item.system?.type?.baseItem;
  return [ALIASES[id], base, id, SWORDS.includes(base) ? "sword" : null].filter(Boolean);
}

/**
 * The dedicated PSFX sound of this object, or null: the recipe's own sounds then play.
 * @param {Item} item
 * @param {string[]} [current]  the sounds its recipe plays; one that is already the object's own only changes its number
 * @returns {{sound: string, alone: boolean}|null}  `alone`: to play by itself, without an animation
 */
export function itemSound(item, current=[]) {
  const type = TYPES[item?.type];
  if ( !type ) return null;
  for ( const name of namesOf(item) ) {
    for ( const branch of branchesNamed(name) ) {
      if ( !type.group.test(branch.split(".")[1]) ) continue;
      const own = current.find(sound => (sound === branch) || sound?.startsWith(`${branch}.`));
      const sound = own ? variantOf(own) : type.alone ? wholeSound(branch) : type.variantsOnly ? null : numberedVariant(branch);
      if ( sound ) return { sound, alone: !!type.alone };
    }
  }
  return null;
}

/**
 * Another variant of a sound the module already plays: only its last three-digit number changes, the part named after it stays
 * (`….v1.001.target` → any `….v1.NNN.target`).
 */
export function variantOf(sound) {
  const [, branch, part] = sound?.match(/^(psfx\..+)\.\d{3}((?:\.[a-z][\w-]*)*)$/i) ?? [];
  if ( !branch ) return sound;
  const variants = pathsUnder(branch).filter(path => path.startsWith(`${branch}.`) && path.endsWith(part)
    && /^\d{3}$/.test(path.slice(branch.length + 1, path.length - part.length)));
  return pickOne(variants) ?? sound;
}
