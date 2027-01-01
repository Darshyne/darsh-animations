/**
 * The BLFX macros that act on the game, replaced by ours (data, core and runtime/blfx-guards.mjs): what is filed in BLFX's custom
 * Auto-Rec, and what plays — on a simulated Foundry and Sequencer. The table of BLFX used here is ours, with its shape only.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TAG, isOurs, mergeInto, slugify } from "../module/scripts/core/blfx.mjs";
import { filedByGM, fromSrd2014, guardKeyOf, layGuards } from "../module/scripts/core/blfx-guards.mjs";
import { BLFX_GUARDS } from "../module/scripts/data/blfx-guards.mjs";

const none = { macro: () => {} };
const MAP = { dnd5e: { spell: { "misty-step": { afterItemUse: none }, "dimension-door": { afterItemUse: none, afterDamage: none }, bless: { afterItemUse: none } },
  feat: { teleport: { afterItemUse: none } } } };
const item = (type, name, identifier, activity, ownName=activity) => ({ type, name, identifier, activities: [{ name: activity, ownName, type: "utility" }] });
/** BLFX's list after the guards are laid in it, its own shape: `list` is what it held. */
const file = ({ list={}, ...args }) => { layGuards(list, { guards: BLFX_GUARDS, map: MAP, version: "1", ...args }); return list.dnd5e ?? {}; };
const names = o => Object.getOwnPropertyNames(o ?? {});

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
    expect(names(slot).sort()).toEqual(["afterDamage", "afterItemUse"]);
    expect(slot.afterItemUse.animationData.command).toContain("playGuarded");
    expect(slot.afterDamage.animationData.command).not.toContain("playGuarded");
    expect(names(slot).every(t => isOurs(slot[t]))).toBe(true);
  });
  it("under the English names even when no such item is there yet", () => {
    const entries = file({ items: [] });
    expect(entries["misty-step"].cast.afterItemUse).toBeDefined();
    expect(entries.teleport["expend-use"].afterItemUse).toBeDefined();
    expect(entries["fey-step"]).toBeUndefined();   // this BLFX does not have it
  });
  it("for an effect, also under no activity: BLFX does not always find the one it comes from", () => {
    const map = { dnd5e: { spell: { "warding-bond": { afterActiveEffects: none, applyDamage: none, afterItemUse: none } } } };
    const entries = file({ map, ships: false, items: [item("spell", "Warding Bond", "warding-bond", "Cast")] });
    expect(names(entries["warding-bond"])).toEqual(["cast", ""]);
    expect(names(entries["warding-bond"][""]).sort()).toEqual(["afterActiveEffects", "applyDamage"]);
    expect(entries["warding-bond"].cast.applyDamage.animationData.command).toContain("playGuarded");
  });
  it("leaves alone an item name the GM filed himself, and keeps the entries of our table", () => {
    const mine = { cast: { afterItemUse: { note: "mine", animationData: { command: "" } } } };
    const bless = { cast: { afterItemUse: { note: `${TAG} 1 · bless`, animationData: { command: "" } } } };
    const entries = file({ items: [item("spell", "Misty Step", "misty-step", "Cast")], list: { dnd5e: { "misty-step": structuredClone(mine), bless: structuredClone(bless) } } });
    expect(entries["misty-step"]).toEqual(mine);
    expect(names(entries["misty-step"].cast)).toEqual(["afterItemUse"]);
    expect(entries.bless).toEqual(bless);
  });
  it("found by BLFX, never saved, listed nor exported by it: nothing reaches the world", () => {
    const list = { dnd5e: { bless: { cast: { afterItemUse: { note: "mine" } } } } };
    const before = JSON.stringify(list);
    expect(layGuards(list, { guards: BLFX_GUARDS, map: MAP, version: "1", items: [item("spell", "Foulée brumeuse", "misty-step", "Lancer")] })).toBeGreaterThan(1);
    // Foundry's getProperty: `p in target`, then `target[p]`; its deepClone: `Object.keys`.
    expect(slugify("Foulée brumeuse") in list.dnd5e).toBe(true);
    expect(JSON.stringify(list)).toBe(before);
    expect(structuredClone(list)).toEqual(JSON.parse(before));
    expect(filedByGM(list)).toEqual(new Set(["bless"]));
    expect(Object.keys(mergeInto(list, {}).merged.dnd5e)).toEqual(["bless"]);
  });
  it("laid again: nothing changes, also for two types of item under one name", () => {
    const map = { dnd5e: { spell: { fly: { afterActiveEffects: none } }, feat: { fly: { afterActiveEffects: none } } } };
    const items = [item("spell", "Fly", "fly", "Use"), item("feat", "Fly", "fly", "Use")];
    const list = {};
    layGuards(list, { guards: BLFX_GUARDS, map, version: "1", items });
    const command = list.dnd5e.fly.use.afterActiveEffects.animationData.command;
    expect(command).toContain("spell.fly");
    expect(command).toContain("feat.fly");
    expect(layGuards(list, { guards: BLFX_GUARDS, map, version: "1", items })).toBe(0);
    expect(list.dnd5e.fly.use.afterActiveEffects.animationData.command).toBe(command);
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
    const list = { dnd5e: { teleport: { cast: { afterItemUse: { note: `${TAG} 1 · teleport`, animationData: { command: "globalThis.__portal = true;" } } } } } };
    const both = file({ items: [item("feat", "Teleport", "teleport", "Cast")], list }).teleport.cast.afterItemUse;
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
  it("another teleport of the same creature begins: the former one is forgotten, not an attack or another creature's", async () => {
    const token = tokenAt({ actor: { uuid: "Actor.a" } });
    await misty(token);
    const door = { uuid: "Item.door", name: "Door", actor: { uuid: "Actor.a" } };
    engine.api.content.of = i => ([spell, door].includes(i) ? { entry: { teleport: {} } } : null);
    call("dnd5e.postUseActivity", { item: { uuid: "Item.sword", actor: door.actor } }, {}, {});
    call("dnd5e.postUseActivity", { item: { ...door, actor: { uuid: "Actor.b" } } }, {}, {});
    expect(awaitedTeleports().length).toBe(1);
    call("dnd5e.postUseActivity", { item: door }, {}, {});
    expect(awaitedTeleports()).toEqual([]);
  });
  it("never moved: forgotten after a while, nothing is left waiting", async () => {
    vi.useFakeTimers();
    await misty(tokenAt());
    vi.advanceTimersByTime(179000);
    expect(awaitedTeleports().length).toBe(1);
    vi.advanceTimersByTime(2000);
    expect(awaitedTeleports()).toEqual([]);
    vi.useRealTimers();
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
  const back = async (extra, label) => {
    plays.length = 0;
    expect(await misty(tokenAt(), extra), label).toBe(false);
    expect(plays, label).toEqual([]);
    expect(awaitedTeleports(), label).toEqual([]);
  };
  it("no rule for this item, its aim off, or below the Full level: BLFX's macro does it, nothing waits here", async () => {
    await back({ item: { uuid: "Item.other", name: "Fey Step" } }, "no rule");
    planning = false;
    await back({}, "aim off");
    planning = true;
    engine.api.levelAtLeast = min => min !== "full";
    await back({}, "Assisted");
  });
  it("a native teleport activity is aimed at every level", async () => {
    engine.api.levelAtLeast = () => false;
    const token = tokenAt();
    expect(await misty(token, { activity: { type: "teleport", range: { units: "self" } } })).toBe(true);
    expect(awaitedTeleports()[0].blink).toBe(true);
    move(token.document, "blink");
    expect(effects().length).toBe(2);
  });
  it("DAS · Core teleports from another activity of the item: this one plays nothing and waits for nothing", async () => {
    engine.api.content.of = () => ({ entry: { teleport: { distance: 30, activity: "b" } } });
    expect(await misty(tokenAt())).toBe(true);
    expect([plays, awaitedTeleports()]).toEqual([[], []]);
    expect(await misty(tokenAt(), { activity: { id: "b", type: "utility" } })).toBe(true);
    expect(awaitedTeleports().length).toBe(1);
  });
  it("the level is asked at each use", async () => {
    let level = "assisted";
    engine.api.levelAtLeast = () => level === "full";
    expect(await misty(tokenAt())).toBe(false);
    level = "full";
    expect(await misty(tokenAt())).toBe(true);
  });
});

describe("a teleport the table moves by hand", () => {
  it("used « without DAS », or during the Theatre of the Mind: the images still play, at the departure then at the next move", async () => {
    for ( const by of ["vanilla", "theater"] ) {
      plays.length = 0;
      engine.api.vanilla = { is: () => by === "vanilla" };
      engine.api.theater = { active: () => by === "theater" };
      const token = tokenAt();
      await misty(token, { activity: { type: "teleport", range: { units: "self" } } });
      expect(effects().length, by).toBe(1);
      expect(awaitedTeleports()[0].blink).toBe(false);
      move(token.document, "walk");
      expect(effects().length, by).toBe(2);
      expect(awaitedTeleports()).toEqual([]);
    }
  });
  it("never moved: nothing is left waiting after a minute", async () => {
    vi.useFakeTimers();
    engine.api.vanilla = { is: () => true };
    await misty(tokenAt());
    vi.advanceTimersByTime(61000);
    expect(awaitedTeleports()).toEqual([]);
    vi.useRealTimers();
  });
  it("the Core that cannot answer is said in the console, not hidden", async () => {
    engine.api.content.of = () => { throw new Error("no"); };
    await misty(tokenAt());
    await misty(tokenAt());
    expect(console.log.mock.calls.filter(c => String(c[1]).includes("did not answer")).length).toBe(1);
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
    engine.api.content.of = () => ({ entry: { triggers: [{}], light: {}, duplicates: true } });
    engine.map = { dnd5e: { spell: { guidance: { afterActiveEffects: entry("effect") }, "thorn-whip": { afterAttack: entry("whip") } } } };
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => engine.map, loadBlfxLegacy: async () => null, blfxLegacy: () => null }));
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
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => engine.map, loadBlfxLegacy: async () => null, blfxLegacy: () => null }));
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
      if ( BLFX_GUARDS[key].triggers[trigger].kind !== "flight" ) expect(Object.keys(macros), key).toHaveLength(1);
      delete rules[rule];
      for ( const k of Object.keys(macros) ) delete macros[k];
    }
  });
  it("an item on the world's « without DAS » list: the GM handles it by hand, BLFX only animates", async () => {
    engine.api = { content: { of: () => ({ entry: null, withoutDas: true }) } };
    for ( const [key, trigger] of NEEDS ) expect(await play({ key, trigger, sourceToken: "s", targetTokens: ["t"], item: {}, effect: { name: "x" } }), key).toBe(true);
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

describe("Fly: the creature is lifted while it flies, not when the spell lands", () => {
  let play, lifted, ended, spell, effect;
  const flier = (action="walk") => {
    const token = tokenAt({ movementAction: action, actor: { uuid: "Actor.f", effects: [effect] } });
    token.document.object = token;
    return token;
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  beforeEach(async () => {
    lifted = []; ended = [];
    const map = { dnd5e: { spell: { fly: { afterActiveEffects: {} }, levitate: { afterActiveEffects: { macro: async a => lifted.push(a), defaultParams: { playIntro: true } } } } } };
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => map, loadBlfxLegacy: async () => null, blfxLegacy: () => null }));
    engine.api = { content: { of: () => ({ entry: { takesFlight: {} } }) } };
    spell = { documentName: "Item", type: "spell", name: "Vol", system: { identifier: "fly" } };
    effect = { id: "e1", name: "Vol", active: true, system: { origin: { item: spell } } };
    game.user = { id: "me" };
    vi.stubGlobal("Sequencer", { Database: { entryExists: () => true }, EffectManager: { getEffects: () => lifted.length > ended.length ? [1] : [], endEffects: async f => ended.push(f) } });
    vi.resetModules();
    const guards = await import("../module/scripts/runtime/blfx-guards.mjs");
    play = guards.playGuarded;
    for ( const k of Object.keys(hooks) ) delete hooks[k];
    guards.registerBlfxGuards();
  });
  const cast = token => play({ key: "spell.fly", trigger: "afterActiveEffects", sourceToken: token, targetTokens: [token], item: spell, effect });
  it("cast on the ground: the spell's wind, nobody lifted; lifted at take-off, once; put down at landing; lifted again", async () => {
    const token = flier();
    await cast(token);
    expect([effects().length, lifted.length]).toEqual([1, 0]);
    call("updateToken", token.document, { movementAction: "fly" }, {}, "me"); await settle();
    call("updateToken", token.document, { movementAction: "fly" }, {}, "me"); await settle();
    expect(lifted.length).toBe(1);
    expect(lifted[0]).toMatchObject({ playIntro: false, effect });
    call("updateToken", token.document, { movementAction: "walk" }, {}, "me"); await settle();
    expect(ended).toEqual([{ name: "Vol-e1", object: token }]);
    call("updateToken", token.document, { movementAction: "fly" }, {}, "me"); await settle();
    expect(lifted.length).toBe(2);
  });
  it("cast on a creature already flying: lifted at once", async () => {
    await cast(flier("fly"));
    expect(lifted.length).toBe(1);
  });
  it("another client's switch, an effect that ended, a Core without the rule: nothing here", async () => {
    const token = flier();
    call("updateToken", token.document, { movementAction: "fly" }, {}, "other"); await settle();
    effect.active = false;
    call("updateToken", token.document, { movementAction: "fly" }, {}, "me"); await settle();
    effect.active = true; engine.api = { content: { of: () => ({ entry: {} }) } };
    call("updateToken", token.document, { movementAction: "fly" }, {}, "me"); await settle();
    expect(lifted).toEqual([]);
  });
});

