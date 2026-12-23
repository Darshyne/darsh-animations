import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A Sequencer database built from a flat list of entries: a branch is any prefix of one. */
function sequencer(entries) {
  vi.stubGlobal("Hooks", { on: () => {} });
  vi.stubGlobal("Sequencer", { Database: {
    entryExists: name => entries.some(path => path === name || path.startsWith(`${name}.`)),
    getPathsUnder: branch => entries.filter(path => path.startsWith(`${branch}.`))
  } });
}

const item = (type, identifier, extra = {}) => ({ type, system: { identifier, ...extra } });
let presets;

beforeEach(async () => {
  vi.resetModules();
  presets = null;
});
afterEach(() => vi.unstubAllGlobals());

async function load(entries) {
  sequencer(entries);
  return import("../module/scripts/runtime/psfx-presets.mjs");
}

describe("itemSound", () => {
  it("finds a dedicated sound by name in the right group, with aliases", async () => {
    const { itemSound } = await load(["psfx.1st-level-spells.bane.001", "psfx.1st-level-spells.hideous-laughter.dry",
      "psfx.class-features.second-wind.001"]);
    expect(itemSound(item("spell", "bane", { level: 1 }))).toEqual({ sound: "psfx.1st-level-spells.bane.001", alone: false });
    expect(itemSound(item("spell", "tashas-hideous-laughter")).sound).toBe("psfx.1st-level-spells.hideous-laughter.dry");
    expect(itemSound(item("feat", "second-wind")).sound).toBe("psfx.class-features.second-wind.001");
  });

  it("covers weapons (melee family, ranged), consumables and instruments", async () => {
    const { itemSound } = await load(["psfx.weapon-attacks.sword.001", "psfx.ranged-weapons.longbow.v1.30ft",
      "psfx.consumables.potion-of-healing.001", "psfx.musical-instruments.lute.001"]);
    expect(itemSound(item("weapon", "longsword-1", { type: { baseItem: "longsword" } })).sound).toBe("psfx.weapon-attacks.sword.001");
    expect(itemSound(item("weapon", "longbow")).sound).toBe("psfx.ranged-weapons.longbow.v1.30ft");
    expect(itemSound(item("consumable", "potion-of-healing")).sound).toBe("psfx.consumables.potion-of-healing.001");
    expect(itemSound(item("tool", "lute"))).toEqual({ sound: "psfx.musical-instruments.lute.001", alone: true });
  });

  it("ignores same-named sounds of another group, and returns null without a match", async () => {
    const { itemSound } = await load(["psfx.weapon-swooshes.light.v1.001", "psfx.impacts.bane.001"]);
    expect(itemSound(item("weapon", "light"))).toBeNull();
    expect(itemSound(item("spell", "bane"))).toBeNull();
    expect(itemSound(item("race", "elf"))).toBeNull();
  });
});

describe("variantOf", () => {
  it("picks a variant of the sound already played, or keeps it", async () => {
    const { variantOf } = await load(["psfx.consumables.potions-vials.drink-liquid.003"]);
    expect(variantOf("psfx.consumables.potions-vials.drink-liquid.002")).toBe("psfx.consumables.potions-vials.drink-liquid.003");
    expect(variantOf("psfx.casting.on-token")).toBe("psfx.casting.on-token");
  });
});
