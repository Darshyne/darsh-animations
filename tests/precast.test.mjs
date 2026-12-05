/** Precast (journal §35): the nature of an action, the setting, what an entry plays — and every shipped free name exists. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GROUPS, LOOKS, PRECAST, PRECAST_TIMING, SCHOOL_CIRCLES, SUGGESTED } from "../module/scripts/data/precast.mjs";
import { defaultPrecast, firstPlayable, hsl, normalizePrecast, precastCategory, precastPlan, recolour, resetPrecastEntry, setPrecastChoice }
  from "../module/scripts/core/precast.mjs";

const read = file => JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../docs", file), "utf8")).entries;
const leaves = new Set([...read("catalogue-jb2a.json"), ...read("catalogue-psfx.json")].map(e => e.name));
const exists = name => leaves.has(name) || [...leaves].some(l => l.startsWith(`${name}.`));

describe("precast: nature of an action", () => {
  it("a spell goes by its school, whatever its activity", () => {
    expect(precastCategory({ itemType: "spell", school: "evo", activityType: "attack", attackType: "ranged" })).toBe("spell.evo");
    expect(precastCategory({ itemType: "spell", school: "abj", activityType: "utility" })).toBe("spell.abj");
    expect(precastCategory({ itemType: "spell", school: "homebrew" })).toBe("spell.other");
    expect(precastCategory({ itemType: "spell" })).toBe("spell.other");
  });
  it("an attack that is not a spell is melee or ranged; a thrown weapon is ranged", () => {
    expect(precastCategory({ itemType: "weapon", activityType: "attack", attackType: "melee" })).toBe("attack.melee");
    expect(precastCategory({ itemType: "weapon", activityType: "attack", attackType: "ranged" })).toBe("attack.ranged");
    expect(precastCategory({ itemType: "weapon", activityType: "attack", attackType: "melee", thrown: true })).toBe("attack.ranged");
    expect(precastCategory({ itemType: "feat", activityType: "attack" })).toBe("attack.melee");
  });
  it("the rest: a heal, an item, a feature", () => {
    expect(precastCategory({ itemType: "feat", activityType: "heal" })).toBe("other.heal");
    expect(precastCategory({ itemType: "consumable", activityType: "heal" })).toBe("other.heal");
    expect(precastCategory({ itemType: "consumable", activityType: "utility" })).toBe("other.item");
    expect(precastCategory({ itemType: "feat", activityType: "save" })).toBe("other.feature");
  });
  it("every nature the function can name has its entry, and every entry a known group", () => {
    for ( const school of ["abj", "con", "div", "enc", "evo", "ill", "nec", "trs"] ) expect(PRECAST[`spell.${school}`]).toBeTruthy();
    for ( const [key, entry] of Object.entries(PRECAST) ) {
      expect(GROUPS, key).toContain(entry.group);
      expect(entry.color, key).toMatch(/^#[0-9a-f]{6}$/);
      expect(["circle", "pulse"], key).toContain(entry.shape);
    }
  });
});

describe("precast: shipped names", () => {
  it("every free animation and sound exists in JB2A (free) or PSFX", () => {
    const names = [...Object.values(PRECAST).flatMap(e => [...e.animations.map(a => a.name), ...e.sounds]), ...SUGGESTED.animations,
      ...SUGGESTED.sounds, ...Object.values(SCHOOL_CIRCLES), ...Object.keys(LOOKS)].filter(n => /^(jb2a|psfx)\./.test(n));
    expect(names.length).toBeGreaterThan(20);
    expect([...new Set(names)].filter(n => !exists(n))).toEqual([]);
  });
  it("every entry that shows something ends on the built-in drawing: it plays without any library", () => {
    for ( const [key, entry] of Object.entries(PRECAST) ) {
      if ( entry.animations.length ) expect(entry.animations.at(-1).name, key).toBe("native");
    }
  });
});

describe("precast: setting", () => {
  it("null gives the default; unknown keys, default choices and bad colours are dropped; the volume stays in 0–1", () => {
    expect(normalizePrecast(null)).toEqual(defaultPrecast());
    const v = normalizePrecast({ groups: { attack: false, nonsense: false }, volume: 7,
      categories: { "spell.evo": { animation: "auto", sound: " none ", color: "red" }, "spell.xyz": { animation: "none" },
        "attack.melee": { color: PRECAST["attack.melee"].color } } });
    expect(v.groups).toEqual({ spell: true, attack: false, other: true });
    expect(v.volume).toBe(1);
    expect(v.categories).toEqual({ "spell.evo": { sound: "none" } });
  });
  it("a choice replaces the shipped list; none empties it; auto comes back to it", () => {
    let v = setPrecastChoice(null, "spell.evo", "animation", "worlds/x/circle.webm");
    v = setPrecastChoice(v, "spell.evo", "sound", "none");
    v = setPrecastChoice(v, "spell.evo", "color", "#112233");
    const plan = precastPlan(v, "spell.evo");
    expect(plan.animations).toEqual([{ name: "worlds/x/circle.webm" }]);
    expect(plan.sounds).toEqual([]);
    expect(plan.color).toBe("#112233");
    expect(plan.custom).toEqual({ animation: true, sound: true, color: true });
    v = setPrecastChoice(v, "spell.evo", "animation", "auto");
    expect(precastPlan(v, "spell.evo").animations.map(a => a.name)).toEqual(PRECAST["spell.evo"].animations.map(a => a.name));
    expect(resetPrecastEntry(v, "spell.evo").categories).toEqual({});
  });
  it("an animation chosen by hand keeps what is known of its file; a switched-off group says so", () => {
    const [name, look] = Object.entries(LOOKS).find(([, l]) => l.overlap && l.tone);
    expect(precastPlan(setPrecastChoice(null, "attack.melee", "animation", name), "attack.melee").animations).toEqual([{ name, ...look }]);
    expect(precastPlan({ groups: { attack: false } }, "attack.melee").on).toBe(false);
    expect(precastPlan(null, "attack.melee").sounds).toEqual([]);
    expect(precastPlan(null, "nope")).toBeNull();
  });
  it("the first installed name plays; the built-in drawing always can", () => {
    const list = PRECAST["spell.abj"].animations;
    expect(firstPlayable(list, () => false).name).toBe("native");
    expect(firstPlayable(list, n => n.startsWith("blfx.")).name).toMatch(/^blfx\./);
    expect(firstPlayable(list, () => true).name).toMatch(/^jb2a\./);
    expect(firstPlayable(["a", "b"], n => n === "b")).toEqual({ name: "b" });
    expect(firstPlayable([], () => true)).toBeNull();
  });
});

describe("precast: independent of the animation of the action itself", () => {
  // User's decision, 2026-12-05: the precast plays between the click and the launch whatever library animates the spell afterwards.
  const runtime = fs.readFileSync(path.resolve(import.meta.dirname, "../module/scripts/runtime/precast.mjs"), "utf8");
  it("the runtime does not ask whether BLFX animates the spell", () => {
    expect(runtime).not.toMatch(/blfxmap\.mjs/);
    expect(runtime).not.toMatch(/blfxPlays|blfxActive/);
  });
  it("no reason to skip a use names an animation library", () => {
    const reasons = [...runtime.matchAll(/skipped:\s*["'`]([^"'`]*)/g)].map(m => m[1]);
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.filter(r => /blfx|jb2a|automated animations|casting/i.test(r))).toEqual([]);
  });
});

describe("precast: the defaults chosen by the user (2026-12-05)", () => {
  const first = (key, known) => firstPlayable(precastPlan(null, key).animations, known);
  const jb2a = n => n.startsWith("jb2a."), blfx = n => n.startsWith("blfx.");
  it("every spell: the strands of energy with JB2A, the flare of light with BLFX alone, in the school's colour", () => {
    for ( const key of Object.keys(PRECAST).filter(k => k.startsWith("spell.")) ) {
      expect(first(key, jb2a), key).toMatchObject({ name: "jb2a.energy_strands.complete.blue.01", recolor: expect.any(String) });
      expect(first(key, blfx), key).toMatchObject({ name: "blfx.spell.cast.light_flare.2.center.color1", tone: true, overlap: 2000 });
      expect(first(key, () => false).name, key).toBe("native");
    }
  });
  it("weapon attacks: the marker with JB2A, the wind with BLFX alone, in the files' own colours", () => {
    for ( const key of ["attack.melee", "attack.ranged"] ) {
      expect(first(key, jb2a)).toEqual({ name: "jb2a.markers.01.blueyellow" });
      expect(first(key, blfx)).toEqual({ name: "blfx.spell.template.circle.emanating.aura9.loop.air_wind2.color8", overlap: 3000 });
    }
  });
  it("the four defaults and each school's circle are offered in the lists", () => {
    for ( const name of Object.keys(LOOKS).filter(n => n !== "native") ) expect(SUGGESTED.animations, name).toContain(name);
    expect(Object.keys(SCHOOL_CIRCLES)).toHaveLength(8);
  });
  it("20 % larger than the first version", () => {
    expect(PRECAST_TIMING.scale.circle).toBeCloseTo(1.7 * 1.2);
    expect(PRECAST_TIMING.scale.pulse).toBeCloseTo(1.7 * 1.2);
  });
});

describe("precast: recolouring a file towards a colour", () => {
  it("reads a colour", () => {
    expect(Math.round(hsl("#ff0000").h)).toBe(0);
    expect(Math.round(hsl("#0000ff").h)).toBe(240);
    expect(hsl("#808080").s).toBe(0);
  });
  it("turns the hue the short way; never raises the saturation, drains it for a pale target", () => {
    expect(recolour("#0000ff", "#ff0000")).toEqual({ hue: 120, saturate: 0 });
    expect(recolour("#ff0000", "#0000ff").hue).toBe(-120);
    expect(recolour("#79abcf", "#79abcf").hue).toBe(0);
    expect(recolour("#79abcf", "#e6e6e6")).toEqual({ hue: 0, saturate: -1 });
    for ( const [key, entry] of Object.entries(PRECAST) ) {
      const turn = recolour("#b7f6c4", entry.color);
      expect(turn.saturate, key).toBeLessThanOrEqual(0);
      expect(turn.saturate, key).toBeGreaterThanOrEqual(-1);
    }
    expect(recolour("#79abcf", PRECAST["spell.evo"].color).saturate).toBe(0);
    expect(recolour("#79abcf", PRECAST["spell.div"].color).saturate).toBeLessThan(-0.5);
  });
});
