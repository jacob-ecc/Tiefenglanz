/* Tiefenglanz – Spiel: Darstellung, Animation, Eingabe, Menüs, Speichern */
(function () {
  'use strict';
  const C = window.TG, G = window.GFX, SND = window.SND, CFG = window.TG_CONFIG;
  const $ = s => document.querySelector(s);
  const canvas = $('#game'), ctx = canvas.getContext('2d');
  const ui = $('#ui'), tipEl = $('#tip');
  const Q = new URLSearchParams(location.search);
  const DEBUG = Q.has('debug');
  const SP = G.build();
  const TOOLS = ['dyn', 'undo', 'eye', 'cart'];
  const TOOLNAME = { undo: 'Maes Pfote', eye: 'Katzenauge', dyn: 'Dynamit', cart: 'Goldlore' };
  const BAR = ['undo', 'eye', 'dyn', 'cart'];
  const TOOLINFO = {
    undo: 'Mae wischt deinen letzten Zug weg. Alles liegt wieder so wie davor.',
    eye: 'Hellt sechs weitere Reihen auf, die unter dem Dämmerlicht noch im Dunkeln liegen. Sie bleiben sichtbar, während du tiefer gräbst.',
    dyn: 'Sprengt alle Steine von der Ablage. Sie sind dann weg, und die Ablage ist wieder frei.',
    cart: 'Stellt eine goldene Lore extra dazu. Ist sie voll, fährt sie ab und kommt nicht wieder.'
  };

  /* ---------- Speicherstand ---------- */
  const KEY = 'tiefenglanz.v1';
  function fresh() { return { v: 1, level: 1, inv: { undo: 2, eye: 1, dyn: 1, cart: 1 }, pic: 0, filled: 0, set: { sfx: true, music: true, haptic: true, calm: false }, seen: {}, cur: null, gift: false, seeds: {}, stats: { carts: 0, wins: 0, fails: 0 } }; }
  function load() { if (Q.has('nosave')) return fresh(); try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) return Object.assign(fresh(), j); } catch (e) { } return fresh(); }
  const save = load();
  function persist() { if (Q.has('nosave')) return; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } }

  /* ---------- Haptik ---------- */
  function buzz(p) {
    if (!save.set.haptic) return;
    try { if (navigator.vibrate) { navigator.vibrate(p); return; } const l = $('#hap'); if (l) l.click(); } catch (e) { }
  }

  /* ---------- Layout (alles in "Art-Pixeln") ---------- */
  let AW = 128, AH = 280, OX = 8, PX = 3;
  let yHud, yPlank, yGrid, yCarts, yAbl, yTools;
  let fadeLow = null;
  function layout() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const cw = window.innerWidth, ch = window.innerHeight;
    const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
    const k = Math.max(1, Math.min(Math.floor(dw / 124), Math.floor(dh / 236)));
    AW = Math.ceil(dw / k); AH = Math.ceil(dh / k); PX = k / dpr;
    canvas.width = AW; canvas.height = AH; canvas.style.width = (AW * PX) + 'px'; canvas.style.height = (AH * PX) + 'px';
    const cs = getComputedStyle($('#probe'));
    const sT = Math.ceil((parseFloat(cs.paddingTop) || 0) / PX), sB = Math.ceil((parseFloat(cs.paddingBottom) || 0) / PX);
    OX = Math.floor((AW - 112) / 2);
    yHud = sT + 3; yPlank = yHud + 12 + 32; yGrid = yPlank + 4;
    yTools = AH - Math.max(sB, 2) - 23; yAbl = yTools - 23; yCarts = yAbl - 32;
    // Verlauf ins Dunkle über den Loren
    const h = 26; fadeLow = G.cv(AW, h); const f = fadeLow.getContext('2d'); f.fillStyle = '#0a0814';
    for (let y = 0; y < h; y++) for (let x = 0; x < AW; x++) if (G.ditherOn(x, y, Math.pow(y / (h - 3), 1.5))) f.fillRect(x, y, 1, 1);
    placeTip();
  }
  function placeTip() { tipEl.style.bottom = ((AH - yCarts + 3) * PX) + 'px'; }

  /* ---------- Zustand ---------- */
  let S = null, level = null, levelN = 1;
  const cells = new Map();
  let cam = 0, vcarts = [], ghosts = [], vabl = [], flights = [], parts = [], texts = [], twinkles = [];
  let timeline = [], gen = 0, now = 0, lockUntil = 0, lastOp = 0, undoStack = [];
  let press = null, shake = 0, usedTool = false, overlay = null, ended = false;
  let seenCol = new Set();
  const NEVER = -1e9;
  const act = { swing: NEVER, hop: [NEVER, NEVER], blink: NEVER, eyeGlow: NEVER, heart: NEVER, heartX: 0, ablWarn: NEVER };
  const calm = () => save.set.calm;

  function at(t, fn) { timeline.push({ t, fn, gen }); }
  function seedFor(n) {
    const tab = window.TG_SEEDS || [];
    if (n <= tab.length) return tab[n - 1];
    if (save.seeds[n]) return save.seeds[n];
    const b = C.findSeed(n, { runs: 14, maxTry: 8, budget: 15000 });
    save.seeds[n] = b ? b.seed : n * 1000; persist(); return save.seeds[n];
  }
  function snap() { return JSON.stringify({ cols: S.cols, carts: S.carts, unlocked: S.unlocked, abl: S.abl, delivered: S.delivered, top: S.top, reveal: S.reveal, moves: S.moves, remain: S.remain }); }
  function restore(j) {
    const o = JSON.parse(j); const s = C.newState(level);
    s.cols = o.cols; s.carts = o.carts; s.unlocked = o.unlocked; s.abl = o.abl; s.delivered = o.delivered; s.top = o.top; s.reveal = o.reveal; s.moves = o.moves; s.remain = o.remain;
    C.withIds(s); return s;
  }
  function saveCur() { save.cur = { n: levelN, st: snap(), used: usedTool }; persist(); }

  function startLevel(n, resume) {
    levelN = n; gen++; timeline = []; flights = []; parts = []; texts = []; ghosts = []; twinkles = [];
    undoStack = []; ended = false; lockUntil = 0; lastOp = 0; press = null; hideTip();
    const P = C.levelParams(n);
    level = C.generate(P, seedFor(n)) || C.generate(P, n * 1000 + 1);
    if (resume && save.cur && save.cur.n === n) { try { S = restore(save.cur.st); usedTool = !!save.cur.used; } catch (e) { S = null; } }
    if (!resume || !S || save.cur == null || save.cur.n !== n) { S = C.withIds(C.newState(level)); usedTool = false; }
    rebuildVisuals(true);
    saveCur();
    at(now + 500, () => levelTips());
  }
  function rebuildVisuals(first) {
    cells.clear(); syncCells(0);
    for (const c of cells.values()) { c.wasLit = false; if (first) c.glintAt = now + 200 + c.tr * 70 + c.x * 25; }
    cam = S.top;
    vcarts = S.carts.map((k, i) => ({ c: k.c, n: k.n, joker: !!k.j, x: first ? -30 - i * 30 : cartX(i, S.carts.length), bump: 0 }));
    vabl = S.abl.map((c, i) => ({ c, arrive: 0, sx: i }));
    seenCol = new Set();
    for (let x = 0; x < C.W; x++) S.cols[x].forEach((t, i) => { if (C.isGem(t) && C.isLit(S, C.rowOf(S, x, i))) seenCol.add(t); });
  }
  function syncCells(delay) {
    const live = new Set();
    for (let x = 0; x < C.W; x++) {
      const col = S.cols[x], ids = S.ids[x];
      for (let i = 0; i < col.length; i++) {
        const id = ids[i]; live.add(id); const tr = C.rowOf(S, x, i);
        let c = cells.get(id);
        if (!c) { c = { id, x, row: tr, tr, vy: 0, t: col[i], wait: 0, wasLit: true, glintAt: 0, shake: 0 }; cells.set(id, c); }
        c.t = col[i];
        if (c.tr !== tr) { c.tr = tr; c.wait = now + delay; }
      }
    }
    for (const id of [...cells.keys()]) if (!live.has(id)) cells.delete(id);
  }
  const cartPitch = n => n <= 1 ? 26 : Math.min(26, Math.floor((AW - 6 - 24) / (n - 1)));
  function cartX(i, n) { const p = cartPitch(n); return Math.round(AW / 2 - ((n - 1) * p + 24) / 2) + i * p; }
  const ablX = i => Math.round(AW / 2 - (S.A * 18) / 2) + i * 18 + 1;
  const cellSX = x => OX + x * 16;
  const cellSY = row => yGrid + Math.round(row * 16) - Math.round(cam * 16);

  /* ---------- Effekte ---------- */
  function burst(x, y, cols, n, sp, life) {
    if (calm()) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = (sp || 40) * (0.35 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, g: 150, t: now, life: (life || 420) * (0.6 + Math.random() * 0.7), col: cols[(Math.random() * cols.length) | 0], s: Math.random() < 0.3 ? 2 : 1 });
    }
  }
  function floatText(str, x, y, col, scale, dur) { texts.push({ str, x, y, col: col || '#fff', scale: scale || 1, t: now, dur: dur || 1100 }); }
  function centerText(str, col) { floatText(str, AW / 2, yGrid + 34, col || '#ffd34d', 2, 1500); }
  function doShake(v) { if (!calm()) shake = Math.max(shake, v); }
  const gemCols = c => G.GEMS[c].pal.slice(2);
  const ROCKCOL = ['#4a3b4f', '#6a566c', '#8f798f'];

  /* ---------- Züge abspielen ---------- */
  function pushUndo() { undoStack.push(snap()); if (undoStack.length > 12) undoStack.shift(); }
  function tapCell(x, row) {
    const i = C.idxOf(S, x, row); const col = S.cols[x];
    if (i < 0 || i >= col.length) return;
    const t = col[i];
    if (!C.isLit(S, row)) { SND.tok(); if (row < C.visTo(S)) tipOnce('dim', 'Das liegt noch im <b>Dämmerlicht</b>. Abbauen kannst du nur, was die Laterne hell beleuchtet. Aber du siehst schon, was als Nächstes kommt.'); return; }
    if (C.isGem(t)) return doMine(x, i);
    if (C.isGeode(t)) {
      const c = cells.get(S.ids[x][i]); C.crack(S, x, i); syncCells(0);
      SND.crack(); buzz(12); burst(cellSX(x) + 8, cellSY(row) + 8, ['#ffffff', '#8cf2ff', '#ffa8e0', '#a69db2'], 14, 50);
      if (c) c.glintAt = now; noteColors(); saveCur(); at(now + 250, checkEnd); return;
    }
    if (C.isChest(t)) {
      const ev = C.openChest(S, x, i); undoStack = [];
      const tool = TOOLS[ev.tool]; save.inv[tool] = Math.min(9, (save.inv[tool] || 0) + 1);
      SND.chest(); buzz([10, 40, 20]); burst(cellSX(x) + 8, cellSY(row) + 8, ['#ffd34d', '#fff3b8', '#d1913c'], 22, 60, 600);
      floatText('+1 ' + ({ undo: 'PFOTE', eye: 'KATZENAUGE', dyn: 'DYNAMIT', cart: 'GOLDLORE' })[tool], cellSX(x) + 8, cellSY(row) - 2, '#ffd34d', 1, 1500);
      act.hop = [now, now + 80];
      playEv(ev, []); syncCells(120); lockUntil = now + 300; saveCur();
      tipOnce('tools', 'In Truhen stecken Helfer. <b>Maes Pfote</b> nimmt einen Zug zurück, das <b>Katzenauge</b> zeigt, was im Dunkeln liegt, <b>Dynamit</b> räumt die Ablage frei und die <b>Goldlore</b> ist eine Lore extra.');
      return;
    }
    // Fels
    const c = cells.get(S.ids[x][i]); if (c) c.shake = now; SND.tok();
    tipOnce('rock', 'Fels kannst du nicht antippen. Er zerbricht, wenn du <b>direkt daneben</b> eine Ader abbaust.');
  }
  function doMine(x, i) {
    const v = C.veinAt(S, x, i); if (!v) return;
    if (!C.canPlace(S, v.c, v.size)) {
      SND.nope(); buzz([30, 40, 30]);
      for (const [cx, ci] of v.cells) { const c = cells.get(S.ids[cx][ci]); if (c) c.shake = now; }
      act.ablWarn = now; floatText('PASST NICHT', cellSX(x) + 8, cellSY(C.rowOf(S, x, i)) - 4, '#ff7a8a');
      tipOnce('nofit', 'Für diese Farbe ist keine Lore frei, und die Ader ist zu groß für die <b>Ablage</b>. Füll erst eine Lore oder nimm eine kleinere Ader.');
      return;
    }
    pushUndo();
    const tx = x, trow = C.rowOf(S, x, i);
    const src = v.cells.map(([cx, ci]) => { const c = cells.get(S.ids[cx][ci]); return { x: cx, row: c ? c.row : C.rowOf(S, cx, ci), d: Math.abs(cx - tx) + Math.abs(C.rowOf(S, cx, ci) - trow) }; }).sort((a, b) => a.d - b.d);
    const ev = C.mine(S, x, i, true);
    act.swing = now; buzz(v.size > 5 ? [14, 30, 14] : 12);
    hideTip();
    playEv(ev, src);
    syncCells(130);
    lockUntil = now + 300;
    noteColors();
    saveCur();
  }
  function doAbl(c) {
    if (now < lockUntil) return;
    if (C.pickEmpty(S.carts) < 0) { SND.nope(); floatText('KEINE LORE FREI', AW / 2, yAbl - 6, '#ff7a8a'); return; }
    pushUndo(); const ev = C.ablMove(S, c, true); if (!ev) { undoStack.pop(); return; }
    buzz(10); playEv(ev, []); lockUntil = now + 200; saveCur();
  }
  /* Ereignisse eines Zugs in zeitlich geordnete Animationen übersetzen */
  function playEv(ev, src) {
    const t0 = now; const FL = 340, GAP = 62;
    src.forEach((s, j) => at(t0 + j * 26, () => {
      SND.pop(j); burst(cellSX(s.x) + 8, cellSY(s.row) + 8, gemCols(ev.c).concat(['#ffffff']), 5, 34, 300);
    }));
    let vi = 0; if (lastOp < t0) lastOp = t0;
    for (const op of ev.ops) {
      if (op.k === 'gem' || op.k === 'abl') {
        let launch, from;
        if (op.from === 'v') { const s = src[Math.min(vi, src.length - 1)]; launch = t0 + vi * 26 + 40; from = { x: cellSX(s.x), y: cellSY(s.row) }; vi++; }
        else {
          const e = vabl.find(q => q.c === ev.c && !q.leave);
          launch = Math.max(t0, e ? e.arrive : t0); from = null; if (e) e.leave = true;
          var entry = e;
        }
        const ta = Math.max(launch + FL, lastOp + GAP); lastOp = ta;
        const c = ev.c;
        if (op.from === 'a') {
          const e = entry; const lt = ta - FL;
          at(lt, () => { const idx = vabl.indexOf(e); const fx = ablX(Math.max(0, idx)), fy = yAbl + 3; if (idx >= 0) vabl.splice(idx, 1); spawnFlight(c, fx, fy, lt, ta, op); });
        } else spawnFlight(c, from.x, from.y, launch, ta, op);
        if (op.k === 'abl') {
          const e = { c, arrive: ta, sx: vabl.length }; vabl.push(e);
          at(ta, () => { SND.ablage(); if (S.A - vabl.length <= 1) act.ablWarn = now; tipOnce('abl', 'Keine Lore für diese Farbe frei: die Steine warten auf der <b>Ablage</b>. Wird eine Lore leer, tippe sie dort an, dann laden sie um. Passt nichts mehr auf die Ablage, steckst du fest.'); });
        } else {
          const ci = op.cart, n = op.n;
          at(ta, () => { const k = vcarts[ci]; if (!k) return; k.c = c; k.n = n; k.bump = now; SND.clink(n); burst(k.x + 12, yCarts + 8, gemCols(c), 3, 26, 260); });
        }
      } else if (op.k === 'full') {
        const tf = lastOp + 150; lastOp = tf + 520;
        const ci = op.cart, joker = op.joker;
        at(tf, () => cartFull(ci, joker));
      }
    }
    ev.broke.forEach(b => at(t0 + 70, () => { burst(cellSX(b.x) + 8, cellSY(b.row) + 8, ROCKCOL, 12, 45, 480); }));
    if (ev.broke.length) at(t0 + 70, () => SND.crumble());
    ev.cracked.forEach(b => at(t0 + 70, () => { const c = cells.get(b.id); if (c) { c.shake = now; c.glintAt = now; } burst(cellSX(b.x) + 8, cellSY(b.row) + 8, ['#6d83ad', '#a9bde0'], 6, 36); SND.tok(); tipOnce('granite', 'Granit mit Eisenbändern hält <b>zwei</b> Schläge aus.'); }));
    ev.opened.forEach(b => at(t0 + 90, () => { const c = cells.get(b.id); if (c) c.glintAt = now; burst(cellSX(b.x) + 8, cellSY(b.row) + 8, ['#ffffff', '#8cf2ff', '#ffa8e0'], 10, 44); SND.crack(); }));
    ev.crumble.forEach(b => at(t0 + 220, () => burst(cellSX(b.x) + 8, yGrid + 4, ROCKCOL, 10, 40, 500)));
    if (ev.crumble.length) at(t0 + 220, () => SND.crumble());
    ev.newCart.forEach(() => {
      const tn = Math.max(lastOp, t0 + 400) + 150; lastOp = tn + 300;
      at(tn, () => { vcarts.push({ c: -1, n: 0, joker: false, x: -30, bump: 0 }); SND.newCart(); centerText('NEUE LORE!', '#8cf2ff'); act.hop = [now, now + 90]; tipOnce('newcart', 'Je tiefer du kommst, desto mehr Platz brauchst du: <b>eine weitere Lore</b> ist da.'); });
    });
    if (src.length) at(t0 + 330, () => SND.thud(Math.min(1, 0.4 + src.length * 0.08)));
    if (src.length >= 7) at(t0 + 60, () => doShake(2));
    at(Math.max(lastOp, t0 + 460) + 180, checkEnd);
  }
  function spawnFlight(c, x0, y0, t0, t1, op) { flights.push({ c, x0, y0, t0, t1, op, vcart: op.k === 'gem' ? op.cart : -1, slot: op.k === 'abl' ? vabl.length : -1, r: Math.random() }); }
  function cartFull(i, joker) {
    const k = vcarts[i]; if (!k) return;
    ghosts.push({ c: k.c, n: k.n, joker: k.joker, x: k.x, t: now });
    if (joker) vcarts.splice(i, 1); else vcarts[i] = { c: -1, n: 0, joker: false, x: -34, bump: 0 };
    SND.cartFull(); doShake(1);
    burst(k.x + 12, yCarts + 8, (k.c >= 0 ? gemCols(k.c) : ['#fff']).concat(['#ffffff', '#ffd34d']), 22, 70, 650);
    floatText('VOLL!', k.x + 12, yCarts - 6, '#ffd34d', 1, 900);
    act.hop = [now, now + 70]; save.stats.carts++;
  }
  function noteColors() {
    for (let x = 0; x < C.W; x++) {
      const col = S.cols[x];
      for (let i = 0; i < col.length; i++) {
        if (!C.isLit(S, C.rowOf(S, x, i))) break;
        const t = col[i];
        if (C.isGem(t) && !seenCol.has(t)) { seenCol.add(t); at(now + 500, () => centerText('NEU: ' + G.GEMS[t].name.toUpperCase(), G.GEMS[t].pal[3])); }
        if (C.isGeode(t)) tipOnce('geode', 'Eine <b>Geode</b>: Ihre Farbe siehst du erst, wenn du sie antippst oder daneben abbaust.');
      }
    }
  }
  function checkEnd() {
    if (ended || overlay) return;
    if (now < lastOp) { at(lastOp + 150, checkEnd); return; }
    if (C.isWon(S)) return win();
    if (!C.validMoves(S).length && !C.hasFree(S)) stuck();
  }

  /* ---------- Werkzeuge ---------- */
  function idle() { return now >= lastOp && now >= lockUntil && !ended; }
  function useTool(id) {
    if (!idle()) return false;
    if (!(save.inv[id] > 0)) { SND.nope(); floatText('KEINS MEHR DA', AW / 2, yTools - 6, '#ff7a8a'); return false; }
    if (id === 'undo') {
      if (!undoStack.length) { SND.nope(); floatText('NOCH KEIN ZUG', AW / 2, yTools - 6, '#ff7a8a'); return false; }
      S = restore(undoStack.pop()); gen++; timeline = []; flights = []; ghosts = []; rebuildVisuals(false);
      SND.whoosh(); SND.meow(false); act.hop[1] = now; burst(OX + 20, yPlank - 8, ['#cf6d2e', '#f6bd88'], 10, 40);
    } else if (id === 'eye') {
      if (!C.useEye(S)) { SND.nope(); floatText('SCHON HELL', AW / 2, yTools - 6, '#ff7a8a'); return false; }
      SND.eye(); SND.meow(false); act.eyeGlow = now; act.hop[1] = now; undoStack = [];
      for (const c of cells.values()) if (c.tr >= S.top + S.L + S.V && c.tr < S.reveal) c.glintAt = now + (c.tr - S.top - S.L - S.V) * 90 + 150;
    } else if (id === 'dyn') {
      if (!S.abl.length) { SND.nope(); floatText('ABLAGE IST LEER', AW / 2, yTools - 6, '#ff7a8a'); return false; }
      vabl.forEach((e, i) => burst(ablX(i) + 8, yAbl + 10, gemCols(e.c).concat(['#ffd34d', '#ffffff']), 14, 90, 700));
      C.useDynamite(S); vabl = []; undoStack = []; SND.boom(); doShake(4); buzz([40, 30, 60]);
      const ev = C.newEv(); C.normalize(S, ev); playEv(ev, []); syncCells(100);
    } else if (id === 'cart') {
      if (!C.useJoker(S)) { SND.nope(); floatText('IST SCHON DA', AW / 2, yTools - 6, '#ff7a8a'); return false; }
      vcarts.push({ c: -1, n: 0, joker: true, x: -30, bump: 0 }); SND.newCart(); undoStack = []; centerText('GOLDLORE!', '#ffd34d');
    }
    floatText(TOOLNAME[id].toUpperCase(), AW / 2, yTools - 8, '#ffd34d', 1, 1300);
    save.inv[id]--; usedTool = true; buzz(15); saveCur();
    at(now + 400, checkEnd);
    return true;
  }

  /* Warum ein Helfer gerade nichts bringt (oder null, wenn er einsetzbar ist) */
  function toolBlock(id) {
    if (!(save.inv[id] > 0)) return 'Davon hast du gerade keins. Neue stecken in Truhen.';
    if (id === 'undo' && !undoStack.length) return 'Gerade gibt es keinen Zug zum Zurücknehmen.';
    if (id === 'eye' && (S.reveal >= S.top + S.L + S.V + C.EYE || ![...cells.values()].some(c => c.tr >= C.visTo(S)))) return 'Hier liegt nichts mehr im Dunkeln.';
    if (id === 'dyn' && !S.abl.length) return 'Die Ablage ist leer, es gibt nichts zu sprengen.';
    if (id === 'cart' && S.carts.some(k => k.j)) return 'Die Goldlore steht schon da.';
    return null;
  }

  /* ---------- Ende eines Schachts ---------- */
  function win() {
    ended = true; save.cur = null; save.stats.wins++;
    const carts = S.delivered; let bonus = null;
    if (!usedTool && levelN >= 3) { bonus = BAR[(levelN * 7) % 4]; save.inv[bonus] = Math.min(9, (save.inv[bonus] || 0) + 1); }
    const before = { pic: save.pic, filled: save.filled };
    let add = carts * 3, done = null;
    save.filled += add;
    if (save.filled >= 256) { done = save.pic; save.filled -= 256; save.pic++; }
    if (levelN >= save.level) save.level = levelN + 1;
    persist();
    SND.win(); buzz([20, 60, 20, 60, 40]);
    for (let i = 0; i < (calm() ? 12 : 40); i++) at(now + i * 40, () => burst(OX + Math.random() * 112, yGrid + Math.random() * 60, G.GEMS[(Math.random() * 8) | 0].pal.slice(2), 6, 80, 900));
    for (let i = 0; i < 5; i++) at(now + i * 260, () => { act.hop = [now, now + 60]; });
    centerText('GESCHAFFT!', '#ffd34d');
    at(now + 1700, () => showWin(carts, bonus, before, done));
  }
  function stuck() {
    if (overlay) return;
    SND.stuck(); save.stats.fails++; persist();
    showStuck();
  }

  /* ---------- Zeichnen ---------- */
  function sprOf(c) {
    const t = c.t;
    if (C.isGem(t)) return SP.gem[t];
    if (t === C.ROCK) return c.cracked ? SP.cracked : SP.rock[c.id % 3];
    if (t === C.GRANITE) return SP.granite;
    if (C.isGeode(t)) return SP.geode;
    return SP.chest;
  }
  function dimOf(c) {
    const t = c.t;
    if (C.isGem(t)) return SP.gemDim[t];
    if (t === C.ROCK) return SP.rockDim; if (t === C.GRANITE) return SP.graniteDim; if (C.isGeode(t)) return SP.geodeDim;
    return SP.chestDim;
  }
  const big = {};
  function bigText(str, x, y, col, scale, alpha) {
    const key = str + col; let c = big[key];
    if (!c) { c = big[key] = G.cv(G.textW(str) + 2, 7); const g = c.getContext('2d'); G.text(g, str, 1, 1, '#0a0814'); G.text(g, str, 0, 1, '#0a0814'); G.text(g, str, 1, 0, '#0a0814'); G.text(g, str, 0, 0, col); }
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.drawImage(c, Math.round(x - c.width * scale / 2), Math.round(y), c.width * scale, c.height * scale);
    ctx.globalAlpha = 1;
  }
  function tile(img, x, y, w, h, oy) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const o = ((oy % 32) + 32) % 32;
    for (let ty = y - o; ty < y + h; ty += 32) for (let tx = x - (((x % 32) + 32) % 32); tx < x + w; tx += 32) ctx.drawImage(img, tx, ty);
    ctx.restore();
  }
  function hopY(t0) { const u = (now - t0) / 320; return u > 0 && u < 1 ? -Math.round(Math.sin(u * Math.PI) * 5) : 0; }

  function draw() {
    const g = ctx; g.imageSmoothingEnabled = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#0a0814'; g.fillRect(0, 0, AW, AH);
    if (!S) return;
    let sx = 0, sy = 0; if (shake > 0.2) { sx = Math.round((Math.random() - 0.5) * shake); sy = Math.round((Math.random() - 0.5) * shake); }
    g.translate(sx, sy);
    const camPx = Math.round(cam * 16);
    // Rückwand des Schachts
    tile(SP.wall, OX - 1, 0, 114, yCarts + 6, camPx);
    // Laternenschein hinter den Figuren
    const fl = 0.5 + 0.06 * Math.sin(now / 170) + 0.04 * Math.sin(now / 67);
    g.globalAlpha = Math.min(1, fl * 1.5); g.drawImage(SP.glowWarm, OX + 56 - 34, yPlank - 46); g.drawImage(SP.glowWarm, OX + 100 - 34, yPlank - 56);
    g.globalAlpha = fl; g.drawImage(SP.glowWarm, OX + 16 - 34, yPlank - 44); g.globalAlpha = 1;

    /* --- Gestein --- */
    g.save(); g.beginPath(); g.rect(OX - 1, yGrid, 114, yCarts + 4 - yGrid); g.clip();
    const litTo = S.top + S.L, visTo = C.visTo(S);
    // Adern: leuchtende Stege zwischen gleichfarbigen Nachbarn
    for (let x = 0; x < C.W; x++) {
      const col = S.cols[x];
      for (let i = 0; i < col.length; i++) {
        const row = C.rowOf(S, x, i); if (row >= litTo) break;
        const t = col[i]; if (!C.isGem(t)) continue;
        const c = cells.get(S.ids[x][i]); if (!c || c.row !== c.tr) continue;
        const X = cellSX(x), Y = yGrid + row * 16 - camPx, pal = G.GEMS[t].pal;
        if (x < 6 && C.typeAt(S, x + 1, row) === t) { const d = cells.get(S.ids[x + 1][C.idxOf(S, x + 1, row)]); if (d && d.row === d.tr) { g.fillStyle = pal[0]; g.fillRect(X + 11, Y + 5, 10, 6); g.fillStyle = pal[1]; g.fillRect(X + 11, Y + 6, 10, 4); g.fillStyle = pal[2]; g.fillRect(X + 11, Y + 7, 10, 2); } }
        if (i + 1 < col.length && col[i + 1] === t && row + 1 < litTo) { const d = cells.get(S.ids[x][i + 1]); if (d && d.row === d.tr) { g.fillStyle = pal[0]; g.fillRect(X + 5, Y + 11, 6, 10); g.fillStyle = pal[1]; g.fillRect(X + 6, Y + 11, 4, 10); g.fillStyle = pal[2]; g.fillRect(X + 7, Y + 11, 2, 10); } }
      }
    }
    for (const c of cells.values()) {
      let X = cellSX(c.x), Y = yGrid + Math.round(c.row * 16) - camPx;
      if (Y > yCarts + 6 || Y < yGrid - 18) continue;
      const lit = c.tr < litTo;
      if (lit && !c.wasLit) { c.wasLit = true; if (!c.glintAt || c.glintAt < now - 400) c.glintAt = now + c.x * 28; }
      if (!lit) c.wasLit = false;
      if (c.shake && now - c.shake < 260) X += Math.round(Math.sin((now - c.shake) / 22) * 1.6);
      if (lit) {
        const pr = press && press.has(c.id);
        g.drawImage(sprOf(c), X, Y - (pr ? 1 : 0));
        if (pr && C.isGem(c.t)) { g.globalAlpha = 0.4; g.drawImage(SP.gemFlash[c.t], X, Y - 1); g.globalAlpha = 1; }
        if (c.glintAt && now >= c.glintAt && now - c.glintAt < 280 && C.isGem(c.t)) { g.globalAlpha = 0.7 * (1 - (now - c.glintAt) / 280); g.drawImage(SP.gemFlash[c.t], X, Y); g.globalAlpha = 1; }
      } else if (c.tr < visTo) {
        g.drawImage(dimOf(c), X, Y);
        if (c.glintAt && now >= c.glintAt && now - c.glintAt < 400 && C.isGem(c.t)) { g.globalAlpha = 0.6 * (1 - (now - c.glintAt) / 400); g.drawImage(SP.gem[c.t], X, Y); g.globalAlpha = 1; }
      } else g.drawImage(SP.shadow[c.id % 3], X, Y);
    }
    // Funkeln
    for (const tw of twinkles) { const u = (now - tw.t) / 420; if (u < 0 || u > 1) continue; const f = u < 0.33 || u > 0.66 ? 0 : 1; const s = SP.sparkle[f]; g.drawImage(s, tw.x - (s.width >> 1), tw.y - camPx - (s.height >> 1)); }
    g.drawImage(fadeLow, 0, yCarts + 6 - fadeLow.height);
    g.restore();

    /* --- Seitenwände --- */
    tile(SP.side, 0, 0, OX - 1, yCarts + 6, camPx); tile(SP.side, OX + 113, 0, AW - OX - 113, yCarts + 6, camPx);
    g.fillStyle = '#17122c'; g.fillRect(OX - 2, 0, 1, yCarts + 6); g.fillRect(OX + 113, 0, 1, yCarts + 6);
    g.fillStyle = '#4a3f74'; g.fillRect(OX - 3, 0, 1, yCarts + 6); g.fillRect(OX + 114, 0, 1, yCarts + 6);
    g.drawImage(fadeLow, 0, yCarts + 6 - fadeLow.height);

    /* --- Plattform, Jacob, Mae --- */
    for (let y = 0; y < yPlank; y += 2) { g.fillStyle = (y >> 1) % 2 ? '#c9a36b' : '#8a6a3a'; g.fillRect(OX + 3, y, 2, 2); g.fillRect(OX + 107, y, 2, 2); }
    g.fillStyle = '#0d0a18'; g.fillRect(OX - 3, yPlank - 1, 118, 6);
    g.fillStyle = '#d1913c'; g.fillRect(OX - 2, yPlank, 116, 1); g.fillStyle = '#a8672a'; g.fillRect(OX - 2, yPlank + 1, 116, 2); g.fillStyle = '#6b3f18'; g.fillRect(OX - 2, yPlank + 3, 116, 1);
    for (let x = OX + 12; x < OX + 112; x += 19) { g.fillStyle = '#6b3f18'; g.fillRect(x, yPlank + 1, 1, 2); }
    // Laterne
    g.globalAlpha = 0.8 + 0.2 * Math.sin(now / 90); g.drawImage(SP.glowSmall, OX + 100 - 12, yPlank - 21 - 12); g.globalAlpha = 1;
    g.fillStyle = '#0d0a18'; g.fillRect(OX + 99, yPlank - 30, 9, 1); g.drawImage(SP.lantern, OX + 96, yPlank - 29);
    const bob = Math.sin(now / 520) > 0 ? 0 : 1;
    const sw = now - act.swing;
    // Mae (links, gespiegelt)
    const catFrame = now - act.blink < 140 ? 1 : (now % 2600) < 420 ? 2 : 0;
    const mh = hopY(act.hop[1]), jh = hopY(act.hop[0]);
    g.save(); g.translate(OX + 30, 0); g.scale(-1, 1); g.drawImage(SP.mae[catFrame], 0, yPlank - 16 + mh); g.restore();
    if (now - act.eyeGlow < 900) { g.globalAlpha = 1 - (now - act.eyeGlow) / 900; g.drawImage(SP.glowSmall, OX + 30 - 6 - 12, yPlank - 16 + 7 - 12 + mh); g.globalAlpha = 1; }
    const jy = yPlank - 22 + bob + jh + (sw < 150 ? 1 : 0);
    g.drawImage(SP.jacob, OX + 48, jy);
    if (sw < 150) g.drawImage(SP.pickDown, OX + 61, jy + 12); else g.drawImage(SP.pick, OX + 61, jy + 6);
    if (now - act.heart < 900) { const u = (now - act.heart) / 900; g.globalAlpha = 1 - u; g.drawImage(SP.heart, act.heartX, Math.round(yPlank - 24 - u * 12)); g.globalAlpha = 1; }

    /* --- Kopfzeile --- */
    g.fillStyle = 'rgba(10,8,20,.72)'; g.fillRect(0, 0, AW, yHud + 9);
    G.text(g, 'SCHACHT ' + levelN, OX - 2, yHud, '#eef6ff', '#0a0814');
    const depth = Math.min(S.R, S.top), bx = OX + 45, bw = 26;
    g.fillStyle = '#0a0814'; g.fillRect(bx - 1, yHud - 1, bw + 2, 7); g.fillStyle = '#2c2556'; g.fillRect(bx, yHud, bw, 5);
    const fw = Math.round(bw * depth / S.R);
    g.fillStyle = '#22d1ee'; g.fillRect(bx, yHud, fw, 5); g.fillStyle = '#8cf2ff'; g.fillRect(bx, yHud, fw, 1);
    for (let i = S.unlocked; i < S.cartRows.length; i++) { g.fillStyle = '#ffd34d'; g.fillRect(bx + Math.round(bw * S.cartRows[i] / S.R), yHud - 1, 1, 7); }
    G.text(g, depth + '/' + S.R + 'M', bx + bw + 3, yHud, '#8cf2ff', '#0a0814');
    g.drawImage(SP.menu, OX + 114 - 11, yHud - 2);

    /* --- Loren --- */
    g.fillStyle = '#0a0814'; g.fillRect(0, yCarts + 6, AW, AH - yCarts - 6); g.fillStyle = '#15112a'; g.fillRect(0, yCarts + 8, AW, 19);
    g.fillStyle = '#3a315c'; g.fillRect(0, yCarts + 27, AW, 1); g.fillStyle = '#8a93a8'; g.fillRect(0, yCarts + 26, AW, 1);
    for (let x = (OX % 8) - 8; x < AW; x += 8) { g.fillStyle = '#5a3a1e'; g.fillRect(x, yCarts + 28, 4, 2); }
    const drawCart = (k, x, y) => {
      x = Math.round(x);
      if (k.c >= 0) g.drawImage(SP.gem[k.c], x + 4, y - 9 - Math.round(3 * k.n / S.C));
      g.drawImage(k.joker ? SP.cartGold : SP.cart, x, y);
      if (k.c >= 0) { const s = k.n + '/' + S.C; G.text(g, s, x + 12 - (G.textW(s) >> 1), y + 5, '#ffffff', k.joker ? '#8a5a00' : '#2c3344'); }
    };
    vcarts.forEach((k, i) => { drawCart(k, k.x, yCarts + 10 - (now - k.bump < 90 ? 1 : 0)); void i; });
    ghosts.forEach(k => { const u = (now - k.t) / 600; drawCart(k, k.x + u * u * (AW + 40), yCarts + 10); });

    /* --- Ablage --- */
    const aw = S.A * 18 + 2, ax = Math.round(AW / 2 - aw / 2), warn = now - (act.ablWarn || 0) < 500 && Math.floor(now / 90) % 2 === 0;
    g.fillStyle = warn ? '#f5284f' : '#3b3270'; g.fillRect(ax - 1, yAbl, aw + 2, 20); g.fillStyle = '#17122c'; g.fillRect(ax, yAbl + 1, aw, 18);
    for (let i = 0; i < S.A; i++) { g.fillStyle = '#0a0814'; g.fillRect(ax + 2 + i * 18, yAbl + 2, 16, 16); g.fillStyle = '#231d42'; g.fillRect(ax + 2 + i * 18, yAbl + 17, 16, 1); }
    if (!vabl.length) G.text(g, 'ABLAGE', Math.round(AW / 2 - 11), yAbl + 8, '#2c2556');
    vabl.forEach((e, i) => { if (now < e.arrive) return; e.sx += (i - e.sx) * 0.3; g.drawImage(SP.gem[e.c], Math.round(ablX(0) + e.sx * 18), yAbl + 2); });
    if (S.A - S.abl.length <= 1 && S.abl.length && Math.floor(now / 400) % 2 === 0) { g.fillStyle = '#f5284f'; g.fillRect(ax - 1, yAbl, aw + 2, 1); g.fillRect(ax - 1, yAbl + 19, aw + 2, 1); }

    /* --- Helfer --- */
    BAR.forEach((id, i) => {
      const r = toolRect(i), n = save.inv[id] || 0;
      g.fillStyle = '#0a0814'; g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle = n ? '#2c2556' : '#17122c'; g.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      g.fillStyle = n ? '#4a3f74' : '#231d42'; g.fillRect(r.x + 1, r.y + 1, r.w - 2, 1);
      g.globalAlpha = n ? 1 : 0.3; g.drawImage(SP.tool[id], r.x + 2, r.y + 2); g.globalAlpha = 1;
      G.text(g, String(n), r.x + r.w - 6, r.y + r.h - 7, n ? '#ffd34d' : '#6a618f', '#0a0814');
    });

    /* --- fliegende Steine, Partikel, Texte --- */
    for (const f of flights) {
      if (now < f.t0) continue;
      let x1, y1;
      if (f.vcart >= 0) { const k = vcarts[f.vcart]; x1 = (k ? k.x : AW / 2) + 4; y1 = yCarts + 1; } else { x1 = ablX(Math.min(S.A - 1, Math.max(0, vabl.findIndex(e => e.arrive === f.t1)))); y1 = yAbl + 2; }
      const D = f.t1 - f.t0, e = now - f.t0; let x, y;
      if (D <= 520) { const u = Math.min(1, e / D), v = u * u * (3 - 2 * u); const mx = (f.x0 + x1) / 2 + (f.r - 0.5) * 24, my = Math.min(f.y0, y1) - 22; x = (1 - v) * (1 - v) * f.x0 + 2 * v * (1 - v) * mx + v * v * x1; y = (1 - v) * (1 - v) * f.y0 + 2 * v * (1 - v) * my + v * v * y1; }
      else {
        const hx = (f.x0 + x1) / 2 + (f.r - 0.5) * 30, hy = yCarts - 22 - f.r * 14;
        if (e < 260) { const u = e / 260, v = 1 - (1 - u) * (1 - u); x = f.x0 + (hx - f.x0) * v; y = f.y0 + (hy - f.y0) * v; }
        else if (e < D - 170) { x = hx; y = hy + Math.sin(now / 140 + f.r * 6) * 1.5; }
        else { const u = Math.min(1, (e - (D - 170)) / 170), v = u * u; x = hx + (x1 - hx) * v; y = hy + (y1 - hy) * v; }
      }
      g.drawImage(SP.gem[f.c], Math.round(x), Math.round(y));
    }
    for (const p of parts) { const u = (now - p.t) / p.life; if (u >= 1) continue; const dt = (now - p.t) / 1000; g.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1; g.fillStyle = p.col; g.fillRect(Math.round(p.x + p.vx * dt), Math.round(p.y + p.vy * dt + 0.5 * p.g * dt * dt), p.s, p.s); }
    g.globalAlpha = 1;
    for (const t of texts) { const u = (now - t.t) / t.dur; if (u >= 1) continue; const pop = t.scale > 1 ? Math.min(1, u * 8) : 1; bigText(t.str, t.x, t.y - u * (t.scale > 1 ? 6 : 12) - (1 - pop) * 4, t.col, t.scale, u > 0.75 ? (1 - u) / 0.25 : 1); }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  function toolRect(i) { const w = 24, gap = 5, tot = 4 * w + 3 * gap; return { x: Math.round(AW / 2 - tot / 2) + i * (w + gap), y: yTools, w, h: 20 }; }

  /* ---------- Schleife ---------- */
  let lastT = 0, twT = 0, clockOff = 0;
  function frame(t) { tick(t + clockOff); draw(); requestAnimationFrame(frame); }
  function tick(t) {
    const dt = Math.min(50, t - lastT || 16); lastT = t; now = t;
    if (timeline.length) {
      timeline.sort((a, b) => a.t - b.t);
      while (timeline.length && timeline[0].t <= now) { const e = timeline.shift(); if (e.gen === gen) { try { e.fn(); } catch (err) { if (DEBUG) console.error(err); } } }
    }
    if (S) {
      const target = Math.min(S.top, Math.max(0, S.R - 2));
      cam += (target - cam) * Math.min(1, dt * 0.007); if (Math.abs(target - cam) < 0.01) cam = target;
      for (const c of cells.values()) {
        if (c.row < c.tr) { if (now < c.wait) continue; c.vy += dt * 0.00009; c.row += c.vy * dt; if (c.row >= c.tr) { c.row = c.tr; c.vy = 0; } }
        else if (c.row > c.tr) c.row = c.tr;
      }
      vcarts.forEach((k, i) => { const tx = cartX(i, vcarts.length); k.x += (tx - k.x) * Math.min(1, dt * 0.012); if (Math.abs(tx - k.x) < 0.5) k.x = tx; });
      flights = flights.filter(f => now < f.t1); ghosts = ghosts.filter(k => now - k.t < 600);
      parts = parts.filter(p => now - p.t < p.life); texts = texts.filter(q => now - q.t < q.dur); twinkles = twinkles.filter(q => now - q.t < 420);
      shake *= Math.pow(0.86, dt / 16);
      if (now - twT > (calm() ? 900 : 260)) {
        twT = now; const lit = [...cells.values()].filter(c => c.tr < S.top + S.L && C.isGem(c.t) && c.row === c.tr);
        if (lit.length) { const c = lit[(Math.random() * lit.length) | 0]; twinkles.push({ x: cellSX(c.x) + 4 + ((Math.random() * 5) | 0), y: yGrid + c.row * 16 + 4 + ((Math.random() * 5) | 0), t: now }); }
        if (Math.random() < 0.05) act.blink = now;
      }
    }
  }

  /* ---------- Eingabe ---------- */
  let down = null;
  const toAp = e => ({ x: e.clientX / PX, y: e.clientY / PX });
  function veinIds(x, row) {
    const i = C.idxOf(S, x, row); if (i < 0 || i >= S.cols[x].length) return null;
    const v = C.veinAt(S, x, i); if (!v) return null; return new Set(v.cells.map(([cx, ci]) => S.ids[cx][ci]));
  }
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); SND.init(); if (!S || overlay) return;
    const p = toAp(e); down = p;
    if (p.x >= OX && p.x < OX + 112 && p.y >= yGrid && p.y < yCarts + 4) { const x = Math.floor((p.x - OX) / 16), row = Math.floor((p.y - yGrid + Math.round(cam * 16)) / 16); press = veinIds(x, row); }
  });
  canvas.addEventListener('pointermove', e => { if (down) { const p = toAp(e); if (Math.hypot(p.x - down.x, p.y - down.y) > 10) { down = null; press = null; } } });
  canvas.addEventListener('pointercancel', () => { down = null; press = null; });
  canvas.addEventListener('pointerup', e => {
    e.preventDefault(); SND.init(); press = null; if (!down || !S || overlay) { down = null; return; }
    const p = toAp(e); down = null; tap(p.x, p.y);
  });
  function tap(x, y) {
    if (ended) return;
    if (y < yHud + 12 && x > OX + 96) { SND.ui(); return showPause(); }
    // Mae und Jacob streicheln
    if (y > yPlank - 20 && y < yPlank + 2) {
      if (x >= OX + 12 && x < OX + 32) { SND.meow(false); act.hop[1] = now; act.heart = now; act.heartX = OX + 19; buzz(8); if (Math.random() < 0.4) SND.purr(); return; }
      if (x >= OX + 46 && x < OX + 66) { act.hop[0] = now; act.heart = now; act.heartX = OX + 53; SND.ui(); return; }
    }
    for (let i = 0; i < 4; i++) { const r = toolRect(i); if (x >= r.x - 2 && x < r.x + r.w + 2 && y >= r.y - 2 && y < r.y + r.h + 3) { SND.ui(); buzz(8); showTool(BAR[i]); return; } }
    if (y >= yAbl - 2 && y < yAbl + 22) { const i = Math.floor((x - ablX(0)) / 18); if (i >= 0 && i < S.abl.length && vabl[i]) doAbl(vabl[i].c); return; }
    if (x >= OX && x < OX + 112 && y >= yGrid && y < yCarts + 4) {
      if (now < lockUntil) return;
      tapCell(Math.floor((x - OX) / 16), Math.floor((y - yGrid + Math.round(cam * 16)) / 16));
    }
  }

  /* ---------- Hinweise ---------- */
  let tipTimer = 0;
  function showTip(html) { tipEl.innerHTML = html + '<small>Tippen zum Schließen</small>'; tipEl.hidden = false; clearTimeout(tipTimer); }
  function hideTip() { tipEl.hidden = true; }
  function tipOnce(key, html) { if (save.seen[key]) return; save.seen[key] = 1; persist(); showTip(html); }
  tipEl.addEventListener('pointerdown', e => { e.preventDefault(); hideTip(); });
  function levelTips() {
    if (overlay) return;
    if (levelN === 1) tipOnce('l1', 'Tippe auf einen Edelstein: Die ganze <b>Ader</b> gleicher Farbe löst sich und fliegt in eine Lore. Ist eine Lore voll, fährt sie ab. Räum den Schacht leer!');
    else if (levelN === 2) tipOnce('l2', 'Jetzt gibt es <b>mehr Farben als Loren</b>. Eine Lore bleibt bei ihrer Farbe, bis sie voll ist. Schau also erst, wovon genug da ist.');
    else if (!save.seen.dusk) tipOnce('dusk', 'Unter dem Laternenschein liegen zwei Reihen im <b>Dämmerlicht</b>: Du siehst schon, was kommt, kannst es aber noch nicht abbauen. Plan damit voraus!');
    else if (levelN >= 4) tipOnce('pet', 'Tipp: Mae lässt sich gern streicheln.');
  }

  /* ---------- Menüs ---------- */
  function open(html, cls) {
    close(); overlay = document.createElement('div'); overlay.className = 'ov ' + (cls || ''); overlay.innerHTML = html; ui.appendChild(overlay); hideTip();
    return overlay;
  }
  function close() { if (overlay) { overlay.remove(); overlay = null; } }
  function on(sel, fn) { overlay.querySelectorAll(sel).forEach(el => el.addEventListener('click', e => { SND.init(); SND.ui(); buzz(8); fn(e, el); })); }
  function pixCanvas(src, cls) { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.className = 'pix ' + (cls || ''); c.getContext('2d').drawImage(src, 0, 0); return c; }
  function picInfo(i) { const p = G.PICS[i]; if (p) return CFG.bilder[p.id] || { titel: p.id, text: '' }; return { titel: 'Kristallblüte Nr. ' + (i - G.PICS.length + 1), text: 'Gewachsen aus lauter vollen Loren.' }; }
  function picOrder(i) { const r = C.rng(i * 7 + 3); const a = []; for (let k = 0; k < 256; k++) a.push(k); for (let k = 255; k > 0; k--) { const j = (r() * (k + 1)) | 0; const t = a[k]; a[k] = a[j]; a[j] = t; } return a; }

  function showGift() {
    open(`<div class="panel"><canvas class="pix gift"></canvas><h2>Ein Geschenk für ${CFG.fuer}</h2><p class="sub">von ${CFG.von}</p><button class="btn pk" data-a="open">Auspacken</button></div>`, 'solid');
    const c = overlay.querySelector('.gift'); c.width = SP.gift.width; c.height = SP.gift.height; c.getContext('2d').drawImage(SP.gift, 0, 0);
    on('[data-a=open]', () => {
      SND.chest();
      open(`<div class="panel"><h2>${CFG.geschenkTitel}</h2>${CFG.geschenkText.map(t => `<p class="txt">${t}</p>`).join('')}<p class="sign">${CFG.geschenkGruss}</p><button class="btn" data-a="go">Los geht's</button></div>`, 'solid');
      on('[data-a=go]', () => { save.gift = true; persist(); close(); levelTips(); at(now + 500, checkEnd); });
    });
  }
  function showHome() {
    open(`<div class="home"><canvas class="pix logo"></canvas><div class="for">für ${CFG.fuer}</div>
      <button class="btn" data-a="play">${save.cur && save.cur.n ? 'Weitergraben' : 'Losgraben'} · Schacht ${levelN}</button>
      <button class="btn ghost" data-a="gal">Galerie</button>
      <div class="row"><button class="btn ghost" data-a="how">So geht's</button><button class="btn ghost" data-a="set">Einstellungen</button></div></div>`, 'clear');
    const l = G.logo(), c = overlay.querySelector('.logo'); c.width = l.width; c.height = l.height; c.getContext('2d').drawImage(l, 0, 0);
    on('[data-a=play]', () => { close(); levelTips(); at(now + 500, checkEnd); });
    on('[data-a=gal]', () => showGallery(showHome)); on('[data-a=how]', () => showHow(showHome)); on('[data-a=set]', () => showSettings(showHome));
  }
  function showPause() {
    open(`<div class="panel"><h2>Pause</h2><p class="sub">Schacht ${levelN} · ${Math.min(S.R, S.top)} von ${S.R} m</p>
      <button class="btn" data-a="go">Weiter</button>
      <button class="btn ghost" data-a="re">Schacht neu beginnen</button>
      <div class="row"><button class="btn ghost" data-a="gal">Galerie</button><button class="btn ghost" data-a="how">So geht's</button></div>
      <button class="btn ghost" data-a="set">Einstellungen</button></div>`);
    on('[data-a=go]', () => { close(); at(now + 300, checkEnd); }); on('[data-a=re]', () => { close(); save.cur = null; startLevel(levelN, false); });
    on('[data-a=gal]', () => showGallery(showPause)); on('[data-a=how]', () => showHow(showPause)); on('[data-a=set]', () => showSettings(showPause));
  }
  function showSettings(back) {
    const row = (k, label) => `<div class="set"><span>${label}</span><button class="tg ${save.set[k] ? 'on' : ''}" data-k="${k}" aria-label="${label}"></button></div>`;
    open(`<div class="panel"><h2>Einstellungen</h2>${row('sfx', 'Geräusche')}${row('music', 'Musik')}${row('haptic', 'Vibration')}${row('calm', 'Ruhige Effekte')}
      <p class="sub">Ruhige Effekte: weniger Funken, kein Wackeln.</p><button class="btn" data-a="ok">Fertig</button></div>`);
    on('.tg', (e, el) => { const k = el.dataset.k; save.set[k] = !save.set[k]; el.classList.toggle('on', save.set[k]); if (k === 'sfx' || k === 'music') SND.set(k, save.set[k]); persist(); });
    on('[data-a=ok]', back || close);
  }
  function showHow(back) {
    open(`<div class="panel"><h2>So geht's</h2><div class="how"><ul>
      <li>Tippe eine <b>Ader</b> an: Alle verbundenen Steine einer Farbe fliegen in die Lore dieser Farbe.</li>
      <li>Eine Lore nimmt nur <b>eine Farbe</b>, bis sie voll ist. Dann fährt sie ab und kommt leer zurück.</li>
      <li>Ohne passende Lore landen Steine auf der <b>Ablage</b>. Passt eine Ader dort nicht mehr hin, kannst du sie nicht abbauen.</li>
      <li>Die Laterne beleuchtet nur ein paar Reihen. Die zwei Reihen darunter siehst du schon im <b>Dämmerlicht</b>, abbauen kannst du sie erst, wenn du tiefer kommst.</li>
      <li><b>Fels</b> bricht, wenn du daneben abbaust. <b>Geoden</b> und <b>Truhen</b> tippst du einfach an.</li>
      <li>Geht kein Zug mehr, helfen Maes Pfote, das Katzenauge, Dynamit und die Goldlore. Tippe einen Helfer an, dann steht dort, was er macht.</li></ul></div><button class="btn" data-a="ok">Alles klar</button></div>`);
    on('[data-a=ok]', back || close);
  }
  /* Helfer erst erklären, dann einsetzen */
  function showTool(id, back) {
    const why = toolBlock(id), n = save.inv[id] || 0;
    open(`<div class="panel"><canvas class="pix toolpic" width="16" height="16"></canvas><h2>${TOOLNAME[id]}</h2><p class="sub">Du hast <b>${n}×</b></p>
      <p class="txt">${TOOLINFO[id]}</p>${why ? `<p class="warn">${why}</p>` : ''}
      <button class="btn" data-a="use" ${why ? 'disabled' : ''}>Einsetzen</button>
      <button class="btn ghost" data-a="no">${back ? 'Zurück' : 'Lieber nicht'}</button></div>`);
    overlay.querySelector('.toolpic').getContext('2d').drawImage(SP.tool[id], 0, 0);
    const go = () => { if (ended || overlay) return; if (!idle()) return at(now + 60, go); if (!useTool(id)) at(now + 300, checkEnd); };
    on('[data-a=use]', () => { close(); go(); });
    on('[data-a=no]', back || (() => { close(); at(now + 300, checkEnd); }));
  }
  function showGallery(back) {
    const n = Math.max(save.pic + 1, G.PICS.length) + (save.pic >= G.PICS.length ? 2 : 0);
    open(`<div class="panel"><h2>Galerie</h2><p class="sub">Jede volle Lore setzt drei Steinchen ins Bild.</p><div class="grid"></div><button class="btn" data-a="ok">Zurück</button></div>`);
    const grid = overlay.querySelector('.grid');
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button'); b.className = 'pic';
      const filled = i < save.pic ? 256 : i === save.pic ? save.filled : 0;
      b.appendChild(pixCanvas(G.picCanvas(i, filled, picOrder(i))));
      b.appendChild(document.createTextNode(i < save.pic ? picInfo(i).titel : i === save.pic ? Math.floor(filled / 2.56) + ' %' : '?'));
      if (i < save.pic) b.addEventListener('click', () => { SND.ui(); showPic(i, () => showGallery(back)); });
      grid.appendChild(b);
    }
    on('[data-a=ok]', back || close);
  }
  function showPic(i, back) {
    const inf = picInfo(i);
    open(`<div class="panel"><canvas class="pix mos"></canvas><h2>${inf.titel}</h2><p class="txt">${inf.text}</p><button class="btn" data-a="ok">Zurück</button></div>`);
    const c = overlay.querySelector('.mos'), s = G.picCanvas(i, 256); c.width = 16; c.height = 16; c.getContext('2d').drawImage(s, 0, 0);
    on('[data-a=ok]', back || close);
  }
  function showWin(carts, bonus, before, done) {
    const showI = done != null ? done : save.pic; const inf = picInfo(showI);
    const from = before.pic === showI ? before.filled : 0, to = done != null ? 256 : save.filled;
    open(`<div class="panel"><h2>Schacht ${levelN} geschafft!</h2>
      <div class="stat"><span><b>${carts}</b> Loren</span><span><b>${S.moves}</b> Züge</span><span><b>${S.R}</b> m</span></div>
      <canvas class="pix mos"></canvas>
      <div id="mosTxt">${done != null ? `<h3>${inf.titel}</h3><p class="sub">${inf.text}</p>` : `<p class="sub">Bild ${save.pic + 1}: <b id="pct"></b> %. Was wird es wohl?</p>`}</div>
      ${bonus ? `<p class="bonus">Ohne Helfer gelöst: +1 ${TOOLNAME[bonus]}</p>` : ''}
      <button class="btn" data-a="next">Weiter zu Schacht ${levelN + 1}</button>
      <button class="btn ghost" data-a="home">Pause machen</button></div>`);
    const c = overlay.querySelector('.mos'); c.width = 16; c.height = 16; const g = c.getContext('2d'), ord = picOrder(showI);
    let cur = from; const pct = overlay.querySelector('#pct'); const ov = overlay;
    const step = () => {
      if (overlay !== ov) return;
      g.drawImage(G.picCanvas(showI, cur, ord), 0, 0); if (pct) pct.textContent = Math.floor(cur / 2.56);
      if (cur < to) { cur = Math.min(to, cur + Math.max(1, Math.ceil((to - from) / 50))); SND.tick(cur); setTimeout(step, 34); }
      else if (done != null) SND.chest();
    };
    step();
    on('[data-a=next]', () => { close(); startLevel(levelN + 1, false); });
    on('[data-a=home]', () => { close(); startLevel(levelN + 1, false); showHome(); });
  }
  function showStuck() {
    const pct = Math.floor(100 * Math.min(S.R, S.top) / S.R), left = S.R - Math.min(S.R, S.top);
    const near = pct >= 70 ? `So knapp! Es fehlten nur noch ${left} m.` : `Du warst bei ${Math.min(S.R, S.top)} von ${S.R} m.`;
    const can = { undo: undoStack.length > 0, dyn: S.abl.length > 0, cart: !S.carts.some(k => k.j), eye: false };
    const tools = ['undo', 'dyn', 'cart'].map(id => `<button class="tool" data-t="${id}" ${save.inv[id] > 0 && can[id] ? '' : 'disabled'}><canvas class="pix" width="16" height="16" data-i="${id}"></canvas>${TOOLNAME[id]}<br><b>${save.inv[id] || 0}×</b></button>`).join('');
    open(`<div class="panel"><h2>Festgefahren</h2><p class="sub">${near}</p><div class="bar"><i style="width:${pct}%"></i></div>
      <p class="txt">Kein Zug passt mehr. Ein Helfer kann dich retten:</p><div class="tools">${tools}</div>
      <button class="btn ghost" data-a="look">Schacht ansehen</button>
      <button class="btn" data-a="re">Nochmal von vorn</button></div>`);
    overlay.querySelectorAll('canvas[data-i]').forEach(c => c.getContext('2d').drawImage(SP.tool[c.dataset.i], 0, 0));
    on('.tool', (e, el) => showTool(el.dataset.t, showStuck));
    on('[data-a=look]', () => { close(); showTip('Kein Zug passt mehr. Nutze unten einen Helfer oder öffne das Menü oben rechts, um neu zu beginnen.'); });
    on('[data-a=re]', () => { close(); save.cur = null; startLevel(levelN, false); });
  }

  /* ---------- Start ---------- */
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('touchmove', e => { if (!e.target.closest('.ov')) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => e.preventDefault());
  layout();
  SND.on.sfx = save.set.sfx; SND.on.music = save.set.music;
  now = performance.now();
  const forced = +Q.get('lvl');
  startLevel(forced || (save.cur && save.cur.n) || save.level, !forced);
  requestAnimationFrame(frame);
  if (!Q.has('skip')) { if (!save.gift) showGift(); else showHome(); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });

  /* ---------- Testhilfen (nur mit ?debug) ---------- */
  if (DEBUG) {
    document.documentElement.classList.add('noanim');
    window.addEventListener('error', e => { const d = document.createElement('pre'); d.style.cssText = 'position:fixed;left:0;top:0;z-index:99;color:#f88;background:#000;font-size:10px;margin:0;white-space:pre-wrap'; d.textContent = e.message + ' @' + e.lineno; document.body.appendChild(d); });
    const auto = +Q.get('auto') || 0; let k = 0;
    const r = C.rng(7);
    const stepBot = () => {
      if (k >= auto || ended || overlay || !idle()) return;
      C.autoFree(S); syncCells(0);
      const ms = C.validMoves(S); if (!ms.length) return;
      const m = Q.has('rand') ? ms[(r() * ms.length) | 0] : ms.map(q => ({ q, s: (S.carts.find(c => c.c === q.c) ? 100 : C.pickEmpty(S.carts) >= 0 ? 40 : 0) + q.size })).sort((a, b) => b.s - a.s)[0].q;
      k++; if (m.k === 'v') doMine(m.x, m.i); else doAbl(m.c);
    };
    const sim = +Q.get('sim') || 0;
    if (sim) { let T = now; const end = T + sim; while (T < end) { T += 16; tick(T); stepBot(); } clockOff = T - performance.now(); if (Q.get('tool')) { for (const tl of Q.get('tool').split(',')) { close(); const ok = useTool(tl); document.title += ' ' + tl + ':' + ok; for (let i = 0; i < 90; i++) { T += 16; tick(T); } } clockOff = T - performance.now(); document.title += ' abl=' + S.abl.length + ' carts=' + S.carts.length + ' inv=' + JSON.stringify(save.inv); } if (Q.has('tapc')) { const [tx, ty] = Q.get('tapc').split(',').map(Number); const m0 = S.moves; tap(tx, ty); for (let i = 0; i < 60; i++) { T += 16; tick(T); } clockOff = T - performance.now(); document.title += ' tap:moves ' + m0 + '>' + S.moves + ' carts=' + JSON.stringify(S.carts) + ' OX=' + OX + ' yGrid=' + yGrid + ' yTools=' + yTools + ' inv=' + JSON.stringify(save.inv); }
    if (Q.has('resume')) { const before = snap(); startLevel(levelN, true); document.title += ' resume:' + (before === snap()) + ' moves=' + S.moves; } }
    const ovq = Q.get('ov');
    if (ovq) setTimeout(() => ({ win: () => win(), stuck: showStuck, home: showHome, gift: showGift, gal: () => showGallery(), pause: showPause, set: () => showSettings(), how: () => showHow(), tool: () => showTool(Q.get('t') || 'eye') })[ovq](), +Q.get('ovt') || 600);
    if (Q.has('snd')) { SND.init(); const errs = []; for (const k of Object.keys(SND)) { if (typeof SND[k] !== 'function' || k === 'init' || k === 'set') continue; try { SND[k](3); } catch (e) { errs.push(k + ': ' + e.message); } } try { SND.set('music', false); SND.set('sfx', true); } catch (e) { errs.push('set: ' + e.message); } document.title += ' SND ' + (errs.length ? errs.join(' | ') : 'ok'); }
    window.__tg = { get S() { return S; }, save, useTool, tap };
  }
})();
