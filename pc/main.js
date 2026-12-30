import { createAudioManager } from './game/audio.js';
import {
  INK,
  PAPER,
  SCENARIO_META,
  SCENARIO_ORDER,
  createEngineState,
  drawOutcomeCard,
  renderStage,
  roundRectPath,
  spawnCallout,
  stepEngine,
} from './game/core.js';

function pointerToCanvasUV(event, canvasEl) {
  const rect = canvasEl.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0 && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }
  return null;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function inRect(x, y, r) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function drawInkText(ctx, text, x, y, fill, stroke = INK) {
  ctx.fillStyle = stroke;
  ctx.fillText(text, x + 2, y + 2);
  ctx.fillText(text, x - 1, y - 1);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

const bridge = globalThis.dy || {};
const audio = createAudioManager();
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const DESIGN_W = 1280;
const DESIGN_H = 720;
let font = "'GameFont', 'PingFang SC', 'Microsoft YaHei', sans-serif";
let view = { cssW: DESIGN_W, cssH: DESIGN_H, dpr: 1, scale: 1, ox: 0, oy: 0 };

// 顶部避让搜索栏/退出沉浸按钮；底部至少预留 106px 避让 PC 宿主连播、清屏与播放栏控件
let safeTopCss = 96;
let safeBottomCss = 106;
let paused = false;
let t = 0;
let lastNow = 0;
let rafId = 0;

function scheduleFrame() {
  if (rafId) return;
  rafId = requestAnimationFrame(tick);
}

const stats = {
  wins: 0,
  attempts: 1,
  bestSec: 0,
  lastRecord: '尚未翻车，快撑住！',
  lastCode: '',
};

const HOT_RELAYS = [
  {
    id: 'hp',
    label: '热传残局 #H60',
    sub: '红油沸度 60% · 第 4 棒',
    scenario: 'hotpot',
    relay: { chain: 4, primaryLevel: 60, secondaryLevel: 32, extraCount: 2, leftoverSummary: '红油沸度60% · 油泡连爆' },
  },
  {
    id: 'ls',
    label: '热传残局 #L58',
    sub: '镜头猛歪 · 第 6 棒',
    scenario: 'livestream',
    relay: { chain: 6, primaryLevel: 58, secondaryLevel: 32, extraCount: 2, leftoverSummary: '镜头偏斜58% · 超管巡房' },
  },
];

const KEY_GUIDES = {
  hotpot: [
    { key: '长按 Space / 鼠标压锅', act: '盖上木锅盖压低红油沸腾火势' },
    { key: '点油泡 [A/D] · 拍筷子 [W]', act: '锅面冒大油泡直接戳，偷捞筷子直接拍飞' },
  ],
  livestream: [
    { key: '点手机画面 / 按 A 或 D', act: '快速扶正歪斜支架，稳住人气与画质' },
    { key: '警灯亮时长按 Space', act: '或按住底部按钮举起合规牌挡超管扫屏' },
  ],
  exam: [
    { key: '按住搞事学生 / A·S·D', act: '眼神锁死举小抄的学生，立刻吓缩老实写卷' },
    { key: '点讲台黑板擦 / Space', act: '教室喧哗时猛拍讲台「啪！」全场肃静' },
  ],
};

let state = createEngineState('hotpot', null);
let outcomeHitboxes = null;
const heldKeys = new Set();
const justKeys = new Set();
const ptr = {
  down: false,
  justPressed: false,
  designX: 0,
  designY: 0,
  stageX: 0.5,
  stageY: 0.5,
  moveDist: 0,
};

const hitboxes = {
  scenarios: [],
  relays: [],
  pauseBtn: null,
  restartBtn: null,
  stage: { x: 306, y: 96, w: 600, h: 518 },
};

function applyHostSafeArea(info) {
  if (!info || typeof info !== 'object') return;
  const sa = info.safeArea || info;
  if (sa && Number.isFinite(sa.top)) {
    safeTopCss = Math.max(96, sa.top + 12);
  }
  const winH = view.cssH || window.innerHeight || DESIGN_H;
  let bottomReserve = 106;
  if (sa && Number.isFinite(sa.bottom) && sa.bottom > 0 && sa.bottom <= winH) {
    bottomReserve = Math.max(bottomReserve, winH - sa.bottom + 14);
  }
  const avoids = Array.isArray(info.avoidAreas) ? info.avoidAreas : [];
  for (let i = 0; i < avoids.length; i++) {
    const a = avoids[i];
    if (!a || !Number.isFinite(a.top) || !Number.isFinite(a.bottom)) continue;
    const ah = a.bottom - a.top;
    if (ah > winH * 0.5) continue; // 忽略侧栏/整屏浮层
    if (a.top > winH * 0.65) {
      bottomReserve = Math.max(bottomReserve, winH - a.top + 12);
    }
  }
  safeBottomCss = Math.min(180, bottomReserve);
  computeLayout();
}

function computeLayout() {
  const s = Math.max(0.5, view.scale);
  const topY = Math.max(96, Math.round(safeTopCss / s) + 6);
  const bottomMargin = Math.max(106, Math.round(safeBottomCss / s));
  const bottomY = Math.max(topY + 420, DESIGN_H - bottomMargin);
  const bodyH = bottomY - topY;

  const leftX = 24;
  const leftW = 264;
  const rightW = 268;
  const rightX = DESIGN_W - 88 - rightW;
  const stageX = leftX + leftW + 18;
  const stageW = rightX - stageX - 18;
  hitboxes.stage = { x: stageX, y: topY, w: stageW, h: bodyH };

  hitboxes.scenarios = [];
  const cardStartY = topY + 86;
  const cardH = 66;
  const cardGap = 10;
  for (let i = 0; i < SCENARIO_ORDER.length; i++) {
    hitboxes.scenarios.push({
      id: SCENARIO_ORDER[i],
      x: leftX,
      y: cardStartY + i * (cardH + cardGap),
      w: leftW,
      h: cardH,
    });
  }

  hitboxes.relays = [];
  const relayStartY = cardStartY + 3 * (cardH + cardGap) + 32;
  for (let i = 0; i < HOT_RELAYS.length; i++) {
    hitboxes.relays.push({
      preset: HOT_RELAYS[i],
      x: leftX,
      y: relayStartY + i * 62,
      w: leftW,
      h: 52,
    });
  }

  const btnH = 46;
  const btnGap = 14;
  const btnY = bottomY - btnH;
  const halfW = (rightW - btnGap) / 2;
  hitboxes.restartBtn = { x: rightX, y: btnY, w: halfW, h: btnH };
  hitboxes.pauseBtn = { x: rightX + halfW + btnGap, y: btnY, w: halfW, h: btnH };
}

function resize() {
  const cssW = Math.max(320, window.innerWidth || DESIGN_W);
  const cssH = Math.max(240, window.innerHeight || DESIGN_H);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const scale = Math.min(cssW / DESIGN_W, cssH / DESIGN_H);
  const ox = (cssW - DESIGN_W * scale) / 2;
  const oy = (cssH - DESIGN_H * scale) / 2;
  view = { cssW, cssH, dpr, scale, ox, oy };
  computeLayout();
}

function uvToDesign(uv) {
  if (!uv) return null;
  const cssX = uv.x * view.cssW;
  const cssY = uv.y * view.cssH;
  return {
    x: (cssX - view.ox) / view.scale,
    y: (cssY - view.oy) / view.scale,
  };
}

function startScenario(scenarioId, relay) {
  paused = false;
  audio.setVisible(true);
  outcomeHitboxes = null;
  state = createEngineState(scenarioId, relay || null);
  stats.attempts += 1;
  audio.play('order_ok');
  if (state.soundQueue && state.soundQueue.length > 0) audio.drain(state.soundQueue);
}

function pickRandomOther() {
  const pool = SCENARIO_ORDER.filter((s) => s !== state.scenario);
  const next = pool[Math.floor(Math.random() * pool.length)] || 'hotpot';
  startScenario(next, null);
}

function handleFeedback(kind) {
  if (kind === 'victory') {
    stats.wins += 1;
    stats.bestSec = Math.max(stats.bestSec, state.elapsed);
    if (state.relayResult) {
      stats.lastCode = state.relayResult.code;
      stats.lastRecord = '甩锅成功！' + state.relayResult.code;
    }
  } else if (kind === 'defeat') {
    stats.bestSec = Math.max(stats.bestSec, state.elapsed);
    stats.lastRecord = state.elapsed.toFixed(1) + 's ' + (state.failHeadline || '翻车全责');
  }
}

function handleOutcomeClick(dx, dyPos) {
  if (!outcomeHitboxes) return false;
  if (inRect(dx, dyPos, outcomeHitboxes.btn1)) {
    if (state.phase === 'victory' && state.relayResult) {
      stats.lastCode = state.relayResult.code;
      state.copyTip = '已锁定接力令 ' + state.relayResult.code + '，去评论区甩给下家！';
      audio.play('order_ok');
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        const text =
          '【救命！替我撑住这15秒】第' +
          state.chain +
          '棒甩锅！残局（' +
          state.relayResult.summary +
          '）接力令：' +
          state.relayResult.code;
        navigator.clipboard.writeText(text).catch(() => {});
      }
    } else {
      startScenario(state.scenario, null);
    }
    return true;
  }
  if (inRect(dx, dyPos, outcomeHitboxes.btn2)) {
    if (state.phase === 'victory' && state.relayResult) {
      startScenario(state.scenario, state.relayResult.payload);
    } else {
      pickRandomOther();
    }
    return true;
  }
  if (inRect(dx, dyPos, outcomeHitboxes.btn3)) {
    if (state.phase === 'victory') pickRandomOther();
    else startScenario(state.scenario, null);
    return true;
  }
  return false;
}

