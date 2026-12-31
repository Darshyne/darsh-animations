/**
 * The BLFX macros that act on the game, replaced by ours (data, core and runtime/blfx-guards.mjs): what is filed in BLFX's custom
 * Auto-Rec, and what plays — on a simulated Foundry and Sequencer. The table of BLFX used here is ours, with its shape only.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TAG, isOurs } from "../module/scripts/core/blfx.mjs";
import { addMissing, filedByGM, guardEntries, guardKeyOf } from "../module/scripts/core/blfx-guards.mjs";
import { BLFX_GUARDS } from "../module/scripts/data/blfx-guards.mjs";

const none = { macro: () => {} };
const MAP = { dnd5e: { spell: { "misty-step": { afterItemUse: none }, "dimension-door": { afterItemUse: none, afterDamage: none }, bless: { afterItemUse: none } },
  feat: { teleport: { afterItemUse: none } } } };
const item = (type, name, identifier, activity, ownName=activity) => ({ type, name, identifier, activities: [{ name: activity, ownName, type: "utility" }] });
const file = args => guardEntries({ guards: BLFX_GUARDS, map: MAP, version: "1", ...args });

/** Runs an entry's macro with what BLFX gives it; `aliased` tells whether BLFX's own macro was reached. */
async function run(entry, scope, playGuarded) {
  const code = entry.animationData.command.replace(/const \{ ANIMATION_MAP \} = await import\([^\n]*\n/, "const ANIMATION_MAP = theirs;\n");
  let aliased = false;
  const theirs = { dnd5e: new Proxy({}, { get: () => new Proxy({}, { get: () => new Proxy({}, { get: () => ({ macro: () => { aliased = true; } }) }) }) }) };
  const game = { modules: new Map(playGuarded ? [[TAG, { api: { playGuarded } }]] : []) };
  const names = ["sourceToken", "targetTokens", "templateDocument", "item", "roll", "activity", "effect", "data"];
  await new Function("theirs", "game", ...names, `return (async () => { ${code} })();`)(theirs, game, ...names.map(n => scope[n]));
  return aliased;
}

describe("which items are guarded", () => {
  it("by identifier, else by name, as BLFX finds them", () => {
    expect(guardKeyOf({ type: "spell", name: "Foulée brumeuse", identifier: "misty-step" }, BLFX_GUARDS, MAP)).toBe("spell.misty-step");
    expect(guardKeyOf({ type: "spell", name: "Misty Step", identifier: "my-own" }, BLFX_GUARDS, MAP)).toBe("spell.misty-step");
    expect(guardKeyOf({ type: "feat", name: "Teleport", identifier: null }, BLFX_GUARDS, MAP)).toBe("feat.teleport");
  });
  it("not the ones BLFX only animates, not another type, not an entry this BLFX does not have", () => {
    expect(guardKeyOf({ type: "spell", name: "Bless", identifier: "bless" }, BLFX_GUARDS, MAP)).toBeNull();
    expect(guardKeyOf({ type: "spell", name: "Teleport", identifier: "teleport" }, BLFX_GUARDS, MAP)).toBeNull();
    expect(guardKeyOf({ type: "feat", name: "Fey Step", identifier: "fey-step" }, BLFX_GUARDS, MAP)).toBeNull();
    expect(guardKeyOf({ type: "spell", name: "Misty Step", identifier: "misty-step" }, BLFX_GUARDS, null)).toBeNull();
  });
});

describe("the entries filed", () => {
  it("under the translated name, one for each trigger of BLFX: ours where it acts, BLFX's own where it only plays", () => {
    const entries = file({ items: [item("spell", "Porte dimensionnelle", "dimension-door", "Lancer")], ships: false });
    const slot = entries["porte-dimensionnelle"].lancer;
    expect(Object.keys(slot).sort()).toEqual(["afterDamage", "afterItemUse"]);
    expect(slot.afterItemUse.animationData.command).toContain("playGuarded");
    expect(slot.afterDamage.animationData.command).not.toContain("playGuarded");
    expect(Object.values(slot).every(isOurs)).toBe(true);
  });
  it("under the English names even when no such item is there yet", () => {
    const entries = file({ items: [] });
    expect(entries["misty-step"].cast.afterItemUse).toBeDefined();
    expect(entries.teleport["expend-use"].afterItemUse).toBeDefined();
    expect(entries["fey-step"]).toBeUndefined();   // this BLFX does not have it
  });
  it("for an effect, also under no activity: BLFX does not always find the one it comes from", () => {
    const map = { dnd5e: { spell: { "warding-bond": { afterActiveEffects: none, applyDamage: none, afterItemUse: none } } } };
    const entries = guardEntries({ guards: BLFX_GUARDS, map, version: "1", ships: false, items: [item("spell", "Warding Bond", "warding-bond", "Cast")] });
    expect(Object.keys(entries["warding-bond"])).toEqual(["cast", ""]);
    expect(Object.keys(entries["warding-bond"][""]).sort()).toEqual(["afterActiveEffects", "applyDamage"]);
    expect(entries["warding-bond"].cast.applyDamage.animationData.command).toContain("playGuarded");
  });
  it("an activity without a name, under its title in every language", () => {
    const entries = file({ items: [{ ...item("spell", "Misty Step", "misty-step", "Use", null) }], titles: { utility: ["Utility", "Utiliser"] }, ships: false });
    expect(Object.keys(entries["misty-step"])).toEqual(["use", "utility", "utiliser"]);
  });
  it("leaves alone an item name the GM filed himself, and keeps the entries of our table", () => {
    const gm = { dnd5e: { "misty-step": { cast: { afterItemUse: { note: "mine", animationData: { command: "" } } } } } };
    const table = { bless: { cast: { afterItemUse: { note: `${TAG} 1 · bless`, animationData: { command: "" } } } } };
    const entries = file({ items: [item("spell", "Misty Step", "misty-step", "Cast")], entries: table, skip: filedByGM(gm) });
    expect(entries["misty-step"]).toBeUndefined();
    expect(entries.bless).toEqual(table.bless);
    expect(filedByGM({ dnd5e: entries }).size).toBe(0);
  });
  it("adds what is missing, replaces nothing, and says when there is nothing to do", () => {
    const entries = file({ items: [item("spell", "Foulée brumeuse", "misty-step", "Lancer")], ships: false });
    const first = addMissing({ dnd5e: { x: { y: { z: 1 } } } }, entries);
    expect(first.added).toBe(1);
    expect(first.merged.dnd5e.x.y.z).toBe(1);
    expect(addMissing(first.merged, entries)).toBeNull();
  });
});

describe("the macro of an entry", () => {
  const scope = type => ({ item: { type }, activity: {}, sourceToken: {}, targetTokens: [] });
  const entry = file({ items: [] })["misty-step"].cast.afterItemUse;
  it("asks this module, and BLFX's macro does not run", async () => {
    const play = vi.fn(async () => true);
    expect(await run(entry, scope("spell"), play)).toBe(false);
    expect(play).toHaveBeenCalledWith(expect.objectContaining({ key: "spell.misty-step", trigger: "afterItemUse" }));
  });
  it("runs BLFX's macro where DAS is not there to do the mechanic", async () => {
    expect(await run(entry, scope("spell"), async () => false)).toBe(true);
    expect(await run(entry, scope("spell"), null)).toBe(true);
  });
  it("on another type of item of the same name: what our table filed, not BLFX's macro", async () => {
    const table = { teleport: { cast: { afterItemUse: { note: `${TAG} 1 · teleport`, animationData: { command: "globalThis.__portal = true;" } } } } };
    const both = file({ items: [item("feat", "Teleport", "teleport", "Cast")], entries: table }).teleport.cast.afterItemUse;
    const play = vi.fn(async () => true);
    expect(await run(both, scope("spell"), play)).toBe(false);
    expect(globalThis.__portal).toBe(true);
    expect(play).not.toHaveBeenCalled();
    delete globalThis.__portal;
    expect(await run(both, scope("feat"), play)).toBe(false);
    expect(play).toHaveBeenCalledOnce();
  });
});

describe("the names played exist in BLFX (prive/docs, skipped when absent)", () => {
  const docs = path.resolve(import.meta.dirname, "../prive/docs");
  const read = name => fs.existsSync(path.join(docs, name)) ? JSON.parse(fs.readFileSync(path.join(docs, name), "utf8")) : null;
  const catalogue = read("catalogue-blfx.json")?.map(c => c.name) ?? null;
  const autorec = read("blfx-autorec.json");
  const strings = x => (typeof x === "string") ? [x] : ((x && (typeof x === "object")) ? Object.values(x).flatMap(strings) : []);
  it.skipIf(!catalogue)("animations and sounds", () => {
    const names = [...new Set(strings(BLFX_GUARDS).filter(s => s.startsWith("blfx.")))];
    expect(names.length).toBeGreaterThan(10);
    expect(names.filter(n => !catalogue.some(c => (c === n) || c.startsWith(`${n}.`)))).toEqual([]);
  });
  it.skipIf(!autorec)("entries and triggers", () => {
    for ( const [key, guard] of Object.entries(BLFX_GUARDS) ) {
      const [type, id] = key.split(".");
      expect(autorec[type]?.[id], key).toEqual(expect.arrayContaining(Object.keys(guard.triggers)));
      for ( const { like } of Object.values(guard.triggers).flatMap(t => [t, ...(t.variants ?? [])]).filter(t => t.like) ) {
        const [likeType, likeId, trigger] = like.split(".");
        expect(autorec[likeType]?.[likeId], like).toContain(trigger);
        expect(BLFX_GUARDS[`${likeType}.${likeId}`]?.triggers[trigger], `${like} must not act itself`).toBeUndefined();
      }
    }
  });
});

/* -------------------------------------------- */

let plays, hooks, engine, planning, playGuarded, awaitedTeleports;

/** A Sequencer sequence: `play` notes the files and where, or for whom, each is played. */
class Sequence {
  #parts = [];
  #section(kind) {
    const part = { kind };
    this.#parts.push(part);
    const section = new Proxy({}, { get: (_, key) => (...args) => { part[key] = args.length > 1 ? args : args[0]; return section; } });
    return section;
  }
  effect() { return this.#section("effect"); }
  sound() { return this.#section("sound"); }
  play() { plays.push(this.#parts); }
}

const scene = { id: "s1", levels: { size: 1 } };
const tokenAt = (extra={}) => {
  const doc = { uuid: "Token.t1", name: "Mage", parent: scene, hidden: false, _source: { x: 100, y: 100, width: 1, height: 1 }, ...extra };
  return { document: doc, name: doc.name };
};
const call = (name, ...args) => { for ( const fn of hooks[name] ?? [] ) fn(...args); };
const move = (doc, action, to={ x: 600, y: 100 }) => call("moveToken", doc, { origin: { x: 100, y: 100, width: 1, height: 1 },
  passed: { waypoints: [{ ...to, width: 1, height: 1, action }] } });
const effects = () => plays.flat().filter(p => p.kind === "effect");
const spell = { uuid: "Item.misty", name: "Misty Step", type: "spell" };

beforeEach(async () => {
  plays = []; hooks = {}; planning = true;
  engine = { active: true, api: { content: { of: i => (i === spell) ? { entry: { teleport: { distance: 30 } } } : null } } };
  vi.resetModules();
  vi.stubGlobal("Hooks", { on: (name, fn) => { (hooks[name] ??= []).push(fn); } });
  vi.stubGlobal("canvas", { scene, grid: { size: 100 } });
  vi.stubGlobal("Sequence", Sequence);
  vi.stubGlobal("Sequencer", { Database: { entryExists: () => true } });
  vi.stubGlobal("fromUuidSync", uuid => ({ object: { name: uuid } }));
  vi.stubGlobal("game", { modules: { get: id => (id === "dnd5e-combat") ? engine : undefined }, settings: { get: () => planning },
    users: [{ id: "gm", isGM: true }, { id: "p", isGM: false }] });
  vi.spyOn(console, "log").mockImplementation(() => {});
  const runtime = await import("../module/scripts/runtime/blfx-guards.mjs");
  ({ playGuarded, awaitedTeleports } = runtime);
  runtime.registerBlfxGuards();
});

const misty = (token, extra={}) => playGuarded({ key: "spell.misty-step", trigger: "afterItemUse", sourceToken: token, item: spell, activity: { id: "a", type: "utility" }, ...extra });

describe("a teleport DAS · Core aims", () => {
  it("plays nothing until the token has moved, then the departure where it left and the arrival where it landed", async () => {
    const token = tokenAt();
    expect(await misty(token)).toBe(true);
    expect(plays).toEqual([]);
    move(token.document, "blink");
    expect(effects().map(e => e.atLocation)).toEqual([{ x: 150, y: 150 }, { x: 650, y: 150 }]);
    move(token.document, "blink");
    expect(plays.length).toBe(1);
  });
  it("given up (its card erased): nothing plays, even if the token blinks later", async () => {
    const token = tokenAt();
    await misty(token);
    call("dnd5e.postUseActivity", { item: spell }, {}, { message: { id: "m1" } });
    call("deleteChatMessage", { id: "other" });
    expect(awaitedTeleports().length).toBe(1);
    call("deleteChatMessage", { id: "m1" });
    expect(awaitedTeleports()).toEqual([]);
    move(token.document, "blink");
    expect(plays).toEqual([]);
  });
  it("a walk is not the teleport", async () => {
    const token = tokenAt();
    await misty(token);
    move(token.document, "walk");
    expect(plays).toEqual([]);
    move(token.document, "blink");
    expect(plays.length).toBe(1);
  });
  it("a hidden creature: for the GMs only, sounds included", async () => {
    const token = tokenAt({ hidden: true });
    await misty(token);
    move(token.document, "blink");
    expect(plays.flat().every(p => p.forUsers?.join() === "gm")).toBe(true);
  });
  it("a scene with levels: each end on its own level", async () => {
    const token = tokenAt({ parent: canvas.scene = { id: "s1", levels: { size: 2 } } });
    await misty(token);
    call("moveToken", token.document, { origin: { x: 0, y: 0, level: "low" }, passed: { waypoints: [{ x: 5, y: 0, level: "high", action: "blink" }] } });
    expect(effects().map(e => e.onLevels)).toEqual([["low"], ["high"]]);
  });
  it("the feature that casts the spell leaves it to the spell", async () => {
    expect(await misty(tokenAt(), { activity: { type: "cast" } })).toBe(true);
    expect(awaitedTeleports()).toEqual([]);
  });
});

describe("a teleport DAS · Core does not aim", () => {
  it("not declared, or its aim switched off: departure at once, arrival at the next move of any kind", async () => {
    for ( const off of [false, true] ) {
      plays.length = 0;
      planning = !off;
      const token = tokenAt();
      await misty(token, off ? {} : { item: { uuid: "Item.other", name: "Fey Step" } });
      expect(effects().length).toBe(1);
      move(token.document, "walk");
      expect(effects().map(e => e.atLocation)).toEqual([{ x: 150, y: 150 }, { x: 650, y: 150 }]);
    }
  });
});

describe("who plays", () => {
  it("without DAS · Core, BLFX keeps its macro", async () => {
    engine.active = false;
    expect(await misty(tokenAt())).toBe(false);
    expect(awaitedTeleports()).toEqual([]);
  });
  it("an entry no longer guarded goes back to BLFX", async () => {
    expect(await playGuarded({ key: "spell.unknown", trigger: "afterItemUse", sourceToken: tokenAt() })).toBe(false);
  });
});

describe("what BLFX did beside the image", () => {
  const macros = {};
  beforeEach(() => {
    const entry = name => ({ macro: vi.fn(async args => { macros[name] = args; }), defaultParams: { OWN: name } });
    for ( const k of Object.keys(macros) ) delete macros[k];
    engine.map = { dnd5e: { spell: { guidance: { afterActiveEffects: entry("effect") }, "thorn-whip": { afterAttack: entry("whip") } } } };
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => engine.map }));
  });
  const fresh = async () => { vi.resetModules(); return (await import("../module/scripts/runtime/blfx-guards.mjs")).playGuarded; };
  it("a push, a light, a damage card: nothing runs, nothing plays", async () => {
    const play = await fresh();
    for ( const [key, trigger] of [["spell.thunderwave", "afterActiveEffects"], ["spell.shining-smite", "afterActiveEffects"], ["spell.warding-bond", "applyDamage"], ["spell.mirror-image", "afterRollFormula"]] ) {
      expect(await play({ key, trigger, sourceToken: tokenAt(), item: {} })).toBe(true);
    }
    expect(plays).toEqual([]);
    expect(macros).toEqual({});
  });
  it("without DAS · Core, BLFX does it as before", async () => {
    engine.active = false;
    expect(await (await fresh())({ key: "spell.thunderwave", trigger: "afterActiveEffects", sourceToken: tokenAt() })).toBe(false);
  });
  it("the vine lashes with Thorn Whip's own image", async () => {
    await (await fresh())({ key: "feat.vine-attack", trigger: "afterAttack", sourceToken: "vine", targetTokens: ["t"] });
    expect(macros.whip).toMatchObject({ sourceToken: "vine", targetTokens: ["t"], OWN: "whip" });
  });
  it("Fire Shield in the colour of the shield placed, whatever its name's language, without the other entry's parameters", async () => {
    const play = await fresh();
    const item = { effects: [{ id: "CMEUOmIT16kjGT5J", name: "Bouclier froid" }, { id: "YbUr13GTnMrootmf", name: "Bouclier chaud" }] };
    const cast = name => play({ key: "spell.fire-shield", trigger: "afterActiveEffects", sourceToken: "s", targetTokens: ["s"], item, effect: { name } });
    await cast("Bouclier chaud");
    expect(macros.effect.COLORMATRIX_HUE3).toBeUndefined();
    expect(macros.effect.SCALE3).toBe(5);
    expect(macros.effect.OWN).toBeUndefined();
    await cast("Bouclier froid");
    expect(macros.effect.COLORMATRIX_HUE3).toBe(170);
    delete macros.effect;
    item.effects[0].id = "UUXwEKSPX4nYfDzo";   // the SRD 2014 spell
    await cast("Bouclier froid");
    expect(macros.effect.COLORMATRIX_HUE3).toBe(170);
  });
});

describe("what DAS · Core learns to do later (`needs`)", () => {
  const macros = {};
  let rules, play;
  beforeEach(async () => {
    for ( const k of Object.keys(macros) ) delete macros[k];
    const entry = name => ({ macro: async args => { macros[name] = args; }, defaultParams: { OWN: name } });
    engine.map = { dnd5e: { spell: { guidance: { afterActiveEffects: entry("effect") }, levitate: { afterActiveEffects: entry("lift") }, "blinding-smite": { afterActiveEffects: entry("blinded") } } } };
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => engine.map }));
    rules = {};
    engine.api = { content: { of: () => ({ entry: rules }) } };
    vi.resetModules();
    play = (await import("../module/scripts/runtime/blfx-guards.mjs")).playGuarded;
  });
  const NEEDS = Object.entries(BLFX_GUARDS).flatMap(([key, g]) => Object.entries(g.triggers).filter(([, t]) => t.needs).map(([trigger, t]) => [key, trigger, t.needs]));
  it("Fly, Gaseous Form and Fount of Moonlight", () => {
    expect(NEEDS.map(n => n[0]).sort()).toEqual(["feat.fly", "spell.fly", "spell.fount-of-moonlight", "spell.gaseous-form"]);
  });
  it("no rule in the Core: BLFX's macro does it, as before; with the rule, only an image", async () => {
    for ( const [key, trigger, rule] of NEEDS ) {
      expect(await play({ key, trigger, sourceToken: "s", targetTokens: ["t"], item: {}, effect: { name: "x" } }), key).toBe(false);
      expect(macros).toEqual({});
      rules[rule] = {};
      expect(await play({ key, trigger, sourceToken: "s", targetTokens: ["t"], item: {}, effect: { name: "x" } }), key).toBe(true);
      expect(Object.keys(macros), key).toHaveLength(1);
      delete rules[rule];
      for ( const k of Object.keys(macros) ) delete macros[k];
    }
  });
  it("Fount of Moonlight: moonlight on the caster, the blindness image on the attacker", async () => {
    rules.light = {};
    const item = { effects: [{ id: "BKn8O3YwoWfQLp8U", name: "Light" }, { id: "ZFQXpyq6qUlynwLq", name: "Aveuglé" }] };
    const cast = name => play({ key: "spell.fount-of-moonlight", trigger: "afterActiveEffects", sourceToken: "s", targetTokens: ["t"], item, effect: { name } });
    await cast("Light");
    expect(Object.keys(macros)).toEqual(["effect"]);
    await cast("Aveuglé");
    expect(macros.blinded.OWN).toBe("blinded");
  });
});

describe("Steel Wind Strike", () => {
  it("each attack on the creature of its own card, then the teleport when the token blinks", async () => {
    const token = tokenAt();
    const args = { key: "spell.steel-wind-strike", trigger: "afterAttack", sourceToken: token, item: { uuid: "Item.sws", name: "Steel Wind Strike" }, targetTokens: ["a", "b", "c"] };
    await playGuarded({ ...args, roll: { parent: { system: { targets: [{ token: "Token.a" }] } } } });
    await playGuarded({ ...args, roll: { parent: { system: { targets: [{ token: "Token.b" }] } } } });
    expect(effects().map(e => (e.stretchTo ?? e.atLocation).name)).toEqual(["Token.a", "Token.a", "Token.b", "Token.b"]);
    move(token.document, "blink");
    expect(plays.length).toBe(3);
    expect(plays[2].filter(p => p.kind === "effect").length).toBe(2);
  });
});
