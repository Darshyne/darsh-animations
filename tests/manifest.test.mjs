import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Foundry offers at installation every "requires" or "recommends" module, boxes checked, and goes down into their own
// "requires", which it marks "necessary" (BLFX → blfx-assets-pack01). No animation source is mandatory: the manifest declares
// none (SPEC §24).
const manifest = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../module/module.json"), "utf8"));

describe("manifeste", () => {
  it("ne demande ni ne recommande aucun module", () => {
    expect(manifest.relationships?.requires ?? []).toEqual([]);
    expect(manifest.relationships?.recommends ?? []).toEqual([]);
  });

  it("garde le système dnd5e", () => {
    expect(manifest.relationships.systems.map(s => s.id)).toEqual(["dnd5e"]);
  });
});
