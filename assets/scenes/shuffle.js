// Era Cards page hero: the Great Shuffle. All 52 Era cards (four decks of
// thirteen) lie scattered across the table, in the spirit of Balatro and a
// tarot reading. Each card's face and back are drawn in the site's glyph
// tiles: pips for the number cards, a figure for the courts and a radiant pip
// for the Ace, all inside a tarot frame. Each Era's deck has its own back in
// its own color.
//
// The cards move freely and smoothly, but they stay pixel art with one pixel
// size (two canvas pixels, like the map's tiles): the table is drawn at that
// size and every card is sampled into it, never blended, so a turned card
// shows stepped edges instead of blur. They bob a pixel at rest, lift and lean
// back from the pointer in depth, and turn over in perspective when flipped,
// shading a dithered step as they turn from the light. Now and
// then the table gathers itself up: every card flips face down, then they all
// jump home at once and stack, bottom card first, into four piles (♥ Myth,
// ♦ Antiquity, ♣ Ruin, ♠ Promise), and the top card of each turns up. Then a
// sweep scatters them again. A card always lands on top of the ones already
// down, so none slides through another, and none ever leaves the frame.
//
//   hover      a card lifts and turns face up
//   click      flip it, with a burst of its Era's color
//   on a pile  deal that Era out in a fan
//   the table  gather everything up now, or scatter it
//
// Decorative only. Preview with art/scenes/shuffle.html (?live to play).

