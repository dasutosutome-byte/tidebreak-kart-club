// Coral Cove Circuit: a closed loop of road segments. Each segment knows its
// curve (how hard the road bends), its height, the scenery standing beside it
// and which karts / hazards currently sit on it. The renderer projects these
// segments; the physics only ever looks at the segment under a kart.
import { SEG_LEN, RUMBLE, easeIn, easeInOut } from './config.js';
import { rngRange, rngPick } from './random.js';

const BILLBOARDS = ['TIDEBREAK', 'SUNBERRY SODA', 'CORAL COVE', 'PIER 9 KARTS', 'STARFRUIT Co.', 'BUBBLE BAY'];

export function buildTrack(rng) {
  const segments = [];
  let lastY = 0;

  const last = () => segments[segments.length - 1];
  function addSegment(curve, y) {
    const n = segments.length;
    segments.push({
      index: n,
      curve,
      p1: { world: { x: 0, y: lastY, z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { x: 0, y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      sprites: [],   // roadside scenery: { kind, offset, scale, text? }
      karts: [],     // karts whose z falls in this segment (rebuilt each frame)
      boxes: [],     // item crates: { offset, taken, respawnAt }
      slicks: [],    // dropped ink: { offset, bornAt }
      fog: 0, clip: 0, looped: false,
      band: Math.floor(n / RUMBLE) % 2,   // alternating colour band
    });
    lastY = y;
  }
  // One road section: ease the curve/height in, hold, then ease back out.
  function addRoad(enter, hold, leave, curve, y) {
    const startY = lastY, endY = startY + y * SEG_LEN, total = enter + hold + leave;
    for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
  const straight = (n) => addRoad(n, n, n, 0, 0);
  const hill = (n, y) => addRoad(n, n, n, 0, y);
  const curve = (n, c, y = 0) => addRoad(n, n, n, c, y);
  const sCurve = (n, y = 0) => { addRoad(n, n, n, -2.4, y); addRoad(n, n, n, 2.4, -y); };

  // --- the lap: harbour straight, lighthouse sweep, cliff climb, cove esses ---
  straight(16);                 // start/finish straight (grid sits just before segment 0)
  curve(14, 2.2, 6);            // gentle right past the harbour lamps
  straight(10);
  curve(16, -3.4, 14);          // left sweeper climbing towards the lighthouse point
  hill(12, 10);
  curve(14, 4.2, -6);           // fast right over the brow
  straight(8);
  sCurve(13, 8);                // the cove esses
  curve(18, -4.8, -18);         // long downhill left, sea on your right
  straight(12);
  curve(12, 3.0, 4);
  hill(10, -12);                // dip under the palm canopy
  curve(16, 5.2, 10);           // tight right hairpin-ish climb
  straight(10);
  curve(14, -2.6, -8);
  sCurve(11, -6);
  curve(20, 3.8, 16);           // sunset sweep along the cliff edge
  straight(10);
  curve(14, -4.4, -20);         // plunge back towards the harbour
  hill(8, -6);
  curve(12, 2.0, 2);            // final kink onto the start straight

  // Close the loop vertically so the last segment meets the first smoothly.
  const total = segments.length;
  for (let n = 0; n < total; n++) {
    const seg = segments[n];
    seg.p2.world.y = segments[(n + 1) % total].p1.world.y;
  }
  // Flatten the start straight so the grid and finish line sit level.
  for (let n = 0; n < 30; n++) { segments[n].p1.world.y = 0; segments[n].p2.world.y = 0; }
  for (let n = total - 6; n < total; n++) { segments[n].p1.world.y *= (total - n) / 7; segments[n].p2.world.y = segments[(n + 1) % total].p1.world.y; }

  const trackLength = total * SEG_LEN;

  // --- scenery -----------------------------------------------------------------
  for (let n = 0; n < total; n++) {
    const seg = segments[n];
    // Palms and rocks scattered on the sand, denser on the outside of bends.
    if (n % 3 === 0 && rng() < 0.82) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({ kind: 'palm', offset: side * rngRange(rng, 1.7, 3.4), scale: rngRange(rng, 0.85, 1.35), lean: rngRange(rng, -0.16, 0.16) });
    }
    if (n % 7 === 2 && rng() < 0.6) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({ kind: rngPick(rng, ['rock', 'umbrella', 'buoy']), offset: side * rngRange(rng, 1.9, 3.8), scale: rngRange(rng, 0.8, 1.3) });
    }
    // Harbour lamps line both edges every few segments — they read beautifully at dusk.
    if (n % 9 === 0) {
      seg.sprites.push({ kind: 'lamp', offset: -1.28, scale: 1 });
      seg.sprites.push({ kind: 'lamp', offset: 1.28, scale: 1 });
    }
    // Billboards with invented local sponsors, alternating sides.
    if (n % 46 === 20) {
      const side = (n / 46) % 2 === 0 ? 1 : -1;
      seg.sprites.push({ kind: 'billboard', offset: side * 2.5, scale: 1, text: BILLBOARDS[Math.floor(n / 46) % BILLBOARDS.length] });
    }
    // Item crates in rows of three across the road, roughly every 55 segments.
    if (n % 55 === 30) {
      for (const off of [-0.62, 0, 0.62]) seg.boxes.push({ offset: off, taken: false, respawnAt: 0 });
    }
  }
  // Start gantry over the line, chequered banner and all.
  segments[7].sprites.push({ kind: 'gantry', offset: 0, scale: 1 });
  segments[0].isFinish = true;
  segments[1].isFinish = true;

  // --- minimap outline: integrate heading from the curve data ------------------
  const outline = [];
  let hx = 0, hy = 0, heading = -Math.PI / 2;
  for (let n = 0; n < total; n++) {
    heading += segments[n].curve * 0.0095;
    hx += Math.cos(heading); hy += Math.sin(heading);
    outline.push({ x: hx, y: hy });
  }
  // Normalise into a 0..1 box for the HUD.
  const xs = outline.map((p) => p.x), ys = outline.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  for (const p of outline) { p.x = (p.x - minX) / span; p.y = (p.y - minY) / span; }

  return { segments, trackLength, outline };
}

export function findSegment(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / SEG_LEN) % n;
  return track.segments[(idx + n) % n];
}
export const wrapZ = (track, z) => ((z % track.trackLength) + track.trackLength) % track.trackLength;
