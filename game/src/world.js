// World state and rules: one run of Lantern Labyrinth.
// The player carries a lantern into a generated maze. Brass keys open the
// glowing exit gate, lamp oil keeps the light (and the run) alive, and shadow
// guards hunt through the corridors. Every level is bigger, needs more keys
// and sends more guards. Rendering and input live elsewhere; this file only
// advances the simulation and records events for sound and toasts.
window.LL = window.LL || {};

LL.world = (function makeWorldModule() {
  const M = LL.maze;
  const C = LL.config;

  function createWorld(seed) {
    const world = {
      seed,
      rng: LL.makeRng(seed),
      screen: 'title', // title | play | complete | over
      paused: false,
      level: 1,
      score: 0,
      best: 0,
      totalTime: 0,
      totalSteps: 0,
      events: [],
      toast: '',
      toastUntil: 0,
      clock: 0, // seconds since boot, drives animation
      maze: null,
      spec: null,
      start: null,
      exit: null,
      exitOpen: false,
      keys: [],
      keysHeld: 0,
      oils: [],
      guards: [],
      explored: new Set(),
      player: null,
      fuel: C.player.startFuel,
      time: 0,          // this level, seconds (guard penalties included)
      steps: 0,         // this level
      hits: 0,
      par: 60,
      solutionSteps: 0,
      flareUntil: 0,
      invulnerableUntil: 0,
      bumpAt: -9,
      bumpDir: null,
      footprints: [],
      waypoint: null,
      walkPath: [],
      lastResult: null,
      revealAll: false,
    };

    function emit(type, data) { world.events.push(Object.assign({ type }, data || {})); }
    function say(text, seconds) {
      world.toast = text;
      world.toastUntil = world.clock + (seconds || 3.2);
    }
    world.say = say;
    world.emit = emit;

    // ---- level setup ------------------------------------------------------
    world.startLevel = function startLevel(level) {
      const spec = LL.levelSpec(level);
      world.level = level;
      world.spec = spec;
      world.maze = M.generate(spec.cols, spec.rows, world.rng, spec.braid);
      world.start = { x: 0, y: spec.rows - 1 };
      const distFromStart = M.bfsDistances(world.maze, world.start.x, world.start.y);
      const far = M.farthestCell(world.maze, distFromStart);
      world.exit = { x: far.x, y: far.y };
      world.exitOpen = false;
      world.solutionSteps = far.dist;
      // Par: walk the solution, detour for every key, with thinking room.
      world.par = Math.round(far.dist / C.player.speed * 2.6 + spec.keys * 14 + 12);

      // Keys hide in dead ends far from the entrance, spread apart so the
      // route has to change. Fall back to far cells if dead ends run out.
      const used = new Set([M.index(spec.cols, world.start.x, world.start.y),
        M.index(spec.cols, world.exit.x, world.exit.y)]);
      const ends = M.deadEnds(world.maze)
        .filter((c) => !used.has(M.index(spec.cols, c.x, c.y)))
        .sort((a, b) => distFromStart[M.index(spec.cols, b.x, b.y)] - distFromStart[M.index(spec.cols, a.x, a.y)]);
      world.keys = [];
      for (const cell of ends) {
        if (world.keys.length >= spec.keys) break;
        const spread = world.keys.every((k) => Math.abs(k.x - cell.x) + Math.abs(k.y - cell.y) >= 6);
        if (!spread && ends.length > spec.keys + 2) continue;
        world.keys.push({ x: cell.x, y: cell.y, taken: false });
        used.add(M.index(spec.cols, cell.x, cell.y));
      }
      while (world.keys.length < spec.keys) {
        const cell = world.rng.pick(world.maze.cells);
        const i = M.index(spec.cols, cell.x, cell.y);
        if (used.has(i) || distFromStart[i] < 8) continue;
        world.keys.push({ x: cell.x, y: cell.y, taken: false });
        used.add(i);
      }
      world.keysHeld = 0;

      // Oil flasks: some in dead ends (a wrong turn can still pay), rest scattered.
      world.oils = [];
      const oilSpots = world.rng.shuffle(ends.filter((c) => !used.has(M.index(spec.cols, c.x, c.y))).slice());
      for (const cell of oilSpots) {
        if (world.oils.length >= Math.ceil(spec.oilFlasks / 2)) break;
        world.oils.push({ x: cell.x, y: cell.y, taken: false });
        used.add(M.index(spec.cols, cell.x, cell.y));
      }
      let guardTries = 0;
      while (world.oils.length < spec.oilFlasks && guardTries < 400) {
        guardTries += 1;
        const cell = world.rng.pick(world.maze.cells);
        const i = M.index(spec.cols, cell.x, cell.y);
        if (used.has(i) || distFromStart[i] < 5) continue;
        world.oils.push({ x: cell.x, y: cell.y, taken: false });
        used.add(i);
      }

      // Shadow guards spawn far from the entrance so the first steps are safe.
      world.guards = [];
      guardTries = 0;
      while (world.guards.length < spec.guards && guardTries < 600) {
        guardTries += 1;
        const cell = world.rng.pick(world.maze.cells);
        const i = M.index(spec.cols, cell.x, cell.y);
        if (distFromStart[i] < Math.floor(far.dist * 0.55)) continue;
        if (world.guards.some((g) => Math.abs(g.cx - cell.x) + Math.abs(g.cy - cell.y) < 5)) continue;
        world.guards.push({
          x: cell.x, y: cell.y, cx: cell.x, cy: cell.y,
          path: [], repathIn: world.rng() * 0.5, stunUntil: 0, hunting: false,
          phase: world.rng() * Math.PI * 2,
        });
      }

      world.player = {
        x: world.start.x, y: world.start.y,
        cx: world.start.x, cy: world.start.y,
        tx: null, ty: null, facing: 'east', moving: false,
      };
      world.explored = new Set();
      world.revealAll = false;
      world.fuel = C.player.startFuel;
      world.time = 0;
      world.steps = 0;
      world.hits = 0;
      world.flareUntil = 0;
      world.invulnerableUntil = 0;
      world.footprints = [];
      world.waypoint = null;
      world.walkPath = [];
      world.paused = false;
      revealAround(world.start.x, world.start.y);
      say('Level ' + level + ': find ' + spec.keys + (spec.keys === 1 ? ' brass key' : ' brass keys') + ', then reach the glowing exit.', 4);
    };

    world.newRun = function newRun() {
      world.score = 0;
      world.totalTime = 0;
      world.totalSteps = 0;
      world.startLevel(1);
      world.screen = 'play';
    };

    // ---- exploration ------------------------------------------------------
    // The map fills as you go: lantern light reveals corridors a few turns
    // deep (BFS through open passages), plus the walls right around you.
    function revealAround(cx, cy) {
      const maze = world.maze;
      const seen = new Set([M.index(maze.cols, cx, cy)]);
      let frontier = [{ x: cx, y: cy }];
      world.explored.add(M.index(maze.cols, cx, cy));
      for (let depth = 0; depth < 4; depth += 1) {
        const next = [];
        for (const cell of frontier) {
          for (const n of M.openNeighbours(maze, cell.x, cell.y)) {
            const i = M.index(maze.cols, n.x, n.y);
            if (!seen.has(i)) { seen.add(i); world.explored.add(i); next.push(n); }
          }
        }
        frontier = next;
      }
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (M.inside(maze.cols, maze.rows, cx + dx, cy + dy)) {
            world.explored.add(M.index(maze.cols, cx + dx, cy + dy));
          }
        }
      }
    }
    world.revealAround = revealAround;
    world.exploredShare = function exploredShare() {
      if (!world.maze) return 0;
      return world.explored.size / (world.maze.cols * world.maze.rows);
    };

    // ---- player movement --------------------------------------------------
    function exitLockedCell(x, y) {
      return !world.exitOpen && x === world.exit.x && y === world.exit.y;
    }

    function tryStartMove(dir) {
      const p = world.player;
      p.facing = dir.name;
      const nx = p.cx + dir.dx;
      const ny = p.cy + dir.dy;
      if (!M.canWalk(world.maze, p.cx, p.cy, dir)) {
        if (world.clock - world.bumpAt > 0.22) { emit('bump'); world.bumpAt = world.clock; world.bumpDir = dir; }
        return false;
      }
      if (exitLockedCell(nx, ny)) {
        const left = world.spec.keys - world.keysHeld;
        say('The exit gate is locked. ' + left + (left === 1 ? ' brass key' : ' brass keys') + ' still to find.', 2.6);
        if (world.clock - world.bumpAt > 0.22) { emit('bump'); world.bumpAt = world.clock; world.bumpDir = dir; }
        return false;
      }
      p.tx = nx; p.ty = ny; p.moving = true;
      return true;
    }

    function onEnterCell(x, y) {
      world.steps += 1;
      world.totalSteps += 1;
      revealAround(x, y);
      world.footprints.push({ x, y, at: world.clock });
      if (world.footprints.length > 90) world.footprints.shift();
      emit('step');

      for (const key of world.keys) {
        if (!key.taken && key.x === x && key.y === y) {
          key.taken = true;
          world.keysHeld += 1;
          world.score += C.score.key;
          emit('key');
          if (world.keysHeld >= world.spec.keys) {
            world.exitOpen = true;
            say('The exit gate swings open — follow the mint beacon!', 4);
            emit('unlockExit');
          } else {
            say('Brass key ' + world.keysHeld + ' of ' + world.spec.keys + '.', 2.6);
          }
        }
      }
      for (const oil of world.oils) {
        if (!oil.taken && oil.x === x && oil.y === y) {
          oil.taken = true;
          world.fuel = Math.min(C.player.startFuel, world.fuel + C.player.oilRefill);
          world.score += C.score.oil;
          emit('oil');
          say('Lamp oil: the lantern burns brighter.', 2.4);
        }
      }
      if (world.waypoint && world.waypoint.x === x && world.waypoint.y === y) world.waypoint = null;
      if (world.exitOpen && x === world.exit.x && y === world.exit.y) completeLevel();
    }

    function completeLevel() {
      const underPar = Math.max(0, Math.round(world.par - world.time));
      const parts = {
        base: C.score.levelBase,
        timeBonus: underPar * C.score.perSecondUnderPar,
        noHit: world.hits === 0 ? C.score.noHitBonus : 0,
        explored: Math.round(world.exploredShare() * C.score.exploredBonus),
      };
      const levelScore = parts.base + parts.timeBonus + parts.noHit + parts.explored;
      world.score += levelScore;
      world.best = Math.max(world.best, world.score);
      const ratio = world.time / world.par;
      const rating = ratio <= 0.75 && world.hits === 0 ? 'S'
        : ratio <= 1 ? 'A' : ratio <= 1.5 ? 'B' : 'C';
      world.lastResult = {
        level: world.level, time: world.time, par: world.par, steps: world.steps,
        keys: world.keysHeld, hits: world.hits, explored: world.exploredShare(),
        parts, levelScore, totalScore: world.score, rating,
      };
      world.screen = 'complete';
      emit('levelClear');
    }

    // Click-to-walk: pathfind through corridors you have already explored
    // (the lantern cannot plan through darkness it has not seen).
    world.walkTo = function walkTo(tx, ty) {
      const p = world.player;
      if (!M.inside(world.maze.cols, world.maze.rows, tx, ty)) return false;
      if (!world.explored.has(M.index(world.maze.cols, tx, ty)) && !world.revealAll) {
        world.waypoint = { x: tx, y: ty };
        say('Waypoint set — that corridor is still dark. Explore toward the marker.', 3);
        return false;
      }
      const blocked = new Set();
      if (!world.exitOpen) blocked.add(M.index(world.maze.cols, world.exit.x, world.exit.y));
      const fromX = p.tx === null ? p.cx : p.tx;
      const fromY = p.ty === null ? p.cy : p.ty;
      const path = M.bfsPath(world.maze, fromX, fromY, tx, ty, blocked);
      if (path.length === 0 && !(fromX === tx && fromY === ty)) {
        say('No explored route leads there yet.', 2.6);
        return false;
      }
      world.walkPath = path;
      world.waypoint = { x: tx, y: ty };
      return true;
    };

    // Lantern flare: burn oil for a burst of light that stuns nearby guards
    // and reveals a wider ring of corridors. A tool that changes the route:
    // spend fuel to escape a hunt, or save it and run dark.
    world.flare = function flare() {
      if (world.screen !== 'play' || world.paused) return;
      if (world.fuel <= C.player.flareCost + 4) { say('Too little oil left to flare.', 2.2); return; }
      world.fuel -= C.player.flareCost;
      world.flareUntil = world.clock + C.player.flareSeconds;
      const p = world.player;
      let stunned = 0;
      for (const g of world.guards) {
        if (Math.hypot(g.x - p.x, g.y - p.y) <= 4.2) {
          g.stunUntil = world.clock + C.guard.stunSeconds;
          g.path = [];
          stunned += 1;
        }
      }
      // Reveal a wide ring through open passages.
      const dist = M.bfsDistances(world.maze, p.cx, p.cy);
      for (const cell of world.maze.cells) {
        if (dist[M.index(world.maze.cols, cell.x, cell.y)] <= 7) {
          world.explored.add(M.index(world.maze.cols, cell.x, cell.y));
        }
      }
      emit('flare');
      say(stunned > 0 ? 'Flare! ' + stunned + (stunned === 1 ? ' guard' : ' guards') + ' stunned.' : 'Flare: the corridors light up.', 2.4);
    };

    // ---- guards -----------------------------------------------------------
    function updateGuard(g, dt) {
      if (world.clock < g.stunUntil) return;
      const speed = C.guard.baseSpeed + (world.level - 1) * C.guard.speedPerLevel;
      g.repathIn -= dt;
      if (g.path.length === 0 || g.repathIn <= 0) {
        g.repathIn = 0.55;
        const p = world.player;
        const dist = M.bfsDistances(world.maze, g.cx, g.cy);
        const toPlayer = dist[M.index(world.maze.cols, p.cx, p.cy)];
        g.hunting = toPlayer >= 0 && toPlayer <= C.guard.senseCells;
        if (g.hunting) {
          g.path = M.bfsPath(world.maze, g.cx, g.cy, p.cx, p.cy, null);
        } else if (g.path.length === 0) {
          // Patrol: wander to a far cell, preferring dead ends and junctions.
          for (let tries = 0; tries < 24; tries += 1) {
            const cell = world.rng.pick(world.maze.cells);
            const d = dist[M.index(world.maze.cols, cell.x, cell.y)];
            if (d >= 8) { g.path = M.bfsPath(world.maze, g.cx, g.cy, cell.x, cell.y, null); break; }
          }
        }
      }
      if (g.path.length === 0) return;
      const target = g.path[0];
      const dx = target.x - g.x;
      const dy = target.y - g.y;
      const len = Math.hypot(dx, dy);
      const stepLen = speed * dt;
      if (len <= stepLen) {
        g.x = target.x; g.y = target.y; g.cx = target.x; g.cy = target.y;
        g.path.shift();
      } else {
        g.x += (dx / len) * stepLen;
        g.y += (dy / len) * stepLen;
      }
    }

    function guardCatch() {
      const p = world.player;
      world.hits += 1;
      world.time += C.player.guardPenaltySeconds;
      world.totalTime += C.player.guardPenaltySeconds;
      world.fuel = Math.max(6, world.fuel - C.player.guardFuelLoss);
      world.invulnerableUntil = world.clock + C.player.invulnerableSeconds;
      world.walkPath = [];
      p.x = world.start.x; p.y = world.start.y;
      p.cx = world.start.x; p.cy = world.start.y;
      p.tx = null; p.ty = null; p.moving = false;
      revealAround(p.cx, p.cy);
      emit('guardHit');
      say('A shadow guard caught you! +' + C.player.guardPenaltySeconds + 's, back to the entrance.', 3.6);
    }

    // ---- main step ----------------------------------------------------------
    // input: { dir: DIRS entry or null } — held direction from keyboard.
    world.step = function step(dt, input) {
      world.clock += dt;
      if (world.screen !== 'play' || world.paused) return;
      world.time += dt;
      world.totalTime += dt;
      world.fuel -= C.player.fuelDrain * dt;
      if (world.fuel <= 25 && world.fuel + C.player.fuelDrain * dt > 25) {
        say('The lantern is guttering — find lamp oil!', 3);
        emit('warning');
      }
      if (world.fuel <= 0) {
        world.fuel = 0;
        world.screen = 'over';
        world.best = Math.max(world.best, world.score);
        world.lastResult = {
          level: world.level, time: world.time, par: world.par, steps: world.steps,
          keys: world.keysHeld, hits: world.hits, explored: world.exploredShare(),
          totalScore: world.score, rating: '—',
        };
        emit('gameOver');
        return;
      }

      const p = world.player;
      const held = input && input.dir;
      if (held) world.walkPath = []; // manual steering cancels click-to-walk

      // Instant reversal: pressing back mid-corridor turns you around at once.
      if (p.moving && held) {
        const reversing = held.dx === -(p.tx - p.cx) && held.dy === -(p.ty - p.cy);
        if (reversing) {
          const tmpX = p.cx; const tmpY = p.cy;
          p.cx = p.tx; p.cy = p.ty; p.tx = tmpX; p.ty = tmpY;
          p.facing = held.name;
        }
      }

      if (!p.moving) {
        let dir = held || null;
        if (!dir && world.walkPath.length > 0) {
          const next = world.walkPath[0];
          dir = LL.DIRS.find((d) => p.cx + d.dx === next.x && p.cy + d.dy === next.y) || null;
          if (dir && tryStartMove(dir)) world.walkPath.shift();
          else world.walkPath = [];
          dir = null;
        }
        if (dir) tryStartMove(dir);
      }

      if (p.moving) {
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const len = Math.hypot(dx, dy);
        const stepLen = C.player.speed * dt;
        if (len <= stepLen) {
          p.x = p.tx; p.y = p.ty; p.cx = p.tx; p.cy = p.ty;
          p.tx = null; p.ty = null; p.moving = false;
          onEnterCell(p.cx, p.cy);
          // Chain straight into the next held step: no stop-start stutter.
          if (world.screen === 'play' && held) tryStartMove(held);
        } else {
          p.x += (dx / len) * stepLen;
          p.y += (dy / len) * stepLen;
        }
      }

      for (const g of world.guards) updateGuard(g, dt);

      if (world.clock >= world.invulnerableUntil && world.screen === 'play') {
        for (const g of world.guards) {
          if (world.clock < g.stunUntil) continue;
          if (Math.hypot(g.x - p.x, g.y - p.y) < C.guard.catchRadius) { guardCatch(); break; }
        }
      }
    };

    world.nearestGuardDistance = function nearestGuardDistance() {
      if (!world.player) return Infinity;
      let best = Infinity;
      for (const g of world.guards) {
        best = Math.min(best, Math.hypot(g.x - world.player.x, g.y - world.player.y));
      }
      return best;
    };

    // Lantern radius in cells: bright when full of oil, shrinking as it burns.
    world.lanternRadius = function lanternRadius() {
      const base = 2.1 + 2.7 * (world.fuel / C.player.startFuel);
      return world.clock < world.flareUntil ? base + 2.4 : base;
    };

    world.startLevel(1);
    world.screen = 'title';
    return world;
  }

  return { createWorld };
}());
