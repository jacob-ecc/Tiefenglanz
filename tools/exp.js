// Parameter-Experimente: node tools/exp.js
const TG = require('../js/core.js');
function test(name, over, seeds=8){
  const P = Object.assign(TG.levelParams(over.n||20), over);
  P.intro=[];const base=over.base||4;for(let c=0;c<P.K;c++){ if(c<base)P.intro.push(0); else P.intro.push(Math.floor(P.R*(0.18+0.52*(c-base)/Math.max(1,P.K-base))));}
  P.cartRows=P.carts.map(fr=>Math.floor(fr*P.R));
  let g=0,c=0,r=0,ok=0,to=0,tot=0,mv=0,nodes=0;
  for(let sd=1;sd<=seeds;sd++){const lv=TG.generate(P,sd);if(!lv)continue;tot++;const sol=TG.solve(lv,30000);if(sol.ok){ok++;mv+=sol.path.length;nodes+=sol.nodes}if(sol.timeout)to++;const rt=TG.rate(lv,30);g+=rt.greedy;c+=rt.casual;r+=rt.random;}
  console.log(name.padEnd(46),`lösbar ${ok}/${tot} to${to} züge~${(mv/Math.max(1,ok)).toFixed(0)} nodes~${(nodes/Math.max(1,ok)).toFixed(0)} | greedy ${(g/tot*100).toFixed(0)} casual ${(c/tot*100).toFixed(0)} random ${(r/tot*100).toFixed(0)}`);
}
module.exports=test;
if(require.main===module){
  const b={n:20,R:30,K:6,C:6,A:5,carts:[0,0,0,0.2],wave:0,cluster:0.45};
  test('basis',b);
  test('3 loren',{...b,carts:[0,0,0]});
  test('3 loren A4',{...b,carts:[0,0,0],A:4});
  test('3 loren A3',{...b,carts:[0,0,0],A:3});
  test('3 loren A4 C8',{...b,carts:[0,0,0],A:4,C:8});
  test('3 loren A4 wave1',{...b,carts:[0,0,0],A:4,wave:1});
  test('3 loren A4 wave1.3 C8',{...b,carts:[0,0,0],A:4,wave:1.3,C:8});
  test('4 loren A4 wave1.3 C8 K7',{...b,K:7,A:4,wave:1.3,C:8});
  test('4 loren A3 wave1.3 C8 K7',{...b,K:7,A:3,wave:1.3,C:8});
  test('4 loren A4 wave1.3 C8 K8',{...b,K:8,A:4,wave:1.3,C:8});
  test('3 loren A4 wave1.3 C6 K5',{...b,K:5,carts:[0,0,0],A:4,wave:1.3,C:6});
  test('3 loren A4 wave1 C6 K5 L4',{...b,K:5,carts:[0,0,0],A:4,wave:1,C:6,L:4});
  test('3 loren A4 wave1 C6 K6 L4',{...b,K:6,carts:[0,0,0],A:4,wave:1,C:6,L:4});
  test('3 loren A4 wave1 C6 K6 L3',{...b,K:6,carts:[0,0,0],A:4,wave:1,C:6,L:3});
}
