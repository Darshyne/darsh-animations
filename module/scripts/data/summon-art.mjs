/**
 * The animated JB2A image put on a summon's token, in place of the compendium art (SPEC §26, requested by baileywiki): Spiritual
 * Weapon becomes JB2A's animated spectral weapon, Flaming Sphere its sphere, etc. Only the placed token changes, never an actor
 * (runtime/summon-art.mjs).
 *
 * Key = the spell's dnd5e identifier (that of the 2024 Player's Handbook); `ALIASES` gives the SRD identifier when it differs.
 * An entry:
 * - `family`: the Sequencer prefix of the variants. The variants offered to the caster are read AT RUNTIME from Sequencer's
 *   database under this prefix: free JB2A offers a few, JB2A Premium many more, without any Premium name being written here.
 * - `default`: the variant set automatically (and preselected the first time). A free JB2A name, also present in Premium.
 * - `scale`: texture scale, in times the token square (JB2A files keep a margin around the subject).
 * - `group`: true if the segment following `family` is a separate choice (Spiritual Weapon's weapon: mace, longsword…), offered in a
 *   first list; the second list then gives the style and color.
 *
 * Ruled out after survey (SPEC §26.1): Arcane Eye (only `jb2a.eyes.01` exists, eyes in the dark, not an invisible magic eye),
 * Guardian of Faith, Faithful Hound, Unseen Servant, Light and Continual Flame (nothing in JB2A, free or Premium).
 */

export const SUMMON_ART = Object.freeze({
  "spiritual-weapon": { family: "jb2a.spiritual_weapon", default: "jb2a.spiritual_weapon.mace.spectral.blue", scale: 2, group: true },
  "mordenkainens-sword": { family: "jb2a.spiritual_weapon", default: "jb2a.spiritual_weapon.longsword.01.spectral.02.green",
    scale: 2, group: true },
  "flaming-sphere": { family: "jb2a.flaming_sphere", default: "jb2a.flaming_sphere.200px.orange.01", scale: 1.2 },
  "bigbys-hand": { family: "jb2a.arcane_hand", default: "jb2a.arcane_hand.blue", scale: 1 },
  "mage-hand": { family: "jb2a.arcane_hand", default: "jb2a.arcane_hand.green", scale: 1.4 },
  "dancing-lights": { family: "jb2a.dancing_light", default: "jb2a.dancing_light.yellow", scale: 1.2 }
});

/** SRD 5.2 identifiers (dnd5e) → those of the Player's Handbook, when they differ. */
export const SUMMON_ART_ALIASES = Object.freeze({
  "arcane-hand": "bigbys-hand",
  "arcane-sword": "mordenkainens-sword"
});
