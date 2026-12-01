import { describe, it, expect } from "vitest";
import { checkChoice, checkItems, expandItems, recipeOf, aliasChain, resolveIn, models, isMedia, searchWords, matchesAll }
  from "../module/scripts/core/items.mjs";
import { checkRegistration, combine } from "../module/scripts/core/registry.mjs";
import { applyAliases, chooseAction } from "../module/scripts/core/strikes.mjs";
import { SPELLS, FEATURES, WEAPONS } from "../module/scripts/data/strikes.mjs";
import * as JB2A from "../module/scripts/data/jb2a.mjs";
import { readFileSync } from "node:fs";

const FREE_NAMES = JSON.parse(readFileSync(new URL("../docs/catalogue-jb2a.json", import.meta.url))).entries.map(e => e.name);
/** A name the free JB2A knows: an entry, or a group of entries (Sequencer picks one). */
const FREE = { has: n => FREE_NAMES.some(e => (e === n) || e.startsWith(`${n}.`)) };

describe("per-item choices (journal §34)", () => {
  it("a choice is exactly one of as, none, play", () => {
    expect(checkChoice({ as: "fire-bolt" })).toEqual([]);
    expect(checkChoice({ none: true })).toEqual([]);
    expect(checkChoice({ play: { kind: "shot", animation: "jb2a.fire_bolt.orange", sound: "psfx.cantrips.fire-bolt.v1" } })).toEqual([]);
    expect(checkChoice({})).toHaveLength(1);
    expect(checkChoice({ as: "fire-bolt", none: true })).toHaveLength(1);
    expect(checkChoice({ none: false, as: "x" })).toEqual([]);
  });

  it("a recipe takes a Sequencer name or a file path, a volume 0–1 and a scale 0.1–5", () => {
    expect(checkChoice({ play: { kind: "onTarget", animation: "worlds/my/boom.webm", sound: "sounds/boom.ogg", volume: 0.5, scale: 2 } })).toEqual([]);
    expect(checkChoice({ play: { kind: "spin", animation: "jb2a.x.y" } })[0]).toMatch(/kind/);
    expect(checkChoice({ play: { kind: "shot", animation: "not a name" } })[0]).toMatch(/animation/);
    expect(checkChoice({ play: { kind: "shot", animation: "jb2a.x.y", volume: 2 } })[0]).toMatch(/volume/);
    expect(checkChoice({ play: { kind: "shot", animation: "jb2a.x.y", scale: 0 } })[0]).toMatch(/scale/);
    expect(isMedia("psfx.cantrips.thunderclap.v1")).toBe(true);
    expect(isMedia("modules/x/a.mp3")).toBe(true);
    expect(isMedia("hello")).toBe(false);
  });

  it("a bearer look may come with as or play, never with none", () => {
    const bearer = { animation: "jb2a.thunderwave.center.blue", sound: "psfx.cantrips.thunderclap.v1" };
    expect(checkChoice({ as: "x", bearer })).toEqual([]);
    expect(checkChoice({ none: true, bearer })[0]).toMatch(/not with none/);
    expect(checkChoice({ as: "x", bearer: { sound: "a.b" } })[0]).toMatch(/animation/);
  });

  it("a table keeps the good choices, says the bad ones and refuses a non-identifier key", () => {
    const { table, errors } = checkItems({ "my-bolt": { as: "fire-bolt" }, "Bad Key": { none: true }, mute: { none: 1 } });
    expect(Object.keys(table)).toEqual(["my-bolt"]);
    expect(errors).toHaveLength(2);
    expect(checkItems(undefined)).toEqual({ table: {}, errors: [] });
  });

  it("expands into aliases, silenced identifiers, recipes and bearer looks", () => {
    const out = expandItems({
      a: { as: "fire-bolt" }, b: { none: true },
      c: { play: { kind: "self", animation: "jb2a.x.y", sound: "psfx.a.b", volume: 0.4 }, bearer: { animation: "jb2a.z.w" } }
    });
    expect(out.aliases).toEqual({ a: "fire-bolt" });
    expect(out.none).toEqual(["b"]);
    expect(out.strikes.c).toEqual({ kind: "onTarget", animation: ["jb2a.x.y"], impact: false, noCast: true, sound: "psfx.a.b", volume: 0.4, self: true });
    expect(out.bearer.c).toEqual({ animation: "jb2a.z.w" });
    expect(recipeOf({ kind: "shot", animation: "jb2a.a.b" })).toEqual({ kind: "shot", animation: ["jb2a.a.b"], impact: false, noCast: true });
  });

  it("an alias chain follows several hops and stops on a loop", () => {
    expect(aliasChain("c", { c: "b", b: "a" })).toEqual(["c", "b", "a"]);
    expect(aliasChain("x", { x: "y", y: "x" })).toEqual(["x", "y"]);
    expect(resolveIn("my-fireball", { "my-fireball": "fireball" }, JB2A.AREAS_BY_IDENTIFIER)).toBe("fireball");
    expect(resolveIn("mine", {}, JB2A.AREAS_BY_IDENTIFIER)).toBe("mine");
  });
});

