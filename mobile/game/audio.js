// 纯包内预制 44.1 kHz MP3 音效管理（零运行时音频合成，遵循抖音宿主静音与前后台生命周期）
const SFX_FILES = {
  valve_press: 'assets/audio/valve_press.mp3',
  smoke_vent: 'assets/audio/smoke_vent.mp3',
  order_ding: 'assets/audio/order_ding.mp3',
  order_ok: 'assets/audio/order_ok.mp3',
  spicy_trap: 'assets/audio/spicy_trap.mp3',
  stand_fix: 'assets/audio/stand_fix.mp3',
  board_raise: 'assets/audio/board_raise.mp3',
  mod_alert: 'assets/audio/mod_alert.mp3',
  restock_pop: 'assets/audio/restock_pop.mp3',
  note_pop: 'assets/audio/note_pop.mp3',
  note_seize: 'assets/audio/note_seize.mp3',
  board_slam: 'assets/audio/board_slam.mp3',
  peek_chirp: 'assets/audio/peek_chirp.mp3',
  peek_bonk: 'assets/audio/peek_bonk.mp3',
  tick_urgent: 'assets/audio/tick_urgent.mp3',
  defeat_boom: 'assets/audio/defeat_boom.mp3',
  victory_fanfare: 'assets/audio/victory_fanfare.mp3',
};

const MULTI_SLOT_EVENTS = new Set([
  'valve_press',
  'stand_fix',
  'smoke_vent',
  'tick_urgent',
  'order_ding',
  'board_slam',
]);

const DEFAULT_VOLUME = 0.72;

export function createAudioManager() {
  let visible = true;
  let interrupted = false;
  let muted = false;
  const lastPlayedAt = {};
  const pools = new Map();

  function getNowMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  function getSlot(event) {
    const src = SFX_FILES[event];
    if (!src || typeof Audio !== 'function') return null;
    let entry = pools.get(event);
    if (!entry) {
      const size = MULTI_SLOT_EVENTS.has(event) ? 2 : 1;
      const players = [];
      for (let i = 0; i < size; i++) {
        const a = new Audio(src);
        a.volume = DEFAULT_VOLUME;
        players.push(a);
      }
      entry = { players, cursor: 0 };
      pools.set(event, entry);
    }
    const player = entry.players[entry.cursor];
    entry.cursor = (entry.cursor + 1) % entry.players.length;
    return player;
  }

  function stopAll() {
    pools.forEach(function (entry) {
      for (let i = 0; i < entry.players.length; i++) {
        try {
          if (!entry.players[i].paused) entry.players[i].pause();
        } catch (_) {}
      }
    });
  }

  function play(event) {
    if (muted || !visible || interrupted) return;
    if (!SFX_FILES[event]) return;

    const nowMs = getNowMs();
    const minGap = event === 'stand_fix' || event === 'valve_press' ? 85 : 35;
    if (lastPlayedAt[event] && nowMs - lastPlayedAt[event] < minGap) {
      return;
    }
    lastPlayedAt[event] = nowMs;

    const player = getSlot(event);
    if (!player) return;

    try {
      if (!player.paused) {
        player.pause();
      }
      try {
        player.currentTime = 0;
      } catch (_) {}
      player.volume = DEFAULT_VOLUME;
      const p = player.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () {});
      }
    } catch (_) {}
  }

  function drain(queue) {
    if (!Array.isArray(queue) || queue.length === 0) return;
    while (queue.length > 0) {
      const ev = queue.shift();
      if (ev) play(ev);
    }
  }

  function setVisible(nextVisible) {
    visible = Boolean(nextVisible);
    if (!visible) stopAll();
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (muted) stopAll();
  }

  function isMuted() {
    return muted;
  }

  function unlock() {
    if (!pools.has('valve_press')) {
      getSlot('valve_press');
    }
  }

  if (typeof dy !== 'undefined') {
    if (typeof dy.onAudioInterruptionBegin === 'function') {
      dy.onAudioInterruptionBegin(function () {
        interrupted = true;
        stopAll();
      });
    }
    if (typeof dy.onAudioInterruptionEnd === 'function') {
      dy.onAudioInterruptionEnd(function () {
        interrupted = false;
      });
    }
  }

  return {
    play,
    drain,
    stopAll,
    setVisible,
    setMuted,
    isMuted,
    unlock,
  };
}
