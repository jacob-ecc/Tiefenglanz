// Erzeugt die App-Symbole als PNG (ohne Zusatzpakete):  node tools/make-icons.js
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const G = require('../js/gfx.js');
function png(w, h, rgba) {
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// 24x24 Motiv: dunkler Fels, Herz-Edelstein, Funkeln
const N = 24, img = [];
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
for (let y = 0; y < N; y++) { img.push([]); for (let x = 0; x < N; x++) { const d = Math.hypot(x - 11.5, y - 11.5) / 16; const v = hash(x >> 1, y >> 1); img[y].push(d < 0.42 ? '#2a2050' : d < 0.62 ? (v > 0.5 ? '#1d1740' : '#211a47') : (v > 0.6 ? '#15112e' : '#110e26')); } }
const gem = G.gemPixels('heart'), pal = G.GEMS[6].pal, map = { o: pal[0], d: pal[1], m: pal[2], l: pal[3], h: pal[4] };
for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (gem[y][x] !== '.') img[y + 4][x + 4] = map[gem[y][x]];
[[3, 3], [20, 5], [4, 19], [19, 20]].forEach(([x, y], i) => { const c = ['#8cf2ff', '#ffd34d', '#ffd34d', '#8cf2ff'][i]; img[y][x] = '#ffffff';[[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => img[y + b][x + a] = c); });
for (const size of [180, 192, 512]) {
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const c = hex(img[Math.floor(y * N / size)][Math.floor(x * N / size)]); const o = (y * size + x) * 4; buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = 255; }
  fs.writeFileSync(path.join(__dirname, '../icons/icon-' + size + '.png'), png(size, size, buf));
}
console.log('Symbole geschrieben');
