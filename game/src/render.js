// Canvas renderer: a segment-projected pseudo-3D road under a sunset sky.
// The road is drawn near-to-far as trapezoids (sand, kerbs, tarmac, lane
// paint), then scenery, crates, hazards and karts are painted far-to-near so
// nearer objects correctly overlap farther ones. All art is vector shapes
// drawn here — the game ships no image assets at all.
import {
  VIEW_W as W, VIEW_H as H, SEG_LEN, ROAD_W, CAM_H, CAM_DEPTH, PLAYER_Z,
  DRAW_DIST, FOG_DENSITY, PAL, clamp, lerp,
} from './config.js';
import { findSegment, wrapZ } from './track.js';
import { isBoosting, isShielded, isSpinning } from './karts.js';

const KART_WORLD_W = 610; // kart width in world units (road is 4200 wide)

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}
function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- background
function drawBackground(ctx, game) {
  const horizon = H * 0.515;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.25);
  sky.addColorStop(0, PAL.skyTop);
  sky.addColorStop(0.45, PAL.skyMid);
  sky.addColorStop(0.78, PAL.skyLow);
  sky.addColorStop(1, PAL.horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stars fading in at the top of the sky.
  ctx.fillStyle = 'rgba(255,247,234,0.8)';
  for (let i = 0; i < 46; i++) {
    const sx = ((i * 173.3 + game.skyOffset * 14) % (W + 40) + W + 40) % (W + 40) - 20;
    const sy = (i * 67.7) % (H * 0.3);
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(game.now * 0.7 + i * 1.7));
    ctx.globalAlpha = tw * (1 - sy / (H * 0.34));
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // The sun, low over the water, drifting opposite the curves (parallax).
  const sunX = W * 0.68 - (game.skyOffset % 2) * 130;
  const sunY = horizon - 46;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 240);
  glow.addColorStop(0, PAL.sunGlow);
  glow.addColorStop(1, 'rgba(255,183,71,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 240, sunY - 240, 480, 480);
  ctx.fillStyle = PAL.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(244,132,95,0.85)';
  ctx.fillRect(sunX - 44, sunY + 12, 88, 5);
  ctx.fillRect(sunX - 44, sunY + 24, 88, 7);

  // Clouds: clusters of soft puffs in dusk pink, lit from below by the sun.
  for (let i = 0; i < 7; i++) {
    const cx = (((i * 331 + game.skyOffset * 42 + game.now * 2.2) % (W + 360)) + W + 360) % (W + 360) - 180;
    const cy = 56 + (i % 3) * 48 + Math.sin(i * 2.4) * 10;
    const s = 0.62 + (i % 4) * 0.2;
    ctx.fillStyle = 'rgba(214,120,150,0.2)';
    for (const [dx, dy, r] of [[-52, 8, 30], [-18, -4, 40], [22, -8, 44], [58, 6, 30], [0, 10, 42]]) {
      ctx.beginPath(); ctx.arc(cx + dx * s, cy + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,196,165,0.26)';
    for (const [dx, dy, r] of [[-16, 6, 34], [24, 2, 36]]) {
      ctx.beginPath(); ctx.arc(cx + dx * s, cy + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Sea band with a glitter path under the sun.
  const sea = ctx.createLinearGradient(0, horizon, 0, H);
  sea.addColorStop(0, PAL.seaLight);
  sea.addColorStop(0.25, PAL.sea);
  sea.addColorStop(1, '#14455e');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, W, H - horizon);
  ctx.strokeStyle = 'rgba(255,210,157,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const yy = horizon + 6 + i * 5.2;
    const spread = 26 + i * 7;
    const xx = sunX + Math.sin(i * 12.9898) * spread;
    const len = 14 + (i % 5) * 9;
    ctx.globalAlpha = 0.5 - i * 0.014;
    ctx.beginPath(); ctx.moveTo(xx - len / 2, yy); ctx.lineTo(xx + len / 2, yy); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Island silhouettes and a headland, sliding slower than the sky.
  const isl = (baseX, wdt, hgt, color) => {
    const x = (((baseX - game.hillOffset * 90) % (W + 700)) + W + 700) % (W + 700) - 350;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - wdt / 2, horizon + 3);
    ctx.quadraticCurveTo(x - wdt * 0.18, horizon - hgt, x + wdt * 0.08, horizon - hgt * 0.82);
    ctx.quadraticCurveTo(x + wdt * 0.34, horizon - hgt * 0.55, x + wdt / 2, horizon + 3);
    ctx.closePath(); ctx.fill();
  };
  isl(240, 430, 58, PAL.island);
  isl(980, 560, 40, PAL.headland);
  isl(640, 300, 26, PAL.island);
}

// ---------------------------------------------------------------- road pieces
function renderSegment(ctx, seg) {
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const band = seg.band;
  // Sand shoulder fills the whole width; the sea/sky show above the far end.
  ctx.fillStyle = band ? PAL.grassLight : PAL.grassDark;
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);

  const r1 = p1.w / 7.5, r2 = p2.w / 7.5;               // kerb width
  const l1 = p1.w / 42, l2 = p2.w / 42;                 // lane paint width
  const rumble = band ? PAL.rumbleLight : PAL.rumbleDark;
  polygon(ctx, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y, rumble);
  polygon(ctx, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y, rumble);
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    band ? PAL.roadLight : PAL.roadDark);

  if (seg.isFinish) {
    // Chequered finish line painted across the tarmac.
    const cols = 12, rows = 2;
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows, t1 = (r + 1) / rows;
      const yA = lerp(p1.y, p2.y, t0), yB = lerp(p1.y, p2.y, t1);
      const xA = lerp(p1.x, p2.x, t0), xB = lerp(p1.x, p2.x, t1);
      const wA = lerp(p1.w, p2.w, t0), wB = lerp(p1.w, p2.w, t1);
      for (let c = 0; c < cols; c++) {
        if ((c + r) % 2) continue;
        const f0 = -1 + (2 * c) / cols, f1 = -1 + (2 * (c + 1)) / cols;
        polygon(ctx, xA + f0 * wA, yA, xA + f1 * wA, yA, xB + f1 * wB, yB, xB + f0 * wB, yB, '#fff7ea');
      }
    }
  } else if (band) {
    // Lane dashes at the two lane boundaries.
    for (const f of [-1 / 3, 1 / 3]) {
      polygon(ctx,
        p1.x + f * p1.w - l1, p1.y, p1.x + f * p1.w + l1, p1.y,
        p2.x + f * p2.w + l2, p2.y, p2.x + f * p2.w - l2, p2.y, PAL.lane);
    }
  }
  if (seg.fog > 0.01) {
    ctx.globalAlpha = seg.fog * 0.82;
    ctx.fillStyle = PAL.fog;
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- scenery
function drawPalm(ctx, x, y, s, lean) {
  const hgt = 300 * s;
  ctx.strokeStyle = '#7a4a2b';
  ctx.lineWidth = Math.max(2, 17 * s);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * hgt * 0.4, y - hgt * 0.62, x + lean * hgt, y - hgt);
  ctx.stroke();
  const tx = x + lean * hgt, ty = y - hgt;
  ctx.strokeStyle = '#2e7d4f';
  ctx.lineWidth = Math.max(2, 13 * s);
  for (let i = 0; i < 7; i++) {
    const ang = Math.PI * (0.06 + i * 0.145);
    const len = 128 * s;
    const ex = tx + Math.cos(ang) * len * (i < 3.5 ? -1 : 1) * (0.55 + Math.abs(i - 3) * 0.18);
    const ey = ty - Math.sin(ang) * len * 0.55 + 34 * s;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + (ex - tx) * 0.55, ty - 46 * s, ex, ey);
    ctx.stroke();
  }
  ctx.fillStyle = '#5d3a1e';
  for (const dx of [-11, 9]) { ctx.beginPath(); ctx.arc(tx + dx * s, ty + 12 * s, 11 * s, 0, Math.PI * 2); ctx.fill(); }
}
function drawLamp(ctx, x, y, s) {
  const hgt = 265 * s;
  ctx.strokeStyle = '#2c2a4a';
  ctx.lineWidth = Math.max(2, 10 * s);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - hgt); ctx.stroke();
  const glow = ctx.createRadialGradient(x, y - hgt, 2, x, y - hgt, 66 * s);
  glow.addColorStop(0, 'rgba(255,220,150,0.95)');
  glow.addColorStop(0.35, 'rgba(255,183,71,0.4)');
  glow.addColorStop(1, 'rgba(255,183,71,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - hgt, 66 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath(); ctx.arc(x, y - hgt, 13 * s, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2c2a4a'; ctx.lineWidth = Math.max(1.5, 5 * s);
  ctx.beginPath(); ctx.arc(x, y - hgt, 15 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
}
function drawBillboard(ctx, x, y, s, text) {
  const w = 430 * s, h = 165 * s, top = y - 320 * s;
  ctx.fillStyle = '#3a3557';
  ctx.fillRect(x - w * 0.36, top + h, 16 * s, y - top - h);
  ctx.fillRect(x + w * 0.36 - 16 * s, top + h, 16 * s, y - top - h);
  const grad = ctx.createLinearGradient(x, top, x, top + h);
  grad.addColorStop(0, '#ff8c42'); grad.addColorStop(1, '#e4572e');
  ctx.fillStyle = grad;
  roundRect(ctx, x - w / 2, top, w, h, 18 * s); ctx.fill();
  ctx.strokeStyle = '#fff3e2'; ctx.lineWidth = Math.max(2, 8 * s);
  roundRect(ctx, x - w / 2 + 9 * s, top + 9 * s, w - 18 * s, h - 18 * s, 12 * s); ctx.stroke();
  ctx.fillStyle = '#fff7ea';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.max(9, 54 * s)}px system-ui, sans-serif`;
  ctx.fillText(text, x, top + h * 0.42, w * 0.88);
  ctx.font = `700 ${Math.max(7, 27 * s)}px system-ui, sans-serif`;
  ctx.fillStyle = '#ffe3c2';
  ctx.fillText('· CORAL COVE ·', x, top + h * 0.76, w * 0.8);
}
function drawRock(ctx, x, y, s) {
  ctx.fillStyle = '#6b5b7a';
  ctx.beginPath();
  ctx.moveTo(x - 85 * s, y); ctx.lineTo(x - 48 * s, y - 66 * s); ctx.lineTo(x + 6 * s, y - 92 * s);
  ctx.lineTo(x + 62 * s, y - 48 * s); ctx.lineTo(x + 88 * s, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#85749a';
  ctx.beginPath();
  ctx.moveTo(x - 48 * s, y - 66 * s); ctx.lineTo(x + 6 * s, y - 92 * s); ctx.lineTo(x + 30 * s, y - 30 * s);
  ctx.lineTo(x - 20 * s, y - 26 * s); ctx.closePath(); ctx.fill();
}
function drawUmbrella(ctx, x, y, s) {
  ctx.strokeStyle = '#fff3e2'; ctx.lineWidth = Math.max(2, 8 * s);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 12 * s, y - 150 * s); ctx.stroke();
  const cx = x + 12 * s, cy = y - 150 * s, r = 118 * s;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#ff5d73' : '#fff3e2';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, Math.PI + (i * Math.PI) / 6, Math.PI + ((i + 1) * Math.PI) / 6);
    ctx.closePath(); ctx.fill();
  }
}
function drawBuoy(ctx, x, y, s) {
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(x - 34 * s, y); ctx.lineTo(x - 18 * s, y - 118 * s); ctx.lineTo(x + 18 * s, y - 118 * s);
  ctx.lineTo(x + 34 * s, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3e2';
  ctx.fillRect(x - 27 * s, y - 74 * s, 54 * s, 26 * s);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.arc(x, y - 132 * s, 13 * s, 0, Math.PI * 2); ctx.fill();
}
function drawGantry(ctx, seg, game) {
  const p = seg.p1.screen;
  const halfSpan = p.w * 1.3;
  const topY = p.y - p.w * 0.8;
  const postW = Math.max(3, p.w * 0.07);
  ctx.fillStyle = '#2c2a4a';
  ctx.fillRect(p.x - halfSpan - postW / 2, topY, postW, p.y - topY);
  ctx.fillRect(p.x + halfSpan - postW / 2, topY, postW, p.y - topY);
  // Banner with chequered trim.
  const bh = p.w * 0.27;
  const grad = ctx.createLinearGradient(0, topY, 0, topY + bh);
  grad.addColorStop(0, '#173a5e'); grad.addColorStop(1, '#0e2a47');
  ctx.fillStyle = grad;
  roundRect(ctx, p.x - halfSpan, topY, halfSpan * 2, bh, bh * 0.16); ctx.fill();
  const sq = bh * 0.24;
  for (let i = 0; i < Math.floor((halfSpan * 2) / sq); i++) {
    if (i % 2) continue;
    ctx.fillStyle = '#fff7ea';
    ctx.fillRect(p.x - halfSpan + i * sq, topY + bh - sq, sq, sq);
  }
  ctx.fillStyle = '#ffd29d';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.max(8, bh * 0.44)}px system-ui, sans-serif`;
  ctx.fillText('CORAL COVE CIRCUIT', p.x, topY + bh * 0.38, halfSpan * 1.86);
  // Start lights under the banner.
  const lights = game.startLights; // 0..3 reds lit, 4 = green
  if (lights != null && p.w > 60) {
    const lw = bh * 0.62, lh = bh * 0.3, lx = p.x - lw / 2, ly = topY + bh + 6;
    ctx.fillStyle = 'rgba(20,18,40,0.92)';
    roundRect(ctx, lx, ly, lw, lh, lh * 0.3); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const cx = lx + lw * (0.22 + i * 0.28), cy = ly + lh / 2, r = lh * 0.32;
      ctx.fillStyle = lights === 4 ? '#51e07a' : (i < lights ? '#ff3b30' : '#4a2030');
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}
function drawSprite(ctx, seg, sprite, game) {
  const p = seg.p1.screen;
  if (sprite.kind === 'gantry') { drawGantry(ctx, seg, game); return; }
  const scale = p.scale;
  const destX = p.x + scale * sprite.offset * ROAD_W * (W / 2);
  const destY = p.y;
  // Sprite world heights are authored around ~300 units; convert via projection.
  const s = scale * (W / 2) * sprite.scale * 2.6;
  if (s < 0.004) return;
  if (destY - 340 * s > seg.clip + 40) return; // fully hidden behind a crest
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, seg.clip); ctx.clip();
  if (sprite.kind === 'palm') drawPalm(ctx, destX, destY, s, sprite.lean || 0);
  else if (sprite.kind === 'lamp') drawLamp(ctx, destX, destY, s);
  else if (sprite.kind === 'billboard') drawBillboard(ctx, destX, destY, s, sprite.text);
  else if (sprite.kind === 'rock') drawRock(ctx, destX, destY, s);
  else if (sprite.kind === 'umbrella') drawUmbrella(ctx, destX, destY, s);
  else if (sprite.kind === 'buoy') drawBuoy(ctx, destX, destY, s);
  ctx.restore();
}

