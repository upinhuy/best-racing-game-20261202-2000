// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title (with the car picker), play, paused
// and results.
//
// ?seed=N fixes the race. ?shot=start|play|drift|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
// ?car=komet|bison|tawon picks the starting car on the title screen.
import { CAR_ORDER, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';
import { createRace, RACE_EVENT_BOOST, RACE_EVENT_COUNTDOWN_TICK, RACE_EVENT_GO, RACE_EVENT_LAP, RACE_EVENT_SCRAPE, RACE_FINISHED } from './race.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_LEFT, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_RIGHT, createInput } from './input.js';
import { createParticles } from './particles.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const carParam = params.get('car');
const startCar = CAR_ORDER.includes(carParam) ? carParam : 'komet';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const random = createRandom(seed);
let race = createRace(track, random, startCar);
const renderer = createRenderer(canvas);
const particles = createParticles();
const audio = createAudio();
race.particles = particles;

function runShot(name) {
  const scene = stageShot(name, race, particles);
  let painted = 0;
  function paint() {
    // Snap the camera on the first paint so the staged frame is already on the player.
    renderer.draw({ race, screen: scene.screen, selectedCar: scene.selectedCar, shake: 0, snapCamera: painted === 0 });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let selectedCar = startCar;
  let shake = 0;
  let lastRear = null;
  let skidSoundTimer = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    race.reset();
    screen = SCREEN_PLAY;
    shake = 0;
    lastRear = null;
    announce('Racing. 3 laps. First to the finish wins.');
  }

  function endRace() {
    screen = SCREEN_OVER;
    audio.finish();
    announce(`Finished ${race.state.player.place} of ${race.state.cars.length}. Press R to race again.`);
  }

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

  function handleTitleInput() {
    const actions = input.takeActions();
    const keys = input.takeKeys();
    if (keys.has('Digit1')) selectedCar = 'komet';
    if (keys.has('Digit2')) selectedCar = 'bison';
    if (keys.has('Digit3')) selectedCar = 'tawon';
    if (actions & ACTION_LEFT) {
      const index = (CAR_ORDER.indexOf(selectedCar) + CAR_ORDER.length - 1) % CAR_ORDER.length;
      selectedCar = CAR_ORDER[index];
    }
    if (actions & ACTION_RIGHT) {
      const index = (CAR_ORDER.indexOf(selectedCar) + 1) % CAR_ORDER.length;
      selectedCar = CAR_ORDER[index];
    }
    for (const click of input.takeClicks()) {
      // The three car cards, in the same geometry the renderer draws them.
      const cardWidth = 300;
      const gap = 24;
      const startX = (FIELD.width - (cardWidth * 3 + gap * 2)) / 2;
      CAR_ORDER.forEach((carId, index) => {
        const x = startX + index * (cardWidth + gap);
        if (click.x >= x && click.x <= x + cardWidth && click.y >= 200 && click.y <= 450) {
          selectedCar = carId;
          audio.unlock();
        }
      });
      if (click.y > 460 && click.y < 540) {
        // Rebuild the race around the picked car, keeping the same seed.
        if (selectedCar !== race.state.playerSpec.id) {
          race = createRace(track, createRandom(seed), selectedCar);
          race.particles = particles;
        }
        audio.unlock();
        startRace();
      }
    }
    if (actions & ACTION_CONFIRM) {
      if (selectedCar !== race.state.playerSpec.id) {
        race = createRace(track, createRandom(seed), selectedCar);
        race.particles = particles;
      }
      audio.unlock();
      startRace();
    }
    if (actions & ACTION_MUTE) audio.toggleMute();
  }

  function handlePlayInput() {
    const actions = input.takeActions();
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_RESTART) {
      startRace();
    } else if (actions & ACTION_MUTE) {
      audio.toggleMute();
    }
    input.takeClicks();
  }

  function handlePausedInput() {
    const actions = input.takeActions();
    if (actions & ACTION_PAUSE || actions & ACTION_CONFIRM) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    } else if (actions & ACTION_RESTART) {
      startRace();
    }
  }

  function handleOverInput() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART || actions & ACTION_CONFIRM) startRace();
    input.takeClicks();
  }

  function stepRace() {
    const events = race.step(STEP, input.drive());
    const player = race.state.player;
    if (events & RACE_EVENT_COUNTDOWN_TICK) audio.countdownTick(false);
    if (events & RACE_EVENT_GO) audio.countdownTick(true);
    if (events & RACE_EVENT_LAP) {
      audio.lap();
      race.state.lapFlash = 1.6;
    }
    // The results screen waits until the field has had its grace to finish too.
    if (race.state.phase === RACE_FINISHED && race.state.resultsReady) endRace();
    if (events & RACE_EVENT_SCRAPE) {
      audio.scrape();
      shake = 9;
      const near = track.nearest(player.x, player.y, player.hintIndex);
      const nx = -Math.sin(near.point.angle) * Math.sign(track.lateralOffset(player.x, player.y, near));
      const ny = Math.cos(near.point.angle) * Math.sign(track.lateralOffset(player.x, player.y, near));
      particles.sparks(player.x + nx * 20, player.y + ny * 20, nx, ny);
    }
    if (events & RACE_EVENT_BOOST) {
      shake = Math.max(shake, 4);
    }
    // Drift feedback: smoke, skid marks and a hiss, all from the rear wheels.
    const wheels = rearWheels(player);
    if (player.drifting) {
      for (const wheel of wheels) particles.smoke(wheel.x, wheel.y, player.vx, player.vy);
      if (lastRear) {
        for (let index = 0; index < 2; index += 1) {
          particles.skidMark(lastRear[index].x, lastRear[index].y, wheels[index].x, wheels[index].y);
        }
      }
      skidSoundTimer -= STEP;
      if (skidSoundTimer <= 0) {
        audio.skid();
        skidSoundTimer = 0.25;
      }
    }
    lastRear = wheels;
    particles.speedLines(player.x, player.y, player.angle, player.speed);
    particles.step(STEP);
    if (race.state.lapFlash > 0) race.state.lapFlash -= STEP;
    if (shake > 0) shake = Math.max(0, shake - STEP * 26);
    audio.engine(Math.min(1, player.speed / player.spec.topSpeed), screen === SCREEN_PLAY);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (screen === SCREEN_TITLE) handleTitleInput();
    else if (screen === SCREEN_PLAY) handlePlayInput();
    else if (screen === SCREEN_PAUSED) handlePausedInput();
    else handleOverInput();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        stepRace();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      particles.step(STEP);
    }
    renderer.draw({ race, screen, selectedCar, shake });
  }

  // Leaving the tab pauses a running race rather than letting rivals drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  let accumulator = 0;
  let last = performance.now();
  announce('Sunset Coast Grand Prix. Pick a car, then press Space to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
