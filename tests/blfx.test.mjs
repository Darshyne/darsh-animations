import { describe, expect, it } from "vitest";
import { activityNames, aliasCommand, applyParams, buildEntries, fingerprint, isOurs, mergeInto, slugify, tableForBlfx, TAG } from "../module/scripts/core/blfx.mjs";
import { ANIMATIONS, PORTAL_ARRIVAL } from "../module/scripts/data/animations.mjs";

// Un en-tête de modèle à la manière de ceux de BLFX (pas une copie : le leur est sous licence).
const TEMPLATE = [
  "const ANIMATION1 = 'blfx.a'; // commentaire",
  "const SCALE1 = 1;",
  "const ENABLED1 = false;",
  "const ANIMATION1_BIS = 'x';",
  "await new Sequence().play();"
].join("\n");

describe("slugify (celui de BLFX)", () => {
  it("retire les accents au lieu de les translittérer", () => {
    expect(slugify("Lame décapitante")).toBe("lame-dcapitante");
    expect(slugify("Rayon d'affaiblissement")).toBe("rayon-daffaiblissement");
    expect(slugify("  Coup   nécrotique ")).toBe("coup-ncrotique");
    expect(slugify(undefined)).toBe("");
  });
});

describe("applyParams", () => {
  it("remplace la valeur et garde le commentaire", () => {
    const out = applyParams(TEMPLATE, { ANIMATION1: "blfx.b", SCALE1: 2.5, ENABLED1: true });
    expect(out).toContain("const ANIMATION1 = 'blfx.b'; // commentaire");
    expect(out).toContain("const SCALE1 = 2.5;");
    expect(out).toContain("const ENABLED1 = true;");
    expect(out).toContain("const ANIMATION1_BIS = 'x';");
  });
  it("refuse un paramètre que le modèle ne déclare pas", () => {
    expect(() => applyParams(TEMPLATE, { SOUND9: "x" })).toThrow(/SOUND9/);
  });
  it("échappe les apostrophes", () => {
    expect(applyParams(TEMPLATE, { ANIMATION1: "l'a" })).toContain("const ANIMATION1 = 'l\\'a';");
  });
});

describe("aliasCommand", () => {
  it("appelle la macro de BLFX pour le type, la clé et le déclencheur", () => {
    const c = aliasCommand("weapon.claw", "afterAttack");
    expect(c).toContain('["weapon","claw","afterAttack"]');
    expect(c).toContain("animationMap.js");
    expect(() => new Function(`return (async () => { ${c} })`)).not.toThrow();
  });
  it("refuse un alias mal formé", () => {
    expect(() => aliasCommand("claw", "afterAttack")).toThrow();
  });
});

describe("buildEntries", () => {
  const table = {
    "exemple-griffes": [{ trigger: "afterAttack", activity: "attack", alias: "weapon.claw" }],
    "exemple-cri": [{ trigger: "afterItemUse", template: "target", params: { ANIMATION1: "blfx.c" } }],
    "exemple-rien": [{ trigger: "afterItemUse", activity: "summon", alias: "spell.command" }]
  };
  const items = [
    { name: "Griffes", identifier: "exemple-griffes", activities: [{ name: "Attaque", type: "attack" }, { name: "Jet", type: "save" }] },
    { name: "Cri hurlant", identifier: "exemple-cri", activities: [{ name: "Sauvegarde", type: "save" }] },
    { name: "Rien", identifier: "exemple-rien", activities: [{ name: "Attaque", type: "attack" }] },
    { name: "Autre", identifier: "autre", activities: [{ name: "Attaque", type: "attack" }] }
  ];
  const { entries, problems } = buildEntries({ items, table, templates: { target: TEMPLATE }, version: "0.1.0" });

  it("range sous le nom de l'item et de l'activité, comme BLFX les cherche", () => {
    const e = entries.griffes.attaque.afterAttack;
    expect(e.animationData.eventType).toBe("After Attack Roll");
    expect(e.note.startsWith(TAG)).toBe(true);
    expect(entries.griffes.jet).toBeUndefined();
    expect(entries["cri-hurlant"].sauvegarde.afterItemUse.animationData.command).toContain("const ANIMATION1 = 'blfx.c';");
    expect(entries["cri-hurlant"].sauvegarde.afterItemUse.animationData.macroType).toBe("On Target or Token");
  });
  it("signale une animation sans activité du bon type, et ignore les identifiants hors table", () => {
    expect(problems).toEqual([expect.stringContaining("summon")]);
    expect(entries.autre).toBeUndefined();
  });
});

