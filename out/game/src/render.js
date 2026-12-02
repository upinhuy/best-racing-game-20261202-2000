// Everything the eye sees, drawn on one canvas. The world is bigger than the screen, so a
// camera follows the player's car with a little look-ahead and pulls back as speed rises;
// the HUD lives at the screen's edges, off the road. Cars are drawn as three distinct
// silhouettes (coupe, truck, open-wheeler), so the field reads apart at a glance. Nothing
// here owns game state: draw() paints whatever the loop hands it.

import { CAR_ORDER, CARS, FIELD, FONT, LAPS, PALETTE, TRACK_HALF_WIDTH, WORLD } from './config.js';
import { formatTime, speedKmh } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CAR_LENGTH = 46;
const CAR_WIDTH = 24;

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const camera = { x: WORLD.width / 2, y: WORLD.height / 2, zoom: 1 };

  function resize() {
    // The backing store is always the logical field; CSS stretches it to the window, so
    // the game always fills the screen whatever the window's size.
    canvas.width = FIELD.width;
    canvas.height = FIELD.height;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
  }

  function roundRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  /** The coast beyond the circuit: sea on the west edge, grass, and a sandy fringe. */
  function drawGround() {
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    // Mown stripes, so the grass is not a flat void.
    ctx.fillStyle = PALETTE.grassDark;
    for (let y = 0; y < WORLD.height; y += 160) ctx.fillRect(0, y, WORLD.width, 80);
    // The sea and its beach on the west side.
    ctx.fillStyle = PALETTE.sea;
    ctx.fillRect(0, 0, 150, WORLD.height);
    ctx.fillStyle = PALETTE.sand;
    ctx.fillRect(150, 0, 46, WORLD.height);
    // A few palm dots for the coast.
    ctx.fillStyle = '#2c7a45';
    for (const [x, y] of [[230, 300], [245, 900], [225, 1500], [2050, 1600], [420, 200], [2400, 1500]]) {
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTrack(track) {
    const pts = track.points;
    // Asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const point of pts) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.stroke();
    // Edge lines.
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const point of pts) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.stroke();
    // Centre dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const point of pts) ctx.lineTo(point.x, point.y);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    // Kerbs on the sharp corners: small red and white blocks along the outer edge.
    for (let index = 0; index < pts.length; index += 14) {
      if (track.curvatureAhead(index, 60) < 0.2) continue;
      const point = pts[index];
      const nx = -Math.sin(point.angle);
      const ny = Math.cos(point.angle);
      const step = index / 14;
      const outer = step % 2 === 0 ? 1 : -1;
      ctx.fillStyle = step % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.fillRect(
        point.x + nx * outer * (TRACK_HALF_WIDTH - 2) - 5,
        point.y + ny * outer * (TRACK_HALF_WIDTH - 2) - 5,
        10,
        10,
      );
    }
    // The start/finish line: a chequered band across the asphalt, two squares wide along
    // the road and spanning the track.
    const start = pts[0];
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(start.angle);
    const square = 12;
    const rows = Math.floor((TRACK_HALF_WIDTH * 2) / square);
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f2f2f2';
        ctx.fillRect(-square + col * square, -TRACK_HALF_WIDTH + row * square, square, square);
      }
    }
    ctx.restore();
    // Boost pads: glowing cyan bands across the road, with chevrons pointing the way.
    for (const pad of track.boosts) {
      const index = Math.round((pad.s / track.total) * pts.length) % pts.length;
      const point = pts[index];
      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.rotate(point.angle);
      ctx.fillStyle = 'rgba(25, 194, 255, 0.38)';
      ctx.fillRect(-pad.length / 2, -TRACK_HALF_WIDTH + 8, pad.length, TRACK_HALF_WIDTH * 2 - 16);
      ctx.strokeStyle = 'rgba(191, 239, 255, 0.9)';
      ctx.lineWidth = 5;
      for (const offset of [-pad.length / 4, 0, pad.length / 4]) {
        ctx.beginPath();
        ctx.moveTo(offset - 12, -30);
        ctx.lineTo(offset + 12, 0);
        ctx.lineTo(offset - 12, 30);
        ctx.stroke();
      }
      // Keep the label upright whichever way the road runs here.
      if (Math.cos(point.angle) < 0) ctx.rotate(Math.PI);
      ctx.fillStyle = '#dff6ff';
      ctx.font = `bold 20px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BOOST', 0, -TRACK_HALF_WIDTH + 30);
      ctx.restore();
    }
    ctx.textBaseline = 'alphabetic';
  }

  /** One car, drawn pointing along +x, in its own paint and body shape. */
  function drawCarShape(car) {
    const paint = car.paint ?? { color: car.spec.color, dark: car.spec.dark };
    const body = car.spec.body;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, CAR_LENGTH / 2 + 3, CAR_WIDTH / 2 + 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels: four black blocks, splayed out on the open-wheeler.
    ctx.fillStyle = '#101216';
    const wheelOut = body === 'dart' ? CAR_WIDTH / 2 + 2 : CAR_WIDTH / 2 - 1;
    for (const [wx, wy] of [[-14, -wheelOut], [14, -wheelOut], [-14, wheelOut], [14, wheelOut]]) {
      ctx.fillRect(wx - 6, wy - 4, 12, 8);
    }
    if (body === 'truck') {
      // Long bed, cab up front, chrome bumper.
      ctx.fillStyle = paint.color;
      roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 4);
      ctx.fill();
      ctx.fillStyle = paint.dark;
      ctx.fillRect(-CAR_LENGTH / 2 + 4, -CAR_WIDTH / 2 + 3, CAR_LENGTH - 22, CAR_WIDTH - 6);
      ctx.fillStyle = '#bfe3ff';
      ctx.fillRect(6, -CAR_WIDTH / 2 + 4, 10, CAR_WIDTH - 8);
      ctx.fillStyle = '#d7dde6';
      ctx.fillRect(CAR_LENGTH / 2 - 3, -CAR_WIDTH / 2, 3, CAR_WIDTH);
    } else if (body === 'dart') {
      // Slim nose, open cockpit, wide rear wing.
      ctx.fillStyle = paint.color;
      ctx.beginPath();
      ctx.moveTo(CAR_LENGTH / 2, 0);
      ctx.lineTo(6, -9);
      ctx.lineTo(-CAR_LENGTH / 2 + 8, -9);
      ctx.lineTo(-CAR_LENGTH / 2 + 8, 9);
      ctx.lineTo(6, 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#20242c';
      ctx.beginPath();
      ctx.arc(-2, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = paint.dark;
      ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 3, 6, CAR_WIDTH + 6);
    } else {
      // Coupe: sleek body, cabin glass, rear spoiler.
      ctx.fillStyle = paint.color;
      roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 9);
      ctx.fill();
      ctx.fillStyle = '#18202e';
      roundRect(-6, -CAR_WIDTH / 2 + 4, 18, CAR_WIDTH - 8, 5);
      ctx.fill();
      ctx.fillStyle = paint.dark;
      ctx.fillRect(-CAR_LENGTH / 2 + 1, -CAR_WIDTH / 2 + 1, 5, CAR_WIDTH - 2);
      ctx.fillStyle = '#d7dde6';
      ctx.fillRect(CAR_LENGTH / 2 - 4, -CAR_WIDTH / 2 + 2, 2, 4);
      ctx.fillRect(CAR_LENGTH / 2 - 4, CAR_WIDTH / 2 - 6, 2, 4);
    }
    // Headlights.
    ctx.fillStyle = '#fff6c9';
    ctx.fillRect(CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 + 3, 3, 4);
    ctx.fillRect(CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 7, 3, 4);
    ctx.restore();
  }

  function drawSkids(particles) {
    ctx.strokeStyle = 'rgba(12, 12, 14, 0.55)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const mark of particles.skids) {
      if (!mark.active) continue;
      ctx.globalAlpha = clamp(mark.life / SKID_LIFE_FADE, 0, 1) * 0.8;
      ctx.beginPath();
      ctx.moveTo(mark.x1, mark.y1);
      ctx.lineTo(mark.x2, mark.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawParticles(particles) {
    for (const particle of particles.pool) {
      if (!particle.active) continue;
      const ratio = particle.life / particle.maxLife;
      if (particle.kind === 'smoke') {
        ctx.fillStyle = `rgba(210, 210, 210, ${ratio * 0.5})`;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size * (1.6 - ratio * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (particle.kind === 'spark') {
        ctx.fillStyle = `rgba(255, 190, 60, ${ratio})`;
        ctx.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
      } else {
        ctx.strokeStyle = `rgba(255, 255, 255, ${ratio * 0.55})`;
        ctx.lineWidth = particle.size;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - particle.vx * 0.06, particle.y - particle.vy * 0.06);
        ctx.stroke();
      }
    }
  }

  /** The minimap: the whole loop, the cars as dots, the player ringed in white. */
  function drawMinimap(race, x, y, width, height) {
    const track = race.state.track;
    const scale = Math.min(width / WORLD.width, height / WORLD.height);
    const ox = x + (width - WORLD.width * scale) / 2;
    const oy = y + (height - WORLD.height * scale) / 2;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x - 8, y - 8, width + 16, height + 16, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    ctx.strokeStyle = '#8b93a3';
    ctx.lineWidth = 3;
    ctx.beginPath();
    track.points.forEach((point, index) => {
      const px = ox + point.x * scale;
      const py = oy + point.y * scale;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.state.cars) {
      const px = ox + car.x * scale;
      const py = oy + car.y * scale;
      ctx.fillStyle = (car.paint ?? car.spec).color;
      ctx.beginPath();
      ctx.arc(px, py, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function panel(x, y, width, height) {
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /** The race HUD: lap, position, speed, time — all at the edges, off the road. */
  function drawHud(race) {
    const state = race.state;
    const player = state.player;
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap and position.
    panel(16, 14, 250, 92);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 30px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${Math.min(state.lap, LAPS)}/${LAPS}`, 32, 48);
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillStyle = player.place === 1 ? PALETTE.gold : PALETTE.text;
    ctx.fillText(`${player.place}${['st', 'nd', 'rd'][player.place - 1] ?? 'th'} / ${state.cars.length}`, 32, 84);
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(formatTime(state.timeMs), 150, 84);
    // Top-right: minimap.
    drawMinimap(race, FIELD.width - 250, 22, 220, 140);
    // Bottom-right: the speed dial.
    panel(FIELD.width - 216, FIELD.height - 104, 200, 90);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText(String(speedKmh(player)), FIELD.width - 66, FIELD.height - 44);
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('km/h', FIELD.width - 30, FIELD.height - 44);
    if (player.boostTimer > 0) {
      ctx.fillStyle = '#19c2ff';
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText('BOOST!', FIELD.width - 30, FIELD.height - 76);
    }
    // Bottom-left: best lap and last lap.
    panel(16, FIELD.height - 104, 250, 90);
    ctx.textAlign = 'left';
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('BEST LAP', 32, FIELD.height - 76);
    ctx.fillText('LAST LAP', 32, FIELD.height - 44);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(formatTime(state.bestLapMs), 130, FIELD.height - 74);
    ctx.fillText(formatTime(player.lastLapMs), 130, FIELD.height - 42);
    // Countdown lights, dead centre.
    if (state.phase === 'countdown') {
      const shown = Math.ceil(state.countdown);
      ctx.textAlign = 'center';
      ctx.font = `bold 110px ${FONT}`;
      ctx.fillStyle = shown > 0 ? PALETTE.red : PALETTE.green;
      ctx.fillText(shown > 0 ? String(shown) : 'GO!', FIELD.width / 2, FIELD.height / 2 - 40);
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillStyle = PALETTE.text;
      ctx.fillText('Get ready…', FIELD.width / 2, FIELD.height / 2 + 10);
    }
    // A flash when a lap is completed.
    if (state.lapFlash && state.lapFlash > 0) {
      ctx.textAlign = 'center';
      ctx.font = `bold 44px ${FONT}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(`LAP ${state.lap - 1} DONE — ${formatTime(player.lastLapMs)}`, FIELD.width / 2, 150);
    }
    // After the finish, the cool-down lap: the field is still coming home.
    if (state.phase === 'finished' && !state.resultsReady) {
      ctx.textAlign = 'center';
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillStyle = PALETTE.text;
      ctx.fillText('FINISHED — waiting for the field…', FIELD.width / 2, 150);
    }
  }

  /** A car card for the title screen's picker. */
  function drawCarCard(x, y, width, height, carId, selected) {
    const spec = CARS[carId];
    panel(x, y, width, height);
    if (selected) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 3;
      roundRect(x, y, width, height, 12);
      ctx.stroke();
    }
    // The car itself, drawn big.
    ctx.save();
    ctx.translate(x + width / 2, y + 62);
    ctx.scale(1.7, 1.7);
    drawCarShape({ spec, paint: { color: spec.color, dark: spec.dark }, x: 0, y: 0, angle: 0 });
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(spec.name, x + width / 2, y + 118);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(spec.blurb, x + width / 2, y + 142);
    // Stat bars: top speed, acceleration, handling.
    const stats = [
      ['Top speed', spec.topSpeed / 480],
      ['Acceleration', spec.accel / 365],
      ['Handling', spec.grip / 4.1],
    ];
    stats.forEach(([label, ratio], index) => {
      const barY = y + 164 + index * 24;
      ctx.textAlign = 'left';
      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(label, x + 18, barY + 4);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 110, barY - 8, width - 130, 10);
      ctx.fillStyle = spec.color;
      ctx.fillRect(x + 110, barY - 8, (width - 130) * clamp(ratio, 0, 1), 10);
    });
  }

  function drawTitle(race, selectedCar) {
    // The track behind, dimmed, with the cars sitting on the grid.
    drawWorld(race, 0, true);
    ctx.fillStyle = 'rgba(6, 10, 18, 0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillText('SUNSET COAST', FIELD.width / 2, 96);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('G R A N D   P R I X', FIELD.width / 2, 136);
    ctx.font = `18px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('3 laps around the coast · 6 cars · brake early for Jangkar Hairpin', FIELD.width / 2, 168);
    const cardWidth = 300;
    const gap = 24;
    const startX = (FIELD.width - (cardWidth * 3 + gap * 2)) / 2;
    CAR_ORDER.forEach((carId, index) => {
      drawCarCard(startX + index * (cardWidth + gap), 200, cardWidth, 250, carId, carId === selectedCar);
    });
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('Pick your car — click it, or press 1 / 2 / 3 — then press SPACE to race', FIELD.width / 2, 496);
    ctx.font = `17px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('Drive: ↑ accelerate · ↓ brake · ← → steer · SPACE drift · P pause · R restart · M mute', FIELD.width / 2, 532);
    ctx.fillText('Boost pads glow blue. Grass slows you down. The barrier bites back.', FIELD.width / 2, 560);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('An original game — no borrowed cars, tracks or music.', FIELD.width / 2, 596);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.66)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 56px ${FONT}`;
    ctx.fillText('PAUSED', FIELD.width / 2, FIELD.height / 2 - 10);
    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('P or ESC to keep racing · R to restart', FIELD.width / 2, FIELD.height / 2 + 32);
  }

  function drawResults(race) {
    const state = race.state;
    const player = state.player;
    ctx.fillStyle = 'rgba(6, 10, 18, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = player.place === 1 ? PALETTE.gold : PALETTE.text;
    ctx.font = `bold 60px ${FONT}`;
    const suffix = ['st', 'nd', 'rd'][player.place - 1] ?? 'th';
    ctx.fillText(player.place === 1 ? 'YOU WIN!' : `YOU FINISHED ${player.place}${suffix}`, FIELD.width / 2, 120);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `20px ${FONT}`;
    ctx.fillText(`Total time ${formatTime(player.finishTime)} · Best lap ${formatTime(state.bestLapMs)}`, FIELD.width / 2, 160);
    // The finishing order.
    const rows = [...state.cars].sort((a, b) => (a.finishTime || 1e15) - (b.finishTime || 1e15));
    rows.forEach((car, index) => {
      const y = 210 + index * 52;
      panel(FIELD.width / 2 - 260, y, 520, 44);
      ctx.textAlign = 'left';
      ctx.fillStyle = car.isPlayer ? PALETTE.gold : PALETTE.text;
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText(`${index + 1}. ${car.name}`, FIELD.width / 2 - 240, y + 30);
      ctx.textAlign = 'right';
      ctx.font = `20px ${FONT}`;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(car.finished ? formatTime(car.finishTime) : 'DNF', FIELD.width / 2 + 240, y + 30);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText('Press R to race again', FIELD.width / 2, 210 + rows.length * 52 + 30);
  }

  /** The world itself: ground, track, marks, particles, cars — under the camera. */
  function drawWorld(race, shake, snap) {
    const state = race.state;
    const player = state.player;
    // The camera chases the player with a look-ahead and pulls back with speed. A staged
    // screenshot snaps it straight onto the player: two painted frames are not enough
    // for the chase to catch up.
    const lookX = player.x + player.vx * 0.28;
    const lookY = player.y + player.vy * 0.28;
    const targetZoom = clamp(1.05 - player.speed / 2600, 0.8, 1.0);
    if (snap) {
      camera.zoom = targetZoom;
      camera.x = lookX;
      camera.y = lookY;
    } else {
      camera.zoom += (targetZoom - camera.zoom) * 0.04;
      camera.x += (lookX - camera.x) * 0.12;
      camera.y += (lookY - camera.y) * 0.12;
    }
    const shakeX = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const shakeY = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    ctx.save();
    ctx.translate(FIELD.width / 2, FIELD.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x + shakeX, -camera.y + shakeY);
    drawGround();
    drawTrack(state.track);
    drawSkids(race.particles);
    drawParticles(race.particles);
    // Cars furthest back first, so the leader never hides behind a rival.
    const ordered = [...state.cars].sort((a, b) => (a.place ?? 6) - (b.place ?? 6)).reverse();
    for (const car of ordered) drawCarShape(car);
    ctx.restore();
  }

  /** Paint one frame. `view` carries the race, the screen and the picker state. */
  function draw(view) {
    const race = view.race;
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    if (view.screen === SCREEN_TITLE) {
      drawTitle(race, view.selectedCar);
      return;
    }
    drawWorld(race, view.shake ?? 0, view.snapCamera ?? false);
    if (view.screen === SCREEN_PLAY || view.screen === SCREEN_PAUSED) drawHud(race);
    if (view.screen === SCREEN_PAUSED) drawPaused();
    if (view.screen === SCREEN_OVER) drawResults(race);
  }

  resize();
  return { draw, resize, camera };
}

const SKID_LIFE_FADE = 7;
