// 《救命！替我撑住这 15 秒》高质感插画渲染与单焦点核心玩法引擎
// 严格遵守单视觉中心、零遮屏弹窗、纯标准 Canvas 2D 光影材质渲染
const INK = '#1A1614';
const PAPER = '#FAF6EE';

const SCENARIO_ORDER = ['hotpot', 'livestream', 'exam'];

const SCENARIO_META = {
  hotpot: {
    id: 'hotpot',
    code: 'H',
    title: '九宫格沸腾急救',
    shortTitle: '火锅救锅',
    subtitle: '按住压锅 · 戳油泡 · 拍筷子',
    sosSender: '九宫格主厨老张',
    sosMessage: '按住铜锅压火，顺手戳破大油泡、拍飞偷捞筷！',
  },
  livestream: {
    id: 'livestream',
    code: 'L',
    title: '高能直播间撑场',
    shortTitle: '直播救场',
    subtitle: '点画面扶正 · 警灯亮举牌',
    sosSender: '带货主播阿杰',
    sosMessage: '歪了就点画面扶正，红灯一闪立刻按住举合规牌！',
  },
  exam: {
    id: 'exam',
    code: 'E',
    title: '班主任闪人 15 秒',
    shortTitle: '考场镇压',
    subtitle: '按住盯死小抄 · 拍黑板擦肃静',
    sosSender: '高三班主任老李',
    sosMessage: '谁举小抄就按住盯死他，太吵就猛拍讲台黑板擦！',
  },
};

// 交互热区统一定义（绘制与命中严格同源）
const ZONES = {
  hotpot: {
    potCenter: { x: 0.5, y: 0.53 },
    potRadiusFrac: 0.34,
  },
  livestream: {
    phoneCenter: { x: 0.5, y: 0.48 },
    phoneHit: { x: 0.14, y: 0.22, w: 0.72, h: 0.50 },
    shieldBtn: { x: 0.18, y: 0.755, w: 0.64, h: 0.095 },
  },
  exam: {
    students: [
      { x: 0.21, y: 0.54, r: 0.145 },
      { x: 0.50, y: 0.56, r: 0.15 },
      { x: 0.79, y: 0.54, r: 0.145 },
    ],
    eraserHit: { x: 0.28, y: 0.73, w: 0.44, h: 0.12 },
  },
};

const STREAM_DANMAKU = [
  '主播人呢？怎么晃起来了哈哈',
  '1号链接还有货吗冲冲冲！',
  '画面好稳，给替班小哥点赞',
  '哈哈哈支架快倒了救命',
  '超管来了快举合规牌！！',
  '这个礼盒看着太香了吧',
  '别抖了我要晕车啦！',
];

