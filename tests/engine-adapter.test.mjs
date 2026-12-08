import { afterEach, describe, expect, it } from "vitest";
import {
  DOOR_UNLOCKED_HOOK, FEEDBACK_HOOK, MOVES_WILLINGLY_HOOK, NOISE_HOOK, RESOLUTION_HOOK, USAGE_HOOK, areaBurning,
  engineMessageFlags, engineResolves, engineTargeting, isEngineMark, smiteFlag
} from "../module/scripts/adapter/engine.mjs";

/** A fake `game` whose module list holds the engine (or not), with its `automationLevel` setting (or a failing read). */
function withEngine(mod, level="full") {
  globalThis.game = {
    modules: { get: id => ((id === "dnd5e-combat") ? mod : undefined) },
    settings: { get: (scope, key) => {
      if ( (scope !== "dnd5e-combat") || (key !== "automationLevel") || (level === null) ) throw new Error("not registered");
      return level;
    } }
  };
}

afterEach(() => {
  delete globalThis.game;
  delete globalThis.foundry;
});

describe("adapter/engine.mjs — the only reader of DAS · Core", () => {
  it("names the engine's hooks", () => {
    expect(RESOLUTION_HOOK).toBe("dnd5e-combat.resolution");
    expect(USAGE_HOOK).toBe("dnd5e-combat.usage");
    expect(NOISE_HOOK).toBe("dnd5e-combat.noise");
    expect(DOOR_UNLOCKED_HOOK).toBe("dnd5e-combat.doorUnlocked");
    expect(FEEDBACK_HOOK).toBe("dnd5e-combat.feedback");
    expect(MOVES_WILLINGLY_HOOK).toBe("dnd5e-combat.movesWillingly");
  });

  it("engineTargeting: the engine's targeting while active, else null", () => {
    const state = { activity: "Activity.x", kind: "area" };
    withEngine({ active: true, api: { ui: { targeting: () => state } } });
    expect(engineTargeting()).toBe(state);
    withEngine({ active: true, api: { ui: { targeting: () => null } } });
    expect(engineTargeting()).toBeNull();
    withEngine({ active: false, api: { ui: { targeting: () => state } } });
    expect(engineTargeting()).toBeNull();
    withEngine({ active: true, api: {} });
    expect(engineTargeting()).toBeUndefined();
    withEngine(undefined);
    expect(engineTargeting()).toBeNull();
  });

  it("engineResolves: active engine, not Theatre of the Mind, not « essentials »", () => {
    withEngine({ active: true, api: { theater: { active: () => false } } });
    expect(engineResolves()).toBe(true);
    withEngine({ active: true, api: { theater: { active: () => false } } }, "essentials");
    expect(engineResolves()).toBe(false);
    withEngine({ active: true, api: { theater: { active: () => true } } });
    expect(engineResolves()).toBe(false);
    withEngine({ active: true, api: { theater: { active: () => { throw new Error("boom"); } } } });
    expect(engineResolves()).toBe(true);
    withEngine({ active: true, api: {} }, null);
    expect(engineResolves()).toBe(true);
    withEngine({ active: false, api: {} });
    expect(engineResolves()).toBe(false);
    withEngine(undefined);
    expect(engineResolves()).toBe(false);
  });

  it("reads the engine's flags on chat cards", () => {
    const smite = { item: "Item.a", target: "Token.b" };
    const message = { flags: { "dnd5e-combat": { smite, sneak: { target: "Token.b" } } },
      getFlag: (scope, key) => message.flags[scope]?.[key] };
    expect(smiteFlag(message)).toBe(smite);
    expect(smiteFlag({})).toBeUndefined();
    expect(engineMessageFlags(message)).toBe(message.flags["dnd5e-combat"]);
    expect(engineMessageFlags({ flags: {} })).toEqual({});
  });

  it("isEngineMark: an effect flagged flags.dnd5e-combat.mark", () => {
    expect(isEngineMark({ flags: { "dnd5e-combat": { mark: { item: "Item.a" } } } })).toBe(true);
    expect(isEngineMark({ flags: { "dnd5e-combat": {} } })).toBe(false);
    expect(isEngineMark({ flags: {} })).toBe(false);
    expect(isEngineMark(null)).toBe(false);
  });

  it("areaBurning: an update setting flags.dnd5e-combat.area.burning", () => {
    globalThis.foundry = { utils: { getProperty: (object, key) => key.split(".").reduce((o, k) => o?.[k], object) } };
    expect(areaBurning({ flags: { "dnd5e-combat": { area: { burning: true } } } })).toBe(true);
    expect(areaBurning({ flags: { "dnd5e-combat": { area: {} } } })).toBeUndefined();
    expect(areaBurning({ shapes: [] })).toBeUndefined();
  });
});
