// Keyboard and mouse input.
// Keyboard: WASD / arrows held to run (last pressed wins, so turns feel
// instant), Space flare, Enter confirm, P pause, R restart, M mute.
// Mouse: click a corridor to walk there along explored routes, click the
// minimap to set a waypoint (or walk, if that route is already mapped).
window.LL = window.LL || {};

LL.input = (function makeInput() {
  const KEY_DIRS = {
    ArrowUp: 'north', KeyW: 'north',
    ArrowRight: 'east', KeyD: 'east',
    ArrowDown: 'south', KeyS: 'south',
    ArrowLeft: 'west', KeyA: 'west',
  };

  function attach(canvas, handlers) {
    const held = []; // direction names, most recent last

    window.addEventListener('keydown', (event) => {
      const dirName = KEY_DIRS[event.code];
      if (dirName) {
        event.preventDefault();
        if (!held.includes(dirName)) held.push(dirName);
        handlers.onAnyKey();
        return;
      }
      if (event.code === 'Space') { event.preventDefault(); handlers.onFlare(); }
      else if (event.code === 'Enter' || event.code === 'NumpadEnter') handlers.onConfirm();
      else if (event.code === 'KeyP' || event.code === 'Escape') handlers.onPause();
      else if (event.code === 'KeyR') handlers.onRestart();
      else if (event.code === 'KeyM') handlers.onMute();
      handlers.onAnyKey();
    });
    window.addEventListener('keyup', (event) => {
      const dirName = KEY_DIRS[event.code];
      if (!dirName) return;
      const i = held.indexOf(dirName);
      if (i >= 0) held.splice(i, 1);
    });
    window.addEventListener('blur', () => { held.length = 0; });

    canvas.addEventListener('pointerdown', (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * (LL.config.width / rect.width);
      const y = (event.clientY - rect.top) * (LL.config.height / rect.height);
      handlers.onClick(x, y);
    });

    return {
      // The direction to steer this frame: most recently pressed, still held.
      currentDir() {
        if (held.length === 0) return null;
        const name = held[held.length - 1];
        return LL.DIRS.find((d) => d.name === name) || null;
      },
    };
  }

  return { attach };
}());
