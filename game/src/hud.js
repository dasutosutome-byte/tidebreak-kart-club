// Heads-up display and full-screen states (title, countdown, pause, results).
// Panels are translucent dusk-navy with a warm rim so they sit over the sunset
// without hiding the race. Buttons register their rectangles into input each
// frame so mouse and keyboard both work everywhere.
import {
  VIEW_W as W, VIEW_H as H, PAL, ITEMS, ITEM_KEYS, TRACK_NAME, GAME_TITLE,
  GAME_SUBTITLE, TOTAL_LAPS, MAX_SPEED, clamp, fmtTime, ordinal,
} from './config.js';
import { standings } from './karts.js';
import { wrapZ } from './track.js';
import { shade } from './render.js';

function panel(ctx, x, y, w, h, r = 16) {
  ctx.fillStyle = PAL.panel;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = PAL.panelEdge; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
}
function text(ctx, str, x, y, { size = 20, weight = 800, color = PAL.text, align = 'left', spacing = 0 } = {}) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillStyle = 'rgba(23,20,48,0.65)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

// Item icons, drawn the same way in the HUD slot and the title legend.
export function drawItemIcon(ctx, item, cx, cy, size) {
  const s = size / 100;
  ctx.save(); ctx.translate(cx, cy);
  if (item === 'boost') {
    // Sunberry: a plump berry with a leaf and speed lines.
    ctx.strokeStyle = 'rgba(255,247,234,0.8)'; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
    for (const dy of [-16, 0, 16]) { ctx.beginPath(); ctx.moveTo(-44 * s, dy * s); ctx.lineTo(-26 * s, dy * s); ctx.stroke(); }
    const grad = ctx.createRadialGradient(-8 * s, -10 * s, 4 * s, 0, 4 * s, 34 * s);
    grad.addColorStop(0, '#ffe29a'); grad.addColorStop(0.55, '#ffb703'); grad.addColorStop(1, '#e4572e');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(6 * s, 6 * s, 30 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2e7d4f';
    ctx.beginPath();
    ctx.moveTo(6 * s, -24 * s);
    ctx.quadraticCurveTo(28 * s, -44 * s, 40 * s, -30 * s);
    ctx.quadraticCurveTo(24 * s, -16 * s, 6 * s, -24 * s);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-6 * s, -8 * s, 9 * s, 6 * s, -0.6, 0, Math.PI * 2); ctx.fill();
  } else if (item === 'shield') {
    const grad = ctx.createRadialGradient(-12 * s, -14 * s, 4 * s, 0, 0, 38 * s);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.4, 'rgba(174,243,255,0.45)');
    grad.addColorStop(1, 'rgba(56,182,217,0.25)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 36 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#aef3ff'; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.arc(0, 0, 36 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 6 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 27 * s, Math.PI * 1.08, Math.PI * 1.5); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(18 * s, 20 * s, 4.5 * s, 0, Math.PI * 2); ctx.fill();
  } else if (item === 'slick') {
    ctx.fillStyle = '#241d3f';
    ctx.beginPath(); ctx.ellipse(0, 16 * s, 40 * s, 17 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(124,92,255,0.65)';
    ctx.beginPath(); ctx.ellipse(-13 * s, 10 * s, 17 * s, 6 * s, -0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2e5c';
    ctx.beginPath();
    ctx.moveTo(-9 * s, 12 * s);
    ctx.quadraticCurveTo(0, -38 * s, 9 * s, 12 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(174,243,255,0.8)';
    ctx.beginPath(); ctx.arc(-3 * s, -8 * s, 3.4 * s, 0, Math.PI * 2); ctx.fill();
  } else if (item === 'comet') {
    ctx.strokeStyle = 'rgba(255,140,66,0.85)'; ctx.lineWidth = 7 * s; ctx.lineCap = 'round';
    for (const dy of [-14, 2, 18]) { ctx.beginPath(); ctx.moveTo(-46 * s, dy * s); ctx.lineTo(-14 * s, dy * 0.4 * s); ctx.stroke(); }
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 17 * s : 36 * s;
      const px = 10 * s + Math.cos(ang) * r, py = Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(10 * s, 0, 10 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- race HUD
export function drawRaceHud(ctx, game) {
  const { player, karts, now } = game;
  const order = standings(karts);
  const position = order.indexOf(player) + 1;

  // Lap + timers, top-left.
  panel(ctx, 22, 20, 252, 104);
  text(ctx, `LAP ${clamp(player.lap, 1, TOTAL_LAPS)}/${TOTAL_LAPS}`, 42, 52, { size: 34, weight: 900 });
  text(ctx, `TIME  ${fmtTime(game.raceTime)}`, 42, 88, { size: 19, color: PAL.muted });
  text(ctx, `BEST  ${fmtTime(player.bestLap)}`, 42, 110, { size: 17, color: PAL.muted });

  // Big position, top-centre.
  const posLabel = ordinal(position);
  ctx.font = '900 76px system-ui, sans-serif';
  const posW = ctx.measureText(posLabel).width;
  panel(ctx, W / 2 - posW / 2 - 58, 16, posW + 116, 96, 20);
  text(ctx, posLabel, W / 2 - 26, 66, { size: 76, weight: 900, align: 'center', color: position === 1 ? PAL.accent : PAL.text });
  text(ctx, '/ 8', W / 2 + posW / 2 + 2, 82, { size: 30, weight: 800, color: PAL.muted });
  if (position > 1 && player.speed > 400) {
    const ahead = order[position - 2];
    const gap = Math.max(0, (ahead.dist - player.dist) / player.speed);
    text(ctx, `${ahead.name}  +${gap.toFixed(1)}s`, W / 2, 132, { size: 19, align: 'center', color: PAL.muted });
  } else if (position === 1) {
    text(ctx, 'LEADING THE PACK', W / 2, 132, { size: 17, weight: 900, align: 'center', color: PAL.good, spacing: 2 });
  } else {
    text(ctx, 'ON THE GRID', W / 2, 132, { size: 17, weight: 900, align: 'center', color: PAL.muted, spacing: 2 });
  }

  // Standings tower, top-right.
  const tw = 196, th = 34 + order.length * 30;
  panel(ctx, W - tw - 22, 20, tw, th);
  text(ctx, 'STANDINGS', W - tw - 2, 42, { size: 15, weight: 900, color: PAL.muted, spacing: 2 });
  order.forEach((kart, i) => {
    const y = 72 + i * 30;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,183,3,0.22)';
      ctx.beginPath(); ctx.roundRect(W - tw - 14, y - 13, tw - 16, 26, 8); ctx.fill();
    }
    text(ctx, String(i + 1), W - tw + 2, y, { size: 18, weight: 900, color: PAL.muted });
    ctx.fillStyle = kart.colors.body;
    ctx.beginPath(); ctx.roundRect(W - tw + 26, y - 8, 16, 16, 4); ctx.fill();
    text(ctx, kart.name, W - tw + 52, y, { size: 18, weight: kart.isPlayer ? 900 : 700 });
    if (kart.item) {
      ctx.fillStyle = ITEMS[kart.item].color;
      ctx.beginPath(); ctx.arc(W - 44, y, 6, 0, Math.PI * 2); ctx.fill();
    }
  });

  drawMinimap(ctx, game, order);
  drawSpeedometer(ctx, game);
  drawItemSlot(ctx, game);

  // Centre banner messages ("FINAL LAP!", item names, spin warnings...).
  if (game.banner && now < game.banner.until) {
    const t = clamp((game.banner.until - now) / 0.35, 0, 1);
    const pop = 1 + 0.12 * Math.sin(clamp(1 - (game.banner.until - now) / 2.2, 0, 1) * Math.PI);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.6);
    ctx.translate(W / 2, 196); ctx.scale(pop, pop);
    ctx.font = '900 52px system-ui, sans-serif';
    const bw = ctx.measureText(game.banner.text).width + 72;
    panel(ctx, -bw / 2, -40, bw, 80, 20);
    text(ctx, game.banner.text, 0, 2, { size: 52, weight: 900, align: 'center', color: game.banner.color || PAL.accent });
    ctx.restore();
  }
  // Small toast under the banner (item blurb, lap time...).
  if (game.toast && now < game.toast.until) {
    text(ctx, game.toast.text, W / 2, 262, { size: 23, weight: 800, align: 'center', color: PAL.text });
  }

  // Controls hint, fading out after the opening seconds.
  if (game.raceTime < 9 && game.state === 'race') {
    ctx.globalAlpha = clamp(9 - game.raceTime, 0, 1);
    panel(ctx, W / 2 - 330, H - 52, 660, 38, 12);
    text(ctx, '←→ steer · ↑ accelerate · SHIFT drift · SPACE item · hold mouse to steer',
      W / 2, H - 32, { size: 18, align: 'center', color: PAL.muted });
    ctx.globalAlpha = 1;
  }
  if (game.audioMuted) text(ctx, 'MUTED (M)', 42, H - 30, { size: 16, color: PAL.muted });
}

function drawMinimap(ctx, game, order) {
  const size = 196, x = 22, y = H - size - 22;
  panel(ctx, x, y, size, size + 6);
  text(ctx, TRACK_NAME.toUpperCase(), x + size / 2, y + 20, { size: 13, weight: 900, align: 'center', color: PAL.muted, spacing: 1 });
  const pad = 26, plot = size - pad * 2;
  const pts = game.track.outline;
  ctx.strokeStyle = 'rgba(255,210,157,0.9)';
  ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => {
    const px = x + pad + p.x * plot, py = y + 34 + p.y * (plot - 14);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.stroke();
  // Start line tick.
  ctx.fillStyle = '#fff7ea';
  ctx.fillRect(x + pad + pts[0].x * plot - 5, y + 34 + pts[0].y * (plot - 14) - 2, 10, 4);
  const n = game.track.segments.length;
  for (const kart of [...order].reverse()) {
    const idx = Math.floor(wrapZ(game.track, kart.dist) / game.track.trackLength * n) % n;
    const p = pts[idx];
    const px = x + pad + p.x * plot, py = y + 34 + p.y * (plot - 14);
    ctx.fillStyle = kart.colors.body;
    ctx.strokeStyle = kart.isPlayer ? '#fff7ea' : 'rgba(23,20,48,0.8)';
    ctx.lineWidth = kart.isPlayer ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(px, py, kart.isPlayer ? 6.5 : 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

function drawSpeedometer(ctx, game) {
  const cx = W - 128, cy = H - 108, r = 88;
  panel(ctx, cx - r - 16, cy - r - 22, (r + 16) * 2, r * 2 + 34, 22);
  const kmh = Math.round((game.player.speed / MAX_SPEED) * 148);
  const frac = clamp(game.player.speed / (MAX_SPEED * 1.42), 0, 1);
  const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,247,234,0.18)'; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(cx, cy, r - 14, a0, a1); ctx.stroke();
  const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grad.addColorStop(0, '#2ec4b6'); grad.addColorStop(0.55, '#ffb703'); grad.addColorStop(1, '#ff5d73');
  ctx.strokeStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r - 14, a0, a0 + (a1 - a0) * frac); ctx.stroke();
  // Tick marks.
  ctx.strokeStyle = 'rgba(255,247,234,0.55)'; ctx.lineWidth = 3;
  for (let i = 0; i <= 6; i++) {
    const a = a0 + ((a1 - a0) * i) / 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 30), cy + Math.sin(a) * (r - 30));
    ctx.lineTo(cx + Math.cos(a) * (r - 40), cy + Math.sin(a) * (r - 40));
    ctx.stroke();
  }
  text(ctx, String(kmh), cx, cy + 6, { size: 54, weight: 900, align: 'center' });
  text(ctx, 'km/h', cx, cy + 42, { size: 18, weight: 800, align: 'center', color: PAL.muted });
  if (game.player.drift) {
    const charge = clamp(game.player.driftCharge / 1.6, 0, 1);
    ctx.fillStyle = 'rgba(255,247,234,0.18)';
    ctx.beginPath(); ctx.roundRect(cx - 62, cy + 58, 124, 10, 5); ctx.fill();
    ctx.fillStyle = game.player.driftCharge > 1.5 ? PAL.accent : '#7ee8fa';
    ctx.beginPath(); ctx.roundRect(cx - 62, cy + 58, 124 * charge, 10, 5); ctx.fill();
    text(ctx, 'DRIFT BOOST', cx, cy + 82, { size: 13, weight: 900, align: 'center', color: PAL.muted, spacing: 2 });
  }
}

function drawItemSlot(ctx, game) {
  const { player, now } = game;
  // Under the lap panel, clear of the kart and the road centre.
  const size = 100, x = 22, y = 138;
  const active = player.item || now < player.rouletteUntil;
  panel(ctx, x, y, size, size, 20);
  if (active) {
    ctx.strokeStyle = PAL.accent; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, size - 6, size - 6, 17); ctx.stroke();
  }
  if (now < player.rouletteUntil) {
    const spin = ITEM_KEYS[Math.floor(now * 14) % ITEM_KEYS.length];
    drawItemIcon(ctx, spin, x + size / 2, y + size / 2 - 6, 74);
    text(ctx, '···', x + size / 2, y + size - 16, { size: 20, weight: 900, align: 'center', color: PAL.muted });
  } else if (player.item) {
    drawItemIcon(ctx, player.item, x + size / 2, y + size / 2 - 8, 78);
    text(ctx, ITEMS[player.item].label.split(' ')[0].toUpperCase(), x + size / 2, y + size - 15,
      { size: 15, weight: 900, align: 'center', color: PAL.accent, spacing: 1 });
  } else {
    text(ctx, '?', x + size / 2, y + size / 2 - 6, { size: 52, weight: 900, align: 'center', color: 'rgba(255,247,234,0.35)' });
    text(ctx, 'NO ITEM', x + size / 2, y + size - 15, { size: 13, weight: 900, align: 'center', color: PAL.muted, spacing: 1 });
  }
  text(ctx, 'SPACE / CLICK', x + size / 2, y + size + 20, { size: 14, weight: 800, align: 'center', color: PAL.muted, spacing: 1 });
}

// ---------------------------------------------------------------- screens
export function drawTitle(ctx, game, input) {
  // Gentle darkening so the logo pops over the attract-mode race behind it.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(23,20,48,0.42)');
  grad.addColorStop(0.55, 'rgba(23,20,48,0.08)');
  grad.addColorStop(1, 'rgba(23,20,48,0.55)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

  // Logo: layered sunset lettering with a wave underline.
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 118px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(23,20,48,0.75)';
  ctx.fillText(GAME_TITLE, W / 2 + 5, 133);
  const logoGrad = ctx.createLinearGradient(0, 70, 0, 190);
  logoGrad.addColorStop(0, '#fff3b0'); logoGrad.addColorStop(0.55, '#ffb703'); logoGrad.addColorStop(1, '#f4845f');
  ctx.fillStyle = logoGrad;
  ctx.fillText(GAME_TITLE, W / 2, 128);
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(23,20,48,0.75)';
  ctx.fillText(GAME_SUBTITLE.split('').join('  '), W / 2 + 3, 213);
  ctx.fillStyle = '#aef3ff';
  ctx.fillText(GAME_SUBTITLE.split('').join('  '), W / 2, 210);
  ctx.strokeStyle = '#7ee8fa'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = -270; x <= 270; x += 6) {
    const y = 252 + Math.sin(x / 34 + game.now * 2.4) * 6;
    if (x === -270) ctx.moveTo(W / 2 + x, y); else ctx.lineTo(W / 2 + x, y);
  }
  ctx.stroke();
  text(ctx, `${TRACK_NAME}  ·  ${TOTAL_LAPS} laps  ·  8 racers  ·  sunset start`,
    W / 2, 292, { size: 24, weight: 800, align: 'center', color: PAL.text });

  // Controls + item legend panel.
  panel(ctx, W / 2 - 430, 330, 860, 196, 22);
  const colX = [W / 2 - 392, W / 2 - 96, W / 2 + 196];
  text(ctx, 'DRIVE', colX[0], 364, { size: 17, weight: 900, color: PAL.accent, spacing: 2 });
  const drive = ['↑ / W — accelerate', '↓ / S — brake', '← → / A D — steer', 'SHIFT — drift (release = boost)', 'Hold mouse — steer'];
  drive.forEach((line, i) => text(ctx, line, colX[0], 396 + i * 27, { size: 19, weight: 700 }));
  text(ctx, 'RACE', colX[1], 364, { size: 17, weight: 900, color: PAL.accent, spacing: 2 });
  const race = ['SPACE / click — use item', 'P — pause', 'R — restart race', 'M — mute', 'Grab crates on the line!'];
  race.forEach((line, i) => text(ctx, line, colX[1], 396 + i * 27, { size: 19, weight: 700 }));
  text(ctx, 'ITEMS', colX[2], 364, { size: 17, weight: 900, color: PAL.accent, spacing: 2 });
  ITEM_KEYS.forEach((key, i) => {
    const y = 398 + i * 31;
    drawItemIcon(ctx, key, colX[2] + 16, y, 30);
    text(ctx, ITEMS[key].label, colX[2] + 44, y, { size: 18, weight: 700 });
  });

  // Start button (also Enter).
  const bw = 340, bh = 72, bx = W / 2 - bw / 2, by = 556;
  const hover = input.pointerX != null && input.pointerX >= bx && input.pointerX <= bx + bw;
  const btnGrad = ctx.createLinearGradient(0, by, 0, by + bh);
  btnGrad.addColorStop(0, hover ? '#ffc93f' : '#ffb703');
  btnGrad.addColorStop(1, '#e4572e');
  ctx.fillStyle = btnGrad;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 20); ctx.fill();
  ctx.strokeStyle = '#fff3e2'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 20); ctx.stroke();
  text(ctx, 'START RACE', W / 2, by + bh / 2 + 1, { size: 34, weight: 900, align: 'center', color: '#241d3f', spacing: 2 });
  input.buttons = [{ id: 'start', x: bx, y: by, w: bw, h: bh }];
  text(ctx, 'or press ENTER', W / 2, by + bh + 26, { size: 17, weight: 700, align: 'center', color: PAL.muted });
}

