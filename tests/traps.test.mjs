import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { checkTrapPart, trapKeys, trapLeft, trapParts } from "../module/scripts/core/traps.mjs";
import { trapUses } from "../module/scripts/core/trap-uses.mjs";
import { BY_DAMAGE, TRAPS } from "../module/scripts/data/traps.mjs";

const file = path.resolve(import.meta.dirname, "../prive/docs/catalogue-blfx.json");
const names = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).map(c => c.name) : null;
const inCatalogue = name => names.includes(name) || names.some(n => n.startsWith(`${name}.`));
// Pack 02 names (`blfx02.*`) are not in the catalogue: read from BLFX's installed assets pack 02 (premium, never copied), if any.
const PACK02 = path.join(process.env.FOUNDRY_DATA ?? "F:/Foundry V14/Data", "modules/blfx-assets-pack02/scripts/resources.js");
const pack02 = await (async () => {
  if ( !fs.existsSync(PACK02) ) return null;
  const { database, createDatabase } = await import(pathToFileURL(PACK02).href);
  await createDatabase("modules");
  const out = [];
  const walk = (node, keys) => {
    if ( (typeof node === "string") || Array.isArray(node) ) return out.push(["blfx02", ...keys].join("."));
    for ( const [k, v] of Object.entries(node ?? {}) ) if ( !k.startsWith("_") ) walk(v, [...keys, k]);
  };
  walk(database, []);
  return out;
})();

const all = [...Object.entries(TRAPS), ...Object.entries(BY_DAMAGE)]
  .flatMap(([key, parts]) => parts.map((p, i) => [`${key}[${i}]`, p]));

describe("table des pièges", () => {
  it("couvre les pièges du DMG 2024", () => {
    for ( const id of ["dmgPoisonedDarts", "dmgFireCastingSt", "dmgFireballFungu", "dmgCollapsingRoo", "dmgFallingNetTra",
      "dmgHiddenPitTrap", "dmgPoisonedNeedl", "dmgQuicksandPit0", "dmgRollingStoneT", "dmgSpikedPitTrap"] ) {
      expect(TRAPS[id]?.length, id).toBeGreaterThan(0);
    }
  });
  it.each(all)("%s : forme", (label, part) => expect(checkTrapPart(part, label)).toEqual([]));
  it.skipIf(!names).each(all)("%s : animation et son au catalogue (prive/docs)", (_, part) => {
    expect(inCatalogue(part.animation), part.animation).toBe(true);
    if ( part.sound ) expect(inCatalogue(part.sound), part.sound).toBe(true);
  });
});

describe("force traps: the pack 02 shockwave, the plain impact without it", () => {
  it("prefers the shockwave and keeps today's impact", () => {
    expect(BY_DAMAGE.force[0]).toMatchObject({ prefer: "blfx02.impact.shockwave.01.color01", animation: "blfx.spell.impact.damage.force.1.color1" });
    expect(all.filter(([, p]) => p.prefer).map(([l]) => l)).toEqual(["force[0]"]);
  });
  it.skipIf(!pack02)("the preferred name is in the installed pack 02", () => {
    for ( const [, p] of all.filter(([, part]) => part.prefer) ) expect(pack02, p.prefer).toContain(p.prefer);
  });
});

describe("choix des animations d'un piège", () => {
  it("clés : l'id, puis l'id de la source de compendium", () => {
    expect(trapKeys({ id: "abc", sourceId: "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgPoisonedDarts" }))
      .toEqual(["abc", "dmgPoisonedDarts"]);
    expect(trapKeys({ id: "dmgPoisonedDarts" })).toEqual(["dmgPoisonedDarts"]);
    expect(trapKeys({})).toEqual([]);
  });
  it("un piège du DMG importé sous un autre id garde ses animations", () => {
    expect(trapParts({ id: "x1", sourceId: "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgFallingNetTra" }, TRAPS, BY_DAMAGE))
      .toBe(TRAPS.dmgFallingNetTra);
  });
  it("sans entrée : l'impact du premier type de dégâts connu ; sans dégâts : rien", () => {
    expect(trapParts({ id: "maison", damageTypes: ["fire"] }, TRAPS, BY_DAMAGE)).toBe(BY_DAMAGE.fire);
    expect(trapParts({ id: "maison", damageTypes: ["weird", "cold"] }, TRAPS, BY_DAMAGE)).toBe(BY_DAMAGE.cold);
    expect(trapParts({ id: "maison" }, TRAPS, BY_DAMAGE)).toEqual([]);
  });
  it("refuse une partie mal formée", () => {
    expect(checkTrapPart({ at: "sky", animation: "x", delay: -1 }, "p")).toHaveLength(3);
  });
});

describe("what the GM chose for a trap", () => {
  const pick = src => ({ mode: "pick", src }), auto = { mode: "auto", src: "" }, none = { mode: "none", src: "" }, token = {};
  it.each([
    ["nothing said, an older emitter: both ours", {}, true, true],
    ["« default » everywhere: both ours", { animation: auto, sound: auto, onTrap: { animation: auto, sound: auto }, token }, true, true],
    ["an image in the zone: ours is not played, our sound is", { animation: pick("a.webm"), sound: auto }, false, true],
    ["a sound in the zone: our image alone", { sound: pick("a.ogg") }, true, false],
    ["« none », twice: nothing", { animation: none, sound: none }, false, false],
    ["an image on the trap: added to ours", { onTrap: { animation: pick("a.webm") }, token }, true, true],
    ["a sound on the trap: in place of ours", { onTrap: { sound: pick("a.ogg") }, token }, true, false],
    ["a sound on the trap that a chest does not play: ours", { onTrap: { sound: pick("a.ogg") } }, true, true],
    ["« choose a file » with no file yet: ours", { animation: pick(" "), sound: pick("") }, true, true]
  ])("%s", (_, payload, visual, sound) => expect(trapLeft(payload)).toEqual({ visual, sound }));
});

describe("the use of a trap's activity, already played as a trap", () => {
  const make = () => { let t = 0; return { uses: trapUses({ now: () => t, delay: 100 }), wait: ms => { t += ms; } }; };
  it("its card, as often as it is asked; the same activity used by hand later is not a trap's", () => {
    const { uses } = make();
    uses.announce("act");
    expect([uses.has("card1", "other"), uses.has("card1", "act"), uses.has("card1", "act"), uses.has("card2", "act")]).toEqual([false, true, true, false]);
  });
  it("struck twice: both cards", () => {
    const { uses } = make();
    uses.announce("act"); expect(uses.has("card1", "act")).toBe(true);
    uses.announce("act"); expect(uses.has("card2", "act")).toBe(true);
    expect(uses.has("card1", "act")).toBe(true);
  });
  it("a trap that struck nobody opened no card: forgotten", () => {
    const { uses, wait } = make();
    uses.announce("act"); wait(101);
    expect(uses.has("card1", "act")).toBe(false);
  });
});
