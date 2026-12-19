/* mascot-blob.cdn.js — <mascot-blob> 独立玩偶组件（Web Component，零依赖）
 * ─────────────────────────────────────────────────────────────────────
 * 动效引擎移植自 grok-icon-study 的源码复刻（弹簧物理系统）：
 *   · 弹簧内核：spin / tx / ty / squash / blink / gaze 全部走 spring 阶梯积分
 *   · 10 种姿态：idle 写字 / happy / shy / peek / sleep / surprise /
 *               party 两跳一旋 / waking 被戳醒 / dizzy 转晕 / think 思考
 *   · 4 种特技：hop 四段递减跳 / spinBounce / spinDizzy / spinWild
 *   · 14 种环绕特效（fx()）：dots 思考 / orbit 环绕 / radar 雷达 /
 *               progress 进度环 / gather 聚合 / wave 声波 / send 发送 /
 *               receive 接收 / dock 上传 / ball 弹球（纯本体运动）/ whirl 风车 / standby 待机 /
 *               pencil 写线 / bang 警报
 *   · 眼睛：随机眨眼 / wink 单眼 / 视线跟随指针（follow-pointer）
 *   · celebrate()：party + 彩色粒子迸发（星星/圆点/胶囊，六色调色板）
 *     特效激活时本体同步联动（让位 / 跟随 / 受力 / 变暗），同 grok fx.extras
 *   · idle-cycle：待机数秒后自动随机换姿态（宿主主动设置的姿态优先）
 *
 * 用法（任何页面）：
 *   <script src="mascot-blob.cdn.js"></script>
 *   <mascot-blob size="176" mood="idle" bubble="你好呀~"
 *                draggable follow-pointer idle-cycle></mascot-blob>
 * 属性：size / mood / bubble / ink（线条颜色）/ mode=docked|float（float = 可拖拽浮标）/
 *       draggable / clickable（不拖拽也能点）/ follow-pointer / idle-cycle /
 *       body-scale（特效激活时本体缩放，默认 0.30）
 * 方法：el.setMood(name[, bubble][, duration]) / el.say(text) / el.fx(name) /
 *       el.stopFx() / el.playTrick(kind) / el.celebrate({bubble}) / el.poke() /
 *       el.think(texts) / el.stopThink() / el.spark(count, speed)
 * 事件：mascot-poke / mascot-drag-end（bubbles + composed）
 */
