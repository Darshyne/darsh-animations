/**
 * SPEC §21, lot 3 bis : quels états animer sur un token, et quelles boucles poser ou arrêter. Sans Foundry.
 */
import { CONDITIONS, CONDITION_PREFIX } from "../data/conditions.mjs";

/** Le nom Sequencer de la boucle d'un état. */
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
 * Ce qu'il faut changer : `{ add: [status], remove: [status] }`. `playing` : les états dont la boucle tourne déjà sur le token.
 * @param {{ status: string }[]} wanted
 * @param {Iterable<string>} playing
 */
export function conditionDiff(wanted, playing) {
  const want = new Set(wanted.map(w => w.status));
  const have = new Set(playing ?? []);
  return { add: [...want].filter(s => !have.has(s)), remove: [...have].filter(s => !want.has(s)) };
}
