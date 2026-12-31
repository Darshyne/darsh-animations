/**
 * BLFX's casting sound that starts after the area is placed (runtime/casting.mjs): stopped as soon as it loads, on each client.
 * Sequencer drops the accents of a sound's name before it announces it (`createSequencerSound`) and when it looks one up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRegionPlaced, onSoundStarting } from "../module/scripts/runtime/casting.mjs";

const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const parent = {};
const region = { flags: { dnd5e: { activity: "Actor.a.Item.i.Activity.x" } }, parent };
let running, itemName;

beforeEach(() => {
  vi.useFakeTimers();
  running = new Set();
  vi.stubGlobal("game", { user: { id: "gm" }, modules: new Map([["boss-loot-assets-premium", { active: true }]]) });
  vi.stubGlobal("Sequence", class {});
  vi.stubGlobal("Sequencer", { SoundManager: {
    getSounds: ({ name }) => [...running].filter(n => n === plain(name)),
    endSounds: async ({ name }) => { running.delete(plain(name)); }
  } });
  vi.stubGlobal("fromUuidSync", () => null);
  vi.stubGlobal("fromUuid", async () => ({ item: { name: itemName }, actor: { getActiveTokens: () => [{ id: "tok", parent }] } }));
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("a casting sound that starts after the area is placed", () => {
  it.each(["Lightning Bolt", "Mains brûlantes", "Éclair"])("%s: stopped as soon as it is loaded", async name => {
    itemName = name;
    await onRegionPlaced(region, "gm");
    const announced = plain(`Sound-${name}-tok`);
    running.add(announced);
    expect(await onSoundStarting({ name: announced })).toEqual({ ended: announced });
    expect(running.size).toBe(0);
  });

  it("another sound goes on", async () => {
    itemName = "Éclair";
    await onRegionPlaced(region, "gm");
    running.add("Sound-Other-tok");
    expect(await onSoundStarting({ name: "Sound-Other-tok" })).toEqual({ skipped: "not expected" });
    expect(running.size).toBe(1);
  });
});
