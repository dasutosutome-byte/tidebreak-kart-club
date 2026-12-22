// Tidebreak Kart Club — game orchestration: states (title attract mode,
// countdown, race, pause, results), player driving physics with drift-boost,
// lap/finish bookkeeping, and wiring between input, items, audio and render.
import {
  VIEW_W as W, VIEW_H as H, MAX_SPEED, ACCEL, BRAKE, COAST, OFFROAD_LIMIT,
  OFFROAD_DECEL, BOOST_MULT, CENTRIFUGAL, ROAD_W, CAM_H, CAM_DEPTH, PLAYER_Z,
  TOTAL_LAPS, ITEMS, clamp, lerp, fmtTime, ordinal,
} from './config.js';
import { makeRng } from './random.js';
import { buildTrack, findSegment, wrapZ } from './track.js';
import {
  makeKarts, placeOnGrid, updateAI, resolveCollisions, standings,
  isBoosting, isSpinning,
} from './karts.js';
import {
  checkCratePickup, tickCrates, useItem, updateProjectiles, checkSlicks,
} from './items.js';
import { render } from './render.js';
import { drawRaceHud, drawTitle, drawCountdown, drawPause, drawResults } from './hud.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { stageShot } from './shots.js';

window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const rng = makeRng(seed);
const input = makeInput(canvas);
const audio = makeAudio();

const track = buildTrack(rng);
const karts = makeKarts(rng);
const player = karts[0];

const game = {
  track, karts, player,
  state: 'title',
  time: 0, now: 0, raceTime: 0,
  position: 0, camX: 0, camDepth: CAM_DEPTH,
  skyOffset: 0, hillOffset: 0,
  countdownT: 0, startLights: null, lastCountdownBeep: -1,
  banner: null, toast: null,
  projectiles: [], events: [],
  audioMuted: false, drawPlayerInWorld: false,
  resultsAt: 0,
};

function banner(text, secs = 2.2, color) {
  game.banner = { text, until: game.time + secs, color };
}
function toast(text, secs = 2.6) {
  game.toast = { text, until: game.time + secs };
}

// ---------------------------------------------------------------- race setup
function resetRace() {
  placeOnGrid(karts);
  for (const seg of track.segments) {
    seg.slicks = [];
    for (const box of seg.boxes) { box.taken = false; box.respawnAt = 0; }
  }
  game.projectiles = [];
  game.events = [];
  game.raceTime = 0;
  game.banner = null; game.toast = null;
  for (const k of karts) {
    k.lap = 1; k.lapStart = 0; k.lastLap = null; k.bestLap = null; k.finishedAt = null;
  }
  game.position = player.dist - PLAYER_Z;
  game.camX = player.offset * ROAD_W * 0.86;
}

function startCountdown() {
  resetRace();
  game.state = 'countdown';
  game.countdownT = 3.6;
  game.startLights = 0;
  game.lastCountdownBeep = -1;
  input.buttons = [];
}

function startAttract() {
  // Title-screen backdrop: the whole field already racing, camera riding
  // behind the player's kart while the AI drives it.
  resetRace();
  karts.forEach((k, i) => {
    k.dist = track.trackLength * 0.32 + (7 - i) * 900;
    k.offset = [-0.3, 0.35, -0.55, 0.1, 0.6, -0.15, 0.45, -0.65][i];
    k.speed = MAX_SPEED * 0.92;
  });
  game.state = 'title';
  game.startLights = null;
}

// ---------------------------------------------------------------- player driving
function updatePlayer(dt) {
  const now = game.time;
  const seg = findSegment(track, wrapZ(track, player.dist));
  const speedPct = player.speed / MAX_SPEED;
  const boosting = isBoosting(player, now);

  if (isSpinning(player, now)) {
    player.speed = Math.max(0, player.speed - MAX_SPEED * 1.5 * dt);
    player.drift = 0; player.driftCharge = 0;
    player.dist += player.speed * dt;
    player.steerVis = lerp(player.steerVis, 0, 0.1);
    return;
  }

  // Drift: hold Shift while steering at speed. Charge builds through two
  // tiers (blue sparks, then gold); releasing Shift pays out a boost.
  const wantDrift = input.drift && Math.abs(input.steerAxis) > 0.25 && player.speed > MAX_SPEED * 0.42;
  if (wantDrift && !player.drift) {
    player.drift = Math.sign(input.steerAxis);
    player.driftCharge = 0;
  }
  if (player.drift) {
    if (!input.drift || player.speed < MAX_SPEED * 0.3) {
      if (player.driftCharge > 0.55) {
        player.boostUntil = now + clamp(0.65 + player.driftCharge * 0.55, 0.8, 2.0);
        audio.boost();
        toast(player.driftCharge > 1.5 ? 'Golden drift boost!' : 'Drift boost!', 1.4);
      }
      player.drift = 0; player.driftCharge = 0;
    } else {
      player.driftCharge = Math.min(2.2, player.driftCharge + dt);
      if (Math.random() < dt * 9) audio.drift();
    }
  }

  // Steering authority grows with speed; drifting turns much harder.
  const steerRate = 2.25 * clamp(speedPct * 1.6, 0, 1) * (player.drift ? 1.6 : 1);
  player.offset += input.steerAxis * steerRate * dt;
  player.steerVis = lerp(player.steerVis, input.steerAxis, 0.18);

  // Curves fling the kart outwards — brake or drift to hold the line.
  player.offset -= seg.curve * speedPct * speedPct * CENTRIFUGAL * 1.12 * dt;
  player.offset = clamp(player.offset, -2.05, 2.05);

  // Longitudinal physics.
  const topSpeed = MAX_SPEED * (boosting ? BOOST_MULT : 1) * (player.drift ? 0.94 : 1);
  if (input.up) player.speed += ACCEL * (boosting ? 1.55 : 1) * dt;
  else if (input.down) player.speed += BRAKE * dt;
  else player.speed += COAST * dt;
  if (Math.abs(player.offset) > 1.04 && player.speed > OFFROAD_LIMIT) {
    player.speed += OFFROAD_DECEL * dt; // sand is slow
  }
  if (player.speed > topSpeed) player.speed = Math.max(topSpeed, player.speed - MAX_SPEED * 0.55 * dt);
  player.speed = clamp(player.speed, 0, MAX_SPEED * 1.45);
  player.dist += player.speed * dt;
}

