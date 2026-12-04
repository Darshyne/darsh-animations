import { describe, expect, it } from "vitest";
import { areaLevelPlacement } from "../module/scripts/core/levels.mjs";

describe("area effects on V14 scene levels", () => {
  it("takes the area's levels first", () => {
    expect(areaLevelPlacement({ levels: ["under"], elevation: { bottom: -10, top: 0 }, sceneLevels: ["under", "ground"] }))
      .toEqual({ levels: ["under"] });
  });
  it("else its elevation range (an underground level from -10 to 0 ft no longer reads as elevation 0)", () => {
    expect(areaLevelPlacement({ elevation: { bottom: -10, top: 0 }, sceneLevels: ["under", "ground"] })).toEqual({ elevation: [-10, 0] });
  });
  it("an open bound stays open", () => {
    expect(areaLevelPlacement({ elevation: { bottom: 10, top: null } })).toEqual({ elevation: [10, Infinity] });
    expect(areaLevelPlacement({ elevation: { bottom: null, top: 0 } })).toEqual({ elevation: [-Infinity, 0] });
  });
  it("an unbounded area on no level is seen on every level of the scene", () => {
    expect(areaLevelPlacement({ elevation: { bottom: null, top: null }, sceneLevels: ["under", "ground", "roof"] }))
      .toEqual({ levels: ["under", "ground", "roof"] });
  });
  it("nothing to set on a scene with a single level", () => {
    expect(areaLevelPlacement({ sceneLevels: ["defaultLevel0000"] })).toBeNull();
    expect(areaLevelPlacement()).toBeNull();
  });
});
