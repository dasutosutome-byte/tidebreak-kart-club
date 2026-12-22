// Tidebreak Kart Club — shared constants, racer roster, item catalogue and palette.
// Everything in this game is original: names, art direction and code were written for this entry.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// --- pseudo-3D road geometry -------------------------------------------------
export const SEG_LEN = 200;          // world units per road segment
export const RUMBLE = 3;             // segments per rumble-strip colour band
export const ROAD_W = 2100;          // half-width of the road in world units
export const LANES = 3;
export const CAM_H = 1180;           // camera height above the road
export const CAM_DEPTH = 0.84;       // 1 / tan(fov/2); widened briefly while boosting
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const DRAW_DIST = 150;        // segments drawn ahead of the camera
export const FOG_DENSITY = 4.6;      // exponential fog towards the sunset horizon
export const CENTRIFUGAL = 0.31;     // how hard curves push the kart outwards

// --- kart physics -------------------------------------------------------------
export const MAX_SPEED = SEG_LEN * 62;          // 12 400 u/s flat out
export const ACCEL = MAX_SPEED / 4.2;
export const BRAKE = -MAX_SPEED * 0.95;
export const COAST = -MAX_SPEED / 6;
export const OFFROAD_LIMIT = MAX_SPEED / 3.4;
export const OFFROAD_DECEL = -MAX_SPEED / 1.1;
export const BOOST_MULT = 1.38;                  // top-speed multiplier while boosting
export const TOTAL_LAPS = 3;

// --- the eight racers ---------------------------------------------------------
// body = kart shell, trim = stripe/spoiler accent, suit = driver overalls, helmet = lid.
export const RACERS = [
  { name: 'YOU',    body: '#ffcf3f', trim: '#173a5e', suit: '#1d6fb8', helmet: '#ffcf3f', skill: 1.00 },
  { name: 'Marina', body: '#ff5d73', trim: '#fff3e2', suit: '#7a1f3d', helmet: '#ffe9ec', skill: 0.985 },
  { name: 'Caspian',body: '#2ec4b6', trim: '#073b4c', suit: '#0b5563', helmet: '#d8fff8', skill: 0.975 },
  { name: 'Solene', body: '#ff8c42', trim: '#5e2b06', suit: '#8a3b12', helmet: '#fff1de', skill: 0.965 },
  { name: 'Bram',   body: '#7c5cff', trim: '#e6e0ff', suit: '#34236e', helmet: '#cfc4ff', skill: 0.955 },
  { name: 'Iona',   body: '#4cc9f0', trim: '#08304d', suit: '#14507c', helmet: '#e3f6ff', skill: 0.945 },
  { name: 'Felix',  body: '#80ed99', trim: '#14532d', suit: '#1e6b3a', helmet: '#eaffef', skill: 0.935 },
  { name: 'Odette', body: '#f15bb5', trim: '#4a1030', suit: '#7c1d55', helmet: '#ffe3f3', skill: 0.925 },
];

// --- items --------------------------------------------------------------------
// Picked up from the glowing crates on the racing line. Space / click to use.
export const ITEMS = {
  boost:  { label: 'Sunberry Boost',  blurb: 'A burst of berry-fuelled speed!', color: '#ffb703' },
  shield: { label: 'Bubble Shield',   blurb: 'A soap bubble that eats one hit.', color: '#7ee8fa' },
  slick:  { label: 'Ink Slick',       blurb: 'Drop a slippery ink puddle behind.', color: '#3a2e5c' },
  comet:  { label: 'Starfruit Comet', blurb: 'Homes in on the rival ahead!', color: '#ffd166' },
};
export const ITEM_KEYS = Object.keys(ITEMS);

// --- sunset palette -----------------------------------------------------------
export const PAL = {
  skyTop: '#2b2a6b', skyMid: '#8e4585', skyLow: '#f4845f', horizon: '#ffd29d',
  sun: '#fff3b0', sunGlow: 'rgba(255,183,71,0.55)',
  sea: '#1d6f8e', seaLight: '#3fa7c4', island: '#4a3a6b', headland: '#5c4470',
  roadLight: '#5b5f6e', roadDark: '#545866',
  grassLight: '#edb26c', grassDark: '#dd9950',        // warm sand either side of the road
  rumbleLight: '#fff6ea', rumbleDark: '#e4572e',      // cream / coral kerbs
  lane: '#ffe9c9', fog: '#f7a56b',
  ink: '#241d3f', panel: 'rgba(23,20,48,0.82)', panelEdge: 'rgba(255,210,157,0.55)',
  text: '#fff7ea', muted: '#f2c9a0', accent: '#ffb703', good: '#80ed99', bad: '#ff5d73',
};

export const TRACK_NAME = 'Coral Cove Circuit';
export const GAME_TITLE = 'TIDEBREAK';
export const GAME_SUBTITLE = 'KART CLUB';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeIn = (a, b, t) => a + (b - a) * t * t;
export const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
export const overlap = (x1, w1, x2, w2, pct = 1) => {
  const half = pct / 2;
  return !(x1 + w1 * half < x2 - w2 * half || x1 - w1 * half > x2 + w2 * half);
};
export function fmtTime(sec) {
  if (!isFinite(sec) || sec == null) return '--:--.-';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
export const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
