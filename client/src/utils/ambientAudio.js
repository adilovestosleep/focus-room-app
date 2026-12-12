// Pure Web Audio API ambient soundscape engine (no external audio files required)

function createNoiseBuffer(ctx, type = 'pink', seconds = 3) {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      outputSample(i, (lastOut + 0.02 * white) / 1.02);
      lastOut = data[i];
      data[i] *= 2.8;
    }
  } else {
    // Paul Kellet's refined pink noise algorithm for natural rainfall texture
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }
  }

  function outputSample(index, value) {
    data[index] = value;
  }

  return buffer;
}

export class AmbientAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.nodes = [];
    this.timers = [];
    this.currentMode = 'off';
    this.volume = 0.55;
  }

  setVolume(nextVolume) {
    this.volume = Math.max(0, Math.min(1, Number(nextVolume) || 0));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.65, this.ctx.currentTime, 0.08);
    }
  }

  stop() {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];

    this.nodes.forEach((node) => {
      try {
        if (typeof node.stop === 'function') node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    this.nodes = [];

    if (this.ctx) {
      try {
        this.ctx.close();
      } catch {
        // Ignore
      }
      this.ctx = null;
      this.masterGain = null;
    }
    this.currentMode = 'off';
  }

  start(mode, volume = this.volume) {
    this.stop();
    if (!mode || mode === 'off') return;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.01, volume * 0.65),
      ctx.currentTime + 0.6
    );
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.volume = volume;
    this.currentMode = mode;

    if (mode === 'brown') {
      this.buildBrownNoise();
    } else if (mode === 'rain') {
      this.buildRain(false);
    } else if (mode === 'thunder') {
      this.buildRain(true);
      this.scheduleThunder();
    }
  }

  buildBrownNoise() {
    const { ctx, masterGain } = this;
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'brown', 3);
    src.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 360;

    const gain = ctx.createGain();
    gain.gain.value = 0.7;

    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(masterGain);
    src.start();
    this.nodes.push(src, lowpass, gain);
  }

  buildRain(heavy) {
    const { ctx, masterGain } = this;
    const pinkBuffer = createNoiseBuffer(ctx, 'pink', 4);

    // 1. Crisp rainfall wash (bandpass filtered pink noise)
    const wash = ctx.createBufferSource();
    wash.buffer = pinkBuffer;
    wash.loop = true;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = heavy ? 550 : 850;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = heavy ? 5200 : 4200;

    const washGain = ctx.createGain();
    washGain.gain.value = heavy ? 0.85 : 0.65;

    wash.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(washGain);
    washGain.connect(masterGain);
    wash.start();
    this.nodes.push(wash, highpass, lowpass, washGain);

    // 2. Soft low-end rain body so it feels warm, not thin
    const body = ctx.createBufferSource();
    body.buffer = createNoiseBuffer(ctx, 'brown', 3);
    body.loop = true;

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.value = 280;

    const bodyGain = ctx.createGain();
    bodyGain.gain.value = heavy ? 0.35 : 0.18;

    body.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(masterGain);
    body.start();
    this.nodes.push(body, bodyFilter, bodyGain);

    // 3. Individual randomized raindrop patters
    const dropBuffer = createNoiseBuffer(ctx, 'pink', 1);
    const spawnDroplet = () => {
      if (!this.ctx || (this.currentMode !== 'rain' && this.currentMode !== 'thunder')) return;

      const now = this.ctx.currentTime;
      const drop = this.ctx.createBufferSource();
      drop.buffer = dropBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400 + Math.random() * 2800;
      bp.Q.value = 2.5 + Math.random() * 2;

      const g = this.ctx.createGain();
      const peak = (heavy ? 0.22 : 0.15) * (0.4 + Math.random() * 0.6);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.045 + Math.random() * 0.05);

      drop.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);

      const offset = Math.random() * 0.8;
      drop.start(now, offset, 0.12);

      const nextDelay = (heavy ? 35 : 65) + Math.random() * (heavy ? 95 : 150);
      this.timers.push(setTimeout(spawnDroplet, nextDelay));
    };

    this.timers.push(setTimeout(spawnDroplet, 120));
  }

  scheduleThunder() {
    const triggerRumble = () => {
      if (!this.ctx || this.currentMode !== 'thunder') return;

      const now = this.ctx.currentTime;
      const rumble = this.ctx.createBufferSource();
      rumble.buffer = createNoiseBuffer(this.ctx, 'brown', 5);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(60, now);
      filter.frequency.exponentialRampToValueAtTime(190, now + 0.35);
      filter.frequency.exponentialRampToValueAtTime(55, now + 4.2);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.95, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.28, now + 1.6);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 4.8);

      rumble.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      rumble.start(now, 0, 4.9);

      const nextThunderMs = 9000 + Math.random() * 14000;
      this.timers.push(setTimeout(triggerRumble, nextThunderMs));
    };

    // First gentle distant thunder after ~2 seconds so the user hears it right away
    this.timers.push(setTimeout(triggerRumble, 1800));
  }
}
