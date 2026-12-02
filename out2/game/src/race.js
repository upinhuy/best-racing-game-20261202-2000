// The race itself: the grid, the 3-2-1-GO countdown, laps, positions, times and the finish.
// It owns no drawing and no input; the loop feeds it the player's orders and it returns the
// race state the renderer paints. A lap counts when a car crosses the start/finish sample
// having covered nearly the whole loop, so cutting a corner can never steal a lap.

import { BEST_KEY, CAR_ORDER, CARS, COUNTDOWN_SECONDS, GRID, LAPS, PAINTS, RIVAL_NAMES, TRACK_HALF_WIDTH } from './config.js';
import { createCar, stepCar, CAR_EVENT_BOOST, CAR_EVENT_DRIFT, CAR_EVENT_OFFTRACK, CAR_EVENT_SCRAPE } from './car.js';
import { createRival, driveRival } from './rivals.js';

export const RACE_COUNTDOWN = 'countdown';
export const RACE_RUNNING = 'running';
export const RACE_FINISHED = 'finished';

export const RACE_EVENT_LAP = 1;
export const RACE_EVENT_FINISH = 2;
export const RACE_EVENT_SCRAPE = 4;
export const RACE_EVENT_BOOST = 8;
export const RACE_EVENT_DRIFT = 16;
export const RACE_EVENT_OFFTRACK = 32;
export const RACE_EVENT_COUNTDOWN_TICK = 64;
export const RACE_EVENT_GO = 128;

function shuffle(list, random) {
  for (let index = list.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(random() * (index + 1));
    [list[index], list[pick]] = [list[pick], list[index]];
  }
  return list;
}

/** Grid slot `slot` (0 is pole): two cars a row, staggered, behind the start line. */
function gridSpot(track, slot) {
  const stepDistance = track.total / track.points.length;
  const back = 26 + Math.floor(slot / 2) * 62;
  const index = (track.points.length - Math.round(back / stepDistance) + track.points.length) % track.points.length;
  const point = track.points[index];
  const side = slot % 2 === 0 ? -TRACK_HALF_WIDTH * 0.45 : TRACK_HALF_WIDTH * 0.45;
  return {
    x: point.x - Math.sin(point.angle) * side,
    y: point.y + Math.cos(point.angle) * side,
    angle: point.angle,
  };
}

/** Distance along the race: completed laps plus this lap's progress, in metres of road. */
function progressOf(car, track, lapsDone) {
  return lapsDone * track.total + car.hintS;
}

/**
 * Keep the cars out of each other: two cars whose centres come closer than a car length
 * push apart along the line between them and scrub a little speed, so the field can
 * bump and jostle but never stack into one pile.
 */
function resolveCarCollisions(cars) {
  const MIN_DISTANCE = 40;
  for (let a = 0; a < cars.length; a += 1) {
    for (let b = a + 1; b < cars.length; b += 1) {
      const carA = cars[a];
      const carB = cars[b];
      const dx = carB.x - carA.x;
      const dy = carB.y - carA.y;
      const distance = Math.hypot(dx, dy);
      if (distance >= MIN_DISTANCE || distance === 0) continue;
      const nx = dx / distance;
      const ny = dy / distance;
      const push = (MIN_DISTANCE - distance) / 2;
      carA.x -= nx * push;
      carA.y -= ny * push;
      carB.x += nx * push;
      carB.y += ny * push;
      // Bleed the closing speed: a bump costs both cars a little momentum.
      const closing = (carB.vx - carA.vx) * nx + (carB.vy - carA.vy) * ny;
      if (closing < 0) {
        carA.vx += nx * closing * 0.4;
        carA.vy += ny * closing * 0.4;
        carB.vx -= nx * closing * 0.4;
        carB.vy -= ny * closing * 0.4;
      }
    }
  }
}

