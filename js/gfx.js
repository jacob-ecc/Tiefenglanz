/* Tiefenglanz – Pixel-Art. Alle Sprites entstehen hier im Code (keine Bilddateien nötig). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GFX = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Farben ---------- */
  // je Edelstein: Kontur, dunkel, mittel, hell, Glanz
  const GEMS = [
    { name: 'Rubin', shape: 'oct', pal: ['#4a0620', '#b0123f', '#f5284f', '#ff7a8a', '#ffe1e5'] },
    { name: 'Bernstein', shape: 'drop', pal: ['#5c2600', '#d96a00', '#ffa51f', '#ffd34d', '#fff6c8'] },
    { name: 'Smaragd', shape: 'emerald', pal: ['#04351f', '#0b8f4a', '#1fd66b', '#86f7a0', '#e2ffe6'] },
    { name: 'Aquamarin', shape: 'hex', pal: ['#053a52', '#0a8fb5', '#22d1ee', '#8cf2ff', '#e6fdff'] },
    { name: 'Saphir', shape: 'rhomb', pal: ['#10155c', '#2a3fd6', '#4d7bff', '#9bbaff', '#e2ebff'] },
    { name: 'Amethyst', shape: 'tri', pal: ['#300a5c', '#7a2fd1', '#b05cff', '#d9a8ff', '#f5e8ff'] },
    { name: 'Rosenquarz', shape: 'heart', pal: ['#5c0a42', '#d42a94', '#ff5cc0', '#ffa8e0', '#ffe8f6'] },
    { name: 'Mondstein', shape: 'diamond', pal: ['#2c3a5c', '#7f97c0', '#c5d8f2', '#eef6ff', '#ffffff'] }
  ];

  const POLY = {
    oct: (() => { const p = []; for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; p.push([Math.cos(a) * 7.2, Math.sin(a) * 7.2]); } return p; })(),
    drop: [[0, -7.2], [3.4, -2.6], [5.8, 1.2], [5.4, 4.6], [2.6, 6.9], [-2.6, 6.9], [-5.4, 4.6], [-5.8, 1.2], [-3.4, -2.6]],
    emerald: [[-4.4, -5.9], [4.4, -5.9], [6.9, -3.4], [6.9, 3.4], [4.4, 5.9], [-4.4, 5.9], [-6.9, 3.4], [-6.9, -3.4]],
    hex: [[0, -7.3], [6.3, -3.6], [6.3, 3.6], [0, 7.3], [-6.3, 3.6], [-6.3, -3.6]],
    rhomb: [[0, -7.4], [6.6, 0], [0, 7.4], [-6.6, 0]],
    tri: [[0, -6.9], [7.2, 5.9], [-7.2, 5.9]],
    diamond: [[-4.2, -5.6], [4.2, -5.6], [7.2, -1.6], [0, 7.1], [-7.2, -1.6]]
  };
  function inPoly(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function inHeart(x, y, s) {
    x /= 6.9 * s; y = -(y + 0.6) / (6.6 * s);
    y = y * 1.12 + 0.12;
    const a = x * x + y * y - 0.62;
    return a * a * a - x * x * y * y * y * 1.25 < 0;
  }
  /* Liefert 16x16 Zeichen: . leer, o Kontur, d/m/l/h Töne */
  function gemPixels(shape) {
    const inside = (x, y, s) => shape === 'heart' ? inHeart(x, y, s) : inPoly(POLY[shape].map(q => [q[0] * s, q[1] * s]), x, y);
    const N = 16, m = [];
    for (let py = 0; py < N; py++) { m.push([]); for (let px = 0; px < N; px++) m[py].push(inside(px + 0.5 - 8, py + 0.5 - 8, 1)); }
    const out = [];
    const lx = -0.6, ly = -0.8;
    const poly = POLY[shape];
    for (let py = 0; py < N; py++) {
      let row = '';
      for (let px = 0; px < N; px++) {
        if (!m[py][px]) { row += '.'; continue; }
        const edge = px === 0 || py === 0 || px === N - 1 || py === N - 1 || !m[py][px - 1] || !m[py][px + 1] || !m[py - 1][px] || !m[py + 1][px];
        if (edge) { row += 'o'; continue; }
        const dx = px + 0.5 - 8, dy = py + 0.5 - 8;
        const cy = shape === 'tri' ? 1.6 : shape === 'diamond' ? -0.6 : shape === 'drop' ? 0.9 : 0;
        if (inside(dx * 1.0, (dy - cy) / 0.5 + cy * 0 + (shape === 'tri' ? 1.6 : 0), 1) && inside(dx / 0.5, (dy - cy) / 0.5, 1)) {
          // Tafel
          const d = dx + (dy - cy);
          row += (d <= -1.5 && d >= -3.5) ? 'h' : 'l'; continue;
        }
        let nx, ny;
        if (poly) {
          // Facette = nächstgelegene Kante
          let best = 1e9;
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length];
            const ex = b[0] - a[0], ey = b[1] - a[1], len = Math.hypot(ex, ey);
            const ox = ey / len, oy = -ex / len;       // Außennormale (Punkte im Uhrzeigersinn)
            const dist = Math.abs((dx - a[0]) * ox + (dy - a[1]) * oy);
            if (dist < best) { best = dist; nx = ox; ny = oy; }
          }
          const cxn = nx * dx + ny * dy; if (cxn < 0) { nx = -nx; ny = -ny; }
        } else {
          const a = Math.round(Math.atan2(dy + 1, dx) / (Math.PI / 3)) * (Math.PI / 3); nx = Math.cos(a); ny = Math.sin(a);
        }
        const b = nx * lx + ny * ly;
        row += b > 0.45 ? 'l' : b > -0.3 ? 'm' : 'd';
      }
      out.push(row);
    }
    // Glanzpunkt oben links
    for (let py = 2; py < 7; py++) for (let px = 2; px < 8; px++) {
      if (out[py][px] === 'l' && out[py - 1][px] === 'o') { out[py] = out[py].slice(0, px) + 'h' + out[py].slice(px + 1); py = 99; break; }
    }
    return out;
  }

  /* ---------- handgepixelte Vorlagen ---------- */
  const T = {};
  T.jacob = [
    '................',
    '.....OOOOOO.....',
    '....OHHHHHHO....',
    '...OHHHHHHHHO...',
    '..OHHHHHHHHHHO..',
    '..OHHhhHHHhHHO..',
    '..OHhSSSSSShHO..',
    '..OhSSSSSSSShO..',
    '..OSSESSSSESSO..',
    '..OSSESSSSESSO..',
    '..OsSSSSSSSSsO..',
    '...OSSSssSSSO...',
    '....OOSSSSOO....',
    '...OKKOOOOKKO...',
    '..OKKKKKKKKKKO..',
    '..OKkKKKKKKkKO..',
    '..OKOKKKKKKOKO..',
    '..OSOKKKKKKOSO..',
    '...OOKKKKKKOO...',
    '....OKKOOKKO....',
    '....OKKOOKKO....',
    '...OBBBOOBBBO...'
  ];
  T.jacobPal = { O: '#0d0a18', H: '#ffe07a', h: '#dda233', S: '#ffdcc0', s: '#efb394', E: '#22222e', K: '#2a2a38', k: '#4b4b63', B: '#17171f' };
  T.pick = [
    '..OOOOOOO..',
    '.OMMMMMMMO.',
    'OMMOOWOOMMO',
    'OMO.OWO.OMO',
    'OO..OWO..OO',
    '....OWO....',
    '....OWO....',
    '....OWO....',
    '....OWO....',
    '....OWO....',
    '....OOO....'
  ];
  T.pickPal = { O: '#0d0a18', M: '#cfdcee', W: '#b06f2c' };
  T.cat = [
    '..O.......O.....',
    '.OBO.....OBO....',
    '.OBBO...OBBO....',
    '.OBNBOOOBNBO....',
    '.OBBDBDBDBBO....',
    '.OBBBBBBBBBO....',
    '.OBEEBBBEEBO....',
    '.OBEPBLBEPBO....',
    '.OBBLLNLLBBO....',
    '..OBLLLLLBO.....',
    '..OBBLLLBBOOO...',
    '.OBDBBLBBDBOBO..',
    '.OBBDBLBDBBOBDO.',
    '.OBDBLLLBDBOBBO.',
    '.OBBLBLBLBBODO..',
    '.OOLLOOOLLOOO...'
  ];
  T.catBlink = { 6: '.OBBBBBBBBBO....', 7: '.OBDDBLBDDBO....' };
  T.catTail = { 10: '..OBBLLLBBO.OO..', 11: '.OBDBBLBBDBOBDO.', 12: '.OBBDBLBDBBOBBO.', 13: '.OBDBLLLBDBOBO..', 14: '.OBBLBLBLBBOO...' };
  T.maePal = { O: '#32140a', B: '#cf6d2e', L: '#f6bd88', D: '#74300f', E: '#9be84f', P: '#13240a', N: '#ff93a8' };
  T.chest = [
    '................',
    '................',
    '..OOOOOOOOOOOO..',
    '.OWWWWWWWWWWWWO.',
    '.OWwwwwYYwwwwWO.',
    '.OWwwwwYYwwwwWO.',
    '.OYYYYYYYYYYYYO.',
    '.OOOOOOYYOOOOOO.',
    '.OWWWWOyyOWWWWO.',
    '.OWwwwwOOwwwwWO.',
    '.OWwwwwwwwwwwWO.',
    '.OWwwwwwwwwwwWO.',
    '.OWWWWWWWWWWWWO.',
    '.OOOOOOOOOOOOOO.',
    '................',
    '................'
  ];
  T.chestPal = { O: '#2a1608', W: '#d1913c', w: '#96602a', Y: '#ffd34d', y: '#fff3b8' };
  T.cart = [
    '........................',
    '........................',
    '.OOOOOOOOOOOOOOOOOOOOOO.',
    '.OLLLLLLLLLLLLLLLLLLLLO.',
    '.OOOOOOOOOOOOOOOOOOOOOO.',
    '..OMMMMMMMMMMMMMMMMMMO..',
    '..OMLMMMMMMMMMMMMMMDMO..',
    '..OMMMMMMMMMMMMMMMMDMO..',
    '..OMMMMMMMMMMMMMMMMDMO..',
    '...OMMMMMMMMMMMMMMDMO...',
    '...OMDDDDDDDDDDDDDDMO...',
    '...OOOOOOOOOOOOOOOOOO...',
    '....OWWWO......OWWWO....',
    '....OWwWO......OWwWO....',
    '....OWWWO......OWWWO....',
    '.....OOO........OOO.....'
  ];
  T.cartPal = { O: '#05040c', L: '#c4d0e6', M: '#7483a0', D: '#4a556e', W: '#a3aec4', w: '#39415a' };
  T.cartGold = { O: '#2e1a00', L: '#fff3b8', M: '#f0b020', D: '#b87a08', W: '#ffd34d', w: '#8a5a00' };
  T.dyn = [
    '................',
    '..........y.Y...',
    '...........Yy...',
    '..........OY....',
    '.........OO.....',
    '....OOOOOO......',
    '...ORRRRRROO....',
    '..ORrRRRRRRROO..',
    '..ORRRWWWWRRRRO.',
    '..ORRRWWWWRRRRO.',
    '..ORRRRRRRRRRdO.',
    '..ORRRRRRRRRddO.',
    '...OORRRRRdddO..',
    '.....OOOOOOOO...',
    '................',
    '................'
  ];
  T.dynPal = { O: '#2a0610', R: '#f0284f', r: '#ff9aa6', d: '#a3103a', W: '#fff0d0', Y: '#ffd34d', y: '#fff6c8' };
  T.paw = [
    '................',
    '.....OO..OO.....',
    '....OBBOOBBO....',
    '..OOOBBOOBBOOO..',
    '.OBBOOOOOOOOBBO.',
    '.OBBO.OOOO.OBBO.',
    '..OOOOBBBBOOOO..',
    '...OBBBBBBBBO...',
    '..OBBBLLLLBBBO..',
    '..OBBLLLLLLBBO..',
    '..OBBBLLLLBBBO..',
    '...OBBBBBBBBO...',
    '....OOOOOOOO....',
    '................',
    '................',
    '................'
  ];
  T.pawPal = { O: '#32140a', B: '#cf6d2e', L: '#f6bd88' };
  T.eye = [
    '................',
    '................',
    '.....OOOOOO.....',
    '...OOYYYYYYOO...',
    '..OYYYYOOYYYYO..',
    '.OYYYyYOOYyYYYO.',
    '.OYYYyYOOYyYYYO.',
    '.OYYYYYOOYYYYYO.',
    '..OYYYYOOYYYYO..',
    '...OOYYYYYYOO...',
    '.....OOOOOO.....',
    '................',
    '..W....W....W...',
    '................',
    '................',
    '................'
  ];
  T.eyePal = { O: '#13240a', Y: '#9be84f', y: '#eaffc9', W: '#f6bd88' };
  T.lantern = [
    '...OO...',
    '..O..O..',
    '.OOOOOO.',
    '.OMMMMO.',
    'OyYYYYyO',
    'OYWWWWYO',
    'OYWWWWYO',
    'OyYWWYyO',
    'OyYYYYyO',
    '.OMMMMO.',
    '.OOOOOO.'
  ];
  T.lanternPal = { O: '#1a1020', M: '#8a93a8', Y: '#ffd34d', y: '#ffa51f', W: '#fffbe0' };
  T.jewel = [
    '..OOOOO..',
    '.OhhlllO.',
    'OhllllmmO',
    'OllllmmmO',
    '.OllmmdO.',
    '..OlmdO..',
    '...OdO...',
    '....O....'
  ];
  T.menu = [
    '...........',
    '.OOOOOOOOO.',
    '.OWWWWWWWO.',
    '.OOOOOOOOO.',
    '.OWWWWWWWO.',
    '.OOOOOOOOO.',
    '.OWWWWWWWO.',
    '.OOOOOOOOO.',
    '...........'
  ];
  T.heart = [
    '.OO.OO.',
    'ORROrRO',
    'ORRRRRO',
    '.ORRRO.',
    '..ORO..',
    '...O...'
  ];
  T.gift = [
    '......OOO....OOO........',
    '.....ORRRO..ORRRO.......',
    '.....ORrRROORRrRO.......',
    '......ORRRRRRRRO........',
    '..OOOOOOORRRROOOOOOOO...',
    '.OGGGGGGGORRROGGGGGGGO..',
    '.OGgGGGGGORRROGGGGGgGO..',
    '.OGGGGGGGORRROGGGGGGGO..',
    '.OOOOOOOOORRROOOOOOOOO..',
    '..OGGGGGGORRROGGGGGGO...',
    '..OGgGGGGORRROGGGGgGO...',
    '..OGGGGGGORRROGGGGGGO...',
    '..OGGGGGGORRROGGGGGGO...',
    '..OGGGGGGORRROGGGGGGO...',
    '..OGGGGGGORRROGGGGGGO...',
    '..OGgGGGGORRROGGGGgGO...',
    '..OGGGGGGORRROGGGGGGO...',
    '..OOOOOOOOOOOOOOOOOOO...'
  ];
  T.giftPal = { O: '#0d0a18', R: '#ff5cc0', r: '#ffe8f6', G: '#22d1ee', g: '#e6fdff' };

  /* 3x5-Pixelschrift */
  const FONT = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
    F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
    K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
    Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
    4: '101101111001001', 5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111',
    9: '111101111001110', '/': '001001010100100', '.': '000000000000010', ':': '000010000010000', '-': '000000111000000',
    '!': '010010010000010', '?': '110001010000010', 'x': '000101010101000', '+': '000010111010000', '%': '101001010100101', ' ': '000000000000000'
  };
  const BIG = {
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'], I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    N: ['10001', '11001', '10101', '10101', '10011', '10001', '10001'], G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'], A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111']
  };

  /* ---------- Mosaik-Bilder (16x16) ---------- */
  const PICS = [
    {
      id: 'tree', pal: { n: '#12102a', g: '#1fd66b', G: '#0b8f4a', y: '#ffd34d', r: '#f5284f', b: '#4d7bff', p: '#ff5cc0', w: '#ffffff', t: '#96602a', s: '#c5d8f2' },
      rows: [
        'nnnnnnnynnnnnsnn', 'nsnnnnyyynnnnnnn', 'nnnnnnnynnnnnnnn', 'nnnnnngGgnnnnnnn', 'nnnnngrgGgnnnnsn', 'nnnnnggGggnnnnnn', 'nnnngGgbgGgnnnnn', 'nnnnggpgGggnnnnn',
        'nsngGgGggyGgnnnn', 'nnnggrgGgggGnnnn', 'nngGgggbgGpggnnn', 'nnggyGgggrgGgnnn', 'nnnnnnnttnnnnnsn', 'nnnnnnnttnnnnnnn', 'wwswwwwwwwwwswww', 'wwwwwswwwwwwwwww'
      ]
    },
    {
      id: 'mae', pal: { n: '#2a1a4a', B: '#cf6d2e', L: '#f6bd88', D: '#74300f', E: '#9be84f', P: '#13240a', N: '#ff93a8', w: '#ffffff', k: '#ff5cc0' },
      rows: [
        'nnnnnnnnnnnnnnnn', 'nnBBnnnnnnnnBBnn', 'nBNBBnnnnnnBBNBn', 'nBNNBBBBBBBBNNBn', 'nBBBDBBDDBBDBBBn', 'nBBBBDBBBBDBBBBn', 'nBDBBBBBBBBBBDBn', 'nBBEEEBBBBEEEBBn',
        'nBBEPEBBBBEPEBBn', 'nDBEEEBLLBEEEBDn', 'nBBBBLLNNLLBBBBn', 'nBDBLLLNNLLLBDBn', 'nnBBLLwLLwLLBBnn', 'nnnBBLLLLLLBBnnn', 'nnnnBBBBBBBBnnnn', 'nnnnnnnnnnnnnnnn'
      ]
    },
    {
      id: 'jacob', pal: { n: '#0d3b4d', H: '#ffe07a', h: '#dda233', S: '#ffdcc0', s: '#efb394', E: '#22222e', K: '#2a2a38', k: '#4b4b63', c: '#8cf2ff' },
      rows: [
        'nnnnnnnnnnnnncnn', 'nnnnnHHHHHHnnnnn', 'nnnnHHHHHHHHnnnn', 'nnnHHHhHHHhHHnnn', 'nnnHHhHHHHHhHnnn', 'nnnHhSSSSSShHnnn', 'ncnhSSSSSSSShnnn', 'nnnSSESSSSESSnnn',
        'nnnSSESSSSESSnnn', 'nnnsSSSSSSSSsnnn', 'nnnnSSSssSSSnnnn', 'nnnnnSSSSSSnnnnn', 'nnnnKKnSSnKKnncn', 'nnnKKKKKKKKKKnnn', 'nnKKkKKKKKKkKKnn', 'nnKKKKKKKKKKKKnn'
      ]
    },
    {
      id: 'stone', pal: { n: '#12102a', o: '#5c0a42', d: '#d42a94', m: '#ff5cc0', l: '#ffa8e0', h: '#ffffff', s: '#ffd34d', c: '#22d1ee' },
      rows: [
        'nnnnnnnnnnsnnnnn', 'nnsnnnnnnnnnnncn', 'nnnooonnnooonnnn', 'nnohhloooollonnn', 'nohhllllllmmmonn', 'nohlllllllmmmonn', 'nollllllmmmmdonn', 'nollllmmmmmddonn',
        'nnollmmmmmddonnn', 'nnnommmmmddonnnn', 'ncnnommmddonnnsn', 'nnnnnommdonnnnnn', 'nnnnnnodonnnnnnn', 'nnsnnnnonnnnncnn', 'nnnnnnnnnnnnnnnn', 'nnnnnncnnnnsnnnn'
      ]
    },
    {
      id: 'paws', pal: { n: '#1a2a12', B: '#cf6d2e', L: '#f6bd88', h: '#ff5cc0' },
      rows: [
        'nnnnnnnnnnnnnnnn', 'nnnnnnnnnnhhnhhn', 'nnnnnnnnnnhhhhhn', 'nnnnnnnnnnnhhhnn', 'nnnBBnnBBnnnhnnn', 'nnnBBnnBBnnnnnnn', 'nBBnnnnnnBBnnnnn', 'nBBnBBBBnBBnnnnn',
        'nnnBBLLBBnnnnnnn', 'nnBBLLLLBBnnnnnn', 'nnBBLLLLBBnnnnnn', 'nnBBBLLBBBnnnnnn', 'nnnBBBBBBnnnnnnn', 'nnnnnnnnnnnnnnnn', 'nnnnnnnnnnnnnnnn', 'nnnnnnnnnnnnnnnn'
      ]
    }
  ];
  /* Endlos: symmetrische Kristallblüten */
  function mandala(seed) {
    let a = (seed * 2654435761) >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const sets = [['#f5284f', '#ffa51f', '#ffd34d', '#ffffff'], ['#22d1ee', '#4d7bff', '#b05cff', '#ffffff'], ['#1fd66b', '#22d1ee', '#ffd34d', '#ffffff'], ['#ff5cc0', '#b05cff', '#22d1ee', '#ffe8f6'], ['#ffa51f', '#ff5cc0', '#f5284f', '#fff6c8']];
    const cols = sets[(r() * sets.length) | 0]; const bg = '#12102a';
    const q = []; for (let y = 0; y < 8; y++) { q.push([]); for (let x = 0; x < 8; x++) q[y].push(null); }
    for (let y = 0; y < 8; y++) for (let x = y; x < 8; x++) {
      const d = Math.hypot(7.5 - x, 7.5 - y); let c = null;
      if (d < 8.2 && r() < 0.62) c = cols[Math.min(3, Math.floor((8.2 - d) / 2.2 + r() * 1.2))];
      q[y][x] = c; q[x][y] = c;
    }
    const px = [];
    for (let y = 0; y < 16; y++) { px.push([]); for (let x = 0; x < 16; x++) { const sx = x < 8 ? x : 15 - x, sy = y < 8 ? y : 15 - y; px[y].push(q[sy][sx] || bg); } }
    return px;
  }
  function picPixels(i) {
    if (i < PICS.length) return PICS[i].rows.map(row => row.split('').map(ch => PICS[i].pal[ch] || '#12102a'));
    return mandala(i);
  }

  const api = { GEMS, gemPixels, T, FONT, BIG, PICS, picPixels };
  if (typeof document === 'undefined') return api;

  /* ---------- ab hier nur im Browser: Sprites auf Canvas ---------- */
  function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function fromRows(rows, pal, name) {
    const h = rows.length, w = rows[0].length; const c = cv(w, h), x = c.getContext('2d');
    for (let py = 0; py < h; py++) {
      if (rows[py].length !== w) console.warn('Sprite ' + name + ': Zeile ' + py + ' hat Länge ' + rows[py].length + ' statt ' + w);
      for (let px = 0; px < w; px++) { const col = pal[rows[py][px]]; if (col) { x.fillStyle = col; x.fillRect(px, py, 1, 1); } }
    }
    return c;
  }
  function tint(src, color, alpha) {
    const c = cv(src.width, src.height), x = c.getContext('2d');
    x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = alpha == null ? 1 : alpha; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function rot90(src) {
    const c = cv(src.height, src.width), x = c.getContext('2d');
    x.translate(src.height, 0); x.rotate(Math.PI / 2); x.drawImage(src, 0, 0); return c;
  }
  function hash(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  function rockSprite(kind, variant) {
    const P = kind === 'granite' ? ['#0e1320', '#2c3852', '#44557a', '#6d83ad', '#a9bde0'] : kind === 'geode' ? ['#1c1826', '#5a5266', '#7d7489', '#a69db2', '#d6cfe0'] : ['#1d1524', '#4a3b4f', '#6a566c', '#8f798f', '#b9a4b6'];
    const c = cv(16, 16), x = c.getContext('2d'); const ins = [];
    for (let py = 0; py < 16; py++) {
      ins.push([]);
      for (let px = 0; px < 16; px++) {
        const dx = (px + 0.5 - 8) / 7.6, dy = (py + 0.5 - 8) / 7.6;
        const e = kind === 'geode' ? 2.3 : 4.5;
        const wob = (hash(px + variant * 31, py) - 0.5) * 0.10;
        ins[py].push(Math.pow(Math.abs(dx), e) + Math.pow(Math.abs(dy), e) < 0.92 + wob);
      }
    }
    for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) {
      if (!ins[py][px]) continue;
      const edge = px === 0 || py === 0 || px === 15 || py === 15 || !ins[py][px - 1] || !ins[py][px + 1] || !ins[py - 1][px] || !ins[py + 1][px];
      let t;
      if (edge) t = 0;
      else {
        const g2 = (yy, xx) => yy >= 0 && yy < 16 && xx >= 0 && xx < 16 && ins[yy][xx];
        t = 2;
        if (!g2(py + 2, px) || !g2(py, px + 2) || !g2(py + 1, px + 1)) t = 1;
        if (!g2(py - 2, px) || !g2(py, px - 2)) t = 3;
        const hs = hash(px * 5 + variant * 13, py * 3 + variant);
        if (t === 2 && hs > 0.9) t = 1; else if (t === 2 && hs < 0.07) t = 3;
        if (kind === 'granite' && hash(px + 99, py + variant) > 0.88) t = 4;
      }
      x.fillStyle = P[t]; x.fillRect(px, py, 1, 1);
    }
    if (kind === 'granite') { // Eisenbänder: sieht zäh aus
      x.fillStyle = '#0e1320'; x.fillRect(2, 5, 12, 1); x.fillRect(2, 10, 12, 1);
      x.fillStyle = '#a9bde0'; for (const px of [3, 8, 12]) { x.fillRect(px, 5, 1, 1); x.fillRect(px, 10, 1, 1); }
    }
    if (kind === 'cracked') {
      x.fillStyle = '#1d1524';
      [[7, 2], [7, 3], [8, 4], [8, 5], [7, 6], [6, 7], [6, 8], [7, 9], [8, 10], [8, 11], [9, 12], [5, 7], [4, 6], [9, 5], [10, 6]].forEach(p => x.fillRect(p[0], p[1], 1, 1));
    }
    if (kind === 'geode') {
      const glit = ['#ffffff', '#8cf2ff', '#ffa8e0', '#ffd34d', '#d9a8ff'];
      [[5, 4], [6, 5], [6, 6], [7, 7], [8, 7], [9, 8], [9, 9], [10, 10], [7, 8], [8, 6]].forEach((p, i) => { x.fillStyle = '#1c1826'; x.fillRect(p[0] - 1, p[1], 3, 1); x.fillStyle = glit[i % glit.length]; x.fillRect(p[0], p[1], 1, 1); });
    }
    return c;
  }
  function shadowSprite(variant) {
    const c = cv(16, 16), x = c.getContext('2d');
    for (let py = 0; py < 16; py++) for (let px = 0; px < 16; px++) {
      const dx = (px + 0.5 - 8) / 7.4, dy = (py + 0.5 - 8) / 7.4;
      const wob = (hash(px + variant * 17, py + 5) - 0.5) * 0.16;
      if (Math.pow(Math.abs(dx), 3.2) + Math.pow(Math.abs(dy), 3.2) < 0.9 + wob) {
        x.fillStyle = (px + py < 11 && hash(px, py + variant) > 0.45) ? '#2b2452' : '#1d1838'; x.fillRect(px, py, 1, 1);
      }
    }
    return c;
  }
  function wallTile(seed, cols) {
    const c = cv(32, 32), x = c.getContext('2d');
    x.fillStyle = cols[0]; x.fillRect(0, 0, 32, 32);
    for (let i = 0; i < 26; i++) {
      const px = (hash(i, seed) * 32) | 0, py = (hash(i + 50, seed) * 32) | 0, w = 2 + ((hash(i + 9, seed) * 5) | 0), h = 1 + ((hash(i + 19, seed) * 3) | 0);
      x.fillStyle = cols[1 + (i % (cols.length - 1))];
      x.fillRect(px, py, w, h); x.fillRect(px - 32, py, w, h); x.fillRect(px, py - 32, w, h);
    }
    return c;
  }
  /* geordnetes Dithering: Deckkraft 0..1 -> Pixelmuster */
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function ditherOn(px, py, v) { return v * 16 > BAYER[(py & 3) * 4 + (px & 3)] + 0.5; }
  function glow(r, color) {
    const c = cv(r * 2, r * 2), x = c.getContext('2d'); x.fillStyle = color;
    const steps = [[1, 0.07], [0.8, 0.08], [0.6, 0.1], [0.42, 0.12], [0.26, 0.16]];
    for (const [f, a] of steps) {
      x.globalAlpha = a; const rr = r * f;
      for (let py = 0; py < r * 2; py++) for (let px = 0; px < r * 2; px++) if (Math.hypot(px + 0.5 - r, py + 0.5 - r) < rr) x.fillRect(px, py, 1, 1);
    }
    return c;
  }

  const S = {};
  function build() {
    S.gem = []; S.gemFlash = []; S.gemDim = []; S.gemPix = [];
    GEMS.forEach((g, i) => {
      const rows = gemPixels(g.shape); const pal = { o: g.pal[0], d: g.pal[1], m: g.pal[2], l: g.pal[3], h: g.pal[4] };
      const s = fromRows(rows, pal, 'gem' + i);
      S.gem.push(s); S.gemFlash.push(tint(s, '#ffffff', 1)); S.gemDim.push(tint(s, '#0b0818', 0.62)); S.gemPix.push(rows);
    });
    S.rock = [rockSprite('rock', 0), rockSprite('rock', 1), rockSprite('rock', 2)];
    S.cracked = rockSprite('cracked', 1);
    S.granite = rockSprite('granite', 3);
    S.geode = rockSprite('geode', 4);
    S.rockDim = tint(S.rock[0], '#0b0818', 0.62); S.graniteDim = tint(S.granite, '#0b0818', 0.62); S.geodeDim = tint(S.geode, '#0b0818', 0.62);
    S.shadow = [shadowSprite(0), shadowSprite(1), shadowSprite(2)];
    S.chest = fromRows(T.chest, T.chestPal, 'chest'); S.chestDim = tint(S.chest, '#0b0818', 0.62);
    S.jacob = fromRows(T.jacob, T.jacobPal, 'jacob');
    S.pick = fromRows(T.pick, T.pickPal, 'pick'); S.pickDown = rot90(S.pick);
    const catFrames = pal => {
      const base = T.cat, blink = base.map((r, i) => T.catBlink[i] || r), tail = base.map((r, i) => T.catTail[i] || r);
      return [fromRows(base, pal, 'cat'), fromRows(blink, pal, 'catBlink'), fromRows(tail, pal, 'catTail')];
    };
    S.mae = catFrames(T.maePal);
    S.cart = fromRows(T.cart, T.cartPal, 'cart'); S.cartGold = fromRows(T.cart, T.cartGold, 'cartGold');
    S.tool = {
      dyn: fromRows(T.dyn, T.dynPal, 'dyn'), undo: fromRows(T.paw, T.pawPal, 'paw'), eye: fromRows(T.eye, T.eyePal, 'eye'),
      cart: (() => { const c = cv(16, 16); const x = c.getContext('2d'); x.drawImage(S.cartGold, 2, 2, 20, 14, 0, 2, 16, 12); return c; })()
    };
    S.lantern = fromRows(T.lantern, T.lanternPal, 'lantern');
    S.jewel = fromRows(T.jewel, { O: '#053a52', h: '#ffffff', l: '#8cf2ff', m: '#22d1ee', d: '#0a8fb5' }, 'jewel');
    S.menu = fromRows(T.menu, { O: '#0d0a18', W: '#eef6ff' }, 'menu');
    S.heart = fromRows(T.heart, { O: '#5c0a42', R: '#ff5cc0', r: '#ffe8f6' }, 'heart');
    S.gift = fromRows(T.gift, T.giftPal, 'gift');
    S.wall = wallTile(3, ['#0e0b1c', '#131027', '#17132e', '#100d21']);
    S.side = wallTile(8, ['#2a2244', '#332a52', '#3d3361', '#241d3b']);
    S.glowWarm = glow(34, '#ffb347'); S.glowSmall = glow(12, '#ffe9a8');
    S.sparkle = [fromRows(['.W.', 'WWW', '.W.'], { W: '#ffffff' }), fromRows(['..W..', '..W..', 'WWWWW', '..W..', '..W..'], { W: '#ffffff' })];
    return S;
  }
  const fontCache = {};
  /* Text in 3x5-Pixelschrift zeichnen; gibt Breite zurück */
  function text(ctx, str, x, y, color, shadow) {
    str = String(str).toUpperCase();
    if (shadow) text(ctx, str, x + 1, y + 1, shadow);
    ctx.fillStyle = color || '#fff';
    let cx = x;
    for (const ch of str) {
      const g = FONT[ch] || FONT[' '];
      for (let i = 0; i < 15; i++) if (g[i] === '1') ctx.fillRect(cx + (i % 3), y + ((i / 3) | 0), 1, 1);
      cx += 4;
    }
    return cx - x - 1; void fontCache;
  }
  const textW = str => String(str).length * 4 - 1;
  /* Schriftzug: fette Pixelbuchstaben mit Farbverlauf, Glanzkante und Schatten */
  function logo() {
    const word = 'TIEFENGLANZ', Z = 2, LW = 5 * Z, GAPX = 2;
    const w = word.length * (LW + GAPX) - GAPX + 6, h = 7 * Z + 7;
    const c = cv(w, h), x = c.getContext('2d');
    const grad = ['#e6fdff', '#8cf2ff', '#22d1ee', '#4d9bff', '#8f6bff', '#c95cff', '#ff5cc0', '#ff7a8a', '#ffa51f', '#ffc23a', '#ffd34d', '#ffe78a', '#fff6c8', '#fff6c8'];
    const each = fn => [...word].forEach((ch, i) => { const g = BIG[ch]; for (let py = 0; py < 7; py++) for (let px = 0; px < 5; px++) if (g[py][px] === '1') fn(3 + i * (LW + GAPX) + px * Z, 2 + py * Z, py); });
    x.fillStyle = '#05040c'; each((X, Y) => x.fillRect(X - 2, Y - 2, Z + 4, Z + 6));
    x.fillStyle = '#3a1a6b'; each((X, Y) => x.fillRect(X, Y + 2, Z, Z + 1));
    each((X, Y, py) => { for (let k = 0; k < Z; k++) { x.fillStyle = grad[py * Z + k]; x.fillRect(X, Y + k, Z, 1); } });
    x.fillStyle = '#ffffff'; [[4, 3], [30, 3], [77, 3], [113, 3]].forEach(p => x.fillRect(p[0], p[1], 1, 1));
    return c;
  }
  function picCanvas(i, filled, order) {
    const px = picPixels(i); const c = cv(16, 16), x = c.getContext('2d');
    x.fillStyle = '#0b0818'; x.fillRect(0, 0, 16, 16);
    for (let k = 0; k < 256; k++) {
      const idx = order ? order[k] : k; const X = idx % 16, Y = (idx / 16) | 0;
      if (k < filled) { x.fillStyle = px[Y][X]; x.fillRect(X, Y, 1, 1); }
      else if ((X + Y) % 2 === 0) { x.fillStyle = '#17132e'; x.fillRect(X, Y, 1, 1); }
    }
    return c;
  }
  return Object.assign(api, { S, build, text, textW, logo, picCanvas, tint, cv, fromRows, ditherOn, hash });
});
