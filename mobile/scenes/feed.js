import {
  INK,
  PAPER,
  createEngineState,
  renderStage,
  roundRectPath,
  spawnCallout,
  spawnParticles,
  spawnRing,
} from '../game/core.js';

const TAP_SLOP = 22;
const TAP_TIME = 750;

export function createScene() {
  let app = null;
  let press = null;
  let state = createEngineState('hotpot', null);
  let t = 0;

  function metrics() {
    const box = app.box;
    const safe = app.safe || box;
    const safeW = safe.right - safe.left;
    const safeH = safe.bottom - safe.top;
    const headerBand = app.centeredBand(safe.top + 8, safe.top + Math.min(132, safeH * 0.16));
    const eBox = app.selfDrawnDetail ? app.placeCenteredHitbox({
      width: Math.min(430, safeW - 32),
      height: 92,
      hardMinWidth: 160,
      minHeight: 88,
      preferredY: safe.bottom - 52 - 28,
      bottomGap: 28,
      avoidGap: 14,
    }) : null;
    const entry = eBox ? {
      left: eBox.x,
      top: eBox.y,
      right: eBox.x + eBox.width,
      bottom: eBox.y + eBox.height,
      width: eBox.width,
      height: eBox.height,
    } : null;
    return { headerBand, entry };
  }

  function hitRect(p, r) {
    return !!r && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
  }

  return {
    mount(nextApp) {
      app = nextApp;
      press = null;
      state = createEngineState('hotpot', null);
      state.potBoil = 62;
      state.lidPress = 0;
    },
    unmount() {
      press = null;
    },
    cancelPress() {
      press = null;
    },
    onLayout() {},
    update(dt) {
      t += dt;
      state.potBoil = 56 + Math.sin(t * 2.5) * 16;
      state.lidPress = Math.max(0, state.lidPress - dt * 2.8);
      state.potSquash = Math.max(0, state.potSquash - dt * 4.5);
      state.trauma = Math.max(0.08, state.trauma - dt * 1.4);
      state.redFlash = Math.max(0, (state.potBoil - 66) / 34) * 0.5;
      if (state.oilBubbles.length > 0) {
        state.oilBubbles[0].size = 0.36 + Math.sin(t * 3.8) * 0.14;
      }
      for (let i = 0; i < state.particles.length; i++) {
        const p = state.particles[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.alpha = 1 - p.life / p.maxLife;
      }
      for (let i = 0; i < state.rings.length; i++) {
        const rg = state.rings[i];
        if (!rg.active) continue;
        rg.life += dt;
        if (rg.life >= rg.maxLife) rg.active = false;
      }
      for (let i = 0; i < state.callouts.length; i++) {
        const c = state.callouts[i];
        if (!c.active) continue;
        c.life += dt;
        if (c.life >= c.maxLife) {
          c.active = false;
          continue;
        }
        c.y += c.vy * dt;
      }
      return true;
    },
    onPointer(type, p, e) {
      if (!app || !app.box) return;
      if (type === 'pointerdown') {
        if (press) return;
        const m = metrics();
        if (hitRect(p, m.entry)) {
          press = { id: e.pointerId, hit: 'entry', x: e.clientX, y: e.clientY, time: e.timeStamp, moved: false, entry: m.entry };
        } else if (app.isPointInteractive(p)) {
          press = { id: e.pointerId, hit: 'pot', x: e.clientX, y: e.clientY, time: e.timeStamp, moved: false, entry: m.entry };
        }
        return;
      }
      if (!press || e.pointerId !== press.id) return;
      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_SLOP) {
        press.moved = true;
      }
      let action;
      if (type === 'pointerup' && !press.moved && e.timeStamp - press.time <= TAP_TIME) {
        if (press.hit === 'entry' && hitRect(p, press.entry)) {
          if (app.audio) app.audio.play('order_ok');
          action = 'enter-detail';
        } else if (press.hit === 'pot') {
          state.lidPress = 0.95;
          state.potSquash = 1;
          state.trauma = 0.45;
          app.store.addScore(1);
          spawnParticles(state, 0.5, 0.52, 16, '#FEF08A', 0.42, -0.2);
          spawnRing(state, 0.5, 0.53, '#FACC15', 0.26);
          spawnCallout(state, '压住锅盖！点下方完整救场', 0.5, 0.36, '#FEF08A');
          if (app.audio) app.audio.play('valve_press');
          app.vibrate();
        }
      }
      if (type === 'pointerup' || type === 'pointercancel') {
        press = null;
      }
      return action;
    },
    render(ctx) {
      if (!app) return;
      const cw = app.canvas.width;
      const ch = app.canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      renderStage(ctx, 0, 0, cw, ch, state, t, app.font, false, true);
      if (!app.box) return;
      const { headerBand, entry } = metrics();
      const font = app.font;
      app.applyDesignTransform(ctx);

      // 极简高质感顶部毛玻璃标题胶囊（不遮挡中央九宫格铜锅）
      const capW = Math.min(540, headerBand.width);
      const capH = 98;
      const capX = headerBand.cx - capW / 2;
      const capY = headerBand.top + 8;
      roundRectPath(ctx, capX, capY, capW, capH, 24);
      ctx.fillStyle = 'rgba(20, 12, 10, 0.78)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.font = '900 28px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('救命！替我撑住这 15 秒', headerBand.cx, capY + 34);

      ctx.fillStyle = 'rgba(250, 246, 238, 0.88)';
      ctx.font = '700 20px ' + font;
      ctx.fillText('点锅盖先压火 · 3 大爆笑极限替班现场', headerBand.cx, capY + 70);

      // 底部高质感红金立体渐变主入口按钮
      if (entry) {
        const isDown = press && press.hit === 'entry' && !press.moved;
        const yOff = isDown ? 4 : 0;
        const pulse = Math.sin(t * 7) > 0;
        roundRectPath(ctx, entry.left, entry.top + 7, entry.width, entry.height, 26);
        ctx.fillStyle = 'rgba(10, 6, 4, 0.7)';
        ctx.fill();

        const btnGrad = ctx.createLinearGradient(entry.left, entry.top, entry.left, entry.bottom);
        btnGrad.addColorStop(0, isDown ? '#DC2626' : '#EF4444');
        btnGrad.addColorStop(1, isDown ? '#991B1B' : '#B91C1C');
        roundRectPath(ctx, entry.left, entry.top + yOff, entry.width, entry.height, 26);
        ctx.fillStyle = btnGrad;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = pulse ? '#FACC15' : '#FEF08A';
        ctx.stroke();

        ctx.fillStyle = PAPER;
        app.drawFittedText(
          ctx,
          '立刻替班！帮他撑 15 秒',
          entry.left + entry.width / 2,
          entry.top + yOff + entry.height / 2,
          entry.width - 28,
          entry.height - 16,
          { fontSize: 34, minFontSize: 22, fontFamily: font, lineHeight: 1.15, maxLines: 1 }
        );
      }
    },
  };
}
