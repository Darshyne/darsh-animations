import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Sequencer database built from a flat list of entries: a branch is any prefix of one. As the real one does, it reports an error and
 * returns `false` when asked for the paths of a branch it does not have.
 */
let errors;
function sequencer(entries) {
  errors = [];
  const entryExists = name => entries.some(path => path === name || path.startsWith(`${name}.`));
  vi.stubGlobal("Hooks", { on: () => {} });
  vi.stubGlobal("Sequencer", { Database: {
    entryExists,
    getPathsUnder: branch => {
      if ( !entryExists(branch) ) { errors.push(branch); return false; }
      return entries.filter(path => path === branch || path.startsWith(`${branch}.`));
    }
  } });
}

const item = (type, identifier, extra = {}) => ({ type, system: { identifier, ...extra } });

beforeEach(() => vi.resetModules());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function load(entries) {
  sequencer(entries);
  return import("../module/scripts/runtime/psfx-presets.mjs");
}

/** `itemSound` on these entries, reduced to the sound. */
async function soundOf(entries) {
  const { itemSound } = await load(entries);
  return (...args) => itemSound(...args)?.sound ?? null;
}

/** Every answer the random pick can give. */
function answers(pick) {
  const seen = new Set();
  for ( let i = 0; i < 20; i++ ) {
    vi.spyOn(Math, "random").mockReturnValue(i / 20);
    seen.add(pick());
  }
  return [...seen].sort();
}

describe("itemSound", () => {
  it("covers weapons (melee family, ranged), features and consumables", async () => {
    const itemSound = await soundOf(["psfx.weapon-attacks.sword.v1", "psfx.ranged-weapons.longbow.v1.30ft",
      "psfx.consumables.potion-of-healing.001", "psfx.class-features.second-wind.001"]);
    expect(itemSound(item("weapon", "longsword-1", { type: { baseItem: "longsword" } }))).toBe("psfx.weapon-attacks.sword.v1");
    expect(itemSound(item("weapon", "longbow"))).toBe("psfx.ranged-weapons.longbow.v1.30ft");
    expect(itemSound(item("consumable", "potion-of-healing"))).toBe("psfx.consumables.potion-of-healing.001");
    expect(itemSound(item("feat", "second-wind"))).toBe("psfx.class-features.second-wind.001");
  });

  it("ignores same-named sounds of another group, and returns null without a match", async () => {
    const itemSound = await soundOf(["psfx.weapon-swooshes.light.v1.001", "psfx.impacts.bane.001"]);
    expect(itemSound(item("weapon", "light"))).toBeNull();
    expect(itemSound(item("spell", "bane"), ["psfx.impacts.bane.001"])).toBeNull();
    expect(itemSound(item("race", "elf"))).toBeNull();
  });

  it("instruments play their sound alone, named chords included, never a part of a sound", async () => {
    const { itemSound } = await load(["psfx.musical-instruments.lute.001", "psfx.musical-instruments.drum.v1.intro", "psfx.musical-instruments.drum.v1.loop",
      "psfx.musical-instruments.flute.01.strummed.keyOfC.C6", "psfx.musical-instruments.flute.01.intro_long.001", "psfx.consumables.bag.001"]);
    expect(itemSound(item("tool", "lute"))).toEqual({ sound: "psfx.musical-instruments.lute.001", alone: true });
    expect(itemSound(item("equipment", "lute"))).toEqual({ sound: "psfx.musical-instruments.lute.001", alone: true });
    expect(answers(() => itemSound(item("loot", "flute")).sound)).toEqual(["psfx.musical-instruments.flute.01.strummed.keyOfC.C6"]);
    expect(itemSound(item("tool", "drum"))).toBeNull();
    expect(itemSound(item("loot", "bag"))).toBeNull();
  });

  it("without PSFX: nothing found, Sequencer never asked for a branch it does not have, from the first call on", async () => {
    const { itemSound, variantOf } = await load(["jb2a.fire_bolt.orange"]);
    for ( let i = 0; i < 2; i++ ) expect(itemSound(item("spell", "fire-bolt"), ["psfx.cantrips.fire-bolt.v1"])).toBeNull();
    expect(itemSound(item("tool", "lute"))).toBeNull();
    expect(variantOf("psfx.consumables.potions-vials.drink-liquid.002")).toBe("psfx.consumables.potions-vials.drink-liquid.002");
    expect(errors).toEqual([]);
  });

  it("a spell already on its own PSFX entry: the number changes, the part does not", async () => {
    const itemSound = await soundOf(["psfx.cantrips.shocking-grasp.v1.001", "psfx.cantrips.shocking-grasp.v1.002",
      "psfx.cantrips.sacred-flame.v1.001.caster", "psfx.cantrips.sacred-flame.v1.001.target", "psfx.cantrips.sacred-flame.v1.002.target",
      "psfx.1st-level-spells.shield-spell.intro.v1.003", "psfx.1st-level-spells.shield-spell.outro.v1.003",
      "psfx.2nd-level-spells.misty-step.v1.complete.generic", "psfx.2nd-level-spells.misty-step.v1.intro.generic"]);
    const all = (id, sound) => answers(() => itemSound(item("spell", id), [sound]));
    expect(all("shocking-grasp", "psfx.cantrips.shocking-grasp.v1.001"))
      .toEqual(["psfx.cantrips.shocking-grasp.v1.001", "psfx.cantrips.shocking-grasp.v1.002"]);
    expect(all("sacred-flame", "psfx.cantrips.sacred-flame.v1.001.target"))
      .toEqual(["psfx.cantrips.sacred-flame.v1.001.target", "psfx.cantrips.sacred-flame.v1.002.target"]);
    expect(all("shield", "psfx.1st-level-spells.shield-spell.intro.v1.003")).toEqual(["psfx.1st-level-spells.shield-spell.intro.v1.003"]);
    expect(all("misty-step", "psfx.2nd-level-spells.misty-step.v1.intro.generic"))
      .toEqual(["psfx.2nd-level-spells.misty-step.v1.intro.generic"]);
  });

  it("a spell whose recipe plays another sound keeps it; a feature never takes a lone part", async () => {
    const itemSound = await soundOf(["psfx.cantrips.produce-flame.v1.001.intro", "psfx.cantrips.produce-flame.v1.001.loop",
      "psfx.1st-level-spells.hideous-laughter.dry.001", "psfx.class-features.divine-smite.v1.001.caster",
      "psfx.class-features.divine-smite.v1.001.target"]);
    expect(itemSound(item("spell", "produce-flame"), ["psfx.ranged-magic.generic.projectile.ranged.001"])).toBeNull();
    expect(itemSound(item("spell", "tashas-hideous-laughter"), ["psfx.conditions.generic-layer.002"])).toBeNull();
    expect(itemSound(item("feat", "divine-smite"))).toBeNull();
  });
});

describe("variantOf", () => {
  it("picks a variant of the sound already played, or keeps it", async () => {
    const { variantOf } = await load(["psfx.consumables.potions-vials.drink-liquid.003", "psfx.consumables.potions-vials.drink-liquid.slow.004"]);
    expect(answers(() => variantOf("psfx.consumables.potions-vials.drink-liquid.002"))).toEqual(["psfx.consumables.potions-vials.drink-liquid.003"]);
    expect(variantOf("psfx.casting.on-token")).toBe("psfx.casting.on-token");
    expect(variantOf(undefined)).toBeUndefined();
  });
});
