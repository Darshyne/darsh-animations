/**
 * The appearance of a summoned creature when BLFX is not there (issue dnd5e-combat#38): with BLFX, it is its Auto-Rec ("After
 * Summon") that animates it — its own entries, and ours for the spells it does not know (data/animations.mjs). Without it, free JB2A
 * (+ PSFX sounds if active): a conjuration circle under the creature, then a burst (runtime/summons.mjs).
 *
 * A part: `animation` (Sequencer name; a group will do), optional `sound`, `scale` (times the token size, default 1), `delay` (ms),
 * `below` (below tokens).
 */

export const JB2A_SUMMON = Object.freeze([
  { animation: "jb2a.magic_signs.circle.02.conjuration.complete.yellow", scale: 1.6, below: true,
    sound: "psfx.2nd-level-spells.misty-step.v1.complete.generic" },
  { animation: "jb2a.impact.006.yellow", scale: 1.2, delay: 900 }
]);
