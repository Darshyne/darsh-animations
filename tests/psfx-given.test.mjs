/**
 * The dedicated PSFX sound in the strike rendering (runtime/strikes.mjs): a sound given for one object (a GM's choice, another module) is
 * never replaced, and the rendering plays without PSFX from the first use on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CHOSEN = "psfx.conditions.boon.002.01";
const PSFX = ["psfx.weapon-attacks.sword.v1", "psfx.weapon-swooshes.light.v1", "psfx.impacts.slashing.v1", "psfx.cantrips.shocking-grasp.v1.002",
  "psfx.musical-instruments.lute.01.C6", CHOSEN];
let files, notified, library, playStrike, register;

class Sequence {
  #section() {
    const section = new Proxy({}, { get: (_, key) => (...args) => { if ( key === "file" ) files.push(args[0]); return section; } });
    return section;
  }
  effect() { return this.#section(); }
  sound() { return this.#section(); }
  play() {}
}

const psfx = name => library.some(path => path === name || path.startsWith(`${name}.`));
const source = { name: "Caster", document: { id: "t1", width: 1 } };
const target = { name: "Target", document: { id: "t2", width: 1 } };

function objectOf(type, identifier, system = {}) {
  const activity = { type: "attack", name: "", attack: { type: { value: "melee", classification: (type === "weapon") ? "weapon" : "spell" } },
    damage: { parts: [{ types: [(type === "weapon") ? "slashing" : "lightning"] }] }, target: { template: {} } };
  return { item: { documentName: "Item", type, name: identifier, flags: {}, system: { identifier, properties: [], activities: [activity], ...system } }, activity };
}
function soundsOf({ item, activity }) {
  files = [];
  const result = playStrike({ item, activity, source, targets: [{ token: target, hit: true }] }, { force: true });
  expect(result.skipped).toBeUndefined();
  return files.filter(file => file.startsWith("psfx."));
}

beforeEach(async () => {
  vi.resetModules();
  library = PSFX;
  notified = [];
  vi.stubGlobal("Hooks", { on: () => {}, once: () => {}, callAll: () => {} });
  vi.stubGlobal("game", { modules: new Map([["JB2A_DnD5e", { active: true }]]), settings: { get: () => { throw new Error("not registered"); } } });
  vi.stubGlobal("canvas", { scene: {} });
  vi.stubGlobal("Sequence", Sequence);
  vi.stubGlobal("Sequencer", { Database: {
    entryExists: name => !name.startsWith("psfx") || psfx(name),
    getPathsUnder: name => psfx(name) ? library.filter(path => path === name || path.startsWith(`${name}.`)) : (notified.push(name), false)
  } });
  vi.spyOn(console, "log").mockImplementation(() => {});
  ({ playStrike } = await import("../module/scripts/runtime/strikes.mjs"));
  ({ register } = await import("../module/scripts/runtime/registry.mjs"));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const sword = () => objectOf("weapon", "longsword", { type: { value: "martialM", baseItem: "longsword" } });

describe("dedicated PSFX sound and sounds given for an object", () => {
  it("nothing given: the weapon takes its own impact sound, the spell another number of its sound", () => {
    expect(soundsOf(sword())).toContain("psfx.weapon-attacks.sword.v1");
    expect(soundsOf(objectOf("spell", "shocking-grasp"))).toContain("psfx.cantrips.shocking-grasp.v1.002");
  });

  it("a recipe given with a sound keeps it, one given without a sound stays silent", () => {
    const play = { kind: "onTarget", animation: "jb2a.impact.011.blue" };
    register("test", { items: { "longsword": { play: { ...play, sound: CHOSEN } }, "shocking-grasp": { play } } });
    expect(soundsOf(sword())).toEqual([CHOSEN]);
    expect(soundsOf(objectOf("spell", "shocking-grasp"))).toEqual([]);
  });

  it("an object that plays as another keeps the sounds of that other object", () => {
    register("test", { items: { "longsword": { as: "mace" } } });
    expect(soundsOf(sword())).not.toContain("psfx.weapon-attacks.sword.v1");
    register("test", { strikes: { "longsword": "mace" } });
    expect(soundsOf(sword())).not.toContain("psfx.weapon-attacks.sword.v1");
  });

  it("an instrument plays its sound alone on a check, unless something was given for it", () => {
    const lute = objectOf("tool", "lute", { type: { value: "music", baseItem: "lute" } });
    Object.assign(lute.activity, { type: "check", attack: null, damage: { parts: [] } });
    expect(soundsOf(lute)).toEqual(["psfx.musical-instruments.lute.01.C6"]);
    expect(files).toHaveLength(1);
    register("test", { items: { lute: { play: { kind: "onTarget", animation: "jb2a.impact.011.blue", sound: CHOSEN } } } });
    expect(soundsOf(lute)).toEqual([CHOSEN]);
    register("test", { items: { lute: { play: { kind: "onTarget", animation: "jb2a.impact.011.blue" } } } });
    expect(soundsOf(lute)).toEqual([]);
  });

  it("without PSFX: the very first use plays its animation, silently, without a Sequencer error", () => {
    library = [];
    expect(soundsOf(sword())).toEqual([]);
    expect(files.length).toBeGreaterThan(0);
    expect(notified).toEqual([]);
  });
});
