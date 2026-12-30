/* ==========================================================================
   Block Master — High-Craft In-Game Quality Interactive Browser Showcase
   Modes:
     1) BLAST 8x8 — 3-piece dock, hover/drag/click placement, line-clear
        golden preview glow, 3D beveled jewel blocks, particles & combos
     2) FALL — Playable 10x15 falling blocks, ghost landing, Next piece box,
        keyboard + touch buttons, laser-beam clears
     3) 1v1 DUEL — Split-screen live duel, Blitz clock, tug-of-war bar,
        flying plasma attack arcs between boards
   ========================================================================== */

(function () {
  const canvas = document.getElementById('bm-demo-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const t = (key, fb) => (window.GAMMA_I18N ? window.GAMMA_I18N.t(key) : (fb || key));

  const scoreEl = document.getElementById('bm-demo-score');
  const linesEl = document.getElementById('bm-demo-lines');
  const comboEl = document.getElementById('bm-demo-combo');
  const hintEl = document.getElementById('bm-demo-hint');
  const autoBtn = document.getElementById('bm-demo-auto');
  const stepBtn = document.getElementById('bm-demo-step');
  const resetBtn = document.getElementById('bm-demo-reset');
  const soundBtn = document.getElementById('bm-demo-sound');
  const fallCtrls = document.getElementById('bm-demo-fall-ctrls');
  const modeBtns = Array.from(document.querySelectorAll('[data-demo-mode]'));

  // Authentic Block Master jeweled block palettes [topLight, mainFill, bottomDeep, glowRgba]
  const PALETTE = [
    ['#FF8A75', '#FF5E45', '#C9321E', 'rgba(255, 94, 69, 0.55)'],   // 1 Coral
    ['#7DD3FC', '#2596F3', '#1558B0', 'rgba(56, 189, 248, 0.55)'],  // 2 Sky Sapphire
    ['#FDE047', '#F59E0B', '#B45309', 'rgba(251, 191, 36, 0.55)'],  // 3 Royal Gold
    ['#6EE7B7', '#10B981', '#047857', 'rgba(16, 185, 129, 0.55)'],  // 4 Emerald
    ['#C4B5FD', '#8B5CF6', '#5B21B6', 'rgba(139, 92, 246, 0.55)'],  // 5 Amethyst
    ['#FDA4AF', '#F43F5E', '#BE123C', 'rgba(244, 63, 94, 0.55)'],   // 6 Ruby Rose
  ];

  // Authentic BLAST shapes
  const BLAST_SHAPES = [
    [[1, 1], [1, 1]],
    [[1, 1, 1]],
    [[1], [1], [1]],
    [[1, 1, 1, 1]],
    [[1], [1], [1], [1]],
    [[1, 0], [1, 0], [1, 1]],
    [[0, 1], [0, 1], [1, 1]],
    [[1, 1, 1], [0, 1, 0]],
    [[1, 1, 0], [0, 1, 1]],
    [[1, 1], [1, 0]],
    [[1, 1], [0, 1]],
    [[1, 1]],
    [[1], [1]],
    [[1, 1, 1], [1, 1, 1]],
  ];

  // Classic FALL tetrominoes
  const FALL_SHAPES = [
    { m: [[1, 1, 1, 1]], c: 2 },
    { m: [[1, 1], [1, 1]], c: 3 },
    { m: [[0, 1, 0], [1, 1, 1]], c: 5 },
    { m: [[1, 0, 0], [1, 1, 1]], c: 1 },
    { m: [[0, 0, 1], [1, 1, 1]], c: 4 },
    { m: [[1, 1, 0], [0, 1, 1]], c: 6 },
    { m: [[0, 1, 1], [1, 1, 0]], c: 2 },
  ];

  let mode = 'blast';
  let autoPlay = true;
  let soundOn = false;
  let audioCtx = null;

  let cw = 540;
  let ch = 440;
  let dpr = 1;

  // Shared juice particles, popups, line flashes, plasma arcs, shake
  const particles = [];
  const popups = [];
  const flashes = [];
  const arcs = [];
  let shakeMag = 0;

  // Audio synthesizer (subtle native-feeling block snap & combo chime)
  function playTone(freq, dur, type, vol) {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(vol || 0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0008, audioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch { /* ignore */ }
  }

  function sfxPlace() { playTone(310, 0.075, 'triangle', 0.07); }
  function sfxClear(combo) {
    const base = 440 + Math.min(combo, 6) * 55;
    playTone(base, 0.14, 'sine', 0.08);
    setTimeout(() => playTone(base * 1.25, 0.18, 'triangle', 0.07), 55);
  }

  function spawnBurst(x, y, colorIdx, count) {
    const pal = PALETTE[(Math.max(1, colorIdx) - 1) % PALETTE.length];
    const n = count || 8;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.5;
      const spd = 70 + Math.random() * 140;
      particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 36,
        size: 3 + Math.random() * 4.5,
        color: i % 2 === 0 ? pal[0] : pal[1],
        life: 0.52 + Math.random() * 0.25,
        maxLife: 0.77,
      });
    }
  }

  function spawnPopup(x, y, text, color) {
    popups.push({ x, y, text, color: color || '#FDE047', life: 1.05, maxLife: 1.05 });
  }

  function drawRoundedRect(x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  // Authentic glossy 3D beveled Block Master jewel block
  function drawJewelCell(x, y, size, colorIdx, alpha, glowHighlight) {
    const pal = PALETTE[(Math.max(1, colorIdx) - 1) % PALETTE.length];
    const pad = Math.max(1.5, size * 0.065);
    const bx = x + pad;
    const by = y + pad;
    const bs = size - pad * 2;
    const rad = Math.max(4, bs * 0.22);

    ctx.save();
    if (alpha !== undefined && alpha < 1) ctx.globalAlpha = alpha;

    // Soft cast drop shadow
    ctx.fillStyle = 'rgba(2, 8, 22, 0.44)';
    drawRoundedRect(bx, by + 2.5, bs, bs, rad);
    ctx.fill();

    // Base rich vertical gradient
    const g = ctx.createLinearGradient(bx, by, bx, by + bs);
    g.addColorStop(0, pal[0]);
    g.addColorStop(0.26, pal[1]);
    g.addColorStop(1, pal[2]);
    ctx.fillStyle = g;
    drawRoundedRect(bx, by, bs, bs, rad);
    ctx.fill();

    // Top specular glass cushion sheen
    const sheenH = bs * 0.36;
    const sg = ctx.createLinearGradient(bx, by + 1, bx, by + sheenH);
    sg.addColorStop(0, 'rgba(255, 255, 255, 0.46)');
    sg.addColorStop(1, 'rgba(255, 255, 255, 0.03)');
    ctx.fillStyle = sg;
    drawRoundedRect(bx + 2, by + 1.5, bs - 4, sheenH, Math.max(2, rad - 1.5));
    ctx.fill();

    // Inner tactile center facet
    const inset = Math.max(3, bs * 0.19);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.lineWidth = 1;
    drawRoundedRect(bx + inset, by + inset, bs - inset * 2, bs - inset * 2, Math.max(2, rad * 0.55));
    ctx.stroke();

    // Outer crisp highlight rim
    ctx.strokeStyle = glowHighlight ? 'rgba(254, 240, 138, 0.92)' : 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = glowHighlight ? 2 : 1;
    drawRoundedRect(bx + 0.5, by + 0.5, bs - 1, bs - 1, rad);
    ctx.stroke();

    ctx.restore();
  }

  function drawEmptySocket(x, y, size) {
    const pad = Math.max(1.5, size * 0.075);
    const bx = x + pad;
    const by = y + pad;
    const bs = size - pad * 2;
    const rad = Math.max(4, bs * 0.2);

    ctx.fillStyle = 'rgba(7, 15, 34, 0.78)';
    drawRoundedRect(bx, by, bs, bs, rad);
    ctx.fill();

    ctx.strokeStyle = 'rgba(148, 188, 255, 0.08)';
    ctx.lineWidth = 1;
    drawRoundedRect(bx + 0.5, by + 0.5, bs - 1, bs - 1, rad);
    ctx.stroke();
  }

  function drawBoardFrame(x, y, w, h, accent) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#13264D');
    g.addColorStop(1, '#0A1630');
    ctx.fillStyle = g;
    drawRoundedRect(x, y, w, h, 16);
    ctx.fill();

    ctx.strokeStyle = accent || 'rgba(125, 211, 252, 0.24)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5, 16);
    ctx.stroke();
  }

  /* ========================================================================
     MODE 1: BLAST 8x8 (Interactive 3-Piece Dock + Drag/Click + Ghost Preview)
     ======================================================================== */
  const blast = {
    grid: [],
    dock: [null, null, null],
    selected: 0,
    dragging: false,
    pointerX: 0,
    pointerY: 0,
    hoverCell: null,
    score: 0,
    lines: 0,
    combo: 0,
    autoTimer: 0,
    layout: { bx: 0, by: 0, cell: 32, dockY: 0, dockSlots: [] },
  };

  function randomBlastPiece() {
    const m = BLAST_SHAPES[Math.floor(Math.random() * BLAST_SHAPES.length)];
    const c = 1 + Math.floor(Math.random() * PALETTE.length);
    return { m, c };
  }

  function refillBlastDock() {
    blast.dock = [randomBlastPiece(), randomBlastPiece(), randomBlastPiece()];
    blast.selected = 0;
  }

  function initBlast() {
    blast.grid = Array.from({ length: 8 }, () => Array(8).fill(0));
    // Seed an inviting playable opening board
    const seed = [
      [5, 0, 1], [5, 1, 1], [5, 2, 2], [5, 5, 3], [5, 6, 3],
      [6, 0, 4], [6, 1, 4], [6, 2, 2], [6, 6, 5], [6, 7, 5],
      [7, 1, 2], [7, 2, 2], [7, 4, 1], [7, 5, 3], [7, 6, 3],
    ];
    seed.forEach(([r, c, col]) => { blast.grid[r][c] = col; });
    blast.score = 180;
    blast.lines = 1;
    blast.combo = 1;
    blast.hoverCell = null;
    blast.dragging = false;
    refillBlastDock();
    syncHud();
  }

  function canPlaceBlast(grid, piece, row, col) {
    if (!piece) return false;
    for (let r = 0; r < piece.m.length; r++) {
      for (let c = 0; c < piece.m[r].length; c++) {
        if (!piece.m[r][c]) continue;
        const nr = row + r;
        const nc = col + c;
        if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8 || grid[nr][nc]) return false;
      }
    }
    return true;
  }

  function previewBlastClears(piece, row, col) {
    const temp = blast.grid.map((r) => r.slice());
    for (let r = 0; r < piece.m.length; r++) {
      for (let c = 0; c < piece.m[r].length; c++) {
        if (piece.m[r][c]) temp[row + r][col + c] = piece.c;
      }
    }
    const rows = [];
    const cols = [];
    for (let r = 0; r < 8; r++) if (temp[r].every((v) => v > 0)) rows.push(r);
    for (let c = 0; c < 8; c++) if (temp.every((rowArr) => rowArr[c] > 0)) cols.push(c);
    return { rows, cols };
  }

  function placeBlastPiece(slotIdx, row, col) {
    const piece = blast.dock[slotIdx];
    if (!piece || !canPlaceBlast(blast.grid, piece, row, col)) return false;

    let cellsPlaced = 0;
    for (let r = 0; r < piece.m.length; r++) {
      for (let c = 0; c < piece.m[r].length; c++) {
        if (piece.m[r][c]) {
          blast.grid[row + r][col + c] = piece.c;
          cellsPlaced++;
        }
      }
    }
    blast.dock[slotIdx] = null;
    blast.score += cellsPlaced * 10;
    sfxPlace();

    // Check completed rows & columns
    const fullRows = [];
    const fullCols = [];
    for (let r = 0; r < 8; r++) if (blast.grid[r].every((v) => v > 0)) fullRows.push(r);
    for (let c = 0; c < 8; c++) if (blast.grid.every((rowArr) => rowArr[c] > 0)) fullCols.push(c);

    const cleared = fullRows.length + fullCols.length;
    const { bx, by, cell } = blast.layout;

    if (cleared > 0) {
      blast.combo += 1;
      blast.lines += cleared;
      const pts = cleared * 120 * blast.combo;
      blast.score += pts;
      shakeMag = Math.min(8, 3 + cleared * 2.2);
      sfxClear(blast.combo);

      fullRows.forEach((r) => {
        flashes.push({ x: bx, y: by + r * cell, w: cell * 8, h: cell, life: 0.34, maxLife: 0.34 });
        for (let c = 0; c < 8; c++) {
          spawnBurst(bx + (c + 0.5) * cell, by + (r + 0.5) * cell, blast.grid[r][c], 5);
        }
      });
      fullCols.forEach((c) => {
        flashes.push({ x: bx + c * cell, y: by, w: cell, h: cell * 8, life: 0.34, maxLife: 0.34 });
        for (let r = 0; r < 8; r++) {
          spawnBurst(bx + (c + 0.5) * cell, by + (r + 0.5) * cell, blast.grid[r][c], 5);
        }
      });

      fullRows.forEach((r) => { for (let c = 0; c < 8; c++) blast.grid[r][c] = 0; });
      fullCols.forEach((c) => { for (let r = 0; r < 8; r++) blast.grid[r][c] = 0; });

      const label = blast.combo > 1 ? `+${pts} COMBO ×${blast.combo}!` : `+${pts} BLAST!`;
      spawnPopup(bx + cell * 4, by + (row + 0.5) * cell, label, '#FDE047');
    } else {
      blast.combo = 0;
    }

    // Refill dock if all 3 placed
    if (blast.dock.every((p) => p === null)) {
      refillBlastDock();
    } else {
      blast.selected = blast.dock.findIndex((p) => p !== null);
    }

    // If no remaining piece fits, reset cleanly with celebratory reset flash
    const anyFits = blast.dock.some((p) => {
      if (!p) return false;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (canPlaceBlast(blast.grid, p, r, c)) return true;
      return false;
    });
    if (!anyFits) {
      setTimeout(() => initBlast(), 650);
    }

    syncHud();
    return true;
  }

  function stepBlastAI() {
    let best = null;
    for (let si = 0; si < 3; si++) {
      const p = blast.dock[si];
      if (!p) continue;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (!canPlaceBlast(blast.grid, p, r, c)) continue;
          const prev = previewBlastClears(p, r, c);
          const clearScore = (prev.rows.length + prev.cols.length) * 100;
          // Prefer snug placement near neighbors
          let adj = 0;
          for (let pr = 0; pr < p.m.length; pr++) {
            for (let pc = 0; pc < p.m[pr].length; pc++) {
              if (!p.m[pr][pc]) continue;
              const nr = r + pr, nc = c + pc;
              if (nr === 0 || nr === 7) adj += 1;
              if (nc === 0 || nc === 7) adj += 1;
              if (nr > 0 && blast.grid[nr - 1][nc]) adj += 2;
              if (nr < 7 && blast.grid[nr + 1][nc]) adj += 2;
              if (nc > 0 && blast.grid[nr][nc - 1]) adj += 2;
              if (nc < 7 && blast.grid[nr][nc + 1]) adj += 2;
            }
          }
          const score = clearScore + adj + Math.random() * 1.5;
          if (!best || score > best.score) best = { si, r, c, score };
        }
      }
    }
    if (best) {
      blast.selected = best.si;
      placeBlastPiece(best.si, best.r, best.c);
    } else {
      initBlast();
    }
  }

  /* ========================================================================
     MODE 2: FALL (Playable 10x15 Falling Blocks + Ghost + Next Preview)
     ======================================================================== */
  const fall = {
    cols: 10,
    rows: 15,
    grid: [],
    cur: null,
    next: null,
    score: 0,
    lines: 0,
    combo: 0,
    dropTimer: 0,
    aiTimer: 0,
    layout: { bx: 0, by: 0, cell: 24 },
  };

  function makeFallPiece() {
    const def = FALL_SHAPES[Math.floor(Math.random() * FALL_SHAPES.length)];
    return {
      m: def.m.map((r) => r.slice()),
      c: def.c,
      x: Math.floor((fall.cols - def.m[0].length) / 2),
      y: 0,
    };
  }

  function fallCollides(m, px, py) {
    for (let r = 0; r < m.length; r++) {
      for (let c = 0; c < m[r].length; c++) {
        if (!m[r][c]) continue;
        const nx = px + c;
        const ny = py + r;
        if (nx < 0 || nx >= fall.cols || ny >= fall.rows) return true;
        if (ny >= 0 && fall.grid[ny][nx]) return true;
      }
    }
    return false;
  }

  function initFall() {
    fall.grid = Array.from({ length: fall.rows }, () => Array(fall.cols).fill(0));
    // Seed 2 starter rows with a clearable gap
    for (let c = 0; c < fall.cols; c++) {
      if (c !== 4 && c !== 5) fall.grid[fall.rows - 1][c] = 1 + (c % 5);
      if (c < 4 || c > 6) fall.grid[fall.rows - 2][c] = 1 + ((c + 2) % 5);
    }
    fall.cur = makeFallPiece();
    fall.next = makeFallPiece();
    fall.score = 240;
    fall.lines = 2;
    fall.combo = 1;
    syncHud();
  }

  function moveFall(dx) {
    if (!fall.cur) return;
    if (!fallCollides(fall.cur.m, fall.cur.x + dx, fall.cur.y)) fall.cur.x += dx;
  }

  function rotateFall() {
    if (!fall.cur) return;
    const m = fall.cur.m;
    const rot = m[0].map((_, c) => m.map((row) => row[c]).reverse());
    const kicks = [0, -1, 1, -2, 2];
    for (const k of kicks) {
      if (!fallCollides(rot, fall.cur.x + k, fall.cur.y)) {
        fall.cur.m = rot;
        fall.cur.x += k;
        sfxPlace();
        return;
      }
    }
  }

  function lockFallPiece() {
    const p = fall.cur;
    for (let r = 0; r < p.m.length; r++) {
      for (let c = 0; c < p.m[r].length; c++) {
        if (p.m[r][c] && p.y + r >= 0) {
          fall.grid[p.y + r][p.x + c] = p.c;
        }
      }
    }
    sfxPlace();
    const { bx, by, cell } = fall.layout;

    let cleared = 0;
    for (let r = fall.rows - 1; r >= 0; r--) {
      if (fall.grid[r].every((v) => v > 0)) {
        cleared++;
        flashes.push({ x: bx, y: by + r * cell, w: cell * fall.cols, h: cell, life: 0.36, maxLife: 0.36 });
        for (let c = 0; c < fall.cols; c++) {
          spawnBurst(bx + (c + 0.5) * cell, by + (r + 0.5) * cell, fall.grid[r][c], 5);
        }
        fall.grid.splice(r, 1);
        fall.grid.unshift(Array(fall.cols).fill(0));
        r++;
      }
    }

    if (cleared > 0) {
      fall.combo++;
      fall.lines += cleared;
      const pts = cleared * 150 * fall.combo;
      fall.score += pts;
      shakeMag = Math.min(8, 3 + cleared * 2.2);
      sfxClear(fall.combo);
      spawnPopup(bx + cell * 5, by + Math.max(2, p.y) * cell, `+${pts} ${cleared > 1 ? 'MULTI!' : 'CLEAR!'}`, '#7DD3FC');
    } else {
      fall.score += 15;
      fall.combo = 0;
    }

    fall.cur = fall.next || makeFallPiece();
    fall.next = makeFallPiece();
    if (fallCollides(fall.cur.m, fall.cur.x, fall.cur.y)) {
      initFall();
      return;
    }
    syncHud();
  }

  function stepFallDown() {
    if (!fall.cur) return;
    if (!fallCollides(fall.cur.m, fall.cur.x, fall.cur.y + 1)) {
      fall.cur.y++;
    } else {
      lockFallPiece();
    }
  }

  function hardDropFall() {
    if (!fall.cur) return;
    while (!fallCollides(fall.cur.m, fall.cur.x, fall.cur.y + 1)) {
      fall.cur.y++;
    }
    lockFallPiece();
  }

  function stepFallAI() {
    if (!fall.cur) return;
    // Choose a sensible target column for showcase
    const targetX = Math.floor(Math.random() * (fall.cols - fall.cur.m[0].length + 1));
    if (fall.cur.x < targetX) moveFall(1);
    else if (fall.cur.x > targetX) moveFall(-1);
    else if (Math.random() < 0.28) rotateFall();
    else stepFallDown();
  }

  /* ========================================================================
     MODE 3: 1v1 DUEL (Split-Screen Live Boards, Blitz Clock & Plasma Arcs)
     ======================================================================== */
  const duel = {
    rows: 7,
    cols: 6,
    p1: [],
    p2: [],
    s1: 420,
    s2: 390,
    lines: 4,
    combo: 2,
    clock: 90,
    timer: 0,
  };

  function seedDuelBoard() {
    const g = Array.from({ length: duel.rows }, () => Array(duel.cols).fill(0));
    for (let r = duel.rows - 3; r < duel.rows; r++) {
      for (let c = 0; c < duel.cols; c++) {
        if (Math.random() < 0.62) g[r][c] = 1 + Math.floor(Math.random() * PALETTE.length);
      }
    }
    return g;
  }

  function initDuel() {
    duel.p1 = seedDuelBoard();
    duel.p2 = seedDuelBoard();
    duel.s1 = 420;
    duel.s2 = 380;
    duel.lines = 4;
    duel.combo = 2;
    duel.clock = 90;
    syncHud();
  }

  function stepDuelMove(who) {
    const board = who === 1 ? duel.p1 : duel.p2;
    // Place a 2-cell block & possibly blast bottom row
    const col = 1 + Math.floor(Math.random() * PALETTE.length);
    let placed = 0;
    for (let r = duel.rows - 1; r >= 0 && placed < 2; r--) {
      for (let c = 0; c < duel.cols && placed < 2; c++) {
        if (!board[r][c]) {
          board[r][c] = col;
          placed++;
        }
      }
    }
    // Check clear
    const rowIdx = board.findIndex((row) => row.every((v) => v > 0));
    if (rowIdx !== -1) {
      board.splice(rowIdx, 1);
      board.unshift(Array(duel.cols).fill(0));
      const pts = 140;
      if (who === 1) {
        duel.s1 += pts;
        duel.lines++;
        duel.combo = Math.min(5, duel.combo + 1);
      } else {
        duel.s2 += pts;
      }
      sfxClear(duel.combo);
      // Launch luminous attack energy arc across screen
      const fromX = who === 1 ? cw * 0.27 : cw * 0.73;
      const toX = who === 1 ? cw * 0.73 : cw * 0.27;
      arcs.push({
        fromX, fromY: ch * 0.55,
        toX, toY: ch * 0.45,
        color: who === 1 ? '#38BDF8' : '#FF5E45',
        p: 0,
      });
      spawnPopup(fromX, ch * 0.36, who === 1 ? `+${pts} SALDIRI!` : `+${pts} KOMBO!`, who === 1 ? '#7DD3FC' : '#FF8A75');
    } else {
      if (who === 1) duel.s1 += 25;
      else duel.s2 += 25;
      sfxPlace();
    }
    if (board[1].filter((v) => v > 0).length >= 4) {
      if (who === 1) duel.p1 = seedDuelBoard();
      else duel.p2 = seedDuelBoard();
    }
    syncHud();
  }

  /* ========================================================================
     HUD & MODE SWITCHING
     ======================================================================== */
  function syncHud() {
    if (mode === 'blast') {
      if (scoreEl) scoreEl.textContent = String(blast.score);
      if (linesEl) linesEl.textContent = String(blast.lines);
      if (comboEl) comboEl.textContent = `×${Math.max(1, blast.combo)}`;
      if (hintEl) hintEl.textContent = t('demoHintBlast');
    } else if (mode === 'fall') {
      if (scoreEl) scoreEl.textContent = String(fall.score);
      if (linesEl) linesEl.textContent = String(fall.lines);
      if (comboEl) comboEl.textContent = `×${Math.max(1, fall.combo)}`;
      if (hintEl) hintEl.textContent = t('demoHintFall');
    } else {
      if (scoreEl) scoreEl.textContent = `${duel.s1} : ${duel.s2}`;
      if (linesEl) linesEl.textContent = String(duel.lines);
      if (comboEl) comboEl.textContent = `×${Math.max(1, duel.combo)}`;
      if (hintEl) hintEl.textContent = t('demoHint1v1');
    }
    if (autoBtn) autoBtn.textContent = autoPlay ? t('demoBtnPause') : t('demoBtnPlay');
    if (fallCtrls) fallCtrls.style.display = mode === 'fall' ? 'flex' : 'none';
  }

  function setMode(next) {
    mode = next;
    modeBtns.forEach((b) => {
      const m = b.getAttribute('data-demo-mode') === mode;
      b.classList.toggle('active', m);
      b.setAttribute('aria-selected', String(m));
    });
    particles.length = 0;
    popups.length = 0;
    flashes.length = 0;
    arcs.length = 0;
    syncHud();
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-demo-mode') || 'blast';
      setMode(m);
      window.GAMMA_A11Y?.caption?.(`${btn.textContent?.trim() || m}`, 'Block Master');
    });
  });

  autoBtn?.addEventListener('click', () => {
    autoPlay = !autoPlay;
    syncHud();
  });

  stepBtn?.addEventListener('click', () => {
    autoPlay = false;
    if (mode === 'blast') stepBlastAI();
    else if (mode === 'fall') hardDropFall();
    else stepDuelMove(1);
    syncHud();
  });

  resetBtn?.addEventListener('click', () => {
    if (mode === 'blast') initBlast();
    else if (mode === 'fall') initFall();
    else initDuel();
  });

  soundBtn?.addEventListener('click', () => {
    soundOn = !soundOn;
    soundBtn.classList.toggle('is-active', soundOn);
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    if (soundOn) sfxClear(1);
  });

  // Fall on-screen buttons
  document.getElementById('bm-fall-left')?.addEventListener('click', () => { autoPlay = false; moveFall(-1); syncHud(); });
  document.getElementById('bm-fall-right')?.addEventListener('click', () => { autoPlay = false; moveFall(1); syncHud(); });
  document.getElementById('bm-fall-rot')?.addEventListener('click', () => { autoPlay = false; rotateFall(); syncHud(); });
  document.getElementById('bm-fall-drop')?.addEventListener('click', () => { autoPlay = false; hardDropFall(); syncHud(); });

  // Keyboard support for FALL mode when stage is in view
  window.addEventListener('keydown', (e) => {
    if (mode !== 'fall') return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); autoPlay = false; moveFall(-1); syncHud(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); autoPlay = false; moveFall(1); syncHud(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); autoPlay = false; rotateFall(); syncHud(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); autoPlay = false; stepFallDown(); syncHud(); }
    else if (e.key === ' ') { e.preventDefault(); autoPlay = false; hardDropFall(); syncHud(); }
  });

  /* ========================================================================
     POINTER INTERACTION (BLAST Drag/Click & 1v1 Tap)
     ======================================================================== */
  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function updateBlastHover(px, py) {
    const { bx, by, cell } = blast.layout;
    const piece = blast.dock[blast.selected];
    if (!piece) { blast.hoverCell = null; return; }
    const c = Math.round((px - bx) / cell - piece.m[0].length / 2);
    const r = Math.round((py - by) / cell - piece.m.length / 2);
    if (canPlaceBlast(blast.grid, piece, r, c)) {
      blast.hoverCell = { r, c };
    } else {
      blast.hoverCell = null;
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    const pos = getCanvasPos(e);
    if (mode === 'blast') {
      // Check dock slot click
      for (let i = 0; i < blast.layout.dockSlots.length; i++) {
        const s = blast.layout.dockSlots[i];
        if (blast.dock[i] && pos.x >= s.x && pos.x <= s.x + s.w && pos.y >= s.y && pos.y <= s.y + s.h) {
          blast.selected = i;
          blast.dragging = true;
          blast.pointerX = pos.x;
          blast.pointerY = pos.y;
          autoPlay = false;
          syncHud();
          return;
        }
      }
      // Check board click to place currently selected piece
      updateBlastHover(pos.x, pos.y);
      if (blast.hoverCell) {
        autoPlay = false;
        placeBlastPiece(blast.selected, blast.hoverCell.r, blast.hoverCell.c);
        blast.hoverCell = null;
      }
    } else if (mode === 'duel') {
      autoPlay = false;
      stepDuelMove(1);
    } else if (mode === 'fall') {
      autoPlay = false;
      if (pos.x < cw * 0.35) moveFall(-1);
      else if (pos.x > cw * 0.65) moveFall(1);
      else rotateFall();
      syncHud();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const pos = getCanvasPos(e);
    blast.pointerX = pos.x;
    blast.pointerY = pos.y;
    if (mode === 'blast') {
      updateBlastHover(pos.x, pos.y);
    }
  });

  window.addEventListener('pointerup', () => {
    if (mode === 'blast' && blast.dragging) {
      if (blast.hoverCell) {
        placeBlastPiece(blast.selected, blast.hoverCell.r, blast.hoverCell.c);
      }
      blast.dragging = false;
      blast.hoverCell = null;
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (!blast.dragging) blast.hoverCell = null;
  });

  /* ========================================================================
     RENDERING
     ======================================================================== */
  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = Math.max(280, Math.round(rect.width));
    ch = Math.max(320, Math.round(rect.height));
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });

  function renderBlast() {
    const dockH = 88;
    const availH = ch - dockH - 22;
    const availW = cw - 24;
    const boardSize = Math.min(availW, availH, 324);
    const cell = Math.floor(boardSize / 8);
    const realBoard = cell * 8;
    const bx = Math.round((cw - realBoard) / 2);
    const by = Math.round((availH - realBoard) / 2) + 8;

    blast.layout.bx = bx;
    blast.layout.by = by;
    blast.layout.cell = cell;

    // Board ambient glow
    const glow = ctx.createRadialGradient(cw * 0.5, by + realBoard * 0.5, 20, cw * 0.5, by + realBoard * 0.5, realBoard * 0.85);
    glow.addColorStop(0, 'rgba(37, 99, 235, 0.24)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, cw, ch);

    drawBoardFrame(bx - 8, by - 8, realBoard + 16, realBoard + 16, 'rgba(56, 189, 248, 0.30)');

    // Compute golden clear preview rows/cols if hovering a valid placement
    let clearPreview = { rows: [], cols: [] };
    const selPiece = blast.dock[blast.selected];
    if (blast.hoverCell && selPiece) {
      clearPreview = previewBlastClears(selPiece, blast.hoverCell.r, blast.hoverCell.c);
    }

    // Draw 8x8 sockets & blocks
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cx = bx + c * cell;
        const cy = by + r * cell;
        const willBlast = clearPreview.rows.includes(r) || clearPreview.cols.includes(c);
        drawEmptySocket(cx, cy, cell);
        if (blast.grid[r][c]) {
          drawJewelCell(cx, cy, cell, blast.grid[r][c], 1, willBlast);
        } else if (willBlast) {
          ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
          drawRoundedRect(cx + 2, cy + 2, cell - 4, cell - 4, 5);
          ctx.fill();
        }
      }
    }

    // Draw ghost preview on board
    if (blast.hoverCell && selPiece) {
      for (let r = 0; r < selPiece.m.length; r++) {
        for (let c = 0; c < selPiece.m[r].length; c++) {
          if (!selPiece.m[r][c]) continue;
          const gx = bx + (blast.hoverCell.c + c) * cell;
          const gy = by + (blast.hoverCell.r + r) * cell;
          drawJewelCell(gx, gy, cell, selPiece.c, 0.56, clearPreview.rows.length + clearPreview.cols.length > 0);
        }
      }
    }

    // Draw 3-piece dock tray below board
    const dockW = Math.min(cw - 24, realBoard + 28);
    const dockX = Math.round((cw - dockW) / 2);
    const dockY = by + realBoard + 18;
    const slotW = Math.floor((dockW - 16) / 3);
    const slotH = 72;
    blast.layout.dockSlots = [];

    for (let i = 0; i < 3; i++) {
      const sx = dockX + i * (slotW + 8);
      blast.layout.dockSlots.push({ x: sx, y: dockY, w: slotW, h: slotH });
      const isSel = i === blast.selected && blast.dock[i];

      ctx.fillStyle = isSel ? 'rgba(37, 99, 235, 0.22)' : 'rgba(13, 26, 54, 0.72)';
      drawRoundedRect(sx, dockY, slotW, slotH, 13);
      ctx.fill();
      ctx.strokeStyle = isSel ? 'rgba(56, 189, 248, 0.65)' : 'rgba(148, 188, 255, 0.14)';
      ctx.lineWidth = isSel ? 1.6 : 1;
      drawRoundedRect(sx + 0.5, dockY + 0.5, slotW - 1, slotH - 1, 13);
      ctx.stroke();

      const p = blast.dock[i];
      if (p && !(blast.dragging && i === blast.selected)) {
        const rows = p.m.length;
        const cols = p.m[0].length;
        const mini = Math.min(18, Math.floor((slotW - 18) / cols), Math.floor((slotH - 16) / rows));
        const pw = cols * mini;
        const ph = rows * mini;
        const ox = sx + Math.round((slotW - pw) / 2);
        const oy = dockY + Math.round((slotH - ph) / 2);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (p.m[r][c]) drawJewelCell(ox + c * mini, oy + r * mini, mini, p.c, 1, false);
          }
        }
      }
    }

    // Draw dragged piece floating cleanly under pointer
    if (blast.dragging && selPiece) {
      const rows = selPiece.m.length;
      const cols = selPiece.m[0].length;
      const ox = blast.pointerX - (cols * cell) / 2;
      const oy = blast.pointerY - (rows * cell) / 2 - 14;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (selPiece.m[r][c]) drawJewelCell(ox + c * cell, oy + r * cell, cell, selPiece.c, 0.94, false);
        }
      }
    }
  }

  function renderFall() {
    const cell = Math.min(Math.floor((ch - 32) / fall.rows), Math.floor((cw - 128) / fall.cols), 26);
    const bw = cell * fall.cols;
    const bh = cell * fall.rows;
    const bx = Math.round((cw - bw - 88) / 2);
    const by = Math.round((ch - bh) / 2);
    fall.layout = { bx, by, cell };

    drawBoardFrame(bx - 8, by - 8, bw + 16, bh + 16, 'rgba(56, 189, 248, 0.30)');

    for (let r = 0; r < fall.rows; r++) {
      for (let c = 0; c < fall.cols; c++) {
        drawEmptySocket(bx + c * cell, by + r * cell, cell);
        if (fall.grid[r][c]) drawJewelCell(bx + c * cell, by + r * cell, cell, fall.grid[r][c], 1, false);
      }
    }

    // Ghost landing preview + active falling piece
    if (fall.cur) {
      let gy = fall.cur.y;
      while (!fallCollides(fall.cur.m, fall.cur.x, gy + 1)) gy++;
      for (let r = 0; r < fall.cur.m.length; r++) {
        for (let c = 0; c < fall.cur.m[r].length; c++) {
          if (!fall.cur.m[r][c]) continue;
          if (gy + r >= 0) {
            drawJewelCell(bx + (fall.cur.x + c) * cell, by + (gy + r) * cell, cell, fall.cur.c, 0.24, false);
          }
          if (fall.cur.y + r >= 0) {
            drawJewelCell(bx + (fall.cur.x + c) * cell, by + (fall.cur.y + r) * cell, cell, fall.cur.c, 1, false);
          }
        }
      }
    }

    // Next piece side card
    const nx = bx + bw + 20;
    const ny = by;
    const nw = 78;
    const nh = 96;
    drawBoardFrame(nx, ny, nw, nh, 'rgba(148, 188, 255, 0.22)');
    ctx.fillStyle = 'rgba(186, 214, 255, 0.72)';
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT', nx + nw / 2, ny + 18);

    if (fall.next) {
      const m = fall.next.m;
      const mini = 15;
      const ox = nx + (nw - m[0].length * mini) / 2;
      const oy = ny + 32 + (54 - m.length * mini) / 2;
      for (let r = 0; r < m.length; r++) {
        for (let c = 0; c < m[r].length; c++) {
          if (m[r][c]) drawJewelCell(ox + c * mini, oy + r * mini, mini, fall.next.c, 1, false);
        }
      }
    }
  }

  function renderDuel() {
    // Top Blitz Duel Tug-of-War Bar
    const barW = Math.min(cw - 36, 440);
    const barX = (cw - barW) / 2;
    const barY = 14;
    const total = Math.max(1, duel.s1 + duel.s2);
    const ratio = Math.min(0.84, Math.max(0.16, duel.s1 / total));

    ctx.fillStyle = 'rgba(12, 24, 52, 0.9)';
    drawRoundedRect(barX, barY, barW, 30, 15);
    ctx.fill();

    // Blue You fill vs Coral Rival fill
    ctx.fillStyle = '#2563EB';
    drawRoundedRect(barX + 3, barY + 3, (barW - 6) * ratio, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#FF5E45';
    drawRoundedRect(barX + 3 + (barW - 6) * ratio + 2, barY + 3, Math.max(0, (barW - 6) * (1 - ratio) - 2), 24, 12);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`SEN  ${duel.s1}`, barX + 14, barY + 19);
    ctx.textAlign = 'right';
    ctx.fillText(`${duel.s2}  RAKİP`, barX + barW - 14, barY + 19);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FDE047';
    ctx.fillText(`0:${String(Math.max(0, Math.ceil(duel.clock))).padStart(2, '0')}`, cw / 2, barY + 19);

    // Split-screen boards
    const gap = 24;
    const maxBoardW = (cw - 36 - gap) / 2;
    const cell = Math.min(Math.floor(maxBoardW / duel.cols), Math.floor((ch - 92) / duel.rows), 32);
    const bw = cell * duel.cols;
    const bh = cell * duel.rows;
    const totalW = bw * 2 + gap;
    const startX = Math.round((cw - totalW) / 2);
    const by = 64 + Math.round((ch - 76 - bh) / 2);

    [
      { board: duel.p1, x: startX, accent: 'rgba(56, 189, 248, 0.45)', label: 'SEN (1v1)' },
      { board: duel.p2, x: startX + bw + gap, accent: 'rgba(255, 94, 69, 0.45)', label: 'RAKİP' },
    ].forEach((side) => {
      drawBoardFrame(side.x - 7, by - 7, bw + 14, bh + 14, side.accent);
      for (let r = 0; r < duel.rows; r++) {
        for (let c = 0; c < duel.cols; c++) {
          drawEmptySocket(side.x + c * cell, by + r * cell, cell);
          if (side.board[r][c]) drawJewelCell(side.x + c * cell, by + r * cell, cell, side.board[r][c], 1, false);
        }
      }
    });
  }

  function renderEffects(dt) {
    // Line-clear laser flashes
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.life -= dt;
      if (f.life <= 0) { flashes.splice(i, 1); continue; }
      const a = f.life / f.maxLife;
      ctx.fillStyle = `rgba(254, 240, 138, ${(a * 0.65).toFixed(3)})`;
      drawRoundedRect(f.x, f.y, f.w, f.h, 8);
      ctx.fill();
    }

    // Combo plasma arcs (1v1)
    for (let i = arcs.length - 1; i >= 0; i--) {
      const arc = arcs[i];
      arc.p += dt * 1.8;
      if (arc.p >= 1) {
        spawnBurst(arc.toX, arc.toY, arc.color === '#38BDF8' ? 2 : 1, 10);
        arcs.splice(i, 1);
        continue;
      }
      const p = arc.p;
      const mx = (arc.fromX + arc.toX) / 2;
      const my = Math.min(arc.fromY, arc.toY) - 68;
      const x = (1 - p) * (1 - p) * arc.fromX + 2 * (1 - p) * p * mx + p * p * arc.toX;
      const y = (1 - p) * (1 - p) * arc.fromY + 2 * (1 - p) * p * my + p * p * arc.toY;

      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fillStyle = arc.color;
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 16;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Sparkling shards
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      drawRoundedRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size, 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Floating score / combo popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life -= dt;
      if (pop.life <= 0) { popups.splice(i, 1); continue; }
      pop.y -= 34 * dt;
      const a = Math.min(1, (pop.life / pop.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '800 15px "Rubik", "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(4, 10, 24, 0.72)';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  let lastTs = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const reduced = Boolean(window.GAMMA_A11Y?.isReducedMotion?.());

    if (autoPlay && !reduced) {
      if (mode === 'blast') {
        blast.autoTimer += dt;
        if (blast.autoTimer >= 1.25) {
          blast.autoTimer = 0;
          stepBlastAI();
        }
      } else if (mode === 'fall') {
        fall.dropTimer += dt;
        fall.aiTimer += dt;
        if (fall.aiTimer >= 0.42) { fall.aiTimer = 0; stepFallAI(); }
        if (fall.dropTimer >= 0.65) { fall.dropTimer = 0; stepFallDown(); }
      } else {
        duel.timer += dt;
        duel.clock = duel.clock <= 1 ? 90 : duel.clock - dt;
        if (duel.timer >= 1.1) {
          duel.timer = 0;
          stepDuelMove(Math.random() < 0.54 ? 1 : 2);
        }
      }
    } else if (mode === 'fall' && !reduced) {
      fall.dropTimer += dt;
      if (fall.dropTimer >= 0.78) {
        fall.dropTimer = 0;
        stepFallDown();
      }
    }

    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    if (shakeMag > 0.2 && !reduced) {
      ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
      shakeMag *= 0.84;
    } else {
      shakeMag = 0;
    }

    if (mode === 'blast') renderBlast();
    else if (mode === 'fall') renderFall();
    else renderDuel();

    renderEffects(dt);
    ctx.restore();

    requestAnimationFrame(loop);
  }

  initBlast();
  initFall();
  initDuel();
  setMode('blast');
  if (window.GAMMA_I18N) window.GAMMA_I18N.onChange(syncHud);
  requestAnimationFrame(loop);
})();