const PARTICLE_POOL = 96;
const RING_POOL = 16;
const CALLOUT_POOL = 12;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function inRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function topRoundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawInkText(ctx, text, x, y, fill, stroke = INK) {
  ctx.fillStyle = stroke;
  ctx.fillText(text, x + 2, y + 2);
  ctx.fillText(text, x - 1, y - 1);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function pushSound(state, ev) {
  if (state && Array.isArray(state.soundQueue)) state.soundQueue.push(ev);
}

function spawnParticles(state, nx, ny, count, color, spread = 0.32, gravity = 0.45) {
  let left = count;
  for (let i = 0; i < PARTICLE_POOL && left > 0; i++) {
    const p = state.particles[i];
    if (p.active) continue;
    const angle = Math.random() * Math.PI * 2;
    const speed = (0.12 + Math.random() * 0.88) * spread;
    p.x = nx;
    p.y = ny;
    p.vx = Math.cos(angle) * speed;
    p.vy = Math.sin(angle) * speed - spread * 0.35;
    p.size = 3.5 + Math.random() * 5.5;
    p.color = color;
    p.alpha = 1;
    p.life = 0;
    p.maxLife = 0.38 + Math.random() * 0.32;
    p.gravity = gravity;
    p.active = true;
    left--;
  }
}

function spawnRing(state, nx, ny, color, maxR = 0.14) {
  for (let i = 0; i < RING_POOL; i++) {
    const rg = state.rings[i];
    if (rg.active) continue;
    rg.x = nx;
    rg.y = ny;
    rg.color = color;
    rg.life = 0;
    rg.maxLife = 0.38;
    rg.maxR = maxR;
    rg.active = true;
    return;
  }
}

function spawnCallout(state, text, nx, ny, color) {
  for (let i = 0; i < CALLOUT_POOL; i++) {
    const c = state.callouts[i];
    if (c.active) continue;
    c.text = text;
    c.x = clamp(nx, 0.2, 0.8);
    c.y = clamp(ny, 0.2, 0.8);
    c.vy = -0.14;
    c.color = color;
    c.life = 0;
    c.maxLife = 0.8;
    c.active = true;
    return;
  }
}

function createRelayCode(state) {
  const meta = SCENARIO_META[state.scenario];
  const p = clamp(Math.round(Math.max(38, getPrimaryDanger(state))), 38, 68);
  const extra = clamp(Math.max(1, state.crisesResolved % 3 + 1), 1, 3);
  let summary = '';
  if (state.scenario === 'hotpot') summary = '红油沸度' + p + '% · 油泡连爆';
  else if (state.scenario === 'livestream') summary = '镜头偏斜' + p + '% · 超管巡房';
  else summary = '考场骚动' + p + '% · 纸条齐飞';
  const code = '#撑15秒-' + meta.code + p + '-' + extra + '-' + state.chain + '#';
  return {
    code,
    summary,
    payload: {
      scenario: state.scenario,
      primaryLevel: p,
      secondaryLevel: 28,
      extraCount: extra,
      chain: state.chain,
      leftoverSummary: summary,
    },
  };
}

function getPrimaryDanger(state) {
  if (!state) return 0;
  if (state.scenario === 'hotpot') return clamp(state.potBoil, 0, 100);
  if (state.scenario === 'livestream') return clamp(Math.max(state.streamRisk, Math.abs(state.tiltAngle) * 1.45), 0, 100);
  return clamp(Math.max(state.examChaos, state.noiseLevel), 0, 100);
}

function getDangerLabel(state) {
  if (!state) return '危机度';
  if (state.scenario === 'hotpot') return '溢锅危急';
  if (state.scenario === 'livestream') return state.modState === 'inspecting' ? '超管扫屏' : '直播翻车';
  return '考场失控';
}

function createEngineState(scenario, relay) {
  const meta = SCENARIO_META[scenario] || SCENARIO_META.hotpot;
  const baseDanger = relay ? clamp(relay.primaryLevel || 46, 26, 60) : 22;

  const particles = [];
  for (let i = 0; i < PARTICLE_POOL; i++) {
    particles.push({ x: 0, y: 0, vx: 0, vy: 0, size: 5, color: '#fff', alpha: 0, life: 0, maxLife: 1, gravity: 0, active: false });
  }
  const rings = [];
  for (let i = 0; i < RING_POOL; i++) {
    rings.push({ x: 0.5, y: 0.5, color: '#FACC15', life: 0, maxLife: 0.35, maxR: 0.14, active: false });
  }
  const callouts = [];
  for (let i = 0; i < CALLOUT_POOL; i++) {
    callouts.push({ text: '', x: 0.5, y: 0.5, vy: -0.14, color: '#fff', life: 0, maxLife: 0.8, active: false });
  }

  // 固定美观食材分布（锅内相对极坐标，不会每帧抖动跳变）
  const potIngredients = [
    { type: 'chili', gx: -0.52, gy: -0.35, rot: 0.4, phase: 0.2 },
    { type: 'beef', gx: 0.04, gy: -0.48, rot: -0.3, phase: 1.1 },
    { type: 'tripe', gx: 0.54, gy: -0.30, rot: 0.8, phase: 2.0 },
    { type: 'tofu', gx: -0.54, gy: 0.14, rot: 0.2, phase: 2.8 },
    { type: 'beef', gx: 0.02, gy: 0.04, rot: 0.6, phase: 3.5 },
    { type: 'chili', gx: 0.52, gy: 0.20, rot: -0.9, phase: 4.1 },
    { type: 'star', gx: -0.32, gy: 0.54, rot: 0.5, phase: 4.9 },
    { type: 'tripe', gx: 0.24, gy: 0.50, rot: -0.4, phase: 5.4 },
    { type: 'scallion', gx: -0.18, gy: -0.18, rot: 0.1, phase: 0.7 },
    { type: 'scallion', gx: 0.34, gy: -0.05, rot: 1.2, phase: 1.9 },
    { type: 'scallion', gx: -0.05, gy: 0.34, rot: -0.5, phase: 3.1 },
  ];

  // 直播间飘动弹幕 & 爱心
  const danmakus = [];
  for (let i = 0; i < 4; i++) {
    danmakus.push({
      text: STREAM_DANMAKU[i % STREAM_DANMAKU.length],
      x: 0.15 + i * 0.28,
      y: 0.16 + i * 0.16,
      speed: 0.22 + (i % 3) * 0.06,
      color: i % 2 === 0 ? '#FEF08A' : '#FBCFE8',
    });
  }
  const hearts = [];
  for (let i = 0; i < 8; i++) {
    hearts.push({
      x: 0.78 + (i % 3) * 0.05,
      y: 0.92 - i * 0.1,
      vy: 0.26 + (i % 3) * 0.07,
      wobble: i * 1.1,
      size: 7 + (i % 3) * 3,
      color: i % 3 === 0 ? '#FB7185' : i % 3 === 1 ? '#F472B6' : '#FACC15',
    });
  }

  // 3 位极具辨识度的 Q 版学生
  const students = ZONES.exam.students.map((z, idx) => ({
    id: idx,
    name: idx === 0 ? '学霸妹' : idx === 1 ? '刺猬哥' : '马尾妹',
    style: idx, // 0: 圆眼镜齐刘海女生, 1: 刺猬头男生, 2: 双马尾女生
    x: z.x,
    y: z.y,
    r: z.r,
    state: 'good', // 'good' | 'peeking' | 'cheating' | 'caught'
    peekTimer: 0,
    cheatProgress: 0, // 0..1 按住盯死没收进度
    shake: 0,
    heldNow: false,
    sweatPhase: idx * 2.1,
    bounce: 0,
  }));

  const state = {
    scenario: meta.id,
    phase: 'playing',
    elapsed: 0,
    targetDuration: 15,
    chain: relay ? (relay.chain || 1) + 1 : 1,
    sosSender: relay ? '第 ' + (relay.chain || 1) + ' 棒替班员' : meta.sosSender,
    sosMessage: meta.sosMessage,
    trauma: 0.22,
    hitstop: 0,
    redFlash: 0,
    defeatPending: false,
    defeatFreezeTimer: 0,
    crisesResolved: 0,
    maxDangerPeak: baseDanger,
    failHeadline: '',
    failVerdict: '',
    liabilityGrade: '全责',
    ticketSerial: 'ZC-' + String(Math.floor(1000 + Math.random() * 9000)),
    relayResult: null,
    copyTip: '',
    lastTickSecond: 15,
    soundQueue: [],
    particles,
    rings,
    callouts,

    // Hotpot (单焦点 C 位九宫格红油锅)
    potBoil: meta.id === 'hotpot' ? baseDanger : 0,
    lidPress: 0, // 0..1 锅盖下压动画插值
    lidHeld: false,
    potSquash: 0,
    potIngredients,
    oilBubbles: [], // 锅内鼓起的爆浆辣油泡（直接点击戳破）
    bubbleSpawnTimer: 1.5,
    chopstick: null, // { side: -1|1, progress: 0..1, fleeing: false, gx, gy } 偷捞毛肚的长筷子
    chopstickTimer: 3.4,
    nextId: 1,

    // Livestream (单焦点 C 位立体手机直播支架)
    tiltAngle: meta.id === 'livestream' ? (relay ? 22 : 14) : 0, // 度数 -48..48
    tiltDriftDir: 1,
    tiltDriftTimer: 2.2,
    phoneSquash: 0,
    streamRisk: meta.id === 'livestream' ? Math.round(baseDanger * 0.65) : 0,
    shieldRaise: 0, // 0..1 合规牌举起插值
    shieldHeld: false,
    modState: 'away', // 'away' | 'warning' | 'inspecting'
    modTimer: relay ? 2.2 : 3.0,
    viewers: 18420,
    danmakus,
    hearts,

    // Exam (单焦点 3 位 Q 版学生 + 前景实木讲台黑板擦)
    students,
    cheatSpawnTimer: 0.9,
    noiseLevel: meta.id === 'exam' ? Math.round(baseDanger * 0.7) : 0,
    examChaos: meta.id === 'exam' ? Math.round(baseDanger * 0.5) : 0,
    eraserSquash: 0,
    eraserCooldown: 0,
  };

  // 开局即有一个直观视觉引导目标，进入 0 秒有事干
  if (meta.id === 'hotpot') {
    state.oilBubbles.push({ id: state.nextId++, gx: 0.28, gy: -0.22, size: 0.22, maxGrow: 1, popFlash: 0 });
  } else if (meta.id === 'exam') {
    state.students[1].state = 'cheating';
    state.students[1].bounce = 1;
  }

  return state;
}

function triggerDefeat(state, headline, verdict, onFeedback) {
  if (state.phase !== 'playing' || state.defeatPending) return;
  state.defeatPending = true;
  state.defeatFreezeTimer = 0.55;
  state.trauma = 1;
  state.redFlash = 1;
  state.failHeadline = headline;
  state.failVerdict = verdict;
  state.liabilityGrade = state.elapsed >= 12 ? '次责' : state.elapsed >= 7 ? '主责' : '全责';
  pushSound(state, 'defeat_boom');
  if (onFeedback) onFeedback('defeat');
}

function stepEngine(state, dt, input, onFeedback) {
  const safeDt = Math.min(dt, 0.05);

  if (state.defeatPending) {
    state.defeatFreezeTimer -= safeDt;
    state.trauma = Math.max(0, state.trauma - safeDt * 1.4);
    if (state.defeatFreezeTimer <= 0) {
      state.defeatPending = false;
      state.phase = 'defeat';
    }
    return;
  }
  if (state.phase !== 'playing') return;

  if (state.hitstop > 0) {
    state.hitstop -= safeDt;
    return;
  }

  state.elapsed += safeDt;
  state.trauma = Math.max(0, state.trauma - safeDt * 2.4);

  // 更新粒子、光圈、漂浮字
  for (let i = 0; i < PARTICLE_POOL; i++) {
    const p = state.particles[i];
    if (!p.active) continue;
    p.life += safeDt;
    if (p.life >= p.maxLife) {
      p.active = false;
      continue;
    }
    p.x += p.vx * safeDt;
    p.y += p.vy * safeDt;
    p.vy += p.gravity * safeDt;
    p.alpha = 1 - p.life / p.maxLife;
  }
  for (let i = 0; i < RING_POOL; i++) {
    const rg = state.rings[i];
    if (!rg.active) continue;
    rg.life += safeDt;
    if (rg.life >= rg.maxLife) rg.active = false;
  }
  for (let i = 0; i < CALLOUT_POOL; i++) {
    const c = state.callouts[i];
    if (!c.active) continue;
    c.life += safeDt;
    if (c.life >= c.maxLife) {
      c.active = false;
      continue;
    }
    c.y += c.vy * safeDt;
  }

  // 最后 3 秒紧急滴答
  const remSec = Math.ceil(state.targetDuration - state.elapsed);
  if (remSec <= 3 && remSec >= 1 && remSec < state.lastTickSecond) {
    state.lastTickSecond = remSec;
    pushSound(state, 'tick_urgent');
  }

  if (state.elapsed >= state.targetDuration) {
    state.elapsed = state.targetDuration;
    state.phase = 'victory';
    state.relayResult = createRelayCode(state);
    pushSound(state, 'victory_fanfare');
    if (onFeedback) onFeedback('victory');
    return;
  }

  const ramp = 1 + (state.elapsed / state.targetDuration) * 0.45;
  if (state.scenario === 'hotpot') stepHotpot(state, safeDt, ramp, input, onFeedback);
  else if (state.scenario === 'livestream') stepLivestream(state, safeDt, ramp, input, onFeedback);
  else stepExam(state, safeDt, ramp, input, onFeedback);

  const curDanger = getPrimaryDanger(state);
  state.maxDangerPeak = Math.max(state.maxDangerPeak, curDanger);
  const targetFlash = curDanger > 72 ? (curDanger - 72) / 28 : 0;
  state.redFlash += (targetFlash - state.redFlash) * Math.min(1, safeDt * 10);
}

// ============================================================================
// 场景 1 玩法：九宫格沸腾急救（单焦点：全部发生在锅面上）
// ============================================================================
function stepHotpot(state, dt, ramp, input, onFeedback) {
  const pc = ZONES.hotpot.potCenter;
  const pr = ZONES.hotpot.potRadiusFrac;
  const held = input.heldKeys;
  const just = input.justKeys;

  state.potSquash = Math.max(0, state.potSquash - dt * 5);

  const keyLid = held.has('Space') || held.has('KeyS') || held.has('ArrowDown');
  const keyPop = just.has('KeyA') || just.has('KeyD') || just.has('ArrowLeft') || just.has('ArrowRight');
  const keyChop = just.has('KeyW') || just.has('ArrowUp');

  // 1) 检查是否优先点中了锅内爆浆油泡或偷捞筷子
  let consumedTap = false;
  if (input.pointerJustPressed) {
    // 先判定偷捞筷子
    if (state.chopstick && !state.chopstick.fleeing) {
      const cs = state.chopstick;
      const tipX = pc.x + cs.gx * pr * 0.9;
      const tipY = pc.y + cs.gy * pr * 0.72;
      if (Math.hypot(input.px - tipX, input.py - tipY) < 0.16) {
        cs.fleeing = true;
        consumedTap = true;
        state.crisesResolved += 1;
        state.potBoil = Math.max(6, state.potBoil - 10);
        state.potSquash = 0.85;
        state.trauma = Math.min(1, state.trauma + 0.18);
        pushSound(state, 'order_ok');
        spawnParticles(state, tipX, tipY, 14, '#FDE047', 0.35, 0.45);
        spawnRing(state, tipX, tipY, '#FACC15', 0.16);
        spawnCallout(state, '啪！别偷捞毛肚！', tipX, tipY - 0.06, '#FDE047');
        if (onFeedback) onFeedback('light');
      }
    }
    // 再判定锅内大油泡
    if (!consumedTap) {
      for (let i = state.oilBubbles.length - 1; i >= 0; i--) {
        const b = state.oilBubbles[i];
        const bx = pc.x + b.gx * pr * 0.82;
        const by = pc.y + b.gy * pr * 0.65;
        if (Math.hypot(input.px - bx, input.py - by) < 0.14) {
          state.oilBubbles.splice(i, 1);
          consumedTap = true;
          state.crisesResolved += 1;
          state.potBoil = Math.max(6, state.potBoil - 12);
          state.potSquash = 0.7;
          state.trauma = Math.min(1, state.trauma + 0.14);
          pushSound(state, 'smoke_vent');
          spawnParticles(state, bx, by, 12, '#FB923C', 0.32, 0.5);
          spawnRing(state, bx, by, '#FED7AA', 0.13);
          spawnCallout(state, '啵！泄压成功', bx, by - 0.05, '#FEF08A');
          if (onFeedback) onFeedback('light');
          break;
        }
      }
    }
  }

  // PC 键盘快捷拍筷子 / 戳油泡
  if (keyChop && state.chopstick && !state.chopstick.fleeing) {
    state.chopstick.fleeing = true;
    state.crisesResolved += 1;
    state.potBoil = Math.max(6, state.potBoil - 10);
    state.potSquash = 0.85;
    pushSound(state, 'order_ok');
    spawnParticles(state, pc.x, pc.y, 12, '#FDE047', 0.35, 0.45);
    spawnCallout(state, '啪！别偷捞毛肚！', pc.x, pc.y - 0.12, '#FDE047');
  }
  if (keyPop && state.oilBubbles.length > 0) {
    const b = state.oilBubbles.shift();
    const bx = pc.x + b.gx * pr * 0.82;
    const by = pc.y + b.gy * pr * 0.65;
    state.crisesResolved += 1;
    state.potBoil = Math.max(6, state.potBoil - 12);
    state.potSquash = 0.7;
    pushSound(state, 'smoke_vent');
    spawnParticles(state, bx, by, 12, '#FB923C', 0.32, 0.5);
    spawnRing(state, bx, by, '#FED7AA', 0.13);
    spawnCallout(state, '啵！泄压成功', bx, by - 0.05, '#FEF08A');
  }

  // 2) 按住锅体压锅盖控火
  const distToPot = Math.hypot(input.px - pc.x, input.py - pc.y);
  const pointerOnPot = input.pointerDown && distToPot <= pr * 1.18 && !consumedTap;
  const nowHeld = keyLid || pointerOnPot;
  if (nowHeld && !state.lidHeld) {
    pushSound(state, 'valve_press');
    state.potSquash = 0.9;
    spawnParticles(state, pc.x, pc.y + 0.02, 10, '#FAF6EE', 0.38, -0.25);
    spawnRing(state, pc.x, pc.y, '#FACC15', 0.22);
    if (onFeedback) onFeedback('light');
  }
  state.lidHeld = nowHeld;
  state.lidPress += ((nowHeld ? 1 : 0) - state.lidPress) * Math.min(1, dt * 15);

  if (nowHeld) {
    state.potBoil = Math.max(6, state.potBoil - 26 * dt);
    if (Math.random() < dt * 10) {
      const ang = Math.random() * Math.PI * 2;
      spawnParticles(state, pc.x + Math.cos(ang) * 0.18, pc.y + Math.sin(ang) * 0.13, 1, 'rgba(255,248,235,0.9)', 0.18, -0.35);
    }
  } else {
    // 锅内未戳破的油泡越多，升温越快（开局节奏适中，约 7 秒后才可能溢锅）
    const extraHeat = state.oilBubbles.length * 2.6 + (state.chopstick && !state.chopstick.fleeing ? 3.5 : 0);
    state.potBoil = Math.min(100, state.potBoil + (7.8 * ramp + extraHeat) * dt);
  }

  // 3) 刷新锅面大油泡（最多同时 2 个，绝不杂乱）
  state.bubbleSpawnTimer -= dt;
  if (state.bubbleSpawnTimer <= 0 && state.oilBubbles.length < 2 && state.elapsed < 13.6) {
    const spots = [
      { gx: -0.45, gy: -0.25 },
      { gx: 0.42, gy: -0.22 },
      { gx: -0.38, gy: 0.30 },
      { gx: 0.36, gy: 0.28 },
      { gx: 0.0, gy: -0.05 },
    ];
    const pick = spots[(state.nextId * 2 + Math.floor(state.elapsed)) % spots.length];
    state.oilBubbles.push({ id: state.nextId++, gx: pick.gx, gy: pick.gy, size: 0.15, maxGrow: 1, popFlash: 0 });
    state.bubbleSpawnTimer = Math.max(2.0, 3.2 - state.elapsed * 0.07);
  }
  for (let i = state.oilBubbles.length - 1; i >= 0; i--) {
    const b = state.oilBubbles[i];
    b.size += dt * (nowHeld ? 0.09 : 0.165) * ramp;
    if (b.size >= 1) {
      // 油泡自己炸了，红油猛涨
      state.oilBubbles.splice(i, 1);
      state.potBoil = Math.min(100, state.potBoil + 14);
      state.trauma = Math.min(1, state.trauma + 0.45);
      pushSound(state, 'spicy_trap');
      const bx = pc.x + b.gx * pr * 0.82;
      const by = pc.y + b.gy * pr * 0.65;
      spawnParticles(state, bx, by, 16, '#EF4444', 0.45, 0.55);
      spawnCallout(state, '轰！辣油泡炸锅了！', bx, by - 0.06, '#FCA5A5');
      if (onFeedback) onFeedback('heavy');
    }
  }

  // 4) 偶尔伸来偷捞毛肚的长筷子（直接就在锅边，视线不离开锅）
  state.chopstickTimer -= dt;
  if (!state.chopstick && state.chopstickTimer <= 0 && state.elapsed > 2.4 && state.elapsed < 13.0) {
    const side = state.nextId % 2 === 0 ? 1 : -1;
    state.nextId++;
    state.chopstick = { side, progress: 0, fleeing: false, gx: side * 0.42, gy: -0.08 };
    pushSound(state, 'order_ding');
    state.chopstickTimer = 4.6;
  }
  if (state.chopstick) {
    const cs = state.chopstick;
    if (cs.fleeing) {
      cs.progress -= dt * 3.8;
      if (cs.progress <= 0) state.chopstick = null;
    } else {
      cs.progress = Math.min(1, cs.progress + dt * 0.48 * ramp);
      if (cs.progress >= 1) {
        state.chopstick = null;
        state.potBoil = Math.min(100, state.potBoil + 16);
        state.trauma = Math.min(1, state.trauma + 0.35);
        pushSound(state, 'spicy_trap');
        spawnCallout(state, '毛肚被偷走！火势失控', pc.x, pc.y - 0.12, '#FCA5A5');
      }
    }
  }

  if (state.potBoil >= 100) {
    triggerDefeat(
      state,
      '红油冲顶溢锅！整张灶台变火山',
      '替班第 ' + state.elapsed.toFixed(1) + ' 秒，九宫格红油翻涌溢出浇灭灶眼，主厨老张接完电话回来直接傻眼。',
      onFeedback
    );
  }
}

// ============================================================================
// 场景 2 玩法：高能直播间撑场（单焦点：扶正手机支架 + 警灯亮按住举合规牌）
// ============================================================================
function stepLivestream(state, dt, ramp, input, onFeedback) {
  const held = input.heldKeys;
  const just = input.justKeys;
  state.phoneSquash = Math.max(0, state.phoneSquash - dt * 5);

  const keyShield = held.has('Space') || held.has('KeyS') || held.has('ArrowDown');
  const keyLeft = just.has('KeyA') || just.has('ArrowLeft');
  const keyRight = just.has('KeyD') || just.has('ArrowRight');

  const pointerOnShield = input.pointerDown && inRect(input.px, input.py, ZONES.livestream.shieldBtn);
  const nowShield = keyShield || pointerOnShield;
  if (nowShield && !state.shieldHeld) {
    pushSound(state, 'board_raise');
    if (onFeedback) onFeedback('light');
  }
  state.shieldHeld = nowShield;
  state.shieldRaise += ((nowShield ? 1 : 0) - state.shieldRaise) * Math.min(1, dt * 15);

  // 点击/轻推手机画面扶正歪斜支架
  const pointerOnPhone = !pointerOnShield && (input.pointerJustPressed || (input.pointerDown && input.moveDist > 0.015)) && inRect(input.px, input.py, ZONES.livestream.phoneHit);
  if ((pointerOnPhone || keyLeft || keyRight) && state.shieldRaise < 0.55) {
    const pushAmt = input.pointerJustPressed || keyLeft || keyRight ? 16 : 9;
    if (Math.abs(state.tiltAngle) > 2) {
      state.tiltAngle = state.tiltAngle > 0 ? Math.max(0, state.tiltAngle - pushAmt) : Math.min(0, state.tiltAngle + pushAmt);
    } else {
      state.tiltAngle = 0;
    }
    state.streamRisk = Math.max(0, state.streamRisk - 4.5);
    state.phoneSquash = 0.85;
    state.crisesResolved += input.pointerJustPressed || keyLeft || keyRight ? 1 : 0;
    state.viewers = Math.min(29800, state.viewers + 120);
    pushSound(state, 'stand_fix');
    spawnParticles(state, 0.5, 0.46, 10, '#F472B6', 0.34, -0.25);
    spawnRing(state, 0.5, 0.46, '#22D3EE', 0.17);
    if (Math.abs(state.tiltAngle) <= 4) {
      spawnCallout(state, '镜头扶正！人气飙升', 0.5, 0.34, '#67E8F9');
    }
    if (onFeedback && input.pointerJustPressed) onFeedback('light');
  }

  // 支架持续往某侧倾倒，定时换方向增加手感乐趣
  state.tiltDriftTimer -= dt;
  if (state.tiltDriftTimer <= 0) {
    state.tiltDriftDir = state.tiltAngle >= 0 ? (Math.random() < 0.65 ? 1 : -1) : (Math.random() < 0.65 ? -1 : 1);
    state.tiltDriftTimer = 2.0 + Math.random() * 1.4;
  }
  const tiltSpeed = (12.5 * ramp + (nowShield ? 3.5 : 0));
  state.tiltAngle = clamp(state.tiltAngle + state.tiltDriftDir * tiltSpeed * dt, -46, 46);

  // 歪斜超过 24 度时掉粉且翻车风险急剧上升
  const absTilt = Math.abs(state.tiltAngle);
  if (absTilt > 20) {
    state.streamRisk = Math.min(100, state.streamRisk + ((absTilt - 18) * 0.75) * dt);
    state.viewers = Math.max(1200, state.viewers - Math.round(absTilt * 32 * dt));
  } else {
    state.streamRisk = Math.max(0, state.streamRisk - 4.5 * dt);
  }

  // 超管巡房警灯节奏：away -> warning (1.15s) -> inspecting (1.85s) -> away
  state.modTimer -= dt;
  if (state.modState === 'away' && state.modTimer <= 0 && state.elapsed < 12.8) {
    state.modState = 'warning';
    state.modTimer = 1.15;
    pushSound(state, 'mod_alert');
    spawnCallout(state, '警灯亮！快按住举牌！', 0.5, 0.25, '#FACC15');
  } else if (state.modState === 'warning' && state.modTimer <= 0) {
    state.modState = 'inspecting';
    state.modTimer = 1.85;
  } else if (state.modState === 'inspecting') {
    if (state.shieldRaise < 0.7) {
      state.streamRisk = Math.min(100, state.streamRisk + 42 * dt);
      state.trauma = Math.max(state.trauma, 0.35);
    } else {
      state.streamRisk = Math.max(0, state.streamRisk - 10 * dt);
    }
    if (state.modTimer <= 0) {
      state.modState = 'away';
      state.modTimer = Math.max(2.0, 3.2 - state.elapsed * 0.08);
      state.crisesResolved += 1;
      pushSound(state, 'restock_pop');
      spawnCallout(state, '安全过检！快松手稳镜头', 0.5, 0.32, '#4ADE80');
    }
  }

  // 弹幕和点赞爱心动画
  for (let i = 0; i < state.danmakus.length; i++) {
    const dm = state.danmakus[i];
    dm.x -= dm.speed * dt;
    if (dm.x < -0.9) {
      dm.x = 1.1;
      dm.text = STREAM_DANMAKU[(state.nextId++) % STREAM_DANMAKU.length];
    }
  }
  for (let i = 0; i < state.hearts.length; i++) {
    const h = state.hearts[i];
    h.y -= h.vy * dt;
    h.wobble += dt * 4.5;
    if (h.y < 0.2) {
      h.y = 0.94;
      h.x = 0.75 + Math.random() * 0.16;
    }
  }

  if (absTilt >= 45) {
    triggerDefeat(
      state,
      '支架彻底扑街！镜头直拍天花板',
      '替班第 ' + state.elapsed.toFixed(1) + ' 秒，手机从云台一头栽倒，两万在线观众对着天花板狂刷问号。',
      onFeedback
    );
  } else if (state.streamRisk >= 100) {
    triggerDefeat(
      state,
      '超管当场抬走！直播间光速黑屏',
      '替班第 ' + state.elapsed.toFixed(1) + ' 秒，巡房红灯扫过时没举起合规牌，主播刚出洗手间就收到停播通知。',
      onFeedback
    );
  }
}

// ============================================================================
// 场景 3 玩法：班主任闪人 15 秒（单焦点：3 位 Q 版学生 + 讲台黑板擦）
// ============================================================================
function stepExam(state, dt, ramp, input, onFeedback) {
  const held = input.heldKeys;
  const just = input.justKeys;

  state.eraserSquash = Math.max(0, state.eraserSquash - dt * 5);
  state.eraserCooldown = Math.max(0, state.eraserCooldown - dt);

  const deskKeys = [held.has('KeyA') || held.has('Digit1'), held.has('KeyS') || held.has('Digit2'), held.has('KeyD') || held.has('Digit3')];
  const keySlam = just.has('Space') || just.has('KeyW') || just.has('KeyQ');

  // 刷新学生搞小动作节奏：good -> peeking (0.55s 前摇) -> cheating
  state.cheatSpawnTimer -= dt;
  const activeCount = state.students.filter((s) => s.state === 'peeking' || s.state === 'cheating').length;
  if (state.cheatSpawnTimer <= 0 && activeCount < 2 && state.elapsed < 13.7) {
    const candidates = state.students.filter((s) => s.state === 'good');
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      pick.state = 'peeking';
      pick.peekTimer = 0.52;
      pick.cheatProgress = 0;
      pushSound(state, 'peek_chirp');
    }
    state.cheatSpawnTimer = Math.max(1.5, 2.8 - state.elapsed * 0.09);
  }

  let cheatingCount = 0;
  for (let i = 0; i < state.students.length; i++) {
    const st = state.students[i];
    st.sweatPhase += dt * 7;
    st.bounce = Math.max(0, st.bounce - dt * 3.5);
    st.shake = Math.max(0, st.shake - dt * 4);

    if (st.state === 'peeking') {
      st.peekTimer -= dt;
      if (st.peekTimer <= 0) {
        st.state = 'cheating';
        st.bounce = 1;
        pushSound(state, 'note_pop');
      }
    }

    const hitByPtr = input.pointerDown && Math.hypot(input.px - st.x, input.py - st.y) <= st.r * 1.15;
    const heldThis = deskKeys[i] || hitByPtr;
    st.heldNow = heldThis && (st.state === 'peeking' || st.state === 'cheating');

    if (st.heldNow) {
      st.shake = 1;
      // 盯死很快（0.38秒即可彻底收缴！）手感爽快不粘滞
      st.cheatProgress += dt * 2.65;
      if (st.cheatProgress >= 1) {
        st.state = 'caught';
        st.peekTimer = 0.65;
        st.cheatProgress = 0;
        st.heldNow = false;
        state.crisesResolved += 1;
        state.examChaos = Math.max(0, state.examChaos - 14);
        state.noiseLevel = Math.max(0, state.noiseLevel - 8);
        pushSound(state, 'note_seize');
        spawnParticles(state, st.x, st.y - 0.04, 14, '#4ADE80', 0.34, 0.45);
        spawnRing(state, st.x, st.y, '#4ADE80', 0.14);
        spawnCallout(state, '抓包成功！老实写卷', st.x, st.y - 0.12, '#86EFAC');
        if (onFeedback) onFeedback('light');
      }
    } else if (st.state === 'cheating') {
      cheatingCount += 1;
      st.cheatProgress = Math.max(0, st.cheatProgress - dt * 0.6);
    } else if (st.state === 'caught') {
      st.peekTimer -= dt;
      if (st.peekTimer <= 0) st.state = 'good';
    }
  }

  // 教室喧哗度与考场失控度联动
  const baseNoiseRise = (5.2 + cheatingCount * 10.5) * ramp;
  state.noiseLevel = Math.min(100, state.noiseLevel + baseNoiseRise * dt);
  if (cheatingCount > 0) {
    state.examChaos = Math.min(100, state.examChaos + cheatingCount * 9.5 * ramp * dt);
  } else {
    state.examChaos = Math.max(0, state.examChaos - 5 * dt);
  }

  // 拍讲台黑板擦：瞬间降喧哗 + 吓到所有正在偷瞄/举小抄的学生退缩一截
  const hitEraser = keySlam || (input.pointerJustPressed && inRect(input.px, input.py, ZONES.exam.eraserHit));
  if (hitEraser && state.eraserCooldown <= 0) {
    state.eraserCooldown = 0.24;
    state.eraserSquash = 1;
    state.noiseLevel = Math.max(0, state.noiseLevel - 22);
    state.examChaos = Math.max(0, state.examChaos - 8);
    state.trauma = Math.min(1, state.trauma + 0.24);
    for (let i = 0; i < state.students.length; i++) {
      state.students[i].shake = 0.85;
      if (state.students[i].state === 'peeking') {
        state.students[i].state = 'good';
      }
    }
    pushSound(state, 'board_slam');
    spawnParticles(state, 0.5, 0.77, 18, '#F8FAFC', 0.42, 0.35);
    spawnRing(state, 0.5, 0.77, '#FACC15', 0.22);
    spawnCallout(state, '啪！！全场肃静！', 0.5, 0.68, '#FEF08A');
    if (onFeedback) onFeedback('light');
  }

  if (state.noiseLevel >= 100 || state.examChaos >= 100) {
    triggerDefeat(
      state,
      '考场彻底炸锅！教导主任推门撞个正着',
      '替班第 ' + state.elapsed.toFixed(1) + ' 秒，三张课桌齐飞纸条伴随起哄大笑，全班喜提周末加练卷。',
      onFeedback
    );
  }
}

