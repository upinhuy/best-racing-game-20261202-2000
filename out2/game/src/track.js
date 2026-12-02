// The Sunset Coast Circuit: a closed loop built from the control points in config.js.
// The centreline is a Catmull-Rom spline sampled densely, so the game can ask, for any car,
// "how far along the lap am I, how far off the racing line, and how sharp is the road ahead?"
// Nothing here draws or knows about screens: it is pure geometry the race, the cars and the
// renderer all share.

import { BOOST, TRACK_HALF_WIDTH, TRACK_POINTS } from './config.js';

/** How many samples each spline segment is cut into: ~2000 points around the loop. */
const SAMPLES_PER_SEGMENT = 128;

/** A point with its heading and the distance along the loop where it sits. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export function createTrack() {
  const points = [];
  const count = TRACK_POINTS.length;
  let length = 0;
  for (let seg = 0; seg < count; seg += 1) {
    const p0 = TRACK_POINTS[(seg - 1 + count) % count];
    const p1 = TRACK_POINTS[seg];
    const p2 = TRACK_POINTS[(seg + 1) % count];
    const p3 = TRACK_POINTS[(seg + 2) % count];
    for (let step = 0; step < SAMPLES_PER_SEGMENT; step += 1) {
      const at = catmullRom(p0, p1, p2, p3, step / SAMPLES_PER_SEGMENT);
      if (points.length > 0) {
        const prev = points[points.length - 1];
        length += Math.hypot(at.x - prev.x, at.y - prev.y);
      }
      points.push({ x: at.x, y: at.y, s: length, angle: 0 });
    }
  }
  // Headings, from each sample to the next.
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    points[index].angle = Math.atan2(next.y - points[index].y, next.x - points[index].x);
  }
  const total = length;

  /** The two boost pads: one on the start straight, one out of the hairpin. */
  const boosts = [
    { s: 420, length: BOOST.length },
    { s: total * 0.52, length: BOOST.length },
  ];

  /**
   * The nearest centreline sample to (x, y), searching outward from a hint index so a
   * 2000-point scan costs almost nothing per car per step.
   */
  function nearest(x, y, hint) {
    let best = hint % points.length;
    let bestDist = Infinity;
    // Coarse pass first (every 8th sample), then a fine pass around the winner.
    for (let index = 0; index < points.length; index += 8) {
      const dx = points[index].x - x;
      const dy = points[index].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = index;
      }
    }
    for (let offset = -8; offset <= 8; offset += 1) {
      const index = (best + offset + points.length) % points.length;
      const dx = points[index].x - x;
      const dy = points[index].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = index;
      }
    }
    return { index: best, distance: Math.sqrt(bestDist), point: points[best] };
  }

  /** Signed sideways distance from the centreline: positive is the driver's left. */
  function lateralOffset(x, y, near) {
    const p = near.point;
    const dx = x - p.x;
    const dy = y - p.y;
    return -Math.sin(p.angle) * dx + Math.cos(p.angle) * dy;
  }

  /** Is (x, y) on the asphalt, and how far past its edge is it? */
  function surfaceAt(x, y, hint) {
    const near = nearest(x, y, hint);
    const off = Math.abs(lateralOffset(x, y, near));
    return { near, off, onTrack: off <= TRACK_HALF_WIDTH, beyondBarrier: off > TRACK_HALF_WIDTH + 26 };
  }

  /**
   * How sharp the road is `ahead` metres past sample `index`: the biggest heading change
   * over the next stretch. The AI brakes on this, and so should the player.
   */
  function curvatureAhead(index, ahead) {
    const stepDistance = total / points.length;
    const steps = Math.max(1, Math.round(ahead / stepDistance));
    const a0 = points[index % points.length].angle;
    const a1 = points[(index + steps) % points.length].angle;
    let diff = a1 - a0;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return Math.abs(diff);
  }

  /** Is the car standing on a boost pad? */
  function boostAt(s) {
    for (const pad of boosts) {
      const rel = (s - pad.s + total) % total;
      if (rel < pad.length) return true;
    }
    return false;
  }

  return {
    points,
    total,
    boosts,
    nearest,
    lateralOffset,
    surfaceAt,
    curvatureAhead,
    boostAt,
    start: points[0],
  };
}