describe("registration with items", () => {
  it("register(source, { items }) validates and expands; a later source's choice replaces an earlier one entirely", () => {
    const first = checkRegistration({ items: { v: { as: "fire-bolt" }, w: { none: true } } }).table;
    const second = checkRegistration({ items: { v: { none: true } } }).table;
    const out = combine({ animations: {}, without: {}, sources: [] }, [first, second]);
    expect(out.aliases).toEqual({});
    expect([...out.none].sort()).toEqual(["v", "w"]);
    expect(out.items.v).toEqual({ none: true });
  });

  it("a variant that plays as its source gets the source's strike recipe", () => {
    const { table } = checkRegistration({ items: { "fire-bolt-variant": { as: "fire-bolt" } } });
    // runtime/aa.mjs englishKeysOf puts the identifiers an object plays as first; the recipe then comes from SPELLS.
    const keys = ["firebolt", "fireboltvariant"];
    const choice = chooseAction({ itemType: "spell", activityType: "attack", attackType: "ranged", classification: "spell", keys,
      damageTypes: ["fire"], ...applyAliases(keys, table.strikes) });
    expect(choice.family).toBe("spell:firebolt");
  });

  it("a played recipe is used even on a weapon attack, with its volume, scale and « on the caster »", () => {
    const { table } = checkRegistration({ items: { blade: { play: { kind: "self", animation: "jb2a.static_electricity.01.blue", volume: 0.3, scale: 1.5 } } } });
    const keys = ["blade"];
    const s = { itemType: "weapon", activityType: "attack", attackType: "melee", classification: "weapon", keys, damageTypes: ["slashing"],
      ...applyAliases(keys, table.strikes) };
    const choice = chooseAction(s);
    expect(choice.action).toBe("spell");
    expect(choice).toMatchObject({ volume: 0.3, scale: 1.5, self: true, impact: null });
  });
});

describe("« same as… » models", () => {
  const all = models({ spells: SPELLS, features: FEATURES, weapons: WEAPONS, areas: JB2A.AREAS_BY_IDENTIFIER, walls: JB2A.WALLS });
  it("lists spells, features, weapons, areas and walls, each with a free-JB2A candidate", () => {
    for ( const g of ["spell", "feature", "weapon", "area", "wall"] ) expect(all.some(m => m.group === g), g).toBe(true);
    expect(all.find(m => m.key === "fire-bolt")).toMatchObject({ group: "spell", kind: "shot" });
    expect(all.find(m => m.key === "wall-of-fire")?.group).toBe("wall");
    expect(all.every(m => m.candidates.every(c => !c.includes("{")))).toBe(true);
    const withoutFree = all.filter(m => !m.candidates.some(c => FREE.has(c))).map(m => m.key);
    expect(withoutFree, "models with no free-JB2A name").toEqual([]);
  });
  it("search words ignore case and accents", () => {
    expect(matchesAll("Trait de feu fire-bolt", searchWords("FEU bolt"))).toBe(true);
    expect(matchesAll("Éclair", searchWords("eclair"))).toBe(true);
    expect(matchesAll("abc", searchWords("abd"))).toBe(false);
  });
});

describe("shipped bearer looks", async () => {
  const { BEARER } = await import("../module/scripts/data/bearer.mjs");
  const PSFX = JSON.parse(readFileSync(new URL("../docs/catalogue-psfx.json", import.meta.url))).entries.map(e => e.name ?? e);
  const psfx = n => PSFX.some(e => (e === n) || e.startsWith(`${n}.`));
  it("every look is a valid bearer part made of free JB2A and PSFX names", () => {
    for ( const [id, look] of Object.entries(BEARER) ) {
      expect(checkChoice({ as: id, bearer: look }), id).toEqual([]);
      expect(FREE.has(look.animation), look.animation).toBe(true);
      if ( look.sound ) expect(psfx(look.sound), look.sound).toBe(true);
    }
  });
});

describe("a shipped bearer look survives a choice that brings none", async () => {
  const { BEARER } = await import("../module/scripts/data/bearer.mjs");
  it("as keeps it, none or an own bearer replaces it", () => {
    const base = { animations: {}, without: {}, sources: [], bearer: BEARER };
    const as = combine(base, [checkRegistration({ items: { "booming-blade": { as: "booming-blade" } } }).table]);
    expect(as.bearer["booming-blade"]).toEqual(BEARER["booming-blade"]);
    const none = combine(base, [checkRegistration({ items: { "booming-blade": { none: true } } }).table]);
    expect(none.bearer["booming-blade"]).toBeUndefined();
    const own = combine(base, [checkRegistration({ items: { "booming-blade": { as: "x", bearer: { animation: "jb2a.a.b" } } } }).table]);
    expect(own.bearer["booming-blade"]).toEqual({ animation: "jb2a.a.b" });
  });
});