describe("a creature sent by another (Balor), a demon that is no longer hidden", () => {
  const send = (user, item) => playGuarded({ key: "feat.teleport", trigger: "afterItemUse", sourceToken: user, item, activity: { type: "teleport", range: { units: "self" } } });
  it("the images follow the one that jumps, refused destinations included", async () => {
    const [user, friend] = [tokenAt({ uuid: "Token.balor" }), tokenAt({ uuid: "Token.friend" })];
    const item = { uuid: "Item.tp", name: "Teleport" };
    await send(user, item);
    for ( let n = 0; n < 2; n++ ) call("dnd5e.teleport", { item }, [{ token: friend }]);
    expect(plays).toEqual([]);
    expect(awaitedTeleports().map(a => a.token)).toEqual(["Token.friend"]);
    move(user.document, "blink");
    expect(plays).toEqual([]);
    move(friend.document, "blink");
    expect([plays.length, awaitedTeleports().length]).toEqual([1, 0]);
  });
  it("a passenger of Dimension Door does not take the caster's images", async () => {
    const [user, friend] = [tokenAt({ uuid: "Token.mage" }), tokenAt({ uuid: "Token.friend" })];
    const item = { uuid: "Item.dd", name: "Dimension Door" };
    await playGuarded({ key: "spell.dimension-door", trigger: "afterItemUse", sourceToken: user, item, activity: { type: "teleport", range: { units: "self" } } });
    call("dnd5e.teleport", { item }, [{ token: friend }]);
    expect(awaitedTeleports().map(a => a.token)).toEqual(["Token.mage"]);
    move(user.document, "blink");
  });
  it("Demonic and Diabolical Restoration: the image alone", async () => {
    for ( const key of ["feat.demonic-restoration", "feat.diabolical-restoration"] ) {
      plays.length = 0;
      expect(await playGuarded({ key, trigger: "afterItemUse", sourceToken: tokenAt(), item: { name: "x" } })).toBe(true);
      expect(effects().length).toBe(1);
    }
  });
});

