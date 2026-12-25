// Misst Lösbarkeit und Schwierigkeit: node tools/sim.js [vonLevel] [bisLevel] [seedsProLevel]
const TG = require('../js/core.js');
const a = +process.argv[2] || 1, b = +process.argv[3] || 12, per = +process.argv[4] || 6;
for (let n = a; n <= b; n++) {
  const P = TG.levelParams(n);
  let line = `L${String(n).padStart(2)} R${P.R} K${P.K} C${P.C} A${P.A} carts${P.carts.length} | `;
  let agg = { g: 0, c: 0, r: 0, ok: 0, tot: 0, mv: 0, to: 0 };
  for (let sd = 1; sd <= per; sd++) {
    const lv = TG.generate(P, sd);
    if (!lv) { line += 'x '; continue; }
    const t0 = Date.now();
    const sol = TG.solve(lv, 30000);
    const rt = TG.rate(lv, 40);
    agg.tot++; if (sol.ok) { agg.ok++; agg.mv += sol.path.length; } if (sol.timeout) agg.to++;
    agg.g += rt.greedy; agg.c += rt.casual; agg.r += rt.random;
    line += `${sol.ok ? 'S' : sol.timeout ? 'T' : 'U'}${(rt.greedy * 100).toFixed(0)}/${(rt.casual * 100).toFixed(0)}/${(rt.random * 100).toFixed(0)}(${Date.now() - t0}ms) `;
  }
  console.log(line);
  console.log(`     => lösbar ${agg.ok}/${agg.tot} (timeout ${agg.to}), Züge ~${(agg.mv / Math.max(1, agg.ok)).toFixed(0)}, greedy ${(agg.g / agg.tot * 100).toFixed(0)}% casual ${(agg.c / agg.tot * 100).toFixed(0)}% random ${(agg.r / agg.tot * 100).toFixed(0)}%`);
}
