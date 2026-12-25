// Erzeugt js/levels.js: für jeden Schacht ein geprüfter Seed.   node tools/gen-levels.js [anzahl]
// Ein Seed wird nur genommen, wenn der Schacht
//   1. beweisbar lösbar ist (Solver),
//   2. für unüberlegtes Spiel im Schwierigkeitsband liegt (man kann ihn wirklich verlieren) und
//   3. ab Schacht 4 von einem vorausplanenden Spieler verlässlich gewonnen wird (fair: Überlegung entscheidet).
// Bisherige Seeds bleiben erhalten, wenn sie alle drei Punkte erfüllen.
const TG = require('../js/core.js'); const PL = require('./planner.js');
const fs = require('fs'); const path = require('path'); const os = require('os'); const cp = require('child_process');
const OUT = path.join(__dirname, '../js/levels.js');
const RUNS = 60, PRUNS = 12, PNEED = 10, MAXPLAN = 14;

function oldSeeds() { try { const w = {}; new Function('self', fs.readFileSync(OUT, 'utf8')).call(w, w); return w.TG_SEEDS || []; } catch (e) { return []; } }
function choose(n, old) {
  const P = TG.levelParams(n), [lo, hi] = TG.band(n), mid = (lo + hi) / 2;
  const cand = []; if (old != null) cand.push(old);
  for (let k = 0; k < 400; k++) if (n * 1000 + k !== old) cand.push(n * 1000 + k);
  let fallback = null, bestPlan = null, planned = 0;
  for (const seed of cand) {
    const lv = TG.generate(P, seed); if (!lv) continue;
    const sol = TG.solve(lv, 30000); if (!sol.ok) continue;
    let g = 0; for (let i = 0; i < RUNS; i++) if (TG.playBot(lv, 'greedy', 1000 + i).won) g++;
    g /= RUNS;
    const res = { n, seed, g, p: null, moves: sol.path.length, kept: seed === old };
    if (g < lo || g > hi) { if (!fallback || Math.abs(g - mid) < Math.abs(fallback.g - mid)) fallback = res; continue; }
    if (n < 4) return res;
    res.p = PL.planRate(lv, PRUNS, PNEED); planned++;
    if (res.p >= PNEED / PRUNS) return res;
    if (!bestPlan || res.p > bestPlan.p) bestPlan = res;
    if (planned >= MAXPLAN) break;
  }
  const r = bestPlan || fallback; r.weak = true; return r;
}

if (process.argv[2] === '--part') {
  const old = oldSeeds();
  for (const n of process.argv[3].split(',').map(Number)) process.send(choose(n, old[n - 1]));
  process.exit(0);
} else {
  const N = +process.argv[2] || 200; const W = Math.max(1, Math.min(os.cpus().length - 1, 12));
  const parts = []; for (let i = 0; i < W; i++) parts.push([]);
  for (let n = N; n >= 1; n--) parts[(N - n) % W].push(n);
  const res = []; let open = 0; const t0 = Date.now();
  for (const p of parts) {
    if (!p.length) continue; open++;
    const ch = cp.fork(__filename, ['--part', p.join(',')]);
    ch.on('message', r => {
      res[r.n - 1] = r;
      console.log(`Schacht ${r.n}: seed ${r.seed}${r.kept ? ' (behalten)' : ''} unüberlegt ${(r.g * 100).toFixed(0)}% planend ${r.p == null ? '-' : (r.p * 100).toFixed(0) + '%'} züge ${r.moves}${r.weak ? '  << bestes Gefundenes, Ziel verfehlt' : ''}  [${((Date.now() - t0) / 1000).toFixed(0)}s]`);
    });
    ch.on('exit', code => {
      if (code) { console.error('Teilprozess abgebrochen, levels.js bleibt unverändert'); process.exit(1); }
      if (--open) return;
      for (let n = 1; n <= N; n++) if (!res[n - 1]) { console.error('Schacht ' + n + ' fehlt, levels.js bleibt unverändert'); process.exit(1); }
      fs.writeFileSync(OUT, '/* automatisch erzeugt von tools/gen-levels.js – geprüfte Seeds */\n(function(r){r.TG_SEEDS=' + JSON.stringify(res.map(r => r.seed)) + ';})(typeof self!=="undefined"?self:this);\n');
      const kept = res.filter(r => r.kept).length, weak = res.filter(r => r.weak).map(r => r.n);
      console.log(`FERTIG: ${N} Schächte, ${kept} Seeds behalten, ${N - kept} neu. Ziel verfehlt bei: ${weak.length ? weak.join(', ') : 'keinem'}. Dauer ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    });
  }
}
