// Brief mechanical transients only. Music stays on the original media element.
export class MechanismSound {
  private ac?: AudioContext;
  enabled = true;
  unlock() {
    if (!this.enabled || !window.AudioContext) return;
    this.ac ??= new AudioContext();
    if (this.ac.state === 'suspended') void this.ac.resume();
  }
  strike(event: 'key' | 'up' | 'paper' | 'disc' | 'needle' | 'seat', volume: number) {
    const ac = this.ac;
    if (!this.enabled || !ac || ac.state !== 'running' || !volume) return;
    const [duration, freq, level] = {
      key: [0.054, 1150, 0.14],
      up: [0.031, 1730, 0.08],
      paper: [0.51, 2300, 0.023],
      disc: [0.18, 286, 0.12],
      needle: [0.068, 610, 0.045],
      seat: [0.09, 365, 0.068],
    }[event];
    const t = ac.currentTime;
    const length = Math.floor(duration * ac.sampleRate);
    const buf = ac.createBuffer(1, length, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const k = i / length;
      const env = event === 'paper' ? Math.sin(k * Math.PI) ** 2 : Math.exp(-6 * k);
      data[i] = env * (Math.random() * 2 - 1);
    }
    const source = ac.createBufferSource(),
      filter = ac.createBiquadFilter(),
      gain = ac.createGain();
    source.buffer = buf;
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.75;
    gain.gain.value = level * volume;
    source.connect(filter).connect(gain).connect(ac.destination);
    source.start(t);
    if (event !== 'paper') {
      const ring = ac.createOscillator(),
        out = ac.createGain();
      ring.frequency.setValueAtTime(freq * 0.52, t);
      ring.frequency.exponentialRampToValueAtTime(freq * 0.32, t + duration);
      out.gain.setValueAtTime(level * volume * 0.23, t);
      out.gain.exponentialRampToValueAtTime(0.00001, t + duration);
      ring.connect(out).connect(ac.destination);
      ring.start(t);
      ring.stop(t + duration);
    }
  }
  dispose() {
    void this.ac?.close();
  }
}
