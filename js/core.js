/* Tiefenglanz – Spiellogik (läuft im Browser und in Node)
   Regeln, Level-Generator, Solver und simulierte Spieler. Keine Grafik hier. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 7;
  const ROCK = 20, GRANITE = 21, GEODE = 30, CHEST = 40;
  const isGem = t => t >= 0 && t < 10;
  const isRock = t => t === ROCK || t === GRANITE;
  const isGeode = t => t >= GEODE && t < GEODE + 10;
  const isChest = t => t >= CHEST;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Level-Parameter: wächst mit der Levelnummer ---------- */
  // [abLevel, R, K, C, A, L, Loren-Freischaltung (Anteil der Tiefe), wave, cluster, rock, granite, geode]
  const TIERS = [
    [1, 12, 3, 4, 4, 5, [0, 0, 0], 0, 0.50, 0, 0, 0],
    [2, 16, 4, 5, 5, 5, [0, 0, 0], 0, 0.50, 0, 0, 0],
    [3, 20, 4, 5, 5, 5, [0, 0, 0], 0.3, 0.48, 0.06, 0, 0],
    [4, 22, 5, 5, 5, 5, [0, 0, 0], 0.5, 0.46, 0.06, 0, 0],
    [5, 24, 5, 6, 5, 5, [0, 0, 0], 0.7, 0.46, 0.07, 0, 0],
    [6, 26, 5, 6, 4, 5, [0, 0, 0], 0.9, 0.45, 0.07, 0, 0.05],
    [7, 27, 6, 6, 5, 5, [0, 0, 0, 0.42], 0.9, 0.45, 0.07, 0.25, 0.05],
    [9, 29, 6, 6, 4, 5, [0, 0, 0, 0.48], 1.0, 0.44, 0.08, 0.3, 0.06],
    [12, 31, 6, 7, 4, 5, [0, 0, 0, 0.5], 1.1, 0.44, 0.08, 0.3, 0.06],
    [16, 34, 7, 7, 4, 5, [0, 0, 0, 0.36], 1.1, 0.43, 0.09, 0.3, 0.07],
    [21, 37, 7, 8, 4, 5, [0, 0, 0, 0.34], 1.2, 0.42, 0.09, 0.35, 0.07],
    [27, 40, 7, 8, 4, 4, [0, 0, 0, 0.30], 1.2, 0.42, 0.10, 0.35, 0.08],
    [34, 43, 8, 8, 4, 5, [0, 0, 0, 0.26, 0.62], 1.25, 0.41, 0.10, 0.35, 0.08],
    [42, 46, 8, 8, 4, 4, [0, 0, 0, 0.24, 0.58], 1.3, 0.40, 0.11, 0.4, 0.09],
    [52, 48, 8, 9, 4, 4, [0, 0, 0, 0.22, 0.55], 1.3, 0.40, 0.11, 0.4, 0.09]
  ];
  function levelParams(n) {
    let T = TIERS[0];
    for (const t of TIERS) if (n >= t[0]) T = t;
    const P = { n, R: T[1], K: T[2], C: T[3], A: T[4], L: T[5], carts: T[6].slice(), wave: T[7], cluster: T[8], rock: T[9], granite: T[10], geode: T[11] };
    P.V = 2;                       // Dämmerlicht: so viele Reihen unter dem Laternenschein sind schon zu erkennen
    P.rockFrom = n < 4 ? 5 : 3;
    P.chests = n < 3 ? [] : (P.R >= 29 ? [0.3, 0.72] : [0.55]);
    // Farben kommen nach und nach in die Tiefe hinzu
    P.intro = [];
    const base = Math.min(P.K, n < 4 ? 3 : 4);
    for (let c = 0; c < P.K; c++) {
      if (c < base) P.intro.push(0);
      else P.intro.push(Math.floor(P.R * (0.16 + 0.5 * (c - base) / Math.max(1, P.K - base))));
    }
    P.cartRows = P.carts.map(fr => Math.floor(fr * P.R));
    return P;
  }
  /* Zielband: Gewinnquote eines simulierten Spielers, der nur das Sichtbare kennt */
  function band(n) {
    if (n <= 1) return [1, 1];
    if (n <= 3) return [0.9, 1];
    if (n <= 6) return [0.75, 0.95];
    if (n <= 11) return [0.6, 0.82];
    if (n <= 20) return [0.45, 0.68];
    if (n <= 33) return [0.33, 0.55];
    // danach Sägezahn: jedes 5. Level ist eine Verschnaufpause
    return n % 5 === 0 ? [0.5, 0.7] : [0.22, 0.42];
  }
  /* Sucht einen Seed: beweisbar lösbar (Solver) und im Schwierigkeitsband (simulierte Spieler). */
  function findSeed(n, opts) {
    opts = opts || {};
    const P = levelParams(n); const [lo, hi] = band(n);
    const runs = opts.runs || 40, maxTry = opts.maxTry || 400;
    let best = null;
    for (let k = 0; k < maxTry; k++) {
      const seed = n * 1000 + k + (opts.salt || 0);
      const lv = generate(P, seed); if (!lv) continue;
      const sol = solve(lv, opts.budget || 30000); if (!sol.ok) continue;
      let g = 0; for (let i = 0; i < runs; i++) if (playBot(lv, 'greedy', 1000 + i).won) g++;
      g /= runs;
      const mid = (lo + hi) / 2, d = Math.abs(g - mid);
      if (!best || d < best.d) best = { seed, g, d, moves: sol.path.length };
      if (g >= lo && g <= hi) break;
    }
    return best;
  }

  /* ---------- Generator ---------- */
  function generate(P, seed) {
    const r = rng(seed * 7919 + P.n * 104729 + 17);
    const R = P.R, C = P.C, K = P.K;
    const g = [];
    // Farb-Wellen: jede Farbe hat Tiefen, in denen sie reichlich vorkommt, und Durststrecken
    const wav = [];
    for (let c = 0; c < K; c++) wav.push({ per: 9 + r() * 9, ph: r() });
    const amp = P.wave || 0;
    for (let y = 0; y < R; y++) {
      const row = new Array(W).fill(-1);
      let rocks = 0;
      const active = [];
      for (let c = 0; c < K; c++) if (P.intro[c] <= y) active.push(c);
      for (let x = 0; x < W; x++) {
        const up = y > 0 ? g[y - 1][x] : -1, up2 = y > 1 ? g[y - 2][x] : -1;
        if (y >= P.rockFrom && rocks < 2 && r() < P.rock && !(isRock(up) && isRock(up2))) {
          row[x] = r() < P.granite ? GRANITE : ROCK; rocks++; continue;
        }
        const nb = [];
        if (x > 0 && isGem(row[x - 1])) nb.push(row[x - 1]);
        if (isGem(up)) nb.push(up);
        if (nb.length && r() < P.cluster) { row[x] = nb[(r() * nb.length) | 0]; continue; }
        // frisch eingeführte Farben etwas häufiger
        let tot = 0; const w = active.map(c => { let v = (y - P.intro[c] < 4 && P.intro[c] > 0) ? 2.4 : Math.max(0.04, 1 + amp * Math.sin(6.2832 * (y / wav[c].per + wav[c].ph))); tot += v; return v; });
        let q = r() * tot, pick = active[0];
        for (let i = 0; i < active.length; i++) { q -= w[i]; if (q <= 0) { pick = active[i]; break; } }
        row[x] = pick;
      }
      g.push(row);
    }
    // Truhen
    const tools = ['dyn', 'undo', 'eye', 'cart'];
    const chestCells = [];
    (P.chests || []).forEach((fr, i) => {
      const y = Math.max(3, Math.min(R - 2, Math.floor(fr * R + (r() * 3 - 1))));
      const x = (r() * W) | 0;
      g[y][x] = CHEST + ((r() * tools.length) | 0);
      chestCells.push([x, y]); void i;
    });
    // Gesamtzahl auf Vielfaches von C bringen (überzählige Steine werden Fels, tief unten)
    const cells = [];
    for (let y = 0; y < R; y++) for (let x = 0; x < W; x++) if (isGem(g[y][x])) cells.push([x, y]);
    let extra = cells.length % C;
    for (let y = R - 1; y >= 0 && extra > 0; y--) {
      const xs = [0, 1, 2, 3, 4, 5, 6].sort(() => r() - 0.5);
      for (const x of xs) { if (extra > 0 && isGem(g[y][x]) && r() < 0.4) { g[y][x] = ROCK; extra--; } }
    }
    // Farbanzahlen je auf Vielfaches von C ausgleichen
    const cnt = new Array(K).fill(0);
    for (let y = 0; y < R; y++) for (let x = 0; x < W; x++) if (isGem(g[y][x])) cnt[g[y][x]]++;
    let guard = 0;
    while (guard++ < 5000) {
      const bad = []; for (let c = 0; c < K; c++) if (cnt[c] % C) bad.push(c);
      if (!bad.length) break;
      const X = bad[(r() * bad.length) | 0];
      let Y = bad[(r() * bad.length) | 0];
      if (Y === X) { if (bad.length < 2) break; continue; }
      // eine Zelle von X in Y umfärben, nur wo Y schon vorkommen darf
      let done = false;
      for (let tries = 0; tries < 60 && !done; tries++) {
        const y = P.intro[Y] + ((r() * (R - P.intro[Y])) | 0), x = (r() * W) | 0;
        if (g[y][x] === X) { g[y][x] = Y; cnt[X]--; cnt[Y]++; done = true; }
      }
    }
    for (let c = 0; c < K; c++) if (cnt[c] % C || cnt[c] === 0) return null;
    // Geoden
    if (P.geode > 0) for (let y = 4; y < R; y++) for (let x = 0; x < W; x++) if (isGem(g[y][x]) && r() < P.geode) g[y][x] += GEODE;
    const cols = [];
    for (let x = 0; x < W; x++) { const col = []; for (let y = 0; y < R; y++) col.push(g[y][x]); cols.push(col); }
    return { P, seed, cols };
  }

  /* ---------- Spielzustand ---------- */
  function newState(level) {
    const P = level.P;
    const s = {
      R: P.R, L: P.L, C: P.C, A: P.A, K: P.K, V: P.V || 0,
      cols: level.cols.map(c => c.slice()),
      ids: null,
      carts: [], cartRows: P.cartRows.slice(), unlocked: 0,
      abl: [], delivered: 0, top: 0, reveal: 0, moves: 0,
      remain: new Array(10).fill(0)
    };
    for (const col of s.cols) for (const t of col) { if (isGem(t)) s.remain[t]++; else if (isGeode(t)) s.remain[t - GEODE]++; }
    normalize(s, null);
    return s;
  }
  function withIds(s) {
    let id = 1; s.ids = s.cols.map(c => c.map(() => id++)); s.nextId = id; return s;
  }
  function cloneState(s) {
    return {
      R: s.R, L: s.L, C: s.C, A: s.A, K: s.K, V: s.V,
      cols: s.cols.map(c => c.slice()),
      ids: s.ids ? s.ids.map(c => c.slice()) : null, nextId: s.nextId,
      carts: s.carts.map(k => ({ c: k.c, n: k.n, j: k.j })), cartRows: s.cartRows, unlocked: s.unlocked,
      abl: s.abl.slice(), delivered: s.delivered, top: s.top, reveal: s.reveal, moves: s.moves,
      remain: s.remain.slice()
    };
  }
  const rowOf = (s, x, i) => s.R - s.cols[x].length + i;
  const idxOf = (s, x, row) => row - (s.R - s.cols[x].length);
  function typeAt(s, x, row) {
    if (x < 0 || x >= W) return -1;
    const i = idxOf(s, x, row); const col = s.cols[x];
    return i >= 0 && i < col.length ? col[i] : -1;
  }
  function computeTop(s) {
    let top = Infinity;
    for (let x = 0; x < W; x++) {
      const col = s.cols[x];
      for (let i = 0; i < col.length; i++) if (!isRock(col[i])) { const rw = s.R - col.length + i; if (rw < top) top = rw; break; }
    }
    return top;
  }
  function gemsLeft(s) {
    for (const col of s.cols) for (const t of col) if (isGem(t) || isGeode(t)) return true;
    return false;
  }
  const isLit = (s, row) => row < s.top + s.L;
  /* bis zu dieser Reihe ist etwas zu erkennen: Laternenschein, Dämmerlicht und Katzenauge */
  const visTo = s => Math.max(s.reveal, s.top + s.L + (s.V || 0));
  const EYE = 6;

  /* Nach jedem Zug: loser Fels über der obersten Ader zerfällt, Loren werden freigeschaltet,
     Loren ohne Nachschub fahren mit Restladung ab. */
  function normalize(s, ev) {
    let top = computeTop(s);
    if (top === Infinity) top = s.R;
    for (let x = 0; x < W; x++) {
      const col = s.cols[x];
      let k = 0;
      while (k < col.length && isRock(col[k]) && s.R - col.length + k < top) k++;
      if (k > 0) {
        if (ev) for (let i = 0; i < k; i++) ev.crumble.push({ x, row: s.R - col.length + i, t: col[i], id: s.ids ? s.ids[x][i] : 0 });
        col.splice(0, k); if (s.ids) s.ids[x].splice(0, k);
      }
    }
    s.top = top;
    while (s.unlocked < s.cartRows.length && s.cartRows[s.unlocked] <= top) {
      s.carts.push({ c: -1, n: 0, j: 0 }); s.unlocked++;
      if (ev) ev.newCart.push(s.carts.length - 1);
    }
    for (let i = s.carts.length - 1; i >= 0; i--) {
      const k = s.carts[i];
      if (k.c >= 0 && s.remain[k.c] <= 0 && s.abl.indexOf(k.c) < 0) {
        s.delivered++;
        if (ev) ev.ops.push({ k: 'full', cart: i, joker: !!k.j, partial: true });
        if (k.j) s.carts.splice(i, 1); else { k.c = -1; k.n = 0; }
      }
    }
  }

  function veinAt(s, x, i) {
    const c = s.cols[x][i];
    if (!isGem(c) || !isLit(s, rowOf(s, x, i))) return null;
    const cells = [[x, i]]; const seen = new Set([x * 100 + i]);
    for (let q = 0; q < cells.length; q++) {
      const [cx, ci] = cells[q]; const row = rowOf(s, cx, ci);
      const nb = [[cx - 1, row], [cx + 1, row], [cx, row - 1], [cx, row + 1]];
      for (const [nx, nr] of nb) {
        if (nx < 0 || nx >= W || !isLit(s, nr)) continue;
        const ni = idxOf(s, nx, nr);
        if (ni < 0 || ni >= s.cols[nx].length || s.cols[nx][ni] !== c) continue;
        const key = nx * 100 + ni; if (seen.has(key)) continue;
        seen.add(key); cells.push([nx, ni]);
      }
    }
    return { c, cells, size: cells.length };
  }
  function veins(s) {
    const out = []; const seen = new Set();
    for (let x = 0; x < W; x++) {
      const col = s.cols[x];
      for (let i = 0; i < col.length; i++) {
        if (!isLit(s, rowOf(s, x, i))) break;
        if (!isGem(col[i]) || seen.has(x * 100 + i)) continue;
        const v = veinAt(s, x, i);
        for (const [cx, ci] of v.cells) seen.add(cx * 100 + ci);
        out.push(v);
      }
    }
    return out;
  }
  function pickEmpty(carts) {
    let j = -1;
    for (let i = 0; i < carts.length; i++) if (carts[i].c < 0) { if (!carts[i].j) return i; if (j < 0) j = i; }
    return j;
  }
  /* Verteilt t Steine der Farbe c auf Loren/Ablage. ops != null => Ereignisse fürs Zeichnen.
     Gibt false zurück, wenn es nicht passt (dann wurde carts/abl evtl. teilverändert -> nur auf Kopien prüfen). */
  function place(s, carts, abl, c, t, ops, src) {
    let ci = carts.findIndex(k => k.c === c);
    let fromAbl = 0;
    if (ci < 0) {
      ci = pickEmpty(carts);
      if (ci >= 0) {
        carts[ci].c = c;
        for (let i = abl.length - 1; i >= 0; i--) if (abl[i] === c) { abl.splice(i, 1); fromAbl++; }
      }
    }
    if (ci < 0) {
      if (abl.length + t > s.A) return false;
      for (let i = 0; i < t; i++) { abl.push(c); if (ops) ops.push({ k: 'abl', from: src }); }
      return true;
    }
    let left = t + fromAbl, sent = 0;
    while (left > 0) {
      const k = carts[ci];
      k.n++; left--; sent++;
      if (ops) ops.push({ k: 'gem', from: sent <= t ? src : 'a', cart: ci, n: k.n });
      if (k.n === s.C) {
        if (ops) ops.push({ k: 'full', cart: ci, joker: !!k.j });
        s._del = (s._del || 0) + 1;
        if (k.j) { carts.splice(ci, 1); ci = -1; } else { k.c = -1; k.n = 0; }
        if (left > 0) {
          if (ci < 0) ci = pickEmpty(carts);
          if (ci >= 0) carts[ci].c = c;
          else {
            if (abl.length + left > s.A) return false;
            while (left > 0) { abl.push(c); left--; if (ops) ops.push({ k: 'abl', from: src }); }
          }
        }
      }
    }
    return true;
  }
  function canPlace(s, c, t) {
    if (s.carts.some(k => k.c === c && !k.j)) return true;          // normale Lore nimmt alles
    const carts = s.carts.map(k => ({ c: k.c, n: k.n, j: k.j })); const abl = s.abl.slice();
    const d = s._del; const ok = place(s, carts, abl, c, t, null, 'v'); s._del = d;
    return ok;
  }
  function newEv() { return { ops: [], removed: [], broke: [], cracked: [], opened: [], crumble: [], newCart: [], c: -1 }; }

  /* Ader abbauen. Gibt Ereignisse zurück oder null, wenn der Zug nicht geht. */
  function mine(s, x, i, wantEv) {
    const v = veinAt(s, x, i);
    if (!v || !canPlace(s, v.c, v.size)) return null;
    const ev = wantEv ? newEv() : null;
    if (ev) ev.c = v.c;
    const kill = new Set(); const hit = new Set();
    for (const [cx, ci] of v.cells) {
      kill.add(cx * 100 + ci);
      if (ev) ev.removed.push({ x: cx, row: rowOf(s, cx, ci), t: v.c, id: s.ids ? s.ids[cx][ci] : 0 });
    }
    for (const [cx, ci] of v.cells) {
      const row = rowOf(s, cx, ci);
      for (const [nx, nr] of [[cx - 1, row], [cx + 1, row], [cx, row - 1], [cx, row + 1]]) {
        if (nx < 0 || nx >= W) continue;
        const ni = idxOf(s, nx, nr); const col = s.cols[nx];
        if (ni < 0 || ni >= col.length) continue;
        const key = nx * 100 + ni; if (hit.has(key) || kill.has(key)) continue;
        const t = col[ni];
        if (t === GRANITE) { hit.add(key); col[ni] = ROCK; if (ev) ev.cracked.push({ x: nx, row: nr, id: s.ids ? s.ids[nx][ni] : 0 }); }
        else if (t === ROCK) { hit.add(key); kill.add(key); if (ev) ev.broke.push({ x: nx, row: nr, id: s.ids ? s.ids[nx][ni] : 0 }); }
        else if (isGeode(t)) { hit.add(key); col[ni] = t - GEODE; if (ev) ev.opened.push({ x: nx, row: nr, t: t - GEODE, id: s.ids ? s.ids[nx][ni] : 0 }); }
      }
    }
    for (let cx = 0; cx < W; cx++) {
      const col = s.cols[cx]; let any = false;
      for (let ci = 0; ci < col.length; ci++) if (kill.has(cx * 100 + ci)) { any = true; break; }
      if (!any) continue;
      const nc = [], ni = [];
      for (let ci = 0; ci < col.length; ci++) if (!kill.has(cx * 100 + ci)) { nc.push(col[ci]); if (s.ids) ni.push(s.ids[cx][ci]); }
      s.cols[cx] = nc; if (s.ids) s.ids[cx] = ni;
    }
    s.remain[v.c] -= v.size;
    s._del = 0;
    place(s, s.carts, s.abl, v.c, v.size, ev ? ev.ops : null, 'v');
    s.remain[v.c] += 0;
    s.delivered += s._del; s._del = 0;
    s.moves++;
    normalize(s, ev);
    return ev || true;
  }
  /* Ablage-Farbe in eine leere Lore laden */
  function ablMove(s, c, wantEv) {
    const n = s.abl.filter(a => a === c).length;
    if (!n || pickEmpty(s.carts) < 0) return null;
    const ev = wantEv ? newEv() : null; if (ev) ev.c = c;
    s._del = 0;
    place(s, s.carts, s.abl, c, 0, ev ? ev.ops : null, 'a');
    s.delivered += s._del; s._del = 0; s.moves++;
    normalize(s, ev);
    return ev || true;
  }
  /* Geode aufknacken (kostet nichts) */
  function crack(s, x, i) {
    const t = s.cols[x][i];
    if (!isGeode(t) || !isLit(s, rowOf(s, x, i))) return false;
    s.cols[x][i] = t - GEODE; return true;
  }
  /* Truhe öffnen (kostet nichts) -> Werkzeug-Index */
  function openChest(s, x, i, wantEv) {
    const t = s.cols[x][i];
    if (!isChest(t) || !isLit(s, rowOf(s, x, i))) return null;
    const ev = newEv(); ev.tool = t - CHEST; ev.chest = { x, row: rowOf(s, x, i), id: s.ids ? s.ids[x][i] : 0 };
    s.cols[x].splice(i, 1); if (s.ids) s.ids[x].splice(i, 1);
    normalize(s, ev); void wantEv;
    return ev;
  }
  function autoFree(s) {
    let again = true;
    while (again) {
      again = false;
      for (let x = 0; x < W && !again; x++) {
        const col = s.cols[x];
        for (let i = 0; i < col.length; i++) {
          if (!isLit(s, rowOf(s, x, i))) break;
          if (isGeode(col[i])) col[i] -= GEODE;
          else if (isChest(col[i])) { col.splice(i, 1); normalize(s, null); again = true; break; }
        }
      }
    }
  }
  function validMoves(s) {
    const out = [];
    for (const v of veins(s)) if (canPlace(s, v.c, v.size)) out.push({ k: 'v', x: v.cells[0][0], i: v.cells[0][1], c: v.c, size: v.size });
    if (s.abl.length && pickEmpty(s.carts) >= 0) {
      const seen = new Set();
      for (const c of s.abl) if (!seen.has(c)) { seen.add(c); out.push({ k: 'a', c, size: s.abl.filter(a => a === c).length }); }
    }
    return out;
  }
  function hasFree(s) {
    for (let x = 0; x < W; x++) { const col = s.cols[x]; for (let i = 0; i < col.length; i++) { if (!isLit(s, rowOf(s, x, i))) break; if (isGeode(col[i]) || isChest(col[i])) return true; } }
    return false;
  }
  const isWon = s => !gemsLeft(s) && s.abl.length === 0;
  function applyMove(s, m) { return m.k === 'v' ? mine(s, m.x, m.i, false) : ablMove(s, m.c, false); }

  /* ---------- Werkzeuge ---------- */
  function useDynamite(s) {
    if (!s.abl.length) return false;
    for (const c of s.abl) s.remain[c]--;
    s.abl.length = 0; return true;
  }
  function useJoker(s) { if (s.carts.some(k => k.j)) return false; s.carts.push({ c: -1, n: 0, j: 1 }); return true; }
  function useEye(s) { const to = s.top + s.L + (s.V || 0) + EYE; if (s.reveal >= to) return false; s.reveal = to; return true; }

  /* ---------- Simulierte Spieler ---------- */
  function litCount(s, c) {
    let n = 0;
    for (let x = 0; x < W; x++) { const col = s.cols[x]; for (let i = 0; i < col.length; i++) { if (!isLit(s, rowOf(s, x, i))) break; if (col[i] === c) n++; } }
    return n;
  }
  function scoreMove(s, m, r, deep) {
    const cart = s.carts.find(k => k.c === m.c);
    if (cart) return 100 + m.size + (cart.n + m.size >= s.C ? 40 : 0);
    if (pickEmpty(s.carts) >= 0) {
      const lc = deep ? deep(m.c) : litCount(s, m.c);
      const inAbl = s.abl.filter(a => a === m.c).length;
      return 40 + lc * 3 + inAbl * 6 + (m.k === 'a' ? 4 : 0);
    }
    return 10 - m.size * 2 + r() * 0.5;
  }
  /* mode: 'random' | 'greedy' (schaut nur auf das Sichtbare) */
  function playBot(level, mode, seed) {
    const r = rng(seed); const s = newState(level);
    for (let step = 0; step < 4000; step++) {
      autoFree(s);
      if (isWon(s)) return { won: true, moves: s.moves, depth: s.top };
      const ms = validMoves(s);
      if (!ms.length) return { won: false, moves: s.moves, depth: s.top };
      let m;
      if (mode === 'random') m = ms[(r() * ms.length) | 0];
      else { let best = -1e9; for (const q of ms) { const sc = scoreMove(s, q, r) + r() * (mode === 'casual' ? 30 : 2); if (sc > best) { best = sc; m = q; } } }
      applyMove(s, m);
    }
    return { won: false, moves: s.moves, depth: s.top };
  }

  /* ---------- Solver: Tiefensuche mit vollem Wissen, beweist Lösbarkeit ---------- */
  function hashState(s) {
    let h1 = 2166136261 | 0, h2 = 5381 | 0;
    const mix = v => { h1 = Math.imul(h1 ^ v, 16777619); h2 = (Math.imul(h2, 33) + v) | 0; };
    for (let x = 0; x < W; x++) { const col = s.cols[x]; mix(200 + col.length); for (let i = 0; i < col.length; i++) mix(col[i] + 1); }
    const ks = s.carts.map(k => (k.c + 1) * 16 + k.n).sort((a, b) => a - b); for (const v of ks) mix(300 + v);
    const ab = s.abl.slice().sort((a, b) => a - b); mix(999); for (const v of ab) mix(v + 400);
    return (h1 >>> 0) * 2097152 + ((h2 >>> 0) & 2097151);
  }
  function solve(level, budget) {
    budget = budget || 40000;
    const r = rng(12345);
    const root = newState(level); autoFree(root);
    const seen = new Set(); let nodes = 0;
    const stack = [{ s: root, ms: null, k: 0, path: null }];
    while (stack.length) {
      const f = stack[stack.length - 1];
      if (f.ms === null) {
        if (isWon(f.s)) { const path = []; for (let q = f; q && q.move; q = q.parent) path.push(q.move); return { ok: true, nodes, path: path.reverse() }; }
        const h = hashState(f.s);
        if (seen.has(h)) { stack.pop(); continue; }
        seen.add(h);
        if (++nodes > budget) return { ok: false, nodes, timeout: true };
        const s = f.s;
        // "tiefer Blick": Steine der Farbe in den nächsten Reihen, auch im Dunkeln
        const deep = c => { let n = 0; const lim = s.top + s.L + 4; for (let x = 0; x < W; x++) { const col = s.cols[x]; for (let i = 0; i < col.length; i++) { if (rowOf(s, x, i) >= lim) break; if (col[i] === c || col[i] === c + GEODE) n++; } } return n; };
        f.ms = validMoves(s).map(m => ({ m, sc: scoreMove(s, m, r, deep) })).sort((a, b) => b.sc - a.sc);
        f.k = 0;
      }
      if (f.k >= f.ms.length) { stack.pop(); continue; }
      const m = f.ms[f.k++].m;
      const ns = cloneState(f.s); applyMove(ns, m); autoFree(ns);
      stack.push({ s: ns, ms: null, k: 0, move: m, parent: f });
    }
    return { ok: false, nodes };
  }

  /* Sucht für ein Level einen Seed, der beweisbar lösbar ist und im Schwierigkeitsband liegt. */
  function rate(level, runs) {
    let g = 0, c = 0, rd = 0;
    for (let i = 0; i < runs; i++) {
      if (playBot(level, 'greedy', 1000 + i).won) g++;
      if (playBot(level, 'casual', 5000 + i).won) c++;
      if (playBot(level, 'random', 9000 + i).won) rd++;
    }
    return { greedy: g / runs, casual: c / runs, random: rd / runs };
  }

  return {
    W, ROCK, GRANITE, GEODE, CHEST, isGem, isRock, isGeode, isChest, rng,
    levelParams, band, findSeed, generate, newState, withIds, cloneState, rowOf, idxOf, typeAt, isLit, visTo, EYE,
    veinAt, veins, canPlace, mine, ablMove, crack, openChest, validMoves, hasFree, isWon, gemsLeft,
    useDynamite, useJoker, useEye, pickEmpty, normalize, newEv, computeTop,
    playBot, solve, rate, autoFree, applyMove
  };
});