describe("mergeInto", () => {
  const ours = { griffes: { attaque: { afterAttack: { note: `${TAG} 0.2.0`, animationData: { command: "neuf" } } } } };
  it("garde les entrées du MJ, remplace les nôtres", () => {
    const existing = {
      dnd5e: {
        epee: { attaque: { afterAttack: { note: "à moi", animationData: { command: "mj" } } } },
        ancienne: { attaque: { afterAttack: { note: `${TAG} 0.1.0`, animationData: { command: "vieux" } } } }
      }
    };
    const { merged, added, removed, kept } = mergeInto(existing, ours);
    expect(merged.dnd5e.epee.attaque.afterAttack.animationData.command).toBe("mj");
    expect(merged.dnd5e.ancienne).toBeUndefined();
    expect(merged.dnd5e.griffes.attaque.afterAttack.animationData.command).toBe("neuf");
    expect({ added, removed, kept }).toEqual({ added: 1, removed: 1, kept: [] });
    expect(existing.dnd5e.ancienne).toBeDefined();
  });
  it("laisse gagner le MJ au même endroit", () => {
    const existing = { dnd5e: { griffes: { attaque: { afterAttack: { note: "", animationData: { command: "mj" } } } } } };
    const { merged, kept } = mergeInto(existing, ours);
    expect(merged.dnd5e.griffes.attaque.afterAttack.animationData.command).toBe("mj");
    expect(kept).toEqual(["griffes.attaque.afterAttack"]);
  });
  it("part d'un réglage vide", () => {
    expect(mergeInto(undefined, ours).added).toBe(1);
  });
});

