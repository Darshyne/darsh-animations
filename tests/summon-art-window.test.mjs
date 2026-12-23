/** The « Look of the summon » window goes with its tokens: once none is left, there is nothing to change the look of. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askSummonArt } from "../module/scripts/ui/summon-art-window.mjs";
import { onSummoned } from "../module/scripts/runtime/summon-art.mjs";

const BLUE = { name: "jb2a.arcane_hand.blue", file: "blue.webm", label: "blue" };
const GREEN = { name: "jb2a.arcane_hand.green", file: "green.webm", label: "green" };
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

let hooks, scene, dialog, wait;
const token = id => ({ id, documentName: "Token", parent: scene, canUserModify: () => true, texture: { src: "original.svg" }, flags: {} });
/** The token leaves the scene, then the hook runs, as in the core. */
function remove(t, operation={}) {
  scene.tokens.delete(t.id);
  for ( const fn of [...(hooks.deleteToken ?? [])] ) fn(t, operation);
}

beforeEach(() => {
  hooks = {};
  scene = { tokens: new Map(), updateEmbeddedDocuments: vi.fn().mockResolvedValue([]) };
  vi.stubGlobal("Hooks", { on: (hook, fn) => { (hooks[hook] ??= []).push(fn); return fn; }, off: (hook, fn) => { hooks[hook] = hooks[hook].filter(f => f !== fn); } });
  vi.stubGlobal("game", { user: {}, i18n: { localize: k => k, format: k => k }, modules: new Map([["jb2a_patreon", { active: true }]]),
    settings: { get: (_scope, key) => key === "sources" ? { order: ["jb2a"], off: [], domains: { summons: true } } : true } });
  wait = vi.fn(options => new Promise(resolve => {
    dialog = { element: { querySelector: () => null }, close: vi.fn(async () => resolve(null)), answer: resolve };
    queueMicrotask(() => options.render({}, dialog));
  }));
  vi.stubGlobal("foundry", { utils: { escapeHTML: s => s }, applications: { api: { DialogV2: { wait } } } });
  vi.stubGlobal("Sequence", class {});
  vi.stubGlobal("Sequencer", { Database: { flattenedEntriesAdvanced: [GREEN, BLUE].map(v => ({ path: v.name, file: v.file })) } });
  vi.stubGlobal("CONST", { DEFAULT_TOKEN: "original.svg" });
  vi.stubGlobal("fromUuid", vi.fn().mockResolvedValue({ prototypeToken: { texture: { src: "original.svg" } } }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the window « Look of the summon »", () => {
  const ask = tokens => askSummonArt({ entry: {}, variants: [GREEN, BLUE], current: GREEN, tokens });
  const place = (...ids) => ids.map(id => { const t = token(id); scene.tokens.set(id, t); return t; });

  it("closes when its token is deleted, and listens to nothing afterwards", async () => {
    const [hand] = place("hand");
    const answer = ask([hand]);
    await settle();
    remove(hand);
    expect(await answer).toBeNull();
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(hooks.deleteToken).toHaveLength(0);
  });

  it("stays while one of its tokens is left; another token's deletion does not count", async () => {
    const [a, b, other] = place("a", "b", "other");
    const answer = ask([a, b]);
    await settle();
    remove(other); remove(a);
    expect(dialog.close).not.toHaveBeenCalled();
    remove(b);
    expect(await answer).toBeNull();
  });

  it("a token gone to another scene is followed: the window stays, and closes when it goes from there", async () => {
    const [hand] = place("hand");
    const there = { id: "hand2", parent: { tokens: new Set(["hand2"]) } };
    vi.stubGlobal("fromUuidSync", uuid => (uuid === "Scene.there.Token.hand2" ? there : null));
    const answer = ask([hand]);
    await settle();
    remove(hand, { replacements: { hand: "Scene.there.Token.hand2" } });
    expect(dialog.close).not.toHaveBeenCalled();
    there.parent.tokens.delete("hand2");
    for ( const fn of [...hooks.deleteToken] ) fn(there, {});
    expect(await answer).toBeNull();
  });

  it("closes as it is drawn when the token went meanwhile", async () => {
    const [hand] = place("hand");
    const answer = ask([hand]);
    remove(hand);
    expect(await answer).toBeNull();
  });

  it("answered: the choice is given back, the hook is gone", async () => {
    const answer = ask(place("hand"));
    await settle();
    dialog.answer(BLUE);
    expect(await answer).toBe(BLUE);
    expect(hooks.deleteToken).toHaveLength(0);
  });
});

describe("a summon that is gone", () => {
  const actor = () => ({ isOwner: true, getFlag: () => null, setFlag: vi.fn().mockResolvedValue() });
  const summon = caster => ({ item: { system: { identifier: "mage-hand" }, name: "Mage Hand" }, actor: caster });
  const profile = { uuid: "Compendium.dnd5e.actors24.Actor.phbsplMageHand00" };

  it("a window closed by the deletion is no choice: nothing is remembered", async () => {
    const caster = actor(), hand = token("hand");
    scene.tokens.set("hand", hand);
    await onSummoned(summon(caster), profile, [hand]);
    await settle();
    remove(hand);
    await settle();
    expect(dialog.close).toHaveBeenCalled();
    expect(caster.setFlag).not.toHaveBeenCalled();
  });

  it("sent to another scene with the window open: the look picked is put on it there, and remembered", async () => {
    const caster = actor(), hand = token("hand");
    scene.tokens.set("hand", hand);
    const other = { tokens: new Map(), updateEmbeddedDocuments: vi.fn().mockResolvedValue([]) };
    const there = { ...token("hand"), parent: other };
    other.tokens.set("hand", there);
    vi.stubGlobal("fromUuidSync", () => there);
    await onSummoned(summon(caster), profile, [hand]);
    await settle();
    remove(hand, { replacements: { hand: "Scene.other.Token.hand" } });
    dialog.answer(BLUE);
    await settle();
    expect(other.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({ _id: "hand", "texture.src": "blue.webm" })]);
    expect(caster.setFlag).toHaveBeenCalledWith("darsh-animations", "summonArt.mage-hand", BLUE.name);
  });

  it("opposite: closed by the user with the token there, the look on it is remembered, as before", async () => {
    const caster = actor(), hand = token("hand");
    scene.tokens.set("hand", hand);
    await onSummoned(summon(caster), profile, [hand]);
    await settle();
    await dialog.close();
    await settle();
    expect(caster.setFlag).toHaveBeenCalledWith("darsh-animations", "summonArt.mage-hand", GREEN.name);
  });

  it("an unlinked caster whose token is gone: nothing is written on it", async () => {
    const caster = Object.assign(actor(), { token: token("caster") }), hand = token("hand");
    scene.tokens.set("hand", hand);
    await onSummoned(summon(caster), profile, [hand]);
    await settle();
    await dialog.close();
    await settle();
    expect(caster.setFlag).not.toHaveBeenCalled();
  });

  it("gone before the window: none opens", async () => {
    await onSummoned(summon(actor()), profile, [token("hand")]);
    expect(wait).not.toHaveBeenCalled();
  });
});
