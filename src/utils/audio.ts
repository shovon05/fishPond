// Web Audio API ambient sound generator and interactive synthesizer for Living Pond
// Generates subtle procedural water ambient textures, droplets, splashes, and nibbles
// with zero external audio dependencies.

export class PondAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseNode: AudioBufferSourceNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private isRunning: boolean = false;
  private currentVolume: number = 0.5;

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  start(volume: number = 0.5): void {
    this.currentVolume = volume;
    if (this.isRunning) {
      this.setVolume(volume);
      return;
    }

    try {
      const ctx = this.ensureContext();
      if (!ctx) return;

      // Master gain
      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(volume * 0.16, ctx.currentTime);
      this.masterGain.connect(ctx.destination);

      // Procedural pink noise for gentle water/current lap
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);

      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }

      this.noiseNode = ctx.createBufferSource();
      this.noiseNode.buffer = noiseBuffer;
      this.noiseNode.loop = true;

      // Low-pass filter to sound like gentle underwater current
      this.filterNode = ctx.createBiquadFilter();
      this.filterNode.type = 'lowpass';
      this.filterNode.frequency.setValueAtTime(320, ctx.currentTime);
      this.filterNode.Q.setValueAtTime(1.5, ctx.currentTime);

      this.noiseNode.connect(this.filterNode);
      this.filterNode.connect(this.masterGain);

      this.noiseNode.start(0);
      this.isRunning = true;
    } catch {
      // AudioContext unavailable or blocked by browser policy
    }
  }

  setVolume(volume: number): void {
    this.currentVolume = volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(volume * 0.16, this.ctx.currentTime, 0.1);
    }
  }

  /**
   * Procedural resonant water droplet / bubble chirp
   */
  playDrop(baseFreq = 380, volumeScale = 1.0): void {
    if (!this.isRunning && !this.masterGain) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const startFreq = baseFreq + (Math.random() - 0.5) * 60;
      const endFreq = startFreq * (1.75 + Math.random() * 0.3);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.08);

      const vol = this.currentVolume * 0.28 * volumeScale;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.13);
    } catch {
      // Ignore audio synthesis errors
    }
  }

  /**
   * Procedural water disturbance / splash
   */
  playSplash(volumeScale = 1.0): void {
    if (!this.isRunning && !this.masterGain) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const bufferSize = Math.floor(ctx.sampleRate * 0.18);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.04));
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(540, now);
      filter.Q.setValueAtTime(1.8, now);

      const gain = ctx.createGain();
      const vol = this.currentVolume * 0.22 * volumeScale;
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      noise.start(now);
    } catch {
      // Ignore
    }
  }

  /**
   * Gentle feeding surface pop / nibble
   */
  playNibble(): void {
    if (!this.isRunning && !this.masterGain) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const freq = 650 + Math.random() * 200;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.5, now + 0.035);

      const vol = this.currentVolume * 0.14;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.05);
    } catch {
      // Ignore
    }
  }

  stop(): void {
    if (!this.isRunning) return;
    try {
      this.noiseNode?.stop();
      this.noiseNode?.disconnect();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.noiseNode = null;
    this.filterNode = null;
    this.masterGain = null;
    this.ctx = null;
    this.isRunning = false;
  }
}

export const pondAudio = new PondAudio();
