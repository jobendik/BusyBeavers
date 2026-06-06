/* ====================================================================== *
 * AUDIO — fully procedural WebAudio. Voice-pooled + rate-limited so a
 *    busy surged river of hundreds of "saw-chnk" hits never spikes voices.
 *    Fully guarded: game is 100% playable muted / without WebAudio.
 * ====================================================================== */
export const Audio = (function () {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let ready = false, enabled = true, musicOn = true;
  let voices = 0; const MAX_VOICES = 14;
  let lastFrameVoices = 0;
  let droneNodes: AudioNode[] | null = null;

  function init(): void {
    if (ready || typeof window === 'undefined') return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = enabled ? 0.6 : 0.0001; master.connect(ctx.destination);
      musicGain = ctx.createGain(); musicGain.gain.value = musicOn ? 0.18 : 0.0001; musicGain.connect(master);
      ready = true;
      startDrone();
    } catch { ready = false; }
  }
  function resume(): void { try { if (ctx && ctx.state === 'suspended') ctx.resume(); } catch { /* ignore */ } }
  function setEnabled(on: boolean): void { enabled = on; if (master && ctx) try { master.gain.setTargetAtTime(on ? 0.6 : 0.0001, ctx.currentTime, 0.02); } catch { /* ignore */ } }
  function setMusic(on: boolean): void {
    musicOn = on;
    if (musicGain && ctx) try { musicGain.gain.setTargetAtTime(on ? 0.18 : 0.0001, ctx.currentTime, 0.05); } catch { /* ignore */ }
    if (on) startDrone(); else stopDrone();
  }

  function voice(): boolean { // returns true if a voice slot is free (rate-limit)
    if (!ready || !enabled) return false;
    if (voices >= MAX_VOICES || lastFrameVoices >= 8) return false;
    voices++; lastFrameVoices++;
    return true;
  }
  // Always schedule the matching decrement (clamped) so a node-creation throw
  // after voice() succeeds can never leak the counter upward over time.
  function freeVoiceAfter(t: number): void { setTimeout(() => { voices = Math.min(MAX_VOICES, Math.max(0, voices - 1)); }, t * 1000 + 30); }
  function frame(): void { lastFrameVoices = 0; }

  function tone(freq: number, dur?: number, type?: OscillatorType, vol?: number, _decay?: number, dest?: AudioNode): OscillatorNode | undefined {
    if (!voice() || !ctx) return;
    dur = dur || 0.15; freeVoiceAfter(dur);   // reserve+release the voice unconditionally
    try {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = 0; const t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || master!);
      o.start(t); o.stop(t + dur + 0.02);
      return o;
    } catch { return; }
  }
  function noise(dur?: number, vol?: number, filterFreq?: number, filterType?: BiquadFilterType): void {
    if (!voice() || !ctx) return;
    dur = dur || 0.1; freeVoiceAfter(dur);
    try {
      const t = ctx.currentTime;
      const n = Math.floor(dur * ctx.sampleRate);
      const buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) { d[i] = (Math.random() * 2 - 1) * (1 - i / n); }
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = filterType || 'bandpass'; f.frequency.value = filterFreq || 1200; f.Q.value = 0.9;
      const g = ctx.createGain(); g.gain.value = vol || 0.3;
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(master!);
      src.start(t); src.stop(t + dur + 0.02);
    } catch { /* ignore */ }
  }

  // --- Named SFX ---
  function gnaw(pitch: number): void { noise(0.05, 0.18, 800 + pitch * 120, 'bandpass'); }
  function timber(): void { noise(0.18, 0.3, 500, 'lowpass'); tone(90, 0.22, 'sawtooth', 0.18); }
  function splash(): void { noise(0.16, 0.16, 1600, 'bandpass'); }
  function chnk(): void { if (Math.random() < 0.7) noise(0.04, 0.12, 2200, 'bandpass'); }
  function earn(combo: number): void { const base = 520 + Math.min(combo, 24) * 26; tone(base, 0.12, 'triangle', 0.16); }
  function buy(): void { tone(440, 0.08, 'square', 0.16); setTimeout(() => tone(660, 0.12, 'square', 0.16), 60); }
  function unlock(): void { const seq = [523, 659, 784, 1047]; seq.forEach((f, i) => setTimeout(() => tone(f, 0.16, 'triangle', 0.2), i * 70)); }
  function milestone(): void { const seq = [659, 784, 988, 1319, 1568]; seq.forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.22), i * 80)); }
  function surge(): void { const seq = [392, 523, 659, 880]; seq.forEach((f, i) => setTimeout(() => tone(f, 0.18, 'sawtooth', 0.16), i * 55)); }
  function spill(): void { tone(300, 0.18, 'sine', 0.12); setTimeout(() => tone(200, 0.2, 'sine', 0.1), 80); }
  function prestige(): void { const seq = [262, 330, 392, 523, 659, 784, 1047]; seq.forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.22), i * 90)); }

  // Gentle ambient water drone (toggleable "music").
  function startDrone(): void {
    if (!ready || droneNodes || !ctx || !musicGain) return;
    try {
      droneNodes = [];
      [55, 82.4, 110].forEach((f, i) => {
        const o = ctx!.createOscillator(), g = ctx!.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.value = 0.06 / (i + 1);
        const lfo = ctx!.createOscillator(), lg = ctx!.createGain();
        lfo.frequency.value = 0.07 + i * 0.03; lg.gain.value = 0.02;
        lfo.connect(lg); lg.connect(g.gain);
        o.connect(g); g.connect(musicGain!);
        o.start(); lfo.start();
        droneNodes!.push(o, lfo);
      });
    } catch { /* ignore */ }
  }
  function stopDrone(): void {
    if (!droneNodes) return;
    try { droneNodes.forEach(n => { try { (n as OscillatorNode).stop(); n.disconnect(); } catch { /* ignore */ } }); } catch { /* ignore */ }
    droneNodes = null;
  }
  return {
    init, resume, setEnabled, setMusic, frame,
    gnaw, timber, splash, chnk, earn, buy, unlock, milestone, surge, spill, prestige,
    get ready() { return ready; },
  };
})();
