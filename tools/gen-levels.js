// Erzeugt js/levels.js: für jedes Level ein geprüfter Seed.  node tools/gen-levels.js [anzahl]
const TG = require('../js/core.js'); const fs = require('fs'); const path = require('path');
const N = +process.argv[2] || 120; const out = [];
for (let n = 1; n <= N; n++) {
  const b = TG.findSeed(n, { runs: 60 });
  const lv = TG.generate(TG.levelParams(n), b.seed); const rt = TG.rate(lv, 60);
  out.push(b.seed);
  console.log(`L${n} seed ${b.seed} greedy ${(b.g * 100).toFixed(0)}% casual ${(rt.casual * 100).toFixed(0)}% random ${(rt.random * 100).toFixed(0)}% züge ${b.moves} band ${TG.band(n)}`);
}
fs.writeFileSync(path.join(__dirname, '../js/levels.js'), '/* automatisch erzeugt von tools/gen-levels.js – geprüfte Seeds */\n(function(r){r.TG_SEEDS=' + JSON.stringify(out) + ';})(typeof self!=="undefined"?self:this);\n');