describe("every guard at every level of DAS · Core", () => {
  // The key of its content that does each mechanic, read in DAS · Core's content/ on 2026-12-31. "full": no rule, a choice made for that level.
  const EXPECTED = {
    "spell.misty-step.afterItemUse": "teleport", "feat.fey-step.afterItemUse": "teleport", "feat.teleport.afterItemUse": "teleport", "spell.dimension-door.afterItemUse": "teleport",
    "spell.steel-wind-strike.afterAttack": "projectiles",
    "spell.thunderwave.afterActiveEffects": "triggers", "spell.thunderous-smite.afterActiveEffects": "triggers", "spell.gust-of-wind.afterActiveEffects": "triggers",
    "spell.thorn-whip.afterActiveEffects": "triggers", "feat.vine-attack.afterAttack": "triggers",
    "spell.shining-smite.afterActiveEffects": "light", "spell.fire-shield.afterActiveEffects": "light", "spell.fount-of-moonlight.afterActiveEffects": "light",
    "spell.fly.afterActiveEffects": "takesFlight", "feat.fly.afterActiveEffects": "takesFlight", "spell.gaseous-form.afterActiveEffects": "takesFlight",
    "feat.demonic-restoration.afterItemUse": "full", "feat.diabolical-restoration.afterItemUse": "full",
    "spell.mirror-image.afterRollFormula": "duplicates", "spell.warding-bond.applyDamage": "triggers", "spell.warding-bond.afterActiveEffects": "triggers"
  };
  const all = Object.entries(BLFX_GUARDS).flatMap(([key, g]) => Object.keys(g.triggers).map(trigger => [key, trigger]));
  let play;
  beforeEach(async () => {
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => ({}), loadBlfxLegacy: async () => null, blfxLegacy: () => null }));
    vi.resetModules();
    play = (await import("../module/scripts/runtime/blfx-guards.mjs")).playGuarded;
  });
  const ask = (key, trigger) => play({ key, trigger, sourceToken: tokenAt(), targetTokens: [], item: { name: key }, activity: { id: "a", type: "utility" }, effect: { name: "x" } });
  const core = (level, entry) => { engine.api = { levelAtLeast: min => (level === "full") || (min === "essentials") || (min === level), content: { of: () => ({ entry: (level === "full") ? entry : null }) } }; };
  const ruleOf = rule => (rule === "projectiles") ? { projectiles: { teleportNear: { distance: 5 } } } : { [rule]: {} };

  it("each guard has its rule", () => {
    expect(all.map(g => g.join(".")).sort()).toEqual(Object.keys(EXPECTED).sort());
  });
  it("Essentials, Assisted: BLFX's macro does it; Full: only an image, if DAS · Core has that very rule", async () => {
    for ( const [key, trigger] of all ) {
      const rule = EXPECTED[`${key}.${trigger}`];
      for ( const level of ["essentials", "assisted"] ) {
        core(level, ruleOf(rule));
        expect(await ask(key, trigger), `${key} ${level}`).toBe(false);
      }
      core("full", {});
      expect(await ask(key, trigger), `${key}, no rule`).toBe(rule === "full");
      core("full", ruleOf(rule));
      expect(await ask(key, trigger), `${key}, ${rule}`).toBe(true);
    }
  });
  it("the « without DAS » list below the Full level: BLFX as before", async () => {
    engine.api = { levelAtLeast: () => false, content: { of: () => ({ withoutDas: true, entry: null }) } };
    for ( const [key, trigger] of all ) expect(await ask(key, trigger), key).toBe(false);
  });
});

