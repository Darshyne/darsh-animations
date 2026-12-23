/**
 * The image is in the token's data before the token exists: changed right after, while the core draws the token for the first time, it made
 * the core read a mesh that is not there yet (« #updatePadding … reading 'texture' »).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onSummoned, registerSummonArt } from "../module/scripts/runtime/summon-art.mjs";
import { askSummonArt } from "../module/scripts/ui/summon-art-window.mjs";

vi.mock("../module/scripts/ui/summon-art-window.mjs", async original => ({ ...await original(), askSummonArt: vi.fn().mockResolvedValue(null) }));

const UUID = "Compendium.dnd5e.actors24.Actor.phbsplMageHand00";
const FLAG = "darsh-animations";
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

let hooks, scene, activity, profile;
const fire = (hook, ...args) => (hooks[hook] ?? []).forEach(fn => fn(...args));
/** What dnd5e is about to create, with dotted keys written as `mergeObject` does. */
const data = (src="original.svg") => ({ texture: { src, tint: "#ea5a2a", scaleX: 1, scaleY: 1 }, ring: { enabled: true }, flags: {} });
const token = (source, object) => ({ id: "hand", documentName: "Token", parent: scene, canUserModify: () => true, object, ...source });
function merge(target, changes) {
  for ( const [key, value] of Object.entries(changes) ) {
    const path = key.split("."), last = path.pop();
    path.reduce((o, k) => (o[k] ??= {}), target)[last] = value;
  }
  return target;
}

beforeEach(() => {
  hooks = {};
  scene = { updateEmbeddedDocuments: vi.fn().mockResolvedValue([]) };
  vi.stubGlobal("Hooks", { on: (hook, fn) => { (hooks[hook] ??= []).push(fn); return fn; }, off: (hook, fn) => { hooks[hook] = hooks[hook].filter(f => f !== fn); } });
  vi.stubGlobal("game", { user: {}, modules: new Map([["jb2a_patreon", { active: true }]]), settings: { register: () => {},
    get: (_scope, key) => key === "sources" ? { order: ["jb2a"], off: [], domains: { summons: true } } : true } });
  vi.stubGlobal("Sequence", class {});
  vi.stubGlobal("Sequencer", { Database: { flattenedEntriesAdvanced: [
    { path: "jb2a.arcane_hand.green", file: "green.webm" }, { path: "jb2a.arcane_hand.blue", file: "blue.webm" }] } });
  vi.stubGlobal("CONST", { DEFAULT_TOKEN: "original.svg" });
  vi.stubGlobal("foundry", { utils: { mergeObject: merge } });
  vi.stubGlobal("fromUuid", vi.fn().mockResolvedValue({ prototypeToken: { texture: { src: "original.svg" } } }));
  activity = { item: { system: { identifier: "mage-hand" }, name: "Mage Hand" }, actor: { isOwner: false, getFlag: () => null } };
  profile = { uuid: UUID };
  registerSummonArt();
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("the image of a summon, before its token is created", () => {
  it("in the data dnd5e creates the token from; nothing is written on the token afterwards, the choice is still offered", async () => {
    fire("dnd5e.preSummon", activity, profile);
    await settle();
    const source = data();
    fire("dnd5e.summonToken", activity, profile, source);
    expect(source.texture).toMatchObject({ src: "green.webm", tint: "#ffffff" });
    expect(source.ring.enabled).toBe(false);
    expect(source.flags[FLAG].summonArt).toMatchObject({ name: "jb2a.arcane_hand.green", from: { src: "original.svg", tint: "#ea5a2a", ring: true } });
    fire("dnd5e.postSummon", activity, profile, [token(source)]);
    await settle();
    expect(scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
    expect(askSummonArt).toHaveBeenCalledTimes(1);
  });

  it("another variant picked in the window: written on the token, the image to go back to is the compendium's", async () => {
    askSummonArt.mockResolvedValueOnce({ name: "jb2a.arcane_hand.blue", file: "blue.webm" });
    fire("dnd5e.preSummon", activity, profile);
    await settle();
    const source = data();
    fire("dnd5e.summonToken", activity, profile, source);
    scene.tokens = new Map([["hand", {}]]);
    fire("dnd5e.postSummon", activity, profile, [token(source)]);
    await settle();
    const [, [update]] = scene.updateEmbeddedDocuments.mock.calls[0];
    expect(update["texture.src"]).toBe("blue.webm");
    expect(update[`flags.${FLAG}.summonArt`].from.src).toBe("original.svg");
  });

  it("opposite: an image chosen by the GM is left alone, before and after", async () => {
    fire("dnd5e.preSummon", activity, profile);
    await settle();
    const source = data("worlds/x/my-hand.webp");
    fire("dnd5e.summonToken", activity, profile, source);
    fire("dnd5e.postSummon", activity, profile, [token(source)]);
    await settle();
    expect(source.texture.src).toBe("worlds/x/my-hand.webp");
    expect(scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
  });

  /** « Assign Token » on the world copy of the summoned actor: the core copies the whole token, our flag with it. */
  const assigned = src => ({ ...data(src), flags: { [FLAG]: { summonArt: { key: "mage-hand", name: "jb2a.arcane_hand.green", file: "green.webm",
    from: { src: "original.svg", tint: "#ea5a2a", scaleX: 1, scaleY: 1, ring: true } } } } });

  it("the GM's image on a token that wore ours, assigned to the actor with our flag: left alone, before and after", async () => {
    fire("dnd5e.preSummon", activity, profile);
    await settle();
    const source = assigned("worlds/x/my-hand.webp");
    fire("dnd5e.summonToken", activity, profile, source);
    fire("dnd5e.postSummon", activity, profile, [token(source)]);
    await settle();
    expect(source.texture.src).toBe("worlds/x/my-hand.webp");
    expect(scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
  });

  it("opposite: our image assigned as it is stays ours, the last variant picked goes on, the image to go back to is kept", async () => {
    activity.actor.getFlag = () => "jb2a.arcane_hand.blue";
    fire("dnd5e.preSummon", activity, profile);
    await settle();
    const source = assigned("green.webm");
    fire("dnd5e.summonToken", activity, profile, source);
    expect(source.texture.src).toBe("blue.webm");
    expect(source.flags[FLAG].summonArt).toMatchObject({ file: "blue.webm", from: { src: "original.svg" } });
  });

  it("the compendium's image given back to the token, our flag still there: ours goes on again, even late", async () => {
    await onSummoned(activity, profile, [token(assigned("original.svg"))]);
    expect(scene.updateEmbeddedDocuments).toHaveBeenCalledTimes(1);
  });

  it("the compendium's actor is read again at each summon: its new image is not taken for the GM's choice", async () => {
    fire("dnd5e.preSummon", activity, profile);
    await settle();
    fromUuid.mockResolvedValue({ prototypeToken: { texture: { src: "new.svg" } } });
    fire("dnd5e.preSummon", activity, profile);
    await settle();
    const source = data("new.svg");
    fire("dnd5e.summonToken", activity, profile, source);
    expect(source.texture.src).toBe("green.webm");
  });

  it("the compendium's actor not loaded in time: the image waits for the token's first drawing", async () => {
    const object = { mesh: null };
    const placed = token(data(), object);
    const done = onSummoned(activity, profile, [placed]);
    await settle();
    expect(scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
    object.mesh = {};
    fire("drawToken", object);
    await done;
    expect(scene.updateEmbeddedDocuments).toHaveBeenCalledTimes(1);
  });
});
