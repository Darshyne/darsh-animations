/**
 * What plays on the creature that carries an object's effect when DAS · Core deals that effect's damage to it later (journal §31):
 * `{ identifier: { animation, sound?, volume?, scale? } }`, free JB2A + PSFX names (checked by tests/items.test.mjs). Other modules add
 * theirs with per-item choices (`bearer`), which win.
 */
export const BEARER = Object.freeze({
  // Booming Blade (Tasha's): the charge left on the target bursts when it moves of its own accord.
  "booming-blade": { animation: "jb2a.thunderwave.center.blue", sound: "psfx.cantrips.thunderclap.v1", scale: 1.3 }
});