// ---------------------------------------------------------------- shared tick
function tickWorld(dt, { aiDrivesPlayer = false } = {}) {
  const now = game.time;
  const order = standings(karts);
  const positionOf = new Map(order.map((k, i) => [k, i + 1]));
  const ctxItems = {
    track, karts, player, now, dt, rng,
    events: game.events, projectiles: game.projectiles,
    useItem: (kart) => useItem(kart, ctxItems),
  };

  for (const kart of karts) {
    if (kart.isPlayer && !aiDrivesPlayer) continue;
    if (game.state === 'race' || game.state === 'title' || game.state === 'results') {
      updateAI(kart, ctxItems);
    }
  }
  if (!aiDrivesPlayer && game.state === 'race') updatePlayer(dt);

  // Crates, roulette completion, hazards, comets, contact.
  for (const kart of karts) {
    checkCratePickup(kart, track, now, positionOf.get(kart), rng, game.events);
    if (kart.pendingItem && now >= kart.rouletteUntil) {
      kart.item = kart.pendingItem;
      kart.pendingItem = null;
      if (kart.isPlayer) {
        audio.pickup();
        banner(ITEMS[kart.item].label.toUpperCase() + '!', 1.5, ITEMS[kart.item].color === '#3a2e5c' ? '#b8a9ff' : ITEMS[kart.item].color);
        toast(ITEMS[kart.item].blurb, 2.4);
      }
    }
  }
  tickCrates(track, now);
  checkSlicks(karts, track, now, game.events);
  updateProjectiles(game.projectiles, ctxItems);
  resolveCollisions(karts, now, () => audio.bump());

  // Lap + finish bookkeeping.
  for (const kart of karts) {
    const lap = clamp(Math.floor(kart.dist / track.trackLength) + 1, 1, TOTAL_LAPS);
    if (lap > kart.lap && game.state === 'race') {
      const lapTime = game.raceTime - kart.lapStart;
      kart.lastLap = lapTime;
      if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
      kart.lapStart = game.raceTime;
      kart.lap = lap;
      if (kart.isPlayer) {
        if (lap === TOTAL_LAPS) { banner('FINAL LAP!', 2.4); audio.lap(true); }
        else { banner(`LAP ${lap}`, 1.8); audio.lap(false); }
        toast(`Lap ${lap - 1}: ${fmtTime(lapTime)}`, 2.6);
      }
    }
    if (kart.finishedAt == null && kart.dist >= TOTAL_LAPS * track.trackLength && game.state === 'race') {
      kart.finishedAt = game.raceTime;
      if (kart.isPlayer) finishRace();
    }
  }
  drainEvents();

  // Camera + parallax follow the player's kart.
  game.position = player.dist - PLAYER_Z;
  const targetCamX = player.offset * ROAD_W * 0.86;
  game.camX = lerp(game.camX, targetCamX, clamp(dt * 5.5, 0, 1));
  const seg = findSegment(track, wrapZ(track, player.dist));
  const speedPct = player.speed / MAX_SPEED;
  game.skyOffset += seg.curve * speedPct * dt * 0.55;
  game.hillOffset += seg.curve * speedPct * dt * 0.3;
  const targetDepth = CAM_DEPTH * (isBoosting(player, now) ? 1.07 : 1);
  game.camDepth = lerp(game.camDepth, targetDepth, clamp(dt * 4, 0, 1));
}

