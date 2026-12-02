// One racing car: position, heading, velocity, and the arcade handling that makes it feel
// like a car. The velocity is a free vector; grip drags it back toward the heading, so the
// car slides when the driver throws it sideways, and the handbrake cuts the grip on purpose:
// that slide is the drift. Barriers scrape, grass drags, boost pads shove. Nothing here
// draws, reads input or knows about the race: step() takes the driver's orders and returns
// what the car did, as bit flags.

import { BARRIER_WIDTH, CAR_SIZE, TRACK_HALF_WIDTH } from './config.js';

export const CAR_EVENT_SCRAPE = 1;
export const CAR_EVENT_BOOST = 2;
export const CAR_EVENT_OFFTRACK = 4;
export const CAR_EVENT_DRIFT = 8;

/** Seconds after a boost pad pays before it can pay the same car again. */
const BOOST_COOLDOWN_SECONDS = 2.5;

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/** A fresh car standing on the grid, nose along `angle`. */
export function createCar(spec, x, y, angle) {
  return {
    spec,
    x,
    y,
    angle,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    drifting: false,
    offTrack: false,
    scraping: false,
    boostTimer: 0,
    boostCooldown: 0,
    skid: 0,
    spin: 0,
  };
}

/**
 * One fixed step. `drive` is { throttle: 0..1, brake: 0..1, steer: -1..1, handbrake: bool }.
 * `track` answers the road questions. Returns bit flags of what happened this step.
 */
export function stepCar(car, drive, dt, track, hintIndex) {
  let events = 0;
  const spec = car.spec;

  // Steering: sharper at low speed, calmer flat-out, and numb while reversing.
  const forward = Math.cos(car.angle) * car.vx + Math.sin(car.angle) * car.vy;
  const speedFactor = clamp(Math.abs(forward) / spec.topSpeed, 0, 1);
  const steerAuthority = spec.steer * (1 - speedFactor * 0.55) * clamp(Math.abs(forward) / 60, 0, 1);
  car.steer += (drive.steer - car.steer) * Math.min(1, dt * 10);
  car.angle += car.steer * steerAuthority * dt * (forward >= 0 ? 1 : -1) * (car.spin > 0 ? 0.4 : 1);

  // Throttle and brake along the nose.
  const top = car.boostTimer > 0 ? spec.topSpeed + 190 : spec.topSpeed;
  if (drive.throttle > 0 && forward < top) {
    car.vx += Math.cos(car.angle) * spec.accel * drive.throttle * dt;
    car.vy += Math.sin(car.angle) * spec.accel * drive.throttle * dt;
  }
  if (drive.brake > 0) {
    const braking = spec.brake * drive.brake * dt;
    const f = clamp(forward - Math.sign(forward) * braking, -120, top);
    const back = f - forward;
    car.vx += Math.cos(car.angle) * back;
    car.vy += Math.sin(car.angle) * back;
  }

  // Grip: pull the velocity toward the heading. The handbrake loosens it, so the tail steps
  // out; the drift then leaves marks and smoke, and scrubs speed if held too long.
  car.drifting = drive.handbrake && Math.abs(forward) > 140;
  const grip = car.drifting ? spec.grip * 0.35 : spec.grip;
  const alongX = Math.cos(car.angle);
  const alongY = Math.sin(car.angle);
  const sideX = -alongY;
  const sideY = alongX;
  const lateral = car.vx * sideX + car.vy * sideY;
  const pull = 1 - Math.exp(-grip * dt);
  car.vx -= sideX * lateral * pull;
  car.vy -= sideY * lateral * pull;
  if (car.drifting) events |= CAR_EVENT_DRIFT;

  // Rolling drag, and the hard cap on speed.
  const drag = 1 - Math.min(1, 0.25 * dt + 0.00012 * Math.abs(forward) * dt);
  car.vx *= drag;
  car.vy *= drag;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // The road: grass drags, the barrier scrapes and bounces the car back onto the asphalt.
  const surface = track.surfaceAt(car.x, car.y, hintIndex);
  car.offTrack = !surface.onTrack;
  if (car.offTrack) {
    events |= CAR_EVENT_OFFTRACK;
    car.vx *= 1 - Math.min(1, 1.4 * dt);
    car.vy *= 1 - Math.min(1, 1.4 * dt);
  }
  car.scraping = false;
  if (surface.beyondBarrier) {
    car.scraping = true;
    events |= CAR_EVENT_SCRAPE;
    const p = surface.near.point;
    const off = track.lateralOffset(car.x, car.y, surface.near);
    const limit = TRACK_HALF_WIDTH + BARRIER_WIDTH - CAR_SIZE.width / 2;
    const push = (Math.abs(off) - limit) * Math.sign(off);
    const nx = -Math.sin(p.angle) * Math.sign(off);
    const ny = Math.cos(p.angle) * Math.sign(off);
    car.x -= nx * push;
    car.y -= ny * push;
    // Kill the velocity into the wall, keep the velocity along it.
    const into = car.vx * nx + car.vy * ny;
    if (into > 0) {
      car.vx -= nx * into * 1.4;
      car.vy -= ny * into * 1.4;
    }
    car.spin = Math.max(car.spin, 0.25);
  }
  if (car.spin > 0) car.spin = Math.max(0, car.spin - dt);

  // Boost pads: a shove forward, then a short cooldown so one pad pays once.
  if (car.boostCooldown > 0) car.boostCooldown -= dt;
  if (car.boostTimer > 0) car.boostTimer -= dt;
  if (car.boostCooldown <= 0 && track.boostAt(surface.near.point.s)) {
    car.boostTimer = 0.9;
    car.boostCooldown = BOOST_COOLDOWN_SECONDS;
    events |= CAR_EVENT_BOOST;
  }

  car.speed = Math.hypot(car.vx, car.vy);
  car.skid = car.drifting || car.scraping ? 1 : Math.max(0, car.skid - dt * 3);
  return { events, hint: surface.near.index };
}
