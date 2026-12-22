// Deterministic screenshot staging (?shot=grid|race|item|finish&seed=N).
// Each scene puts the real game into a genuine race state — karts placed on
// the grid, mid-drift in the pack, shield up after a crate, crossing the line
// first — then renders exactly one frame through the normal render path.
import { MAX_SPEED, SEG_LEN, TOTAL_LAPS } from './config.js';
import { placeOnGrid } from './karts.js';

function setKart(kart, dist, offset, speed) {
  kart.dist = dist; kart.offset = offset; kart.speed = speed;
  kart.steerVis = 0; kart.drift = 0; kart.driftCharge = 0;
  kart.boostUntil = 0; kart.shieldUntil = 0; kart.spinUntil = 0;
  kart.item = null; kart.pendingItem = null; kart.rouletteUntil = 0;
  kart.finishedAt = null;
}

// Find a segment index that holds an item-crate row, near a target lap fraction.
function crateRowSegment(game, around) {
  const segs = game.track.segments;
  let best = 30, bestDiff = Infinity;
  for (let i = 0; i < segs.length; i++) {
    if (!segs[i].boxes.length) continue;
    const diff = Math.abs(i - around);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return best;
}

export function stageShot(game, name) {
  const { karts, player, track } = game;
  const TL = track.trackLength;
  game.time = 24.6;
  game.now = game.time;
  game.projectiles = [];
  game.banner = null; game.toast = null;
  game.startLights = null;
  const byName = Object.fromEntries(karts.map((k) => [k.name, k]));

  if (name === 'grid') {
    placeOnGrid(karts);
    game.state = 'countdown';
    game.countdownT = 1.28;          // big "2" on screen
    game.startLights = 2;
    game.raceTime = 0;
    player.lap = 1; player.bestLap = null;
  } else if (name === 'race') {
    // Cover shot: lap 2, third place, mid-drift with a full charge, rivals
    // alongside and ahead, crate row coming up, comet in the item slot.
    const rowSeg = crateRowSegment(game, 250);
    const base = TL + (rowSeg - 17) * SEG_LEN;
    setKart(player, base, 0.16, MAX_SPEED * 0.96);
    player.drift = 1; player.driftCharge = 1.85; player.steerVis = 0.85;
    player.item = 'comet'; player.lap = 2; player.bestLap = 38.4;
    setKart(byName.Marina, base + 640, -0.48, MAX_SPEED * 0.97);
    byName.Marina.item = 'shield';
    setKart(byName.Caspian, base + 1240, 0.38, MAX_SPEED * 0.98);
    setKart(byName.Solene, base - 330, -0.66, MAX_SPEED * 0.95);
    setKart(byName.Bram, base - 1450, 0.62, MAX_SPEED * 0.96);
    setKart(byName.Iona, base - 2150, 0.55, MAX_SPEED * 0.94);
    setKart(byName.Felix, base - 2900, -0.3, MAX_SPEED * 0.93);
    setKart(byName.Odette, base - 3650, 0.25, MAX_SPEED * 0.92);
    for (const k of karts) if (!k.isPlayer) k.lap = 2;
    game.state = 'race';
    game.raceTime = 47.3;
    game.toast = { text: 'Drift boost charged — release SHIFT!', until: game.time + 5 };
  } else if (name === 'item') {
    // Just grabbed a crate: bubble shield up, comet ready, more crates ahead.
    const rowSeg = crateRowSegment(game, 415);
    const base = TL + (rowSeg - 15) * SEG_LEN;
    setKart(player, base, -0.22, MAX_SPEED * 0.94);
    player.shieldUntil = game.time + 8;
    player.item = 'comet'; player.lap = 2; player.bestLap = 39.1;
    player.steerVis = -0.4;
    setKart(byName.Marina, base + 880, 0.3, MAX_SPEED * 0.96);
    setKart(byName.Caspian, base + 430, -0.62, MAX_SPEED * 0.95);
    setKart(byName.Solene, base + 1520, -0.15, MAX_SPEED * 0.97);
    setKart(byName.Bram, base - 420, 0.58, MAX_SPEED * 0.94);
    setKart(byName.Iona, base - 1150, -0.4, MAX_SPEED * 0.93);
    setKart(byName.Felix, base - 1900, 0.2, MAX_SPEED * 0.92);
    setKart(byName.Odette, base - 2600, -0.55, MAX_SPEED * 0.91);
    for (const k of karts) if (!k.isPlayer) k.lap = 2;
    // A comet already in flight towards Marina sells the item system.
    game.projectiles = [{
      dist: base + 560, offset: 0.05, speed: 19000,
      owner: player.idx, target: byName.Marina, bornAt: game.time - 0.4,
    }];
    game.state = 'race';
    game.raceTime = 63.8;
    game.banner = { text: 'BUBBLE SHIELD!', until: game.time + 5, color: '#7ee8fa' };
    game.toast = { text: 'Starfruit Comet ready — SPACE to fire at Marina', until: game.time + 5 };
  } else if (name === 'finish') {
    // Crossing the line first: chequers under the kart, rivals behind,
    // victory headline, confetti and the full results table.
    const line = TOTAL_LAPS * TL;
    setKart(player, line + 150, 0.05, MAX_SPEED * 0.9);
    player.lap = TOTAL_LAPS; player.bestLap = 37.86;
    player.finishedAt = 118.4;
    player.boostUntil = game.time + 1.2;
    setKart(byName.Marina, line - 3400, -0.45, MAX_SPEED * 0.95);
    setKart(byName.Caspian, line - 5900, 0.4, MAX_SPEED * 0.94);
    setKart(byName.Solene, line - 8600, -0.15, MAX_SPEED * 0.93);
    setKart(byName.Bram, line - 11800, 0.55, MAX_SPEED * 0.92);
    setKart(byName.Iona, line - 15400, -0.6, MAX_SPEED * 0.91);
    setKart(byName.Felix, line - 19600, 0.15, MAX_SPEED * 0.9);
    setKart(byName.Odette, line - 24500, -0.3, MAX_SPEED * 0.89);
    for (const k of karts) if (!k.isPlayer) k.lap = TOTAL_LAPS;
    game.state = 'results';
    game.raceTime = 118.4;
  } else {
    return false;
  }

  // Camera glued behind the player exactly as in live play.
  game.position = player.dist - 1180 * 0.84;
  game.camX = player.offset * 2100 * 0.86;
  game.skyOffset = 0.4; game.hillOffset = 0.25;
  game.camDepth = 0.84;
  return true;
}