export function createRace(track, random, playerCarId) {
  // The player keeps their picked car; rivals are dealt the three bodies in turn, each in
  // its own paint, so every car on the grid reads apart by silhouette and colour.
  const specs = shuffle([...CAR_ORDER, ...CAR_ORDER], random).slice(0, GRID);
  specs[0] = playerCarId;
  const playerSpec = CARS[playerCarId];
  const cars = [];
  const rivals = [];
  for (let slot = 0; slot < GRID; slot += 1) {
    const spot = gridSpot(track, slot);
    const spec = CARS[specs[slot]];
    const car = createCar(spec, spot.x, spot.y, spot.angle);
    // The player's paint is their car's own; rivals cycle the paints after it, so no two
    // cars on the grid ever share a colour.
    const playerPaintIndex = PAINTS.findIndex((paint) => paint.color === playerSpec.color);
    car.paint = slot === 0
      ? { color: playerSpec.color, dark: playerSpec.dark }
      : PAINTS[(playerPaintIndex + slot) % PAINTS.length];
    car.hintS = 0;
    car.hintIndex = 0;
    car.place = slot + 1;
    car.laps = 0;
    car.finished = false;
    car.finishTime = 0;
    car.lastLapMs = 0;
    car.lapStartMs = 0;
    car.bestLapMs = 0;
    cars.push(car);
    if (slot === 0) {
      car.isPlayer = true;
      car.name = 'You';
    } else {
      car.isPlayer = false;
      car.name = RIVAL_NAMES[(slot - 1) % RIVAL_NAMES.length];
      const skill = 0.55 + random() * 0.4;
      const offset = (random() - 0.5) * TRACK_HALF_WIDTH * 1.1;
      rivals.push(createRival(car, car.name, skill, offset, random));
    }
  }
  const player = cars[0];
  // The player's cool-down driver: after the finish line, the autopilot takes the wheel
  // and brings the car home while the field catches up.
  const cooldown = createRival(player, 'You', 0.8, 0, random);

  const state = {
    track,
    cars,
    rivals,
    player,
    phase: RACE_COUNTDOWN,
    countdown: COUNTDOWN_SECONDS,
    countdownShown: COUNTDOWN_SECONDS + 1,
    timeMs: 0,
    lap: 1,
    lapFlash: 0,
    /** Seconds the field gets to finish after the player crosses the line. */
    finishGrace: 25,
    /** True once the results are final: every car finished, or the grace ran out. */
    resultsReady: false,
    positions: cars.map((car, index) => ({ car, place: index + 1 })),
    results: [],
    bestLapMs: readBest(),
    playerSpec,
  };

  function reset() {
    for (let slot = 0; slot < GRID; slot += 1) {
      const spot = gridSpot(track, slot);
      const car = cars[slot];
      car.x = spot.x;
      car.y = spot.y;
      car.angle = spot.angle;
      car.vx = 0;
      car.vy = 0;
      car.speed = 0;
      car.laps = 0;
      car.finished = false;
      car.finishTime = 0;
      car.lastLapMs = 0;
      car.lapStartMs = 0;
      car.bestLapMs = 0;
      car.hintS = 0;
      car.hintIndex = 0;
      car.travelled = 0;
      car.boostTimer = 0;
      car.boostCooldown = 0;
    }
    state.phase = RACE_COUNTDOWN;
    state.countdown = COUNTDOWN_SECONDS;
    state.countdownShown = COUNTDOWN_SECONDS + 1;
    state.timeMs = 0;
    state.lap = 1;
    state.lapFlash = 0;
    state.finishGrace = 25;
    state.resultsReady = false;
    state.results = [];
  }

  /**
   * One fixed step. During the countdown the cars sit on the grid; on GO they race. The
   * player drives with `drive`; rivals drive themselves.
   */
  function step(dt, drive) {
    let events = 0;
    if (state.phase === RACE_COUNTDOWN) {
      state.countdown -= dt;
      const shown = Math.ceil(state.countdown);
      if (shown !== state.countdownShown && shown > 0) {
        state.countdownShown = shown;
        events |= RACE_EVENT_COUNTDOWN_TICK;
      }
      if (state.countdown <= 0) {
        state.phase = RACE_RUNNING;
        state.timeMs = 0;
        for (const car of cars) car.lapStartMs = 0;
        events |= RACE_EVENT_GO;
      }
      return events;
    }
    if (state.phase !== RACE_RUNNING && state.phase !== RACE_FINISHED) return events;

    state.timeMs += dt * 1000;
    const playerProgress = progressOf(player, track, player.laps);

    for (const car of cars) {
      // A finished car stops racing — except the player's, which the cool-down driver
      // keeps rolling while the field catches up.
      if (car.finished && !(state.phase === RACE_FINISHED && car.isPlayer)) continue;
      const orders = car.isPlayer
        ? (state.phase === RACE_FINISHED
          ? driveRival(cooldown, track, playerProgress, progressOf(car, track, car.laps), dt)
          : drive)
        : driveRival(
        rivals.find((rival) => rival.car === car),
        track,
        playerProgress,
        progressOf(car, track, car.laps),
        dt,
      );
      const out = stepCar(car, orders, dt, track, car.hintIndex);
      car.hintIndex = out.hint;
      const near = track.points[out.hint];
      const previousS = car.hintS;
      car.hintS = near.s;
      // Road covered since the last crossing, wrap-aware: the grid sits just behind the
      // line, so a crossing only counts as a lap once the car has covered the loop.
      let deltaS = car.hintS - previousS;
      if (deltaS < -track.total / 2) deltaS += track.total;
      if (deltaS > track.total / 2) deltaS -= track.total;
      car.travelled = (car.travelled ?? 0) + Math.max(0, deltaS);
      // Crossing the line: the sample wrapped from the end of the loop to its start after
      // the car covered nearly the whole lap. A finished car on its cool-down lap never
      // counts another.
      if (!car.finished && previousS > track.total * 0.8 && car.hintS < track.total * 0.2 && car.travelled > track.total * 0.8) {
        car.travelled = 0;
        car.laps += 1;
        const lapMs = state.timeMs - car.lapStartMs;
        car.lastLapMs = lapMs;
        car.lapStartMs = state.timeMs;
        if (car.bestLapMs === 0 || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
        if (car.isPlayer) {
          state.lap = Math.min(LAPS, car.laps + 1);
          events |= RACE_EVENT_LAP;
          if (car.bestLapMs < state.bestLapMs || state.bestLapMs === 0) {
            state.bestLapMs = car.bestLapMs;
            saveBest(car.bestLapMs);
          }
        }
        if (car.laps >= LAPS) {
          car.finished = true;
          car.finishTime = state.timeMs;
          state.results.push(car);
          if (car.isPlayer) {
            state.phase = RACE_FINISHED;
            events |= RACE_EVENT_FINISH;
          }
        }
      }
      if (out.events & CAR_EVENT_SCRAPE) events |= RACE_EVENT_SCRAPE;
      if (out.events & CAR_EVENT_BOOST) events |= RACE_EVENT_BOOST;
      if (out.events & CAR_EVENT_DRIFT) events |= RACE_EVENT_DRIFT;
      if (out.events & CAR_EVENT_OFFTRACK) events |= RACE_EVENT_OFFTRACK;
    }
    resolveCarCollisions(cars);

    // Positions: most laps first, then furthest along the lap. A finished car keeps its
    // finishing order.
    const ranked = [...cars].sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      return progressOf(b, track, b.laps) - progressOf(a, track, a.laps);
    });
    ranked.forEach((car, index) => {
      car.place = index + 1;
    });
    state.positions = ranked.map((car) => ({ car, place: car.place }));

    // After the player finishes, the field gets its grace to cross the line too; only
    // then are the results final. A rival still laps behind when the grace runs out is
    // honestly a DNF.
    if (state.phase === RACE_FINISHED) {
      state.finishGrace -= dt;
      const allDone = cars.every((car) => car.finished);
      if (allDone || state.finishGrace <= 0) {
        state.resultsReady = true;
        state.results = [...ranked];
      }
    }
    return events;
  }

  return { state, reset, step };
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off: the best lap then lasts this visit only.
  }
}

/** "1:23.456" from milliseconds. */
export function formatTime(ms) {
  if (!ms) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** km/h on the dial from the car's world speed. */
export function speedKmh(car) {
  return Math.round(car.speed * 0.55);
}
