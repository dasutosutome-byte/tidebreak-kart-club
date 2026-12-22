// Item crates and the four things inside them. Crates respawn a few seconds
// after being taken; a short roulette spins in the HUD before the item lands,
// weighted so racers at the back draw the stronger toys.
import { ITEM_KEYS, SEG_LEN, clamp } from './config.js';
import { findSegment, wrapZ } from './track.js';
import { isShielded, isSpinning } from './karts.js';

export function rollItem(rng, position) {
  // position 1..8 — leaders mostly get defence, tail-enders get the comet.
  const weights = position <= 2
    ? { boost: 2, shield: 4, slick: 4, comet: 0.5 }
    : position <= 5
      ? { boost: 4, shield: 3, slick: 2, comet: 2 }
      : { boost: 4, shield: 2, slick: 1, comet: 4 };
  let total = 0;
  for (const k of ITEM_KEYS) total += weights[k];
  let r = rng() * total;
  for (const k of ITEM_KEYS) { r -= weights[k]; if (r <= 0) return k; }
  return 'boost';
}

// Called when a kart crosses a segment: claim a crate if it lines up with one.
export function checkCratePickup(kart, track, now, position, rng, events) {
  if (kart.item || now < kart.rouletteUntil || isSpinning(kart, now)) return;
  const seg = findSegment(track, wrapZ(track, kart.dist));
  for (const box of seg.boxes) {
    if (box.taken) continue;
    if (Math.abs(box.offset - kart.offset) < 0.34) {
      box.taken = true;
      box.respawnAt = now + 6;
      kart.rouletteUntil = now + 0.75;
      kart.pendingItem = rollItem(rng, position);
      if (kart.isPlayer) events.push({ type: 'roulette' });
      return;
    }
  }
}

export function tickCrates(track, now) {
  for (const seg of track.segments) {
    for (const box of seg.boxes) {
      if (box.taken && now >= box.respawnAt) box.taken = false;
    }
    // Ink dries up after a while so the racing line never stays lethal.
    if (seg.slicks.length) seg.slicks = seg.slicks.filter((s) => now - s.bornAt < 14);
  }
}

// Fire whatever the kart is holding. Comets become travelling projectiles in
// ctx.projectiles; everything else applies immediately.
export function useItem(kart, ctx) {
  const { track, karts, now, events, projectiles } = ctx;
  const item = kart.item;
  if (!item || isSpinning(kart, now)) return;
  kart.item = null;
  if (item === 'boost') {
    kart.boostUntil = now + 2.3;
    events.push({ type: 'boost', kart });
  } else if (item === 'shield') {
    kart.shieldUntil = now + 9;
    events.push({ type: 'shield', kart });
  } else if (item === 'slick') {
    const behind = findSegment(track, wrapZ(track, kart.dist - SEG_LEN * 2.2));
    behind.slicks.push({ offset: clamp(kart.offset, -0.95, 0.95), bornAt: now, owner: kart.idx });
    events.push({ type: 'slick', kart });
  } else if (item === 'comet') {
    // Nearest rival ahead becomes the target; with nobody ahead it just flies.
    let target = null, best = Infinity;
    for (const other of karts) {
      const dz = other.dist - kart.dist;
      if (other !== kart && dz > 0 && dz < best) { best = dz; target = other; }
    }
    projectiles.push({
      dist: kart.dist + 420, offset: kart.offset, speed: 0,
      owner: kart.idx, target, bornAt: now,
    });
    events.push({ type: 'comet', kart });
  }
}

// A hit either pops a bubble shield or sends the kart into a spin.
export function applyHit(kart, now, events, cause) {
  if (isSpinning(kart, now)) return;
  if (isShielded(kart, now)) {
    kart.shieldUntil = 0;
    events.push({ type: 'shieldPop', kart, cause });
    return;
  }
  kart.spinUntil = now + 1.7;
  kart.boostUntil = 0;
  events.push({ type: 'spin', kart, cause });
}

// Comets accelerate down the road, steering towards their target's offset.
export function updateProjectiles(projectiles, ctx) {
  const { karts, now, dt, events } = ctx;
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.speed = Math.min(p.speed + 26000 * dt, 21500);
    p.dist += p.speed * dt;
    if (p.target && !p.target.finishedAt) {
      const want = p.target.offset;
      p.offset += clamp(want - p.offset, -1.9 * dt, 1.9 * dt);
      const dz = p.target.dist - p.dist;
      if (dz < 360 && dz > -200 && Math.abs(p.target.offset - p.offset) < 0.45) {
        applyHit(p.target, now, events, 'comet');
        projectiles.splice(i, 1);
        continue;
      }
      if (dz < -600) p.target = null; // overshot; keep flying straight
    }
    if (now - p.bornAt > 6) projectiles.splice(i, 1);
  }
}

// Ink check for every kart each frame (cheap: only the segment underneath).
export function checkSlicks(karts, track, now, events) {
  for (const kart of karts) {
    if (kart.speed < 900 || isSpinning(kart, now)) continue;
    const seg = findSegment(track, wrapZ(track, kart.dist));
    for (const slick of seg.slicks) {
      if (slick.owner === kart.idx && now - slick.bornAt < 1.2) continue;
      if (Math.abs(slick.offset - kart.offset) < 0.3) {
        applyHit(kart, now, events, 'slick');
        seg.slicks.splice(seg.slicks.indexOf(slick), 1);
        break;
      }
    }
  }
}