// ---------------------------------------------------------------- crates & hazards
function drawCrate(ctx, seg, box, game) {
  const p = seg.p1.screen;
  const s = p.scale * (W / 2);
  const size = 190 * s;
  if (size < 3) return;
  const x = p.x + p.scale * box.offset * ROAD_W * (W / 2);
  const bob = Math.sin(game.now * 3.2 + box.offset * 4 + seg.index) * 16 * s;
  const y = p.y - 130 * s + bob;
  if (y > seg.clip) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, seg.clip); ctx.clip();
  // Shadow + glow so crates read as pickups from a long way off.
  ctx.fillStyle = 'rgba(36,29,63,0.35)';
  ctx.beginPath(); ctx.ellipse(x, p.y - 4 * s, size * 0.42, size * 0.11, 0, 0, Math.PI * 2); ctx.fill();
  const glow = ctx.createRadialGradient(x, y, 2, x, y, size * 0.95);
  glow.addColorStop(0, 'rgba(126,232,250,0.5)');
  glow.addColorStop(1, 'rgba(126,232,250,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, size * 0.95, 0, Math.PI * 2); ctx.fill();
  const squash = 0.82 + 0.18 * Math.cos(game.now * 2.6 + seg.index);
  ctx.translate(x, y); ctx.scale(squash, 1);
  const grad = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
  grad.addColorStop(0, '#aef3ff'); grad.addColorStop(0.5, '#38b6d9'); grad.addColorStop(1, '#1d6fb8');
  ctx.fillStyle = grad;
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18); ctx.fill();
  ctx.strokeStyle = '#eafcff'; ctx.lineWidth = Math.max(1.5, size * 0.06);
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18); ctx.stroke();
  // Star emblem.
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? size * 0.17 : size * 0.34;
    const px = Math.cos(ang) * r, py = Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawSlick(ctx, seg, slick) {
  const p = seg.p1.screen;
  const s = p.scale * (W / 2);
  const w = 560 * s;
  if (w < 4) return;
  const x = p.x + p.scale * slick.offset * ROAD_W * (W / 2);
  if (p.y > seg.clip + w * 0.2) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, seg.clip); ctx.clip();
  ctx.fillStyle = 'rgba(30,24,58,0.92)';
  ctx.beginPath(); ctx.ellipse(x, p.y, w / 2, w * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(124,92,255,0.5)';
  ctx.beginPath(); ctx.ellipse(x - w * 0.14, p.y - w * 0.03, w * 0.2, w * 0.05, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(126,232,250,0.45)';
  ctx.beginPath(); ctx.ellipse(x + w * 0.18, p.y + w * 0.02, w * 0.13, w * 0.035, 0.15, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawComet(ctx, seg, proj, game) {
  const p = seg.p1.screen;
  const s = p.scale * (W / 2);
  const r = 95 * s;
  if (r < 2.5) return;
  const x = p.x + p.scale * proj.offset * ROAD_W * (W / 2);
  const y = p.y - 150 * s + Math.sin(game.now * 9) * 22 * s;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, seg.clip); ctx.clip();
  const glow = ctx.createRadialGradient(x, y, 1, x, y, r * 2.6);
  glow.addColorStop(0, 'rgba(255,209,102,0.85)');
  glow.addColorStop(1, 'rgba(255,140,66,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = game.now * 6 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.5 : r;
    const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- karts
export function drawKart(ctx, x, yBottom, w, kart, game, opts = {}) {
  const now = game.now;
  const c = kart.colors;
  const h = w * 0.8;
  const boosting = isBoosting(kart, now);
  const shielded = isShielded(kart, now);
  const spinning = isSpinning(kart, now);
  const bounce = opts.bounce || 0;
  const tilt = (opts.tilt || 0) + kart.steerVis * 0.045 + (kart.drift ? kart.drift * 0.07 : 0);

  // Ground shadow first, unrotated.
  ctx.fillStyle = 'rgba(36,29,63,0.4)';
  ctx.beginPath(); ctx.ellipse(x, yBottom - h * 0.015, w * 0.52, h * 0.085, 0, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.translate(x, yBottom - h * 0.42 + bounce);
  ctx.rotate(tilt);
  if (spinning) ctx.scale(Math.cos((kart.spinUntil - now) * 11), 1);
  const u = w / 100; // unit: kart is 100 wide, 80 tall in local space

  // Exhaust flames behind everything.
  if (boosting) {
    for (const fx of [-13, 13]) {
      const flick = 1 + Math.sin(now * 42 + fx) * 0.3;
      const fl = 34 * u * flick;
      const grad = ctx.createLinearGradient(0, 30 * u, 0, 30 * u + fl);
      grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.45, '#ffb703'); grad.addColorStop(1, 'rgba(228,87,46,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo((fx - 6.5) * u, 30 * u);
      ctx.lineTo(fx * u, 30 * u + fl);
      ctx.lineTo((fx + 6.5) * u, 30 * u);
      ctx.closePath(); ctx.fill();
    }
  }

  // Rear tyres (big) and front tyres peeking ahead of the body.
  const tyre = (tx, ty, tw, th) => {
    ctx.fillStyle = '#23202e';
    roundRect(ctx, tx * u, ty * u, tw * u, th * u, tw * u * 0.32); ctx.fill();
    ctx.fillStyle = '#3a3648';
    roundRect(ctx, (tx + tw * 0.16) * u, (ty + th * 0.1) * u, tw * u * 0.68, th * u * 0.8, tw * u * 0.24); ctx.fill();
    ctx.fillStyle = '#c9ced6';
    ctx.beginPath(); ctx.arc((tx + tw / 2) * u, (ty + th / 2) * u, tw * u * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.body;
    ctx.beginPath(); ctx.arc((tx + tw / 2) * u, (ty + th / 2) * u, tw * u * 0.1, 0, Math.PI * 2); ctx.fill();
  };
  tyre(-47, 2, 17, 36); tyre(30, 2, 17, 36);          // rear
  tyre(-42, -16, 13, 26); tyre(29, -16, 13, 26);      // front

  // Chassis / body shell.
  const bodyGrad = ctx.createLinearGradient(0, -26 * u, 0, 34 * u);
  bodyGrad.addColorStop(0, c.body);
  bodyGrad.addColorStop(1, shade(c.body, -34));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-31 * u, 34 * u);
  ctx.quadraticCurveTo(-35 * u, 8 * u, -27 * u, -6 * u);
  ctx.quadraticCurveTo(-18 * u, -17 * u, 0, -17 * u);
  ctx.quadraticCurveTo(18 * u, -17 * u, 27 * u, -6 * u);
  ctx.quadraticCurveTo(35 * u, 8 * u, 31 * u, 34 * u);
  ctx.closePath(); ctx.fill();
  // Side pods.
  ctx.fillStyle = shade(c.body, -18);
  roundRect(ctx, -39 * u, 10 * u, 12 * u, 20 * u, 5 * u); ctx.fill();
  roundRect(ctx, 27 * u, 10 * u, 12 * u, 20 * u, 5 * u); ctx.fill();
  // Centre stripe + number plate.
  ctx.fillStyle = c.trim;
  ctx.beginPath();
  ctx.moveTo(-6 * u, -19 * u); ctx.lineTo(6 * u, -19 * u);
  ctx.lineTo(8.5 * u, 34 * u); ctx.lineTo(-8.5 * u, 34 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff7ea';
  roundRect(ctx, -11 * u, 12 * u, 22 * u, 17 * u, 4 * u); ctx.fill();
  ctx.fillStyle = '#241d3f';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${15 * u}px system-ui, sans-serif`;
  ctx.fillText(String(kart.idx + 1), 0, 21 * u);
  // Exhaust pipes.
  ctx.fillStyle = '#8d94a6';
  for (const fx of [-13, 13]) { roundRect(ctx, (fx - 4) * u, 27 * u, 8 * u, 9 * u, 3 * u); ctx.fill(); }
  ctx.fillStyle = '#2c2a3a';
  for (const fx of [-13, 13]) { ctx.beginPath(); ctx.ellipse(fx * u, 34.5 * u, 3 * u, 1.8 * u, 0, 0, Math.PI * 2); ctx.fill(); }

  // Seat back and driver.
  ctx.fillStyle = '#2c2a4a';
  roundRect(ctx, -17 * u, -26 * u, 34 * u, 28 * u, 9 * u); ctx.fill();
  ctx.fillStyle = c.suit;
  ctx.beginPath();
  ctx.moveTo(-15 * u, 0);
  ctx.quadraticCurveTo(-17 * u, -24 * u, -8 * u, -30 * u);
  ctx.lineTo(8 * u, -30 * u);
  ctx.quadraticCurveTo(17 * u, -24 * u, 15 * u, 0);
  ctx.closePath(); ctx.fill();
  // Suit chest stripe.
  ctx.fillStyle = c.trim;
  ctx.fillRect(-3.5 * u, -29 * u, 7 * u, 27 * u);
  // Arms reaching to the wheel.
  ctx.strokeStyle = c.suit;
  ctx.lineWidth = 7.5 * u; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-12 * u, -20 * u); ctx.quadraticCurveTo(-19 * u, -14 * u, -13 * u, -9 * u); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(12 * u, -20 * u); ctx.quadraticCurveTo(19 * u, -14 * u, 13 * u, -9 * u); ctx.stroke();
  // Steering wheel.
  ctx.strokeStyle = '#23202e'; ctx.lineWidth = 4.5 * u;
  ctx.beginPath(); ctx.ellipse(0, -10 * u, 13 * u, 6.5 * u, 0, 0, Math.PI * 2); ctx.stroke();
  // Helmet with centre stripe and rear vent.
  const helmGrad = ctx.createRadialGradient(-6 * u, -46 * u, 3 * u, 0, -39 * u, 20 * u);
  helmGrad.addColorStop(0, '#ffffff');
  helmGrad.addColorStop(0.35, c.helmet);
  helmGrad.addColorStop(1, shade(c.helmet, -40));
  ctx.fillStyle = helmGrad;
  ctx.beginPath(); ctx.arc(0, -39 * u, 16.5 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.trim;
  ctx.beginPath();
  ctx.moveTo(-5 * u, -54 * u);
  ctx.quadraticCurveTo(0, -57 * u, 5 * u, -54 * u);
  ctx.lineTo(4.5 * u, -28 * u); ctx.lineTo(-4.5 * u, -28 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(36,29,63,0.55)';
  roundRect(ctx, -9 * u, -33 * u, 18 * u, 5 * u, 2.5 * u); ctx.fill();

  // Rear spoiler on struts, above the helmet line.
  ctx.fillStyle = '#2c2a4a';
  ctx.fillRect(-21 * u, -52 * u, 4.5 * u, 26 * u);
  ctx.fillRect(16.5 * u, -52 * u, 4.5 * u, 26 * u);
  const wingGrad = ctx.createLinearGradient(0, -65 * u, 0, -51 * u);
  wingGrad.addColorStop(0, c.trim); wingGrad.addColorStop(1, shade(c.trim, -30));
  ctx.fillStyle = wingGrad;
  roundRect(ctx, -40 * u, -65 * u, 80 * u, 13 * u, 5 * u); ctx.fill();
  ctx.fillStyle = c.body;
  roundRect(ctx, -43 * u, -67 * u, 7 * u, 19 * u, 3 * u); ctx.fill();
  roundRect(ctx, 36 * u, -67 * u, 7 * u, 19 * u, 3 * u); ctx.fill();
  ctx.fillStyle = 'rgba(255,247,234,0.92)';
  ctx.font = `900 ${9.5 * u}px system-ui, sans-serif`;
  ctx.fillText(kart.isPlayer ? 'TIDEBREAK' : kart.name.toUpperCase(), 0, -58 * u, 72 * u);

  // Bump flash.
  if (now < kart.bumpFlash) {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(0, -8 * u, 46 * u, 44 * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // Drift smoke + charge sparks at the rear tyres (screen space, unrotated).
  if (kart.drift && !spinning) {
    const tier = kart.driftCharge > 1.5 ? '#ffb703' : kart.driftCharge > 0.7 ? '#7ee8fa' : '#e8e4f5';
    for (const sx of [-0.4, 0.4]) {
      const px = x + sx * w, py = yBottom - h * 0.04;
      ctx.fillStyle = 'rgba(240,236,250,0.4)';
      ctx.beginPath(); ctx.ellipse(px - kart.drift * w * 0.05, py - h * 0.05, w * 0.11, h * 0.07, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = tier; ctx.lineWidth = Math.max(1.5, w * 0.012); ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const a = Math.PI * (0.9 + i * 0.16) + Math.sin(now * 31 + i * 2.1) * 0.14;
        const len = w * (0.1 + 0.05 * Math.sin(now * 47 + i));
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(a) * len * (kart.drift > 0 ? -1 : 1), py + Math.abs(Math.sin(a)) * len * 0.4);
        ctx.stroke();
      }
    }
  }
  // Spin stars.
  if (spinning) {
    ctx.fillStyle = '#ffd166';
    for (let i = 0; i < 3; i++) {
      const a = now * 7 + (i * Math.PI * 2) / 3;
      const sx = x + Math.cos(a) * w * 0.3, sy = yBottom - h * 0.98 + Math.sin(a) * h * 0.07;
      ctx.beginPath(); ctx.arc(sx, sy, Math.max(2, w * 0.028), 0, Math.PI * 2); ctx.fill();
    }
  }
  // Bubble shield.
  if (shielded) {
    const pulse = 1 + Math.sin(now * 5) * 0.02;
    ctx.strokeStyle = 'rgba(174,243,255,0.9)';
    ctx.lineWidth = Math.max(1.5, w * 0.014);
    ctx.fillStyle = 'rgba(126,232,250,0.14)';
    ctx.beginPath(); ctx.ellipse(x, yBottom - h * 0.44, w * 0.58 * pulse, h * 0.62 * pulse, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(x, yBottom - h * 0.44, w * 0.5 * pulse, h * 0.54 * pulse, 0, Math.PI * 1.15, Math.PI * 1.55); ctx.stroke();
  }
  // Name tag for rivals (not when tiny or when it would cover the player).
  if (!kart.isPlayer && w > 64 && opts.nameTag !== false) {
    ctx.font = `800 ${clamp(w * 0.105, 11, 19)}px system-ui, sans-serif`;
    const tw = ctx.measureText(kart.name).width + 18;
    const ty = yBottom - h * 1.3;
    ctx.fillStyle = 'rgba(23,20,48,0.72)';
    roundRect(ctx, x - tw / 2, ty - 13, tw, 24, 12); ctx.fill();
    ctx.fillStyle = c.body;
    ctx.beginPath(); ctx.arc(x - tw / 2 + 13, ty - 1, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff7ea';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(kart.name, x - tw / 2 + 22, ty);
    ctx.textAlign = 'center';
  }
}

// Darken/lighten a #rrggbb colour by an amount in -255..255.
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const g = clamp(((n >> 8) & 0xff) + amt, 0, 255);
  const b = clamp((n & 0xff) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

// ---------------------------------------------------------------- frame
export function render(ctx, game) {
  const { track, player } = game;
  const segments = track.segments;
  const position = game.position;
  const baseSegment = findSegment(track, position);
  const basePercent = (wrapZ(track, position) % SEG_LEN) / SEG_LEN;
  const playerSegment = findSegment(track, position + PLAYER_Z);
  const playerPercent = (wrapZ(track, position + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const cameraY = CAM_H + lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);
  const camDepth = game.camDepth || CAM_DEPTH;

  drawBackground(ctx, game);
  // Sand base so gaps between far segments never show the sea through the track.
  ctx.fillStyle = PAL.grassDark;
  ctx.fillRect(0, H * 0.5, W, H * 0.5);

  // Assign karts / comets to segments for this frame.
  for (const seg of segments) seg.karts.length = 0;
  for (const kart of game.karts) {
    if (kart === player && !game.drawPlayerInWorld) continue;
    findSegment(track, wrapZ(track, kart.dist)).karts.push(kart);
  }

  let maxy = H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const project = (p, camX, camY, camZ) => {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = p.world.y - camY;
    p.camera.z = p.world.z - camZ;
    p.screen.scale = camDepth / p.camera.z;
    p.screen.x = W / 2 + p.screen.scale * p.camera.x * (W / 2);
    p.screen.y = H / 2 - p.screen.scale * p.camera.y * (H / 2);
    p.screen.w = p.screen.scale * ROAD_W * (W / 2);
  };

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = 1 - Math.exp(-FOG_DENSITY * Math.pow(n / DRAW_DIST, 2.1) * 2.2);
    seg.clip = maxy;
    // Segment world z lives in [0, trackLength); wrap the camera into the
    // same lap, shifting looped (wrapped-around) segments one lap ahead.
    const camZ = wrapZ(track, position) - (seg.looped ? track.trackLength : 0);
    seg.p1.world.x = x;
    seg.p2.world.x = x + dx;
    project(seg.p1, game.camX, cameraY, camZ);
    project(seg.p2, game.camX, cameraY, camZ);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= camDepth || seg.p2.screen.y > seg.p1.screen.y + 0.5 || seg.p2.screen.y >= maxy) continue;
    renderSegment(ctx, seg);
    maxy = seg.p1.screen.y;
  }

  // Far-to-near pass: scenery, crates, hazards, comets, karts.
  for (let n = DRAW_DIST - 1; n > 0; n--) {
    const seg = segments[(baseSegment.index + n) % segments.length];
    for (const sprite of seg.sprites) drawSprite(ctx, seg, sprite, game);
    for (const box of seg.boxes) if (!box.taken) drawCrate(ctx, seg, box, game);
    for (const slick of seg.slicks) drawSlick(ctx, seg, slick);
    for (const proj of game.projectiles) {
      if (findSegment(track, wrapZ(track, proj.dist)) === seg) drawComet(ctx, seg, proj, game);
    }
    for (const kart of seg.karts) {
      const pct = (wrapZ(track, kart.dist) % SEG_LEN) / SEG_LEN;
      const scale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
      const destX = lerp(seg.p1.screen.x, seg.p2.screen.x, pct) + scale * kart.offset * ROAD_W * (W / 2);
      const destY = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
      const destW = scale * KART_WORLD_W * (W / 2);
      if (destW < 4 || destY - destW > seg.clip + destW) continue;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, Math.max(seg.clip, destY)); ctx.clip();
      drawKart(ctx, destX, destY, destW, kart, game);
      ctx.restore();
    }
  }

  // The player's own kart, anchored to the camera with a little lag so
  // steering reads as movement across the road.
  if (!game.drawPlayerInWorld) {
    const scale = camDepth / PLAYER_Z;
    const px = W / 2 + scale * (player.offset * ROAD_W - game.camX) * (W / 2);
    const speedPct = player.speed / (SEG_LEN * 62);
    const bounce = Math.sin(game.now * 26) * 2.2 * speedPct
      + (Math.abs(player.offset) > 1.05 && player.speed > 800 ? Math.sin(game.now * 47) * 4.5 : 0);
    const pw = scale * KART_WORLD_W * (W / 2) * 1.04;
    drawKart(ctx, px, H + 6, pw, player, game, { bounce });
  }

  // Boost speed streaks at the screen edges.
  if (isBoosting(player, game.now) && game.state === 'race') {
    ctx.strokeStyle = 'rgba(255,240,200,0.5)';
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1;
      const yy = ((i * 149 + game.now * 2600) % H);
      const xx = side < 0 ? 26 + (i * 37) % 130 : W - 26 - (i * 41) % 130;
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - side * 14, yy + 64); ctx.stroke();
    }
  }
}
