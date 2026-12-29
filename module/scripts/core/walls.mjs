/**
 * The geometry of a wall placed by the combat engine, from the shapes of its region: segments ("line" shapes: origin, angle,
 * length), or a ring (V14 core "ring" shape; circle, or round ellipse). Pure functions.
 */

/** Both ends of a "line" shape. */
export function lineEnds({ x, y, rotation, length }) {
  const r = (rotation * Math.PI) / 180;
  return [{ x, y }, { x: x + (Math.cos(r) * length), y: y + (Math.sin(r) * length) }];
}

/**
 * @param {object[]} shapes
 * @returns {{segments: Array<[{x: number, y: number}, {x: number, y: number}]>}|{ring: {x: number, y: number, radius: number}}|null}
 */
export function wallShape(shapes) {
  const list = shapes ?? [];
  const lines = list.filter(s => s.type === "line");
  if ( lines.length ) return { segments: lines.map(lineEnds) };
  // The V14 core "ring" shape: the middle of the band, from `radius - innerWidth` to `radius + outerWidth`.
  const ring = list.find(s => (s.type === "ring") && Number.isFinite(s.radius));
  if ( ring ) return { ring: { x: ring.x, y: ring.y, radius: ring.radius + (((ring.outerWidth ?? 0) - (ring.innerWidth ?? 0)) / 2) } };
  const disc = list.map(s => ((s.type === "ellipse") && (s.radiusX === s.radiusY)) ? { ...s, type: "circle", radius: s.radiusX } : s)
    .find(s => (s.type === "circle") && Number.isFinite(s.radius) && !s.hole);
  return disc ? { ring: { x: disc.x, y: disc.y, radius: disc.radius } } : null;
}

/** A ring as `n` chords. */
export function ringSegments({ x, y, radius }, n=12) {
  const at = i => ({ x: x + (radius * Math.cos((2 * Math.PI * i) / n)), y: y + (radius * Math.sin((2 * Math.PI * i) / n)) });
  return Array.from({ length: n }, (_, i) => [at(i), at(i + 1)]);
}

/** The animation whose length (in feet) is closest to the segment's. */
export function animationFor(animations, feet) {
  const lengths = Object.keys(animations ?? {}).map(Number).sort((a, b) => a - b);
  if ( !lengths.length ) return null;
  const best = lengths.reduce((a, b) => (Math.abs(b - feet) < Math.abs(a - feet) ? b : a));
  return animations[best];
}

/**
 * Where to put a wall's sounds: at the middle of each segment, enough to hear it up to `reach` pixels beyond its ends; a ring, at
 * its center, `reach` beyond the circle.
 * @returns {Array<{x: number, y: number, radius: number}>}  In pixels.
 */
export function soundSpots(shape, reach) {
  if ( shape?.ring ) return [{ x: shape.ring.x, y: shape.ring.y, radius: shape.ring.radius + reach }];
  return (shape?.segments ?? []).map(([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, radius: (Math.hypot(b.x - a.x, b.y - a.y) / 2) + reach }));
}

/**
 * The centers of the squares of a thick wall (placed on the squares): along each segment, one square every `cell` pixels, at the
 * middle of each (the engine's segments go from square edge to square edge); around a ring, every `cell` pixels of the circle.
 * No duplicate (at corners, two segments overlap).
 * @returns {Array<{x: number, y: number}>}
 */
export function cellCenters(shape, cell) {
  const out = new Map();
  const add = (x, y) => out.set(`${Math.round(x)},${Math.round(y)}`, { x: Math.round(x), y: Math.round(y) });
  if ( shape?.ring ) {
    const { x, y, radius } = shape.ring;
    const n = Math.max(6, Math.round((2 * Math.PI * radius) / cell));
    for ( let i = 0; i < n; i++ ) add(x + (radius * Math.cos((2 * Math.PI * i) / n)), y + (radius * Math.sin((2 * Math.PI * i) / n)));
  }
  for ( const [a, b] of shape?.segments ?? [] ) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(len / cell));
    for ( let k = 0; k < n; k++ ) add(a.x + (((b.x - a.x) * (k + 0.5)) / n), a.y + (((b.y - a.y) * (k + 0.5)) / n));
  }
  return [...out.values()];
}