(function () {
  const { TAU, clamp, lerp } = SceneKit;
  const { rnd, sprite, INKS } = GlyphKit;

  const W = 2552, H = 788, FPS = 24, FRAMES = FPS * 12, TICK = 4;
  const STEP_MS = (1000 * TICK) / FPS;
  const CW = 112, CH = 176;          // a card, in canvas pixels
  const REACH = 106;                 // furthest a tilted card reaches from its centre
  const TOP = REACH + 22, BOTTOM = H - REACH - 14;   // where a card's centre may go

  const PALETTES = {
    dark: { paper: INKS.dark.paper, shadow: 0.5, puff: INKS.dark.flint, glow: ['#e07a90', '#e0b155', '#a7b56f', '#86a6e0'] },
    light: { paper: INKS.light.paper, shadow: 0.85, puff: INKS.light.flint, glow: ['#b4415a', '#a8741a', '#5f6b3a', '#3d5f9a'] },
  };

  // The cards are physical: the same in both themes.
  const FACE = '#fbf6ea', EDGE = '#2a2620', GOLD = '#e9c46a', SKIN = '#f0c9a0';
  const DECKS = [
    { suit: 'heart', ink: '#b4415a', back: '#5a1f2e', lattice: '#a8445e' },
    { suit: 'crystal', ink: '#a8741a', back: '#4f3a10', lattice: '#b8892c' },
    { suit: 'club', ink: '#4f5e2a', back: '#2c3519', lattice: '#6f8040' },
    { suit: 'spade', ink: '#3d5f9a', back: '#1c2d4f', lattice: '#4f74b8' },
  ];
  const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 'J', 'Q', 'K', 'A'];
  const CARDS = [0, 1, 2, 3].flatMap((era) => RANKS.map((rank, k) => ({ era, rank, k })))
    .map((c, id) => ({ ...c, id, phase: rnd('sway', id) * TAU, hover: 0, popAt: -1e9, tw: null, rest: null }));

  // ---------- Drawing a card ----------

  // A card is pixel art with one pixel size: a card pixel is PX canvas
  // pixels, like the map's tiles. The table is drawn at that size too, so a
  // turned or tilted card is sampled, never blended (see rasterCard).
  const PX = 2, LW = W / PX, LH = H / PX;
  const TW = CW / PX, TH = CH / PX;          // a card in card pixels: 56 × 88

  const blankCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  // A glyph at a whole-number scale, its corner on a whole pixel.
  function glyph(x, name, fg, dt, cx, cy, scale = 1, flip = false) {
    const img = sprite(name, fg, dt || fg), w = 8 * scale, h = 12 * scale;
    x.save();
    x.imageSmoothingEnabled = false;
    x.translate(Math.round(cx - w / 2), Math.round(cy - h / 2));
    if (flip) { x.translate(0, h); x.scale(1, -1); }
    x.drawImage(img, 0, 0, w, h);
    x.restore();
  }
  // Marks too small for a glyph cell: the corner indices and the Ace's rays.
  const MINI = {
    heart: ['##.##', '#####', '#####', '.###.', '..#..'],
    crystal: ['..#..', '.###.', '#####', '.###.', '..#..'],
    club: ['.###.', '.###.', '#####', '#####', '..#..', '.###.'],
    spade: ['..#..', '.###.', '#####', '#####', '..#..', '.###.'],
    plus: ['.#.', '###', '.#.'],
    dot: ['##', '##'],
  };
  function mini(x, name, ink, cx, cy, flip = false) {
    const rows = MINI[name], h = rows.length, w = rows[0].length;
    const ox = Math.round(cx - w / 2), oy = Math.round(cy - h / 2);
    x.fillStyle = ink;
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') x.fillRect(ox + i, oy + (flip ? h - 1 - j : j), 1, 1); }));
  }
  // Fill a shape pixel by pixel, with a one-pixel rim, so no edge is antialiased.
  function shape(x, x0, y0, w, h, inside, fill, rim) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (!inside(i, j)) continue;
      const edge = !inside(i - 1, j) || !inside(i + 1, j) || !inside(i, j - 1) || !inside(i, j + 1);
      x.fillStyle = edge ? rim : fill;
      x.fillRect(x0 + i, y0 + j, 1, 1);
    }
  }
  const CORNER = [3, 1, 1];   // how far each of a corner's rows is cut in
  const inCard = (i, j) => {
    if (i < 0 || j < 0 || i >= TW || j >= TH) return false;
    const r = Math.min(j, TH - 1 - j), cut = r < CORNER.length ? CORNER[r] : 0;
    return i >= cut && i < TW - cut;
  };
  const inRect = (w, h) => (i, j) => i >= 0 && j >= 0 && i < w && j < h;
  const inCircle = (r) => (i, j) => (i - r) ** 2 + (j - r) ** 2 <= r * r + r;
  const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

  function frame(x, ink) {
    x.fillStyle = ink;
    x.fillRect(3, 3, TW - 6, 1);
    x.fillRect(3, TH - 4, TW - 6, 1);
    x.fillRect(3, 3, 1, TH - 6);
    x.fillRect(TW - 4, 3, 1, TH - 6);
    for (let i = 7; i < TW - 6; i += 2) { x.fillRect(i, 6, 1, 1); x.fillRect(i, TH - 7, 1, 1); }
    for (let j = 8; j < TH - 7; j += 2) { x.fillRect(6, j, 1, 1); x.fillRect(TW - 7, j, 1, 1); }
    for (const [cx, cy] of [[3, 3], [TW - 4, 3], [3, TH - 4], [TW - 4, TH - 4]]) mini(x, 'plus', ink, cx + 0.5, cy + 0.5);
  }

  // Pips where a real deck puts them: columns L, M, R and rows 0 (top) to 6.
  const PIPS = {
    2: [['M', 0], ['M', 6]],
    3: [['M', 0], ['M', 3], ['M', 6]],
    4: [['L', 0], ['R', 0], ['L', 6], ['R', 6]],
    5: [['L', 0], ['R', 0], ['M', 3], ['L', 6], ['R', 6]],
    6: [['L', 0], ['R', 0], ['L', 3], ['R', 3], ['L', 6], ['R', 6]],
    7: [['L', 0], ['R', 0], ['M', 1.5], ['L', 3], ['R', 3], ['L', 6], ['R', 6]],
    8: [['L', 0], ['R', 0], ['M', 1.5], ['L', 3], ['R', 3], ['M', 4.5], ['L', 6], ['R', 6]],
    9: [['L', 0], ['R', 0], ['L', 2], ['R', 2], ['M', 3], ['L', 4], ['R', 4], ['L', 6], ['R', 6]],
    10: [['L', 0], ['R', 0], ['M', 1], ['L', 2], ['R', 2], ['L', 4], ['R', 4], ['M', 5], ['L', 6], ['R', 6]],
  };
  const COLX = { L: 17, M: 28, R: 39 };
  const rowY = (n) => 19 + n * (50 / 6);
  const COURT = { J: 'jack', Q: 'queen', K: 'king' };

  // A card's pixels, and the same pixels one step darker for when it turns
  // from the light.
  function bake(c) {
    const px = new Uint32Array(c.getContext('2d').getImageData(0, 0, TW, TH).data.buffer);
    const step = (p, s) => ((p >> s) & 255) * 0.88;
    const shade = px.map((p) => ((p >>> 24) << 24 | step(p, 16) << 16 | step(p, 8) << 8 | step(p, 0)) >>> 0);
    return { px, shade };
  }

  const textures = new Map();
  function face(card) {
    const k = 'f' + card.id;
    if (textures.has(k)) return textures.get(k);
    const c = blankCanvas(TW, TH), x = c.getContext('2d');
    const d = DECKS[card.era];
    shape(x, 0, 0, TW, TH, inCard, FACE, EDGE);
    frame(x, d.ink);
    mini(x, d.suit, d.ink, 10, 12);
    mini(x, d.suit, d.ink, TW - 10, TH - 12, true);
    if (typeof card.rank === 'number') {
      for (const [col, row] of PIPS[card.rank]) glyph(x, d.suit, d.ink, d.ink, COLX[col], rowY(row), 1, row > 3);
    } else if (card.rank === 'A') {
      // A single great pip in a ring of rays, like a tarot sun.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        mini(x, i % 2 ? 'dot' : 'plus', d.ink, 28 + Math.cos(a) * 19, 45 + Math.sin(a) * 23);
      }
      glyph(x, d.suit, d.ink, d.ink, 28, 46, 3);
    } else {
      // A court figure standing in a tinted arch.
      shape(x, 12, 20, 32, 48, inRect(32, 48), mix(FACE, d.ink, 0.13), d.ink);
      glyph(x, COURT[card.rank], d.ink, SKIN, 28, 45, 2);
      for (const [cx, cy, flip] of [[17, 26, false], [39, 26, false], [17, 62, true], [39, 62, true]]) mini(x, d.suit, d.ink, cx, cy, flip);
    }
    textures.set(k, { ...bake(c), key: k });
    return textures.get(k);
  }
  function back(era) {
    const k = 'b' + era;
    if (textures.has(k)) return textures.get(k);
    const c = blankCanvas(TW, TH), x = c.getContext('2d');
    const d = DECKS[era];
    shape(x, 0, 0, TW, TH, inCard, d.back, EDGE);
    x.fillStyle = d.lattice;
    for (let r = 0, y = 7; y < TH - 6; y += 4, r++) for (let i = 7 + (r % 2) * 2; i < TW - 6; i += 4) x.fillRect(i, y, 1, 1);
    frame(x, GOLD);
    shape(x, TW / 2 - 12, TH / 2 - 12, 25, 25, inCircle(12), d.back, GOLD);
    glyph(x, d.suit, GOLD, GOLD, TW / 2, TH / 2 + 1, 2);
    textures.set(k, { ...bake(c), key: k });
    return textures.get(k);
  }

  // ---------- Where the cards go ----------

  // Scattered: a jittered 13 × 4 grid, so they cover the table and overlap,
  // every card well inside the frame.
  // A card turned only a degree or two breaks its pixel lines into long
  // steps, so a card lies either straight or clearly askew.
  const straighten = (a) => (Math.abs(a) < 0.05 ? 0 : a);
  function scattered(cycle) {
    const slots = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 13; i++) slots.push([i, j]);
    const order = slots.map((s, k) => [rnd('slot', cycle, k), s]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    return CARDS.map((card, k) => {
      const [i, j] = order[k];
      return {
        x: clamp(150 + i * 188 + (j % 2) * 94 + (rnd('jx', cycle, k) - 0.5) * 90, REACH, W - REACH),
        y: clamp(lerp(TOP + 8, BOTTOM - 8, j / 3) + (rnd('jy', cycle, k) - 0.5) * 30, TOP, BOTTOM),
        a: straighten((rnd('ja', cycle, k) - 0.5) * 0.9),
        face: rnd('jf', cycle, k) < 0.45,
        z: rnd('jz', cycle, k),
      };
    });
  }
  // Sorted: four piles across the middle, each card a little higher than the
  // one under it and a touch askew, so the stack shows its edges.
  const pileX = (era) => W / 2 + (era - 1.5) * 250;
  const piled = (card, face = false) => ({
    x: pileX(card.era) + card.k * 0.8 + (rnd('px', card.id) - 0.5) * 4,
    y: H / 2 + 26 - card.k * 3.4 + (rnd('py', card.id) - 0.5) * 2,
    a: isTop(card) ? 0 : (rnd('pa', card.id) - 0.5) * 0.12, face, z: 1 + card.k * 0.001,
  });
  const isTop = (card) => card.k === RANKS.length - 1;
  // Fanned: one Era's deck spread in an arc over the piles.
  function fanned(card) {
    const a = lerp(-0.42, 0.42, card.k / (RANKS.length - 1)), R = 760;
    return { x: W / 2 + Math.sin(a) * R, y: H / 2 + 720 - Math.cos(a) * R, a, face: true, z: 2 + card.k * 0.001 };
  }

  // ---------- Motion ----------

  const easeOut = (u) => 1 - (1 - u) ** 3;
  function pose(card, t) {
    const tw = card.tw;
    if (tw && t < tw.start + tw.dur) {
      if (t < tw.start) return { ...tw.from, tx: 0, ty: 0, sy: 1, flying: false };
      const u = clamp((t - tw.start) / tw.dur), e = easeOut(u), turning = tw.from.face !== tw.to.face;
      return {
        x: lerp(tw.from.x, tw.to.x, e),
        y: lerp(tw.from.y, tw.to.y, e) - Math.sin(u * Math.PI) * tw.arc,
        a: lerp(tw.from.a, tw.to.a, e) + tw.spin * Math.sin(u * Math.PI),
        // A flip turns the card over its long side, in depth, half the deck
        // one way and half the other; a card thrown with spin also tumbles.
        face: turning ? (u < 0.5 ? tw.from.face : tw.to.face) : tw.to.face,
        ty: turning ? u * Math.PI * (card.id % 2 ? 1 : -1) : 0,
        tx: tw.spin * 0.15 * Math.sin(u * Math.PI), sy: 1,
        z: tw.to.z, flying: tw.travels, arrive: tw.start + tw.dur,
      };
    }
    // Landed: a wobble and a squash, then stillness.
    const since = tw ? t - tw.start - tw.dur : 1e9, r = card.rest;
    return {
      x: r.x, y: r.y,
      a: r.a + (since < 700 ? Math.exp(-since / 150) * Math.sin(since / 42) * (tw?.travels ? 0.09 : 0.03) : 0),
      face: r.face, tx: 0, ty: 0, sy: since < 320 && tw?.travels ? 1 - 0.08 * Math.exp(-since / 70) : 1,
      z: r.z, flying: false,
    };
  }
  function move(card, to, t, dur, arc = 0, spin = 0, thunk = false) {
    const from = pose(card, t);
    const travels = Math.hypot(to.x - from.x, to.y - from.y) > 4;
    // Keep the top of the arc inside the frame.
    const apex = Math.min(from.y, to.y) - TOP;
    card.tw = {
      from: { x: from.x, y: from.y, a: from.a, face: from.face, z: from.z }, to, start: t,
      dur: state.calm ? Math.min(dur, 90) : dur, arc: state.calm ? 0 : clamp(arc, 0, apex), spin: state.calm ? 0 : spin, thunk, travels,
    };
    card.rest = to;
  }
  const flipIn = (card, face, t, dur = 300) => move(card, { ...card.rest, face }, t, dur, 10);

  // ---------- The table's cycle ----------

  const state = {};
  function reset(t) {
    Object.assign(state, { time: t, last: t, phase: 'scatter', until: t + 9000, cycle: 0, fanEra: -1, pointer: null, hovered: null, particles: [], drawn: [], calm: false, topZ: 1 });
    const layout = scattered(0);
    CARDS.forEach((c, i) => { c.tw = null; c.rest = layout[i]; c.hover = 0; c.popAt = -1e9; });
  }
  reset(0);

  // Gathering is two quick beats: every card flips face down, then they all
  // jump at once. They land a few milliseconds apart, bottom card first, so
  // each lands on top of the last.
  function turnDown(t) {
    for (const c of CARDS) if (c.rest.face) flipIn(c, false, t + rnd('td', c.id) * 60, 220);
    state.phase = 'turn';
    state.until = t + 340;
  }
  function stack(t) {
    const order = [...CARDS].sort((a, b) => a.k - b.k || a.era - b.era);
    order.forEach((c, i) => move(c, piled(c), t, 380 + i * 6, 40 + rnd('ga', c.id) * 50, (rnd('gs', c.id) - 0.5) * 0.8, true));
    state.phase = 'stack';
    state.until = t + 380 + order.length * 6 + 250;
  }
  function revealTops(t) {
    CARDS.filter(isTop).forEach((c, i) => flipIn(c, true, t + i * 60, 240));
    state.phase = 'sorted';
    state.until = t + 5600;
  }
  // Scattering: whichever card arrives last sits on top of the rest.
  function scatter(t) {
    state.cycle++;
    const layout = scattered(state.cycle);
    const flights = CARDS.map((c, i) => ({ c, to: layout[i], start: t + rnd('sd', c.id, state.cycle) * 100, dur: 460 + rnd('sl', c.id) * 220 }));
    flights.sort((a, b) => a.start + a.dur - b.start - b.dur).forEach((f, i) => { f.to.z = i * 0.001; });
    for (const f of flights) move(f.c, f.to, f.start, f.dur, 110 + rnd('sa', f.c.id) * 130, (rnd('ss', f.c.id) - 0.5) * 4);
    state.topZ = flights.length * 0.001;
    state.phase = 'burst';
    state.until = t + 900;
    state.fanEra = -1;
  }
  function fan(era, t) {
    CARDS.filter((c) => c.era === era).forEach((c) => move(c, fanned(c), t + (RANKS.length - 1 - c.k) * 38, 460, 40, 0));
    state.phase = 'fan';
    state.fanEra = era;
    state.until = t + 7000;
  }
  function unfan(t) {
    CARDS.filter((c) => c.era === state.fanEra).forEach((c) => move(c, piled(c, isTop(c)), t + c.k * 30, 420, 30, 0, true));
    state.phase = 'sorted';
    state.fanEra = -1;
    state.until = t + 3500;
  }
  function advance(t) {
    if (t < state.until) return;
    if (state.phase === 'scatter' && !state.calm) turnDown(t);
    else if (state.phase === 'turn') stack(t);
    else if (state.phase === 'stack') revealTops(t);
    else if (state.phase === 'sorted' && !state.calm) scatter(t);
    else if (state.phase === 'burst') { state.phase = 'scatter'; state.until = t + 14000; }
    else if (state.phase === 'fan') unfan(t);
  }

  // ---------- Sparkle ----------

  function burst(x, y, era, t) {
    for (let i = 0; i < 16 && !state.calm; i++) {
      const a = (i / 16) * TAU + rnd('ba', t, i), v = 0.22 + rnd('bv', t, i) * 0.35;
      state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.1, born: t, life: 650, era, g: i % 3 ? 'dot' : 'star' });
    }
  }
  function puff(x, y, t) {
    for (let i = 0; i < 4 && !state.calm; i++) {
      const s = i < 2 ? -1 : 1;
      state.particles.push({ x: x + s * 30, y, vx: s * (0.05 + rnd('pv', t, i) * 0.08), vy: -0.03 - rnd('pu', t, i) * 0.05, born: t, life: 320, era: -1, g: 'dot' });
    }
    if (state.particles.length > 240) state.particles.splice(0, state.particles.length - 240);
  }

  // ---------- Input ----------

  // The card under a point: the top one drawn, tested in its own frame.
  function cardAt(x, y) {
    for (let i = state.drawn.length - 1; i >= 0; i--) {
      const { card, p } = state.drawn[i];
      const dx = x - p.x, dy = y - p.y, ca = Math.cos(-p.a), sa = Math.sin(-p.a);
      if (Math.abs(dx * ca - dy * sa) < (CW / 2) * p.s && Math.abs(dx * sa + dy * ca) < (CH / 2) * p.s) return card;
    }
    return null;
  }
  const busy = () => ['turn', 'stack', 'burst'].includes(state.phase);
  // A card you touch on the table comes to the top, and stays there.
  const raise = (card) => {
    if (state.phase === 'scatter') card.rest = { ...card.rest, z: (state.topZ += 0.001) };
  };
  function hover(x, y) {
    state.pointer = x === null ? null : { x, y };
  }
  function click(x, y) {
    const t = state.time, card = cardAt(x, y);
    if (busy()) return;
    if (!card) { if (state.phase === 'scatter') turnDown(t); else scatter(t); return; }
    if (state.phase === 'sorted') return fan(card.era, t);
    if (state.phase === 'fan' && card.era !== state.fanEra) { unfan(t); return fan(card.era, t + 200); }
    const p = pose(card, t);
    raise(card);
    move(card, { ...card.rest, face: !p.face }, t, 340, 22);
    card.popAt = t;
    burst(p.x, p.y, card.era, t);
  }
  const cursor = () => (state.pointer && cardAt(state.pointer.x, state.pointer.y) ? 'pointer' : '');

  // ---------- Drawing ----------

  // The table is a buffer of card-sized pixels, scaled up whole at the end.
  const FOCAL = 320, DEG = Math.PI / 180;
  // One lamp, in front, above and to the left. A card lying flat gets FLAT of it.
  const LIGHT = [-0.45, -0.6, -1].map((c, _, v) => c / Math.hypot(...v)), FLAT = -LIGHT[2];
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const low = blankCanvas(LW, LH), lowCtx = low.getContext('2d');
  const image = lowCtx.createImageData(LW, LH), buf = new Uint32Array(image.data.buffer);
  const u32 = (hex) => (255 << 24 | parseInt(hex.slice(5, 7), 16) << 16 | parseInt(hex.slice(3, 5), 16) << 8 | parseInt(hex.slice(1, 3), 16)) >>> 0;
  const EDGE32 = u32(EDGE);
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // Turn a vector by a card's pose: its tilt (about its long side, then its
  // short side) and then its turn on the table.
  function turner(a, tx, ty) {
    const ca = Math.cos(a), sa = Math.sin(a), cx = Math.cos(tx), sx = Math.sin(tx), cy = Math.cos(ty), sy = Math.sin(ty);
    return (x, y, z) => {
      [x, z] = [x * cy + z * sy, -x * sy + z * cy];
      [y, z] = [y * cx - z * sx, y * sx + z * cx];
      return [x * ca - y * sa, x * sa + y * ca, z];
    };
  }

  // Draw a card by solving backward: for each table pixel it might cover,
  // find the card pixel under it in true perspective and copy that one, so
  // nothing is blended. Seen from behind, the card is mirrored. The side we
  // see goes a dithered step darker as it turns from the lamp, the dither
  // fixed to the card so it doesn't swim. A leaning card also gets its
  // silhouette drawn a little behind it, which shows as its edge.
  //
  // The result is a sprite, kept for as long as the card holds that pose, so
  // a card at rest costs only a copy.
  const sprites = new Map();
  function spriteOf(tex, q) {
    const key = `${tex.key}|${q.a}|${q.tx}|${q.ty}|${q.s}|${q.sy}`;
    if (sprites.has(key)) return sprites.get(key);
    const turn = turner(q.a * DEG, q.tx * DEG, q.ty * DEG);
    const R = { e1: turn(1, 0, 0), e2: turn(0, 1, 0), n: turn(0, 0, 1), su: q.s, sv: q.s * q.sy };
    const lit = (R.n[2] > 0 ? -1 : 1) * dot3(R.n, LIGHT);
    R.dark = clamp((FLAT - lit) / 0.4, 0, 1) * 16;
    const depth = q.tx || q.ty ? 1.5 : 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const d of depth ? [0, depth, -depth] : [0]) {
      for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const P = [0, 1, 2].map((i) => R.n[i] * d + R.e1[i] * u * R.su * TW / 2 + R.e2[i] * v * R.sv * TH / 2);
        const k = FOCAL / (FOCAL + P[2]);
        x0 = Math.min(x0, P[0] * k); x1 = Math.max(x1, P[0] * k);
        y0 = Math.min(y0, P[1] * k); y1 = Math.max(y1, P[1] * k);
      }
    }
    const X0 = Math.floor(x0) - 1, Y0 = Math.floor(y0) - 1, w = Math.ceil(x1) + 2 - X0, h = Math.ceil(y1) + 2 - Y0;
    const out = new Uint32Array(w * h);
    if (depth) paint(out, X0, Y0, w, h, tex, R, depth, EDGE32);
    paint(out, X0, Y0, w, h, tex, R, 0, 0);
    const sp = { ox: X0, oy: Y0, w, h, px: out };
    sprites.set(key, sp);
    if (sprites.size > 800) sprites.delete(sprites.keys().next().value);
    return sp;
  }
  function paint(out, X0, Y0, w, h, tex, R, depth, solid) {
    const [e10, e11, e12] = R.e1, [e20, e21, e22] = R.e2, [n0, n1, n2] = R.n;
    const back = depth * (n2 < 0 ? -1 : 1), O0 = n0 * back, O1 = n1 * back, O2 = n2 * back;
    const num = n0 * O0 + n1 * O1 + n2 * O2 + FOCAL * n2, mirror = n2 < 0;
    const { su, sv, dark } = R, { px, shade } = tex, hw = TW / 2, hh = TH / 2;
    for (let j = 0; j < h; j++) {
      const dy = Y0 + j + 0.5, row = n1 * dy + n2 * FOCAL;
      for (let i = 0; i < w; i++) {
        const dx = X0 + i + 0.5, nd = n0 * dx + row;
        if (nd === 0) continue;
        const t = num / nd;
        if (t <= 0) continue;
        const Qx = t * dx - O0, Qy = t * dy - O1, Qz = FOCAL * (t - 1) - O2;
        let u = Math.floor((Qx * e10 + Qy * e11 + Qz * e12) / su + hw);
        const v = Math.floor((Qx * e20 + Qy * e21 + Qz * e22) / sv + hh);
        if (u < 0 || v < 0 || u >= TW || v >= TH) continue;
        if (mirror) u = TW - 1 - u;
        const k = v * TW + u;
        if (px[k] >>> 24 < 128) continue;
        out[j * w + i] = solid || (BAYER[(v & 3) * 4 + (u & 3)] < dark ? shade[k] : px[k]);
      }
    }
  }
  // Copy a sprite into the table at (cx, cy), or darken the table under it
  // one hard step for its shadow.
  function blit(sp, cx, cy, darken) {
    const X = cx + sp.ox, Y = cy + sp.oy, { w, h, px } = sp;
    const i0 = Math.max(0, -X), i1 = Math.min(w, LW - X), j0 = Math.max(0, -Y), j1 = Math.min(h, LH - Y);
    for (let j = j0; j < j1; j++) {
      const s = j * w, o = (Y + j) * LW + X;
      for (let i = i0; i < i1; i++) {
        const p = px[s + i];
        if (!p) continue;
        if (!darken) { buf[o + i] = p; continue; }
        const b = buf[o + i];
        buf[o + i] = 0xff000000 | darken[(b >> 16) & 255] << 16 | darken[(b >> 8) & 255] << 8 | darken[b & 255];
      }
    }
  }
  const shadows = {};
  const darkener = (k) => (shadows[k] ??= Uint8Array.from({ length: 256 }, (_, c) => c * k));

  function drawCard(P, card, p) {
    const tex = p.face ? face(card) : back(card.era);
    const deg = (r) => Math.round(r / DEG), cent = (k) => Math.round(k * 100) / 100;
    const sp = spriteOf(tex, { a: deg(p.a), tx: deg(p.tx), ty: deg(p.ty), s: cent(p.s), sy: cent(p.sy) });
    const cx = Math.round(p.x / PX), cy = Math.round(p.y / PX), lift = p.lift || 0;
    // Its shadow, further off the higher it is.
    blit(sp, cx + Math.round((5 + lift * 8) / PX), cy + Math.round((7 + lift * 10) / PX), darkener(P.shadow));
    blit(sp, cx, cy);
  }

  function render(ctx, step, theme, { calm = false, time } = {}) {
    const P = PALETTES[theme];
    const t = time ?? step * STEP_MS;
    if (t < state.last - 1000) reset(t);
    const dt = clamp(t - state.last, 0, 100);
    state.time = t;
    state.last = t;
    state.calm = calm;
    advance(t);

    // Pose every card: where it's going, its breath at rest, the pointer's pull.
    const hovered = state.pointer ? cardAt(state.pointer.x, state.pointer.y) : null;
    if (hovered !== state.hovered) { state.hovered = hovered; if (hovered) raise(hovered); }
    const resting = state.phase === 'scatter' || state.phase === 'sorted' || state.phase === 'fan';
    if (hovered && state.phase === 'scatter' && !hovered.rest.face && !(hovered.tw && t < hovered.tw.start + hovered.tw.dur)) flipIn(hovered, true, t, 260);
    const posed = CARDS.map((card) => {
      const p = pose(card, t);
      if (card.tw?.thunk && !card.tw.landed && t >= card.tw.start + card.tw.dur) { card.tw.landed = true; puff(p.x, p.y + CH / 2 - 6, t); }
      card.hover += ((card === hovered && resting ? 1 : 0) - card.hover) * Math.min(1, dt / 90);
      if (!calm && !p.flying && state.phase === 'scatter') {
        p.y += 2.6 * Math.sin(t / 1300 + card.phase * 1.3);
      }
      const pop = t - card.popAt < 400 ? 0.1 * Math.exp(-(t - card.popAt) / 110) : 0;
      p.lift = card.hover;
      p.s = 1 + 0.07 * card.hover + pop;
      p.y -= 12 * card.hover;
      // Lean back from the pointer, in depth: a degree for each card pixel
      // it is off the card's centre, up to 15°.
      if (state.pointer && card.hover > 0.01) {
        const dx = (state.pointer.x - p.x) / PX, dy = (state.pointer.y - p.y) / PX, c = Math.cos(p.a), s = Math.sin(p.a);
        p.ty -= clamp(dx * c + dy * s, -15, 15) * DEG * card.hover;
        p.tx += clamp(-dx * s + dy * c, -15, 15) * DEG * card.hover;
      }
      return { card, p };
    });
    // Resting cards by height; cards in the air above them, the last to
    // arrive on top; the hovered card above all.
    posed.sort((a, b) => (a.p.flying - b.p.flying) || (a.p.flying ? a.p.arrive - b.p.arrive : a.p.z - b.p.z) || (a.card === hovered) - (b.card === hovered));
    const lifted = posed.findIndex((d) => d.card === hovered);
    if (lifted >= 0 && !posed[lifted].p.flying) posed.push(...posed.splice(lifted, 1));
    state.drawn = posed;

    buf.fill(u32(P.paper));
    for (const { card, p } of posed) drawCard(P, card, p);
    lowCtx.putImageData(image, 0, 0);

    // Sparks fade in steps, not alpha: a star shrinks to a dot, then goes.
    state.particles = state.particles.filter((q) => t - q.born < q.life);
    for (const q of state.particles) {
      const age = t - q.born, f = age / q.life, x = q.x + q.vx * age, y = q.y + q.vy * age + 0.0006 * age * age;
      const g = f < 0.5 ? q.g : f < 0.8 ? 'dot' : null;
      if (!g) continue;
      const color = q.era < 0 ? P.puff : P.glow[q.era];
      lowCtx.drawImage(sprite(g, color, color), Math.round(x / PX - 4), Math.round(y / PX - 6));
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, W, H);
  }

  SceneKit.register({
    name: 'shuffle', width: W, height: H, fps: FPS, frames: FRAMES, tick: TICK, poster: 40, smooth: true,
    backgrounds: { light: PALETTES.light.paper, dark: PALETTES.dark.paper },
    draw: (ctx, frame, theme) => render(ctx, Math.floor(frame / TICK), theme, { time: (frame * 1000) / FPS }),
    render, hover, click, cursor, state,
  });
})();
