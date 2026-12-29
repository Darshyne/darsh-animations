export const MODULE_ID = "darsh-animations";
export const BLFX = "boss-loot-assets-premium";
/** Free and Patreon JB2A: the same "jb2a" prefix in Sequencer (the free one does not register it when Patreon is active). */
export const JB2A = Object.freeze(["JB2A_DnD5e", "jb2a_patreon"]);
/** Free and Patreon PSFX: two modules for the same sounds (issue #10: the Patreon one installs as `psfx-patreon`). */
export const PSFX = Object.freeze(["psfx", "psfx-patreon"]);
export const AA = "autoanimations";

export const loc = (key, data) => data ? game.i18n.format(`DARSHANIM.${key}`, data) : game.i18n.localize(`DARSHANIM.${key}`);
export const log = (...args) => console.log(`${MODULE_ID} |`, ...args);

/**
 * Is BLFX there to play? Its assets module active and Sequencer loaded. Without it: no Auto-Rec; the rest moves to the next
 * renderer (runtime/renderer.mjs).
 */
export const blfxActive = () => !!(game.modules.get(BLFX)?.active && globalThis.Sequence);

/** JB2A (free or Patreon) active, and Sequencer loaded. PSFX sounds are a plus: without them, animations play without sound. */
export const jb2aActive = () => !!(JB2A.some(id => game.modules.get(id)?.active) && globalThis.Sequence);

/** Automated Animations active. */
export const aaActive = () => !!(game.modules.get(AA)?.active && globalThis.AutomatedAnimations);