describe("Steel Wind Strike", () => {
  beforeEach(() => { engine.api.content.of = () => ({ entry: { projectiles: { teleportNear: { distance: 5 } } } }); });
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
  const STRIKE = { key: "spell.steel-wind-strike", trigger: "afterAttack", item: { uuid: "Item.sws", name: "Steel Wind Strike" }, targetTokens: ["a"], roll: { parent: { system: { targets: [{ token: "Token.a" }] } } } };
  it("left to the table by choice: the slash plays and nothing waits", async () => {
    const cases = { "Theatre of the Mind": () => { engine.api.theater = { active: () => true }; }, "used « without DAS »": () => { engine.api.vanilla = { is: () => true }; },
      "on the « without DAS » list": () => { engine.api.content = { of: () => ({ withoutDas: true, entry: null }) }; } };
    const { content } = engine.api;
    for ( const [label, set] of Object.entries(cases) ) {
      engine.api = { content }; plays.length = 0;
      set();
      expect(await playGuarded({ ...STRIKE, sourceToken: tokenAt() }), label).toBe(true);
      expect(effects().length, label).toBe(2);
      expect(awaitedTeleports(), label).toEqual([]);
    }
  });
  it("below the Full level, BLFX's macro does it; the aim of the other teleports does not concern it", async () => {
    engine.api.levelAtLeast = () => false;
    expect(await playGuarded({ ...STRIKE, sourceToken: tokenAt() })).toBe(false);
    expect([plays, awaitedTeleports()]).toEqual([[], []]);
    engine.api.levelAtLeast = () => true;
    planning = false;
    expect(await playGuarded({ ...STRIKE, sourceToken: tokenAt() })).toBe(true);
    expect(awaitedTeleports().length).toBe(1);
  });
});

