// Rendering: deep-blue night, warm lantern light, mint exit beacon.
// Draw order: corridors and walls (explored bright, unexplored near-black),
// pickups, guards, player, then a radial darkness overlay for lantern fog,
// then beacons that must stay findable (exit, guard eyes, waypoint), HUD,
// the filling map panel, and any screen overlay (title / complete / over).
window.LL = window.LL || {};

LL.render = (function makeRender() {
  const C = LL.config;
  const P = C.palette;
  const M = LL.maze;
  let fogCanvas = null;

  // Where the maze sits on the stage, and how big one cell is.
  function layout(world) {
    const stage = C.stage;
    const tile = Math.floor(Math.min(stage.w / world.maze.cols, stage.h / world.maze.rows));
    const w = tile * world.maze.cols;
    const h = tile * world.maze.rows;
    return {
      tile,
      ox: stage.x + Math.round((stage.w - w) / 2),
      oy: stage.y + Math.round((stage.h - h) / 2),
      w, h,
    };
  }

  // The minimap rectangle inside the side panel (input uses it for clicks).
  function minimapRect(world) {
    const panel = C.panel;
    const boxW = panel.w - 36;
    const boxH = 330;
    const cell = Math.min(boxW / world.maze.cols, boxH / world.maze.rows);
    const w = cell * world.maze.cols;
    const h = cell * world.maze.rows;
    return { x: panel.x + (panel.w - w) / 2, y: panel.y + 52, w, h, cell };
  }

  function cellCenter(L, x, y) {
    return { px: L.ox + (x + 0.5) * L.tile, py: L.oy + (y + 0.5) * L.tile };
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function text(ctx, str, x, y, size, color, align, weight) {
    ctx.font = (weight || 700) + ' ' + size + 'px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  // ---- maze body ----------------------------------------------------------
  function drawMaze(ctx, world, L) {
    const maze = world.maze;
    // Stage backdrop.
    ctx.fillStyle = '#0a1329';
    roundRect(ctx, C.stage.x - 6, C.stage.y - 6, C.stage.w + 12, C.stage.h + 12, 16);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();

    for (const cell of maze.cells) {
      const explored = world.revealAll || world.explored.has(M.index(maze.cols, cell.x, cell.y));
      const x = L.ox + cell.x * L.tile;
      const y = L.oy + cell.y * L.tile;
      ctx.fillStyle = explored
        ? ((cell.x + cell.y) % 2 === 0 ? P.floorA : P.floorB)
        : P.floorDark;
      ctx.fillRect(x, y, L.tile, L.tile);
    }

    // Footprints: your recent trail, fading — dead ends feel visited.
    for (const fp of world.footprints) {
      const age = world.clock - fp.at;
      if (age > 14) continue;
      const c = cellCenter(L, fp.x, fp.y);
      ctx.fillStyle = 'rgba(255,201,94,' + (0.20 * (1 - age / 14)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(c.px, c.py, Math.max(2, L.tile * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }

    drawEntranceAndExit(ctx, world, L);
    for (const oil of world.oils) if (!oil.taken) drawOil(ctx, world, L, oil);
    for (const key of world.keys) if (!key.taken) drawKey(ctx, world, L, key);
    drawWalls(ctx, world, L);
  }

  function drawWalls(ctx, world, L) {
    const maze = world.maze;
    const t = L.tile;
    const thick = Math.max(4, t * 0.16);
    ctx.lineCap = 'round';
    // Two passes: dark silhouette for unexplored, lit stone for explored,
    // with a bright top edge so walls and corridors read instantly.
    for (const pass of ['dark', 'lit']) {
      for (const cell of maze.cells) {
        const explored = world.revealAll || world.explored.has(M.index(maze.cols, cell.x, cell.y));
        if ((pass === 'lit') !== explored) continue;
        const x = L.ox + cell.x * t;
        const y = L.oy + cell.y * t;
        ctx.strokeStyle = explored ? P.wall : P.wallDark;
        ctx.lineWidth = thick;
        ctx.beginPath();
        if (cell.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + t, y); }
        if (cell.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + t); }
        if (cell.y === maze.rows - 1 && cell.walls.s) { ctx.moveTo(x, y + t); ctx.lineTo(x + t, y + t); }
        if (cell.x === maze.cols - 1 && cell.walls.e) { ctx.moveTo(x + t, y); ctx.lineTo(x + t, y + t); }
        ctx.stroke();
        if (explored) {
          ctx.strokeStyle = P.wallTop;
          ctx.lineWidth = Math.max(1.5, thick * 0.32);
          ctx.beginPath();
          if (cell.walls.n) { ctx.moveTo(x, y - thick * 0.28); ctx.lineTo(x + t, y - thick * 0.28); }
          if (cell.walls.w) { ctx.moveTo(x - thick * 0.28, y); ctx.lineTo(x - thick * 0.28, y + t); }
          ctx.stroke();
        }
      }
    }
  }

  function drawEntranceAndExit(ctx, world, L) {
    const t = L.tile;
    // Entrance arch where you came in (and where guards send you back to).
    const s = cellCenter(L, world.start.x, world.start.y);
    ctx.strokeStyle = 'rgba(157,178,216,0.8)';
    ctx.lineWidth = Math.max(2, t * 0.07);
    ctx.beginPath();
    ctx.arc(s.px, s.py + t * 0.22, t * 0.3, Math.PI, 0);
    ctx.stroke();
    text(ctx, 'IN', s.px, s.py + t * 0.34, Math.max(9, t * 0.26), P.dim, 'center', 800);

    // Exit portal: mint glow, gate bars while locked, open doorway when free.
    const e = cellCenter(L, world.exit.x, world.exit.y);
    const pulse = 0.75 + 0.25 * Math.sin(world.clock * 3.2);
    const glow = ctx.createRadialGradient(e.px, e.py, 2, e.px, e.py, t * 1.15);
    glow.addColorStop(0, 'rgba(94,242,184,' + (0.55 * pulse).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(94,242,184,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(e.px - t * 1.15, e.py - t * 1.15, t * 2.3, t * 2.3);
    ctx.fillStyle = world.exitOpen ? '#d9fff0' : '#0e3d2c';
    roundRect(ctx, e.px - t * 0.3, e.py - t * 0.38, t * 0.6, t * 0.76, t * 0.22);
    ctx.fill();
    ctx.strokeStyle = P.exit;
    ctx.lineWidth = Math.max(2, t * 0.08);
    ctx.stroke();
    if (!world.exitOpen) {
      ctx.strokeStyle = P.key;
      ctx.lineWidth = Math.max(2, t * 0.07);
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(e.px + i * t * 0.17, e.py - t * 0.36);
        ctx.lineTo(e.px + i * t * 0.17, e.py + t * 0.36);
        ctx.stroke();
      }
      // Padlock.
      ctx.fillStyle = P.key;
      roundRect(ctx, e.px - t * 0.13, e.py - t * 0.02, t * 0.26, t * 0.24, 3);
      ctx.fill();
      ctx.strokeStyle = P.key;
      ctx.beginPath();
      ctx.arc(e.px, e.py - t * 0.02, t * 0.1, Math.PI, 0);
      ctx.stroke();
    }
    text(ctx, 'EXIT', e.px, e.py - t * 0.58, Math.max(10, t * 0.3), P.exit, 'center', 900);
  }

  function drawKey(ctx, world, L, key) {
    const explored = world.revealAll || world.explored.has(M.index(world.maze.cols, key.x, key.y));
    if (!explored) return;
    const c = cellCenter(L, key.x, key.y);
    const t = L.tile;
    const bob = Math.sin(world.clock * 2.6 + key.x) * t * 0.05;
    const glow = ctx.createRadialGradient(c.px, c.py + bob, 1, c.px, c.py + bob, t * 0.62);
    glow.addColorStop(0, 'rgba(255,217,77,0.5)');
    glow.addColorStop(1, 'rgba(255,217,77,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(c.px - t * 0.62, c.py - t * 0.62 + bob, t * 1.24, t * 1.24);
    ctx.strokeStyle = P.key;
    ctx.lineWidth = Math.max(2.5, t * 0.1);
    ctx.beginPath();
    ctx.arc(c.px - t * 0.14, c.py + bob, t * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c.px + t * 0.0, c.py + bob);
    ctx.lineTo(c.px + t * 0.3, c.py + bob);
    ctx.moveTo(c.px + t * 0.2, c.py + bob);
    ctx.lineTo(c.px + t * 0.2, c.py + bob + t * 0.16);
    ctx.moveTo(c.px + t * 0.3, c.py + bob);
    ctx.lineTo(c.px + t * 0.3, c.py + bob + t * 0.2);
    ctx.stroke();
  }

  function drawOil(ctx, world, L, oil) {
    const explored = world.revealAll || world.explored.has(M.index(world.maze.cols, oil.x, oil.y));
    if (!explored) return;
    const c = cellCenter(L, oil.x, oil.y);
    const t = L.tile;
    const flicker = 0.85 + 0.15 * Math.sin(world.clock * 7 + oil.x * 2 + oil.y);
    const glow = ctx.createRadialGradient(c.px, c.py, 1, c.px, c.py, t * 0.55 * flicker);
    glow.addColorStop(0, 'rgba(255,138,92,0.45)');
    glow.addColorStop(1, 'rgba(255,138,92,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(c.px - t * 0.6, c.py - t * 0.6, t * 1.2, t * 1.2);
    // Flask body + neck + flame.
    ctx.fillStyle = '#7a3b1e';
    roundRect(ctx, c.px - t * 0.17, c.py - t * 0.05, t * 0.34, t * 0.36, t * 0.1);
    ctx.fill();
    ctx.fillStyle = P.oil;
    roundRect(ctx, c.px - t * 0.13, c.py + t * 0.08, t * 0.26, t * 0.19, t * 0.07);
    ctx.fill();
    ctx.fillStyle = '#5b2c14';
    ctx.fillRect(c.px - t * 0.07, c.py - t * 0.2, t * 0.14, t * 0.16);
    ctx.fillStyle = P.lantern;
    ctx.beginPath();
    ctx.ellipse(c.px, c.py - t * 0.3, t * 0.08, t * 0.14 * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGuard(ctx, world, L, g) {
    const explored = world.revealAll || world.explored.has(M.index(world.maze.cols, g.cx, g.cy));
    const c = cellCenter(L, g.x, g.y);
    const t = L.tile;
    const stunned = world.clock < g.stunUntil;
    const sway = Math.sin(world.clock * 2.2 + g.phase) * t * 0.04;
    if (explored) {
      // Cloaked shadow: dark body, jagged hem, hood.
      ctx.fillStyle = 'rgba(10,6,24,0.92)';
      ctx.beginPath();
      ctx.moveTo(c.px + sway, c.py - t * 0.42);
      ctx.quadraticCurveTo(c.px + t * 0.34, c.py - t * 0.3, c.px + t * 0.3, c.py + t * 0.3);
      for (let i = 3; i >= -3; i -= 1) {
        ctx.lineTo(c.px + i * t * 0.1, c.py + t * (i % 2 === 0 ? 0.24 : 0.38));
      }
      ctx.quadraticCurveTo(c.px - t * 0.34, c.py - t * 0.3, c.px + sway, c.py - t * 0.42);
      ctx.fill();
      ctx.strokeStyle = g.hunting && !stunned ? 'rgba(255,84,112,0.75)' : 'rgba(120,90,200,0.55)';
      ctx.lineWidth = Math.max(1.5, t * 0.05);
      ctx.stroke();
    }
    // Eyes glow through the dark when hunting: the dead end you can feel coming.
    if (explored || g.hunting) {
      const eyeColor = stunned ? '#8fa3c8' : P.guardEye;
      ctx.fillStyle = eyeColor;
      const ey = c.py - t * 0.16 + (stunned ? t * 0.05 : 0);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(c.px + sway + s * t * 0.11, ey, Math.max(2, t * 0.055), 0, Math.PI * 2);
        ctx.fill();
      }
      if (g.hunting && !stunned) {
        text(ctx, '!', c.px + sway, c.py - t * 0.62, Math.max(14, t * 0.42), P.danger, 'center', 900);
      }
      if (stunned) {
        text(ctx, '✦ ✦', c.px + sway, c.py - t * 0.58, Math.max(11, t * 0.3), P.lantern, 'center', 800);
      }
    }
  }

  function drawPlayer(ctx, world, L) {
    const p = world.player;
    const c = cellCenter(L, p.x, p.y);
    const t = L.tile;
    const bob = p.moving ? Math.abs(Math.sin(world.clock * 14)) * t * 0.05 : Math.sin(world.clock * 2.4) * t * 0.02;
    const blink = world.clock < world.invulnerableUntil && Math.floor(world.clock * 10) % 2 === 0;
    ctx.save();
    if (blink) ctx.globalAlpha = 0.45;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(c.px, c.py + t * 0.36, t * 0.26, t * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak (warm amber, so the hero reads against blue stone).
    ctx.fillStyle = '#e8862e';
    ctx.beginPath();
    ctx.moveTo(c.px, c.py - t * 0.4 - bob);
    ctx.quadraticCurveTo(c.px + t * 0.32, c.py - t * 0.26 - bob, c.px + t * 0.27, c.py + t * 0.34 - bob);
    ctx.lineTo(c.px - t * 0.27, c.py + t * 0.34 - bob);
    ctx.quadraticCurveTo(c.px - t * 0.32, c.py - t * 0.26 - bob, c.px, c.py - t * 0.4 - bob);
    ctx.fill();
    ctx.fillStyle = '#c96a1d';
    ctx.beginPath();
    ctx.moveTo(c.px, c.py - t * 0.4 - bob);
    ctx.quadraticCurveTo(c.px + t * 0.32, c.py - t * 0.26 - bob, c.px + t * 0.27, c.py + t * 0.34 - bob);
    ctx.lineTo(c.px + t * 0.05, c.py + t * 0.34 - bob);
    ctx.quadraticCurveTo(c.px + t * 0.12, c.py - t * 0.2 - bob, c.px, c.py - t * 0.4 - bob);
    ctx.fill();
    // Hood + face.
    ctx.fillStyle = '#8a4a12';
    ctx.beginPath();
    ctx.arc(c.px, c.py - t * 0.24 - bob, t * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd9a8';
    ctx.beginPath();
    ctx.arc(c.px, c.py - t * 0.2 - bob, t * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#33200c';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(c.px + s * t * 0.055, c.py - t * 0.21 - bob, Math.max(1.4, t * 0.028), 0, Math.PI * 2);
      ctx.fill();
    }
    // Lantern held out toward facing.
    const dirs = { east: [1, 0.25], west: [-1, 0.25], north: [0.7, -0.4], south: [0.7, 0.55] };
    const d = dirs[p.facing] || dirs.east;
    const lx = c.px + d[0] * t * 0.38;
    const ly = c.py + d[1] * t * 0.38 - bob;
    ctx.strokeStyle = '#5b3a16';
    ctx.lineWidth = Math.max(2, t * 0.06);
    ctx.beginPath();
    ctx.moveTo(c.px + d[0] * t * 0.14, c.py + t * 0.05 - bob);
    ctx.lineTo(lx, ly - t * 0.14);
    ctx.stroke();
    ctx.fillStyle = '#3a2a12';
    roundRect(ctx, lx - t * 0.11, ly - t * 0.14, t * 0.22, t * 0.3, 3);
    ctx.fill();
    ctx.fillStyle = P.lantern;
    roundRect(ctx, lx - t * 0.07, ly - t * 0.09, t * 0.14, t * 0.2, 2);
    ctx.fill();
    ctx.restore();
  }

  // Lantern fog: darkness with a soft hole around the player. Explored
  // corridors stay dimly readable beyond the light; unexplored stay black.
  function drawFog(ctx, world, L) {
    if (!fogCanvas) {
      fogCanvas = document.createElement('canvas');
      fogCanvas.width = C.width;
      fogCanvas.height = C.height;
    }
    const f = fogCanvas.getContext('2d');
    f.clearRect(0, 0, C.width, C.height);
    const alpha = world.revealAll ? 0.07 : 0.58;
    f.fillStyle = 'rgba(3,6,16,' + alpha + ')';
    f.fillRect(C.stage.x - 6, C.stage.y - 6, C.stage.w + 12, C.stage.h + 12);
    const p = cellCenter(L, world.player.x, world.player.y);
    const radius = world.lanternRadius() * L.tile;
    f.globalCompositeOperation = 'destination-out';
    const hole = f.createRadialGradient(p.px, p.py, radius * 0.25, p.px, p.py, radius);
    hole.addColorStop(0, 'rgba(0,0,0,1)');
    hole.addColorStop(0.65, 'rgba(0,0,0,0.88)');
    hole.addColorStop(1, 'rgba(0,0,0,0)');
    f.fillStyle = hole;
    f.fillRect(p.px - radius, p.py - radius, radius * 2, radius * 2);
    f.globalCompositeOperation = 'source-over';
    ctx.drawImage(fogCanvas, 0, 0);

    // Warm light wash inside the lantern radius.
    const wash = ctx.createRadialGradient(p.px, p.py, 4, p.px, p.py, radius);
    const flare = world.clock < world.flareUntil;
    wash.addColorStop(0, flare ? 'rgba(255,214,120,0.34)' : 'rgba(255,190,90,0.20)');
    wash.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(p.px - radius, p.py - radius, radius * 2, radius * 2);
  }

  function drawBeacons(ctx, world, L) {
    const t = L.tile;
    // Exit beacon shaft: always findable, even through fog.
    const e = cellCenter(L, world.exit.x, world.exit.y);
    const pulse = 0.6 + 0.4 * Math.sin(world.clock * 3.2);
    ctx.fillStyle = 'rgba(94,242,184,' + (0.16 * pulse).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(e.px - t * 0.22, e.py);
    ctx.lineTo(e.px + t * 0.22, e.py);
    ctx.lineTo(e.px + t * 0.55, e.py - t * 2.1);
    ctx.lineTo(e.px - t * 0.55, e.py - t * 2.1);
    ctx.closePath();
    ctx.fill();
    text(ctx, 'EXIT', e.px, e.py - t * 0.58, Math.max(10, t * 0.3), P.exit, 'center', 900);

    // Waypoint marker from a minimap / maze click.
    if (world.waypoint) {
      const w = cellCenter(L, world.waypoint.x, world.waypoint.y);
      const r = t * (0.3 + 0.06 * Math.sin(world.clock * 5));
      ctx.strokeStyle = P.lantern;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w.px, w.py, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = P.lantern;
      ctx.beginPath();
      ctx.arc(w.px, w.py, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Danger vignette when a guard is close: feel the hunt before you see it.
    const near = world.nearestGuardDistance();
    if (world.screen === 'play' && near < 3.4) {
      const a = 0.30 * (1 - near / 3.4) * (0.75 + 0.25 * Math.sin(world.clock * 6));
      const grad = ctx.createRadialGradient(640, 400, 320, 640, 400, 760);
      grad.addColorStop(0, 'rgba(255,60,90,0)');
      grad.addColorStop(1, 'rgba(255,60,90,' + a.toFixed(3) + ')');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, C.width, C.height);
    }
  }

  // ---- HUD + panel ----------------------------------------------------------
  function statBox(ctx, x, y, w, label, value, color) {
    ctx.fillStyle = P.panel;
    roundRect(ctx, x, y, w, C.hud.h, 12);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, label, x + w / 2, y + 16, 13, P.dim, 'center', 800);
    text(ctx, value, x + w / 2, y + 42, 26, color || P.ink, 'center', 900);
  }

  function drawHud(ctx, world) {
    const y = C.hud.y;
    // Title block.
    ctx.fillStyle = P.panel;
    roundRect(ctx, C.hud.x, y, 300, C.hud.h, 12);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.stroke();
    text(ctx, '🏮 LANTERN LABYRINTH', C.hud.x + 18, y + 24, 21, P.lantern, 'left', 900);
    text(ctx, 'Level ' + world.level + '  ·  ' + world.maze.cols + '×' + world.maze.rows + ' maze  ·  ' +
      world.spec.guards + (world.spec.guards === 1 ? ' guard' : ' guards'),
      C.hud.x + 18, y + 48, 14, P.dim, 'left', 700);

    statBox(ctx, 340, y, 128, '⏱ TIME', formatTime(world.time), world.time > world.par ? P.oil : P.ink);
    statBox(ctx, 480, y, 128, '👣 STEPS', String(world.steps));
    statBox(ctx, 620, y, 150, '🗝 KEYS', world.keysHeld + ' / ' + world.spec.keys,
      world.exitOpen ? P.exit : P.key);

    // Oil gauge.
    ctx.fillStyle = P.panel;
    roundRect(ctx, 782, y, 220, C.hud.h, 12);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.stroke();
    text(ctx, '🪔 LANTERN OIL', 782 + 110, y + 16, 13, P.dim, 'center', 800);
    ctx.fillStyle = '#1b2a4d';
    roundRect(ctx, 798, y + 30, 188, 16, 8);
    ctx.fill();
    const frac = Math.max(0, world.fuel / C.player.startFuel);
    ctx.fillStyle = frac < 0.25 ? P.danger : frac < 0.5 ? P.oil : P.lantern;
    if (frac > 0.01) {
      roundRect(ctx, 798, y + 30, Math.max(14, 188 * frac), 16, 8);
      ctx.fill();
    }
    text(ctx, Math.round(world.fuel) + '', 892, y + 38, 13, '#101a30', 'center', 900);

    statBox(ctx, 1014, y, 242, '★ SCORE', String(world.score), P.lantern);
  }

  function drawMinimap(ctx, world) {
    const panel = C.panel;
    ctx.fillStyle = P.panel;
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 16);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();

    const exploredPct = Math.round(world.exploredShare() * 100);
    text(ctx, '🗺  MAP — fills as you explore', panel.x + 20, panel.y + 26, 17, P.ink, 'left', 900);
    text(ctx, exploredPct + '%', panel.x + panel.w - 20, panel.y + 26, 17, P.lantern, 'right', 900);

    const mm = minimapRect(world);
    ctx.fillStyle = '#081020';
    roundRect(ctx, mm.x - 8, mm.y - 8, mm.w + 16, mm.h + 16, 10);
    ctx.fill();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const maze = world.maze;
    for (const cell of maze.cells) {
      const explored = world.revealAll || world.explored.has(M.index(maze.cols, cell.x, cell.y));
      if (!explored) continue;
      const x = mm.x + cell.x * mm.cell;
      const y = mm.y + cell.y * mm.cell;
      ctx.fillStyle = '#2b4a85';
      ctx.fillRect(x + 0.5, y + 0.5, mm.cell - 1, mm.cell - 1);
      // Corridor connectors through open walls, so the map reads as routes.
      ctx.fillStyle = '#3c63ad';
      if (!cell.walls.e && cell.x < maze.cols - 1) ctx.fillRect(x + mm.cell - 1, y + mm.cell * 0.3, 2, mm.cell * 0.4);
      if (!cell.walls.s && cell.y < maze.rows - 1) ctx.fillRect(x + mm.cell * 0.3, y + mm.cell - 1, mm.cell * 0.4, 2);
    }
    // Wall edges on explored cells: the map reads as routes you can plan on.
    ctx.strokeStyle = '#0b1834';
    ctx.lineWidth = Math.max(1.2, mm.cell * 0.12);
    ctx.beginPath();
    for (const cell of maze.cells) {
      const explored = world.revealAll || world.explored.has(M.index(maze.cols, cell.x, cell.y));
      if (!explored) continue;
      const x = mm.x + cell.x * mm.cell;
      const y = mm.y + cell.y * mm.cell;
      if (cell.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + mm.cell, y); }
      if (cell.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + mm.cell); }
      if (cell.y === maze.rows - 1 && cell.walls.s) { ctx.moveTo(x, y + mm.cell); ctx.lineTo(x + mm.cell, y + mm.cell); }
      if (cell.x === maze.cols - 1 && cell.walls.e) { ctx.moveTo(x + mm.cell, y); ctx.lineTo(x + mm.cell, y + mm.cell); }
    }
    ctx.stroke();
    const dot = (cx, cy, r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mm.x + (cx + 0.5) * mm.cell, mm.y + (cy + 0.5) * mm.cell, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const oil of world.oils) {
      if (!oil.taken && (world.revealAll || world.explored.has(M.index(maze.cols, oil.x, oil.y)))) {
        dot(oil.x, oil.y, Math.max(2.5, mm.cell * 0.2), P.oil);
      }
    }
    for (const key of world.keys) {
      if (!key.taken && (world.revealAll || world.explored.has(M.index(maze.cols, key.x, key.y)))) {
        dot(key.x, key.y, Math.max(3, mm.cell * 0.26), P.key);
      }
    }
    for (const g of world.guards) {
      if (world.revealAll || world.explored.has(M.index(maze.cols, g.cx, g.cy))) {
        dot(g.x, g.y, Math.max(3, mm.cell * 0.26), P.guardEye);
      }
    }
    // Exit marker always shows: the beacon you are working toward.
    const ex = mm.x + (world.exit.x + 0.5) * mm.cell;
    const ey = mm.y + (world.exit.y + 0.5) * mm.cell;
    ctx.fillStyle = P.exit;
    ctx.beginPath();
    ctx.moveTo(ex, ey - mm.cell * 0.55);
    ctx.lineTo(ex + mm.cell * 0.45, ey + mm.cell * 0.4);
    ctx.lineTo(ex - mm.cell * 0.45, ey + mm.cell * 0.4);
    ctx.closePath();
    ctx.fill();
    text(ctx, world.exitOpen ? 'EXIT OPEN' : 'EXIT 🔒', ex, ey - mm.cell * 0.85, 12, P.exit, 'center', 900);
    if (world.waypoint) dot(world.waypoint.x, world.waypoint.y, 4, P.lantern);
    // Player: warm pulsing dot with a ring.
    const px = mm.x + (world.player.x + 0.5) * mm.cell;
    const py = mm.y + (world.player.y + 0.5) * mm.cell;
    ctx.strokeStyle = P.lantern;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(6, mm.cell * 0.5) + Math.sin(world.clock * 4) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    dot(world.player.x, world.player.y, Math.max(3.5, mm.cell * 0.3), '#fff3d6');

    drawPanelInfo(ctx, world, mm);
  }

  function drawPanelInfo(ctx, world, mm) {
    const panel = C.panel;
    let y = mm.y + mm.h + 34;
    const keysLeft = world.spec.keys - world.keysHeld;
    const objective = world.exitOpen
      ? '🎯 Reach the mint EXIT beacon!'
      : '🎯 Find ' + keysLeft + ' more brass ' + (keysLeft === 1 ? 'key' : 'keys') + ' → open EXIT';
    ctx.fillStyle = 'rgba(255,201,94,0.12)';
    roundRect(ctx, panel.x + 16, y - 16, panel.w - 32, 40, 10);
    ctx.fill();
    text(ctx, objective, panel.x + panel.w / 2, y + 4, 15.5, P.lantern, 'center', 800);
    y += 48;

    const legend = [
      ['🗝', 'Brass key — opens the exit gate', P.key],
      ['🪔', 'Lamp oil — refills lantern + light', P.oil],
      ['👁', 'Shadow guard — catch = +15s, back to IN', P.guardEye],
      ['▲', 'Exit beacon — locked until keys found', P.exit],
    ];
    for (const row of legend) {
      text(ctx, row[0], panel.x + 26, y, 16, row[2], 'center', 900);
      text(ctx, row[1], panel.x + 48, y, 14.5, P.dim, 'left', 600);
      y += 26;
    }
    y += 8;
    const controls = [
      'Move: WASD / arrow keys (hold to run)',
      'Click a corridor or the map: walk / waypoint',
      'Space: lantern flare (stuns guards, burns oil)',
      'P pause · R restart level · M mute',
    ];
    for (const line of controls) {
      text(ctx, line, panel.x + 20, y, 14, P.dim, 'left', 600);
      y += 23;
    }
    y += 6;
    text(ctx, 'Par time ' + formatTime(world.par) + '  ·  Best score ' + Math.max(world.best, world.score),
      panel.x + 20, y, 14, P.dim, 'left', 700);
  }

  function drawToast(ctx, world) {
    if (!world.toast || world.clock > world.toastUntil) return;
    ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(world.toast).width + 44;
    const x = C.stage.x + (C.stage.w - w) / 2;
    const y = C.stage.y + C.stage.h - 52;
    ctx.fillStyle = 'rgba(8,14,32,0.88)';
    roundRect(ctx, x, y, w, 42, 21);
    ctx.fill();
    ctx.strokeStyle = P.lantern;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, world.toast, x + w / 2, y + 21, 19, P.ink, 'center', 800);
  }

  // ---- screens --------------------------------------------------------------
  function dimStage(ctx, alpha) {
    ctx.fillStyle = 'rgba(4,8,20,' + alpha + ')';
    ctx.fillRect(C.stage.x - 6, C.stage.y - 6, C.stage.w + 12, C.stage.h + 12);
  }

  function drawTitle(ctx, world) {
    dimStage(ctx, 0.14);
    const cx = C.stage.x + C.stage.w / 2;
    ctx.fillStyle = 'rgba(9,16,38,0.90)';
    roundRect(ctx, cx - 345, 146, 690, 438, 22);
    ctx.fill();
    ctx.strokeStyle = P.lantern;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(ctx, '🏮', cx, 192, 48, P.lantern, 'center', 900);
    text(ctx, 'LANTERN LABYRINTH', cx, 244, 44, P.ink, 'center', 900);
    text(ctx, 'Carry your light through the dark. Find the brass keys,', cx, 284, 18.5, P.dim, 'center', 600);
    text(ctx, 'open the mint exit gate, and stay ahead of the shadow guards.', cx, 309, 18.5, P.dim, 'center', 600);
    const rows = [
      ['🗝  Brass keys', 'hidden in dead ends — the exit stays locked without them'],
      ['🪔  Lamp oil', 'keeps your lantern bright; in the dark, the run ends'],
      ['👁  Shadow guards', 'hunt by corridor — caught means +15s and back to IN'],
      ['✦  Lantern flare', 'Space: burn oil to stun guards and reveal the way'],
    ];
    let y = 350;
    for (const row of rows) {
      text(ctx, row[0], cx - 320, y, 17, P.lantern, 'left', 800);
      text(ctx, row[1], cx - 140, y, 15.5, P.ink, 'left', 600);
      y += 32;
    }
    const pulse = 0.75 + 0.25 * Math.sin(world.clock * 4);
    ctx.fillStyle = 'rgba(255,201,94,' + pulse.toFixed(3) + ')';
    roundRect(ctx, cx - 190, 484, 380, 48, 24);
    ctx.fill();
    text(ctx, '▶  Press ENTER or click to play', cx, 508, 20, '#241503', 'center', 900);
    text(ctx, 'WASD / arrows move · click corridor or map to walk · every level bigger, more keys, more guards',
      cx, 556, 14, P.dim, 'center', 600);
  }

  function drawResult(ctx, world, over) {
    dimStage(ctx, 0.45);
    const r = world.lastResult || {};
    const cx = C.stage.x + C.stage.w / 2;
    ctx.fillStyle = 'rgba(9,16,38,0.94)';
    roundRect(ctx, cx - 330, 138, 660, 506, 22);
    ctx.fill();
    ctx.strokeStyle = over ? P.danger : P.exit;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(ctx, over ? '🪔 THE LANTERN WENT OUT' : '✦ LEVEL ' + r.level + ' CLEAR! ✦',
      cx, 186, 36, over ? P.oil : P.exit, 'center', 900);
    if (!over) {
      // Rating medallion + stars.
      ctx.fillStyle = P.lantern;
      ctx.beginPath();
      ctx.arc(cx, 250, 38, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, r.rating, cx, 252, 42, '#241503', 'center', 900);
      const stars = r.rating === 'S' ? 3 : r.rating === 'A' ? 3 : r.rating === 'B' ? 2 : 1;
      text(ctx, '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars), cx, 306, 28, P.lantern, 'center', 900);
    }
    const lines = [
      ['⏱ Time', formatTime(r.time || 0) + '  (par ' + formatTime(r.par || 0) + ')'],
      ['👣 Steps', String(r.steps || 0)],
      ['🗝 Keys found', String(r.keys || 0) + ' / ' + world.spec.keys],
      ['🗺 Map explored', Math.round((r.explored || 0) * 100) + '%'],
      ['👁 Guard catches', String(r.hits || 0)],
    ];
    let y = over ? 262 : 348;
    for (const line of lines) {
      text(ctx, line[0], cx - 240, y, 19, P.dim, 'left', 700);
      text(ctx, line[1], cx + 240, y, 19, P.ink, 'right', 900);
      y += 32;
    }
    if (!over && r.parts) {
      text(ctx, 'Level score +' + r.levelScore + '  (base ' + r.parts.base + ' · time +' + r.parts.timeBonus +
        ' · no-catch +' + r.parts.noHit + ' · explored +' + r.parts.explored + ')',
        cx, y + 4, 15, P.dim, 'center', 600);
      y += 36;
    }
    text(ctx, '★ TOTAL SCORE  ' + (r.totalScore || world.score), cx, y + 10, 28, P.lantern, 'center', 900);
    const pulse = 0.75 + 0.25 * Math.sin(world.clock * 4);
    ctx.fillStyle = 'rgba(94,242,184,' + pulse.toFixed(3) + ')';
    roundRect(ctx, cx - 220, 578, 440, 48, 24);
    ctx.fill();
    text(ctx, over ? '▶  Press ENTER for a new run' : '▶  Press ENTER — Level ' + (world.level + 1) + ' is bigger and darker',
      cx, 602, 18.5, '#06281a', 'center', 900);
  }

  function drawPaused(ctx) {
    dimStage(ctx, 0.55);
    const cx = C.stage.x + C.stage.w / 2;
    text(ctx, '❚❚ PAUSED', cx, 400, 44, P.ink, 'center', 900);
    text(ctx, 'Press P to keep exploring', cx, 446, 19, P.dim, 'center', 600);
  }

  function draw(ctx, world) {
    ctx.fillStyle = P.night;
    ctx.fillRect(0, 0, C.width, C.height);
    // Faint stars over the night background.
    ctx.fillStyle = 'rgba(190,210,255,0.5)';
    for (let i = 0; i < 70; i += 1) {
      const sx = (i * 173) % C.width;
      const sy = (i * 97) % C.height;
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1.4, i % 5 === 0 ? 2 : 1.4);
    }
    const L = layout(world);
    drawMaze(ctx, world, L);
    for (const g of world.guards) drawGuard(ctx, world, L, g);
    drawPlayer(ctx, world, L);
    drawFog(ctx, world, L);
    drawBeacons(ctx, world, L);
    // Guard eyes and player lantern stay readable through fog.
    for (const g of world.guards) {
      if (g.hunting) drawGuard(ctx, world, L, g);
    }
    drawHud(ctx, world);
    drawMinimap(ctx, world);
    if (world.screen === 'title') drawTitle(ctx, world);
    else if (world.screen === 'complete') drawResult(ctx, world, false);
    else if (world.screen === 'over') drawResult(ctx, world, true);
    else if (world.paused) drawPaused(ctx);
    else drawToast(ctx, world);
  }

  return { draw, layout, minimapRect, formatTime };
}());
