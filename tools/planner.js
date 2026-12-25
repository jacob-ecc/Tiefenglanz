// Simulierter Spieler, der vorausplant, aber nur kennt, was zu sehen ist (Laternenschein und Dämmerlicht).
// Dient als Fairness-Prüfung: Gewinnt er einen Schacht verlässlich, entscheidet dort Überlegung und nicht Glück.
const C = require('../js/core.js');

function litCount(s, c) { let n = 0; for (let x = 0; x < C.W; x++) { const col = s.cols[x]; for (let i = 0; i < col.length; i++) { if (!C.isLit(s, C.rowOf(s, x, i))) break; if (col[i] === c) n++; } } return n; }
function score(s, m, r) {
  const cart = s.carts.find(k => k.c === m.c);
  if (cart) return 100 + m.size + (cart.n + m.size >= s.C ? 40 : 0);
  if (C.pickEmpty(s.carts) >= 0) return 40 + litCount(s, m.c) * 3 + s.abl.filter(a => a === m.c).length * 6 + (m.k === 'a' ? 4 : 0);
  return 10 - m.size * 2 + r() * 0.5;
}
function greedy(s, ms, r) { let best = -1e9, m; for (const q of ms) { const sc = score(s, q, r) + r() * 2; if (sc > best) { best = sc; m = q; } } return m; }
/* Eine mögliche Welt: Alles Unsichtbare (Dunkel, ungeöffnete Geoden) wird durchgemischt. */
function mask(s, r) {
  const c = C.cloneState(s); const cells = []; const vis = C.visTo(c);
  for (let x = 0; x < C.W; x++) {
    const col = c.cols[x];
    for (let i = 0; i < col.length; i++) {
      const row = C.rowOf(c, x, i), t = col[i];
      if (C.isLit(c, row)) continue;
      if (row < vis && !C.isGeode(t)) continue;
      if (C.isGem(t) || C.isGeode(t)) cells.push([x, i]);
    }
  }
  const cols = cells.map(([x, i]) => { const t = c.cols[x][i]; return C.isGeode(t) ? t - C.GEODE : t; });
  for (let k = cols.length - 1; k > 0; k--) { const j = (r() * (k + 1)) | 0; const t = cols[k]; cols[k] = cols[j]; cols[j] = t; }
  cells.forEach(([x, i], k) => { c.cols[x][i] = C.isGeode(c.cols[x][i]) ? cols[k] + C.GEODE : cols[k]; });
  return c;
}
function rollout(s, r, H) {
  for (let k = 0; k < H; k++) {
    C.autoFree(s); if (C.isWon(s)) return 2;
    const ms = C.validMoves(s); if (!ms.length) return 0;
    C.applyMove(s, greedy(s, ms, r));
  }
  C.autoFree(s); if (C.isWon(s)) return 2; if (!C.validMoves(s).length) return 0;
  return 1 + 0.3 * (s.A - s.abl.length) / s.A;
}
function pick(s, ms, r, H, D) {
  if (ms.length === 1) return ms[0];
  const worlds = []; for (let d = 0; d < D; d++) worlds.push(mask(s, r));
  let best = -1e9, m = null;
  for (const q of ms) {
    let tot = 0;
    for (const wd of worlds) { const c = C.cloneState(wd); C.applyMove(c, q); tot += rollout(c, r, H); }
    tot = tot / D + score(s, q, r) * 0.0005;
    if (tot > best) { best = tot; m = q; }
  }
  return m;
}
/* Ein Durchgang. mode: 'plan' oder 'greedy'. helpers: so oft dürfen Dynamit und Goldlore je retten. */
function play(level, mode, seed, opts) {
  opts = opts || {}; const H = opts.H || 12, D = opts.D || 4;
  const r = C.rng(seed); const s = C.newState(level); let dyn = opts.helpers || 0, cart = opts.helpers || 0, used = 0;
  for (let step = 0; step < 4000; step++) {
    C.autoFree(s);
    if (C.isWon(s)) return { won: true, used, depth: 1 };
    const ms = C.validMoves(s);
    if (!ms.length) {
      if (dyn && s.abl.length) { C.useDynamite(s); C.normalize(s, null); dyn--; used++; continue; }
      if (cart && C.useJoker(s)) { cart--; used++; continue; }
      return { won: false, used, depth: Math.min(1, s.top / s.R) };
    }
    C.applyMove(s, mode === 'plan' ? pick(s, ms, r, H, D) : greedy(s, ms, r));
  }
  return { won: false, used, depth: 0 };
}
/* Gewinnquote des planenden Spielers; bricht ab, sobald "need" Siege nicht mehr erreichbar sind. */
function planRate(level, runs, need, opts) {
  let won = 0;
  for (let i = 0; i < runs; i++) {
    if (play(level, 'plan', 700 + i, opts).won) won++;
    if (need && won + (runs - 1 - i) < need) return won / runs;
  }
  return won / runs;
}
module.exports = { play, planRate };