describe("a spell of the 2014 SRD, which BLFX animates from another table", () => {
  const T = { dnd5e: { spell: { fly: { afterActiveEffects: none, deleteActiveEffects: none }, "mirror-image": { afterActiveEffects: none, afterRollFormula: none } } } };
  let played, play, rule;
  const spellOf = (name, slug) => ({ name, type: "spell", system: { identifier: name.toLowerCase().replace(" ", "-"), source: { slug } } });
  beforeEach(async () => {
    vi.resetModules();
    played = []; rule = null;
    const former = { dnd5e: { spell: { fly: { afterItemUse: { macro: p => played.push(["fly", p.playIntro]), defaultParams: { playIntro: false } } }, "mirror-image": { afterItemUse: { macro: () => played.push(["mirror"]) } } } } };
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => T, blfxLegacy: () => former }));
    engine = { active: true, api: { content: { of: () => ({ entry: rule ? { [rule]: {} } : {} }) } } };
    play = (await import("../module/scripts/runtime/blfx-guards.mjs")).playGuarded;
  });
  const ask = (key, trigger, item) => play({ key, trigger, item, sourceToken: tokenAt(), targetTokens: [] });

  it("both editions are asked to this module, at every trigger of the two tables", () => {
    const list = {};
    layGuards(list, { items: [], guards: BLFX_GUARDS, map: T, legacy: { dnd5e: { spell: { fly: { afterItemUse: none } } } }, version: "1" });
    expect(names(list.dnd5e.fly.cast).sort()).toEqual(["afterActiveEffects", "afterItemUse", "deleteActiveEffects"]);
    expect(names(list.dnd5e.fly.cast).every(t => list.dnd5e.fly.cast[t].animationData.command.includes("playGuarded"))).toBe(true);
  });
  it("2014: its own images at the use, never the macro that acts on the game", async () => {
    for ( const [key, name] of [["spell.fly", "Fly"], ["spell.mirror-image", "Mirror Image"]] ) {
      expect(await ask(key, "afterItemUse", spellOf(name, "srd-51"))).toBe(true);
      expect(await ask(key, "afterActiveEffects", spellOf(name, "srd-51"))).toBe(true);
    }
    expect(played).toEqual([["fly", false], ["mirror"]]);
  });
  it("2024: BLFX's own triggers as before, nothing at the one it does not have", async () => {
    expect(await ask("spell.mirror-image", "afterItemUse", spellOf("Mirror Image", "srd-52"))).toBe(true);
    expect(await ask("spell.mirror-image", "afterActiveEffects", spellOf("Mirror Image", "srd-52"))).toBe(false);
    expect(await ask("spell.fly", "deleteActiveEffects", spellOf("Fly", "srd-52"))).toBe(false);
    expect(played).toEqual([]);
  });
  it("2014 once DAS · Core has the rule: Fly as in 2024, nothing more at the use", async () => {
    rule = "takesFlight";
    expect(await ask("spell.fly", "afterItemUse", spellOf("Fly", "srd-51"))).toBe(true);
    expect(await ask("spell.fly", "afterActiveEffects", spellOf("Fly", "srd-51"))).toBe(true);
    expect(played).toEqual([]);
  });
  it("told as BLFX tells it: by its slug, else by its label", () => {
    expect([{ slug: "srd-51" }, { label: "SRD 5.1" }, { slug: "srd-52" }, { label: "PHB 2024" }, {}, null].map(fromSrd2014)).toEqual([true, true, false, false, false, false]);
  });
});

