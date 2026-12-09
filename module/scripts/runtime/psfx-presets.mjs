import { known } from "./sequencer.mjs";

/** PSFX names that differ from the dnd5e identifier. */
const ALIASES = { "tashas-hideous-laughter": "hideous-laughter", "shield": "shield-spell" };
const SWORDS = ["longsword", "shortsword", "greatsword", "rapier", "scimitar"];

/**
 * The PSFX groups an item type may take its sound from (`group`: a pattern on the second path segment). The sound itself is found by
 * name in what Sequencer holds, so new PSFX sounds need no change here. `alone`: the sound is the whole effect (an instrument).
 */
const TYPES = {
  spell: { group: /^(cantrips|\d+(st|nd|rd|th)-level-spells)$/ },
  feat: { group: /^class-features$/ },
  class: { group: /^class-features$/ },
  subclass: { group: /^class-features$/ },
  tool: { group: /^musical-instruments$/, alone: true },
  equipment: { group: /^musical-instruments$/, alone: true },
  loot: { group: /^musical-instruments$/, alone: true },
  weapon: { group: /^(weapon-attacks|ranged-weapons)$/ },
  consumable: { group: /^consumables$/ }
};

/** Every PSFX branch by name: `name → ["psfx.group.name", …]`, built once from Sequencer's database. */
let index = null;
Hooks.on("sequencer.ready", () => { index = null; });

function branchesNamed(name) {
  if ( !index ) {
    index = new Map();
    for ( const path of Sequencer.Database.getPathsUnder?.("psfx", { fullyQualified: true }) ?? [] ) {
      const parts = path.split(".");
      for ( let i = 2; i < parts.length; i++ ) {
        const branches = index.get(parts[i]) ?? index.set(parts[i], new Set()).get(parts[i]);
        branches.add(parts.slice(0, i + 1).join("."));
      }
    }
  }
  return [...index.get(name) ?? []].sort((a, b) => a.length - b.length);
}

/** One variant (at random) of a PSFX branch, or null when Sequencer has none. */
export function soundVariant(branch) {
  if ( !known(branch) ) return null;
  const paths = (Sequencer.Database.getPathsUnder?.(branch, { fullyQualified: true }) ?? []).filter(known);
  return paths[Math.floor(Math.random() * paths.length)] ?? null;
}

/** The names an item may go by in PSFX, most specific first. */
function namesOf(item) {
  const id = item.system?.identifier;
  const base = item.system?.type?.baseItem;
  return [ALIASES[id], base, id, SWORDS.includes(base) ? "sword" : null].filter(Boolean);
}

/** The dedicated PSFX sound of this object, `{ sound, alone }`, or null: the recipe's own sound then plays. */
export function itemSound(item) {
  const type = TYPES[item?.type];
  if ( !type ) return null;
  for ( const name of namesOf(item) ) {
    for ( const branch of branchesNamed(name) ) {
      if ( !type.group.test(branch.split(".")[1]) ) continue;
      const sound = soundVariant(branch);
      if ( sound ) return { sound, alone: !!type.alone };
    }
  }
  return null;
}

/** Another variant of a sound the module already plays (`psfx.group.name.002` → any `psfx.group.name.NNN`). */
export function variantOf(sound) {
  const branch = sound?.match(/^(psfx\..+)\.\d{3}$/)?.[1];
  return (branch && soundVariant(branch)) || sound;
}
