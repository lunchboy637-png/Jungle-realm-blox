/**
 * Procedural Web Audio synthesizer for Emerald Resonance:
 * Ambient lagoon breeze, rushing waterfall roar with distance attenuation, glider wind, splash, and shard chimes.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private masterFilter: BiquadFilterNode | null = null;
  private ambientGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private waterfallGain: GainNode | null = null;
  private underwaterGain: GainNode | null = null;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.initialized = true;

      // Master filter smoothly muffles sound when the camera dives underwater
      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.value = 18000;
      this.masterFilter.Q.value = 0.7;
      this.masterFilter.connect(this.ctx.destination);

      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.02) * 0.35;
      }

      // Lagoon breeze bed
      const ambientSrc = this.ctx.createBufferSource();
      ambientSrc.buffer = noiseBuf;
      ambientSrc.loop = true;
      const ambientFilter = this.ctx.createBiquadFilter();
      ambientFilter.type = 'lowpass';
      ambientFilter.frequency.value = 320;
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = this.muted ? 0 : 0.07;
      ambientSrc.connect(ambientFilter);
      ambientFilter.connect(this.ambientGain);
      this.ambientGain.connect(this.masterFilter);
      ambientSrc.start();

      // Glider wind layer
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 680;
      windFilter.Q.value = 1.2;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.masterFilter);
      windSrc.start();

      // Distance-attenuated rushing waterfall roar
      const wfSrc = this.ctx.createBufferSource();
      wfSrc.buffer = noiseBuf;
      wfSrc.loop = true;
      const wfFilter = this.ctx.createBiquadFilter();
      wfFilter.type = 'lowpass';
      wfFilter.frequency.value = 920;
      this.waterfallGain = this.ctx.createGain();
      this.waterfallGain.gain.value = 0;
      wfSrc.connect(wfFilter);
      wfFilter.connect(this.waterfallGain);
      this.waterfallGain.connect(this.masterFilter);
      wfSrc.start();

      // Deep tranquil underwater current rumble
      const uwSrc = this.ctx.createBufferSource();
      uwSrc.buffer = noiseBuf;
      uwSrc.loop = true;
      const uwFilter = this.ctx.createBiquadFilter();
      uwFilter.type = 'lowpass';
      uwFilter.frequency.value = 180;
      this.underwaterGain = this.ctx.createGain();
      this.underwaterGain.gain.value = 0;
      uwSrc.connect(uwFilter);
      uwFilter.connect(this.underwaterGain);
      this.underwaterGain.connect(this.ctx.destination);
      uwSrc.start();
    } catch {
      this.ctx = null;
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(mute ? 0 : 0.07, this.ctx.currentTime, 0.15);
    }
    if (this.windGain && this.ctx && mute) {
      this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    if (this.waterfallGain && this.ctx && mute) {
      this.waterfallGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    if (this.underwaterGain && this.ctx && mute) {
      this.underwaterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  public updateAmbience(
    gliding: boolean,
    inWater: boolean,
    waterfallDist: number,
    isUnderwater = false,
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterFilter) {
      this.masterFilter.frequency.setTargetAtTime(isUnderwater ? 420 : 18000, now, 0.18);
    }
    if (this.windGain) {
      const target = this.muted || isUnderwater ? 0 : gliding ? 0.14 : inWater ? 0.04 : 0;
      this.windGain.gain.setTargetAtTime(target, now, 0.15);
    }
    if (this.waterfallGain) {
      const prox = Math.max(0, 1 - waterfallDist / 95);
      const wfTarget = this.muted ? 0 : prox * prox * (isUnderwater ? 0.12 : 0.28);
      this.waterfallGain.gain.setTargetAtTime(wfTarget, now, 0.2);
    }
    if (this.underwaterGain) {
      const uwTarget = this.muted ? 0 : isUnderwater ? 0.16 : 0;
      this.underwaterGain.gain.setTargetAtTime(uwTarget, now, 0.2);
    }
  }

  public playShardPickup(): void {
    if (this.muted || !this.ctx || !this.masterFilter) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, idx) => {
      if (!this.ctx || !this.masterFilter) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.04);
      gain.gain.setValueAtTime(0.06, now + idx * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.04 + 0.3);
      osc.connect(gain);
      gain.connect(this.masterFilter);
      osc.start(now + idx * 0.04);
      osc.stop(now + idx * 0.04 + 0.32);
    });
  }

  public playUpgrade(): void {
    if (this.muted || !this.ctx || !this.masterFilter) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 1046.5].forEach((f, i) => {
      if (!this.ctx || !this.masterFilter) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.05);
      gain.gain.setValueAtTime(0.07, now + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.05 + 0.25);
      osc.connect(gain);
      gain.connect(this.masterFilter);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.28);
    });
  }

  public playSplash(intensity = 0.7): void {
    if (this.muted || !this.ctx || !this.masterFilter) return;
    const now = this.ctx.currentTime;
    const mag = Math.min(1.3, Math.max(0.25, intensity));

    // Low water plunge thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210 + mag * 70, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.22);
    gain.gain.setValueAtTime(0.08 * mag, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(gain);
    gain.connect(this.masterFilter);
    osc.start(now);
    osc.stop(now + 0.28);

    // Filtered spray burst noise
    const sprayLen = Math.floor(this.ctx.sampleRate * 0.35);
    const sprayBuf = this.ctx.createBuffer(1, sprayLen, this.ctx.sampleRate);
    const d = sprayBuf.getChannelData(0);
    for (let i = 0; i < sprayLen; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sprayLen * 0.28));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = sprayBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.32);
    bp.Q.value = 0.9;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.11 * mag, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterFilter);
    src.start(now);
  }

  public playBubblePop(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 340 + Math.random() * 220;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 2.1, now + 0.08);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
