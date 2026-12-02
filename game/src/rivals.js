// The rival drivers: five locals who race the player around the same loop. Each one steers
// at a point ahead on the centreline, lifts off the throttle where the road ahead bends
// sharply (the hairpin punishes anyone who does not), and races a personal line a little
// off the centre so the field spreads out instead of queueing. Rubber-banding keeps the
// field close for a whole race: a rival behind the player finds a little extra pace, one
// far ahead gives a little back — never enough to feel fake, always enough to stay in sight.

import { RUBBER_BAND } from './config.js';

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

function angleDifference(target, current) {
  let diff = target - current;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff;
}

/**
 * One rival's brain. `skill` is 0..1 (higher is faster and braver); `offset` is the rival's
 * personal line across the track, in pixels from the centreline.
 */
export function createRival(car, name, skill, offset, random) {
  return {
    car,
    name,
    skill: clamp(skill, 0.2, 1),
    offset,
    hint: 0,
    wobble: random() * Math.PI * 2,
    targetSpeed: 0,
  };
}

/**
 * Decide this rival's orders for one step. `playerProgress` is the player's distance along
 * the race (lap * track length + s) so the banding can compare the two.
 */
export function driveRival(rival, track, playerProgress, raceProgress, dt) {
  const car = rival.car;
  const near = track.nearest(car.x, car.y, rival.hint);
  rival.hint = near.index;

  // Look ahead along the road: farther when fast, nearer when crawling.
  const lookAhead = 90 + car.speed * 0.55;
  const stepDistance = track.total / track.points.length;
  const aheadIndex = (near.index + Math.round(lookAhead / stepDistance)) % track.points.length;
  const targetPoint = track.points[aheadIndex];
  // The rival's own line: off-centre, swaying gently so two rivals never sit on each other.
  const sway = Math.sin(rival.wobble + raceProgress * 0.05) * 18;
  const side = rival.offset + sway;
  const tx = targetPoint.x - Math.sin(targetPoint.angle) * side;
  const ty = targetPoint.y + Math.cos(targetPoint.angle) * side;

  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDifference(wantAngle, car.angle) * 2.2, -1, 1);

  // Brake early for a bend: the sharper the road ahead, the lower the target speed. The
  // hairpin is where a brave rival gains a second and a greedy one loses three.
  const bend = track.curvatureAhead(near.index, 320);
  const cornerSpeed = 470 - bend * 620;
  let targetSpeed = Math.min(car.spec.topSpeed * (0.86 + rival.skill * 0.14), Math.max(150, cornerSpeed));

  // Rubber-band: behind the player, find pace; far ahead, give some back.
  const gap = playerProgress - raceProgress;
  if (gap > 0) targetSpeed *= 1 + Math.min(RUBBER_BAND.catchUp - 1, gap / RUBBER_BAND.range * 0.12);
  else if (gap < 0) targetSpeed *= 1 - Math.min(1 - RUBBER_BAND.fallBack, -gap / RUBBER_BAND.range * 0.07);
  rival.targetSpeed = targetSpeed;

  const forward = Math.cos(car.angle) * car.vx + Math.sin(car.angle) * car.vy;
  const throttle = forward < targetSpeed ? 1 : 0;
  const brake = forward > targetSpeed + 30 ? 1 : 0;
  // A touch of handbrake on the tightest corners: rivals drift too, and it reads on screen.
  const handbrake = bend > 0.55 && Math.abs(steer) > 0.7 && forward > 200;
  return { throttle, brake, steer, handbrake };
}
