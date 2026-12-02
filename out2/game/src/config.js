// Every tuning number, colour and name in one place. The view is a fixed 1280x720 logical
// area; the camera pans and zooms over a bigger world, so no rule below depends on the screen.
//
// The game is "Sunset Coast Grand Prix": a top-down arcade racer on a coastal loop. Three
// cars play differently (see CARS), five rivals fill the grid, and the race is 3 laps.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** How many laps make a race. */
export const LAPS = 3;

/** How many cars share the grid, player included. */
export const GRID = 6;

/** The world the track lives in; the camera shows a 1280x720 window of it. */
export const WORLD = { width: 2600, height: 1700 };

/**
 * Control points of the Sunset Coast Circuit centreline, in world coordinates, in driving
 * order (clockwise). The loop is a long start straight, a fast right sweeper, a tight
 * hairpin that punishes late braking ("Jangkar Hairpin"), a downhill S, and a chicane that
 * feeds the finish straight. Catmull-Rom smoothing turns these into the racing line.
 */
export const TRACK_POINTS = [
  { x: 320, y: 1380 },
  { x: 900, y: 1410 },
  { x: 1520, y: 1370 },
  { x: 2040, y: 1280 },
  { x: 2330, y: 1020 },
  { x: 2360, y: 690 },
  { x: 2140, y: 430 },
  { x: 1760, y: 350 },
  { x: 1420, y: 300 },
  { x: 1180, y: 470 },
  { x: 1080, y: 780 },
  { x: 880, y: 1010 },
  { x: 610, y: 960 },
  { x: 360, y: 1060 },
  { x: 260, y: 1240 },
];

/** Half the drivable asphalt width, in world pixels. */
export const TRACK_HALF_WIDTH = 95;
/** The barrier band beyond the asphalt: touching it scrapes the car. */
export const BARRIER_WIDTH = 26;

/** A boost pad's length along the track and the speed it adds. */
export const BOOST = { length: 120, bonus: 190, cooldown: 2.5 };

/**
 * The three cars a player can pick. They really do drive differently: Bison carries the
 * highest top speed but is slow off the line and wide in corners; Tawon is the opposite;
 * Komet sits in the middle. Rivals are dealt from the same three bodies, so every silhouette
 * on the grid reads at a glance.
 */
export const CARS = {
  komet: {
    id: 'komet',
    name: 'Komet GT',
    blurb: 'Balanced coupe — quick everywhere',
    body: 'coupe',
    color: '#e5484d',
    dark: '#8f1d22',
    topSpeed: 430,
    accel: 300,
    brake: 520,
    grip: 3.4,
    steer: 2.9,
  },
  bison: {
    id: 'bison',
    name: 'Bison Hauler',
    blurb: 'Heavy muscle truck — huge top speed',
    body: 'truck',
    color: '#3a7bfd',
    dark: '#1c3f8f',
    topSpeed: 478,
    accel: 235,
    brake: 460,
    grip: 2.9,
    steer: 2.4,
  },
  tawon: {
    id: 'tawon',
    name: 'Tawon Dart',
    blurb: 'Featherweight dart — quick off the line',
    body: 'dart',
    color: '#f5b301',
    dark: '#8a6400',
    topSpeed: 398,
    accel: 365,
    brake: 600,
    grip: 4.1,
    steer: 3.4,
  },
};

export const CAR_ORDER = ['komet', 'bison', 'tawon'];

/**
 * One paint per grid slot, so no two cars on the grid ever share a colour: the player is
 * always the red Komet, the rivals take the other five paints across the three bodies.
 */
export const PAINTS = [
  { color: '#e5484d', dark: '#8f1d22' },
  { color: '#3a7bfd', dark: '#1c3f8f' },
  { color: '#f5b301', dark: '#8a6400' },
  { color: '#37c978', dark: '#166b3a' },
  { color: '#b45cf0', dark: '#5e2a86' },
  { color: '#ff7a1a', dark: '#8a3d00' },
];

/** Rival names: original, coastal-town locals, never borrowed from any series. */
export const RIVAL_NAMES = ['Mira', 'Bimo', 'Sari', 'Danu', 'Lestari'];

/** Car footprint, in world pixels (length along the heading, width across it). */
export const CAR_SIZE = { length: 46, width: 24 };

/** Seconds of the 3-2-1-GO countdown before the lights go out. */
export const COUNTDOWN_SECONDS = 3;

/** How far a rival may drift from the player's pace before rubber-banding kicks in. */
export const RUBBER_BAND = { catchUp: 1.12, fallBack: 0.93, range: 900 };

/** Skid-mark and smoke tuning. */
export const SKID = { markLife: 7, smokeLife: 0.8 };

export const PALETTE = {
  backdrop: '#0d1526',
  grass: '#1d5c33',
  grassDark: '#1a5230',
  sand: '#c9a86a',
  sea: '#0e3a5c',
  asphalt: '#33373f',
  asphaltEdge: '#4a4f58',
  kerbRed: '#d43d2a',
  kerbWhite: '#e8e6df',
  startLine: '#f2f2f2',
  boostPad: '#19c2ff',
  line: '#eef1f5',
  text: '#f4f6f8',
  muted: '#9aa5b5',
  panel: 'rgba(10, 16, 28, 0.78)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  gold: '#f5b301',
  green: '#37c978',
  red: '#e5484d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-coast-grand-prix.best-lap-ms';
