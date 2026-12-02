[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/upinhuy/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/upinhuy/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# Sunset Coast Grand Prix

An original top-down arcade racing game for the [make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000). It runs offline in a desktop browser from static files — no build step, no network requests, no borrowed cars, tracks or music.

Race 3 laps around the Sunset Coast Circuit against five rivals. Pick your car — each one drives differently — brake early for Jangkar Hairpin, ride the glowing boost pads, and drift the S-curves.

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

Pick a car (click it, or press `1` / `2` / `3`), then press `Space` to race.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake |
| ← → / A D | Steer |
| Space / Shift | Handbrake drift |
| P / Esc | Pause |
| R | Restart |
| M | Mute |

## The cars

- **Komet GT** — balanced coupe, quick everywhere.
- **Bison Hauler** — heavy muscle truck, huge top speed, slow off the line.
- **Tawon Dart** — featherweight open-wheeler, darts off the line, tops out early.

Rivals are dealt from the same three bodies in six different paints, so every car on the grid reads apart by silhouette and colour.

## What the race has

- A recognisable coastal loop: a long start straight, a fast sweeper, the tight Jangkar Hairpin that punishes late braking, a downhill S, and a chicane onto the finish straight — with a chequered start/finish line that means something.
- Lap counter, position (1st–6th), speed readout in km/h, race time, best lap and last lap, plus a live minimap.
- A 3-2-1-GO light countdown, boost pads, drifting with tyre smoke and skid marks, barrier scrapes with sparks and screen shake, and rubber-banded rivals who stay close for the whole race.
- Synthesised sound (engine, countdown, lap chime, finish fanfare) made live with WebAudio — no audio files.

## Layout

```
main.ts            the entry program: copies game/ + screenshots/ to /output, writes dossier.json
serve.ts           a tiny static server for local play
game/
  index.html       the page
  src/
    config.js      tuning, palette, cars, track points
    track.js       the circuit: Catmull-Rom centreline, lap and surface math
    car.js         arcade car physics: grip, drift, barriers, boost
    rivals.js      the AI drivers: look-ahead steering, early braking, rubber-banding
    race.js        the race: grid, countdown, laps, positions, results
    particles.js   smoke, sparks, skid marks, speed lines
    audio.js       synthesised WebAudio sounds
    input.js       keyboard and mouse
    render.js      canvas drawing: world, cars, HUD, screens
    shots.js       staged screenshot scenes with an autopilot
    random.js      seeded RNG
    main.js        boot and the game loop
screenshots/        1-start, 2-play, 3-drift, 4-end — real renders of the game's own code
```

## Referral

Try make.fun yourself: https://make.fun/r/hv9zk8y5

## License

MIT — see [LICENSE](LICENSE).
