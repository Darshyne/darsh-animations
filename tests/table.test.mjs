import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { TEMPLATES, TRIGGERS } from "../module/scripts/core/blfx.mjs";
import { ACTIVITY_TYPES, checkAnimation } from "../module/scripts/core/registry.mjs";
import { ANIMATIONS } from "../module/scripts/data/animations.mjs";

// The catalogue and the index of BLFX's Auto-Rec (premium module) are not published: `npm run catalogue` writes them under
// prive/docs/ (ignored by git). Without them, the tests that read them are skipped; the table's shape is still checked.
const docs = path.resolve(import.meta.dirname, "../prive/docs");
const readDoc = name => {
  const file = path.join(docs, name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
};
const catalogueList = readDoc("catalogue-blfx.json");
const autorec = readDoc("blfx-autorec.json");
const names = (catalogueList ?? []).map(c => c.name);
// A group name counts too: for a ray, Sequencer chooses the length (`…05ft`, `…30ft`) according to the distance.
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
const inList = (list, name) => list.includes(name) || list.some(n => n.startsWith(`${name}.`));
// A pack 02 name counts as present when that pack is not installed here (CI); its pack 01 `fallback` is checked as well.
const catalogue = { has: name => name.startsWith("blfx02.") ? (!pack02 || inList(pack02, name)) : inList(names, name) };
if ( !catalogueList || !autorec ) {
  console.warn("table.test : prive/docs/catalogue-blfx.json ou blfx-autorec.json absent (npm run catalogue, BLFX installé) — "
    + "alias et noms d'animation non vérifiés");
}

const all = Object.entries(ANIMATIONS).flatMap(([identifier, list]) => list.map((a, i) => [`${identifier}[${i}]`, a]));

describe("table des animations", () => {
  it("n'est pas vide", () => expect(all.length).toBeGreaterThan(0));

  it.each(all)("%s : déclencheur, activité, alias XOR modèle", (id, a) => {
    expect(Object.keys(TRIGGERS)).toContain(a.trigger);
    if ( a.activity ) expect(ACTIVITY_TYPES).toContain(a.activity);
    expect(!!a.alias !== !!a.template).toBe(true);
    expect(checkAnimation(a, id)).toEqual([]);
  });

  it.skipIf(!autorec).each(all.filter(([, a]) => a.alias))("%s : l'alias existe dans l'Auto-Rec de BLFX (prive/docs)", (_, a) => {
    const [type, key] = a.alias.split(".");
    expect(autorec[type]?.[key], a.alias).toBeDefined();
    expect(autorec[type][key]).toContain(a.aliasTrigger ?? a.trigger);
  });

  it.skipIf(!catalogueList).each(all.filter(([, a]) => a.template))("%s : modèle connu, animations et sons au catalogue (prive/docs)", (_, a) => {
    expect(Object.keys(TEMPLATES)).toContain(a.template);
    for ( const [key, value] of Object.entries({ ...(a.params ?? {}), ...(a.fallback ?? {}) }) ) {
      expect(key).toMatch(/^[A-Z_]+\d$/);
      if ( /^(ANIMATION|SOUND)\d$/.test(key) ) expect(catalogue.has(value), `${key} = ${value}`).toBe(true);
    }
  });
});
