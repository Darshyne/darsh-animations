/**
 * Area effects in Token Magic FX (SPEC §15): when BLFX is not there, or does not recognize the spell, the placed area (Burning
 * Hands, Fireball, Moonbeam…) receives a **region** preset of Token Magic FX, chosen by the activity's **damage type**, otherwise
 * by the spell's dnd5e identifier (areas without damage: fog, web…).
 *
 * `preset`: a name from the `tmfx-region` library of Token Magic FX 0.8.4 (fx/presets/defaultpresets.js); `tint`: the tint
 * (#rrggbb); `opacity`: the region's opacity (0–1).
 */

/** By dnd5e damage type (CONFIG.DND5E.damageTypes), plus `healing` for an area that heals. */
export const BY_DAMAGE = Object.freeze({
  acid: { preset: "Watery Surface 2", tint: "#4fbf1a", opacity: 0.6 },
  bludgeoning: { preset: "Waves 2", tint: "#b08a60", opacity: 0.5 },
  cold: { preset: "Zone : Blizzard", tint: "#8fd0ff", opacity: 0.6 },
  fire: { preset: "Zone : Fire", tint: null, opacity: 0.8 },
  force: { preset: "Waves 3", tint: "#b06bff", opacity: 0.6 },
  lightning: { preset: "Zone : Electricity", tint: "#9fd8ff", opacity: 0.7 },
  necrotic: { preset: "Smoke Filaments", tint: "#502673", opacity: 0.6 },
  piercing: { preset: "Waves", tint: "#c8c8c8", opacity: 0.4 },
  poison: { preset: "Smoky Area", tint: "#5fbf2a", opacity: 0.6 },
  psychic: { preset: "Classic Rays", tint: "#c060ff", opacity: 0.5 },
  radiant: { preset: "Annihilating Rays", tint: "#fff2a0", opacity: 0.6 },
  slashing: { preset: "Waves 2", tint: "#d06060", opacity: 0.4 },
  thunder: { preset: "Waves", tint: "#4080ff", opacity: 0.6 },
  healing: { preset: "Classic Rays", tint: "#60e090", opacity: 0.4 }
});

/** By spell identifier: areas without damage, or whose damage does not say what they look like. */
export const BY_IDENTIFIER = Object.freeze({
  "web": { preset: "Spider Web 2", tint: "#d0d0d0", opacity: 0.6 },
  "fog-cloud": { preset: "Thick Fog", tint: "#e0e0e0", opacity: 0.8 },
  "stinking-cloud": { preset: "Smoky Area", tint: "#9ab020", opacity: 0.7 },
  "cloudkill": { preset: "Smoky Area", tint: "#7fbf2a", opacity: 0.7 },
  "incendiary-cloud": { preset: "Smoky Area", tint: "#ff7030", opacity: 0.7 },
  "grease": { preset: "Watery Surface", tint: "#6b4a1f", opacity: 0.6 },
  // Oil spread on the ground (DAS · Core 0.242.0): a dark pool while it does not burn — its data carries "5 fire" (the flaming
  // puddle), which would have shown it as fire as soon as it was placed. Once ablaze, it takes the fire effect (runtime/areas.mjs, `burning`).
  "oil": { preset: "Watery Surface", tint: "#2b2214", opacity: 0.7 },
  "sleet-storm": { preset: "Zone : Blizzard", tint: "#c0e4ff", opacity: 0.7 },
  "ice-storm": { preset: "Zone : Blizzard", tint: "#c0e4ff", opacity: 0.7 },
  "entangle": { preset: "Protoplasm", tint: "#3f8f2a", opacity: 0.5 },
  "plant-growth": { preset: "Protoplasm", tint: "#3f8f2a", opacity: 0.5 },
  "spike-growth": { preset: "Protoplasm", tint: "#6f7f2a", opacity: 0.5 },
  "faerie-fire": { preset: "Bloomed Texture", tint: "#c080ff", opacity: 0.5 },
  "silence": { preset: "Waves 2", tint: "#a0a0c0", opacity: 0.3 },
  "hunger-of-hadar": { preset: "Smoke Filaments", tint: "#200030", opacity: 0.8 },
  "moonbeam": { preset: "Annihilating Rays", tint: "#d0e8ff", opacity: 0.6 },
  "spirit-guardians": { preset: "Classic Rays", tint: "#fff2a0", opacity: 0.4 },
  "insect-plague": { preset: "Smoky Area", tint: "#4a3a20", opacity: 0.7 },
  "evards-black-tentacles": { preset: "Smoke Filaments", tint: "#101010", opacity: 0.7 },
  // Player's Handbook 3.0.0: the spell loses Evard's name (`black-tentacles`); sheets already filled keep the old identifier.
  "black-tentacles": { preset: "Smoke Filaments", tint: "#101010", opacity: 0.7 }
});

/** How long, at least, the effect stays visible: an instantaneous area (Burning Hands) is removed quickly by the engine. */
export const MIN_VISIBLE_MS = 3000;