// ============================================================================
// 主渲染调度
// ============================================================================
function renderStage(ctx, rx, ry, rw, rh, state, t, font, showKeyHints, feedPreview) {
  ctx.save();

  const shakePower = state.trauma * state.trauma;
  const sx = (Math.sin(t * 67) * 0.6 + Math.cos(t * 113) * 0.4) * shakePower * 12;
  const sy = (Math.cos(t * 79) * 0.6 + Math.sin(t * 97) * 0.4) * shakePower * 12;
  ctx.translate(rx + sx, ry + sy);

  if (state.scenario === 'hotpot') renderHotpot(ctx, rw, rh, state, t, font, showKeyHints, feedPreview);
  else if (state.scenario === 'livestream') renderLivestream(ctx, rw, rh, state, t, font, showKeyHints);
  else renderExam(ctx, rw, rh, state, t, font, showKeyHints);

  // 冲击波光圈
  const minDim = Math.min(rw, rh);
  for (let i = 0; i < RING_POOL; i++) {
    const rg = state.rings[i];
    if (!rg.active) continue;
    const p = clamp(rg.life / rg.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.strokeStyle = rg.color;
    ctx.lineWidth = Math.max(2, (1 - p) * 7);
    ctx.beginPath();
    ctx.arc(rg.x * rw, rg.y * rh, (0.02 + p * rg.maxR) * minDim, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 主题粒子
  for (let i = 0; i < PARTICLE_POOL; i++) {
    const p = state.particles[i];
    if (!p.active) continue;
    ctx.save();
    ctx.globalAlpha = clamp(p.alpha, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x * rw, p.y * rh, p.size * (0.65 + 0.35 * p.alpha), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 飘浮爽感反馈文字
  for (let i = 0; i < CALLOUT_POOL; i++) {
    const c = state.callouts[i];
    if (!c.active) continue;
    ctx.save();
    ctx.globalAlpha = clamp(1 - c.life / c.maxLife, 0, 1);
    ctx.font = '900 ' + Math.round(minDim * 0.052) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawInkText(ctx, c.text, c.x * rw, c.y * rh, c.color);
    ctx.restore();
  }

  // 危险边缘脉动红晕（不挡内容，氛围极强）
  if (state.redFlash > 0.03) {
    const strobe = 0.55 + 0.45 * Math.sin(t * 16);
    const alpha = clamp(state.redFlash * 0.42 * strobe, 0, 0.55);
    const vGrad = ctx.createRadialGradient(rw * 0.5, rh * 0.5, minDim * 0.32, rw * 0.5, rh * 0.5, Math.max(rw, rh) * 0.72);
    vGrad.addColorStop(0, 'rgba(220, 38, 38, 0)');
    vGrad.addColorStop(1, 'rgba(220, 38, 38, ' + alpha.toFixed(3) + ')');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, rw, rh);
  }

  if (state.defeatPending) {
    ctx.save();
    ctx.translate(rw * 0.5, rh * 0.5);
    ctx.rotate(-0.1);
    const bw = Math.min(rw * 0.68, 420);
    const bh = Math.round(minDim * 0.13);
    roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 18);
    ctx.fillStyle = '#DC2626';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = PAPER;
    ctx.stroke();
    ctx.font = '900 ' + Math.round(bh * 0.46) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawInkText(ctx, '完蛋！现场翻车', 0, 2, PAPER);
    ctx.restore();
  }

  ctx.restore();
}

// ============================================================================
// 高质感插画渲染 1：九宫格雕花铜铸沸锅
// ============================================================================
function renderHotpot(ctx, w, h, state, t, font, showKeys, feedPreview) {
  const minDim = Math.min(w, h);
  const cx = w * ZONES.hotpot.potCenter.x;
  const cy = h * ZONES.hotpot.potCenter.y;
  const potR = minDim * ZONES.hotpot.potRadiusFrac;
  const boilFrac = clamp(state.potBoil / 100, 0, 1);

  // 1. 深暖红木桌面背景 + 木纹层次
  const bgGrad = ctx.createRadialGradient(cx, cy, potR * 0.4, cx, cy, Math.max(w, h) * 0.85);
  bgGrad.addColorStop(0, '#592318');
  bgGrad.addColorStop(0.55, '#2E1410');
  bgGrad.addColorStop(1, '#170907');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // 精致暗木纹线条
  ctx.strokeStyle = 'rgba(255, 200, 145, 0.045)';
  ctx.lineWidth = 2;
  const plankStep = Math.max(36, Math.round(h / 12));
  for (let y = 0; y < h; y += plankStep) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // 桌面边缘小配饰（景深点缀：左下香油蒜泥蘸料碗、右上青花小碟，绝不抢C位）
  drawSauceBowl(ctx, cx - potR * 1.02, cy + potR * 0.92, potR * 0.25, '#D97706', '#FEF3C7');
  drawSauceBowl(ctx, cx + potR * 1.0, cy - potR * 0.95, potR * 0.22, '#991B1B', '#FCA5A5');

  // 2. 炉灶底座与火光反射光晕（随沸腾程度剧烈呼吸）
  const fireIntensity = clamp(boilFrac * (1 - state.lidPress * 0.65), 0.12, 1);
  const glowR = potR * (1.38 + fireIntensity * 0.25 + Math.sin(t * 14) * 0.04);
  const fireGlow = ctx.createRadialGradient(cx, cy, potR * 0.72, cx, cy, glowR);
  fireGlow.addColorStop(0, 'rgba(251, 146, 60, ' + (0.48 * fireIntensity).toFixed(2) + ')');
  fireGlow.addColorStop(0.55, 'rgba(220, 38, 38, ' + (0.28 * fireIntensity).toFixed(2) + ')');
  fireGlow.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = fireGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
  ctx.fill();

  // 炉口跳动火舌环（环绕锅底透出）
  const flameCount = 16;
  for (let i = 0; i < flameCount; i++) {
    const ang = (i / flameCount) * Math.PI * 2 + t * 0.6;
    const flick = 0.7 + 0.3 * Math.sin(t * 18 + i * 1.9);
    const fLen = potR * (0.09 + fireIntensity * 0.17 * flick);
    const fx = cx + Math.cos(ang) * (potR * 1.03);
    const fy = cy + Math.sin(ang) * (potR * 1.03);
    const tx = cx + Math.cos(ang) * (potR * 1.03 + fLen);
    const ty = cy + Math.sin(ang) * (potR * 1.03 + fLen);
    ctx.strokeStyle = state.lidHeld ? 'rgba(56, 189, 248, 0.85)' : (i % 2 === 0 ? 'rgba(251, 191, 36, 0.88)' : 'rgba(239, 68, 68, 0.85)');
    ctx.lineWidth = Math.max(4, potR * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }

  // 锅体微弹性缩放（果冻点击反馈）
  ctx.save();
  const sq = 1 + Math.sin(state.potSquash * Math.PI) * 0.045;
  ctx.translate(cx, cy);
  ctx.scale(sq, 2 - sq);

  // 柔和接触阴影
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.arc(0, potR * 0.08, potR * 1.08, 0, Math.PI * 2);
  ctx.fill();

  // 左右对称黄铜双耳把手
  for (let side = -1; side <= 1; side += 2) {
    ctx.save();
    ctx.translate(side * potR * 1.05, 0);
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = Math.max(8, potR * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, potR * 0.16, side > 0 ? -1.1 : Math.PI - 1.1, side > 0 ? 1.1 : Math.PI + 1.1);
    ctx.stroke();
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = Math.max(2, potR * 0.025);
    ctx.beginPath();
    ctx.arc(0, -2, potR * 0.16, side > 0 ? -0.9 : Math.PI - 0.9, side > 0 ? 0.8 : Math.PI + 0.8);
    ctx.stroke();
    ctx.restore();
  }

  // 外层立体黄铜锅沿
  const rimGrad = ctx.createLinearGradient(-potR, -potR, potR, potR);
  rimGrad.addColorStop(0, '#FEF08A');
  rimGrad.addColorStop(0.28, '#D97706');
  rimGrad.addColorStop(0.65, '#92400E');
  rimGrad.addColorStop(1, '#F59E0B');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.arc(0, 0, potR * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#451A03';
  ctx.stroke();

  // 内层深铜内壁
  const innerR = potR * 0.93;
  ctx.fillStyle = '#451A03';
  ctx.beginPath();
  ctx.arc(0, 0, innerR + 4, 0, Math.PI * 2);
  ctx.fill();

  // 翻滚麻辣红油汤底（精确几何贴合圆锅，不使用 clip）
  ctx.save();
  const soupGrad = ctx.createRadialGradient(-innerR * 0.2, -innerR * 0.25, innerR * 0.1, 0, 0, innerR * 1.02);
  soupGrad.addColorStop(0, '#EF4444');
  soupGrad.addColorStop(0.45, '#B91C1C');
  soupGrad.addColorStop(0.85, '#7F1D1D');
  soupGrad.addColorStop(1, '#450A0A');
  ctx.fillStyle = soupGrad;
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.fill();

  // 翻滚红油波纹纹理（限制在锅半径内）
  const waveSpeed = 2.5 + boilFrac * 6;
  ctx.strokeStyle = 'rgba(253, 186, 116, 0.22)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const r = ((i / 6 + (t * 0.14 * (1 + boilFrac))) % 1) * innerR * 0.88;
    ctx.beginPath();
    ctx.arc(Math.sin(t * 2 + i) * 4, Math.cos(t * 1.7 + i) * 4, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 立体金属九宫格隔断（按圆弦长精确截断，严丝合缝）
  const gOff = innerR * 0.34;
  const gHalf = Math.sqrt(Math.max(0, innerR * innerR - gOff * gOff)) - 2;
  ctx.strokeStyle = 'rgba(69, 26, 3, 0.72)';
  ctx.lineWidth = Math.max(7, potR * 0.055);
  for (let k = -1; k <= 1; k += 2) {
    ctx.beginPath();
    ctx.moveTo(k * gOff, -gHalf);
    ctx.lineTo(k * gOff, gHalf);
    ctx.moveTo(-gHalf, k * gOff);
    ctx.lineTo(gHalf, k * gOff);
    ctx.stroke();
  }
  ctx.strokeStyle = '#FCD34D';
  ctx.lineWidth = Math.max(2.5, potR * 0.02);
  for (let k = -1; k <= 1; k += 2) {
    ctx.beginPath();
    ctx.moveTo(k * gOff - 1.5, -gHalf);
    ctx.lineTo(k * gOff - 1.5, gHalf);
    ctx.moveTo(-gHalf, k * gOff - 1.5);
    ctx.lineTo(gHalf, k * gOff - 1.5);
    ctx.stroke();
  }

  // 漂浮食材细节（肥牛、毛肚、红椒、豆腐、葱花、八角）
  for (let i = 0; i < state.potIngredients.length; i++) {
    const it = state.potIngredients[i];
    const bobX = Math.sin(t * waveSpeed * 0.6 + it.phase) * (2 + boilFrac * 4);
    const bobY = Math.cos(t * waveSpeed * 0.7 + it.phase) * (2 + boilFrac * 4);
    const ix = it.gx * innerR + bobX;
    const iy = it.gy * innerR + bobY;
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(it.rot + Math.sin(t * 2 + it.phase) * 0.12);
    if (it.type === 'chili') {
      ctx.fillStyle = '#DC2626';
      ctx.strokeStyle = '#7F1D1D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, potR * 0.12, potR * 0.042, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-potR * 0.03, -potR * 0.012, potR * 0.045, potR * 0.012, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (it.type === 'beef') {
      ctx.fillStyle = '#FCA5A5';
      ctx.strokeStyle = '#991B1B';
      ctx.lineWidth = 2;
      roundRectPath(ctx, -potR * 0.12, -potR * 0.07, potR * 0.24, potR * 0.14, 10);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FEF2F2';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-potR * 0.08, -potR * 0.02);
      ctx.quadraticCurveTo(0, potR * 0.03, potR * 0.08, -potR * 0.02);
      ctx.stroke();
    } else if (it.type === 'tripe') {
      ctx.fillStyle = '#44403C';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, potR * 0.11, potR * 0.075, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#78716C';
      for (let d = -2; d <= 2; d++) {
        ctx.beginPath();
        ctx.arc(d * potR * 0.032, (d % 2) * 3, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (it.type === 'tofu') {
      ctx.fillStyle = '#FEF9C3';
      ctx.strokeStyle = '#CA8A04';
      ctx.lineWidth = 2;
      roundRectPath(ctx, -potR * 0.08, -potR * 0.07, potR * 0.16, potR * 0.14, 5);
      ctx.fill();
      ctx.stroke();
    } else if (it.type === 'scallion') {
      ctx.fillStyle = '#22C55E';
      ctx.beginPath();
      ctx.arc(0, 0, potR * 0.045, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#DCFCE7';
      ctx.beginPath();
      ctx.arc(0, 0, potR * 0.022, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#78350F';
      ctx.beginPath();
      ctx.arc(0, 0, potR * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 细密自然沸腾小泡
  const smallBubCount = 8 + Math.round(boilFrac * 12);
  for (let i = 0; i < smallBubCount; i++) {
    const a = i * 2.399 + t * 0.35;
    const rad = ((i * 37) % 82) / 100 * innerR;
    const bSize = (3 + ((t * 18 + i * 5) % 8)) * (0.6 + boilFrac * 0.7);
    ctx.fillStyle = 'rgba(254, 215, 170, 0.55)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * rad, Math.sin(a) * rad, bSize, 0, Math.PI * 2);
    ctx.fill();
  }

  // 锅面高光玻璃油膜反光
  const sheen = ctx.createRadialGradient(-innerR * 0.35, -innerR * 0.38, 4, -innerR * 0.35, -innerR * 0.38, innerR * 0.62);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore(); // 结束锅内绘制

  // 3. 锅内需要点击戳破的超大「爆浆辣油泡」（就在锅面上，超直观高亮！）
  for (let i = 0; i < state.oilBubbles.length; i++) {
    const b = state.oilBubbles[i];
    const bx = b.gx * innerR * 0.85;
    const by = b.gy * innerR * 0.85;
    const br = potR * (0.14 + b.size * 0.16);
    const pulse = 1 + Math.sin(t * 18) * 0.08;

    // 红色紧迫光圈
    ctx.strokeStyle = b.size > 0.65 ? '#FEF08A' : 'rgba(254, 240, 138, 0.7)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(bx, by, br * 1.24 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // 晶莹油泡球体
    const bGrad = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.1, bx, by, br);
    bGrad.addColorStop(0, '#FEF08A');
    bGrad.addColorStop(0.45, '#F97316');
    bGrad.addColorStop(0.85, '#DC2626');
    bGrad.addColorStop(1, '#7F1D1D');
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.arc(bx, by, br * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FEF9C3';
    ctx.stroke();

    // 晶莹白高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(bx - br * 0.32, by - br * 0.32, br * 0.25, br * 0.14, -0.6, 0, Math.PI * 2);
    ctx.fill();

    // 极简“戳!”字标
    ctx.font = '900 ' + Math.round(br * 0.78) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawInkText(ctx, '戳', bx, by + 2, '#FFFFFF');
  }

  // 4. 偷捞毛肚的红木长筷子（直接伸进锅里）
  if (state.chopstick) {
    const cs = state.chopstick;
    const tipX = cs.gx * innerR * 0.9;
    const tipY = cs.gy * innerR * 0.85;
    const reach = clamp(cs.progress, 0, 1);
    const startX = cs.side * potR * 1.95;
    const startY = tipY - potR * 0.55;
    const curX = startX + (tipX - startX) * reach;
    const curY = startY + (tipY - startY) * reach;

    ctx.save();
    ctx.lineCap = 'round';
    // 两根立体红木筷子
    for (let k = -1; k <= 1; k += 2) {
      ctx.strokeStyle = '#451A03';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(startX, startY + k * 16);
      ctx.lineTo(curX, curY + k * 5);
      ctx.stroke();
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(startX, startY + k * 16 - 1);
      ctx.lineTo(curX, curY + k * 5 - 1);
      ctx.stroke();
    }
    if (!cs.fleeing) {
      const pR = potR * (0.19 + Math.sin(t * 20) * 0.025);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(curX, curY, pR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '900 ' + Math.round(potR * 0.14) + 'px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawInkText(ctx, '拍飞!', curX, curY - pR - 10, '#FEF08A');
    }
    ctx.restore();
  }

  // 5. 温润木质大锅盖（按住时从上方压下罩住锅口）
  if (state.lidPress > 0.02) {
    ctx.save();
    ctx.globalAlpha = clamp(state.lidPress * 1.15, 0, 0.96);
    const lidScale = 1.28 - state.lidPress * 0.28;
    const lidY = -(1 - state.lidPress) * potR * 0.55;
    ctx.translate(0, lidY);
    ctx.scale(lidScale, lidScale);

    const lidGrad = ctx.createRadialGradient(-potR * 0.25, -potR * 0.25, potR * 0.1, 0, 0, potR * 0.98);
    lidGrad.addColorStop(0, '#FDE68A');
    lidGrad.addColorStop(0.45, '#B45309');
    lidGrad.addColorStop(0.9, '#78350F');
    lidGrad.addColorStop(1, '#451A03');
    ctx.fillStyle = lidGrad;
    ctx.beginPath();
    ctx.arc(0, 0, potR * 0.98, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FDE047';
    ctx.stroke();

    // 木盖拼板纹理与同心铜箍
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.4)';
    ctx.lineWidth = 2.5;
    for (let x = -potR * 0.6; x <= potR * 0.6; x += potR * 0.3) {
      const hh = Math.sqrt(Math.max(0, (potR * 0.94) ** 2 - x * x));
      ctx.beginPath();
      ctx.moveTo(x, -hh);
      ctx.lineTo(x, hh);
      ctx.stroke();
    }
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, potR * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    // 中央黄铜提手珠
    const knobGrad = ctx.createRadialGradient(-6, -6, 3, 0, 0, potR * 0.16);
    knobGrad.addColorStop(0, '#FEF9C3');
    knobGrad.addColorStop(0.5, '#F59E0B');
    knobGrad.addColorStop(1, '#78350F');
    ctx.fillStyle = knobGrad;
    ctx.beginPath();
    ctx.arc(0, 0, potR * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#451A03';
    ctx.stroke();
    ctx.restore();
  }

  // 6. 围绕锅沿的环形红油沸度弧形仪表（不脱离视觉焦点！）
  const gaugeR = potR * 1.15;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(7, potR * 0.055);
  ctx.beginPath();
  ctx.arc(0, 0, gaugeR, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();

  const sweep = Math.PI * 1.5 * boilFrac;
  if (sweep > 0.02) {
    ctx.strokeStyle = boilFrac > 0.75 ? '#EF4444' : boilFrac > 0.45 ? '#F59E0B' : '#4ADE80';
    ctx.lineWidth = Math.max(7, potR * 0.055);
    ctx.beginPath();
    ctx.arc(0, 0, gaugeR, Math.PI * 0.75, Math.PI * 0.75 + sweep);
    ctx.stroke();
  }

  ctx.restore(); // 结束锅体弹性坐标系

  // 锅下方极简行动提示胶囊（按 minDim 自适应高分屏比例）
  if (!feedPreview) {
    const tipY = Math.min(h * 0.85, cy + potR * 1.28);
    const tipText = state.lidHeld
      ? '正在压锅控火…'
      : showKeys
        ? '按住锅面 / Space 压火 · 点油泡与筷子'
        : '按住铜锅压火 · 直接戳油泡拍筷子';
    ctx.save();
    const tipFont = Math.round(minDim * 0.036);
    const tipH = Math.round(minDim * 0.072);
    ctx.font = '800 ' + tipFont + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(tipText).width + tipH * 1.1;
    roundRectPath(ctx, cx - tw / 2, tipY - tipH / 2, tw, tipH, tipH / 2);
    ctx.fillStyle = state.lidHeld ? 'rgba(22, 163, 74, 0.88)' : 'rgba(20, 14, 12, 0.78)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = state.lidHeld ? '#86EFAC' : 'rgba(250, 204, 21, 0.6)';
    ctx.stroke();
    ctx.fillStyle = PAPER;
    ctx.fillText(tipText, cx, tipY + 1);
    ctx.restore();
  }
}

function drawSauceBowl(ctx, x, y, r, fill, inner) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.arc(x, y + 4, r * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F5EFE6';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#78350F';
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.76, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(x - r * 0.15, y - r * 0.12, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// 高质感插画渲染 2：高能直播间撑场（立体歪斜手机 + 环形灯 + 巡房警灯）
// ============================================================================
function renderLivestream(ctx, w, h, state, t, font, showKeys) {
  const minDim = Math.min(w, h);
  const isAlert = state.modState === 'warning' || state.modState === 'inspecting';
  const isInspect = state.modState === 'inspecting';

  // 1. 霓虹演播室渐变背景 + 柔和氛围光晕
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#1B0E36');
  bg.addColorStop(0.55, '#2E1052');
  bg.addColorStop(1, '#120822');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 左右双色赛博柔光斑（粉红 + 冰青）
  const g1 = ctx.createRadialGradient(w * 0.18, h * 0.32, 10, w * 0.18, h * 0.32, minDim * 0.6);
  g1.addColorStop(0, 'rgba(236, 72, 153, 0.34)');
  g1.addColorStop(1, 'rgba(236, 72, 153, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createRadialGradient(w * 0.84, h * 0.48, 10, w * 0.84, h * 0.48, minDim * 0.58);
  g2.addColorStop(0, 'rgba(34, 211, 238, 0.28)');
  g2.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // 虚化货架景深剪影
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let row = 0; row < 2; row++) {
    const sy = h * (0.30 + row * 0.22);
    ctx.fillRect(w * 0.06, sy, w * 0.88, 6);
    for (let col = 0; col < 5; col++) {
      roundRectPath(ctx, w * (0.10 + col * 0.18), sy - 38, 42, 36, 8);
      ctx.fill();
    }
  }

  // 2. 顶部正中「超管巡房警灯」+ 动态红光扫描光锥
  const lampX = w * 0.5;
  const lampY = h * 0.22;
  if (isAlert) {
    const sweepAng = Math.sin(t * (isInspect ? 9 : 5)) * 0.35;
    ctx.save();
    ctx.translate(lampX, lampY + 12);
    ctx.rotate(sweepAng);
    const coneGrad = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    coneGrad.addColorStop(0, isInspect ? 'rgba(239, 68, 68, 0.58)' : 'rgba(250, 204, 21, 0.42)');
    coneGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-w * 0.36, h * 0.55);
    ctx.lineTo(w * 0.36, h * 0.55);
    ctx.lineTo(16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 警灯本体（按 minDim 等比缩放，完美适配 DPR 1 / DPR 2 与 PC 横屏）
  const lampText = isInspect ? '超管扫屏中！按住举牌！' : isAlert ? '超管来了！准备举牌' : '超管未巡房 · 稳住镜头';
  const lampFont = Math.round(minDim * 0.035);
  const lampH = Math.round(minDim * 0.072);
  ctx.font = '900 ' + lampFont + 'px ' + font;
  const lampW = Math.min(w * 0.78, Math.max(minDim * 0.56, ctx.measureText(lampText).width + lampH * 1.45));
  roundRectPath(ctx, lampX - lampW / 2, lampY - lampH / 2, lampW, lampH, lampH / 2);
  ctx.fillStyle = isInspect ? '#DC2626' : isAlert ? '#D97706' : 'rgba(15, 23, 42, 0.88)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = isAlert ? '#FEF08A' : 'rgba(168, 85, 247, 0.65)';
  ctx.stroke();

  // 左侧指示灯珠
  const dotPulse = isAlert ? (Math.sin(t * 22) > 0 ? '#FEF08A' : '#EF4444') : '#4ADE80';
  ctx.fillStyle = dotPulse;
  ctx.beginPath();
  ctx.arc(lampX - lampW / 2 + lampH * 0.5, lampY, Math.max(6, lampH * 0.17), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lampText, lampX + lampH * 0.22, lampY + 1);

  // 3. 三脚架金属云台底座（固定在手机正下方）
  const pivotX = w * 0.5;
  const pivotY = h * 0.695;
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(pivotX - 42, pivotY + 46);
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(pivotX + 42, pivotY + 46);
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(pivotX, pivotY + 38);
  ctx.stroke();
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  // 4. C 位立体手机直播画框（随 tiltAngle 真实倾倒旋转！）
  const phoneH = Math.min(h * 0.43, minDim * 0.72);
  const phoneW = Math.min(w * 0.74, phoneH * 1.16);
  const sq = 1 + Math.sin(state.phoneSquash * Math.PI) * 0.04;

  ctx.save();
  ctx.translate(pivotX, pivotY);
  ctx.rotate((state.tiltAngle * Math.PI) / 180);
  ctx.scale(sq, 2 - sq);

  const px = -phoneW / 2;
  const py = -phoneH - 8;

  // 手机柔和投影
  roundRectPath(ctx, px + 8, py + 12, phoneW, phoneH, 26);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.fill();

  // 钛金属渐变边框
  const frameGrad = ctx.createLinearGradient(px, py, px + phoneW, py + phoneH);
  frameGrad.addColorStop(0, '#F472B6');
  frameGrad.addColorStop(0.5, '#334155');
  frameGrad.addColorStop(1, '#22D3EE');
  roundRectPath(ctx, px - 6, py - 6, phoneW + 12, phoneH + 12, 28);
  ctx.fillStyle = frameGrad;
  ctx.fill();

  // 屏内显示区域（纯圆角路径绘制，不使用 clip）
  ctx.save();

  // 直播间温馨演播室画面底色
  const scrGrad = ctx.createLinearGradient(px, py, px, py + phoneH);
  scrGrad.addColorStop(0, '#3B1D73');
  scrGrad.addColorStop(0.65, '#4C1D95');
  scrGrad.addColorStop(1, '#2E1065');
  roundRectPath(ctx, px, py, phoneW, phoneH, 22);
  ctx.fillStyle = scrGrad;
  ctx.fill();

  // 发光立体环形补光灯
  const ringR = Math.min(phoneW, phoneH) * 0.27;
  const ringCX = 0;
  const ringCY = py + phoneH * 0.48;
  const ringGlow = ctx.createRadialGradient(ringCX, ringCY, ringR * 0.7, ringCX, ringCY, ringR * 1.45);
  ringGlow.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
  ringGlow.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = ringGlow;
  ctx.beginPath();
  ctx.arc(ringCX, ringCY, ringR * 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#FEF9C3';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(ringCX, ringCY, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // 补光灯中心的爆款礼盒道具（代替空洞文字！）
  const boxW = ringR * 0.92;
  const boxH = ringR * 0.76;
  const giftX = ringCX - boxW / 2;
  const giftY = ringCY - boxH / 2 + 12 + Math.sin(t * 4) * 3;
  roundRectPath(ctx, giftX, giftY, boxW, boxH, 10);
  const giftGrad = ctx.createLinearGradient(giftX, giftY, giftX + boxW, giftY + boxH);
  giftGrad.addColorStop(0, '#FB7185');
  giftGrad.addColorStop(1, '#BE123C');
  ctx.fillStyle = giftGrad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#FEF08A';
  ctx.stroke();
  // 礼盒金色丝带
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(ringCX - 6, giftY, 12, boxH);
  ctx.fillRect(giftX, giftY + boxH * 0.42, boxW, 10);

  // 顶栏 LIVE 标识 + 实时在线人数（按 phoneH 等比缩放）
  const badgeH = Math.round(phoneH * 0.092);
  const badgeW = Math.round(badgeH * 4.4);
  roundRectPath(ctx, px + 14, py + 14, badgeW, badgeH, badgeH / 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
  ctx.fill();
  const liveW = Math.round(badgeW * 0.38);
  roundRectPath(ctx, px + 16, py + 16, liveW, badgeH - 4, (badgeH - 4) / 2);
  ctx.fillStyle = '#EC4899';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 ' + Math.round(badgeH * 0.48) + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LIVE', px + 16 + liveW / 2, py + 14 + badgeH / 2);
  ctx.textAlign = 'left';
  ctx.fillText((state.viewers / 10000).toFixed(2) + '万', px + 22 + liveW, py + 14 + badgeH / 2);

  // 实时飘过弹幕（严格限制在手机屏宽内，防止溢出边框）
  const dmFont = Math.round(phoneH * 0.056);
  const dmH = Math.round(dmFont * 1.48);
  ctx.font = '700 ' + dmFont + 'px ' + font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < state.danmakus.length; i++) {
    const dm = state.danmakus[i];
    const dmx = px + 16 + clamp(dm.x, 0, 1) * (phoneW - 32);
    const dmy = py + badgeH + 28 + i * (dmH + 10);
    const tw = ctx.measureText(dm.text).width + dmH * 0.8;
    if (dmx + tw > px + phoneW - 12 || dm.x < 0 || dmy > py + phoneH * 0.72) continue;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.54)';
    roundRectPath(ctx, dmx - dmH * 0.4, dmy - dmH / 2, tw, dmH, dmH / 2);
    ctx.fill();
    ctx.fillStyle = dm.color;
    ctx.fillText(dm.text, dmx, dmy + 1);
  }

  // 右下角不断飘升的渐变爱心
  for (let i = 0; i < state.hearts.length; i++) {
    const ht = state.hearts[i];
    const hx = px + ht.x * phoneW + Math.sin(ht.wobble) * 6;
    const hy = py + ht.y * phoneH;
    ctx.save();
    ctx.globalAlpha = clamp((ht.y - 0.18) * 1.3, 0, 0.9);
    ctx.fillStyle = ht.color;
    ctx.beginPath();
    ctx.arc(hx - ht.size * 0.35, hy, ht.size * 0.45, 0, Math.PI * 2);
    ctx.arc(hx + ht.size * 0.35, hy, ht.size * 0.45, 0, Math.PI * 2);
    ctx.moveTo(hx - ht.size * 0.78, hy + ht.size * 0.15);
    ctx.lineTo(hx, hy + ht.size * 0.95);
    ctx.lineTo(hx + ht.size * 0.78, hy + ht.size * 0.15);
    ctx.fill();
    ctx.restore();
  }

  // 歪斜严重时的 RGB 色差故障条纹与扶正提示
  const absTilt = Math.abs(state.tiltAngle);
  if (absTilt > 12) {
    const glitchAlpha = clamp((absTilt - 12) / 30, 0, 0.65);
    ctx.fillStyle = 'rgba(236, 72, 153, ' + (glitchAlpha * 0.35).toFixed(2) + ')';
    ctx.fillRect(px, py + ((t * 140) % phoneH), phoneW, 10);
    ctx.fillStyle = 'rgba(34, 211, 238, ' + (glitchAlpha * 0.35).toFixed(2) + ')';
    ctx.fillRect(px, py + ((t * 190 + 60) % phoneH), phoneW, 8);

    // 清晰扶正引导胶囊（按 phoneH 等比缩放）
    const fixText = (state.tiltAngle > 0 ? '← 点我往左扶正' : '点我往右扶正 →') + (showKeys ? ' [A/D]' : '');
    const fixH = Math.round(phoneH * 0.105);
    ctx.font = '900 ' + Math.round(fixH * 0.48) + 'px ' + font;
    const fixW = Math.min(phoneW - 28, ctx.measureText(fixText).width + fixH * 1.1);
    roundRectPath(ctx, -fixW / 2, py + phoneH - fixH - 14, fixW, fixH, fixH / 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FACC15';
    ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fixText, 0, py + phoneH - fixH / 2 - 13);
  }

  // 翡翠绿立体「合规价目牌」从屏底顺滑举起覆盖画面
  if (state.shieldRaise > 0.02) {
    const shH = Math.max(24, phoneH * state.shieldRaise);
    const shY = py + phoneH - shH;
    const sGrad = ctx.createLinearGradient(px, shY, px, py + phoneH);
    sGrad.addColorStop(0, '#10B981');
    sGrad.addColorStop(1, '#047857');
    roundRectPath(ctx, px, shY, phoneW, shH, 20);
    ctx.fillStyle = sGrad;
    ctx.fill();

    // 顶边金色发光条
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(px + 14, shY, phoneW - 28, 5);

    if (shH > 72) {
      // 盾牌对勾徽章
      const sy = shY + shH * 0.42;
      ctx.fillStyle = '#ECFDF5';
      ctx.beginPath();
      ctx.arc(0, sy - 14, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, sy - 14);
      ctx.lineTo(-2, sy - 6);
      ctx.lineTo(12, sy - 22);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 ' + Math.round(phoneW * 0.082) + 'px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('官方正品 · 明码标价', 0, sy + 28);
    }
  }

  ctx.restore(); // 结束手机屏内裁剪
  ctx.restore(); // 结束手机旋转变换

  // 5. 底部唯一大按钮：按住举起合规牌（超管来时剧烈脉冲高亮）
  const sR = ZONES.livestream.shieldBtn;
  const bx = sR.x * w;
  const by = sR.y * h;
  const bw = sR.w * w;
  const bh = sR.h * h;
  const btnPulse = isAlert && !state.shieldHeld ? Math.sin(t * 18) * 3 : 0;

  roundRectPath(ctx, bx - btnPulse, by - btnPulse, bw + btnPulse * 2, bh + btnPulse * 2, bh * 0.5);
  const btnGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
  if (state.shieldHeld) {
    btnGrad.addColorStop(0, '#34D399');
    btnGrad.addColorStop(1, '#059669');
  } else if (isAlert) {
    btnGrad.addColorStop(0, '#F59E0B');
    btnGrad.addColorStop(1, '#DC2626');
  } else {
    btnGrad.addColorStop(0, '#334155');
    btnGrad.addColorStop(1, '#1E293B');
  }
  ctx.fillStyle = btnGrad;
  ctx.fill();
  ctx.lineWidth = isAlert ? 4 : 3;
  ctx.strokeStyle = state.shieldHeld ? '#A7F3D0' : isAlert ? '#FEF08A' : 'rgba(255, 255, 255, 0.35)';
  ctx.stroke();

  ctx.font = '900 ' + Math.round(minDim * 0.044) + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawInkText(
    ctx,
    state.shieldHeld
      ? '合规牌已举起！超管走就松手'
      : isAlert
        ? (showKeys ? '快按住举合规牌！[Space]' : '快按住举起合规牌！')
        : (showKeys ? '按住举合规牌 [Space]' : '按住举起合规牌'),
    bx + bw / 2,
    by + bh / 2 + 1,
    '#FFFFFF'
  );
}

// ============================================================================
// 高质感插画渲染 3：班主任闪人 15 秒（暖阳教室 + 3 位 Q 版学生 + 实木讲台）
// ============================================================================
function renderExam(ctx, w, h, state, t, font, showKeys) {
  const minDim = Math.min(w, h);

  // 1. 午后暖阳教室墙面渐变
  const wallGrad = ctx.createLinearGradient(0, 0, 0, h * 0.56);
  wallGrad.addColorStop(0, '#FDF6EC');
  wallGrad.addColorStop(1, '#EDE0CE');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, w, h * 0.56);

  // 实木课室地板
  const floorGrad = ctx.createLinearGradient(0, h * 0.54, 0, h);
  floorGrad.addColorStop(0, '#D6B996');
  floorGrad.addColorStop(1, '#A6825B');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, h * 0.54, w, h * 0.46);

  // 2. 顶部质感墨绿木框黑板
  const bbX = w * 0.08;
  const bbY = h * 0.195;
  const bbW = w * 0.84;
  const bbH = h * 0.17;
  roundRectPath(ctx, bbX - 6, bbY - 6, bbW + 12, bbH + 12, 12);
  ctx.fillStyle = '#92400E';
  ctx.fill();
  const bbGrad = ctx.createLinearGradient(bbX, bbY, bbX + bbW, bbY + bbH);
  bbGrad.addColorStop(0, '#1B4D3E');
  bbGrad.addColorStop(0.5, '#14532D');
  bbGrad.addColorStop(1, '#0F3D26');
  ctx.fillStyle = bbGrad;
  ctx.fillRect(bbX, bbY, bbW, bbH);

  // 淡淡的粉笔数学几何装饰 + 标语
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bbX + 24, bbY + bbH - 18);
  ctx.lineTo(bbX + 56, bbY + 24);
  ctx.lineTo(bbX + 88, bbY + bbH - 18);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = 'rgba(240, 253, 244, 0.92)';
  ctx.font = '900 ' + Math.round(minDim * 0.044) + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('期末考场 · 谁抄抓谁', w * 0.5, bbY + bbH * 0.42);
  ctx.fillStyle = '#FDE047';
  ctx.font = '700 ' + Math.round(minDim * 0.029) + 'px ' + font;
  ctx.fillText('按住盯死举小抄的学生 · 拍讲台黑板擦肃静', w * 0.5, bbY + bbH * 0.74);

  // 窗外斜射丁达尔暖阳空气光束
  ctx.save();
  const rayGrad = ctx.createLinearGradient(0, 0, w * 0.65, h * 0.72);
  rayGrad.addColorStop(0, 'rgba(254, 243, 199, 0.24)');
  rayGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');
  ctx.fillStyle = rayGrad;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.08);
  ctx.lineTo(w * 0.32, 0);
  ctx.lineTo(w * 0.85, h * 0.75);
  ctx.lineTo(w * 0.15, h * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. C 位 3 位超生动 Q 版卡通学生 + 实木课桌
  const keys = ['A', 'S', 'D'];
  const unitR = Math.min(w * 0.115, h * 0.095);
  for (let i = 0; i < state.students.length; i++) {
    const st = state.students[i];
    const sx = st.x * w;
    const sy = st.y * h;
    drawChibiStudent(ctx, sx, sy, unitR, st, t, font, showKeys ? keys[i] : '');
  }

  // 4. 前景第一人称实木讲台 + 立体红木黑板擦（融入同一场景！）
  const podY = h * 0.715;
  const podGrad = ctx.createLinearGradient(0, podY, 0, h);
  podGrad.addColorStop(0, '#B45309');
  podGrad.addColorStop(0.18, '#92400E');
  podGrad.addColorStop(1, '#5C2B0C');
  ctx.fillStyle = podGrad;
  ctx.fillRect(0, podY, w, h - podY);
  // 讲台高光桌沿
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(0, podY, w, 5);

  // 讲台中央红木黑板擦（大气厚实，按 minDim 自适应）
  const eR = ZONES.exam.eraserHit;
  const ex = (eR.x + eR.w / 2) * w;
  const ey = (eR.y + eR.h / 2) * h;
  const ew = Math.min(w * 0.62, minDim * 0.54);
  const eh = Math.round(minDim * 0.125);
  const noisy = state.noiseLevel > 48;
  const jx = noisy ? Math.sin(t * 36) * 4 : 0;
  const sq = 1 - Math.sin(state.eraserSquash * Math.PI) * 0.16;

  ctx.save();
  ctx.translate(ex + jx, ey);
  ctx.scale(sq, 2 - sq);

  // 喧哗告警声波圈
  if (noisy) {
    ctx.strokeStyle = 'rgba(250, 204, 21, ' + (0.45 + Math.sin(t * 16) * 0.35).toFixed(2) + ')';
    ctx.lineWidth = 4;
    roundRectPath(ctx, -ew / 2 - 10, -eh / 2 - 10, ew + 20, eh + 20, 20);
    ctx.stroke();
  }

  // 黑板擦投影 + 黑绒底层 + 红木手柄顶层
  roundRectPath(ctx, -ew / 2 + 4, -eh / 2 + 8, ew, eh, 14);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fill();

  roundRectPath(ctx, -ew / 2, -eh / 2 + 6, ew, eh - 6, 14);
  ctx.fillStyle = '#1F2937';
  ctx.fill();

  const woodGrad = ctx.createLinearGradient(0, -eh / 2, 0, eh / 2 - 6);
  woodGrad.addColorStop(0, noisy ? '#F59E0B' : '#DC2626');
  woodGrad.addColorStop(1, noisy ? '#B45309' : '#991B1B');
  roundRectPath(ctx, -ew / 2, -eh / 2, ew, eh - 12, 12);
  ctx.fillStyle = woodGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = noisy ? '#FEF08A' : '#450A0A';
  ctx.stroke();

  ctx.font = '900 ' + Math.round(minDim * 0.038) + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawInkText(
    ctx,
    showKeys ? '猛拍黑板擦 [Space]' : '猛拍黑板擦肃静',
    0,
    -4,
    '#FFFFFF'
  );
  ctx.restore();
}

function drawChibiStudent(ctx, x, y, r, st, t, font, keyHint) {
  const isCheat = st.state === 'cheating';
  const isPeek = st.state === 'peeking';
  const isCaught = st.state === 'caught' || st.heldNow;
  const jitter = (st.shake > 0 ? Math.sin(t * 55) * 4 * st.shake : 0);
  const headDrop = isCaught ? r * 0.22 : (isCheat ? -r * 0.14 : 0);

  ctx.save();
  ctx.translate(x + jitter, y);

  // 被玩家「死亡凝视」按住时的绿色聚光锁定束 + 没收进度环
  if (st.heldNow) {
    const beamGrad = ctx.createLinearGradient(0, -r * 2.4, 0, r * 0.8);
    beamGrad.addColorStop(0, 'rgba(74, 222, 128, 0.06)');
    beamGrad.addColorStop(1, 'rgba(74, 222, 128, 0.34)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 2.4);
    ctx.lineTo(r * 0.7, -r * 2.4);
    ctx.lineTo(r * 1.15, r * 0.9);
    ctx.lineTo(-r * 1.15, r * 0.9);
    ctx.closePath();
    ctx.fill();
  }

  // 作弊时的脚底警示红光圈
  if (isCheat && !st.heldNow) {
    const p = 1 + Math.sin(t * 16) * 0.08;
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.72, r * 1.05 * p, r * 0.36 * p, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 校服肩膀身体
  const shirtColor = st.style === 0 ? '#2563EB' : st.style === 1 ? '#0F766E' : '#DB2777';
  roundRectPath(ctx, -r * 0.62, r * 0.02, r * 1.24, r * 0.86, r * 0.42);
  ctx.fillStyle = shirtColor;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 白色校服领口
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(-r * 0.24, r * 0.02);
  ctx.lineTo(0, r * 0.26);
  ctx.lineTo(r * 0.24, r * 0.02);
  ctx.closePath();
  ctx.fill();

  // Q 版头部（带发丝、脸蛋红晕、动态表情）
  ctx.save();
  ctx.translate(0, -r * 0.34 + headDrop);

  // 双马尾后层
  if (st.style === 2) {
    ctx.fillStyle = '#451A03';
    ctx.beginPath();
    ctx.arc(-r * 0.62, r * 0.06, r * 0.26, 0, Math.PI * 2);
    ctx.arc(r * 0.62, r * 0.06, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 脸庞
  const faceGrad = ctx.createRadialGradient(-r * 0.15, -r * 0.15, r * 0.1, 0, 0, r * 0.58);
  faceGrad.addColorStop(0, '#FFF5E4');
  faceGrad.addColorStop(1, '#FCD9B6');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // 腮红
  ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, r * 0.12, r * 0.11, r * 0.065, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.3, r * 0.12, r * 0.11, r * 0.065, 0, 0, Math.PI * 2);
  ctx.fill();

  // 发型（3 人各异，清晰露出眉毛与眼神）
  ctx.fillStyle = st.style === 0 ? '#1E293B' : st.style === 1 ? '#292524' : '#451A03';
  ctx.beginPath();
  ctx.arc(0, -r * 0.14, r * 0.56, Math.PI * 1.05, Math.PI * 1.95);
  if (st.style === 1) {
    // 刺猬头尖刺
    ctx.lineTo(r * 0.42, -r * 0.78);
    ctx.lineTo(r * 0.16, -r * 0.62);
    ctx.lineTo(0, -r * 0.86);
    ctx.lineTo(-r * 0.18, -r * 0.62);
    ctx.lineTo(-r * 0.44, -r * 0.78);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 4 种实时微表情眼睛 + 嘴巴
  if (isCaught) {
    // 吓傻 O_O + 大汗珠
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-r * 0.2, 0, r * 0.12, 0, Math.PI * 2);
    ctx.arc(r * 0.2, 0, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-r * 0.2, 0, r * 0.045, 0, Math.PI * 2);
    ctx.arc(r * 0.2, 0, r * 0.045, 0, Math.PI * 2);
    ctx.fill();
    // 惊恐波浪嘴
    ctx.beginPath();
    ctx.arc(0, r * 0.24, r * 0.09, 0, Math.PI * 2);
    ctx.stroke();
    // 蓝色冷汗滴
    ctx.fillStyle = '#38BDF8';
    const swY = -r * 0.1 + ((st.sweatPhase * 6) % 10);
    ctx.beginPath();
    ctx.arc(r * 0.44, swY, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (isCheat || isPeek) {
    // 贼眉鼠眼左右偷瞄
    const lookX = Math.sin(t * 9) * r * 0.06;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(-r * 0.2 + lookX, 0, r * 0.075, 0, Math.PI * 2);
    ctx.arc(r * 0.2 + lookX, 0, r * 0.075, 0, Math.PI * 2);
    ctx.fill();
    // 挑眉
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, -r * 0.14);
    ctx.lineTo(-r * 0.08, -r * 0.18);
    ctx.moveTo(r * 0.08, -r * 0.18);
    ctx.lineTo(r * 0.32, -r * 0.14);
    ctx.stroke();
    // 坏笑弯嘴
    ctx.beginPath();
    ctx.arc(0, r * 0.18, r * 0.12, 0.15, Math.PI - 0.15);
    ctx.stroke();
  } else {
    // 乖巧弯弯笑眼写卷子
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-r * 0.2, 0.02 * r, r * 0.09, Math.PI + 0.3, -0.3);
    ctx.moveTo(r * 0.11, 0.02 * r);
    ctx.arc(r * 0.2, 0.02 * r, r * 0.09, Math.PI + 0.3, -0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, r * 0.2, r * 0.07, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  // 学霸妹的圆框眼镜
  if (st.style === 0) {
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-r * 0.2, 0, r * 0.15, 0, Math.PI * 2);
    ctx.arc(r * 0.2, 0, r * 0.15, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore(); // 结束头部

  // 实木课桌 + 桌面考卷（挡在学生胸前）
  const deskW = r * 1.95;
  const deskH = r * 0.72;
  const deskGrad = ctx.createLinearGradient(0, r * 0.32, 0, r * 0.32 + deskH);
  deskGrad.addColorStop(0, '#D97706');
  deskGrad.addColorStop(1, '#92400E');
  roundRectPath(ctx, -deskW / 2, r * 0.32, deskW, deskH, 10);
  ctx.fillStyle = deskGrad;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // 白色考卷 + 答题字迹线条
  roundRectPath(ctx, -r * 0.52, r * 0.44, r * 1.04, r * 0.46, 4);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();
  ctx.strokeStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(-r * 0.36, r * 0.58);
  ctx.lineTo(r * 0.32, r * 0.58);
  ctx.moveTo(-r * 0.36, r * 0.72);
  ctx.lineTo(r * 0.18, r * 0.72);
  ctx.stroke();

  // 举起的小抄纸条（错开脸颊，完全露出坏笑表情！）
  if (isCheat) {
    const wave = Math.sin(t * 14) * 0.16;
    ctx.save();
    ctx.translate(r * 0.74, -r * 0.48);
    ctx.rotate(wave);
    roundRectPath(ctx, -r * 0.34, -r * 0.24, r * 0.68, r * 0.48, 8);
    ctx.fillStyle = '#FEF08A';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = st.heldNow ? '#16A34A' : '#DC2626';
    ctx.stroke();
    ctx.fillStyle = '#B91C1C';
    ctx.font = '900 ' + Math.round(r * 0.26) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('小抄', 0, 1);
    ctx.restore();
  } else if (isPeek) {
    ctx.font = '900 ' + Math.round(r * 0.42) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawInkText(ctx, '!', 0, -r * 1.12, '#FACC15');
  }

  // 盯死没收进度条（只在作弊/按住时显示，平时零文字杂讯）
  if (isCheat || st.heldNow) {
    const barW = r * 1.35;
    roundRectPath(ctx, -barW / 2, r * 1.14, barW, 14, 7);
    ctx.fillStyle = 'rgba(20, 16, 14, 0.85)';
    ctx.fill();
    if (st.cheatProgress > 0.02) {
      roundRectPath(ctx, -barW / 2 + 2, r * 1.14 + 2, (barW - 4) * clamp(st.cheatProgress, 0, 1), 10, 5);
      ctx.fillStyle = '#4ADE80';
      ctx.fill();
    }
    ctx.font = '900 ' + Math.round(r * 0.24) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawInkText(
      ctx,
      st.heldNow ? '盯死中!' : (keyHint ? '按住 [' + keyHint + ']' : '按住抓包!'),
      0,
      r * 1.46,
      st.heldNow ? '#86EFAC' : '#FEF08A'
    );
  }

  ctx.restore();
}

// ============================================================================
// 结算定责单（保留优化后的宽松按钮高度与清晰层级）
// ============================================================================
function drawOutcomeCard(ctx, rx, ry, rw, rh, state, font) {
  ctx.save();
  ctx.fillStyle = 'rgba(14, 12, 10, 0.84)';
  ctx.fillRect(rx, ry, rw, rh);
  const isPortrait = rh >= rw * 1.3;
  const cw = Math.min(rw * 0.88, isPortrait ? 600 : 540);
  const ch = isPortrait ? Math.min(rh * 0.62, 820) : Math.min(rh * 0.9, 440);
  const cx = rx + (rw - cw) / 2;
  const cy = ry + (rh - ch) / 2;
  const pad = isPortrait ? 28 : 20;

  roundRectPath(ctx, cx, cy, cw, ch, 24);
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();

  const isWin = state.phase === 'victory';
  const hdrH = isPortrait ? Math.round(ch * 0.165) : Math.round(ch * 0.185);
  topRoundRectPath(ctx, cx, cy, cw, hdrH, 24);
  ctx.fillStyle = isWin ? '#16A34A' : '#D62828';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy + hdrH);
  ctx.lineTo(cx + cw, cy + hdrH);
  ctx.stroke();

  ctx.fillStyle = PAPER;
  ctx.font = '900 ' + Math.round(cw * 0.066) + 'px ' + font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(isWin ? '撑满 15 秒！光速甩锅' : '翻车追责书', cx + pad, cy + hdrH * 0.4);
  ctx.fillStyle = isWin ? '#DCFCE7' : '#FEE2E2';
  ctx.font = '700 ' + Math.round(cw * 0.035) + 'px ' + font;
  ctx.fillText(
    SCENARIO_META[state.scenario].shortTitle + ' · ' + (isWin ? '第 ' + state.chain + ' 棒成功' : '编号 ' + state.ticketSerial),
    cx + pad,
    cy + hdrH * 0.76
  );

  const badgeW = isPortrait ? 104 : 88;
  roundRectPath(ctx, cx + cw - pad - badgeW, cy + hdrH * 0.21, badgeW, hdrH * 0.58, 12);
  ctx.fillStyle = isWin ? '#15803D' : '#991B1B';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = PAPER;
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.font = '900 ' + Math.round(cw * 0.05) + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.fillText(isWin ? '脱身' : state.liabilityGrade, cx + cw - pad - badgeW / 2, cy + hdrH * 0.51);

  const btn1H = isPortrait ? 84 : 50;
  const btn2H = isPortrait ? 72 : 44;
  const rowGap = isPortrait ? 18 : 12;
  const colGap = isPortrait ? 16 : 12;
  const metGap = isPortrait ? 24 : 14;
  const metH = isPortrait ? 86 : 62;

  const btn2Y = cy + ch - pad - btn2H;
  const btn1Y = btn2Y - rowGap - btn1H;
  const metY = btn1Y - metGap - metH;

  const bodyY = cy + hdrH + (isPortrait ? 34 : 24);
  ctx.fillStyle = INK;
  ctx.textAlign = 'left';
  ctx.font = '900 ' + Math.round(cw * 0.052) + 'px ' + font;
  if (isWin && state.relayResult) {
    ctx.fillText('烂摊子已打包，快甩给下家：', cx + pad, bodyY);
    const codeBoxH = isPortrait ? 68 : 50;
    roundRectPath(ctx, cx + pad, bodyY + 24, cw - pad * 2, codeBoxH, 14);
    ctx.fillStyle = '#FEF3C7';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#92400E';
    ctx.font = '900 ' + Math.round(cw * 0.04) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.fillText(state.relayResult.summary + '  ' + state.relayResult.code, cx + cw / 2, bodyY + 24 + codeBoxH / 2);
    if (state.copyTip) {
      ctx.fillStyle = '#15803D';
      ctx.font = '800 ' + Math.round(cw * 0.034) + 'px ' + font;
      ctx.fillText(state.copyTip, cx + cw / 2, Math.min(metY - 18, bodyY + 24 + codeBoxH + 24));
    }
  } else {
    ctx.fillText(state.failHeadline || '替班翻车！现场失控', cx + pad, bodyY);
    ctx.fillStyle = '#44403C';
    ctx.font = '700 ' + Math.round(cw * 0.038) + 'px ' + font;
    const text = state.failVerdict || '';
    const maxW = cw - pad * 2;
    const lineStep = Math.round(cw * 0.06);
    let line = '';
    let ly = bodyY + (isPortrait ? 42 : 32);
    for (let i = 0; i < text.length; i++) {
      const test = line + text[i];
      if (ctx.measureText(test).width > maxW) {
        if (ly <= metY - 16) ctx.fillText(line, cx + pad, ly);
        line = text[i];
        ly += lineStep;
      } else {
        line = test;
      }
    }
    if (line && ly <= metY - 16) ctx.fillText(line, cx + pad, ly);
  }

  const innerW = cw - pad * 2;
  roundRectPath(ctx, cx + pad, metY, innerW, metH, 14);
  ctx.fillStyle = '#EDE6D6';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  const cols = [
    { k: '撑住时长', v: state.elapsed.toFixed(1) + 's' },
    { k: '化解危机', v: state.crisesResolved + '次' },
    { k: '接力棒次', v: '第' + state.chain + '棒' },
  ];
  for (let i = 0; i < 3; i++) {
    const mx = cx + pad + (innerW / 3) * i + innerW / 6;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#78716C';
    ctx.font = '700 ' + Math.round(cw * 0.032) + 'px ' + font;
    ctx.fillText(cols[i].k, mx, metY + metH * 0.32);
    ctx.fillStyle = INK;
    ctx.font = '900 ' + Math.round(cw * 0.048) + 'px ' + font;
    ctx.fillText(cols[i].v, mx, metY + metH * 0.72);
  }

  const halfBtnW = (innerW - colGap) / 2;
  const btn1 = { x: cx + pad, y: btn1Y, w: innerW, h: btn1H };
  const btn2 = { x: cx + pad, y: btn2Y, w: halfBtnW, h: btn2H };
  const btn3 = { x: cx + pad + halfBtnW + colGap, y: btn2Y, w: halfBtnW, h: btn2H };

  roundRectPath(ctx, btn1.x, btn1.y, btn1.w, btn1.h, 16);
  ctx.fillStyle = isWin ? '#D62828' : INK;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = PAPER;
  ctx.font = '900 ' + Math.round(cw * 0.046) + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isWin ? '复制接力令甩给朋友' : '不服！再撑 15 秒', btn1.x + btn1.w / 2, btn1.y + btn1.h / 2);

  roundRectPath(ctx, btn2.x, btn2.y, btn2.w, btn2.h, 14);
  ctx.fillStyle = '#FACC15';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = '900 ' + Math.round(cw * 0.038) + 'px ' + font;
  ctx.fillText(isWin ? '试玩这份残局' : '换个现场', btn2.x + btn2.w / 2, btn2.y + btn2.h / 2);

  roundRectPath(ctx, btn3.x, btn3.y, btn3.w, btn3.h, 14);
  ctx.fillStyle = '#EDE6D6';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.fillText(isWin ? '再抽个现场' : '重开本局', btn3.x + btn3.w / 2, btn3.y + btn3.h / 2);
  ctx.restore();

  return { btn1, btn2, btn3 };
}

export {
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
  spawnCallout,
  spawnParticles,
  spawnRing,
  stepEngine,
};
