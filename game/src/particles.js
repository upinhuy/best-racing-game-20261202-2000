// The things a race leaves behind: tyre smoke, barrier sparks, skid marks on the asphalt
// and the speed lines that make velocity visible. Particles are a fixed pool, allocated once;
// skid marks are a capped trail. Nothing here allocates while the race runs.

import { SKID } from './config.js';

const PARTICLE_POOL = 240;
const SKID_POOL = 600;

export function createParticles() {
  const pool = [];
  for (let index = 0; index < PARTICLE_POOL; index += 1) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 4, kind: 'smoke' });
  }
  const skids = [];
  for (let index = 0; index < SKID_POOL; index += 1) {
    skids.push({ active: false, x1: 0, y1: 0, x2: 0, y2: 0, life: 0 });
  }
  let skidCursor = 0;

  function spawn(kind, x, y, vx, vy, life, size) {
    for (const particle of pool) {
      if (particle.active) continue;
      particle.active = true;
      particle.kind = kind;
      particle.x = x;
      particle.y = y;
      particle.vx = vx;
      particle.vy = vy;
      particle.life = life;
      particle.maxLife = life;
      particle.size = size;
      return;
    }
  }

  /** A puff of tyre smoke at the car's rear wheels. */
  function smoke(x, y, vx, vy) {
    spawn('smoke', x, y, vx * 0.25 + (Math.random() - 0.5) * 30, vy * 0.25 + (Math.random() - 0.5) * 30, SKID.smokeLife, 7 + Math.random() * 6);
  }

  /** A burst of orange sparks where the car scraped the barrier. */
  function sparks(x, y, nx, ny) {
    for (let index = 0; index < 10; index += 1) {
      const spread = (Math.random() - 0.5) * 2.4;
      spawn('spark', x, y, nx * (60 + Math.random() * 160) + spread * 120, ny * (60 + Math.random() * 160) + spread * 120, 0.25 + Math.random() * 0.25, 2.5 + Math.random() * 2);
    }
  }

  /** A stretch of speed lines behind a fast car: velocity you can see. */
  function speedLines(x, y, angle, speed) {
    if (speed < 300) return;
    const count = speed > 400 ? 2 : 1;
    for (let index = 0; index < count; index += 1) {
      const side = (Math.random() - 0.5) * 90;
      const back = 30 + Math.random() * 60;
      const px = x - Math.cos(angle) * back - Math.sin(angle) * side;
      const py = y - Math.sin(angle) * back + Math.cos(angle) * side;
      spawn('line', px, py, -Math.cos(angle) * speed * 0.9, -Math.sin(angle) * speed * 0.9, 0.22, 2);
    }
  }

  /** One segment of skid mark between the rear wheels' last two spots. */
  function skidMark(x1, y1, x2, y2) {
    const mark = skids[skidCursor];
    skidCursor = (skidCursor + 1) % SKID_POOL;
    mark.active = true;
    mark.x1 = x1;
    mark.y1 = y1;
    mark.x2 = x2;
    mark.y2 = y2;
    mark.life = SKID.markLife;
  }

  function step(dt) {
    for (const particle of pool) {
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.active = false;
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 1 - 2.4 * dt;
      particle.vy *= 1 - 2.4 * dt;
    }
    for (const mark of skids) {
      if (!mark.active) continue;
      mark.life -= dt;
      if (mark.life <= 0) mark.active = false;
    }
  }

  return { smoke, sparks, speedLines, skidMark, step, pool, skids };
}