export function drawCountdown(ctx, game) {
  const t = game.countdownT; // seconds remaining, 3.6 -> 0
  const label = t > 2.6 ? 'READY…' : t > 1.7 ? '3' : t > 0.85 ? '2' : t > 0.05 ? '1' : 'GO!';
  const frac = 1 - (t % 0.85) / 0.85;
  const scale = label === 'GO!' ? 1.25 : 1 + (1 - frac) * 0.22;
  ctx.save();
  ctx.translate(W / 2, 196); ctx.scale(scale, scale);
  text(ctx, label, 0, 0, {
    size: label.length > 2 ? 64 : 120, weight: 900, align: 'center',
    color: label === 'GO!' ? PAL.good : PAL.text, spacing: 2,
  });
  ctx.restore();
  // Light gantry echo in the HUD for readability at any camera angle.
  const lights = game.startLights;
  panel(ctx, W / 2 - 92, 262, 184, 56, 28);
  for (let i = 0; i < 3; i++) {
    const cx = W / 2 - 52 + i * 52;
    ctx.fillStyle = lights === 4 ? '#51e07a' : (i < lights ? '#ff3b30' : '#4a2030');
    ctx.beginPath(); ctx.arc(cx, 290, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(cx - 6, 284, 6, 0, Math.PI * 2); ctx.fill();
  }
  text(ctx, 'Hold ↑ to launch — drift the bends, grab the crates!',
    W / 2, 352, { size: 21, weight: 800, align: 'center', color: PAL.muted });
}

export function drawPause(ctx, game, input) {
  ctx.fillStyle = 'rgba(23,20,48,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 250, 210, 500, 300, 24);
  text(ctx, 'PAUSED', W / 2, 272, { size: 56, weight: 900, align: 'center', spacing: 3 });
  text(ctx, `${TRACK_NAME} · lap ${clamp(game.player.lap, 1, TOTAL_LAPS)}/${TOTAL_LAPS} · ${fmtTime(game.raceTime)}`,
    W / 2, 322, { size: 20, align: 'center', color: PAL.muted });
  const buttons = [
    { id: 'resume', label: 'RESUME  (P)', y: 356 },
    { id: 'restart', label: 'RESTART  (R)', y: 428 },
  ];
  input.buttons = [];
  for (const b of buttons) {
    const bx = W / 2 - 170, bw = 340, bh = 58;
    ctx.fillStyle = 'rgba(255,183,3,0.16)';
    ctx.beginPath(); ctx.roundRect(bx, b.y, bw, bh, 16); ctx.fill();
    ctx.strokeStyle = PAL.panelEdge; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bx, b.y, bw, bh, 16); ctx.stroke();
    text(ctx, b.label, W / 2, b.y + bh / 2, { size: 26, weight: 900, align: 'center' });
    input.buttons.push({ id: b.id, x: bx, y: b.y, w: bw, h: bh });
  }
}

