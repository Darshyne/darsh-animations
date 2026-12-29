/**
 * SPEC §21, lot 3 bis: which conditions to animate on a token, and which loops to add or stop. Without Foundry.
 */
import { CONDITIONS, CONDITION_PREFIX } from "../data/conditions.mjs";

/** The Sequencer name of a condition's loop. */
export const conditionName = status => `${CONDITION_PREFIX}${status}`;

/**
 * The conditions to animate for these statuses: `[{ status, animation[], scale }]`, in table order. `blfx`: BLFX plays its own
 * condition loops (active, its setting « BLFX Status Condition Animation » on); the conditions it animates (`blfx: true`) are then
 * left to it, so nothing plays twice.
 * @param {Iterable<string>} statuses
 * @param {{ blfx?: boolean }} [options]
 */
export function wantedConditions(statuses, { blfx=false }={}) {
  const set = new Set(statuses ?? []);
  return Object.entries(CONDITIONS)
    .filter(([status, c]) => set.has(status) && !(blfx && c.blfx))
    .map(([status, c]) => ({ status, animation: c.animation, scale: c.scale ?? 1.5 }));
}

/**
 * What needs to change: `{ add: [status], remove: [status] }`. `playing`: the conditions whose loop is already running on the token.
 * @param {{ status: string }[]} wanted
 * @param {Iterable<string>} playing
 */
export function conditionDiff(wanted, playing) {
  const want = new Set(wanted.map(w => w.status));
  const have = new Set(playing ?? []);
  return { add: [...want].filter(s => !have.has(s)), remove: [...have].filter(s => !want.has(s)) };
}