function drainEvents() {
  for (const ev of game.events) {
    const mine = ev.kart && ev.kart.isPlayer;
    if (ev.type === 'roulette') audio.rouletteTick();
    else if (ev.type === 'boost' && mine) audio.boost();
    else if (ev.type === 'shield' && mine) { audio.shield(); toast('Bubble shield up!', 1.8); }
    else if (ev.type === 'slick' && mine) { audio.slick(); toast('Ink slick dropped!', 1.8); }
    else if (ev.type === 'comet' && mine) { audio.comet(); toast('Starfruit Comet away!', 1.8); }
    else if (ev.type === 'shieldPop') {
      if (mine) { audio.shieldPop(); banner('SHIELD POPPED!', 1.6, '#7ee8fa'); }
      else if (ev.kart) toast(`${ev.kart.name}'s shield popped!`, 2);
    } else if (ev.type === 'spin') {
      if (mine) { audio.spin(); banner('SPUN OUT!', 1.8, '#ff5d73'); }
      else if (ev.kart) toast(`${ev.kart.name} spun out!`, 2.2);
    }
  }
  game.events = [];
}

function finishRace() {
  game.state = 'results';
  game.resultsAt = game.time;
  game.startLights = null;
  const pos = standings(karts).indexOf(player) + 1;
  audio.fanfare(pos === 1);
  banner(pos === 1 ? 'YOU WIN!' : `${ordinal(pos)} PLACE`, 3, pos === 1 ? '#ffb703' : '#fff7ea');
}

// ---------------------------------------------------------------- state updates
function update(dt) {
  input.poll();
  const pressed = input.consume();
  if (pressed.mute) game.audioMuted = audio.toggleMute();
  if (pressed.button || pressed.confirm || pressed.useItem) audio.unlock();

  if (game.state === 'title') {
    tickWorld(dt, { aiDrivesPlayer: true });
    if (pressed.button === 'start' || pressed.confirm) startCountdown();
  } else if (game.state === 'countdown') {
    game.countdownT -= dt;
    const t = game.countdownT;
    game.startLights = t > 2.55 ? 0 : t > 1.7 ? 1 : t > 0.85 ? 2 : t > 0 ? 3 : 4;
    const beepStage = t > 2.55 ? 0 : t > 1.7 ? 1 : t > 0.85 ? 2 : t > 0 ? 3 : 4;
    if (beepStage !== game.lastCountdownBeep && beepStage > 0) {
      game.lastCountdownBeep = beepStage;
      audio.countdown(beepStage === 4);
    }
    // Karts rev on the grid; camera settles behind the player.
    game.position = player.dist - PLAYER_Z;
    game.camX = lerp(game.camX, player.offset * ROAD_W * 0.86, clamp(dt * 5, 0, 1));
    if (t <= 0) {
      game.state = 'race';
      game.raceTime = 0;
      for (const k of karts) k.lapStart = 0;
      if (input.up) {
        player.boostUntil = game.time + 0.95;
        banner('ROCKET START!', 1.6, '#80ed99');
        audio.boost();
      } else {
        banner('GO!', 1.1, '#80ed99');
      }
      setTimeout(() => { if (game.state === 'race') game.startLights = null; }, 1600);
    }
  } else if (game.state === 'race') {
    if (pressed.pause) { game.state = 'paused'; return; }
    if (pressed.restart) { startCountdown(); return; }
    if (pressed.useItem && player.item) {
      useItem(player, {
        track, karts, player, now: game.time, dt, rng,
        events: game.events, projectiles: game.projectiles,
      });
    }
    game.raceTime += dt;
    // Two physics substeps keep collisions stable at low frame rates.
    tickWorld(dt / 2);
    tickWorld(dt / 2);
  } else if (game.state === 'paused') {
    if (pressed.pause || pressed.button === 'resume') game.state = 'race';
    else if (pressed.restart || pressed.button === 'restart') startCountdown();
  } else if (game.state === 'results') {
    game.raceTime += dt;
    tickWorld(dt, { aiDrivesPlayer: true });
    if (pressed.button === 'again' || pressed.confirm || pressed.restart) startCountdown();
  }

  audio.engine(
    clamp(player.speed / MAX_SPEED, 0, 1.3),
    isBoosting(player, game.time),
    game.state === 'race' || game.state === 'countdown' || game.state === 'results',
  );
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  render(ctx, game);
  if (game.state === 'title') {
    drawTitle(ctx, game, input);
  } else if (game.state === 'countdown') {
    drawRaceHud(ctx, game);
    drawCountdown(ctx, game);
  } else if (game.state === 'race') {
    drawRaceHud(ctx, game);
    input.buttons = [];
  } else if (game.state === 'paused') {
    drawRaceHud(ctx, game);
    drawPause(ctx, game, input);
  } else if (game.state === 'results') {
    drawResults(ctx, game, input);
  }
}

// ---------------------------------------------------------------- boot
const shot = params.get('shot');
if (shot && stageShot(game, shot)) {
  draw();
  window.__shotReady = true;
} else {
  startAttract();
  let last = performance.now();
  const frame = (t) => {
    const dt = clamp((t - last) / 1000, 0, 1 / 30);
    last = t;
    if (game.state !== 'paused') {
      game.time += dt;
      game.now = game.time;
    }
    update(dt);
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
