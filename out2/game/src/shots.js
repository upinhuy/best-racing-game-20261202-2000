// The screenshot scenes behind ?shot=start|play|drift|end. Each one plays the real race
// forward from a fresh grid for a fixed number of steps, steered by an autopilot that
// drives the player's car the way a decent player would (the same brain the rivals use),
// so the frame is what a real race looks like and the same seed always gives the same
// frame. The title scene shows the car picker over the grid; the play scene is mid-race
// on lap 2 with the field close; the drift scene catches a handbrake slide out of the
// hairpin; the end scene is the results screen.

import { STEP } from './config.js';
import { RACE_EVENT_LAP, RACE_FINISHED, RACE_RUNNING } from './race.js';
import { createRival, driveRival } from './rivals.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_SECONDS = 42;
const DRIFT_SECONDS = 26;
const END_LIMIT_SECONDS = 300;
const SAMPLE = STEP;

/** Drive the player's car with the rivals' brain, at a given skill. */
function autopilotFor(race, skill, handbrakeBias) {
  const rival = createRival(race.state.player, 'You', skill, 0, () => 0.5);
  return (dt) => {
    // The autopilot races itself: its own progress is the reference, so rubber-banding
    // stays neutral and it drives at its own skill.
    const progress = race.state.player.laps * race.state.track.total + race.state.player.hintS;
    const drive = driveRival(rival, race.state.track, progress, progress, dt);
    if (handbrakeBias) {
      // Slide the hairpin: the road bends hard there and the car is still quick enough
      // for the tail to step out, so the staged frame catches smoke and skid marks.
      const bend = race.state.track.curvatureAhead(race.state.player.hintIndex, 200);
      if (bend > 0.25 && race.state.player.speed > 120) drive.handbrake = true;
    }
    return drive;
  };
}

/** The player's rear wheels, for smoke and skid marks. */
function rearWheels(car) {
  const backX = car.x - Math.cos(car.angle) * 16;
  const backY = car.y - Math.sin(car.angle) * 16;
  const nx = -Math.sin(car.angle);
  const ny = Math.cos(car.angle);
  return [
    { x: backX + nx * 9, y: backY + ny * 9 },
    { x: backX - nx * 9, y: backY - ny * 9 },
  ];
}

/**
 * The visible side of driving — tyre smoke, skid marks, speed lines — for the player's
 * car. The live loop does this every step; the staged scenes must do it too, or a drift
 * shot shows a slide with nothing coming off the tyres.
 */
function emitPlayerEffects(race, particles, dt, lastRear) {
  const player = race.state.player;
  const wheels = rearWheels(player);
  if (player.drifting) {
    for (const wheel of wheels) particles.smoke(wheel.x, wheel.y, player.vx, player.vy);
    if (lastRear) {
      for (let index = 0; index < 2; index += 1) {
        particles.skidMark(lastRear[index].x, lastRear[index].y, wheels[index].x, wheels[index].y);
      }
    }
  }
  particles.speedLines(player.x, player.y, player.angle, player.speed);
  particles.step(dt);
  return wheels;
}

/** Run the race forward, feeding the autopilot's orders into race.step. */
function runRace(race, seconds, drivePlayer, particles, onStep) {
  race.state.phase = RACE_RUNNING;
  race.state.countdown = 0;
  let lastRear = null;
  for (let index = 0; index < seconds / SAMPLE; index += 1) {
    const events = race.step(SAMPLE, drivePlayer(SAMPLE));
    if (events & RACE_EVENT_LAP) race.state.lapFlash = 1.6;
    lastRear = emitPlayerEffects(race, particles, SAMPLE, lastRear);
    if (onStep) onStep(events);
    // The end scene runs until the results are final, not just until the player
    // crosses the line: the field gets its grace to finish too.
    if (race.state.resultsReady) break;
  }
}

/**
 * Set `race` to the named scene and return the screen to draw and the car the picker shows.
 * Any other name is the title scene.
 */
export function stageShot(name, race, particles) {
  race.reset();
  if (name === 'play') {
    runRace(race, PLAY_SECONDS, autopilotFor(race, 0.9, false), particles);
    return { screen: SCREEN_PLAY, selectedCar: race.state.playerSpec.id };
  }
  if (name === 'drift') {
    runRace(race, DRIFT_SECONDS, autopilotFor(race, 0.85, true), particles);
    return { screen: SCREEN_PLAY, selectedCar: race.state.playerSpec.id };
  }
  if (name === 'end') {
    let finished = false;
    runRace(race, END_LIMIT_SECONDS, autopilotFor(race, 0.95, false), particles, () => {
      if (race.state.resultsReady) finished = true;
    });
    if (!finished) {
      // A slow seed that never finished in the limit: force the results screen with the
      // places as they stand, so the shot still shows a real finish.
      race.state.phase = RACE_FINISHED;
      for (const car of race.state.cars) {
        if (!car.finished) {
          car.finished = true;
          car.finishTime = race.state.timeMs + 30000;
        }
      }
    }
    return { screen: SCREEN_OVER, selectedCar: race.state.playerSpec.id };
  }
  return { screen: SCREEN_TITLE, selectedCar: race.state.playerSpec.id };
}