export function drawResults(ctx, game, input) {
  const order = standings(game.karts);
  const playerPos = order.indexOf(game.player) + 1;
  const won = playerPos === 1;
  // Confetti rain (screen-space, deterministic per index).
  if (won) {
    const colors = ['#ffb703', '#ff5d73', '#2ec4b6', '#7ee8fa', '#fff3b0', '#f15bb5'];
    for (let i = 0; i < 130; i++) {
      const fall = (game.now * (90 + (i % 7) * 22) + i * 173) % (H + 60);
      const sway = Math.sin(game.now * 2.2 + i * 1.9) * 26;
      const x = ((i * 211) % W) + sway;
      ctx.save();
      ctx.translate(x, fall - 30);
      ctx.rotate(game.now * (1.5 + (i % 5) * 0.5) + i);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-6, -3.5, 12, 7);
      ctx.restore();
    }
  }
  // Headline banner.
  ctx.font = '900 84px system-ui, sans-serif';
  const headline = won ? '★ YOU WIN! ★' : `${ordinal(playerPos)} PLACE`;
  const hw = ctx.measureText(headline).width + 110;
  panel(ctx, W / 2 - hw / 2, 54, hw, 118, 24);
  text(ctx, headline, W / 2, 104, { size: 84, weight: 900, align: 'center', color: won ? PAL.accent : PAL.text });
  text(ctx, won ? 'First across the line at Coral Cove — sunset champion!'
    : `${order[0].name} took the win this time. Rematch?`,
    W / 2, 150, { size: 21, weight: 800, align: 'center', color: PAL.muted });

  // Results table, right of centre so the finish-line scene stays visible.
  const tx = W - 452, ty = 196, tw = 420, rowH = 44;
  panel(ctx, tx, ty, tw, 58 + order.length * rowH + 14, 20);
  text(ctx, 'FINAL RESULTS', tx + 28, ty + 32, { size: 19, weight: 900, color: PAL.accent, spacing: 2 });
  text(ctx, TRACK_NAME, tx + tw - 28, ty + 32, { size: 17, weight: 700, align: 'right', color: PAL.muted });
  order.forEach((kart, i) => {
    const y = ty + 58 + i * rowH + rowH / 2;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,183,3,0.2)';
      ctx.beginPath(); ctx.roundRect(tx + 12, y - rowH / 2 + 3, tw - 24, rowH - 6, 10); ctx.fill();
    }
    text(ctx, ordinal(i + 1), tx + 30, y, { size: 22, weight: 900, color: i === 0 ? PAL.accent : PAL.muted });
    ctx.fillStyle = kart.colors.body;
    ctx.beginPath(); ctx.roundRect(tx + 92, y - 11, 22, 22, 6); ctx.fill();
    ctx.fillStyle = kart.colors.trim;
    ctx.fillRect(tx + 92, y - 11, 22, 7);
    text(ctx, kart.name, tx + 128, y, { size: 23, weight: kart.isPlayer ? 900 : 700 });
    const result = kart.finishedAt != null
      ? fmtTime(kart.finishedAt)
      : `+${Math.max(0.1, (order[0].dist - kart.dist) / MAX_SPEED).toFixed(1)}s`;
    text(ctx, result, tx + tw - 28, y, { size: 21, weight: 800, align: 'right', color: PAL.muted });
    if (i === 0) text(ctx, '★', tx + tw - 128, y, { size: 22, weight: 900, color: PAL.accent });
  });

  // Play again button.
  const bw = 320, bh = 66, bx = tx + tw / 2 - bw / 2, by = ty + 58 + order.length * rowH + 34;
  const grad = ctx.createLinearGradient(0, by, 0, by + bh);
  grad.addColorStop(0, '#ffb703'); grad.addColorStop(1, '#e4572e');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 18); ctx.fill();
  ctx.strokeStyle = '#fff3e2'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 18); ctx.stroke();
  text(ctx, 'PLAY AGAIN', bx + bw / 2, by + bh / 2, { size: 30, weight: 900, align: 'center', color: '#241d3f', spacing: 1 });
  input.buttons = [{ id: 'again', x: bx, y: by, w: bw, h: bh }];
  text(ctx, 'or press ENTER', bx + bw / 2, by + bh + 24, { size: 16, weight: 700, align: 'center', color: PAL.muted });
  if (game.player.bestLap) {
    text(ctx, `Your best lap: ${fmtTime(game.player.bestLap)}`, 40, H - 36,
      { size: 20, weight: 800, color: PAL.text });
  }
}
