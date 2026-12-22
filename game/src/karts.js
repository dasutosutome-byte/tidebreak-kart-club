// Kart state and the rival drivers. A kart's `dist` is its total race distance
// (negative on the grid, so lap counting falls out of floor(dist / trackLength)).
// `offset` is lateral position in road half-widths: -1..1 is on the tarmac.
import { RACERS, MAX_SPEED, ACCEL, SEG_LEN, clamp, lerp } from './config.js';
import { findSegment, wrapZ } from './track.js';
import { rngRange } from './random.js';

export function makeKarts(rng) {
  return RACERS.map((r, i) => ({
    idx: i, name: r.name, colors: r, isPlayer: i === 0,
    dist: 0, offset: 0, speed: 0,
    steerVis: 0,          // smoothed steering for drawing tilt / front-wheel angle
    drift: 0,             // -1/0/1 drift direction (player), charge in driftCharge
    driftCharge: 0,
    boostUntil: 0, shieldUntil: 0, spinUntil: 0,
    item: null, rouletteUntil: 0,
    finishedAt: null, lap: 1, lapStart: 0, lastLap: null, bestLap: null,
    // AI personality, fixed per seed so races feel authored rather than random.
    skill: r.skill * rngRange(rng, 0.995, 1.008),
    aggression: rngRange(rng, 0.35, 1),
    wanderPhase: rngRange(rng, 0, Math.PI * 2),
    itemCooldown: rngRange(rng, 4, 9),
    bumpFlash: 0,
  }));
}

// Staggered two-wide grid just behind the finish line; player starts 8th so the
// whole field is in view at the lights and there is a race to fight through.
export function placeOnGrid(karts) {
  const order = [1, 2, 3, 4, 5, 6, 7, 0]; // kart indices front -> back
  order.forEach((kartIdx, slot) => {
    const k = karts[kartIdx];
    const row = Math.floor(slot / 2), col = slot % 2;
    k.dist = -900 - row * 700 - col * 190; // right column half a kart back
    k.offset = col === 0 ? -0.5 : 0.5;
    k.speed = 0; k.lap = 1; k.finishedAt = null;
    k.item = null; k.boostUntil = 0; k.shieldUntil = 0; k.spinUntil = 0; k.drift = 0; k.driftCharge = 0;
  });
}

export const kartZ = (track, kart) => wrapZ(track, kart.dist);
export const isBoosting = (kart, now) => now < kart.boostUntil;
export const isShielded = (kart, now) => now < kart.shieldUntil;
export const isSpinning = (kart, now) => now < kart.spinUntil;

// Rank by total distance; ties broken by who crossed first.
export function standings(karts) {
  return [...karts].sort((a, b) => {
    if (a.finishedAt != null && b.finishedAt != null) return a.finishedAt - b.finishedAt;
    if (a.finishedAt != null) return -1;
    if (b.finishedAt != null) return 1;
    return b.dist - a.dist;
  });
}

// One AI brain tick. Rivals aim for the inside of the coming bend, ease off for
// sharp curves, dodge ink and slower karts, and rubber-band very mildly so the
// player always has somebody to race without the field teleporting around.
export function updateAI(kart, ctx) {
  const { track, karts, player, now, dt, rng } = ctx;
  if (isSpinning(kart, now)) {
    kart.speed = Math.max(0, kart.speed - MAX_SPEED * 1.4 * dt);
    kart.dist += kart.speed * dt;
    return;
  }
  const z = kartZ(track, kart);
  const seg = findSegment(track, z);
  const lookSeg = findSegment(track, z + SEG_LEN * 14);
  const speedPct = kart.speed / MAX_SPEED;

  // Target speed: skill, curve severity ahead, and a gentle rubber band.
  let target = MAX_SPEED * kart.skill;
  const curveAhead = Math.max(Math.abs(seg.curve), Math.abs(lookSeg.curve) * 0.9);
  target *= clamp(1 - Math.max(0, curveAhead - 2.2) * 0.055, 0.62, 1);
  const gap = kart.dist - player.dist;
  if (gap > 5200) target *= 0.955;        // leader eases a touch
  else if (gap < -5200) target *= 1.045;  // straggler finds some pace
  if (isBoosting(kart, now)) target = MAX_SPEED * 1.36;

  // Racing line: hug the inside of the bend, with a personal wobble.
  let wantOffset = clamp(-lookSeg.curve * 0.16, -0.72, 0.72)
    + Math.sin(now * 0.35 + kart.wanderPhase) * 0.14;

  // Avoid the kart directly ahead: lift a little and swing around it.
  for (const other of karts) {
    if (other === kart) continue;
    const dz = other.dist - kart.dist;
    if (dz > 0 && dz < 900 && Math.abs(other.offset - kart.offset) < 0.42) {
      wantOffset = clamp(other.offset + (kart.offset >= other.offset ? 0.62 : -0.62), -0.88, 0.88);
      if (dz < 380 && kart.aggression < 0.75) target = Math.min(target, other.speed * 1.02 + 300);
    }
  }
  // Steer around ink slicks on this segment.
  for (const slick of seg.slicks) {
    if (Math.abs(slick.offset - kart.offset) < 0.4) {
      wantOffset = clamp(slick.offset + (kart.offset >= slick.offset ? 0.7 : -0.7), -0.9, 0.9);
    }
  }

  const steerRate = 1.5 * (0.35 + speedPct);
  kart.offset += clamp(wantOffset - kart.offset, -steerRate * dt, steerRate * dt);
  kart.steerVis = lerp(kart.steerVis, clamp((wantOffset - kart.offset) * 2.2, -1, 1), 0.12);

  // Centrifugal push still applies, so rivals run wide if they enter too hot.
  kart.offset -= seg.curve * speedPct * speedPct * 0.16 * dt * (60 / 60);
  kart.offset = clamp(kart.offset, -1.55, 1.55);
  if (Math.abs(kart.offset) > 1.05) target = Math.min(target, MAX_SPEED / 3.2);

  const rate = kart.speed < target ? ACCEL * 0.92 : -MAX_SPEED * 0.85;
  kart.speed = clamp(kart.speed + rate * dt, 0, MAX_SPEED * 1.42);
  kart.dist += kart.speed * dt;

  // Rivals use what they pick up: boosts on straights, ink when chased.
  kart.itemCooldown -= dt;
  if (kart.item && kart.itemCooldown <= 0) {
    ctx.useItem(kart);
    kart.itemCooldown = rngRange(rng, 5, 11);
  }
}

// Kart-on-kart contact: shove apart, trade a little speed, flash the bump.
export function resolveCollisions(karts, now, onPlayerBump) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dz = a.dist - b.dist;
      if (Math.abs(dz) > 340) continue;
      const dx = a.offset - b.offset;
      if (Math.abs(dx) > 0.38) continue;
      const push = (0.38 - Math.abs(dx)) * 0.5 * (dx >= 0 ? 1 : -1);
      a.offset = clamp(a.offset + push, -1.6, 1.6);
      b.offset = clamp(b.offset - push, -1.6, 1.6);
      const behind = dz < 0 ? a : b, ahead = dz < 0 ? b : a;
      if (behind.speed > ahead.speed) {
        const traded = (behind.speed - ahead.speed) * 0.45;
        behind.speed -= traded; ahead.speed += traded * 0.35;
      }
      a.bumpFlash = b.bumpFlash = now + 0.18;
      if ((a.isPlayer || b.isPlayer) && onPlayerBump) onPlayerBump();
    }
  }
}
