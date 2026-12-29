/**
 * The choices for a summon's animated image (data/summon-art.mjs, SPEC §26), as pure functions: which entry for this spell, whether
 * the token image is still the compendium's (otherwise the GM chose it: leave it alone), which variants Sequencer's database offers,
 * which one to set, and the token update that sets it.
 */

import { SUMMON_ART, SUMMON_ART_ALIASES } from "../data/summon-art.mjs";

/** The table entry for this dnd5e identifier (PHB or SRD), with its key, or null. */
export function artEntry(identifier, table=SUMMON_ART, aliases=SUMMON_ART_ALIASES) {
  const key = aliases[identifier] ?? identifier;
  const entry = key ? table[key] : null;
  return entry ? { key, ...entry } : null;
}

/** A compendium UUID ("Compendium.<package>.<collection>.Actor.<id>")? */
export const isCompendiumUuid = uuid => typeof uuid === "string" && uuid.startsWith("Compendium.");

/**
 * Is the placed token's image the one the source compendium gives? Otherwise the GM (or another module) chose it.
 * `sourceSrc`: `prototypeToken.texture.src` of the compendium actor. When empty (dnd5e SRD actors), Foundry sets the actor's image
 * or the default token: those three values then count as "original".
 */
export function isOriginalArt({ tokenSrc, sourceSrc, sourceImg=null, defaultToken=null }) {
  const src = tokenSrc ?? "";
  if ( sourceSrc ) return src === sourceSrc;
  return [ "", sourceImg ?? "", defaultToken ?? "" ].includes(src);
}

/**
 * The variants Sequencer's database offers under `entry.family`. `flat`: `{ path, file }` list (Sequencer
 * `Database.flattenedEntriesAdvanced`). One variant per video file (free JB2A sometimes files the same file under two names: the
 * longest, most precise one is kept), the first file of an entry that has several. Returns `[{ name, file, group, label }]`
 * sorted, `group` = the segment following the family if the entry groups (the weapon), otherwise null.
 */
export function variantsOf(entry, flat) {
  if ( !entry?.family ) return [];
  const prefix = `${entry.family}.`;
  const byName = new Map();
  for ( const { path, file } of flat ?? [] ) {
    if ( (typeof path !== "string") || !path.startsWith(prefix) || (typeof file !== "string") ) continue;
    if ( !/\.(webm|mp4|webp|png|gif)$/i.test(file) ) continue;
    // An entry with several files ("file: [a, b]") comes back several times under the same path: the first file counts.
    if ( !byName.has(path) ) byName.set(path, file);
  }
  const byFile = new Map();
  for ( const [name, file] of byName ) {
    const kept = byFile.get(file);
    if ( !kept || (name.length > kept.length) ) byFile.set(file, name);
  }
  return [...byFile].map(([file, name]) => {
    const rest = name.slice(prefix.length).split(".");
    const group = entry.group ? rest[0] : null;
    const label = (entry.group ? rest.slice(1) : rest).join(" ") || rest.join(" ");
    return { name, file, group, label };
  }).sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.label.localeCompare(b.label));
}

/** The variant to set by default: the last one chosen if it still exists, otherwise the table's, otherwise the first. */
export function chooseVariant(variants, { last=null, fallback=null }={}) {
  if ( !variants?.length ) return null;
  return variants.find(v => v.name === last) ?? variants.find(v => v.name === fallback) ?? variants[0];
}

/**
 * The token update that sets this variant: the texture (tint reset to white — the compendium's Flaming Sphere is tinted orange —,
 * entry scale), the dynamic ring turned off (it crops the image into a circle), and what is needed to go back, in
 * `flags.darsh-animations.summonArt` (`from` is only written on the first set; `file` tells whether the token still wears that image).
 */
export function artUpdate(entry, variant, token, { moduleId="darsh-animations" }={}) {
  const scale = entry.scale ?? 1;
  const previous = token?.flags?.[moduleId]?.summonArt?.from;
  const from = previous ?? {
    src: token?.texture?.src ?? null, tint: token?.texture?.tint ?? null,
    scaleX: token?.texture?.scaleX ?? 1, scaleY: token?.texture?.scaleY ?? 1, ring: !!token?.ring?.enabled
  };
  return {
    "texture.src": variant.file, "texture.tint": "#ffffff", "texture.scaleX": scale, "texture.scaleY": scale,
    "texture.fit": "contain", "ring.enabled": false,
    [`flags.${moduleId}.summonArt`]: { key: entry.key, name: variant.name, file: variant.file, from }
  };
}

/** The update that gives the token back the image it had before (null if nothing was set). */
export function restoreUpdate(token, { moduleId="darsh-animations" }={}) {
  const from = token?.flags?.[moduleId]?.summonArt?.from;
  if ( !from ) return null;
  return {
    "texture.src": from.src, "texture.tint": from.tint, "texture.scaleX": from.scaleX, "texture.scaleY": from.scaleY,
    // The flag is emptied, not deleted: "-=key" is ignored by some updates in V14 (foundry-core-notes).
    "ring.enabled": from.ring, [`flags.${moduleId}.summonArt`]: null
  };
}