describe("divers", () => {
  it("isOurs et fingerprint", () => {
    expect(isOurs({ note: `${TAG} x` })).toBe(true);
    expect(isOurs({ note: "autre" })).toBe(false);
    expect(fingerprint({ a: 1 })).toBe(fingerprint({ a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
  });
});

describe("buildEntries : une activité désignée par son id", () => {
  const TEMPLATE_ID = "const ENABLED1 = false;\nconst ANIMATION1 = \"\";";
  it("seule l'activité nommée reçoit l'animation (Conduit divin : le Renvoi, pas l'Étincelle divine)", () => {
    const items = [{ name: "Channel Divinity", identifier: "channel-divinity", activities: [
      { id: "UdbUwbvrWwgDuNy9", name: "Divine Spark: Heal", type: "heal" },
      { id: "OY9UrTXvlRL0JUoI", name: "Divine Spark: Save", type: "save" },
      { id: "aOptL5pMaj3WtR8S", name: "Turn Undead", type: "save" }] }];
    const table = { "channel-divinity": [{ trigger: "afterItemUse", template: "target", activity: "save", activityId: "aOptL5pMaj3WtR8S", params: { ENABLED1: true } }] };
    const { entries, problems } = buildEntries({ items, table, templates: { target: TEMPLATE_ID }, version: "0.1.0" });
    expect(problems).toEqual([]);
    expect(Object.keys(entries["channel-divinity"])).toEqual([slugify("Turn Undead")]);
  });

  it("Calcination des morts-vivants : l'activité de l'item (SRD 6.0, Manuel) comme celle du Conduit divin (SRD de dnd5e 6.1)", async () => {

    const keys = new Set(ANIMATIONS["channel-divinity-cleric"].flatMap(a => Object.keys(a.params)));
    const templates = { target: [...keys].map(k => `const ${k} = "";`).join("\n") };
    const channel61 = [{ name: "Channel Divinity", identifier: "channel-divinity-cleric", activities: [
      { id: "OY9UrTXvlRL0JUoI", name: "Divine Spark: Save", type: "save" },
      { id: "aOptL5pMaj3WtR8S", name: "Turn Undead", type: "save" },
      { id: "rprxorXdFoHbRERZ", name: "Sear Undead", type: "save" }] }];
    const now = buildEntries({ items: channel61, table: ANIMATIONS, templates, version: "0.1.0" });
    expect(now.problems).toEqual([]);
    expect(Object.keys(now.entries[slugify("Channel Divinity")])).toEqual([slugify("Turn Undead"), slugify("Sear Undead")]);
    const before = buildEntries({ items: [{ ...channel61[0], activities: channel61[0].activities.slice(0, 2) },
      { name: "Sear Undead", identifier: "sear-undead", activities: [{ id: "fW3U8L8Ca9a6O9Wx", name: "Channel Divinity: Turn Undead", type: "save" }] }],
      table: ANIMATIONS, templates, version: "0.1.0" });
    expect(before.problems).toEqual([]);
    expect(Object.keys(before.entries[slugify("Channel Divinity")])).toEqual([slugify("Turn Undead")]);
    expect(Object.keys(before.entries[slugify("Sear Undead")])).toEqual([slugify("Channel Divinity: Turn Undead")]);
  });
});

describe("activityNames : une activité sans nom, dans chaque langue installée (issue dnd5e-combat#38)", () => {
  const titles = { summon: ["Summon", "Invoquer", "Invocar"] };
  it("une activité nommée garde son nom seul", () => {
    expect(activityNames({ name: "Créer une illusion", ownName: "Créer une illusion", type: "summon" }, titles)).toEqual(["Créer une illusion"]);
  });
  it("une activité sans nom : le nom vu ici, puis le titre de son type dans chaque langue, sans doublon", () => {
    expect(activityNames({ name: "Summon", ownName: null, type: "summon" }, titles)).toEqual(["Summon", "Invoquer", "Invocar"]);
    expect(activityNames({ name: "Invoquer", type: "summon" }, titles)).toEqual(["Invoquer", "Summon", "Invocar"]);
  });
  it("buildEntries range l'animation sous chacun de ces noms", () => {
    const { entries } = buildEntries({ items: [{ name: "Convocation de céleste", identifier: "x", activities: [{ name: "Summon", type: "summon" }] }],
      table: { x: [{ trigger: "afterSummon", activity: "summon", alias: "spell.find-steed" }] }, templates: {}, version: "0.1.0", titles });
    expect(Object.keys(entries["convocation-de-cleste"]).sort()).toEqual(["invocar", "invoquer", "summon"]);
  });
});

describe("tableForBlfx: entries that yield to BLFX's own Auto-Rec (BLFX 3.6.3)", () => {
  const ours = { trigger: "afterSummon", template: "summon", params: { ANIMATION3: "blfx.a" }, yieldTo: "spell" };
  const table = { "summon-x": [ours], "wall-x": [{ trigger: "createTemplate", template: "target", params: {} }] };
  const withSpell = { dnd5e: { spell: { "summon-x": { afterSummon: {} }, "wall-x": { createTemplate: {} } } } };

  it("leaves a marked entry out when BLFX's map has the spell with the same trigger", () => {
    const { table: sent, yielded } = tableForBlfx(table, { map: withSpell });
    expect(sent["summon-x"]).toBeUndefined();
    expect(yielded).toEqual(["summon-x.afterSummon"]);
  });
  it("keeps it with an older BLFX (spell absent, other trigger, or map unreadable)", () => {
    expect(tableForBlfx(table, { map: { dnd5e: { spell: {} } } }).table["summon-x"]).toEqual([ours]);
    expect(tableForBlfx(table, { map: { dnd5e: { spell: { "summon-x": { afterItemUse: {} } } } } }).table["summon-x"]).toEqual([ours]);
    expect(tableForBlfx(table, { map: null }).yielded).toEqual([]);
  });
  it("never yields an unmarked entry (a deliberate replacement such as a wall)", () => {
    expect(tableForBlfx(table, { map: withSpell }).table["wall-x"]).toHaveLength(1);
  });
  it("the sync then removes our stored entry and keeps the GM's own", () => {
    const { table: sent } = tableForBlfx(table, { map: withSpell });
    const items = [{ name: "Summon X", identifier: "summon-x", activities: [{ name: "Summon", type: "summon" }] }];
    const { entries } = buildEntries({ items, table: sent, templates: { summon: "const ANIMATION3 = '';" }, version: "0.20.0" });
    const existing = { dnd5e: {
      "summon-x": { summon: { afterSummon: { note: `${TAG} 0.19.0 · summon-x`, animationData: { command: "old" } } } },
      "my-spell": { cast: { afterItemUse: { note: "GM", animationData: { command: "gm" } } } } } };
    const { merged, removed } = mergeInto(existing, entries);
    expect(merged.dnd5e["summon-x"]).toBeUndefined();
    expect(removed).toBe(1);
    expect(merged.dnd5e["my-spell"].cast.afterItemUse.animationData.command).toBe("gm");
  });
  it("changes the sync signature when BLFX is updated, our table unchanged", () => {
    const before = fingerprint(tableForBlfx(table, { map: { dnd5e: { spell: {} } } }).table);
    const after = fingerprint(tableForBlfx(table, { map: withSpell }).table);
    expect(after).not.toBe(before);
  });
  it("takes the fallback constants when an asset is missing, and only then", () => {
    const entry = { trigger: "afterItemUse", template: "target", params: { ANIMATION1: "blfx02.new", SCALE1: 2 }, fallback: { ANIMATION1: "blfx.old" } };
    const missing = name => name.startsWith("blfx02.");
    expect(tableForBlfx({ x: [entry] }, { missing }).table.x[0].params).toEqual({ ANIMATION1: "blfx.old", SCALE1: 2 });
    expect(tableForBlfx({ x: [entry] }).table.x[0].params.ANIMATION1).toBe("blfx02.new");
  });
  it("the shipped table: the five spells BLFX 3.6.3 animates yield, the deliberate replacements do not", () => {
    for ( const id of ["summon-celestial", "summon-dragon", "conjure-elemental", "animate-objects", "commune"] ) {
      expect(ANIMATIONS[id].every(a => a.yieldTo === "spell"), id).toBe(true);
    }
    for ( const id of ["wind-wall", "wall-of-fire", "lantern-hooded", "lantern-bullseye", "bullseye-lantern"] ) {
      expect(ANIMATIONS[id].some(a => a.yieldTo), id).toBe(false);
    }
  });
  it("every pack 02 animation of the shipped table has a pack 01 fallback", () => {
    const uses02 = Object.values(ANIMATIONS).flat().filter(a => Object.values(a.params ?? {}).some(v => String(v).startsWith("blfx02.")));
    expect(uses02.length).toBe(14);
    const missing = name => name.startsWith("blfx02.");
    for ( const a of tableForBlfx({ x: uses02 }, { missing }).table.x ) {
      expect(Object.values(a.params).some(v => String(v).startsWith("blfx02."))).toBe(false);
    }
  });
});

describe("PORTAL_ARRIVAL: the arrival of a travel spell BLFX plays from our portal entry", () => {
  it("names only spells of the table that open the portal under the caster, with the same files", () => {
    for ( const id of PORTAL_ARRIVAL.spells ) {
      const [entry] = ANIMATIONS[id];
      expect(entry.yieldTo, id).toBeUndefined();
      expect(entry.params.ANIMATION1, id).toBe(PORTAL_ARRIVAL.files[0]);
      expect(entry.fallback.ANIMATION1, id).toBe(PORTAL_ARRIVAL.files[1]);
    }
    expect(PORTAL_ARRIVAL.spells).not.toContain("misty-step");
  });
});
