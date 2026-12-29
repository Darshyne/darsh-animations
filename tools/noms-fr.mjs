// Regenerates module/names/fr.json: for each French SRD name (objects, spells, features, activities) the original English name,
// taken from the Babele translations of the "dnd5e_fr-FR" module (MIT, https://github.com/adgranger/foundryvtt-dnd5e-lang-fr-fr).
// Used by Automated Animations, which recognizes objects by their English name (runtime/aa.mjs): an object without
// `flags.babele.originalName` or English identifier (created by hand in a French world) is found by its name.
// Key: the normalized name (core/aa.mjs, `normalize`: no accents, lowercase, letters and digits only).
// Foundry data: FOUNDRY_DATA, otherwise F:/Foundry V14/Data (PC).
import fs from "node:fs";
import path from "node:path";
import { normalize } from "../module/scripts/core/aa.mjs";

const DATA = process.env.FOUNDRY_DATA ?? "F:/Foundry V14/Data";
const ROOT = path.resolve(import.meta.dirname, "..");
const dir = path.join(DATA, "modules/dnd5e_fr-FR/compendium_fr");
const manifest = JSON.parse(fs.readFileSync(path.join(DATA, "modules/dnd5e_fr-FR/module.json"), "utf8"));

// The 2024 SRD packs first (2014 names never replace a 2024 name).
const PACKS = ["spells24", "equipment24", "feats24", "origins24", "classes24", "monsterfeatures24", "actors24",
  "spells", "items", "classfeatures", "monsterfeatures", "monsters", "classes", "subclasses", "races", "backgrounds"];

const names = {};
const clashes = [];
function add(fr, en) {
  if ( (typeof fr !== "string") || (typeof en !== "string") ) return;
  const key = normalize(fr);
  if ( !key || (key === normalize(en)) ) return;   // identical name in both languages: AA already finds it
  if ( names[key] && (names[key] !== en) ) { clashes.push(`${fr}: ${names[key]} / ${en}`); return; }
  names[key] = en;
}
function walk(entries) {
  for ( const [en, entry] of Object.entries(entries ?? {}) ) {
    if ( !entry || (typeof entry !== "object") ) continue;
    add(entry.name, en);
    for ( const [activity, data] of Object.entries(entry.activities ?? {}) ) add(data?.name, activity);
    walk(entry.items);
  }
}
for ( const pack of PACKS ) {
  const file = path.join(dir, `dnd5e.${pack}.json`);
  if ( fs.existsSync(file) ) walk(JSON.parse(fs.readFileSync(file, "utf8")).entries);
}

const sorted = Object.fromEntries(Object.entries(names).sort(([a], [b]) => a.localeCompare(b)));
const out = { lang: "fr", source: `dnd5e_fr-FR ${manifest.version} (MIT)`, count: Object.keys(sorted).length, names: sorted };
fs.writeFileSync(path.join(ROOT, "module/names/fr.json"), JSON.stringify(out, null, 0) + "\n");
console.log(`module/names/fr.json : ${out.count} noms, ${clashes.length} doublons écartés (le premier gardé)`);
