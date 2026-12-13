// Tiny synthesized sound effects (WebAudio, no audio files, no network).
// Every cue is a short oscillator blip; M mutes. Created lazily on the first
// user gesture so browsers never block it.
window.LL = window.LL || {};

LL.audio = (function makeAudio() {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, seconds, type, volume, slideTo, delay) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    gain.gain.setValueAtTime(volume || 0.08, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    isMuted() { return muted; },
    step() { tone(180 + Math.random() * 40, 0.05, 'triangle', 0.015); },
    bump() { tone(90, 0.09, 'square', 0.03, 60); },
    key() { tone(880, 0.12, 'sine', 0.09); tone(1318, 0.18, 'sine', 0.09, null, 0.09); },
    oil() { tone(520, 0.16, 'sine', 0.08, 780); },
    flare() { tone(300, 0.35, 'sawtooth', 0.04, 900); },
    guardHit() { tone(220, 0.4, 'sawtooth', 0.1, 55); },
    unlockExit() { tone(659, 0.14, 'sine', 0.09); tone(988, 0.22, 'sine', 0.09, null, 0.12); },
    levelClear() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, null, i * 0.13));
    },
    gameOver() { tone(392, 0.5, 'triangle', 0.09, 196); },
    warning() { tone(1175, 0.08, 'square', 0.025); },
  };
}());
