/*!
 * TagMultiSelect（CDN / 免构建版 · 紧凑文字胶囊）
 * 多选组件 — 与 SwipeCardStack 当前浅色白卡风格一致：
 * 白胶囊 / 绿色 #22c55e 选中态 / 果冻弹动 / 序号徽章 / 超限整排震动。
 * 样式由本文件自动注入 <head>，页面无需复制 CSS。
 * window.TagMultiSelect
 *
 * 使用：
 *   <tag-multi-select
 *     :options="options"      // [{ id, label, icon }] icon 可选 heart/star/pin/user/zap/music/camera/smile
 *     :max="4"                // 最多可选数量
 *     title="标题"
 *     @change="onChange"      // (selectedOptions) => 已选项数组
 *     @exceed="onExceed"      // (option) => 超出上限时触发
 *     @submit="onSubmit"      // (selectedOptions) => 点"就选这些"提交时触发（0 个时轻晃提醒）
 *     ref="ms"                // ref.clearAll() 清空
 *   />
 */
(function (global) {
  const { ref, reactive, computed } = global.Vue;

  /* ── 样式自注入（仅一次） ── */
  if (!document.getElementById('tms-style')) {
    const style = document.createElement('style');
    style.id = 'tms-style';
    style.textContent = [
      '.tms-wrap{position:relative;width:100%;height:100%;display:flex;flex-direction:column;justify-content:center;padding:16px 22px;-webkit-user-select:none;user-select:none;font-family:inherit}',
      '.tms-head{display:flex;align-items:center;gap:8px;padding:0 2px 18px}',
      '.tms-title{font-size:16px;font-weight:700;color:#111827;letter-spacing:.2px}',
      '.tms-count{margin-left:auto;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.9);border:1px solid rgba(31,41,55,.08);color:#8fa4b3;font-size:12px;font-weight:600;white-space:nowrap;transition:background .25s,color .25s,border-color .25s}',
      '.tms-count b{color:#22c55e;font-weight:800;display:inline-block;min-width:12px;text-align:center}',
      '.tms-count.tms-full{background:rgba(34,197,94,.12);border-color:rgba(34,197,94,.35);color:#16a34a}',
      '.tms-count.tms-flash{background:rgba(239,68,68,.12);border-color:rgba(239,68,68,.4);color:#ef4444}',
      '.tms-count.tms-flash b{color:#ef4444}',
      '.tms-num{animation:tms-num-pop .35s cubic-bezier(.34,1.56,.64,1)}',
      '@keyframes tms-num-pop{0%{transform:scale(1)}45%{transform:scale(1.55)}100%{transform:scale(1)}}',
      '.tms-clear{padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.9);border:1px solid rgba(31,41,55,.08);color:#6b7280;font-size:12px;font-weight:600;font-family:inherit;cursor:pointer;transition:background .25s,color .25s,transform .2s cubic-bezier(.34,1.56,.64,1)}',
      '.tms-clear:hover{background:#fff;color:#374151}',
      '.tms-clear:active{transform:scale(.92)}',
      '.tms-grid{display:flex;flex-wrap:wrap;gap:11px 10px}',
      '.tms-grid.tms-shaking{animation:tms-shake .5s cubic-bezier(.36,.07,.19,.97)}',
      '@keyframes tms-shake{10%,90%{transform:translateX(-2px)}20%,80%{transform:translateX(4px)}30%,50%,70%{transform:translateX(-6px)}40%,60%{transform:translateX(6px)}}',
      '.tms-pill{position:relative;display:inline-flex;align-items:center;gap:7px;padding:10px 15px;border-radius:999px;background:rgba(255,255,255,.92);border:1.5px solid rgba(31,41,55,.1);color:#374151;font-size:13.5px;font-weight:600;font-family:inherit;cursor:pointer;transition:background .22s,color .22s,border-color .22s,box-shadow .25s,transform .25s cubic-bezier(.34,1.56,.64,1)}',
      '.tms-pill:hover{background:#fff;border-color:rgba(31,41,55,.22);transform:translateY(-1px)}',
      '.tms-pill:active{transform:scale(.93)}',
      '.tms-pill.tms-bounce{animation:tms-jelly .5s cubic-bezier(.34,1.56,.64,1)}',
      '@keyframes tms-jelly{0%{transform:scale(1)}30%{transform:scale(1.14,.88)}55%{transform:scale(.94,1.07)}75%{transform:scale(1.05,.97)}100%{transform:scale(1)}}',
      '.tms-pill.tms-settle{animation:tms-settle .35s ease}',
      '@keyframes tms-settle{0%{transform:scale(1)}40%{transform:scale(.9)}100%{transform:scale(1)}}',
      '.tms-pill.tms-on{background:#22c55e;border-color:#22c55e;color:#fff;box-shadow:0 0 0 3px rgba(34,197,94,.18),0 6px 16px rgba(34,197,94,.28)}',
      '.tms-cico{width:15px;height:15px;display:inline-flex;opacity:.8}',
      '.tms-pill.tms-on .tms-cico{animation:tms-spin .45s cubic-bezier(.34,1.56,.64,1)}',
      '@keyframes tms-spin{from{transform:rotate(-180deg) scale(.4)}to{transform:rotate(0) scale(1)}}',
      '.tms-check{width:14px;height:14px;display:inline-flex;color:#fff;transform:scale(0);transform-origin:50% 50%;transition:transform .3s cubic-bezier(.34,1.56,.64,1)}',
      '.tms-check svg path{stroke-dasharray:24;stroke-dashoffset:24;transition:stroke-dashoffset .3s .08s ease}',
      '.tms-pill.tms-on .tms-check{transform:scale(1)}',
      '.tms-pill.tms-on .tms-check svg path{stroke-dashoffset:0}',
      '.tms-badge{position:absolute;top:-8px;right:-6px;min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:#16a34a;color:#fff;font-size:11px;font-weight:800;line-height:18px;text-align:center;box-shadow:0 3px 8px rgba(22,163,74,.4);animation:tms-order-pop .4s cubic-bezier(.34,1.56,.64,1)}',
      '@keyframes tms-order-pop{0%{transform:scale(0)}60%{transform:scale(1.3)}100%{transform:scale(1)}}',
      '.tms-submit{margin-top:20px;width:100%;display:flex;align-items:center;justify-content:center;gap:8px;padding:13px 0;border-radius:999px;background:rgba(255,255,255,.9);border:1.5px solid rgba(31,41,55,.1);color:#9ca3af;font-size:14.5px;font-weight:700;font-family:inherit;cursor:pointer;box-shadow:0 6px 18px rgba(31,41,55,.08);transition:background .25s,color .25s,border-color .25s,box-shadow .25s,transform .25s cubic-bezier(.34,1.56,.64,1)}',
      '.tms-submit.tms-ready{background:#22c55e;border-color:#22c55e;color:#fff;box-shadow:0 0 0 3px rgba(34,197,94,.18),0 8px 20px rgba(34,197,94,.3)}',
      '.tms-submit.tms-ready:hover{transform:translateY(-1px)}',
      '.tms-submit:active{transform:scale(.97)}',
      '.tms-sico{width:15px;height:15px;display:inline-flex}',
      '.tms-submit.tms-ready .tms-sico{animation:tms-spin .45s cubic-bezier(.34,1.56,.64,1)}',
    ].join('\n');
    document.head.appendChild(style);
  }

  const ICONS = {
    heart:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.7-9.8-9A5.6 5.6 0 0 1 12 6.2 5.6 5.6 0 0 1 21.8 12c-2.3 4.3-9.8 9-9.8 9z"/></svg>',
    star:   '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 16.9 5.9 20.4l1.5-6.8L2.2 9l6.9-.7z"/></svg>',
    pin:    '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
    user:   '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/></svg>',
    zap:    '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4.5 13.5H11L9.5 22 19 9.5h-6.5z"/></svg>',
    music:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
    camera: '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>',
    smile:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>',
    check:  '<svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  };

  global.TagMultiSelect = {
    name: 'TagMultiSelect',
    props: {
      options: { type: Array, required: true },  // [{ id, label, icon }]
      max:     { type: Number, default: 4 },     // 最多可选数量
      title:   { type: String, default: '多选一下' },
    },
    emits: ['change', 'exceed', 'submit'],
    template: [
      '<div class="tms-wrap">',
      '  <div class="tms-head">',
      '    <div class="tms-title">{{ title }}</div>',
      '    <div class="tms-count" :class="{ \'tms-full\': full, \'tms-flash\': flashing }">',
      '      已选 <b :key="selected.length" class="tms-num">{{ selected.length }}</b> / {{ max }}',
      '    </div>',
      '    <button type="button" class="tms-clear" @click="clearAll()">清空</button>',
      '  </div>',
      '  <div class="tms-grid" :class="{ \'tms-shaking\': shaking }">',
      '    <button v-for="opt in options" :key="opt.id" type="button"',
      '      class="tms-pill"',
      '      :class="{ \'tms-on\': isOn(opt.id), \'tms-bounce\': bounceMap[opt.id], \'tms-settle\': settleMap[opt.id] }"',
      '      @click="toggle(opt)">',
      '      <span class="tms-cico" v-if="opt.icon" v-html="ICONS[opt.icon] || \'\'"></span>',
      '      <span>{{ opt.label }}</span>',
      '      <span class="tms-check" v-show="isOn(opt.id)" v-html="ICONS.check"></span>',
      '      <span class="tms-badge" v-show="isOn(opt.id)">{{ orderOf(opt.id) }}</span>',
      '    </button>',
      '  </div>',
      '  <button type="button" class="tms-submit" :class="{ \'tms-ready\': selected.length > 0 }" @click="submit">',
      '    就选这些 <span class="tms-sico" v-html="ICONS.check"></span>',
      '  </button>',
      '</div>',
    ].join('\n'),
    setup(props, { emit }) {
      const selected = ref([]);                 // 按选择顺序存放的 option id
      const bounceMap = reactive({});           // 选中弹跳动画开关
      const settleMap = reactive({});           // 取消时塌陷动画开关
      const shaking = ref(false);               // 超限整排震动
      const flashing = ref(false);              // 计数胶囊红闪
      const full = computed(() => selected.value.length >= props.max);

      const publicOpt = (id) => {
        const o = (props.options || []).find(o => o.id === id) || { id: id };
        return { id: o.id, label: o.label, icon: o.icon };
      };
      const isOn = (id) => selected.value.indexOf(id) !== -1;
      const orderOf = (id) => {
        const i = selected.value.indexOf(id);
        return i === -1 ? 0 : i + 1;
      };

      function retrigger(map, id, ms) {
        map[id] = false;
        void document.body.offsetWidth;         // 强制重排以重启动画
        map[id] = true;
        setTimeout(() => { map[id] = false; }, ms);
      }

      function flashLimit() {
        shaking.value = false;
        flashing.value = false;
        void document.body.offsetWidth;
        shaking.value = true;
        flashing.value = true;
        setTimeout(() => { shaking.value = false; flashing.value = false; }, 550);
      }

      function toggle(opt) {
        const id = opt.id;
        if (isOn(id)) {
          // 取消：塌一下回去
          selected.value = selected.value.filter(x => x !== id);
          retrigger(settleMap, id, 380);
          emit('change', selected.value.map(publicOpt));
          return;
        }
        if (selected.value.length >= props.max) {
          // 超上限：整排 shake + 计数红闪
          flashLimit();
          emit('exceed', publicOpt(id));
          return;
        }
        // 选中：果冻弹跳 + 打勾划出 + 序号徽章 pop
        selected.value = [...selected.value, id];
        retrigger(bounceMap, id, 520);
        emit('change', selected.value.map(publicOpt));
      }

      function submit() {
        if (!selected.value.length) {
          // 一个都没选：整排轻晃 + 计数红闪提醒
          flashLimit();
          return;
        }
        emit('submit', selected.value.map(publicOpt));
      }

      function clearAll(silent) {
        selected.value.slice().forEach((id, i) => {
          setTimeout(() => { retrigger(settleMap, id, 380); }, i * 40);
        });
        selected.value = [];
        if (!silent) emit('change', []);
      }

      return {
        ICONS, selected, bounceMap, settleMap, shaking, flashing, full,
        isOn, orderOf, toggle, clearAll, submit,
      };
    },
  };
})(window);
