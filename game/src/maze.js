// Maze generation and pathfinding.
// Recursive-backtracker carving, then "braiding": knocking out a share of the
// remaining interior walls so the maze gains loops — shortcuts for the player,
// ambush routes for the guards, and no single forced path.
window.LL = window.LL || {};

LL.DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

LL.maze = (function makeMazeTools() {
  function index(cols, x, y) { return y * cols + x; }
  function inside(cols, rows, x, y) { return x >= 0 && y >= 0 && x < cols && y < rows; }

  // Build one maze. Returns { cols, rows, cells } where each cell is
  // { x, y, walls: { n, e, s, w } } — walls shared by two cells agree.
  function generate(cols, rows, rng, braid) {
    const cells = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
      }
    }
    const at = (x, y) => cells[index(cols, x, y)];

    // Recursive backtracker (iterative, so big mazes cannot blow the stack).
    const stack = [at(0, rows - 1)];
    stack[0].visited = true;
    while (stack.length > 0) {
      const cell = stack[stack.length - 1];
      const options = LL.DIRS.filter((d) => {
        const nx = cell.x + d.dx;
        const ny = cell.y + d.dy;
        return inside(cols, rows, nx, ny) && !at(nx, ny).visited;
      });
      if (options.length === 0) { stack.pop(); continue; }
      const dir = rng.pick(options);
      const next = at(cell.x + dir.dx, cell.y + dir.dy);
      cell.walls[dir.wall] = false;
      next.walls[dir.opposite] = false;
      next.visited = true;
      stack.push(next);
    }

    // Braid: remove a share of interior walls to create loops.
    const candidates = [];
    for (const cell of cells) {
      for (const dir of LL.DIRS) {
        const nx = cell.x + dir.dx;
        const ny = cell.y + dir.dy;
        if (inside(cols, rows, nx, ny) && cell.walls[dir.wall]) {
          candidates.push({ cell, dir, next: at(nx, ny) });
        }
      }
    }
    rng.shuffle(candidates);
    const toRemove = Math.floor(candidates.length * braid);
    let removed = 0;
    for (const c of candidates) {
      if (removed >= toRemove) break;
      if (!c.cell.walls[c.dir.wall]) continue; // already opened from the other side
      c.cell.walls[c.dir.wall] = false;
      c.next.walls[c.dir.opposite] = false;
      removed += 1;
    }

    for (const cell of cells) delete cell.visited;
    return { cols, rows, cells };
  }

  // Open neighbours of a cell: [{ x, y, dir }] through knocked-out walls.
  function openNeighbours(maze, x, y) {
    const cell = maze.cells[index(maze.cols, x, y)];
    const out = [];
    for (const dir of LL.DIRS) {
      if (!cell.walls[dir.wall]) out.push({ x: x + dir.dx, y: y + dir.dy, dir });
    }
    return out;
  }

  function canWalk(maze, x, y, dir) {
    if (!inside(maze.cols, maze.rows, x + dir.dx, y + dir.dy)) return false;
    return !maze.cells[index(maze.cols, x, y)].walls[dir.wall];
  }

  // Breadth-first distances from (sx, sy); -1 where unreachable (never, in a
  // carved maze, but the array stays honest).
  function bfsDistances(maze, sx, sy) {
    const dist = new Array(maze.cols * maze.rows).fill(-1);
    const queue = [{ x: sx, y: sy }];
    dist[index(maze.cols, sx, sy)] = 0;
    for (let head = 0; head < queue.length; head += 1) {
      const cur = queue[head];
      const d = dist[index(maze.cols, cur.x, cur.y)];
      for (const next of openNeighbours(maze, cur.x, cur.y)) {
        const i = index(maze.cols, next.x, next.y);
        if (dist[i] === -1) { dist[i] = d + 1; queue.push(next); }
      }
    }
    return dist;
  }

  // Shortest path as a list of cells from (sx, sy) to (tx, ty), start excluded,
  // target included. Empty when already there or unreachable. `blocked` is an
  // optional Set of cell indexes to treat as walls (e.g. the locked exit).
  function bfsPath(maze, sx, sy, tx, ty, blocked) {
    if (sx === tx && sy === ty) return [];
    const prev = new Map();
    const seen = new Set([index(maze.cols, sx, sy)]);
    const queue = [{ x: sx, y: sy }];
    for (let head = 0; head < queue.length; head += 1) {
      const cur = queue[head];
      for (const next of openNeighbours(maze, cur.x, cur.y)) {
        const i = index(maze.cols, next.x, next.y);
        if (seen.has(i)) continue;
        if (blocked && blocked.has(i) && !(next.x === tx && next.y === ty)) continue;
        seen.add(i);
        prev.set(i, cur);
        if (next.x === tx && next.y === ty) {
          const path = [{ x: tx, y: ty }];
          let node = cur;
          while (!(node.x === sx && node.y === sy)) {
            path.unshift({ x: node.x, y: node.y });
            node = prev.get(index(maze.cols, node.x, node.y));
          }
          return path;
        }
        queue.push(next);
      }
    }
    return [];
  }

  // Cells with exactly one opening: the natural hiding places for keys and
  // oil, and the wrong turns that cost you time and lantern fuel.
  function deadEnds(maze) {
    return maze.cells.filter((cell) => openNeighbours(maze, cell.x, cell.y).length === 1);
  }

  function farthestCell(maze, dist) {
    let best = maze.cells[0];
    let bestDist = -1;
    for (const cell of maze.cells) {
      const d = dist[index(maze.cols, cell.x, cell.y)];
      if (d > bestDist) { bestDist = d; best = cell; }
    }
    return { x: best.x, y: best.y, dist: bestDist };
  }

  return { generate, openNeighbours, canWalk, bfsDistances, bfsPath, deadEnds, farthestCell, index, inside };
}());
