// All sound is synthesised with WebAudio oscillators — no audio files, no
// network. The context only starts after the first user gesture (browser rule),
// so title-screen clicks double as the unlock.
export function makeAudio() {
  let ctx = null, master = null, engineOsc = null, engineGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    // A two-oscillator engine hum whose pitch tracks speed.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(filter); sub.connect(filter);
    filter.connect(engineGain); engineGain.connect(master);
    engineOsc.start(); sub.start();
    engineOsc._sub = sub;
    return true;
  }

  function tone(freq, dur, { type = 'sine', vol = 0.25, slideTo = null, delay = 0 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  function noise(dur, { vol = 0.2, freq = 1200, delay = 0 } = {}) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start(t0);
  }

  return {
    unlock: ensure,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    engine(speedPct, boosting, racing) {
      if (!ctx || !engineOsc) return;
      const base = 55 + speedPct * 165 + (boosting ? 35 : 0);
      engineOsc.frequency.setTargetAtTime(base, ctx.currentTime, 0.06);
      engineOsc._sub.frequency.setTargetAtTime(base / 2, ctx.currentTime, 0.06);
      engineGain.gain.setTargetAtTime(racing && !muted ? 0.055 + speedPct * 0.05 : 0, ctx.currentTime, 0.09);
    },
    countdown(final) { tone(final ? 880 : 440, final ? 0.5 : 0.22, { type: 'square', vol: 0.16 }); },
    pickup() { tone(660, 0.09, { type: 'triangle', vol: 0.22 }); tone(990, 0.14, { type: 'triangle', vol: 0.22, delay: 0.07 }); },
    rouletteTick() { tone(1200, 0.03, { type: 'square', vol: 0.05 }); },
    boost() { noise(0.55, { vol: 0.24, freq: 700 }); tone(220, 0.5, { type: 'sawtooth', vol: 0.12, slideTo: 660 }); },
    shield() { tone(520, 0.3, { type: 'sine', vol: 0.2, slideTo: 1040 }); },
    shieldPop() { noise(0.18, { vol: 0.25, freq: 2400 }); tone(900, 0.16, { slideTo: 300, vol: 0.16 }); },
    slick() { tone(300, 0.25, { type: 'sine', vol: 0.14, slideTo: 90 }); },
    comet() { tone(1400, 0.4, { type: 'sawtooth', vol: 0.1, slideTo: 500 }); },
    spin() { tone(700, 0.6, { type: 'triangle', vol: 0.2, slideTo: 140 }); noise(0.4, { vol: 0.12, freq: 900 }); },
    bump() { noise(0.1, { vol: 0.2, freq: 300 }); tone(90, 0.12, { type: 'sine', vol: 0.25 }); },
    drift() { noise(0.16, { vol: 0.07, freq: 3200 }); },
    lap(final) {
      tone(784, 0.14, { type: 'triangle', vol: 0.22 });
      tone(1046, 0.2, { type: 'triangle', vol: 0.22, delay: 0.12 });
      if (final) tone(1318, 0.34, { type: 'triangle', vol: 0.24, delay: 0.26 });
    },
    fanfare(win) {
      const notes = win ? [523, 659, 784, 1046, 784, 1046] : [392, 523, 659, 784];
      notes.forEach((f, i) => tone(f, 0.32, { type: 'triangle', vol: 0.24, delay: i * 0.16 }));
    },
  };
}
