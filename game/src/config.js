// Lantern Labyrinth — tuning constants, palette and level table.
// One clear job: every number the other files share lives here.
window.LL = window.LL || {};

LL.config = {
  width: 1280,
  height: 800,

  // Layout: maze stage on the left, map / status panel on the right.
  stage: { x: 24, y: 92, w: 844, h: 684 },
  panel: { x: 888, y: 92, w: 368, h: 684 },
  hud: { x: 24, y: 16, w: 1232, h: 64 },

  palette: {
    night: '#070d1f',       // page / deep background
    panel: '#0d1730',       // side panel
    panelEdge: '#24365e',
    floorA: '#1c3260',      // explored corridor, checker A
    floorB: '#182a52',      // explored corridor, checker B
    floorDark: '#0a1226',   // unexplored corridor
    wall: '#496cae',        // explored wall body
    wallTop: '#6f93d6',     // explored wall top edge (catches lantern light)
    wallDark: '#16233f',    // unexplored wall silhouette
    ink: '#eef3ff',         // primary text
    dim: '#9db2d8',         // secondary text
    lantern: '#ffc95e',     // warm lantern light
    lanternDeep: '#ff9d3c',
    exit: '#5ef2b8',        // the way out: mint beacon, findable at a glance
    exitDeep: '#17b978',
    key: '#ffd94d',         // brass keys
    oil: '#ff8a5c',         // lamp-oil flasks
    guard: '#1a1030',       // shadow guards
    guardEye: '#ff5470',
    danger: '#ff5470',
    good: '#5ef2b8',
  },

  player: {
    speed: 4.9,             // cells per second: brisk, answers at once
    startFuel: 100,
    fuelDrain: 0.85,        // per second; oil flasks refill it
    oilRefill: 34,
    flareCost: 12,          // Space / click lantern: burst of light, stuns guards
    flareSeconds: 2.6,
    guardPenaltySeconds: 15,
    guardFuelLoss: 10,
    invulnerableSeconds: 2.5,
  },

  guard: {
    baseSpeed: 2.15,        // cells per second, slower than the player
    speedPerLevel: 0.14,
    senseCells: 7,          // BFS distance at which a guard starts hunting
    catchRadius: 0.46,      // cells
    stunSeconds: 2.6,
  },

  score: {
    key: 150,
    oil: 60,
    levelBase: 1000,
    perSecondUnderPar: 20,
    noHitBonus: 300,
    exploredBonus: 200,     // scaled by explored share of the maze
  },
};

// Difficulty grows for a reason: each level is a bigger maze (more wrong turns),
// needs more brass keys before the exit opens (longer forced routes), sends
// more shadow guards (more pressure) and braids in more loops (more shortcuts
// to find, and more ways for a guard to cut you off).
LL.levelSpec = function levelSpec(level) {
  const n = Math.max(1, level);
  return {
    level: n,
    cols: Math.min(27, 13 + n * 2),          // 15, 17, 19, 21, 23, ...
    rows: Math.min(19, 9 + n * 2),           // 11, 13, 15, 17, 19, ...
    keys: Math.min(4, 1 + Math.floor(n / 2)), // 1, 2, 2, 3, 3, 4...
    guards: Math.min(6, n),                  // 1, 2, 3, 4, 5, 6
    oilFlasks: 3 + Math.min(3, n),
    braid: Math.min(0.16, 0.05 + n * 0.02),  // share of extra walls knocked out
  };
};
