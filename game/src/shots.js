// Screenshot scenes behind ?shot=start|play|deep|end.
// Each scene stages the real game: it starts a level and plays the actual
// rules forward with an autopilot that walks real corridors (collecting the
// real keys and oil, burning real lantern fuel, being hunted by real guards),
// so every frame is what a run genuinely looks like. The player is made
// briefly invulnerable while staging so a guard catch cannot teleport the
// scene back to the entrance mid-tour; guards still hunt and show.
window.LL = window.LL || {};

LL.shots = (function makeShots() {
  const M = LL.maze;
  const STEP = 1 / 60;

  // Walk the player along a real path to (tx, ty), one simulated frame at a
  // time, steering with held directions exactly as the keyboard would.
  // `pauseSeconds` of thinking time is spread along the way so the timer,
  // step counter and fuel gauge tell a believable story.
  function walkTo(world, tx, ty, pauseSeconds) {
    const blocked = new Set();
    if (!world.exitOpen) blocked.add(M.index(world.maze.cols, world.exit.x, world.exit.y));
    const path = M.bfsPath(world.maze, world.player.cx, world.player.cy, tx, ty, blocked);
    const pausePerCell = path.length > 0 ? (pauseSeconds || 0) / path.length : 0;
    for (const cell of path) {
      let guard = 0;
      while ((world.player.cx !== cell.x || world.player.cy !== cell.y) && guard < 240) {
        guard += 1;
        const dir = LL.DIRS.find((d) =>
          (world.player.tx === null ? world.player.cx : world.player.tx) + d.dx === cell.x &&
          (world.player.ty === null ? world.player.cy : world.player.ty) + d.dy === cell.y) ||
          LL.DIRS.find((d) => world.player.cx + d.dx === cell.x && world.player.cy + d.dy === cell.y);
        world.step(STEP, { dir: world.player.moving ? null : dir });
        if (world.screen !== 'play') return;
      }
      // Thinking time at each junction: timer and fuel keep running.
      const pauseFrames = Math.round(pausePerCell / STEP);
      for (let i = 0; i < pauseFrames; i += 1) world.step(STEP, { dir: null });
      if (world.screen !== 'play') return;
    }
  }

  // After a tour, guards that hunted the player may be standing on the
  // player's cell. Restage them a few corridors away, mid-hunt and visible,
  // which is the moment the scene is meant to show.
  function restageGuards(world) {
    const p = world.player;
    const dist = M.bfsDistances(world.maze, p.cx, p.cy);
    const near = world.maze.cells
      .filter((c) => {
        const d = dist[M.index(world.maze.cols, c.x, c.y)];
        return d >= 3 && d <= 5 && world.explored.has(M.index(world.maze.cols, c.x, c.y));
      })
      .sort((a, b) => dist[M.index(world.maze.cols, a.x, a.y)] - dist[M.index(world.maze.cols, b.x, b.y)]);
    world.guards.forEach((g, i) => {
      const d = dist[M.index(world.maze.cols, g.cx, g.cy)];
      if (d >= 4) return;
      const spot = near[Math.min(i * 3, Math.max(0, near.length - 1))];
      if (!spot) return;
      g.x = spot.x; g.y = spot.y; g.cx = spot.x; g.cy = spot.y;
      g.hunting = true;
      g.path = M.bfsPath(world.maze, spot.x, spot.y, p.cx, p.cy, null);
    });
  }

  function idle(world, seconds) {
    const frames = Math.round(seconds / STEP);
    for (let i = 0; i < frames; i += 1) world.step(STEP, { dir: null });
  }

  // Visit a chain of targets (keys, oil, a far dead end) to fill the map.
  function tour(world, targets, pauseEach) {
    for (const t of targets) {
      if (world.screen !== 'play') return;
      walkTo(world, t.x, t.y, pauseEach);
    }
  }

  function stage(name, world) {
    world.events.length = 0;
    if (name === 'start') {
      // Title over the full first maze: every corridor, key, guard and the
      // locked mint exit visible, map complete — the whole game at a glance.
      world.startLevel(1);
      world.screen = 'title';
      world.revealAll = true;
      for (const cell of world.maze.cells) world.explored.add(M.index(world.maze.cols, cell.x, cell.y));
      world.toast = '';
      world.clock = 1.2;
      return;
    }

    if (name === 'play') {
      // Mid-run on level 2: one key found, map mostly filled, a guard hunting
      // nearby, oil partly burned, timer and steps well under way.
      world.score = 1240;
      world.startLevel(2);
      world.screen = 'play';
      world.invulnerableUntil = Infinity;
      const keyA = world.keys[0];
      const ends = M.deadEnds(world.maze)
        .filter((c) => !(c.x === world.exit.x && c.y === world.exit.y))
        .sort((a, b) => (b.x + b.y) - (a.x + a.y));
      tour(world, [keyA, ends[0]], 16);
      // Head toward the second key and stop mid-corridor country.
      const keyB = world.keys.find((k) => !k.taken);
      if (keyB) {
        const path = M.bfsPath(world.maze, world.player.cx, world.player.cy, keyB.x, keyB.y, null);
        const stop = path[Math.max(0, Math.floor(path.length * 0.68))];
        if (stop) walkTo(world, stop.x, stop.y, 12);
      }
      restageGuards(world);
      world.invulnerableUntil = 0;
      world.say('One key to go — a shadow guard is hunting nearby!', 99);
      return;
    }

    if (name === 'deep') {
      // Level 4: a much bigger maze, three keys to find, four guards.
      world.score = 4310;
      world.startLevel(4);
      world.screen = 'play';
      world.invulnerableUntil = Infinity;
      const ends = M.deadEnds(world.maze)
        .filter((c) => !(c.x === world.exit.x && c.y === world.exit.y))
        .sort((a, b) => (b.x + b.y) - (a.x + a.y));
      tour(world, [world.oils[0], world.keys[0], ends[0]], 8);
      const nextKey = world.keys.find((k) => !k.taken);
      if (nextKey) {
        const path = M.bfsPath(world.maze, world.player.cx, world.player.cy, nextKey.x, nextKey.y, null);
        const stop = path[Math.max(0, Math.floor(path.length * 0.4))];
        if (stop) walkTo(world, stop.x, stop.y, 8);
      }
      restageGuards(world);
      world.invulnerableUntil = 0;
      world.say('Level 4: bigger maze, more keys, four guards in the dark.', 99);
      return;
    }

    if (name === 'end') {
      // Settlement: really collect every key on level 3 and walk out of the
      // exit, so the rating, bonuses and counters are the game's own maths.
      world.score = 2980;
      world.startLevel(3);
      world.screen = 'play';
      world.invulnerableUntil = Infinity;
      for (const key of world.keys.slice()) {
        if (!key.taken) walkTo(world, key.x, key.y, 3);
      }
      if (world.oils[0] && !world.oils[0].taken) walkTo(world, world.oils[0].x, world.oils[0].y, 2);
      walkTo(world, world.exit.x, world.exit.y, 2);
      idle(world, 0.5);
      world.invulnerableUntil = 0;
      return;
    }

    stage('start', world);
  }

  return { stage };
}());