function handleUiClick(dx, dyPos) {
  if (state.phase !== 'playing' && handleOutcomeClick(dx, dyPos)) return true;
  for (let i = 0; i < hitboxes.scenarios.length; i++) {
    const sc = hitboxes.scenarios[i];
    if (inRect(dx, dyPos, sc)) {
      startScenario(sc.id, null);
      return true;
    }
  }
  for (let i = 0; i < hitboxes.relays.length; i++) {
    const rl = hitboxes.relays[i];
    if (inRect(dx, dyPos, rl)) {
      startScenario(rl.preset.scenario, rl.preset.relay);
      return true;
    }
  }
  if (hitboxes.restartBtn && inRect(dx, dyPos, hitboxes.restartBtn)) {
    startScenario(state.scenario, null);
    return true;
  }
  if (hitboxes.pauseBtn && inRect(dx, dyPos, hitboxes.pauseBtn)) {
    if (state.phase === 'playing') {
      paused = !paused;
      audio.setVisible(!paused);
    }
    return true;
  }
  return false;
}

function updateStagePointer(dx, dyPos) {
  const st = hitboxes.stage;
  const playY = st.y + 64;
  const playH = st.h - 64;
  ptr.designX = dx;
  ptr.designY = dyPos;
  const nx = (dx - st.x) / st.w;
  const ny = (dyPos - playY) / playH;
  ptr.moveDist += Math.hypot(nx - ptr.stageX, ny - ptr.stageY);
  ptr.stageX = nx;
  ptr.stageY = ny;
}

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const pt = uvToDesign(pointerToCanvasUV(e, canvas));
  if (!pt) return;
  if (handleUiClick(pt.x, pt.y)) return;
  const st = hitboxes.stage;
  const playY = st.y + 64;
  const playH = st.h - 64;
  ptr.down = true;
  ptr.justPressed = true;
  ptr.designX = pt.x;
  ptr.designY = pt.y;
  ptr.stageX = (pt.x - st.x) / st.w;
  ptr.stageY = (pt.y - playY) / playH;
  ptr.moveDist = 0;
  if (paused && state.phase === 'playing') {
    paused = false;
    audio.setVisible(true);
    scheduleFrame();
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!ptr.down) return;
  const pt = uvToDesign(pointerToCanvasUV(e, canvas));
  if (!pt) return;
  updateStagePointer(pt.x, pt.y);
});

