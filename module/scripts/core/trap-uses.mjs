/**
 * A trap that strikes is played on its own hook (runtime/traps.mjs); right after, the GM's client uses the trap's activity, which opens a
 * usage card like a creature's attack does. Without this, runtime/strikes.mjs would play that use too, on top of the trap's animation.
 * The use is known by the card it creates: announced by its activity, then held by the card's id, so that using the same activity by hand
 * later (from the sheet) is animated as usual. Pure, testable outside the game.
 */

/** How long an announced use may take to open its card. A trap that strikes nobody opens none: the announcement must not wait for the next. */
const ANNOUNCED_MS = 5000;

export function trapUses({ now=Date.now, delay=ANNOUNCED_MS }={}) {
  const announced = new Map(), cards = new Set();
  return {
    /** The trap's activity (uuid) is about to be used, and its animation is dealt with. */
    announce: activity => { if ( activity ) announced.set(activity, now() + delay); },
    /** Is it a trap's use? `card`: the id of its usage card, null for a roll without one. */
    has: (card, activity) => {
      if ( card && cards.has(card) ) return true;
      const until = announced.get(activity);
      if ( until === undefined ) return false;
      announced.delete(activity);
      if ( until < now() ) return false;
      if ( card ) cards.add(card);
      return true;
    }
  };
}