describe("BLFX's list on this client (runtime/blfx-list.mjs)", () => {
  const EXECUTOR = "modules/boss-loot-assets-premium/scripts/apps/BlfxMacroExecutor.js";
  let list, executor, warned, runtime, world, level, areas;
  const thing = (name, identifier, activity="Cast") => ({ type: "spell", name, system: { identifier, activities: { contents: [{ name: activity, type: "utility", _source: { name: activity } }] } } });
  beforeEach(async () => {
    list = {}; warned = []; world = [];
    executor = { getCustomAutoRecognition: () => list };
    vi.doMock(EXECUTOR, () => ({ BlfxMacroExecutor: executor }));
    vi.doMock("../module/scripts/runtime/blfxmap.mjs", () => ({ loadBlfxMap: async () => MAP, loadBlfxLegacy: async () => null, blfxLegacy: () => null }));
    vi.stubGlobal("foundry", { utils: { getRoute: p => p } });
    vi.stubGlobal("ui", { notifications: { warn: m => warned.push(m) } });
    Object.assign(game, { system: { id: "dnd5e" }, user: { isGM: true }, i18n: { localize: k => k }, actors: [], scenes: [], items: world,
      modules: { get: id => (id === "dnd5e-combat") ? engine : { active: true, version: "1" } } });
    // Never read: BLFX's setting « Custom Auto-Rec Updates » does not matter, nor who is the active GM.
    level = "full";
    areas = { default: 1 };
    game.settings = { get: (_m, key) => { if ( key === "automationLevel" ) return level; throw new Error("no setting is read"); },
      settings: new Map([["boss-loot-assets-premium.blfxDeleteTemplateAutoRec", areas]]) };
    vi.resetModules();
    runtime = await import("../module/scripts/runtime/blfx-list.mjs");
    runtime.registerBlfxList();
  });
  const has = slug => names(list.dnd5e).includes(slug);
  it("laid at ready on any client, for the items of the world", async () => {
    game.user.isGM = false;
    world.push(thing("Brume", "misty-step"));
    await runtime.guardBlfx();
    expect(has("brume") && has("misty-step")).toBe(true);
    expect(runtime.laidGuards()).toContain("brume.cast.afterItemUse");
    expect(warned).toEqual([]);
  });
  it("the actor of an unlinked token is built only when the token has a guarded item of its own", async () => {
    const built = [];
    const token = (id, items, { actorLink=false, own=items.map(i => ({ type: i.type, name: i.name, system: { identifier: i.system.identifier } })) }={}) => ({
      actorLink, _source: { delta: own && { items: own } },
      get delta() { built.push(id); return { _source: this._source.delta }; },
      get actor() { built.push(id); return { items }; } });
    game.scenes = [{ tokens: [
      token("untouched", [thing("Un", "misty-step")], { own: null }),
      token("other item", [thing("Bless", "bless")]),
      token("item removed", [], { own: [{ _id: "x", _tombstone: true }] }),
      token("linked", [thing("Deux", "misty-step")], { actorLink: true }),
      token("guarded", [thing("Brume", "misty-step")])
    ] }];
    await runtime.guardBlfx();
    expect([...new Set(built)]).toEqual(["guarded"]);
    expect(has("brume")).toBe(true);
    built.length = 0;
    call("createToken", token("placed", [thing("Bless", "bless")]));
    call("createToken", token("placed guarded", [thing("Trois", "misty-step")]));
    expect([...new Set(built)]).toEqual(["placed guarded"]);
    expect(has("trois")).toBe(true);
  });
  it("an item created, renamed or merely used under a new name is covered at once", async () => {
    await runtime.guardBlfx();
    call("createItem", thing("Un", "misty-step"));
    call("updateItem", thing("Deux", "misty-step"));
    call("dnd5e.preUseActivity", { item: thing("Trois", "misty-step") });
    call("createItem", thing("Bless", "bless"));
    expect(["un", "deux", "trois", "bless"].map(has)).toEqual([true, true, true, false]);
  });
  it("BLFX's deletion of areas starts at \"None\" while DAS · Core resolves the actions, at its own default otherwise", async () => {
    await runtime.guardBlfx();
    expect(areas.default).toBe(2);
    level = "essentials";
    expect(areas.default).toBe(1);
    level = "full"; engine.active = false;
    expect(areas.default).toBe(1);
  });
  it("BLFX starts a new list: laid again before it plays", async () => {
    world.push(thing("Brume", "misty-step"));
    await runtime.guardBlfx();
    list = {};
    call("createActiveEffect", {});
    expect(has("brume")).toBe(true);
  });
  it("BLFX changed so that the guards cannot be laid: the GM is told once, a player is not", async () => {
    executor.getCustomAutoRecognition = () => structuredClone(list);
    await runtime.guardBlfx();
    call("dnd5e.preUseActivity", { item: thing("Un", "misty-step") });
    expect(warned).toEqual(["DARSHANIM.Gardes.Echec"]);
  });
});
