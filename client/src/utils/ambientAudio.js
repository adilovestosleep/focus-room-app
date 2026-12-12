// Pure Web Audio API multi-layer ambient soundscape mixer (no external audio files required)

function createNoiseBuffer(ctx, type = 'pink', seconds = 3) {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  if (type === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 2.8;
    }
  } else {
    // Paul Kellet's refined pink noise algorithm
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

  return buffer;
}

export class AmbientAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.layerGains = {};
    this.nodes = [];
    this.timers = [];
    this.levels = { rain: 0, thunder: 0, brown: 0, fire: 0 };
  }

  hasActiveSound(levels = this.levels) {
    return Object.values(levels).some((v) => Number(v) > 0.01);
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
    this.layerGains = {};

    if (this.ctx) {
      try {
        this.ctx.close();
      } catch {
        // Ignore
      }
      this.ctx = null;
      this.masterGain = null;
    }
  }

  setLevels(nextLevels) {
    this.levels = {
      rain: Math.max(0, Math.min(1, Number(nextLevels.rain) || 0)),
      thunder: Math.max(0, Math.min(1, Number(nextLevels.thunder) || 0)),
      brown: Math.max(0, Math.min(1, Number(nextLevels.brown) || 0)),
      fire: Math.max(0, Math.min(1, Number(nextLevels.fire) || 0)),
    };

    if (!this.hasActiveSound(this.levels)) {
      this.stop();
      return;
    }

    if (!this.ctx) {
      this.initGraph();
    }

    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    if (this.layerGains.rain) {
      this.layerGains.rain.gain.setTargetAtTime(this.levels.rain * 0.65, now, 0.08);
    }
    if (this.layerGains.thunder) {
      this.layerGains.thunder.gain.setTargetAtTime(this.levels.thunder * 0.85, now, 0.08);
    }
    if (this.layerGains.brown) {
      this.layerGains.brown.gain.setTargetAtTime(this.levels.brown * 0.5, now, 0.08);
    }
    if (this.layerGains.fire) {
      this.layerGains.fire.gain.setTargetAtTime(this.levels.fire * 0.65, now, 0.08);
    }
  }

  initGraph() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(0.85, ctx.currentTime + 0.4);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = masterGain;

    ['rain', 'thunder', 'brown', 'fire'].forEach((key) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(masterGain);
      this.layerGains[key] = g;
      this.nodes.push(g);
    });

    this.buildRainLayer();
    this.buildBrownLayer();
    this.buildFireLayer();
    this.scheduleThunder();
  }

  buildRainLayer() {
    const { ctx } = this;
    const target = this.layerGains.rain;
    const pinkBuffer = createNoiseBuffer(ctx, 'pink', 4);

    // 1. Crisp rainfall wash
    const wash = ctx.createBufferSource();
    wash.buffer = pinkBuffer;
    wash.loop = true;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 780;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 4600;

    const washGain = ctx.createGain();
    washGain.gain.value = 0.72;

    wash.connect(hp);
    hp.connect(lp);
    lp.connect(washGain);
    washGain.connect(target);
    wash.start();
    this.nodes.push(wash, hp, lp, washGain);

    // 2. Soft low-end rain body
    const body = ctx.createBufferSource();
    body.buffer = createNoiseBuffer(ctx, 'brown', 3);
    body.loop = true;

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.value = 280;

    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.24;

    body.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(target);
    body.start();
    this.nodes.push(body, bodyFilter, bodyGain);

    // 3. Individual raindrop patters
    const dropBuffer = createNoiseBuffer(ctx, 'pink', 1);
    const spawnDroplet = () => {
      if (!this.ctx) return;
      if (this.levels.rain > 0.02) {
        const now = this.ctx.currentTime;
        const drop = this.ctx.createBufferSource();
        drop.buffer = dropBuffer;

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400 + Math.random() * 2800;
        bp.Q.value = 2.5 + Math.random() * 2;

        const g = this.ctx.createGain();
        const peak = 0.2 * (0.4 + Math.random() * 0.6);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.045 + Math.random() * 0.05);

        drop.connect(bp);
        bp.connect(g);
        g.connect(target);
        drop.start(now, Math.random() * 0.8, 0.12);
      }

      const nextDelay = 55 + Math.random() * 120;
      this.timers.push(setTimeout(spawnDroplet, nextDelay));
    };

    this.timers.push(setTimeout(spawnDroplet, 120));
  }

  buildBrownLayer() {
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 'brown', 3);
    src.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 360;

    src.connect(lowpass);
    lowpass.connect(this.layerGains.brown);
    src.start();
    this.nodes.push(src, lowpass);
  }

  buildFireLayer() {
    const { ctx } = this;
    const target = this.layerGains.fire;

    // Warm low ember hum
    const ember = ctx.createBufferSource();
    ember.buffer = createNoiseBuffer(ctx, 'brown', 3);
    ember.loop = true;

    const emberFilter = ctx.createBiquadFilter();
    emberFilter.type = 'lowpass';
    emberFilter.frequency.value = 220;

    const emberGain = ctx.createGain();
    emberGain.gain.value = 0.45;

    ember.connect(emberFilter);
    emberFilter.connect(emberGain);
    emberGain.connect(target);
    ember.start();
    this.nodes.push(ember, emberFilter, emberGain);

    // Crisp fireplace crackles & pops
    const crackleBuffer = createNoiseBuffer(ctx, 'pink', 1);
    const spawnCrackle = () => {
      if (!this.ctx) return;
      if (this.levels.fire > 0.02) {
        const now = this.ctx.currentTime;
        const pop = this.ctx.createBufferSource();
        pop.buffer = crackleBuffer;

        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1800 + Math.random() * 2500;

        const g = this.ctx.createGain();
        const peak = 0.35 * (0.3 + Math.random() * 0.7);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.003);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.02 + Math.random() * 0.035);

        pop.connect(hp);
        hp.connect(g);
        g.connect(target);
        pop.start(now, Math.random() * 0.8, 0.07);
      }

      const nextDelay = 70 + Math.random() * 260;
      this.timers.push(setTimeout(spawnCrackle, nextDelay));
    };

    this.timers.push(setTimeout(spawnCrackle, 150));
  }

  scheduleThunder() {
    const triggerRumble = () => {
      if (!this.ctx) return;
      if (this.levels.thunder > 0.02) {
        const now = this.ctx.currentTime;
        const rumble = this.ctx.createBufferSource();
        rumble.buffer = createNoiseBuffer(this.ctx, 'brown', 5);

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(60, now);
        filter.frequency.exponentialRampToValueAtTime(195, now + 0.35);
        filter.frequency.exponentialRampToValueAtTime(55, now + 4.2);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.95, now + 0.28);
        gain.gain.exponentialRampToValueAtTime(0.28, now + 1.6);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 4.8);

        rumble.connect(filter);
        filter.connect(gain);
        gain.connect(this.layerGains.thunder);
        rumble.start(now, 0, 4.9);
      }

      const nextThunderMs = 8500 + Math.random() * 13000;
      this.timers.push(setTimeout(triggerRumble, nextThunderMs));
    };

    this.timers.push(setTimeout(triggerRumble, 1600));
  }
}