function releasePointer() {
  ptr.down = false;
  ptr.moveDist = 0;
}
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

function onKeyDownCode(code, event) {
  audio.unlock();
  if (
    event &&
    typeof event.preventDefault === 'function' &&
    (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight')
  ) {
    event.preventDefault();
  }
  if (!code) return;
  if (code === 'KeyR') {
    startScenario(state.scenario, null);
    return;
  }
  if (code === 'KeyP') {
    if (state.phase === 'playing') {
      paused = !paused;
      audio.setVisible(!paused);
      if (!paused) scheduleFrame();
    }
    return;
  }
  if (code === 'KeyM') {
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    spawnCallout(state, nextMuted ? '已静音 [M]' : '音效已开启 [M]', 0.5, 0.22, '#FACC15');
    return;
  }
  if (code === 'Digit1') {
    startScenario('hotpot', null);
    return;
  }
  if (code === 'Digit2') {
    startScenario('livestream', null);
    return;
  }
  if (code === 'Digit3') {
    startScenario('exam', null);
    return;
  }
  if (!heldKeys.has(code)) justKeys.add(code);
  heldKeys.add(code);
}

function onKeyUpCode(code) {
  if (!code) return;
  heldKeys.delete(code);
}

window.addEventListener('keydown', (e) => onKeyDownCode(e.code, e));
window.addEventListener('keyup', (e) => onKeyUpCode(e.code));
window.addEventListener('blur', () => {
  heldKeys.clear();
  justKeys.clear();
  releasePointer();
});

if (typeof bridge.onKeyDown === 'function') bridge.onKeyDown((e) => onKeyDownCode(e && (e.code || e.key), null));
if (typeof bridge.onKeyUp === 'function') bridge.onKeyUp((e) => onKeyUpCode(e && (e.code || e.key)));

window.addEventListener('resize', resize);
if (typeof bridge.onWindowResize === 'function') bridge.onWindowResize(() => resize());
if (typeof bridge.getSafeArea === 'function') {
  try { applyHostSafeArea(bridge.getSafeArea()); } catch (_) {}
}
if (typeof bridge.getHostSafeArea === 'function') {
  try { applyHostSafeArea(bridge.getHostSafeArea()); } catch (_) {}
}
if (typeof bridge.onSafeAreaChange === 'function') bridge.onSafeAreaChange(applyHostSafeArea);
if (typeof bridge.onHostSafeAreaChange === 'function') bridge.onHostSafeAreaChange(applyHostSafeArea);

if (typeof bridge.onLifecycleChange === 'function') {
  bridge.onLifecycleChange((ev) => {
    const isHide = ev === 'hide' || ev === 'pause' || (ev && typeof ev === 'object' && (ev.type === 'hide' || ev.visible === false));
    const isShow = ev === 'show' || ev === 'resume' || (ev && typeof ev === 'object' && (ev.type === 'show' || ev.visible === true));
    if (isHide) {
      paused = true;
      audio.setVisible(false);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      heldKeys.clear();
      justKeys.clear();
      releasePointer();
    } else if (isShow) {
      paused = false;
      audio.setVisible(true);
      lastNow = performance.now();
      scheduleFrame();
    }
  });
}

function drawLeftPanel() {
  const leftX = 24;
  const leftW = 264;
  const topY = hitboxes.stage.y;
  roundRectPath(ctx, leftX, topY, leftW, 74, 16);
  ctx.fillStyle = '#D62828';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#FACC15';
  ctx.font = '900 12px ' + font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('0 秒接盘 · 极限替班救场台', leftX + 16, topY + 22);
  ctx.fillStyle = PAPER;
  ctx.font = '900 18px ' + font;
  ctx.fillText('救命！替我撑住这 15 秒', leftX + 16, topY + 50);

  for (let i = 0; i < hitboxes.scenarios.length; i++) {
    const sc = hitboxes.scenarios[i];
    const meta = SCENARIO_META[sc.id];
    const active = state.scenario === sc.id;
    roundRectPath(ctx, sc.x, sc.y, sc.w, sc.h, 14);
    ctx.fillStyle = active ? '#FACC15' : '#292524';
    ctx.fill();
    ctx.lineWidth = active ? 4 : 3;
    ctx.strokeStyle = active ? INK : '#44403C';
    ctx.stroke();

    roundRectPath(ctx, sc.x + 12, sc.y + 15, 32, 36, 8);
    ctx.fillStyle = active ? INK : '#44403C';
    ctx.fill();
    ctx.fillStyle = active ? '#FACC15' : PAPER;
    ctx.font = '900 17px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), sc.x + 28, sc.y + 33);

    ctx.textAlign = 'left';
    ctx.fillStyle = active ? INK : PAPER;
    ctx.font = '900 16px ' + font;
    ctx.fillText(meta.title, sc.x + 54, sc.y + 24);
    ctx.fillStyle = active ? '#451A03' : '#A8A29E';
    ctx.font = '700 12px ' + font;
    ctx.fillText(meta.shortTitle + (active ? ' · 替班中' : ' · 点击切换'), sc.x + 54, sc.y + 46);
  }

  const relayHeaderY = hitboxes.relays[0].y - 16;
  ctx.fillStyle = '#FACC15';
  ctx.font = '900 13px ' + font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('热门甩锅残局（一键空降救场）', leftX + 4, relayHeaderY);

  for (let i = 0; i < hitboxes.relays.length; i++) {
    const rl = hitboxes.relays[i];
    roundRectPath(ctx, rl.x, rl.y, rl.w, rl.h, 12);
    ctx.fillStyle = PAPER;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#D62828';
    ctx.font = '900 14px ' + font;
    ctx.textAlign = 'left';
    ctx.fillText(rl.preset.label, rl.x + 14, rl.y + 18);
    ctx.fillStyle = '#57534E';
    ctx.font = '700 12px ' + font;
    ctx.fillText(rl.preset.sub, rl.x + 14, rl.y + 37);
    ctx.fillStyle = INK;
    ctx.font = '900 13px ' + font;
    ctx.textAlign = 'right';
    ctx.fillText('接盘 >', rl.x + rl.w - 14, rl.y + 26);
  }
}

function drawCenterStage() {
  const st = hitboxes.stage;
  const meta = SCENARIO_META[state.scenario];
  roundRectPath(ctx, st.x - 4, st.y - 4, st.w + 8, st.h + 8, 18);
  ctx.fillStyle = INK;
  ctx.fill();

  const hdrH = 64;
  roundRectPath(ctx, st.x, st.y, st.w, hdrH, 14);
  ctx.fillStyle = '#292524';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  const blink = Math.sin(t * 9) > 0;
  roundRectPath(ctx, st.x + 10, st.y + 8, st.w - 154, 48, 10);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = blink ? '#D62828' : INK;
  ctx.stroke();

  ctx.fillStyle = '#D62828';
  ctx.font = '900 12px ' + font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('紧急替班求救（第 ' + state.chain + ' 棒）', st.x + 22, st.y + 21);
  ctx.fillStyle = INK;
  ctx.font = '900 14px ' + font;
  const sosText = state.sosMessage || meta.sosMessage || '';
  ctx.fillText(sosText.length > 26 ? sosText.slice(0, 25) + '…' : sosText, st.x + 22, st.y + 42);

  const remain = Math.max(0, state.targetDuration - state.elapsed);
  roundRectPath(ctx, st.x + st.w - 134, st.y + 8, 124, 48, 10);
  ctx.fillStyle = remain <= 4 ? '#D62828' : '#FACC15';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = remain <= 4 ? PAPER : INK;
  ctx.font = '900 26px ' + font;
  ctx.textAlign = 'center';
  ctx.fillText(remain.toFixed(1) + 's', st.x + st.w - 72, st.y + 33);

  const playY = st.y + hdrH + 4;
  const playH = st.h - hdrH - 4;
  renderStage(ctx, st.x, playY, st.w, playH, state, t, font, true);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.strokeRect(st.x, playY, st.w, playH);

  if (paused && state.phase === 'playing') {
    ctx.fillStyle = 'rgba(22, 20, 18, 0.72)';
    ctx.fillRect(st.x, playY, st.w, playH);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 30px ' + font;
    drawInkText(ctx, '已暂停（按 P 或点击继续）', st.x + st.w / 2, playY + playH / 2, '#FACC15');
  }

  if (state.phase === 'defeat' || state.phase === 'victory') {
    outcomeHitboxes = drawOutcomeCard(ctx, st.x, playY, st.w, playH, state, font);
    if (state.copyTip) {
      roundRectPath(ctx, st.x + 32, playY + 10, st.w - 64, 34, 10);
      ctx.fillStyle = '#16A34A';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = PAPER;
      ctx.font = '900 13px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.copyTip, st.x + st.w / 2, playY + 27);
    }
  } else {
    outcomeHitboxes = null;
  }
}

function drawRightPanel() {
  const rightW = 268;
  const rightX = DESIGN_W - 88 - rightW;
  const topY = hitboxes.stage.y;

  // 键鼠应急手册（精简 2 条核心操作，更聚焦不分散）
  const guideH = 212;
  roundRectPath(ctx, rightX, topY, rightW, guideH, 16);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();

  roundRectPath(ctx, rightX + 12, topY + 12, rightW - 24, 34, 10);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.fillStyle = '#FACC15';
  ctx.font = '900 14px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('极简替班操作（2 招搞定）', rightX + rightW / 2, topY + 29);

  const guides = KEY_GUIDES[state.scenario] || KEY_GUIDES.hotpot;
  for (let i = 0; i < guides.length; i++) {
    const gy = topY + 56 + i * 74;
    roundRectPath(ctx, rightX + 12, gy, rightW - 24, 66, 12);
    ctx.fillStyle = '#EDE6D6';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#D62828';
    ctx.font = '900 14px ' + font;
    ctx.fillText(guides[i].key, rightX + 22, gy + 22);
    ctx.fillStyle = INK;
    ctx.font = '700 12px ' + font;
    ctx.fillText(guides[i].act, rightX + 20, gy + 46);
  }

  // 战绩档案
  const statY = topY + guideH + 12;
  const statH = Math.max(140, hitboxes.restartBtn.y - statY - 12);
  roundRectPath(ctx, rightX, statY, rightW, statH, 16);
  ctx.fillStyle = '#292524';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#44403C';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FACC15';
  ctx.font = '900 14px ' + font;
  ctx.fillText('替班战绩档案', rightX + 16, statY + 22);

  const rows = [
    { k: '成功甩锅', v: stats.wins + ' 次' },
    { k: '最长撑住', v: stats.bestSec.toFixed(1) + ' 秒' },
    { k: '当前棒次', v: '第 ' + state.chain + ' 棒' },
  ];
  for (let i = 0; i < rows.length; i++) {
    const ry = statY + 48 + i * 28;
    ctx.fillStyle = '#A8A29E';
    ctx.font = '700 13px ' + font;
    ctx.textAlign = 'left';
    ctx.fillText(rows[i].k, rightX + 16, ry);
    ctx.fillStyle = PAPER;
    ctx.font = '900 14px ' + font;
    ctx.textAlign = 'right';
    ctx.fillText(rows[i].v, rightX + rightW - 16, ry);
  }

  roundRectPath(ctx, rightX + 12, statY + statH - 54, rightW - 24, 44, 10);
  ctx.fillStyle = '#1C1917';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#57534E';
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#A8A29E';
  ctx.font = '700 11px ' + font;
  ctx.fillText(stats.lastCode ? '最近接力令（发评论区接力）' : '最近替班记录（按 M 静音）', rightX + 20, statY + statH - 38);
  ctx.fillStyle = stats.lastCode ? '#4ADE80' : '#FACC15';
  ctx.font = '900 12px ' + font;
  ctx.fillText(stats.lastCode || stats.lastRecord, rightX + 20, statY + statH - 20);

  // 底部按钮（完整抬高至 bottomY = DESIGN_H - 106 以上，彻底避让 PC 底部连播/清屏宿主控件）
  const rb = hitboxes.restartBtn;
  roundRectPath(ctx, rb.x, rb.y, rb.w, rb.h, 12);
  ctx.fillStyle = '#D62828';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.font = '900 15px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('重开 [R]', rb.x + rb.w / 2, rb.y + rb.h / 2);

  const pb = hitboxes.pauseBtn;
  roundRectPath(ctx, pb.x, pb.y, pb.w, pb.h, 12);
  ctx.fillStyle = '#FACC15';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.fillText(paused ? '继续 [P]' : '暂停 [P]', pb.x + pb.w / 2, pb.y + pb.h / 2);
}

function drawFrame() {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = '#1C1917';
  ctx.fillRect(0, 0, view.cssW, view.cssH);
  ctx.fillStyle = '#24201E';
  for (let x = -40; x < view.cssW + 80; x += 64) {
    ctx.fillRect(x, 0, 18, view.cssH);
  }
  ctx.setTransform(view.dpr * view.scale, 0, 0, view.dpr * view.scale, view.dpr * view.ox, view.dpr * view.oy);
  drawLeftPanel();
  drawCenterStage();
  drawRightPanel();
}

function tick(now) {
  rafId = 0;
  if (!lastNow) lastNow = now;
  const dt = clamp((now - lastNow) / 1000, 0, 0.05);
  lastNow = now;
  if (!paused) {
    t += dt;
    stepEngine(
      state,
      dt,
      {
        heldKeys,
        justKeys,
        pointerDown: ptr.down,
        pointerJustPressed: ptr.justPressed,
        px: ptr.stageX,
        py: ptr.stageY,
        moveDist: ptr.moveDist,
      },
      handleFeedback
    );
    if (state.soundQueue && state.soundQueue.length > 0) {
      audio.drain(state.soundQueue);
    }
  }
  ptr.justPressed = false;
  ptr.moveDist = 0;
  justKeys.clear();
  drawFrame();
  if (!paused) scheduleFrame();
}

function loadFont() {
  if (typeof FontFace !== 'function') return;
  try {
    const face = new FontFace('GameFont', 'url(./fonts/NotoSansSC-Subset.ttf)');
    face
      .load()
      .then((loaded) => {
        if (document.fonts && typeof document.fonts.add === 'function') {
          document.fonts.add(loaded);
        }
        font = "'GameFont', 'PingFang SC', 'Microsoft YaHei', sans-serif";
      })
      .catch(() => {});
  } catch (_) {}
}

resize();
if (typeof bridge.ready === 'function') bridge.ready();
loadFont();
requestAnimationFrame(tick);
