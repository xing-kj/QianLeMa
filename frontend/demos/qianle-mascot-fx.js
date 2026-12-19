/* 签签卡通特效 · 移植 grok-icon-study 引擎的动作手法：
   眼形 morph / 眨眼 / 注视 / squash&stretch / hop / 旋转特技 / 粒子爆发 / 环绕小点 / 耳罩抖动。
   全部改写为 storyTime t 的确定函数：运行时无 Math.random、无逐帧积分状态，
   seek 与整片逐帧渲染结果完全一致（粒子物理为闭式解）。
   用法（qianle-demo-chat.js）：
     motion($('mascot'), o, QianleMascotFX.update(t, {...}));
   鼠标眼神跟随仅预览副本启用；自动化渲染无指针事件，不影响确定性。 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
  const progress = (t, a, d) => clamp((t - a) / d);
  const easeIO3 = x => (x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  const smooth = x => x * x * (3 - 2 * x);
  const pulse = (u, w) => u > 0 && u < w ? Math.sin(u / w * Math.PI) : 0;
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  /* ---------- 眼形：全部为 M + 4×C 的同构闭合路径，可逐点插值 ---------- */
  const D2R = Math.PI / 180;
  function qarc(cx, cy, rx, ry, a0, a1) {
    const P = a => [cx + rx * Math.cos(a * D2R), cy + ry * Math.sin(a * D2R)];
    const T = a => [-rx * Math.sin(a * D2R), ry * Math.cos(a * D2R)];
    const h = 4 / 3 * Math.tan(Math.abs(a1 - a0) * D2R / 4), sg = Math.sign(a1 - a0);
    const P0 = P(a0), P1 = P(a1), T0 = T(a0), T1 = T(a1);
    return [P0[0], P0[1], P0[0] + h * sg * T0[0], P0[1] + h * sg * T0[1],
            P1[0] - h * sg * T1[0], P1[1] - h * sg * T1[1], P1[0], P1[1]];
  }
  function ellipsePts(rx, ry, cy = 101.5) {
    return [...qarc(100, cy, rx, ry, 180, 90), ...qarc(100, cy, rx, ry, 90, 0),
            ...qarc(100, cy, rx, ry, 0, -90), ...qarc(100, cy, rx, ry, -90, -180)];
  }
  // 笑眼（∪ 形月牙）：深弧在下、浅唇收口，两个角点同高
  function crescentPts(hw, depth, lip, cy = 103.5) {
    return [...qarc(100, cy, hw, depth, 180, 90), ...qarc(100, cy, hw, depth, 90, 0),
            ...qarc(100, cy, hw, lip, 0, 90), ...qarc(100, cy, hw, lip, 90, 180)];
  }
  const SHAPES = {
    normal: ellipsePts(7.7, 13.8),          // 原形（近似 15x27 圆角矩形）
    wide:   ellipsePts(9.2, 16.4),          // 瞪圆（alert）
    happy:  crescentPts(9.5, 13.5, 2.9),    // ∪ 弧形笑眼
    narrow: ellipsePts(8.4, 6.2),           // 眯眼（疑虑/审视）
    dreamy: ellipsePts(7.7, 10.4, 103.2),   // 放松半闭（thinking）
    wink:   ellipsePts(3.2, 2.1),           // wink 竖缝
  };
  function pathFrom(P) {
    let d = 'M' + P[0].toFixed(2) + ' ' + P[1].toFixed(2);
    for (let s = 0; s < P.length; s += 8)
      d += 'C' + P[s + 2].toFixed(2) + ' ' + P[s + 3].toFixed(2) + ' '
         + P[s + 4].toFixed(2) + ' ' + P[s + 5].toFixed(2) + ' '
         + P[s + 6].toFixed(2) + ' ' + P[s + 7].toFixed(2);
    return d + 'Z';
  }
  /* ---------- 眨眼与 wink：确定性调度 ---------- */
  // 眨眼间隔序列只依赖 k（hash(k)），t 只决定处于第几段 —— 事件时刻稳定可复现
  function blinkAlpha(t) {
    let acc = 0.5;
    for (let k = 0; k < 16; k++) {
      const gap = hash(k * 91.7 + 13.7) ** 0.9 * 3.15 + 0.85;
      const u = t - acc;
      if (u < gap) {
        let a = u >= 0 && u < .15 ? 1 - Math.sin(u / .15 * Math.PI) * .92 : 1;
        if (k === 5 && u >= .34 && u < .46) a = Math.min(a, 1 - Math.sin((u - .34) / .12 * Math.PI) * .92); // 偶发双眨
        return a;
      }
      acc += gap;
    }
    return 1;
  }
  function winkAlpha(t, at) { // 320ms 单眼闭
    const u = t - at;
    return u < 0 || u > .32 ? 1 : Math.max(.04, 1 - Math.sin(u / .32 * Math.PI));
  }

  /* ---------- 注视（眼神方向平滑：k 随 t 渐入，确定化） ---------- */

  /* ---------- 粒子：LCG 种子预生成，闭式物理，事件驱动 ---------- */
  const SPARK_N = 34, PALETTE = ['#0ba46a', '#f4c34e', '#7fd7ae', '#0a9460', '#ffd97a', '#35c3bd'];
  const SPARK_EVENTS = [ // [发射时刻(storyTime), 威力 0–1]
    [26.5, 1], [27.1, .45], [19.66, .3],
  ];
  function buildSparks() {
    const defs = [];
    for (let i = 0; i < SPARK_N; i++) {
      const ang = i / SPARK_N * Math.PI * 2 + (hash(i * 3.7 + 11) - .5) * .6;
      defs.push({
        ang,                                       // 发射方向
        d: hash(i * 7.3 + 5) * .12,               // 发射延迟（同一波内）
        sp: 210 + hash(i * 5.1 + 23) * 130,       // 初速
        dr: .55 + hash(i * 2.9 + 41) * .4,        // 阻尼
        g: 300 + hash(i * 9.1 + 7) * 130,         // 重力
        r: i % 7 === 0 ? 5.2 + hash(i * 4.3) * 2 : 3.4 + hash(i * 6.7 + 3) * 2.6,
        star: i % 7 === 0,
        rot: hash(i * 8.3 + 17) * 360,
        vr: (hash(i * 1.7 + 29) - .5) * 520,
        c: PALETTE[i % PALETTE.length],
      });
    }
    return defs;
  }
  const SPARKS = buildSparks();
  const starPath = (() => {
    const n = [];
    for (let e = 0; e < 10; e++) {
      const a = -Math.PI / 2 + e * Math.PI / 5, s = e % 2 === 0 ? 1 : .42;
      n.push((Math.cos(a) * s).toFixed(3) + ' ' + (Math.sin(a) * s).toFixed(3));
    }
    return 'M' + n.join('L') + 'Z';
  })();
  let sparkEls = [];
  function ensureSparks(g) {
    if (sparkEls.length) return;
    sparkEls = SPARKS.map(() => {
      const el = document.createElementNS(NS, 'path');
      el.setAttribute('d', starPath);
      el.style.opacity = '0';
      g.appendChild(el);
      return el;
    });
  }
  function paintSparks(t, g) {
    ensureSparks(g);
    for (let i = 0; i < SPARK_N; i++) {
      const p = SPARKS[i], el = sparkEls[i];
      let x = 0, y = 0, r = .01, rot = 0, fade = 0;
      for (const [at, pow] of SPARK_EVENTS) {
        const u = t - at - p.d;
        if (u > 0 && u < 1.15) {
          const sp = p.sp * pow;
          const vx = Math.cos(p.ang) * sp, vy = Math.sin(p.ang) * sp - 60 * pow;
          x = Math.cos(p.ang) * sp * (1 - Math.exp(-p.dr * u)) / p.dr;
          y = vy * (1 - Math.exp(-p.dr * u)) / p.dr + p.g * pow * u * u * .5;
          r = p.r * pow * (1 - u / 1.15);
          fade = Math.min(u / .07, 1) * (1 - Math.max(0, (u - .55)) / .6);
          rot = p.rot + p.vr * u;
          break;                                   // 只取最近一波
        }
      }
      el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(1)}) scale(${Math.max(r, .01).toFixed(3)})`);
      el.setAttribute('fill', p.c);
      el.style.opacity = fade > .01 ? fade.toFixed(3) : '0';
    }
  }
  /* ---------- 事件时刻表（storyTime；电影时间 = story+6，story≥10 时） ---------- */
  const T = {
    DIZZY: 25.82, HOP: 19.62, WINK: 27.6,
  };
  // 各事件引发的 squash（挤）与 stretch（弹开）：与主 spring 相乘
  function eventSquash(t) {
    let sq = 0;
    sq += pulse(t - 26.55, .42) * .09;   // 旋转急停挤压
    sq -= pulse(t - 19.7, .18) * .05;    // hop 起跳拉伸
    return sq;
  }
  function eventSpin(t) {
    if (t < 25.82 || t > 26.59) return null;
    const u = (t - 25.82) / .77;
    return [360 * easeIO3(u), u]; // [总角度，进度]
  }
  function eventDizzy(t) { // 旋转后的晃晕：±7° 衰减摆动
    const u = t - 26.62;
    if (u < 0 || u > 1.5) return 0;
    return Math.sin(u * 17) * 7 * Math.exp(-u * 2.6);
  }
  function hopY(t, at, h = 26) {
    const u = t - at, w = .5;
    return u > 0 && u < w ? -4 * h * (u / w) * (1 - u / w) : 0;
  }

  /* ---------- 场景情绪 → 眼形/姿态参数 ---------- */
  // eye: [shapeFrom, shapeTo, mix]；posture 返回叠加在主 transform 上的偏移
  function moodAt(t) {
    if (t < 3.15) { // 登场：curious 左顾右盼
      const inP = easeIO3(progress(t, .12, .9));
      return {
        eye: ['normal', 'wide', Math.max(0, pulse(t - .5, .9)) * .7],
        tiltX: Math.sin(t * 1.9) * 4 * inP,          // 头左右张望
        bodyY: 0, lean: Math.sin(t * 1.1) * 2 * inP,
        lid: 1, browUp: 0,
      };
    }
    if (t < 6.25) { // 承诺：listening → suspicious（4.6s 听到“口头承诺”）
      const sus = easeIO3(progress(t, 4.55, .5)) * (1 - smooth(progress(t, 5.7, .55)));
      return {
        eye: sus > .5 ? ['normal', 'narrow', sus] : ['normal', 'dreamy', 1 - sus],
        tiltX: Math.sin(t * 1.4) * 2,
        bodyY: -sus * 5, lean: -sus * 3,             // 后仰
        lid: 1 - sus * .28,
      };
    }
    if (t < 10.2) { // 关注点：thinking 歪头
      const like = pulse(t - 8.9, .55);              // 点赞卡片时瞪眼
      return {
        eye: like > .25 ? ['dreamy', 'wide', like] : ['normal', 'dreamy', .6],
        tiltX: 9 * smooth(progress(t, 6.2, .8)) - 3,
        bodyY: 0, lean: 2,
        lid: 1 - .12 * (1 - like),
      };
    }
    if (t < 14.15) { // 停靠：working，安静注视小岛
      return { eye: ['normal', 'dreamy', .55], tiltX: 0, bodyY: 0, lean: 0, lid: .95 };
    }
    if (t < 17.3) { // 扫描：searching，快速扫视 + 前倾
      const sw = Math.sin(t * 7.2) * (t > 14.55 && t < 16.5 ? 1 : .3);
      return { eye: ['normal', 'wide', .35], tiltX: sw * 3, bodyY: 0, lean: 6, lid: 1, scan: true };
    }
    if (t < 20.25) { // 报告：proud 挺胸 + 19.6s 小跳
      const hop = hopY(t, 19.62, 26);
      return {
        eye: ['normal', 'happy', smooth(progress(t, 17.3, .7))],
        tiltX: Math.sin(t * .8) * 2, bodyY: hop, lean: -2,
        lid: .92,
        spark: 'mini',
      };
    }
    if (t < 24.25) { // 对比：alerting，眼神左右跳
      const side = Math.sin(t * 2.6) > 0 ? 1 : -1;
      return {
        eye: ['normal', 'wide', .55],
        tiltX: Math.sin(t * 2.6) * 4,
        bodyY: 0, lean: 0,
        lid: 1, gaze: [side * 14, -6],
      };
    }
    // 结尾：celebrate（旋转登场）→ wink → idle
    return {
      eye: t > 27.9 ? ['happy', 'dreamy', .75] : ['wide', 'happy', smooth(progress(t, 25.7, .8))],
      tiltX: Math.sin(t * .9) * 2, bodyY: 0, lean: 0,
      lid: 1,
      winkEye: t > T.WINK - .08 && t < T.WINK + .42 ? 'R' : null,
    };
  }

  /* ---------- 环绕小点（停靠 overlay，grok orbit 式） ---------- */
  let orbitEls = [];
  function ensureOrbit(g) {
    if (orbitEls.length) return;
    orbitEls = Array.from({ length: 4 }, () => {
      const el = document.createElementNS(NS, 'circle');
      el.setAttribute('r', '2.6');
      el.setAttribute('fill', '#0ba46a');
      el.style.opacity = '0';
      g.appendChild(el);
      return el;
    });
  }
  function paintOrbit(t, g, active) {
    ensureOrbit(g);
    const on = active && t > 10.9 && t < 13.1;
    const inP = easeIO3(progress(t, 10.9, .55)), outP = easeIO3(progress(t, 12.7, .4));
    const master = on ? inP * (1 - outP) : 0;
    orbitEls.forEach((el, i) => {
      const ph = t * 1.9 + i * Math.PI / 2;
      const r = 108 - 6 * Math.sin(ph * .5 + i);
      const x = Math.cos(ph) * r, y = Math.sin(ph) * r * .42 - 14;
      el.setAttribute('cx', x.toFixed(1));
      el.setAttribute('cy', y.toFixed(1));
      const depth = .55 + .45 * Math.sin(ph);          // 前后景深
      el.setAttribute('opacity', (master * depth).toFixed(3));
      el.setAttribute('r', (2.1 + depth * 1.3).toFixed(2));
    });
  }
  /* ---------- 主更新：返回 #mascot 的 transform，并绘制眼睛/耳罩/粒子/环绕点 ---------- */
  let fxBody=null,eyesG=null,eyeL=null,eyeR=null,cupL=null,cupR=null,mascotEl=null,sparkG=null,orbitG=null,inited=false;
  function init() {
    if (inited) return;
    mascotEl = $('mascot');
    const svg = mascotEl.querySelector('svg');
    fxBody = document.createElementNS(NS, 'g');
    while (svg.firstChild) fxBody.appendChild(svg.firstChild);
    svg.appendChild(fxBody);
    sparkG = document.createElementNS(NS, 'g');
    fxBody.appendChild(sparkG);
    orbitG = document.createElementNS(NS, 'g');
    fxBody.appendChild(orbitG);
    eyesG = $('eyes'); eyeL = $('eyeL'); eyeR = $('eyeR'); cupL = $('cupL'); cupR = $('cupR');
    inited = true;
  }
  let pointerRaw = null;
  function bindPointer(el) {
    el.addEventListener('pointermove', e => { pointerRaw = { x: e.clientX, y: e.clientY }; }, { passive: true });
    el.addEventListener('pointerleave', () => { pointerRaw = null; });
  }
  function paintEyes(t, mood, opt) {
    const [from, to, mix] = mood.eye, A = SHAPES[from], B = SHAPES[to], m = clamp(mix);
    // 注视 = 剧情设计目标 + 情绪内建偏移 + 指针（仅预览）
    let gx = 0, gy = 0;
    if (opt.gaze) {
      const amp = opt.gazeAmp ?? .12;
      gx += clamp(opt.gaze[0] * amp, -22, 22);
      gy += clamp(opt.gaze[1] * amp, -14, 14);
    }
    if (mood.gaze) { gx += mood.gaze[0]; gy += mood.gaze[1]; }
    if ((opt.scan || mood.scan)) { gx += Math.sin(t * 7.2) * 9; gy += 2; }
    if (opt.pointer && pointerRaw) {
      const r = mascotEl.getBoundingClientRect();
      gx += clamp((pointerRaw.x - (r.left + r.width / 2)) / (r.width * 1.6), -.6, .6) * 22;
      gy += clamp((pointerRaw.y - (r.top + r.height / 2)) / (r.height * 1.6), -.6, .6) * 14;
    }
    const k = 1 - Math.exp(-t * 5.2);   // 确定性平滑（起播渐入）
    gx *= k; gy *= k;
    const blink = blinkAlpha(t) * mood.lid;
    // 左右眼各自的本位偏移（形状库以 cx=100 构建）
    for (const [el, flip, cxOff] of [[eyeL, false, -12.5], [eyeR, true, 14.5]]) {
      let P = A.map((v, i) => v + (B[i] - v) * m);
      const winkM = mood.winkEye === 'R' && flip ? 1 - winkAlpha(t, T.WINK) : 0;
      if (winkM > 0) { const W = SHAPES.wink; P = P.map((v, i) => v + (W[i] - v) * winkM); }
      P = P.map((v, i) => i % 2 === 0 ? v + gx + cxOff : v + gy);
      el.setAttribute('d', pathFrom(P));
    }
    eyesG.setAttribute('transform', `translate(100 101) scale(1 ${blink.toFixed(4)}) translate(-100 -101)`);
  }
  function update(t, opt = {}) {
    init();
    if (opt.pointer && !update._bound) { bindPointer($('movie')); update._bound = true; }
    const mood = moodAt(t);
    if (t >= 24.25) mood.bodyY = (mood.bodyY || 0) + hopY(t, 27.0, 18);
    paintEyes(t, mood, opt);
    paintSparks(t, sparkG);
    paintOrbit(t, orbitG, opt.dock);
    // 耳罩抖动：待机微颤 + 旋转急停后的余摆
    let ear = Math.sin(t * 2.35) * .9;
    const du = t - 26.64;
    if (du > 0 && du < 1.6) ear += Math.sin(du * 24) * 3 * Math.exp(-du * 2.2);
    cupL.setAttribute('transform', `rotate(${(-ear).toFixed(2)} 32 97)`);
    cupR.setAttribute('transform', `rotate(${(ear * .85).toFixed(2)} 168 97)`);
    // squash & stretch：呼吸 + 事件挤压（与主 spring 相乘、体积守恒）
    const sq = eventSquash(t) + Math.sin(t * 3.3) * .012;
    const sqX = (1 + sq * .9).toFixed(4), sqY = (1 - sq).toFixed(4);
    const tilt = (mood.tiltX || 0) + (mood.lean || 0) * .4;
    fxBody.setAttribute('transform',
      `translate(100 101) translate(${((mood.lean || 0) * .7).toFixed(2)} ${(mood.bodyY || 0).toFixed(2)}) rotate(${tilt.toFixed(2)}) scale(${sqX} ${sqY}) translate(-100 -101)`);
    // 外层：主 pose 位移 + 基础 tilt + 晕摆 + 旋转特技
    let rot = (opt.tilt || 0) + mood.tiltX * .3;
    const dz = eventDizzy(t);
    if (dz) rot += dz;
    const spin = eventSpin(t);
    if (spin) rot += spin[0];
    return `translate(${(opt.x || 0).toFixed(3)}px,${(opt.y || 0).toFixed(3)}px) rotate(${rot.toFixed(3)}deg) scale(${(opt.s || 1).toFixed(5)})`;
  }
  window.QianleMascotFX = { update, moodAt, blinkAlpha, SHAPES, eyePath: (name = 'normal', dx = 0) => pathFrom(SHAPES[name].map((v, i) => i % 2 === 0 ? v + dx : v)) };
})();
