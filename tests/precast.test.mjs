/** Precast (journal §35): the nature of an action, the setting, what an entry plays — and every shipped free name exists. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GROUPS, PRECAST, SUGGESTED } from "../module/scripts/data/precast.mjs";
import { defaultPrecast, firstPlayable, normalizePrecast, precastCategory, precastPlan, resetPrecastEntry, setPrecastChoice }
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
      ...SUGGESTED.sounds].filter(n => /^(jb2a|psfx)\./.test(n));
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
    expect(plan.animations).toEqual([{ name: "worlds/x/circle.webm", tint: false }]);
    expect(plan.sounds).toEqual([]);
    expect(plan.color).toBe("#112233");
    expect(plan.custom).toEqual({ animation: true, sound: true, color: true });
    v = setPrecastChoice(v, "spell.evo", "animation", "auto");
    expect(precastPlan(v, "spell.evo").animations.map(a => a.name)).toEqual(PRECAST["spell.evo"].animations.map(a => a.name));
    expect(resetPrecastEntry(v, "spell.evo").categories).toEqual({});
  });
  it("a shipped tintable animation chosen by hand keeps its tint; a switched-off group says so", () => {
    const tintable = PRECAST["spell.evo"].animations.find(a => a.tint).name;
    expect(precastPlan(setPrecastChoice(null, "spell.evo", "animation", tintable), "spell.evo").animations[0].tint).toBe(true);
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
