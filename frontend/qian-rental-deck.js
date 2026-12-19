/*!
 * QianRentalDeck（复用原版叠卡与飞出动画）
 * 与 SwipeCardStack.vue 逻辑一致，供普通 <script> + Vue3 全局构建使用。
 * window.QianRentalDeck
 */
(function (global) {
  const { ref, watch, onMounted, onBeforeUnmount, nextTick } = global.Vue;

  const DEFAULT_GRADIENTS = [
    'linear-gradient(160deg,#8b5cf6 0%,#6d28ff 45%,#312e81 100%)',
    'linear-gradient(160deg,#f59e0b 0%,#ef4444 55%,#7c2d12 100%)',
    'linear-gradient(160deg,#34d399 0%,#0d9488 55%,#134e4a 100%)',
    'linear-gradient(160deg,#38bdf8 0%,#2563eb 55%,#1e1b4b 100%)',
  ];
  const ICONS = {
    undo:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    info:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/></svg>',
    user:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/></svg>',
    heart: '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.7-9.8-9A5.6 5.6 0 0 1 12 6.2 5.6 5.6 0 0 1 21.8 12c-2.3 4.3-9.8 9-9.8 9z"/></svg>',
    pin:   '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
    star:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 16.9 5.9 20.4l1.5-6.8L2.2 9l6.9-.7z"/></svg>',
    check: '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 12.5l5 5L20 6.5"/></svg>',
    x:     '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  };
  const mixRGB = (a, b, t) =>
    'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';

  global.QianRentalDeck = {
    name: 'QianRentalDeck',
    props: {
      cards:     { type: Array, required: true },
      startIndex:{ type:Number, default:0 },
      interactive:{type:Boolean,default:true},
      allowSwipe:{type:Function,default:null},
      visible:   { type: Number, default: 3 },    // 同时叠几张卡
      overlay:   { type: Boolean, default: true },
      threshold: { type: Number, default: 0.42 },
      rotation:  { type: Number, default: 0.075 },
      autoDemo:  { type: Boolean, default: false },
      showHint:  { type: Boolean, default: true },
    },
    emits: ['swipe-left', 'swipe-right', 'swipe-up', 'drag-move'],
    template: [
      '<div class="scs-wrap">',
      '  <div ref="stageEl" class="scs-stage" @pointerdown="onPointerDown">',
      '    <div v-for="(c, idx) in stack" :key="c._id" :data-cid="c._id" class="scs-card" :data-depth="idx">',
      '      <template v-if="c.type === \'select\'">',
      '        <slot name="card" :card="c" :gen="c._gen"></slot>',
      '      </template>',
      '      <template v-else>',
      '      <div class="scs-photo" :style="{ background: c.fallback }">',
      '        <img v-if="c.image && !c._broken" :src="c.image" alt="" draggable="false" @error="c._broken = true" />',
      '        <div v-if="mascotSrc(c)" class="scs-mascot-wrap" :class="\'mood-\' + c.mood" aria-hidden="true">',
      '          <img class="scs-mascot" :src="mascotSrc(c)" alt="" draggable="false" />',
      '        </div>',
      '      </div>',
      '      <div v-if="c.overlay && overlay" class="scs-tint"></div>',
      '      <div class="scs-topbar">',
      '        <span class="scs-tico" v-html="ICONS.undo"></span>',
      '        <span class="scs-tico" v-html="ICONS.info"></span>',
      '      </div>',
      '      <div class="scs-info">',
      '        <div class="scs-name">{{ c.title }}</div>',
      '        <div class="scs-stats">',
      '          <span v-for="(s, i) in c.stats" :key="i" class="scs-s">',
      '            <span v-if="s.icon" class="scs-sico" v-html="ICONS[s.icon] || \'\'"></span>{{ s.text }}',
      '          </span>',
      '        </div>',
      '        <div v-if="c.date" class="scs-date">{{ c.date }}</div>',
      '      </div>',
      '      <div class="scs-fabs">',
      '        <button type="button" class="scs-fab scs-nope" aria-label="decline" @click="onFab(-1)"><span class="scs-fico" v-html="ICONS.x"></span></button>',
      '        <button type="button" class="scs-fab scs-like" aria-label="approve" @click="onFab(1)"><span class="scs-fico" v-html="ICONS.heart"></span></button>',
      '      </div>',
      '      </template>',
      '    </div>',
      '  </div>',
      '  <button v-if="autoDemo" class="scs-autobtn" :class="{ \'scs-on\': autoOn }" @click="toggleAuto">{{ autoOn ? \'⏸ 停止演示\' : \'▶ 自动演示\' }}</button>',
      '  <div v-if="showHint" class="scs-hint">拖拽卡片左右滑动 · 键盘 ← / → 也可以</div>',
      '</div>',
    ].join('\n'),
    setup(props, { emit }) {
      const stageEl = ref(null);
      const stack = ref([]);
      const autoOn = ref(false);
      // 通过 data-cid 属性查找卡片元素（函数式 ref 在免构建模板里不触发，弃用）
      const cardEls = {
        get: (id) => stageEl.value ? stageEl.value.querySelector('[data-cid="' + id + '"]') : null,
      };
      let uid = 0, queuePos = 0;
      let activeId = null, dragging = false, dx = 0, dy = 0, startX = 0, startY = 0;
      let autoTimer = null, flyTimer = null, simFrame = null;
      let moved = false, downAt = 0, moodTimer = null;

      function normalize(card, i) {
        return {
          id: card.id,
          type: card.type || 'normal',          // 'normal' | 'select'（select 卡由插槽自定义内容）
          title: card.title ?? card.name ?? '',
          image: card.image || '',
          fallback: card.fallback || DEFAULT_GRADIENTS[i % DEFAULT_GRADIENTS.length],
          stats: Array.isArray(card.stats) ? card.stats : [],
          date: card.date || '',
          overlay: card.overlay !== false,
          mascot: card.mascot || null,
          mood: 'idle',
          _id: card.id != null ? 'k' + card.id : '_auto_' + (++uid),
          _gen: 0,                              // 轮回代数：select 卡每次滑走再回来 +1，内容即"换新"
          _broken: false,
        };
      }
      function mascotSrc(c) {
        if (!c || !c.mascot || !c.mood) return '';
        return c.mascot[c.mood] || c.mascot.idle || '';
      }
      function publicCard(c) {
        return { id: c.id, title: c.title, image: c.image, stats: c.stats, date: c.date, fallback: c.fallback, mascot: c.mascot, mood: c.mood };
      }

      function buildStack(at = props.startIndex) {
        uid = 0;
        const src = props.cards || [];
        const start = Math.max(0,Math.min(src.length-1,Number.isInteger(at)?at:0));
        stack.value = Array.from({length:Math.min(src.length,Math.max(1,props.visible))},(_,i)=>normalize(src[(start+i)%src.length],start+i));
        queuePos = start+stack.value.length;
        nextTick(() => layoutResting());
      }
      function nextSource() {
        const src = props.cards || [];
        if (!src.length) return null;
        const c = normalize(src[queuePos % src.length], queuePos);
        queuePos++;
        return c;
      }

      function placeBack(el, depth) {
        el.dataset.depth = String(depth);
        el.style.zIndex = String(100 - depth);
        if (depth <= 0) { el.style.transform = 'translateY(0) scale(1)'; return; }
        const s = 1 - depth * 0.04;
        const peek = 0.85 * stageEl.value.clientHeight * (1 - s) + 6;
        el.style.transition = 'transform .35s cubic-bezier(.22,1,.36,1)';
        el.style.transform = 'translateY(-' + peek + 'px) scale(' + s + ')';
      }
      function layoutResting() {
        stack.value.forEach((c, i) => {
          const el = cardEls.get(c._id);
          if (el) placeBack(el, i);
        });
      }

      const flyThreshold = () => stageEl.value.clientWidth * props.threshold;

      function resetButtons(el) {
        el.querySelectorAll('.scs-fab').forEach(b => {
          b.style.transform = ''; b.style.background = '';
          b.style.color = ''; b.style.boxShadow = '';
        });
      }

      function updateVisual() {
        const card = stack.value[0];
        const el = cardEls.get(card._id);
        if (!el) return;
        el.style.transform = 'translate(' + dx + 'px, ' + dy * 0.25 + 'px) rotate(' + dx * props.rotation + 'deg)';

        const W = stageEl.value.clientWidth;
        const p = Math.min(Math.abs(dx) / flyThreshold(), 1);
        const ease = Math.min(Math.abs(dx) / (flyThreshold() * 0.55), 1);
        const nope = el.querySelector('.scs-nope');
        const like = el.querySelector('.scs-like');
        const mascotWrap = el.querySelector('.scs-mascot-wrap');
        if (mascotWrap) mascotWrap.style.transform = 'translate(' + dx * 0.18 + 'px, ' + dy * 0.08 + 'px) rotate(' + dx * 0.025 + 'deg)';
        if (dx < -2) {
          nope.style.transform = 'translate(' + W * 0.26 * ease + 'px, 0) scale(' + (1 + 1.15 * ease) + ')';
          nope.style.background = mixRGB([255,255,255], [255,77,109], ease);
          nope.style.color = mixRGB([28,27,34], [255,255,255], ease);
          like.style.transform = ''; like.style.background = '';
          like.style.color = ''; like.style.boxShadow = '';
        } else if (dx > 2) {
          like.style.transform = 'translate(' + -W * 0.26 * ease + 'px, 0) scale(' + (1 + 1.15 * ease) + ')';
          like.style.background = mixRGB([109,40,255], [157,107,255], ease);
          like.style.boxShadow = '0 0 0 ' + Math.round(8 * ease) + 'px rgba(157,107,255,' + (0.25 * ease).toFixed(3) + ')';
          nope.style.transform = ''; nope.style.background = ''; nope.style.color = '';
        } else {
          resetButtons(el);
        }

        const behind = stack.value[1] && cardEls.get(stack.value[1]._id);
        if (behind) {
          const s0 = 0.96;
          const y0 = 0.85 * stageEl.value.clientHeight * (1 - s0) + 6;
          behind.style.transform = 'translateY(' + y0 * (1 - p) + 'px) scale(' + (s0 + (1 - s0) * p) + ')';
        }

        emit('drag-move', { card: publicCard(card), dx: dx, progress: p });
      }

      function flyOut(direction) {
        const card = stack.value[0];
        card.mood = direction < 0 ? 'shy' : 'happy';
        const el = cardEls.get(card._id);
        const W = stageEl.value.clientWidth;
        el.classList.add('scs-dragging');
        emit(direction < 0 ? 'swipe-left' : 'swipe-right', publicCard(card));

        const behind = stack.value[1] && cardEls.get(stack.value[1]._id);
        if (behind) {
          behind.style.transition = 'transform .35s cubic-bezier(.22,1,.36,1)';
          behind.style.transform = 'translateY(0) scale(1)';
        }
        el.style.transition = 'transform .45s cubic-bezier(.3,.1,.4,1), opacity .45s';
        const rot = direction * (14 + Math.random() * 8);
        el.style.transform = 'translate(' + direction * W * 0.9 + 'px, ' + (dy * 0.3 + 40) + 'px) rotate(' + rot + 'deg)';
        el.style.opacity = '0';

        flyTimer = setTimeout(async () => {
          if(!stageEl.value)return;
          const recycled = stack.value.shift();
          const fresh = nextSource();
          if (fresh) {
            Object.assign(recycled, {
              id: fresh.id, title: fresh.title, image: fresh.image, fallback: fresh.fallback,
              stats: fresh.stats, date: fresh.date, overlay: fresh.overlay, _broken: false,
              mascot: fresh.mascot, mood: 'idle',
              type: fresh.type,
              _gen: recycled._gen + 1,           // 代数 +1：select 卡轮回即重置为全新状态
            });
            stack.value = [...stack.value, recycled];
          }
          await nextTick();
          const el2 = cardEls.get(recycled._id);
          if(!el2)return;
          el2.classList.remove('scs-dragging');
          resetButtons(el2);
          el2.style.transition = 'none';
          el2.style.opacity = '1';
          layoutResting();
          el2.getBoundingClientRect();
          activeId = null;
        }, 460);
      }

      /* 上滑飞出：多选卡"提交"用，方向向上，背后卡补位 */
      function flyOutUp() {
        const card = stack.value[0];
        card.mood = 'happy';
        const el = cardEls.get(card._id);
        const H = stageEl.value.clientHeight;
        el.classList.add('scs-dragging');
        emit('swipe-up', publicCard(card));

        const behind = stack.value[1] && cardEls.get(stack.value[1]._id);
        if (behind) {
          behind.style.transition = 'transform .35s cubic-bezier(.22,1,.36,1)';
          behind.style.transform = 'translateY(0) scale(1)';
        }
        el.style.transition = 'transform .45s cubic-bezier(.3,.1,.4,1), opacity .45s';
        el.style.transform = 'translate(0, -' + Math.round(H * 0.95) + 'px) rotate(' + (-4 - Math.random() * 4).toFixed(1) + 'deg)';
        el.style.opacity = '0';

        flyTimer = setTimeout(async () => {
          if(!stageEl.value)return;
          const recycled = stack.value.shift();
          const fresh = nextSource();
          if (fresh) {
            Object.assign(recycled, {
              id: fresh.id, title: fresh.title, image: fresh.image, fallback: fresh.fallback,
              stats: fresh.stats, date: fresh.date, overlay: fresh.overlay, _broken: false,
              mascot: fresh.mascot, mood: 'idle',
              type: fresh.type,
              _gen: recycled._gen + 1,         // 代数 +1：select 卡轮回即重置为全新状态
            });
            stack.value = [...stack.value, recycled];
          }
          await nextTick();
          const el2 = cardEls.get(recycled._id);
          if(!el2)return;
          el2.classList.remove('scs-dragging');
          resetButtons(el2);
          el2.style.transition = 'none';
          el2.style.opacity = '1';
          layoutResting();
          el2.getBoundingClientRect();
          activeId = null;
        }, 460);
      }

      /* 免手势直接上滑飞出顶卡（模板 ref 方法） */
      function swipeUp() {
        if (activeId || !stack.value.length) return false;
        activeId = stack.value[0]._id;
        flyOutUp();
        return true;
      }

      function springBack() {
        const card = stack.value[0];
        const el = cardEls.get(card._id);
        el.classList.remove('scs-dragging');
        el.style.transition = 'transform .35s cubic-bezier(.22,1.4,.36,1)';
        el.style.transform = 'translateY(0) scale(1)';
        resetButtons(el);
        clearTimeout(moodTimer);
        moodTimer = setTimeout(() => { card.mood = 'idle'; }, 700);
        stack.value.forEach((c, i) => {
          if (i > 0) { const e = cardEls.get(c._id); if (e) placeBack(e, i); }
        });
        setTimeout(() => { activeId = null; }, 200);
      }

      function onPointerDown(e) {
        if(!props.interactive || (props.allowSwipe && !props.allowSwipe(publicCard(stack.value[0]))))return;
        if(e.target.closest('button,input,textarea,select,a,[data-no-swipe]'))return;
        if (activeId || !stack.value.length) return;
        if (e.target.closest('.scs-fab')) return;
        if (e.target.closest('.tms-wrap')) return;   // 多选卡上的操作不触发滑卡拖拽
        const top = stack.value[0];
        activeId = top._id; dragging = true;
        startX = e.clientX; startY = e.clientY;
        moved = false; downAt = performance.now();
        const el = cardEls.get(top._id);
        el.classList.add('scs-dragging');
        el.setPointerCapture && el.setPointerCapture(e.pointerId);
      }
      function onPointerMove(e) {
        if (!dragging || !activeId) return;
        dx = e.clientX - startX;
        dy = e.clientY - startY;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
        updateVisual();
      }
      function onPointerUp() {
        if (!dragging || !activeId) return;
        dragging = false;
        const el = cardEls.get(activeId);
        el.classList.remove('scs-dragging');
        if (Math.abs(dx) > flyThreshold()) flyOut(Math.sign(dx));
        else {
          if (!moved && performance.now() - downAt < 500) {
            const card = stack.value[0];
            clearTimeout(moodTimer);
            card.mood = 'peek';
            moodTimer = setTimeout(() => { card.mood = 'idle'; }, 1200);
          }
          springBack();
        }
        dx = dy = 0;
      }

      function simulateSwipe(direction) {
        if(!props.interactive || (props.allowSwipe && !props.allowSwipe(publicCard(stack.value[0]))))return false;
        if (activeId || !stack.value.length) return false;
        const top = stack.value[0];
        top.mood = direction < 0 ? 'shy' : 'happy';
        activeId = top._id; dragging = true;
        cardEls.get(top._id).classList.add('scs-dragging');
        const target = flyThreshold() * 1.35 * direction;
        const dur = 850, t0 = performance.now();
        (function step(now) {
          const t = Math.min((now - t0) / dur, 1);
          const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          dx = target * ease;
          dy = Math.sin(t * Math.PI) * -14;
          updateVisual();
          if (t < 1) simFrame = requestAnimationFrame(step);
          else {
            dragging = false;
            cardEls.get(activeId).classList.remove('scs-dragging');
            flyOut(direction);
            dx = dy = 0;
          }
        })(t0);
        return true;
      }
      function onFab(dir) { simulateSwipe(dir); }

      function autoLoop() {
        const dirs = [1, -1];
        let i = 0;
        (function tick() {
          if (!autoOn.value) return;
          if (simulateSwipe(dirs[i % dirs.length])) i++;
          autoTimer = setTimeout(tick, 2100);
        })();
      }
      function toggleAuto() {
        autoOn.value = !autoOn.value;
        if (autoOn.value) autoLoop();
        else clearTimeout(autoTimer);
      }
      function resetMood() {
        clearTimeout(moodTimer);
        if (stack.value[0]) stack.value[0].mood = 'idle';
      }

      function onKey(e) {
        if(!props.interactive || e.target.closest('input,textarea,select,button,[contenteditable=true]'))return;
        if (activeId || autoOn.value) return;
        if (e.key === 'ArrowLeft') simulateSwipe(-1);
        if (e.key === 'ArrowRight') simulateSwipe(1);
      }

      watch(() => props.cards, () => buildStack());
      onMounted(() => {
        buildStack();
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('keydown', onKey);
      });
      onBeforeUnmount(() => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('keydown', onKey);
        clearTimeout(autoTimer);
        clearTimeout(moodTimer);clearTimeout(flyTimer);cancelAnimationFrame(simFrame);
      });

      return {
        ICONS, mascotSrc, stageEl, stack, autoOn,
        onPointerDown, onFab, toggleAuto,
        swipeLeft: () => simulateSwipe(-1),
        swipeRight: () => simulateSwipe(1),
        swipeUp,
        isBusy: () => !!activeId,
        reset: () => buildStack(),
        goTo: index => { if(activeId)return false; buildStack(index); return true; },
        resetMood,
      };
    },
  };
})(window);
