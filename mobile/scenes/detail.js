import {
  INK,
  PAPER,
  SCENARIO_META,
  SCENARIO_ORDER,
  createEngineState,
  drawOutcomeCard,
  getDangerLabel,
  getPrimaryDanger,
  renderStage,
  roundRectPath,
  stepEngine,
} from '../game/core.js';

let loadedScenarios = null;

export async function prepareScene() {
  const res = await fetch('detail/assets/scenarios.json');
  if (!res.ok) throw new Error('场景配置读取失败');
  loadedScenarios = await res.json();
}

export function createScene() {
  let app = null;
  let scenario = 'hotpot';
  let state = createEngineState('hotpot', null);
  let t = 0;
  let activePointerId = null;
  let outcomeButtons = null;
  let tabRects = [];
  let recordedOutcome = false;

  const input = {
    pointerDown: false,
    pointerJustPressed: false,
    px: 0.5,
    py: 0.5,
    moveDist: 0,
    heldKeys: new Set(),
    justKeys: new Set(),
  };

  function startRun(nextScenario, relayPayload) {
    scenario = nextScenario || scenario;
    state = createEngineState(scenario, relayPayload || null);
    if (loadedScenarios && loadedScenarios.targetDuration) {
      state.targetDuration = loadedScenarios.targetDuration;
    }
    outcomeButtons = null;
    recordedOutcome = false;
    activePointerId = null;
    input.pointerDown = false;
    input.pointerJustPressed = false;
    input.moveDist = 0;
    if (app && app.audio && state.soundQueue.length > 0) {
      app.audio.drain(state.soundQueue);
    }
  }

  function randomOtherScenario() {
    const others = SCENARIO_ORDER.filter((id) => id !== scenario);
    return others[Math.floor(Math.random() * others.length)] || 'hotpot';
  }

  function hitBox(p, r) {
    return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }

  function computeTabs() {
    if (!app || !app.box) return [];
    const box = app.box;
    const tabH = 72;
    const y = box.bottom - tabH - 12;
    const band = app.centeredBand(y - 6, box.bottom);
    const totalW = Math.min(540, band.width);
    const gap = 14;
    const tabW = (totalW - gap * 2) / 3;
    const startX = band.cx - totalW / 2;
    return SCENARIO_ORDER.map((id, idx) => ({
      id,
      x: startX + idx * (tabW + gap),
      y,
      w: tabW,
      h: tabH,
    }));
  }

  function designToNormalized(p) {
    return {
      x: Math.max(0, Math.min(1, p.x / app.W)),
      y: Math.max(0, Math.min(1, p.y / app.H)),
    };
  }

  function copyRelayCode() {
    if (!state.relayResult) return;
    state.copyTip = '已锁定接力令 ' + state.relayResult.code + '，去评论区甩给下家';
    if (app.audio) app.audio.play('order_ok');
    app.vibrate();
  }

  return {
    mount(nextApp) {
      app = nextApp;
      startRun('hotpot', null);
      tabRects = computeTabs();
    },
    unmount() {
      activePointerId = null;
      input.pointerDown = false;
    },
    cancelPress() {
      activePointerId = null;
      input.pointerDown = false;
    },
    onLayout() {
      tabRects = computeTabs();
    },
    update(dt) {
      t += dt;
      stepEngine(state, dt, input, function (kind) {
        if (kind === 'light' || kind === 'heavy' || kind === 'defeat' || kind === 'victory') {
          app.vibrate();
        }
      });
      if (app && app.audio && state.soundQueue && state.soundQueue.length > 0) {
        app.audio.drain(state.soundQueue);
      }
      input.pointerJustPressed = false;
      input.moveDist = 0;
      input.justKeys.clear();
      if (!recordedOutcome && state.phase === 'victory') {
        recordedOutcome = true;
        app.store.addScore(15);
      }
      return true;
    },
    onPointer(type, p, e) {
      if (!app || !app.box) return;
      if (state.phase === 'defeat' || state.phase === 'victory') {
        if (type === 'pointerup' && outcomeButtons) {
          if (hitBox(p, outcomeButtons.btn1)) {
            if (state.phase === 'victory') copyRelayCode();
            else {
              if (app.audio) app.audio.play('order_ok');
              startRun(scenario, null);
            }
          } else if (hitBox(p, outcomeButtons.btn2)) {
            if (app.audio) app.audio.play('order_ok');
            if (state.phase === 'victory' && state.relayResult) {
              startRun(state.relayResult.payload.scenario, state.relayResult.payload);
            } else {
              startRun(randomOtherScenario(), null);
            }
          } else if (hitBox(p, outcomeButtons.btn3)) {
            if (app.audio) app.audio.play('order_ok');
            if (state.phase === 'victory') startRun(randomOtherScenario(), null);
            else startRun(scenario, null);
          }
        }
        return;
      }
      if (type === 'pointerdown') {
        for (let i = 0; i < tabRects.length; i++) {
          if (hitBox(p, tabRects[i])) {
            if (app.audio) app.audio.play('order_ok');
            startRun(tabRects[i].id, null);
            app.vibrate();
            return;
          }
        }
        if (!app.isPointInteractive(p)) return;
        activePointerId = e.pointerId;
        const n = designToNormalized(p);
        input.pointerDown = true;
        input.pointerJustPressed = true;
        input.px = n.x;
        input.py = n.y;
        input.moveDist = 0;
        return;
      }
      if (e.pointerId !== activePointerId) return;
      if (type === 'pointermove') {
        const n = designToNormalized(p);
        input.moveDist += Math.hypot(n.x - input.px, n.y - input.py);
        input.px = n.x;
        input.py = n.y;
      } else if (type === 'pointerup' || type === 'pointercancel') {
        activePointerId = null;
        input.pointerDown = false;
        input.moveDist = 0;
      }
    },
    render(ctx) {
      if (!app) return;
      const cw = app.canvas.width;
      const ch = app.canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      renderStage(ctx, 0, 0, cw, ch, state, t, app.font, false);
      if (!app.box) return;
      const box = app.box;
      const font = app.font;
      app.applyDesignTransform(ctx);

      // 极简一体化毛玻璃顶栏（倒计时 + 单一核心危机进度，不占 C 位舞台空间）
      const hudBand = app.centeredBand(box.top + 4, box.top + 104);
      const hudW = Math.min(580, hudBand.width);
      const hudX = hudBand.cx - hudW / 2;
      const hudY = hudBand.top + 4;
      const hudH = 88;
      roundRectPath(ctx, hudX, hudY, hudW, hudH, 22);
      ctx.fillStyle = 'rgba(18, 14, 16, 0.82)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.stroke();

      const rem = Math.max(0, state.targetDuration - state.elapsed);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rem <= 3.5 ? '#F87171' : '#FACC15';
      ctx.font = '900 38px ' + font;
      ctx.fillText(rem.toFixed(1) + 's', hudX + 22, hudY + 34);

      const danger = getPrimaryDanger(state);
      const dangerLabel = getDangerLabel(state);
      ctx.textAlign = 'right';
      ctx.fillStyle = PAPER;
      ctx.font = '900 22px ' + font;
      ctx.fillText(SCENARIO_META[scenario].shortTitle + ' · 第' + state.chain + '棒', hudX + hudW - 22, hudY + 26);

      ctx.fillStyle = danger > 72 ? '#FCA5A5' : '#D6D3D1';
      ctx.font = '800 18px ' + font;
      ctx.fillText(dangerLabel + ' ' + Math.round(danger) + '%', hudX + hudW - 22, hudY + 54);

      // 细长单一危机进度条嵌于顶栏底沿
      const barX = hudX + 20;
      const barY = hudY + hudH - 18;
      const barW = hudW - 40;
      roundRectPath(ctx, barX, barY, barW, 8, 4);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      if (danger > 1) {
        roundRectPath(ctx, barX, barY, barW * (danger / 100), 8, 4);
        ctx.fillStyle = danger > 75 ? '#EF4444' : danger > 48 ? '#F59E0B' : '#4ADE80';
        ctx.fill();
      }

      // 底部三场景胶囊 Tab
      if (state.phase === 'playing') {
        for (let i = 0; i < tabRects.length; i++) {
          const tab = tabRects[i];
          const active = tab.id === scenario;
          roundRectPath(ctx, tab.x, tab.y, tab.w, tab.h, 20);
          ctx.fillStyle = active ? '#FACC15' : 'rgba(18, 14, 16, 0.84)';
          ctx.fill();
          ctx.lineWidth = active ? 3 : 2;
          ctx.strokeStyle = active ? '#FEF08A' : 'rgba(255, 255, 255, 0.22)';
          ctx.stroke();
          ctx.fillStyle = active ? INK : PAPER;
          ctx.font = '900 22px ' + font;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(SCENARIO_META[tab.id].shortTitle, tab.x + tab.w / 2, tab.y + tab.h / 2);
        }
      }

      if (state.phase === 'defeat' || state.phase === 'victory') {
        outcomeButtons = drawOutcomeCard(ctx, 0, 0, app.W, app.H, state, font);
      }
    },
  };
}