(function (global) {
  'use strict';

  /* ════════ 1. 数学工具（移植自 grok math.js） ════════ */
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const rand = (a, b) => a + Math.random() * (b - a);
  const K2 = (n) => (n < 0.5 ? 4 * n * n * n : 1 - Math.pow(-2 * n + 2, 3) / 2); // easeInOut
  const Rc = (n) => 1 - Math.pow(1 - n, 3);                                      // easeOutCubic
  const y1e = (n) => 1 + 2.70158 * Math.pow(n - 1, 3) + 1.70158 * Math.pow(n - 1, 2); // back-out
  const spring = (x) => ({ x, v: 0, t: x });
  const DT = 1 / 120;                                   // grok 的固定积分子步长
  /* 半隐式欧拉。刚性弹簧（如眨眼 [26, 1]）若用整帧 dt 积分，帧率一低就会发散
     （随后被下面的 isFinite 守卫重置成瞬移），所以同 grok：每帧切成不超过 DT 的子步 */
  const stepSpring = (s, freq, damp, dt) => {
    const n = Math.max(1, Math.ceil(dt / DT)), h = dt / n;
    for (let i = 0; i < n; i++) {
      s.v += (-2 * damp * freq * s.v - freq * freq * (s.x - s.t)) * h;
      s.x += s.v * h;
    }
    if (!Number.isFinite(s.x) || !Number.isFinite(s.v)) { s.x = s.t; s.v = 0; }
  };
  /* 弹簧参数 [频率, 阻尼比]，数值原样取自 grok tables.js 的 SPRINGS（阻尼比 0.55~1，近临界阻尼） */
  const SPRING_F = {
    spin: [5, 0.9], x: [3.5, 1], y: [4, 1], sq: [10, 0.8],
    blink: [26, 1], eye: [9, 0.85], gaze: [13, 1], ov: [14, 1],
  };

  /* ════════ 2. 坐标与常量 ════════ */
  const C = 100;            // 200×200 视野中心
  const BODY_R = 62;        // 玩偶身体可视半径
  const DOT_R = 12, DOT_GAP = 34, POP0 = 0.84, POP1 = 0.22;
  const SEND_MS = 1500, RECV_MS = 1700, PENCIL_MS = 2500, BANG_MS = 2200;
  const PALETTE = ['#f9705c', '#5b95f0', '#3fbe86', '#f5b13f', '#9a72ee', '#35c3bd'];
  const STAR_COLOR = '#f4c34e';
  const STAR = (() => {
    const n = [];
    for (let e = 0; e < 10; e++) {
      const t = -Math.PI / 2 + (e * Math.PI) / 5;
      const s = e % 2 === 0 ? 1 : 0.42;
      n.push(`${(Math.cos(t) * s).toFixed(3)} ${(Math.sin(t) * s).toFixed(3)}`);
    }
    return 'M' + n.join('L') + 'Z';
  })();
  const FX_SET = ['dots', 'orbit', 'radar', 'progress', 'gather', 'wave', 'send', 'receive',
    'dock', 'ball', 'whirl', 'standby', 'pencil', 'bang'];
  /* 特效激活时 viewBox 外扩倍数（grok OVERLAY_ZOOM 原值） */
  const OVERLAY_ZOOM = {
    dots: 1.5, orbit: 1.14, radar: 1.14, progress: 1.32, gather: 1.15,
    wave: 1.42, send: 1.12, receive: 1.12, dock: 1.3, ball: 1.22,
    whirl: 1.45, pencil: 1.18, bang: 1.28, standby: 1.75,
  };
  /* 周期性自动开关的特效（grok CYCLE） */
  const CYCLE_ON = { progress: 2500, gather: 2000 };
  const CYCLE_OFF = 1500;
  /* 持续型特效（直到 stopFx）；其余为一次演出后自动收尾 */
  const SUSTAIN = new Set(['dots', 'orbit', 'radar', 'wave', 'whirl', 'standby', 'progress', 'gather', 'ball']);
  const ONCE_MS = { send: 1600, receive: 1900, dock: 2900, pencil: 2800, bang: 2300 };
  /* overlay 激活时本体的相对半径（grok RADIUS / 19；1 = 基准 BODY_BASE 倍） */
  const BODY_REL = {
    dots: 22 / 19, orbit: 1, radar: 1, progress: 1, gather: 1, wave: 16 / 19,
    send: 20 / 19, receive: 20 / 19, dock: 20 / 19, ball: 18 / 19, whirl: 15 / 19,
    pencil: 17 / 19, bang: 13 / 19, standby: 13 / 19,
  };
  const BODY_BASE = 0.30;   // overlay 激活时本体缩到的比例（grok 原值约 0.166；0.30 能露出 dots / pencil 且玩偶仍可辨认）
  const LEN = 0.55;         // grok 长度 → 本组件 200 坐标系的换算
  /* ball 弹球（grok "bouncing"：起始落差 40 / 弹高 52 / 周期 0.62s） */
  const BALL_H0 = 40 * LEN, BALL_H = 52 * LEN, BALL_T = 0.62, BALL_SQ = 0.24;

  /* 手位姿态表：写笔记 / 张开 / 举起 / 摊平 */
  const HANDS = {
    write: { L: [66, 152], R: [136, 150] },
    open:  { L: [54, 140], R: [148, 138] },
    up:    { L: [58, 120], R: [144, 118] },
    rest:  { L: [62, 158], R: [142, 156] },
  };

  /* ════════ 3. 姿态引擎（移植改写自 grok pose.js） ════════
   * 返回 { spin, tx, ty, squash, lid, eyeBoost, hands, lean } */
  function computePose(state, ds, mt, out) {
    let spin = 0, tx = 0, ty = 0, squash = 1, lid = 1, eyeBoost = 1;
    let hands = 'write', lean = -3;
    out.gaze = null;                       // 只有 think 会指定视线，其余跟随指针/随机
    switch (state) {
      case 'happy': {
        const Et = Math.sin(mt * 2.4);
        spin = Math.sin(mt * 1.2) * 3;
        tx = Math.sin(mt * 1.1) * 2.5;
        ty = -Math.abs(Et) * 6;
        squash = 1 + Et * 0.02;
        eyeBoost = 1.05;
        hands = 'open'; lean = 0;
        break;
      }
      case 'shy':
        spin = Math.sin(mt * 12.5) * 6;   // 摇头
        tx = Math.sin(mt * 0.25) * -3;
        ty = 2 + Math.sin(mt * 0.45) * 1.2;
        lid = 0.85;
        break;
      case 'peek':
        ty = 4 - 12 * (0.5 + 0.5 * Math.sin(mt * 3.2));
        squash = 1 + Math.sin(mt * 3.2) * 0.018;
        eyeBoost = 1.06;
        hands = 'open'; lean = 0;
        break;
      case 'sleep':
        spin = Math.sin(mt * 0.5) * 2 - 2;
        ty = 3 + Math.sin(mt * 0.85) * 2;
        squash = 1 + Math.sin(mt * 0.85) * 0.02;
        lid = 0.08;
        hands = 'rest'; lean = 2;
        break;
      case 'surprise': {
        const Et = Math.min(ds / 1.2, 1);
        ty = -6 * (1 - Et);
        squash = ds < 0.2 ? 1.08 : 1;
        eyeBoost = 1.15 - Et * 0.08;
        spin = Math.sin(mt * 11) * 1.5 * (1 - Et);
        hands = 'up'; lean = 0;
        break;
      }
      case 'party': {
        /* 两跳一旋（对齐原 mo-party 关键帧节奏，1.15s） */
        const p = clamp(ds / 1.15, 0, 1.4);
        let y = 0, sx = 1, sy = 1, rot = 0;
        if (p < 0.14) { const k = p / 0.14; sy = 1 + 0.1 * k; sx = 1 - 0.08 * k; }
        else if (p < 0.38) { const k = (p - 0.14) / 0.24; y = -46 * Math.sin(k * Math.PI); sy = 1.1 - 0.16 * Math.sin(k * Math.PI); rot = -4 * Math.sin(k * Math.PI); }
        else if (p < 0.52) { const k = (p - 0.38) / 0.14; sy = 1.06 - 0.06 * k; sx = 1 + 0.04 * k; }
        else if (p < 0.74) { const k = (p - 0.52) / 0.22; y = -58 * Math.sin(k * Math.PI); sy = 1.12 - 0.2 * Math.sin(k * Math.PI); }
        else if (p < 0.88) { const k = (p - 0.74) / 0.14; sy = 1.12 - 0.28 * k; sx = 1 + 0.1 * k; rot = 3 * k; }
        else if (p < 1) { const k = (p - 0.88) / 0.12; sy = 0.84 + 0.16 * k; sx = 1.1 - 0.1 * k; rot = 3 * (1 - k); }
        ty = y; squash = sy; out.sxExtra = sx; spin = rot;
        eyeBoost = 1.08;
        hands = 'up'; lean = 0;
        break;
      }
      case 'waking': {
        /* 被戳醒：闭眼压低 → 猛睁眼弹起 → 回稳（1.6s 后自动回 idle） */
        if (ds < 0.5) { lid = 0.08; ty = 6; }
        else if (ds < 1.2) {
          const k = (ds - 0.5) / 0.7;
          lid = clamp(k * 2.4, 0.08, 1);
          ty = -6 * Math.sin(k * Math.PI);
          squash = 1 + 0.06 * Math.sin(k * Math.PI);
          eyeBoost = 1.12;
          if (!out.wakeBurst && ds > 0.55) { out.wakeBurst = true; }
        } else {
          const k = clamp((ds - 1.2) / 0.8, 0, 1);
          spin = Math.sin(k * Math.PI * 3) * 6 * (1 - k);
          ty = Math.sin(mt * 0.9) * 2;
        }
        hands = 'up'; lean = 0;
        break;
      }
      case 'think': {
        /* 思考：半睁眼、视线偏上、轻微左右摇（配合 dots 思考点 + 气泡轮播） */
        spin = Math.sin(mt * 0.9) * 1.2;
        tx = Math.sin(mt * 0.7) * 1.2;
        ty = -1.5 + Math.sin(mt * 1.5) * 1;
        squash = 1 + Math.sin(mt * 1.5) * 0.01;
        lid = 0.55;
        out.gaze = { x: -0.35, y: -0.6 };
        hands = 'rest'; lean = 2;
        break;
      }
      case 'dizzy': {
        /* 转晕：大幅摇晃 + 半睁眼 + 偶发自旋 */
        spin = Math.sin(mt * 0.8) * 10;
        tx = Math.sin(mt * 1.6) * 3;
        ty = Math.sin(mt * 0.5) * 3;
        lid = 0.55;
        if (mt >= out.impulseAt) { out.spinKick = 22; out.impulseAt = mt + rand(2.6, 4.2); }
        hands = 'rest'; lean = 4;
        break;
      }
      default: {
        /* idle：多频漂移（grok idle 同款频段）+ 呼吸 */
        spin = Math.sin(mt * 0.5) * 1.5 + Math.sin(mt * 0.17) * 0.6;
        tx = Math.sin(mt * 0.27) * 1;
        ty = Math.sin(mt * 0.85) * 1.2;
        squash = 1 + Math.sin(mt * 2.4) * 0.012;
        break;
      }
    }
    out.spin = spin; out.tx = tx; out.ty = ty; out.squash = squash;
    out.lid = lid; out.eyeBoost = eyeBoost; out.hands = hands; out.lean = lean;
  }

  /* ════════ 4. 特技系统（移植自 grok tricks.js） ════════ */
  const HOP_SEGS = [{ h: 34, d: 0.5 }, { h: 20, d: 0.382 }, { h: 10, d: 0.27 }, { h: 4, d: 0.177 }];
  const HOP_DUR = HOP_SEGS.reduce((s, x) => s + x.d, 0);
  function hopY(t0, now) {
    if (t0 < 0) return 0;
    const Et = (now - t0) / 1000;
    if (Et >= HOP_DUR) return -1;                    // 结束标记
    let acc = 0;
    for (const seg of HOP_SEGS) {
      if (Et < acc + seg.d) {
        const bn = (Et - acc) / seg.d;
        return -4 * seg.h * bn * (1 - bn);
      }
      acc += seg.d;
    }
    return 0;
  }
  function startTrick(kind) {
    const dir = Math.random() < 0.5 ? -1 : 1;
    const turns = kind === 'spinDizzy' ? Math.round(rand(3, 4)) : kind === 'spinWild' ? 9 : 1;
    return { kind, t0: performance.now(), dir, turns };
  }
  /* 返回 { turn, hop, done }；done = 已播完，由调用方清掉 this._trick */
  function evalTrick(trick, now, out) {
    const empty = { turn: null, hop: 0, done: true };
    if (!trick) return empty;
    const Et = (now - trick.t0) / 1000;
    const { kind, dir, turns } = trick;
    let turn = null, hop = 0, done = false;
    if (kind === 'hop') {
      hop = hopY(trick.t0, now);
      if (hop === -1) { done = true; hop = 0; }
    } else if (kind === 'spinBounce') {
      const D = 0.95;
      if (Et >= D) { done = true; }
      else { turn = dir * 360 * K2(clamp(Et / D, 0, 1)); hop = -18 * Math.abs(Math.sin(clamp(Et / D, 0, 1) * Math.PI)); }
    } else if (kind === 'spinDizzy') {
      const D = 1.7;
      if (Et >= D + 0.9) { done = true; }
      else if (Et < D) {
        turn = dir * 360 * turns * K2(clamp(Et / D, 0, 1));
        out.wobble = 0;
      } else {
        /* 停转后残留摇摆 */
        const k = (Et - D) / 0.9;
        turn = dir * 360 * turns;
        out.wobble = Math.sin(k * Math.PI * 4) * 8 * (1 - k);
        if (!out.dizzyBurst) { out.dizzyBurst = true; }
      }
    } else if (kind === 'spinWild') {
      const D = 2.1;
      if (Et >= D) { done = true; }
      else {
        const k = clamp(Et / D, 0, 1);
        turn = dir * 360 * turns * (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
        out.squashKick = 1 + 0.05 * Math.sin(k * Math.PI * 6);
      }
    }
    return { turn, hop, done };
  }

  /* ════════ 5. SVG 工具 ════════ */
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function smoothLine(pts) {
    const N = pts.length;
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    if (N === 2) return d + `L${pts[1][0].toFixed(1)} ${pts[1][1].toFixed(1)}`;
    for (let i = 0; i < N - 1; i++) {
      const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, N - 1)];
      d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  }
  /* 简化 wave 驱动（grok 同款三频叠加） */
  const waveOf = (now) => 0.42 + 0.29 * Math.sin(now * 0.0021) * Math.sin(now * 0.0034) + 0.29 * Math.sin(now * 0.0013 + 1.7);
  /* pencil 姿态（grok pencilPose 同节奏，长度 ×LEN）：铅笔图形与本体联动共用同一组位移 */
  function pencilPose(now, stateAt) {
    const Pt = now - stateAt;
    const ph = (((Pt / PENCIL_MS) % 1) + 1) % 1;
    if (ph < 0.68) {
      const k = ph / 0.68, s = k * k * (3 - 2 * k);
      const env = clamp(k / 0.08, 0, 1) * clamp((1 - k) / 0.08, 0, 1);
      return { x: (-54 + 118 * s) * LEN, y: 26 * LEN, wig: Math.sin(k * 24) * 3.2 * LEN * env,
        rot: 17 + Math.sin(Pt * 0.0006) * 1, lift: false };
    }
    const k = K2((ph - 0.68) / 0.32);
    return { x: (64 - 118 * k) * LEN, y: (26 - 20 * Math.sin(k * Math.PI)) * LEN, wig: 0,
      rot: 17 - 2 * Math.sin(k * Math.PI) + Math.sin(Pt * 0.0006) * 1, lift: true };
  }

  /* ════════ 6. FX 特效层（移植改写自 grok fx.js OverlayLayer） ════════ */
  class FxLayer {
    constructor(ink) {
      this.back = el('g', { 'aria-hidden': 'true' });
      this.front = el('g', { 'aria-hidden': 'true' });
      this.dots = [0, 1, 2, 3].map(() => el('circle', { cx: 0, cy: 0, r: 0, style: `fill:${ink};display:none` }));
      this.rings = [0, 1, 2, 3, 4, 5, 6].map(() => el('circle', { cx: 0, cy: 0, r: 0, fill: 'none', style: `display:none;stroke:${ink}` }));
      this.parts = [0, 1, 2, 3, 4, 5, 6].map(() => el('circle', { cx: 0, cy: 0, r: 0, style: `fill:${ink};display:none` }));
      /* 铅笔（pencil）与感叹号（bang）字形 */
      this.glyphs = [0, 1, 2].map(() => el('path', { style: 'display:none' }));
      this.ink = [];
      this.recvDir = -0.7; this.recvTick = -1;
      this.overlayAt = 0;
    }
    attach(svg, charGroup) {
      svg.appendChild(this.back);
      this.dots.forEach((n) => svg.appendChild(n));
      this.rings.forEach((n) => svg.appendChild(n));
      this.parts.forEach((n) => svg.appendChild(n));
      this.glyphs.forEach((n) => svg.appendChild(n));
      svg.appendChild(charGroup);
      svg.appendChild(this.front);
    }
    hideAll() {
      for (const n of [...this.dots, ...this.rings, ...this.parts, ...this.glyphs]) n.style.display = 'none';
    }
    amount(name, cur, prev, yl, mix) {
      if (name === cur) return yl * mix;
      if (name === prev) return yl * (1 - mix);
      return 0;
    }
    /* dots 点位包络（grok dotsPulse）：lift = 弹起高度（已按 LEN 换算），pop = 半径倍率，tone = 明暗。
       两颗思考点和本体联动（主循环）共用，保证一起起伏 */
    dotsPulse(now, slot) {
      const Dt = ((((now - this.overlayAt) / 1400 + 0.119) % 1) + 1) % 1;
      let Mp = Math.abs(Dt - slot / 3);
      Mp = Math.min(Mp, 1 - Mp);
      const Lt = REDUCE ? 1 : Math.exp(-(Mp * Mp) / (2 * 0.15 * 0.15));
      return {
        lift: REDUCE ? 0 : Lt * 9 * LEN,
        pop: 1 + (REDUCE ? 0 : POP0 + POP1 * Lt - 1),
        tone: 1 - (REDUCE ? 0 : 0.5 * (1 - Lt)),
      };
    }
    /* ── dots 思考：两颗点此起彼伏 ── */
    paintDots(a, now) {
      const xs = [C - DOT_GAP, C + DOT_GAP];
      for (let i = 0; i < 2; i++) {
        const d = this.dots[i];
        const lt = clamp((a - i * 0.12) / (1 - i * 0.12), 0, 1);
        if (lt <= 0.004) { d.style.display = 'none'; continue; }
        const en = Rc(lt), back = y1e(lt);
        const pulse = this.dotsPulse(now, i === 0 ? 0 : 2);
        d.style.display = '';
        d.setAttribute('cx', (C + (xs[i] - C) * back).toFixed(1));
        d.setAttribute('cy', (C - pulse.lift).toFixed(1));
        d.setAttribute('r', Math.max(DOT_R * en * pulse.pop, 0.3).toFixed(2));
        d.setAttribute('opacity', (en * pulse.tone).toFixed(3));
      }
    }
    /* ── orbit 环绕：5 颗点椭圆轨道 ── */
    paintOrbit(a, now) {
      const mt = Rc(a), R0 = 30 * y1e(a), rr = 7;
      for (let i = 0; i < 5; i++) {
        const p = this.parts[i];
        const th = now * 0.0017 + (i * Math.PI * 2) / 5;
        const cz = Math.cos(th);
        const depth = 0.5 + 0.5 * clamp(cz, 0, 1);
        p.style.display = '';
        p.setAttribute('cx', (C + R0 * Math.sin(th)).toFixed(1));
        p.setAttribute('cy', (C - R0 * 0.42 * cz).toFixed(1));
        p.setAttribute('r', Math.max(rr * depth * mt, 0.3).toFixed(2));
        p.setAttribute('opacity', (clamp((cz + 0.4) / 0.6, 0.18, 1) * mt).toFixed(3));
      }
    }
    /* ── radar 雷达：3 圈扩散 ── */
    paintRadar(a, now) {
      const mt = Rc(a);
      for (let i = 0; i < 3; i++) {
        const r = this.rings[i];
        const t = (now / 1300 + i / 3) % 1;
        r.style.display = '';
        r.setAttribute('cx', C); r.setAttribute('cy', C);
        r.setAttribute('r', (14 + (66 - 14) * t).toFixed(1));
        r.setAttribute('stroke-width', (2.4 * (1 - t * 0.55)).toFixed(2));
        r.setAttribute('opacity', (mt * (1 - t) * 0.9).toFixed(3));
      }
    }
    /* ── progress 进度环 ── */
    paintProgress(a, now, cyc) {
      const mt = Rc(a), back = y1e(a), R0 = 34;
      const yn = clamp(cyc / 0.85, 0, 1);
      const track = this.rings[3], arc = this.rings[4];
      track.style.display = '';
      track.setAttribute('cx', C); track.setAttribute('cy', C);
      track.setAttribute('r', (R0 * back).toFixed(1));
      track.setAttribute('stroke-width', '3.4');
      track.setAttribute('opacity', (mt * 0.16).toFixed(3));
      const len = 2 * Math.PI * R0 * back;
      arc.style.display = '';
      arc.setAttribute('cx', C); arc.setAttribute('cy', C);
      arc.setAttribute('r', R0.toFixed(1));
      arc.setAttribute('stroke-width', '3.4');
      arc.setAttribute('stroke-dasharray', len.toFixed(1));
      arc.setAttribute('stroke-dashoffset', (len * (1 - yn)).toFixed(1));
      arc.setAttribute('transform', `rotate(-90 ${C} ${C})`);
      arc.setAttribute('opacity', mt.toFixed(3));
    }
    /* ── gather 聚合：5 颗星尘螺旋汇入 ── */
    paintGather(a, now, cyc) {
      const mt = Rc(a), D = CYCLE_ON.gather;
      for (let i = 0; i < 5; i++) {
        const p = this.parts[i];
        const t = clamp(((cyc * D) / 1000 - i * 0.09) / 0.62, 0, 1);
        if (t >= 1) { p.style.display = 'none'; continue; }
        const en = 1 - Math.pow(1 - t, 3);
        const th = i * 2.4 + t * 2.2;
        const r0 = 53 * (1 - en);
        p.style.display = '';
        p.setAttribute('cx', (C + r0 * Math.cos(th)).toFixed(1));
        p.setAttribute('cy', (C + r0 * Math.sin(th) * 0.8).toFixed(1));
        p.setAttribute('r', (5 * (0.5 + 0.5 * en) * mt).toFixed(2));
        p.setAttribute('opacity', (mt * clamp(t * 5, 0, 1) * (1 - en * 0.25)).toFixed(3));
      }
    }
    /* ── wave 声波：4 根音柱起伏 ── */
    paintWave(a, now) {
      const offs = [-2, -1, 1, 2], gap = 24;
      for (let i = 0; i < 4; i++) {
        const d = this.dots[i];
        const k = offs[i];
        const lt = clamp((a - Math.abs(k) * 0.1) / (1 - Math.abs(k) * 0.1), 0, 1);
        if (lt <= 0.004) { d.style.display = 'none'; continue; }
        const back = y1e(lt);
        const en = waveOf(now) * (0.55 + 0.45 * Math.sin(now * 0.012 - Math.abs(k) * 1.05));
        const h = (4 + 6 * clamp(en, 0.08, 1)) * Rc(lt);
        const dy = 4 * clamp(en, 0, 1) * lt;
        d.style.display = '';
        d.setAttribute('cx', (C + k * gap * back).toFixed(1));
        d.setAttribute('cy', (C - dy).toFixed(1));
        d.setAttribute('r', h.toFixed(2));
        d.setAttribute('opacity', lt.toFixed(3));
      }
    }
    /* ── send 发送：纸飞机飞向右上 ── */
    paintSend(a, now, stateAt) {
      const mt = Rc(a);
      const t = ((((now - stateAt) / SEND_MS) % 1) + 1) % 1;
      const k = clamp((t - 0.18) / 0.55, 0, 1), kk = k * k * (0.4 + 0.6 * k);
      const dx = 0.74, dy = -0.62, dist = 60 * kk;
      const p = this.parts[5], on = k > 0 && k < 1;
      p.style.display = on ? '' : 'none';
      if (on) {
        p.setAttribute('cx', (C + dx * dist).toFixed(1));
        p.setAttribute('cy', (C + dy * dist).toFixed(1));
        p.setAttribute('r', (6 * (1 - kk * 0.55) * mt).toFixed(2));
        p.setAttribute('opacity', (mt * (1 - kk * kk)).toFixed(3));
      }
      const p2 = this.parts[6];
      const k2 = clamp((t - 0.26) / 0.55, 0, 1), kk2 = k2 * k2 * (0.4 + 0.6 * k2);
      const on2 = k > 0 && k2 > 0 && k2 < 1;
      p2.style.display = on2 ? '' : 'none';
      if (on2) {
        const d2 = 60 * kk2;
        p2.setAttribute('cx', (C + dx * d2).toFixed(1));
        p2.setAttribute('cy', (C + dy * d2).toFixed(1));
        p2.setAttribute('r', (3 * (1 - kk2 * 0.6) * mt).toFixed(2));
        p2.setAttribute('opacity', (mt * 0.3 * (1 - kk2)).toFixed(3));
      }
      const ring = this.rings[5];
      const k3 = clamp((t - 0.18) / 0.3, 0, 1), on3 = k3 > 0 && k3 < 1;
      ring.style.display = on3 ? '' : 'none';
      if (on3) {
        ring.setAttribute('cx', C); ring.setAttribute('cy', C);
        ring.setAttribute('r', (11 + 20 * Rc(k3)).toFixed(1));
        ring.setAttribute('stroke-width', (2.2 * (1 - k3)).toFixed(2));
        ring.setAttribute('opacity', (mt * (1 - k3) * 0.8).toFixed(3));
      }
    }
    /* ── receive 接收：随机方向飞入 ── */
    paintRecv(a, now, stateAt) {
      const mt = Rc(a);
      const Dt = now - stateAt, idx = Math.floor(Dt / RECV_MS);
      if (idx !== this.recvTick) { this.recvTick = idx; this.recvDir = rand(-Math.PI * 1.25, Math.PI * 0.25); }
      const t = ((((Dt / RECV_MS) % 1) + 1) % 1);
      const k = clamp(t / 0.6, 0, 1), en = 1 - Math.pow(1 - k, 3);
      const cx = Math.cos(this.recvDir), cy = Math.sin(this.recvDir);
      const dist = 60 * (1 - en);
      const p = this.parts[5], on = k < 1;
      p.style.display = on ? '' : 'none';
      if (on) {
        const wob = 10 * Math.sin(k * Math.PI) * (1 - en * 0.7);
        p.setAttribute('cx', (C + cx * dist - cy * wob).toFixed(1));
        p.setAttribute('cy', (C + cy * dist + cx * wob).toFixed(1));
        p.setAttribute('r', (2 + 3.6 * en).toFixed(2));
        p.setAttribute('opacity', (mt * clamp(k * 3.5, 0, 1) * (0.3 + 0.7 * en)).toFixed(3));
      }
      const ring = this.rings[6];
      const k2 = clamp((t - 0.58) / 0.32, 0, 1), on2 = k2 > 0 && k2 < 1;
      ring.style.display = on2 ? '' : 'none';
      if (on2) {
        ring.setAttribute('cx', C); ring.setAttribute('cy', C);
        ring.setAttribute('r', (11 + 15 * Rc(k2)).toFixed(1));
        ring.setAttribute('stroke-width', (2.2 * (1 - k2)).toFixed(2));
        ring.setAttribute('opacity', (mt * (1 - k2) * 0.8).toFixed(3));
      }
    }
    /* ── dock 上传：两颗点从身下升到头顶 ── */
    paintDock(a, now, stateAt) {
      const mt = Rc(a), t = (now - stateAt) / 1000;
      for (let i = 0; i < 2; i++) {
        const p = this.parts[5 + i];
        const k = clamp((t - (0.2 + i * 1.3)) / 0.9, 0, 1);
        if (k <= 0) { p.style.display = 'none'; continue; }
        const en = 1 - Math.pow(1 - k, 3);
        const th = now * 0.0011 + i * Math.PI;
        const hx = C + 23 * Math.sin(th);                    // 悬停点（头顶，带轻微摆动）
        const hy = C - 66 + i * 16;
        const y1 = C + 52;                                   // 起点（身体下方）
        const x0 = C + (i === 0 ? -10 : 10);
        p.style.display = '';
        p.setAttribute('cx', (x0 + (hx - x0) * en).toFixed(1));
        p.setAttribute('cy', (y1 + (hy - y1) * en).toFixed(1));
        p.setAttribute('r', ((4 + 2 * en) * mt).toFixed(2));
        p.setAttribute('opacity', (mt * clamp(k * 4, 0, 1)).toFixed(3));
      }
    }
    /* ── pencil 写线：铅笔划弧 + 墨迹 ── */
    paintPencil(a, now, stateAt) {
      const g = this.glyphs[0];
      /* 铅笔图形与本体联动共用同一姿态（见 pencilPose） */
      const { x: px, y: py, wig, rot, lift } = pencilPose(now, stateAt);
      const rad = ((rot - 90) * Math.PI) / 180;
      const offX = Math.cos(rad) * 37, offY = Math.sin(rad) * 37;
      g.style.display = '';
      g.style.fill = 'var(--mb-ink)';
      g.setAttribute('d', PENCIL_D);
      g.setAttribute('transform', `translate(${(C + (px + offX) * a).toFixed(1)} ${(C + (py + wig * 0.15 + offY) * a).toFixed(1)}) rotate(${(rot * a).toFixed(1)}) scale(${(0.62 * Rc(a)).toFixed(3)}) translate(${-C} ${-C})`);
      g.setAttribute('opacity', clamp(a * 1.6 - 0.3, 0, 1).toFixed(3));
      /* 墨迹线 */
      if (a > 0.6 && !lift) {
        const x = C + px, y = C + py + wig + 10;
        const last = this.ink[this.ink.length - 1];
        if (!last || Math.hypot(x - last[0], y - last[1]) > 2.4) {
          this.ink.push([x, y]);
          if (this.ink.length > 48) this.ink.shift();
        } else { last[0] = x; last[1] = y; }
      } else if (this.ink.length) this.ink.splice(0, 2);
      const line = this.glyphs[1];
      if (this.ink.length < 2) line.style.display = 'none';
      else {
        line.style.display = '';
        line.style.fill = 'none';
        line.style.stroke = 'var(--mb-ink)';
        line.setAttribute('stroke-width', '3.4');
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('stroke-linejoin', 'round');
        line.setAttribute('d', smoothLine(this.ink));
        line.setAttribute('opacity', clamp(a * 1.2, 0, 1).toFixed(3));
      }
    }
    /* ── bang 警报：感叹号弹出抖动 ── */
    paintBang(a, now, stateAt) {
      const g = this.glyphs[2];
      const Dt = (now - stateAt) / 1000;
      const mt = Rc(clamp(a * 1.1, 0, 1));
      const env = Math.exp(-((Dt % 2.2) * 5.5));
      const shk = Math.sin(Dt * 42) * 1.2 * env;
      g.style.display = '';
      g.style.fill = 'var(--mb-ink)';
      g.setAttribute('d', BANG_D);
      g.setAttribute('transform', `translate(0 ${(-15 - (1 - mt) * 38).toFixed(1)}) rotate(${shk.toFixed(2)} ${C} ${(C - 40).toFixed(1)}) translate(${C} ${C}) scale(${clamp(a * 1.2, 0, 1).toFixed(3)}) translate(${-C} ${-C})`);
      g.setAttribute('opacity', clamp(a * 1.5 - 0.2, 0, 1).toFixed(3));
    }
    /* ── standby 待机：收缩环 + 呼吸光点 ── */
    paintStandby(a, now) {
      const mt = Rc(a);
      const p = this.parts[4];
      const br = 0.5 + 0.5 * Math.sin(now * 0.0016);
      p.style.display = '';
      p.setAttribute('cx', C); p.setAttribute('cy', C);
      p.setAttribute('r', (14 + 4 * br).toFixed(1));
      p.setAttribute('opacity', (mt * (0.06 + 0.1 * br)).toFixed(3));
      const r = this.rings[2];
      const show = a < 0.995;
      r.style.display = show ? '' : 'none';
      if (show) {
        r.setAttribute('cx', C); r.setAttribute('cy', C);
        r.setAttribute('r', (57 - 48 * mt).toFixed(1));
        r.setAttribute('stroke-width', '2');
        r.setAttribute('opacity', ((1 - mt) * 0.5).toFixed(3));
      }
    }
    /* ── whirl 风车：6 颗点高速环绕（配合本体旋转） ── */
    paintWhirl(a, now) {
      const mt = Rc(a);
      for (let i = 0; i < 6; i++) {
        const p = this.parts[i];
        const th = now * 0.011 + (i * Math.PI * 2) / 6;
        const rr = 30 + (i % 3) * 7;
        const depth = 0.5 + 0.5 * Math.sin(th);
        p.style.display = '';
        p.setAttribute('cx', (C + rr * Math.cos(th)).toFixed(1));
        p.setAttribute('cy', (C + rr * 0.85 * Math.sin(th)).toFixed(1));
        p.setAttribute('r', (2.6 + 2.4 * depth).toFixed(2));
        p.setAttribute('opacity', (mt * (0.25 + 0.65 * depth)).toFixed(3));
      }
    }
    /* 主入口：按当前特效绘制（a=overlay 强度） */
    paint(now, stateAt, cur, prev, yl, mix, cyc) {
      this.hideAll();
      this._yl = yl;
      const A = (name) => this.amount(name, cur, prev, yl, mix);
      /* 当前特效用 cyc；正在淡出的上一个特效沿用切换时刻的进度快照（cycPrev） */
      const run = (name, fn) => {
        const a = A(name);
        if (a > 0.004) fn(a, now, stateAt, name === cur ? cyc : this._cycPrev);
      };
      run('dots', (a, n) => this.paintDots(a, n));
      run('orbit', (a, n) => this.paintOrbit(a, n));
      run('radar', (a, n) => this.paintRadar(a, n));
      run('progress', (a, n) => this.paintProgress(a, n, cyc));
      run('gather', (a, n) => this.paintGather(a, n, cyc));
      run('wave', (a, n) => this.paintWave(a, n));
      run('send', (a, n, s) => this.paintSend(a, n, s));
      run('receive', (a, n, s) => this.paintRecv(a, n, s));
      run('dock', (a, n, s) => this.paintDock(a, n, s));
      run('pencil', (a, n, s) => this.paintPencil(a, n, s));
      run('bang', (a, n, s) => this.paintBang(a, n, s));
      run('standby', (a, n) => this.paintStandby(a, n));
      run('whirl', (a, n) => this.paintWhirl(a, n));
      /* ball（弹球）没有环绕图形：它是纯本体运动，见主循环 _loop 的「本体联动」段 */
    }
    clearInk() { this.ink = []; }
  }
  /* 铅笔字形（斜置铅笔轮廓，200 空间） */
  const PENCIL_D = 'M92 122 L114 76 Q117 69 123 72 L129 76 Q133 80 129 86 L106 130 L92 134 Z M92 122 L106 130 L100 134 Z';
  /* 感叹号字形 */
  const BANG_D = 'M100 58 a8.5 8.5 0 0 1 8.5 9 l-2.6 26 a5.9 5.9 0 0 1 -11.8 0 l-2.6 -26 a8.5 8.5 0 0 1 8.5 -9 Z M100 106 a6.4 6.4 0 1 1 0 12.8 a6.4 6.4 0 0 1 0 -12.8 Z';

  /* ════════ 7. 粒子迸发（grok burst 简化版：星星/圆点/胶囊） ════════ */
  class Burst {
    constructor(group) {
      this.g = group; this.parts = [];
    }
    fire(count = 14, speed = 1) {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + rand(-0.35, 0.35);
        const sp = rand(95, 200) * speed;
        const star = Math.random() < 0.2;
        this.parts.push({
          x: C + Math.cos(ang) * 52, y: C + Math.sin(ang) * 52,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - rand(15, 45),
          life: 0, max: rand(0.5, 0.9),
          r: star ? rand(4, 7) : rand(3, 6),
          rot: rand(0, 360), vr: rand(-260, 260),
          color: star ? STAR_COLOR : PALETTE[(Math.random() * PALETTE.length) | 0],
          star, round: !star && Math.random() < 0.3, el: null,
        });
      }
    }
    step(dt) {
      if (!this.parts.length) return;
      const keep = [];
      for (const p of this.parts) {
        p.life += dt;
        if (p.life >= p.max) { p.el && p.el.remove(); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        const drag = Math.pow(0.94, dt * 60);
        p.vx *= drag; p.vy = p.vy * drag + 55 * dt;
        const k = p.life / p.max;
        const op = k < 0.1 ? k / 0.1 : Math.pow(1 - (k - 0.1) / 0.9, 1.7);
        const r = Math.max(p.r * (1 - k * 0.4), 0.5);
        if (!p.el) {
          const n = el(p.star ? 'path' : p.round ? 'circle' : 'rect');
          if (p.star) n.setAttribute('d', STAR);
          n.setAttribute('fill', p.color);
          this.g.appendChild(n); p.el = n;
        }
        p.el.setAttribute('opacity', op.toFixed(3));
        if (p.star) {
          p.rot += p.vr * dt;
          p.el.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(1)}) scale(${(r / 8).toFixed(2)})`);
        } else if (p.round) {
          p.el.setAttribute('cx', p.x.toFixed(1)); p.el.setAttribute('cy', p.y.toFixed(1)); p.el.setAttribute('r', r.toFixed(2));
        } else {
          const sp = Math.hypot(p.vx, p.vy);
          const w = Math.max(r * 2, Math.min(sp * 0.05, 18)), h = r * 1.5;
          const ang = (Math.atan2(p.vy, p.vx) * 180) / Math.PI;
          p.el.setAttribute('width', w.toFixed(1)); p.el.setAttribute('height', h.toFixed(1));
          p.el.setAttribute('rx', (h / 2).toFixed(2));
          p.el.setAttribute('x', (p.x - w / 2).toFixed(1)); p.el.setAttribute('y', (p.y - h / 2).toFixed(1));
          p.el.setAttribute('transform', `rotate(${ang.toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
        }
        keep.push(p);
      }
      this.parts = keep;
    }
    clear() { for (const p of this.parts) p.el && p.el.remove(); this.parts = []; }
  }

  /* ════════ 8. Web Component ════════ */
  const POKE_LINES = ['别戳我啦~', '嘿嘿，你好呀~', '再戳要生气了哦~', '别戳啦，会晕的~'];
  /* idle-cycle：待机 4.2~7.2s 后随机换一个姿态并保持 IDLE_MS */
  const IDLE_MOODS = ['peek', 'sleep', 'surprise', 'happy'];
  const IDLE_MS = 1800;
  const REDUCE = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  class MascotBlob extends HTMLElement {
    static get observedAttributes() { return ['size', 'mood', 'bubble', 'mode', 'draggable', 'follow-pointer', 'idle-cycle', 'ink', 'body-scale']; }

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      /* ── 状态 ── */
      this._mood = 'idle';
      this._stateAt = performance.now();
      this._moodTimer = null;
      this._bubbleTimer = null;
      this._fxName = null; this._fxPrev = null;
      this._fxStateAt = 0; this._fxMix = 0;
      this._fxStopAt = 0;          // 一次性特效的收尾时刻
      this._cycleAt = 0; this._cycleOn = true;   // progress/gather 周期
      this._cycPrev = 1;                         // 上一个周期型特效的进度快照（淡出期间沿用）
      this._trick = null;
      this._whirlSpin = 0; this._whirlActive = false; this._whirlTarget = 0;
      this._poseCtx = { impulseAt: 0, wakeBurst: false, dizzyBurst: false, sxExtra: 1, wobble: 0, spinKick: 0, squashKick: 1 };
      this._bodyScale = BODY_BASE;   // 特效激活时本体缩到的比例（grok 原值 ≈ 0.166，可用 body-scale 覆盖）
      this._handCur = { L: [...HANDS.write.L], R: [...HANDS.write.R] };
      this._blinkNext = performance.now() + rand(1800, 4200);
      this._blinkQueue = [];                       // 眨眼关键帧目标队列
      this._winkAt = -1e9; this._winkNext = performance.now() + rand(4000, 9000);
      this._gazeNext = performance.now() + rand(1500, 3000);
      this._gazeTarget = { x: 0, y: 0 };
      this._pointer = null;
      this._pos = null; this._dragging = false; this._moved = false;
      this._raf = 0; this._last = 0; this._paused = false;
      this._idleNext = 0;
      /* ── 弹簧 ── */
      this.sSpin = spring(0); this.sTx = spring(0); this.sTy = spring(0);
      this.sSquash = spring(1); this.sBlink = spring(1); this.sEyeScale = spring(1);
      this.sGx = spring(0); this.sGy = spring(0);
      this.sOverlay = spring(0);
      /* ── DOM ── */
      this._build();
    }

    /* ── 构建 Shadow DOM ── */
    _build() {
      const root = this.shadowRoot;
      root.innerHTML = `
<style>
  :host {
    display: block; width: 100%; height: 100%;
    pointer-events: none;
    --mb-ink: #333a44;
  }
  :host([clickable]) { pointer-events: auto; cursor: pointer; }
  :host([draggable]) { pointer-events: auto; cursor: grab; }
  :host([draggable]:active) { cursor: grabbing; }
  :host([mode="float"]) {
    position: fixed; left: 0; top: 0; z-index: 9999;
    filter: drop-shadow(0 12px 24px rgba(31,41,55,.18));
  }
  .wrap { position: relative; width: 100%; height: 100%; }
  svg { width: 100%; height: 100%; overflow: visible; display: block; }
  .bubble {
    position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%) scale(.5);
    white-space: nowrap; max-width: 340%; overflow: hidden; text-overflow: ellipsis;
    background: #fff; color: #374151; font-size: 12px; font-weight: 600;
    font-family: "Segoe UI", "PingFang SC", system-ui, sans-serif;
    padding: 7px 12px; border-radius: 999px;
    box-shadow: 0 8px 22px rgba(31,41,55,.14);
    opacity: 0; pointer-events: none;
  }
  .bubble.on { animation: bb-pop .45s cubic-bezier(.34,1.56,.64,1) both; }
  .bubble:not(.on) { transform: translateX(-50%) scale(.5); }
  @keyframes bb-pop {
    from { opacity: 0; transform: translateX(-50%) scale(.5); }
    to   { opacity: 1; transform: translateX(-50%) scale(1); }
  }
</style>
<div class="wrap">
  <svg id="svg" viewBox="0 0 200 200">
    <defs>
      <linearGradient id="mbBody" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#c93ee0"/>
        <stop offset=".55" stop-color="#ef4a72"/>
        <stop offset="1" stop-color="#f4525c"/>
      </linearGradient>
      <filter id="mbSoft" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="2.6"/>
      </filter>
    </defs>
    <g id="charRoot">
      <rect x="78" y="148" width="19" height="38" rx="6" fill="#1d2c5f"/>
      <rect x="104" y="148" width="19" height="38" rx="6" fill="#1d2c5f"/>
      <path d="M 40 112 C 40 74 62 50 96 46 C 100 33 117 32 120 46 C 148 52 164 78 164 110 C 164 144 136 166 101 166 C 66 166 40 146 40 112 Z" fill="url(#mbBody)"/>
      <ellipse cx="131" cy="79" rx="16" ry="10" fill="#ffffff" opacity=".92" filter="url(#mbSoft)" transform="rotate(-24 131 79)"/>
      <g id="eyeL">
        <ellipse cx="86" cy="101" rx="15" ry="17" fill="#fff"/>
        <g class="pupil">
          <circle cx="88" cy="104" r="8.5" fill="#0c0e11"/>
          <circle cx="85" cy="100" r="2.4" fill="#fff"/>
        </g>
      </g>
      <g id="eyeR">
        <ellipse cx="114" cy="101" rx="15" ry="17" fill="#fff"/>
        <g class="pupil">
          <circle cx="116" cy="104" r="8.5" fill="#0c0e11"/>
          <circle cx="113" cy="100" r="2.4" fill="#fff"/>
        </g>
      </g>
      <circle id="handL" cx="66" cy="152" r="13.5" fill="#1d2c5f"/>
      <circle id="handR" cx="136" cy="150" r="13.5" fill="#1d2c5f"/>
      <g id="nbInner" transform="rotate(-10 74 152)">
        <rect x="56" y="140" width="40" height="30" rx="5" fill="#8a4a2b"/>
        <rect x="60" y="144" width="32" height="22" rx="3" fill="#a05a35"/>
        <circle cx="61" cy="149" r="1.6" fill="#f2d9a0"/><circle cx="61" cy="155" r="1.6" fill="#f2d9a0"/><circle cx="61" cy="161" r="1.6" fill="#f2d9a0"/>
        <line x1="66" y1="151" x2="86" y2="151" stroke="#e8d5b5" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="66" y1="158" x2="82" y2="158" stroke="#e8d5b5" stroke-width="2.2" stroke-linecap="round"/>
      </g>
      <g id="pencilArm">
        <line x1="150" y1="128" x2="128" y2="156" stroke="#f2c94c" stroke-width="5" stroke-linecap="round"/>
        <path d="M128 156l-3 7 7-3z" fill="#0c0e11"/>
      </g>
    </g>
    <g id="burstG"></g>
  </svg>
  <div class="bubble" id="bubble"></div>
</div>`;
      this.$svg = root.getElementById('svg');
      this.$char = root.getElementById('charRoot');
      this.$eyeL = root.getElementById('eyeL');
      this.$eyeR = root.getElementById('eyeR');
      this.$pupils = [...root.querySelectorAll('.pupil')];
      this.$handL = root.getElementById('handL');
      this.$handR = root.getElementById('handR');
      this.$nb = root.getElementById('nbInner');
      this.$pencil = root.getElementById('pencilArm');
      this.$bubble = root.getElementById('bubble');
      this.$fx = new FxLayer('var(--mb-ink)');
      this.$fx.attach(this.$svg, this.$char);
      this.$burst = new Burst(root.getElementById('burstG'));
      /* attach() 把 charRoot 移到了 svg 末尾，burstG 会落在本体前面（庆祝粒子被身体挡住）；
         这里把它挪到最后，粒子在本体之上 */
      this.$svg.appendChild(root.getElementById('burstG'));
    }

    /* ── 生命周期 ── */
    connectedCallback() {
      this._syncAttrs();
      this._last = performance.now();
      this._raf = requestAnimationFrame(this._loop = this._loop.bind(this));
      document.addEventListener('visibilitychange', this._vis = () => {
        this._paused = document.hidden;
        this._last = performance.now();
      });
      if (typeof IntersectionObserver === 'function') {
        this._io = new IntersectionObserver((es) => {
          this._offscreen = es.every((e) => !e.isIntersecting);
        });
        this._io.observe(this);
      }
      this.addEventListener('pointerdown', this._down = (e) => this._onDown(e));
      this.addEventListener('pointermove', this._move = (e) => this._onMove(e));
      this.addEventListener('pointerup', this._up = (e) => this._onUp(e));
      this.addEventListener('pointercancel', this._up2 = (e) => this._onUp(e));
      /* docked + clickable（或浮标但不可拖）时，点一下 = 戳一戳。
         浮标 + draggable 由 pointerup 里判定，避免同一次点击触发两次 */
      this.addEventListener('click', this._click = () => {
        if (this.getAttribute('mode') === 'float' && this.hasAttribute('draggable')) return;
        if (this.hasAttribute('clickable')) this.poke();
      });
      document.addEventListener('pointermove', this._gazeMove = (e) => {
        if (!this.hasAttribute('follow-pointer')) return;
        const r = this.getBoundingClientRect();
        if (!r.width) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.min(1, Math.hypot(dx, dy) / (r.width * 2.2));
        const a = Math.atan2(dy, dx);
        this._pointer = { x: Math.cos(a) * d, y: Math.sin(a) * d };
      });
    }
    disconnectedCallback() {
      cancelAnimationFrame(this._raf);
      clearInterval(this._thinkTimer);
      this.removeEventListener('click', this._click);
      document.removeEventListener('visibilitychange', this._vis);
      document.removeEventListener('pointermove', this._gazeMove);
      if (this._io) this._io.disconnect();
    }
    attributeChangedCallback(name, ov, nv) {
      if (ov === nv) return;
      this._syncAttr(name, nv);
    }

    _syncAttrs() { for (const n of MascotBlob.observedAttributes) this._syncAttr(n, this.getAttribute(n)); }
    _applySize() {
      const explicit = this.getAttribute('size');
      if (explicit) {
        const px = parseFloat(explicit) || 176;
        this.style.width = px + 'px'; this.style.height = px + 'px';
        return;
      }
      if (this.getAttribute('mode') === 'float') {
        this.style.width = '118px'; this.style.height = '118px';
      } else {
        this.style.width = ''; this.style.height = '';
      }
    }
    _syncAttr(name, v) {
      switch (name) {
        case 'size': this._applySize(); break;
        case 'mode':
          this._applySize();
          if (v === 'float') requestAnimationFrame(() => this._ensurePos());
          break;
        case 'mood': if (v && v !== this._mood) this.setMood(v, undefined, 0); break;
        case 'bubble': this._showBubble(v || ''); break;
        case 'ink': if (v) this.style.setProperty('--mb-ink', v); break;
        case 'body-scale': {
          const n = parseFloat(v);
          this._bodyScale = Number.isFinite(n) ? clamp(n, 0.08, 0.8) : BODY_BASE;
          break;
        }
      }
    }

    /* ════════ 公开 API ════════ */
    get mood() { return this._mood; }
    set mood(v) { if (v) this.setMood(v, undefined, 0); }

    /** 设置姿态。duration>0 时到期自动回 idle；duration=0 表示常驻 */
    setMood(mood, bubble, duration = 1400) {
      clearTimeout(this._moodTimer);
      this._mood = mood;
      this._stateAt = performance.now();
      this._poseCtx.impulseAt = 0; this._poseCtx.wakeBurst = false; this._poseCtx.dizzyBurst = false;
      if (mood === 'dizzy' && !this._trick && !REDUCE) this._trick = startTrick('spinDizzy');
      if (bubble !== undefined) this._showBubble(bubble || '');
      if (duration > 0) {
        this._moodTimer = setTimeout(() => {
          this._mood = 'idle'; this._stateAt = performance.now();
        }, duration);
      }
    }
    /** 只说话，不改姿态 */
    say(text, duration = 1600) {
      this._showBubble(text);
      clearTimeout(this._bubbleTimer);
      if (text) this._bubbleTimer = setTimeout(() => this._showBubble(''), duration);
    }
    /** 彩色粒子迸发（不改姿态） */
    spark(count = 8, speed = 0.8) { if (!REDUCE) this.$burst.fire(count, speed); }
    /** 进入思考：半睁眼 + 头顶两点 + 气泡轮播；stopThink() 或戳一下会退出 */
    think(texts = ['嗯…让我想想', '你在想什么？', '需要我帮你判断吗？'], interval = 2400) {
      this._thinkTexts = texts;
      this._thinkIdx = 0;
      this.setMood('think', texts[0] || '', 0);
      this.fx('dots');
      clearInterval(this._thinkTimer);
      this._thinkTimer = setInterval(() => {
        if (this._mood !== 'think') { this.stopThink(); return; }
        this._thinkIdx = (this._thinkIdx + 1) % texts.length;
        this._showBubble(texts[this._thinkIdx]);
      }, interval);
    }
    stopThink() {
      const was = this._mood === 'think' || this._fxName === 'dots';
      clearInterval(this._thinkTimer); this._thinkTimer = null;
      if (this._mood === 'think') { this._mood = 'idle'; this._stateAt = performance.now(); }
      if (this._fxName === 'dots') this.stopFx();
      if (was) this._showBubble('');
    }
    /* 记录当前周期型特效的进度（0~1），它作为 prev 淡出的期间沿用这个值 */
    _snapCyc() {
      const on = this._fxName && CYCLE_ON[this._fxName];
      this._cycPrev = on ? (this._cycleOn ? clamp(this._cycleAt / on, 0, 1) : 1) : 1;
    }
    /** 播放环绕特效；name∈14 种，传 null/省略 = 停止。opts.once=true 播一轮自动停 */
    fx(name, opts = {}) {
      if (name == null) return this.stopFx();
      if (!FX_SET.includes(name)) return;
      if (name !== this._fxName) {
        this._snapCyc();
        this._fxPrev = this._fxName;
        this._fxName = name;
        this._fxMix = 0;
        this.$fx.clearInk();
      }
      this._fxStateAt = performance.now();
      this.$fx.overlayAt = this._fxStateAt;
      /* 非持续型特效（send/receive/dock/pencil/bang）播一轮自动收尾 */
      const once = opts.once || !SUSTAIN.has(name);
      this._fxStopAt = once ? this._fxStateAt + (ONCE_MS[name] || 2200) : 0;
      this._cycleAt = 0; this._cycleOn = true;
      this._whirlActive = name === 'whirl';
    }
    stopFx() {
      if (!this._fxName) return;
      this._snapCyc();
      this._fxPrev = this._fxName;
      this._fxName = null;
      this._fxMix = 0;
      this._whirlActive = false;
      /* whirl 停转：转回最近的整圈姿态 */
      const m = ((this._whirlSpin % 360) + 360) % 360;
      this._whirlTarget = this._whirlSpin - m + (m > 180 ? 360 : 0);
    }
    /* 特技即将停止提供 deg 度旋转时调用（播完或被替换）。角度以 360° 为周期：把整圈部分直接从
       弹簧状态里扣掉，视觉上完全不变；不足一圈的残差（只有中途替换时才会出现）交给弹簧平滑转回 */
    _foldTurn(deg) {
      this.sSpin.x -= Math.round(deg / 360) * 360;
    }
    /** 特技：hop | spinBounce | spinDizzy | spinWild */
    playTrick(kind) {
      if (REDUCE) return;
      if (!['hop', 'spinBounce', 'spinDizzy', 'spinWild'].includes(kind)) return;
      if (this._trick && this._trick.lastTurn != null) this._foldTurn(this._trick.lastTurn);
      this._trick = startTrick(kind);
      if (kind === 'spinDizzy') this._poseCtx.dizzyBurst = false;
    }
    /** 庆祝：party 两跳一旋 + 彩色粒子迸发（+可选气泡） */
    celebrate(opts = {}) {
      if (!REDUCE) this.$burst.fire(opts.count || 14, opts.speed || 1);
      this.setMood('party', opts.bubble, 1600);
    }
    /** 被戳一下：4 段反应链（2.5s 内连续戳会升级），派发 mascot-poke（detail.count） */
    poke() {
      const now = performance.now();
      this._pokeCount = now - (this._pokeAt || 0) < 2500 ? (this._pokeCount || 0) + 1 : 1;
      this._pokeAt = now;
      this.stopThink();
      const n = Math.min(this._pokeCount, 4);
      if (n === 1) { this.setMood('surprise', POKE_LINES[0], 1300); this.spark(5, 0.55); }
      else if (n === 2) { this.setMood('happy', POKE_LINES[1], 1400); this.playTrick('hop'); this.spark(7, 0.7); }
      else if (n === 3) { this.setMood('dizzy', POKE_LINES[2], 1700); this.playTrick('spinDizzy'); this.spark(9, 0.85); }
      else {
        if (this._trick) { this._foldTurn(this._trick.lastTurn || 0); this._trick = null; }
        this.setMood('shy', POKE_LINES[3], 1500); this.spark(6, 0.5);
        this._pokeCount = 0;                                  // 一圈结束，从头开始
      }
      this.dispatchEvent(new CustomEvent('mascot-poke', { bubbles: true, composed: true, detail: { count: n } }));
    }
    /** 浮标定位（float 模式） */
    get pos() { return this._pos ? { ...this._pos } : null; }
    set pos(v) {
      this._pos = v ? { x: v.x, y: v.y } : null;
      this._applyPos();
    }

    /* ════════ 内部 ════════ */
    _showBubble(text) {
      if (!text) { this.$bubble.classList.remove('on'); this.$bubble.textContent = ''; return; }
      this.$bubble.textContent = text;
      this.$bubble.classList.remove('on');
      void this.$bubble.offsetWidth;
      this.$bubble.classList.add('on');
      clearTimeout(this._bubbleTimer);
      this._bubbleTimer = setTimeout(() => this._showBubble(''), 2600);
    }
    _applyPos() {
      if (this.getAttribute('mode') !== 'float' || !this._pos) { this.style.left = ''; this.style.top = ''; return; }
      this.style.left = this._pos.x + 'px';
      this.style.top = this._pos.y + 'px';
    }
    _ensurePos() {
      if (this._pos) { this._applyPos(); return; }
      const w = this.offsetWidth || 118;
      this._pos = { x: Math.max(0, (innerWidth - w) / 2), y: Math.max(0, innerHeight - w - 34) };
      this._applyPos();
    }
    _onDown(e) {
      if (this.getAttribute('mode') !== 'float' || !this.hasAttribute('draggable')) return;
      if (e.button && e.pointerType === 'mouse') return;
      this._ensurePos();
      const r = this.getBoundingClientRect();
      this._dragOff = { x: e.clientX - r.left, y: e.clientY - r.top };
      this._downPt = { x: e.clientX, y: e.clientY };
      this._moved = false; this._dragging = true;
      this._dragDist = 0;
      try { this.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      e.preventDefault();
    }
    _onMove(e) {
      if (!this._dragging) return;
      const w = this.offsetWidth || 118;
      const x = e.clientX - this._dragOff.x, y = e.clientY - this._dragOff.y;
      this._pos = {
        x: clamp(x, 0, innerWidth - w),
        y: clamp(y, 0, innerHeight - w),
      };
      this._applyPos();
      this._dragDist = Math.hypot(e.clientX - this._downPt.x, e.clientY - this._downPt.y);
      this._moved = this._dragDist > 6;
    }
    _onUp(e) {
      if (!this._dragging) return;
      this._dragging = false;
      try { if (this.hasPointerCapture(e.pointerId)) this.releasePointerCapture(e.pointerId); } catch (_) { /* noop */ }
      if (this._moved) {
        if (this._dragDist > 180) this.playTrick('spinBounce');   // 甩出去：转一圈
        this.dispatchEvent(new CustomEvent('mascot-drag-end', {
          bubbles: true, composed: true, detail: { ...this._pos, dist: Math.round(this._dragDist || 0) },
        }));
      } else {
        this.poke();
      }
    }

    /* ════════ 主循环 ════════ */
    _loop(now) {
      this._raf = requestAnimationFrame(this._loop);
      if (this._paused || this._offscreen) { this._last = now; return; }
      const dt = Math.min(0.05, Math.max(0.001, (now - this._last) / 1000));
      this._last = now;
      const mt = now / 1000;
      const ds = (now - this._stateAt) / 1000;

      /* waking 自动回 idle */
      if (this._mood === 'waking' && ds > 1.6) { this._mood = 'idle'; this._stateAt = now; }

      /* 姿态计算 */
      const pose = {};
      computePose(this._mood, ds, mt, this._poseCtx);
      Object.assign(pose, this._poseCtx);
      if (this._poseCtx.wakeBurst) { this._poseCtx.wakeBurst = false; if (!REDUCE) this.$burst.fire(10, 0.8); }

      /* 特技：播完立即清掉，否则残留的特技对象会挡住 dizzy 自旋和 idle-cycle */
      const tr = evalTrick(this._trick, now, this._poseCtx);
      const trickDone = tr.done && !!this._trick;
      if (this._trick && tr.turn != null) this._trick.lastTurn = tr.turn;   // 供中途被替换时折算（见 playTrick）
      if (trickDone) {
        /* 旋转类特技都收尾在整圈上：先把已转过的整圈从弹簧状态里扣掉，再撤掉旋转目标 */
        if (this._trick.kind !== 'hop') this._foldTurn(this._trick.dir * 360 * this._trick.turns);
        this._trick = null;
      }
      if (trickDone && this._poseCtx.dizzyBurst) { this._poseCtx.dizzyBurst = false; if (!REDUCE) this.$burst.fire(8, 0.7); }

      /* idle-cycle：待机片刻后随机换个姿态。宿主主动设置的姿态始终优先 ——
         非 idle / 拖拽中 / 特技中都会重置计时，回到 idle 后重新倒数 */
      if (this.hasAttribute('idle-cycle') && this._mood === 'idle' && !this._dragging && !this._trick) {
        if (!this._idleNext) this._idleNext = now + rand(4200, 7200);
        else if (now >= this._idleNext) {
          const pick = IDLE_MOODS[(Math.random() * IDLE_MOODS.length) | 0];
          this.setMood(pick, undefined, 0);                  // 收尾交给下面的定时器统一处理
          this._moodTimer = setTimeout(() => {
            if (this._mood !== pick) return;                 // 期间宿主已改姿态则不干预
            if (pick === 'sleep') this.setMood('waking', undefined, 0);   // 睡醒有一段睁眼演出，1.6s 后自动回 idle
            else { this._mood = 'idle'; this._stateAt = performance.now(); }
          }, IDLE_MS);
        }
      } else {
        this._idleNext = 0;
      }

      /* whirl 旋转累积 */
      if (this._whirlActive) this._whirlSpin += 420 * dt;
      else if (this._whirlSpin !== this._whirlTarget) {
        const d = this._whirlTarget - this._whirlSpin;
        this._whirlSpin += d * Math.min(1, dt * 6);
        if (Math.abs(this._whirlTarget - this._whirlSpin) < 0.05) this._whirlSpin = this._whirlTarget;
      }

      /* FX 生命周期 */
      if (this._fxName && this._fxStopAt && now >= this._fxStopAt) this.stopFx();
      if (this._fxName && this._fxName in CYCLE_ON) {
        this._cycleAt += dt * 1000;
        const on = CYCLE_ON[this._fxName];
        if (this._cycleOn && this._cycleAt >= on) { this._cycleOn = false; this._cycleAt = 0; }
        else if (!this._cycleOn && this._cycleAt >= CYCLE_OFF) { this._cycleOn = true; this._cycleAt = 0; }
      }
      this._fxMix = Math.min(1, this._fxMix + dt * 5);
      const yl = clamp(this.sOverlay.x, 0, 1);
      this.sOverlay.t = this._fxName && (this._cycleOn || !(this._fxName in CYCLE_ON)) ? 1 : 0;
      stepSpring(this.sOverlay, SPRING_F.ov[0], SPRING_F.ov[1], dt);
      const mix = K2(clamp(this._fxMix, 0, 1));

      /* viewBox 缩放（特效外扩）：同 grok overlayViewZoom —— 不设独立弹簧，
         直接跟随 overlay 强度 yl 与前后两个特效间的交叉淡化 mix */
      const zCur = this._fxName ? (OVERLAY_ZOOM[this._fxName] || 1) : 1;
      const zPrev = this._fxPrev ? (OVERLAY_ZOOM[this._fxPrev] || 1) : zCur;
      const half = 100 / Math.max(1, 1 + (zCur * mix + zPrev * (1 - mix) - 1) * yl);
      this.$svg.setAttribute('viewBox', `${(100 - half).toFixed(2)} ${(100 - half).toFixed(2)} ${(half * 2).toFixed(2)} ${(half * 2).toFixed(2)}`);

      /* ── 本体联动（移植 grok fx.extras 的本体耦合）──
         overlay 激活时本体不只是缩小：还要随特效让位 / 跟随 / 受力，图形和本体才像在同一场戏里。
         amt(n) = 该特效当前的权重（含淡入淡出）；fs = 当前特效的起始时刻 */
      const amt = (name) => this.$fx.amount(name, this._fxName, this._fxPrev, yl, mix);
      const fs = this._fxStateAt;
      /* 本体缩放：各特效下的相对半径（BODY_REL）在前后两个特效间交叉淡化 */
      const rel = (BODY_REL[this._fxName] || 1) * mix + (BODY_REL[this._fxPrev] || 1) * (1 - mix);
      const bodyW = 1 - yl * (1 - this._bodyScale * rel);
      let exTx = 0, exTy = 0, exRot = 0, exScale = 1, tone = 1, fade = 0, ballSq = 1;
      const dotsA = amt('dots');
      if (dotsA > 0.004) {                                   // 思考：本体随中间那颗点起伏、变暗
        const p = this.$fx.dotsPulse(now, 1);
        exTy -= p.lift * dotsA;
        exScale *= 1 + (p.pop - 1) * (dotsA / Math.max(yl, 0.001));
        tone = p.tone;
      }
      let a = amt('receive');
      if (a > 0.004) {                                       // 接收：飞入的点落到身上时鼓一下
        const ph = ((((now - fs) / RECV_MS) % 1) + 1) % 1, gn = clamp((ph - 0.58) / 0.34, 0, 1);
        exScale *= 1 + 0.11 * Math.sin(gn * Math.PI) * a;
      }
      a = amt('send');
      if (a > 0.004) {                                       // 发送：先蓄力收缩再弹出（后坐力）
        const ph = ((((now - fs) / SEND_MS) % 1) + 1) % 1;
        const g1 = ph < 0.18 ? -0.06 * Math.sin((ph / 0.18) * Math.PI) : 0;
        const g2 = ph >= 0.18 && ph < 0.42 ? 0.05 * Math.sin(((ph - 0.18) / 0.24) * Math.PI) : 0;
        exScale *= 1 + (g1 + g2) * a;
      }
      a = amt('bang');
      if (a > 0.004) {                                       // 警报：本体下压给感叹号让位，每次「砰」鼓一下
        exScale *= 1 + 0.04 * Math.exp(-(((now - fs) / 1000 % 2.2) * 5.5)) * a;
        exTy += 58 * LEN * a;
      }
      a = amt('pencil');
      if (a > 0.004) {                                       // 写字：本体握着铅笔一起滑动、前倾
        const p = pencilPose(now, fs);
        exTx += p.x * a; exTy += (p.y + p.wig * 0.5) * a; exRot += p.rot * a;
      }
      a = amt('whirl');
      if (a > 0.004) {                                       // 风车：高速环绕时本体轻微漂移
        const wt = now / 1000;
        exTx += (Math.sin(wt * 0.9) * 2 + Math.sin(wt * 1.7) * 0.8) * LEN * a;
        exTy += (Math.sin(wt * 1.3) * 2.4 + Math.sin(wt * 0.6) * 1.2) * LEN * a;
      }
      a = amt('ball');
      if (a > 0.004) {
        /* 弹球（grok "bouncing"）：先从 BALL_H0 高处落下，之后以 BALL_T 为周期、BALL_H 的高度反复弹起；
           触地瞬间压扁（以脚底为支点，落地不悬空） */
        const bt = (now - fs) / 1000;
        const grav = (8 * BALL_H) / (BALL_T * BALL_T);       // 满足「周期 BALL_T、弹高 BALL_H」的重力
        const tFall = Math.sqrt((2 * BALL_H0) / grav);
        let h;
        if (bt < tFall) h = BALL_H0 - 0.5 * grav * bt * bt;
        else { const ph = (((bt - tFall) / BALL_T) % 1 + 1) % 1; h = 4 * BALL_H * ph * (1 - ph); }
        exTy += (BALL_H0 - h) * a;
        const since = bt < tFall ? 9 : ((bt - tFall) % BALL_T);
        ballSq = 1 - BALL_SQ * Math.pow(Math.max(0, 1 - since / 0.14), 2) * a;
      }
      a = amt('standby');
      if (a > 0.004) fade = (0.28 + 0.2 * Math.sin(now * 0.0016)) * a;   // 待机：本体呼吸式变暗

      /* 本体弹簧：姿态位移随本体一起收束（× bodyW），特效带来的位移单独叠加（× yl，同 grok） */
      const wob = this._poseCtx.wobble || 0;
      const hop = tr.hop || 0;
      const spinKick = this._poseCtx.spinKick || 0;
      /* grok 的冲量是直接加角速度（spin.v += kick），与帧率无关。
         dizzy 的 kick=22 配 grok 自旋弹簧只有约 1.7°，这里放大到约 12° 的一次摆动 */
      if (spinKick) { this.sSpin.v += spinKick * 7; this._poseCtx.spinKick = 0; }
      this.sSpin.t = pose.spin + (tr.turn || 0) + this._whirlSpin + (wob ? Math.sin(mt * 9) * wob : 0) + exRot * yl;
      this.sTx.t = pose.tx;
      this.sTy.t = pose.ty + hop;
      const sq = pose.squash * (this._poseCtx.squashKick || 1);
      this.sSquash.t = sq;
      stepSpring(this.sSpin, SPRING_F.spin[0], SPRING_F.spin[1], dt);
      stepSpring(this.sTx, SPRING_F.x[0], SPRING_F.x[1], dt);
      stepSpring(this.sTy, SPRING_F.y[0], SPRING_F.y[1], dt);
      stepSpring(this.sSquash, SPRING_F.sq[0], SPRING_F.sq[1], dt);
      const bob = Math.sin(mt * 2.4) * 2.2;                 // 呼吸
      const breathe = 1 + Math.sin(mt * 3.4) * 0.014;
      const sx = (this._poseCtx.sxExtra || 1) * bodyW * exScale * (1 + (1 - ballSq) * 0.8);
      const sy = this.sSquash.x * breathe * bodyW * exScale * ballSq;
      const tx = this.sTx.x * bodyW + exTx * yl;
      const ty = this.sTy.x * bodyW + bob * bodyW + exTy * yl + (86 * sy * (1 - ballSq)) / ballSq;
      this.$char.setAttribute('transform',
        `translate(${(C + tx).toFixed(2)} ${(C + ty).toFixed(2)}) rotate(${this.sSpin.x.toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-C} ${-C})`);
      /* 明暗：思考点位之间压暗（tone）、待机时呼吸式变暗（fade） */
      this.$char.style.opacity = ((1 - (1 - tone) * dotsA) * (1 - fade)).toFixed(3);

      /* 眨眼 / wink / 眼皮 */
      /* 眨眼（grok 同款）：给弹簧喂关键帧目标 —— 闭上并停住 → 过冲睁开 → 回位，
         动作曲线由弹簧自己生成；14% 概率追加一次双眨 */
      if (now >= this._blinkNext) {
        const q = this._blinkQueue;
        q.push({ at: now, v: 0.05 }, { at: now + 70, v: 0.05 }, { at: now + 150, v: 1.08 }, { at: now + 300, v: 1 });
        if (Math.random() < 0.14) q.push({ at: now + 370, v: 0.05 }, { at: now + 480, v: 1 });
        this._blinkNext = now + rand(2400, 6000);
      }
      while (this._blinkQueue.length && now >= this._blinkQueue[0].at) this.sBlink.t = this._blinkQueue.shift().v;
      if (this.hasAttribute('follow-pointer') === false && now >= this._gazeNext) {
        /* 无指针时随机瞟一眼 */
        this._gazeTarget = { x: rand(-0.5, 0.5), y: rand(-0.4, 0.4) };
        this._gazeNext = now + rand(1800, 3600);
      }
      if (this._pointer) this._gazeTarget = this._pointer;
      const gaze = pose.gaze || this._gazeTarget;
      this.sGx.t = gaze.x; this.sGy.t = gaze.y;
      stepSpring(this.sBlink, SPRING_F.blink[0], SPRING_F.blink[1], dt);
      stepSpring(this.sEyeScale, SPRING_F.eye[0], SPRING_F.eye[1], dt);
      stepSpring(this.sGx, SPRING_F.gaze[0], SPRING_F.gaze[1], dt);
      stepSpring(this.sGy, SPRING_F.gaze[0], SPRING_F.gaze[1], dt);
      this.sEyeScale.t = pose.eyeBoost;
      const lid = pose.lid;
      /* wink（grok winkLid）：320ms 三角包络，前 42% 闭上、后 58% 睁开 */
      if (this.hasAttribute('follow-pointer') && now >= this._winkNext && this._mood === 'idle') {
        this._winkAt = now; this._winkNext = now + rand(4500, 10000);
      }
      const winkXr = (now - this._winkAt) / 320;
      const winkK = winkXr < 0 || winkXr > 1 ? 1
        : Math.max(0.04, winkXr < 0.42 ? 1 - winkXr / 0.42 : (winkXr - 0.42) / 0.58);
      const setEye = ($eye, wink) => {
        const sc = clamp(Math.min(this.sBlink.x, lid), 0.06, 1.15) * this.sEyeScale.x * (wink ? winkK : 1);
        const bb = $eye === this.$eyeL ? [86, 101] : [114, 101];
        $eye.setAttribute('transform', `translate(${bb[0]} ${bb[1]}) scale(1 ${sc.toFixed(3)}) translate(${-bb[0]} ${-bb[1]})`);
      };
      setEye(this.$eyeL, false);
      setEye(this.$eyeR, true);
      const gx = (this.sGx.x * 4.5).toFixed(2), gy = (this.sGy.x * 3.5).toFixed(2);
      this.$pupils.forEach((p) => p.setAttribute('transform', `translate(${gx} ${gy})`));

      /* 手 + 道具（写字姿态时笔点本子；其余松开） */
      const handT = HANDS[pose.hands] || HANDS.write;
      const follow = Math.min(1, dt * 12);
      for (const [key, $h] of [['L', this.$handL], ['R', this.$handR]]) {
        this._handCur[key][0] += (handT[key][0] - this._handCur[key][0]) * follow;
        this._handCur[key][1] += (handT[key][1] - this._handCur[key][1]) * follow;
        $h.setAttribute('cx', this._handCur[key][0].toFixed(1));
        $h.setAttribute('cy', this._handCur[key][1].toFixed(1));
      }
      if (pose.hands === 'write') {
        this.$nb.setAttribute('transform', `rotate(${(-10 + Math.sin(mt * 9.5 + 0.6) * 2.2).toFixed(2)} 74 152)`);
        this.$pencil.setAttribute('transform', `rotate(${(-4 + Math.sin(mt * 9.5) * 6).toFixed(2)} 150 128)`);
      } else {
        this.$nb.setAttribute('transform', 'rotate(-10 74 152)');
        this.$pencil.setAttribute('transform', 'rotate(14 150 128)');
      }

      /* 特效绘制。cyc = 周期型特效（progress / gather）在「亮起段」内的进度 0~1；
         熄灭段保持 1，避免淡出时进度环从满格跳回空格 */
      const onMs = this._fxName && this._fxName in CYCLE_ON ? CYCLE_ON[this._fxName] : 0;
      const cyc = onMs ? (this._cycleOn ? clamp(this._cycleAt / onMs, 0, 1) : 1) : 0;
      this.$fx.paint(now, this._fxStateAt, this._fxName, this._fxPrev, yl, mix, cyc);

      /* 粒子 */
      this.$burst.step(dt);
    }
  }

  if (!customElements.get('mascot-blob')) customElements.define('mascot-blob', MascotBlob);
  global.MascotBlob = MascotBlob;
})(window);
