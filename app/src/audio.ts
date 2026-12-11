export class ReliquaryAudio {
  private ctx: AudioContext | null = null;
  public enabled = false;

  public toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      this.playChime(587.33, 0.08, 0.45);
    }
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public playChime(freq: number, volume = 0.09, duration = 0.75, type: OscillatorType = 'sine'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    const hGain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    hGain.gain.setValueAtTime(0.0001, now);
    hGain.gain.exponentialRampToValueAtTime(volume * 0.25, now + 0.015);
    hGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.6);

    osc.connect(gain).connect(ctx.destination);
    harmonic.connect(hGain).connect(ctx.destination);
    osc.start(now);
    harmonic.start(now);
    osc.stop(now + duration + 0.05);
    harmonic.stop(now + duration + 0.05);
  }

  public playStoneTick(): void {
    this.playChime(196, 0.06, 0.14, 'triangle');
  }

  public playDissonance(): void {
    this.playChime(212, 0.06, 0.24, 'sawtooth');
  }

  public playMedallionLock(): void {
    [392.0, 493.88, 587.33, 783.99].forEach((f, idx) => {
      setTimeout(() => this.playChime(f, 0.08, 0.9), idx * 70);
    });
  }

  public playRingAttune(ringIndex: number): void {
    const chords = [
      [329.63, 493.88],
      [392.0, 587.33],
      [440.0, 659.25, 880.0],
    ];
    const notes = chords[ringIndex] ?? chords[0];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playChime(f, 0.08, 0.85), idx * 55);
    });
  }

  public playPartLock(index: number): void {
    const pentatonic = [293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];
    const freq = pentatonic[index % pentatonic.length];
    this.playChime(freq, 0.09, 0.65);
  }

  public playAwakening(): void {
    const notes = [293.66, 440.0, 554.37, 587.33, 739.99, 880.0, 1174.66];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playChime(f, 0.09, 1.5), idx * 85);
    });
  }
}
