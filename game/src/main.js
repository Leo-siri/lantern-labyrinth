// Boot and game loop: wire world + render + input + audio together,
// route clicks (maze corridor vs minimap), and handle screen transitions.
(function boot() {
  const params = new URLSearchParams(window.location.search);
  const seedText = params.get('seed');
  const seed = seedText ? LL.seedFromText(seedText) : (Math.random() * 0xffffffff) >>> 0;
  const world = LL.world.createWorld(seed);
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const status = document.getElementById('status');

  // Screenshot scenes (?shot=start|play|deep|end) stage a deterministic frame.
  const shot = params.get('shot');
  if (shot) LL.shots.stage(shot, world);

  function announce() {
    status.textContent = 'Level ' + world.level + ', time ' + LL.render.formatTime(world.time) +
      ', steps ' + world.steps + ', keys ' + world.keysHeld + ' of ' + world.spec.keys +
      ', lantern oil ' + Math.round(world.fuel) + ', score ' + world.score + '.';
  }

  function confirm() {
    LL.audio.unlock();
    if (world.screen === 'title' || world.screen === 'over') {
      world.newRun();
    } else if (world.screen === 'complete') {
      world.startLevel(world.level + 1);
      world.screen = 'play';
    }
    announce();
  }

  const input = LL.input.attach(canvas, {
    onAnyKey() { LL.audio.unlock(); },
    onConfirm: confirm,
    onFlare() {
      if (world.screen === 'play') world.flare();
    },
    onPause() {
      if (world.screen === 'play') {
        world.paused = !world.paused;
        world.say(world.paused ? 'Paused.' : 'Back into the dark…', 1.6);
      }
    },
    onRestart() {
      if (world.screen === 'play' || world.screen === 'complete') {
        const level = world.level;
        world.startLevel(level);
        world.screen = 'play';
        world.say('Level ' + level + ' restarted — fresh lantern, same maze seed.', 3);
      }
    },
    onMute() {
      const muted = LL.audio.toggleMute();
      world.say(muted ? 'Sound off.' : 'Sound on.', 1.6);
    },
    onClick(x, y) {
      LL.audio.unlock();
      if (world.screen !== 'play') { confirm(); return; }
      if (world.paused) { world.paused = false; return; }
      // Minimap click: walk there if mapped, else drop a waypoint.
      const mm = LL.render.minimapRect(world);
      if (x >= mm.x && x <= mm.x + mm.w && y >= mm.y && y <= mm.y + mm.h) {
        const cx = Math.floor((x - mm.x) / mm.cell);
        const cy = Math.floor((y - mm.y) / mm.cell);
        world.walkTo(cx, cy);
        return;
      }
      // Maze click: walk to that corridor along explored routes.
      const L = LL.render.layout(world);
      if (x >= L.ox && x <= L.ox + L.w && y >= L.oy && y <= L.oy + L.h) {
        const cx = Math.floor((x - L.ox) / L.tile);
        const cy = Math.floor((y - L.oy) / L.tile);
        if (cx === world.player.cx && cy === world.player.cy) world.flare();
        else world.walkTo(cx, cy);
      }
    },
  });

  const EVENT_SOUNDS = {
    step: 'step', bump: 'bump', key: 'key', oil: 'oil', flare: 'flare',
    guardHit: 'guardHit', unlockExit: 'unlockExit', levelClear: 'levelClear',
    gameOver: 'gameOver', warning: 'warning',
  };

  let last = performance.now();
  let announceAt = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!shot) {
      world.step(dt, { dir: input.currentDir() });
      for (const event of world.events) {
        const sound = EVENT_SOUNDS[event.type];
        if (sound && LL.audio[sound]) LL.audio[sound]();
      }
      world.events.length = 0;
      if (now - announceAt > 2000) { announceAt = now; announce(); }
    } else {
      // Staged screenshot: keep only the animation clock breathing so glow
      // pulses render, without letting the staged run drift.
      world.clock += dt * 0.25;
      world.events.length = 0;
    }
    LL.render.draw(ctx, world);
    requestAnimationFrame(frame);
  }
  announce();
  requestAnimationFrame(frame);
}());
