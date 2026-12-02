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
const DRIFT_SECONDS = 24;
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
      const bend = race.state.track.curvatureAhead(race.state.player.hintIndex, 200);
      if (bend > 0.3 && race.state.player.speed > 200) drive.handbrake = true;
    }
    return drive;
  };
}

/** Run the race forward, feeding the autopilot's orders into race.step. */
function runRace(race, seconds, drivePlayer, onStep) {
  race.state.phase = RACE_RUNNING;
  race.state.countdown = 0;
  for (let index = 0; index < seconds / SAMPLE; index += 1) {
    const events = race.step(SAMPLE, drivePlayer(SAMPLE));
    if (events & RACE_EVENT_LAP) race.state.lapFlash = 1.6;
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
    runRace(race, PLAY_SECONDS, autopilotFor(race, 0.9, false));
    return { screen: SCREEN_PLAY, selectedCar: race.state.playerSpec.id };
  }
  if (name === 'drift') {
    runRace(race, DRIFT_SECONDS, autopilotFor(race, 0.85, true));
    return { screen: SCREEN_PLAY, selectedCar: race.state.playerSpec.id };
  }
  if (name === 'end') {
    let finished = false;
    runRace(race, END_LIMIT_SECONDS, autopilotFor(race, 0.95, false), () => {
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
