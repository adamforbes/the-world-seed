// Shared helpers for the tile scenes (glyph-map, multiverse, eras, entities,
// board, strata): The World Seed's own 8×12 bitmap glyphs, each drawn in one
// ink plus an optional detail ink, a cell grid to draw them on, value noise
// and the palette, INKS. Load after scene-kit.js.

(function () {
  const { TAU, hash, lerp, smooth } = SceneKit;
  const GW = 8, GH = 12;

  // '#' foreground, 'd' detail, '.' empty. Scenes add their own with define().
  const GLYPHS = {
    tilde:   ['........', '........', '........', '........', '.##.....', '#..#...#', '....###.', '........', '........', '........', '........', '........'],
    approx:  ['........', '........', '.##.....', '#..#...#', '....###.', '........', '.##.....', '#..#...#', '....###.', '........', '........', '........'],
    dot:     ['........', '........', '........', '........', '........', '...##...', '...##...', '........', '........', '........', '........', '........'],
    shade1:  ['#...#...', '........', '..#...#.', '........', '#...#...', '........', '..#...#.', '........', '#...#...', '........', '..#...#.', '........'],
    shade2:  ['#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#'],
    grass:   ['........', '........', '........', '........', '.#...#..', '.#.#.#.#', '#..#...#', '........', '........', '........', '........', '........'],
    club:    ['........', '...##...', '..####..', '..####..', '##.##.##', '########', '########', '##.##.##', '...dd...', '..dddd..', '........', '........'],
    fir:     ['........', '...##...', '..####..', '...##...', '..####..', '.######.', '..####..', '.######.', '########', '...dd...', '...dd...', '........'],
    hill:    ['........', '........', '........', '........', '..####..', '.##..##.', '##....##', '#......#', '........', '........', '........', '........'],
    hump:    ['........', '........', '........', '........', '..####..', '.######.', '###..###', '##....##', '........', '........', '........', '........'],
    mountain:['........', '........', '...dd...', '..dddd..', '..####..', '.######.', '.######.', '########', '########', '........', '........', '........'],
    volcano: ['..d..d..', '...dd...', '........', '..#dd#..', '..#dd#..', '.##d###.', '.######.', '########', '########', '........', '........', '........'],
    pyramid: ['........', '........', '...##...', '...dd...', '..####..', '..####..', '.######.', '.##dd##.', '########', '........', '........', '........'],
    mesa:    ['........', '........', '........', '.######.', '########', '#dd##dd#', '########', '#d####d#', '########', '........', '........', '........'],
    ruin:    ['........', '........', '########', '########', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.dd..dd.', '........', '........', '........'],
    hut:     ['........', '...##...', '..####..', '.######.', '########', '.dddddd.', '.dd..dd.', '.dd..dd.', '.dd..dd.', '........', '........', '........'],
    cactus:  ['........', '...##...', '...##.#.', '.#.##.#.', '.#.####.', '.####...', '...##...', '...##...', '...##...', '........', '........', '........'],
    mush:    ['........', '........', '..####..', '.######.', '########', '#.#..#.#', '...dd...', '...dd...', '..dddd..', '........', '........', '........'],
    crystal: ['........', '...##...', '..#dd#..', '.#dddd#.', '#dddddd#', '.#dddd#.', '..#dd#..', '...##...', '........', '........', '........', '........'],
    shard:   ['........', '......#.', '.#...##.', '.##..#d.', '.#d.##d.', '.#d.#dd.', '##d##d#.', '#dd#dd#.', '########', '........', '........', '........'],
    tower:   ['........', '.#.##.#.', '.######.', '..####..', '..#dd#..', '..####..', '..####..', '..#dd#..', '..####..', '.######.', '........', '........'],
    seed:    ['........', '##....##', '###..###', '.##..##.', '..####..', '...##...', '...##...', '..dddd..', '.dddddd.', '.dddddd.', '..dddd..', '........'],
    star:    ['........', '........', '...#....', '.#.#.#..', '..###...', '#######.', '..###...', '.#.#.#..', '...#....', '........', '........', '........'],
    boat:    ['........', '........', '...#....', '...##...', '...###..', '...####.', '...#....', 'dddddddd', '.dddddd.', '..dddd..', '........', '........'],
    head:    ['........', '........', '........', '....###.', '...#####', '...##.##', '..######', '.##.....', '##......', '........', '........', '........'],
    flame:   ['........', '...#....', '...##...', '..#d#...', '..#dd#..', '.#dddd#.', '.#dddd#.', '..####..', '........', '........', '........', '........'],
    walker:  ['........', '...dd...', '...dd...', '..####..', '.#.##.#.', '.#.##.#.', '...##...', '..#..#..', '..#..#..', '.##..##.', '........', '........'],
  };
  const define = (glyphs) => Object.assign(GLYPHS, glyphs);

  // Shared by several scenes.
  const _ = '........';
  define({
    // Corner brackets that frame a block of cells from outside, and a crosshair.
    brTL: ['####....', '####....', '##......', '##......', _, _, _, _, _, _, _, _],
    brTR: ['....####', '....####', '......##', '......##', _, _, _, _, _, _, _, _],
    brBL: [_, _, _, _, _, _, _, _, '##......', '##......', '####....', '####....'],
    brBR: [_, _, _, _, _, _, _, _, '......##', '......##', '....####', '....####'],
    cross: [_, _, '...##...', '...##...', _, '##.##.##', '##.##.##', _, '...##...', '...##...', _, _],
    vdash: ['...##...', '...##...', _, _, _, _, '...##...', '...##...', _, _, _, _],
    ring: [_, _, _, _, '..####..', '.#....#.', '.#....#.', '..####..', _, _, _, _],
    cloud: [_, _, _, '..###...', '.#####.#', '########', '########', '.######.', _, _, _, _],
    sprout: [_, _, _, _, '..#..#..', '..####..', '...##...', '...##...', _, _, _, _],
    flower: [_, _, '..#.....', '.#d#....', '..#.....', '.....#..', '....#d#.', '.....#..', _, _, _, _],
    bare: ['...#....', '.#.#.#..', '..###...', '#..#..#.', '.#.#.#..', '..###...', '...#....', '...#....', '..###...', _, _, _],
    birdUp: [_, _, _, '#......#', '.#....#.', '..#..#..', '...##...', _, _, _, _, _],
    birdDown: [_, _, _, _, _, '..####..', '.#.##.#.', '#......#', _, _, _, _],
    deer: [_, '.....#.#', '......#.', '.....###', '######..', '######..', '.#..#...', '.#..#...', _, _, _, _],
    deerRun: [_, '.....#.#', '......#.', '.....###', '######..', '######..', '#....#..', '#.....#.', _, _, _, _],
    deerGraze: [_, _, _, _, '#####...', '######..', '.#..#.#.', '.#..#.##', _, _, _, _],
    // Building and its undoing.
    scaffold: [_, _, '#..##..#', '########', '#..##..#', '#..##..#', '########', '#..##..#', '#..##..#', _, _, _],
    pyrhalf: [_, _, _, _, _, _, '.######.', '.##dd##.', '########', _, _, _],
    castle: ['#.#..#.#', '###..###', '.#.##.#.', '.######.', '.##dd##.', '.#dddd#.', '########', _, _, _, _, _],
    flag: [_, '..#ddd..', '..#dddd.', '..#ddd..', '..#.....', '..#.....', '..#.....', '.###....', _, _, _, _],
    brick: ['########', '#...#...', '########', '..#...#.', '########', '#...#...', '########', '..#...#.', '########', _, _, _],
    burrow: [_, _, '..####..', '.######.', '##.dd.##', '#.dddd.#', '#.dddd.#', '########', _, _, _, _],
    tent: [_, _, _, '...#....', '..#d#...', '.#ddd#..', '#ddddd#.', '#######.', _, _, _, _],
    column: [_, '########', '.######.', '.#.##.#.', '.#.##.#.', '.#.##.#.', '.#.##.#.', '.#.##.#.', '.#.##.#.', '.######.', '########', _],
    colbroke: [_, _, _, _, '.#......', '.#.#....', '.#.##.#.', '.#.##.#.', '.#.##.#.', '.######.', '########', _],
    wallb: [_, _, '##......', '###.....', '####.#..', '#.######', '########', '##.#####', '########', _, _, _],
    // The four suits, for the four Eras: ♥ Myth, ♦ Antiquity (crystal), ♣ Ruin (club), ♠ Promise.
    heart: [_, _, '.##..##.', '########', '########', '########', '.######.', '..####..', '...##...', _, _, _],
    spade: [_, '...##...', '..####..', '.######.', '########', '########', '##.##.##', '...##...', '..####..', _, _, _],
    // Dragons, bones and war.
    dragonUp: [_, '.#......', '.##.....', '..###...', '#..####d', '.######.', '...#..#.', _, _, _, _, _],
    dragonDown: [_, _, _, _, '#..####d', '.######.', '..###...', '.##.....', '.#......', _, _, _],
    ribs: [_, _, _, '########', '.#..#..#', '.#..#..#', '#..#..#.', '#..#..#.', '.#..#..#', _, _, _],
    dskull: [_, _, '..###...', '.#####..', '##.#####', '########', '#######.', '.#.#.#..', _, '.#.#.#..', '#######.', _],
    hammer: ['......#.', '...dd#..', '...dd#..', '..####..', '.#.##...', '.#.##...', '...##...', '..#..#..', '..#..#..', '.##..##.', _, _],
    // A big dragon, three cells long and two tall, facing right; a wing beats above or below the body.
    drgHead: [_, '.####...', '######..', '##d#####', '########', '####.#.#', '###.....', '.#.#....', _, _, _, _],
    drgBody: [_, '.#######', '########', '########', '.######.', '.#.#..#.', '.#.#..#.', _, _, _, _, _],
    drgTail: [_, '......##', '...#####', '.###....', '##......', '#.......', _, _, _, _, _, _],
    drgWingUp: [_, _, _, '#.......', '##......', '#.#.....', '#..#....', '#...#...', '#.#..#..', '#..#..#.', '#...#..#', '########'],
    drgWingDown: ['########', '#...#..#', '#..#..#.', '#.#..#..', '#...#...', '#..#....', '#.#.....', '##......', '#.......', _, _, _],
    fallen: [_, _, _, _, _, _, _, '.dd.....', 'dd######', '.d.#..#.', _, _],
    // A god in glory, and a quill.
    god: ['d..##..d', '.d.##.d.', '..####..', '.######.', '...##...', '..####..', '..#..#..', '.#....#.', _, _, _, _],
    // Court figures for playing cards: 'd' is the face.
    jack: ['......#.', '..dd..#.', '..dd..#.', '.####.#.', '#.##.###', '#.##....', '..##....', '.#..#...', '.#..#...', '##..##..', _, _],
    queen: ['..#..#..', '..####..', '..dddd..', '..dddd..', '.######.', '#.####.#', '..####..', '.######.', '########', _, _, _],
    king: ['.#.##.#.', '.######.', '..dddd..', '..dddd..', '..####..', '.######.', '#.####.#', '..####..', '..#..#..', '.##..##.', _, _],
    quill: ['......##', '.....###', '....###.', '...###..', '..###...', '..##....', '.d......', 'd.......', _, _, _, _],
  });

  // A line glyph joining the cell center to the named neighbors (N, NE, E,
  // SE, S, SW, W, NW), `width` pixels thick. Used for roots, branches, pipes.
  const DIRS = { N: [0, -1], NE: [1, -1], E: [1, 0], SE: [1, 1], S: [0, 1], SW: [-1, 1], W: [-1, 0], NW: [-1, -1] };
  function connector(dirs, width = 2) {
    const name = 'link:' + width + ':' + [...dirs].sort().join(',');
    if (GLYPHS[name]) return name;
    const px = Array.from({ length: GH }, () => Array(GW).fill('.'));
    const cx = GW / 2, cy = GH / 2;
    const brush = (x, y) => {
      for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
        const xi = Math.floor(x - width / 2 + i + 0.5), yi = Math.floor(y - width / 2 + j + 0.5);
        if (xi >= 0 && yi >= 0 && xi < GW && yi < GH) px[yi][xi] = '#';
      }
    };
    brush(cx, cy);
    for (const d of dirs) {
      const [dx, dy] = DIRS[d];
      for (let k = 0; k <= 24; k++) brush(cx + (dx * GW / 2) * (k / 24), cy + (dy * GH / 2) * (k / 24));
    }
    GLYPHS[name] = px.map((row) => row.join(''));
    return name;
  }
  const dirTo = (dc, dr) => Object.keys(DIRS).find((k) => DIRS[k][0] === Math.sign(dc) && DIRS[k][1] === Math.sign(dr));

  const sprites = new Map();
  function sprite(name, fg, dt) {
    const key = name + fg + dt;
    if (!sprites.has(key)) {
      const c = document.createElement('canvas');
      c.width = GW; c.height = GH;
      const x = c.getContext('2d');
      GLYPHS[name].forEach((row, j) => [...row].forEach((ch, i) => {
        if (ch === '.') return;
        x.fillStyle = ch === 'd' ? dt : fg;
        x.fillRect(i, j, 1, 1);
      }));
      sprites.set(key, c);
    }
    return sprites.get(key);
  }

  // A cell grid. Keep cw/ch and the offsets even so chroma lines up in video.
  function grid({ cols, rows, ox, oy, cw = 16, ch = 24 }) {
    const centre = (c, r) => [ox + c * cw + cw / 2, oy + r * ch + ch / 2];
    const cellOf = (x, y) => [Math.floor((x - ox) / cw), Math.floor((y - oy) / ch)];

    // Draw one cell. Colors are INKS keys; `flip` mirrors the glyph.
    function put(ctx, P, c, r, { g, fg, dt, bg, alpha = 1, flip = false }) {
      if (c < 0 || r < 0 || c >= cols || r >= rows) return;
      const x = ox + c * cw, y = oy + r * ch;
      ctx.globalAlpha = alpha;
      if (bg) { ctx.fillStyle = P[bg] || bg; ctx.fillRect(x, y, cw, ch); }
      if (g) {
        const img = sprite(g, P[fg], P[dt || fg]);
        if (flip) {
          ctx.save();
          ctx.translate(x + cw, y);
          ctx.scale(-1, 1);
          ctx.drawImage(img, 0, 0, cw, ch);
          ctx.restore();
        } else ctx.drawImage(img, x, y, cw, ch);
      }
      ctx.globalAlpha = 1;
    }

    // A contiguous chain of cells along a list of points.
    function cellPath(pts) {
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4);
        for (let k = 0; k <= n; k++) {
          const [c, r] = cellOf(lerp(x0, x1, k / n), lerp(y0, y1, k / n));
          const last = out[out.length - 1];
          if (!last || last[0] !== c || last[1] !== r) out.push([c, r]);
        }
      }
      return out;
    }

    // The same chain for a closed loop, without a repeated first cell.
    function loopPath(pts) {
      const path = cellPath(pts);
      if (path.length > 1 && path[0].join() === path[path.length - 1].join()) path.pop();
      return path;
    }

    return { cols, rows, ox, oy, cw, ch, centre, cellOf, put, cellPath, loopPath };
  }

  const rnd = (...k) => (hash(...k) % 100003) / 100003;
  function noise(seed, scale) {
    const v = (i, j) => rnd(seed, i, j);
    return (x, y) => {
      x /= scale; y /= scale;
      const i = Math.floor(x), j = Math.floor(y), fx = smooth(x - i), fy = smooth(y - j);
      return lerp(lerp(v(i, j), v(i + 1, j), fx), lerp(v(i, j + 1), v(i + 1, j + 1), fx), fy);
    };
  }

  // The World Seed's palette: the site's paper and sixteen inks in eight
  // pairs, a dim one then a bright one, for sea, sky, leaf, earth, fire,
  // flame, bloom and stone. Every dark ink keeps at least 4:1 contrast with
  // the paper and 3:1 with the scenes' dark grounds, and no two inks are near
  // twins. Nine of them stay clearly apart in hue for telling players apart:
  // ember, blaze, gold, fern, tide, azure, cobalt, plum and orchid. Light is
  // the same set inked darker for cream paper; there bone is the darkest ink,
  // and foam is darker than tide. Scenes add their own grounds and shades.
  const INKS = {
    dark: {
      paper: '#1b1a17',
      tide: '#1296ab', foam: '#8bdcd6', cobalt: '#6676d8', azure: '#7bc8f6',
      pine: '#3e9c58', fern: '#a0d54c', loam: '#b3836a', gold: '#f1d861',
      rust: '#c25e53', ember: '#f14348', blaze: '#f57f3a', amber: '#fead52',
      plum: '#a262b6', orchid: '#f780bc', flint: '#b2b2c7', bone: '#f4e6ce',
    },
    light: {
      paper: '#f7f3ea',
      tide: '#016f82', foam: '#005e66', cobalt: '#404aaf', azure: '#0278b6',
      pine: '#23723b', fern: '#4f7b02', loam: '#84573c', gold: '#967f02',
      rust: '#943931', ember: '#c73332', blaze: '#c95502', amber: '#c16f06',
      plum: '#79368d', orchid: '#ba3f7f', flint: '#727289', bone: '#202633',
    },
  };

  window.GlyphKit = { GW, GH, GLYPHS, define, connector, dirTo, sprite, grid, rnd, noise, INKS };
})();
