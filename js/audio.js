/* Tiefenglanz – Klang. Alles wird live erzeugt (Web Audio), keine Sounddateien. */
(function (root) {
  'use strict';
  let ac = null, master, sfx, mus, wetIn;
  const on = { sfx: true, music: true };
  let musTimer = null, padNodes = [], chord = 0, started = false;
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
  const hz = semi => 261.63 * Math.pow(2, semi / 12);

  function init() {
    if (ac) { if (ac.state !== 'running') ac.resume(); return; }
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = 0.9;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ac.destination);
    sfx = ac.createGain(); sfx.gain.value = on.sfx ? 0.8 : 0; sfx.connect(master);
    mus = ac.createGain(); mus.gain.value = on.music ? 0.55 : 0; mus.connect(master);
    // Höhlenhall: zwei Echos mit Rückkopplung
    wetIn = ac.createGain(); wetIn.gain.value = 1;
    const mk = (time, fb) => {
      const d = ac.createDelay(1.2); d.delayTime.value = time; const g = ac.createGain(); g.gain.value = fb;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
      wetIn.connect(d); d.connect(lp); lp.connect(g); g.connect(d);
      const out = ac.createGain(); out.gain.value = 0.34; lp.connect(out); out.connect(master);
    };
    mk(0.31, 0.38); mk(0.47, 0.3);
    if (ac.state !== 'running') ac.resume();
    startMusic();
  }
  function env(g, t, a, d, v) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  function tone(o) {
    if (!ac) return;
    const t = ac.currentTime + (o.t || 0);
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || o.d || 0.2));
    env(g, t, o.a || 0.004, o.d || 0.2, o.v || 0.2);
    osc.connect(g); g.connect(o.bus || sfx);
    if (o.wet) { const w = ac.createGain(); w.gain.value = o.wet; g.connect(w); w.connect(wetIn); }
    osc.start(t); osc.stop(t + (o.a || 0.004) + (o.d || 0.2) + 0.05);
  }
  let nbuf = null;
  function noise(o) {
    if (!ac) return;
    if (!nbuf) { nbuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const t = ac.currentTime + (o.t || 0);
    const src = ac.createBufferSource(); src.buffer = nbuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f || 800, t); f.Q.value = o.q || 0.7;
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.d);
    const g = ac.createGain(); env(g, t, o.a || 0.003, o.d || 0.1, o.v || 0.2);
    src.connect(f); f.connect(g); g.connect(sfx);
    if (o.wet) { const w = ac.createGain(); w.gain.value = o.wet; g.connect(w); w.connect(wetIn); }
    src.start(t, Math.random() * 0.5); src.stop(t + (o.a || 0.003) + (o.d || 0.1) + 0.05);
  }
  // Glöckchen: Grundton + zwei Obertöne
  function bell(f, v, t, d, wet) {
    tone({ f, v, t, d: d || 0.35, wet: wet == null ? 0.35 : wet });
    tone({ f: f * 2.76, v: v * 0.28, t, d: (d || 0.35) * 0.5, type: 'sine' });
    tone({ f: f * 2, v: v * 0.2, t, d: (d || 0.35) * 0.7, type: 'triangle' });
  }

  const S = {
    init, on,
    set(kind, val) { on[kind] = val; if (!ac) return; const g = kind === 'sfx' ? sfx : mus; g.gain.setTargetAtTime(val ? (kind === 'sfx' ? 0.8 : 0.55) : 0, ac.currentTime, 0.05); },
    pop(i) { noise({ f: 2600, type: 'bandpass', q: 1.2, d: 0.04, v: 0.16 }); tone({ f: 190 + (i % 5) * 22, to: 90, d: 0.07, v: 0.16, type: 'triangle' }); },
    clink(n) { bell(hz(12 + PENTA[Math.min(PENTA.length - 1, Math.max(0, n - 1))]), 0.17, 0, 0.3); },
    ablage() { tone({ f: 330, to: 220, d: 0.12, v: 0.14, type: 'triangle', wet: 0.2 }); noise({ f: 900, d: 0.05, v: 0.08 }); },
    thud(v) { noise({ f: 240, to: 70, d: 0.13, v: (v || 1) * 0.3 }); tone({ f: 82, to: 48, d: 0.14, v: (v || 1) * 0.22 }); },
    crumble() { for (let i = 0; i < 4; i++) noise({ t: i * 0.035, f: 700 + Math.random() * 900, type: 'bandpass', q: 0.8, d: 0.09, v: 0.16, wet: 0.2 }); },
    crack() { noise({ f: 3200, type: 'highpass', d: 0.05, v: 0.2 }); for (let i = 0; i < 5; i++) tone({ t: 0.03 + i * 0.04, f: 1800 + Math.random() * 2200, d: 0.16, v: 0.06, wet: 0.5 }); },
    tok() { tone({ f: 150, to: 110, d: 0.06, v: 0.2, type: 'square' }); noise({ f: 500, d: 0.04, v: 0.1 }); },
    nope() { tone({ f: 196, d: 0.11, v: 0.16, type: 'triangle' }); tone({ t: 0.1, f: 155.6, d: 0.16, v: 0.16, type: 'triangle' }); },
    cartFull() {
      [0, 4, 7, 12, 16].forEach((s, i) => bell(hz(12 + s), 0.16, i * 0.06, 0.5, 0.5));
      for (let i = 0; i < 9; i++) noise({ t: 0.18 + i * 0.055, f: 320 + (i % 2) * 140, d: 0.045, v: 0.1 - i * 0.008 });
    },
    newCart() { [7, 12, 16, 19, 24].forEach((s, i) => bell(hz(s), 0.17, i * 0.09, 0.6, 0.5)); },
    chest() { [0, 4, 7, 11, 14, 19].forEach((s, i) => bell(hz(12 + s), 0.13, i * 0.05, 0.5, 0.6)); },
    boom() { noise({ f: 900, to: 50, d: 0.6, v: 0.5, wet: 0.5 }); tone({ f: 110, to: 32, d: 0.5, v: 0.4 }); },
    whoosh() { noise({ f: 300, to: 2400, type: 'bandpass', q: 1.5, d: 0.3, v: 0.16, wet: 0.3 }); },
    eye() { [24, 19, 16, 12, 7].forEach((s, i) => tone({ t: i * 0.07, f: hz(s), d: 0.5, v: 0.09, wet: 0.7 })); },
    ui() { tone({ f: 660, d: 0.05, v: 0.1, type: 'triangle' }); },
    stuck() { [9, 7, 4, 0].forEach((s, i) => tone({ t: i * 0.16, f: hz(s), d: 0.5, v: 0.13, type: 'triangle', wet: 0.5 })); },
    win() {
      [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((s, i) => bell(hz(12 + s), 0.17, i * 0.1, 0.7, 0.6));
      [0, 7, 16].forEach(s => tone({ t: 0.95, f: hz(s), d: 1.6, v: 0.1, type: 'triangle', wet: 0.6 }));
    },
    tick(i) { tone({ f: hz(24 + PENTA[i % 5]), d: 0.05, v: 0.05 }); },
    meow(low) {
      if (!ac) return;
      const t = ac.currentTime, base = low ? 430 : 560;
      const osc = ac.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base, t); osc.frequency.linearRampToValueAtTime(base * 1.45, t + 0.12); osc.frequency.linearRampToValueAtTime(base * 0.85, t + 0.42);
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3.5;
      f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(2100, t + 0.14); f.frequency.linearRampToValueAtTime(1100, t + 0.42);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + 0.06); g.gain.linearRampToValueAtTime(0.14, t + 0.25); g.gain.linearRampToValueAtTime(0.0001, t + 0.45);
      osc.connect(f); f.connect(g); g.connect(sfx); const w = ac.createGain(); w.gain.value = 0.3; g.connect(w); w.connect(wetIn);
      osc.start(t); osc.stop(t + 0.5);
    },
    purr() { for (let i = 0; i < 22; i++) noise({ t: i * 0.042, f: 170, d: 0.03, v: 0.2 }); }
  };

  /* ---------- Hintergrundmusik: langsame, zufällige Kalimba über einem ruhigen Bordun ---------- */
  const CHORDS = [[-12, -5, 4], [-15, -8, 0], [-19, -12, -3], [-17, -10, 2]];   // C, Am, F, G (um c' herum)
  function pad() {
    if (!ac) return;
    const t = ac.currentTime;
    padNodes.forEach(n => { n.g.gain.setTargetAtTime(0.0001, t, 2.2); n.o.stop(t + 9); });
    padNodes = [];
    CHORDS[chord % CHORDS.length].forEach((s, i) => {
      const o = ac.createOscillator(), g = ac.createGain(); o.type = i === 2 ? 'triangle' : 'sine';
      o.frequency.value = hz(s) * (1 + (i - 1) * 0.0025);
      g.gain.setValueAtTime(0.0001, t); g.gain.setTargetAtTime(i === 2 ? 0.035 : 0.075, t, 2.5);
      o.connect(g); g.connect(mus); o.start(t); padNodes.push({ o, g });
    });
    chord++;
  }
  function note() {
    if (!ac || ac.state !== 'running') return;
    const c = CHORDS[(chord + CHORDS.length - 1) % CHORDS.length];
    const r = Math.random();
    if (r < 0.78) {
      const pool = r < 0.4 ? c.map(s => s + 12) : PENTA.slice(0, 8);
      const s = pool[(Math.random() * pool.length) | 0] + (Math.random() < 0.3 ? 12 : 0);
      const v = 0.05 + Math.random() * 0.05;
      tone({ f: hz(s), d: 1.5, v, bus: mus, wet: 0.9 }); tone({ f: hz(s) * 3, d: 0.25, v: v * 0.25, bus: mus });
      if (Math.random() < 0.25) tone({ t: 0.22, f: hz(s + (Math.random() < 0.5 ? 7 : 4)), d: 1.2, v: v * 0.7, bus: mus, wet: 0.9 });
    } else if (r < 0.9) {
      // Wassertropfen
      tone({ f: 1500 + Math.random() * 900, to: 700, glide: 0.06, d: 0.09, v: 0.035, bus: mus, wet: 1.2 });
    }
  }
  function startMusic() {
    if (started) return; started = true;
    pad(); let k = 0;
    musTimer = setInterval(() => { if (!ac || ac.state !== 'running') return; k++; if (k % 13 === 0) pad(); if (k % 2 === 0 || Math.random() < 0.35) note(); }, 620);
  }
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else ac.resume(); });
  void musTimer;
  root.SND = S;
})(window);
