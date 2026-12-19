(async function(){ await QianArchive.ready();
document.getElementById('app').innerHTML = "<div class=\"phone-box\">\n<qian-workbench ref=\"workbench\" v-show=\"phase === 'chat'\" :active=\"phase === 'chat'\" :concerns=\"requirementSummary\" @back=\"backToSplash\" @new-lease=\"startNewLease\"></qian-workbench>\r\n    <!-- 阶段一 + 二：打招呼 / 转场 -->\r\n    <div class=\"greet\" :class=\"{ push: transiting }\" v-show=\"phase === 'greet'\">\r\n      <div class=\"hi-bubble pop\" v-show=\"greetIn\">Hi,《签了吗？》<span class=\"tail\"></span></div>\r\n      <button class=\"btn-continue rise\" type=\"button\" @click=\"startTransition\">Continue</button>\r\n      <button class=\"btn-new-lease\" type=\"button\" @click=\"startNewLease\">新开一份</button>\r\n    </div>\r\n\r\n    <!-- 阶段三：滑卡 Demo（transiting 时同款推镜放大） -->\r\n    <qian-requirements ref=\"requirements\" v-if=\"phase === 'cards'\" :transiting=\"transiting\" @answer=\"onRequirementAnswer\" @progress=\"onRequirementProgress\" @complete=\"goSplash\"></qian-requirements>\n    <div class=\"splash\" :class=\"{ settle: splashIn }\" v-show=\"phase === 'splash'\">\r\n      <div class=\"bg-tint\" ref=\"bgTint\"></div>\r\n\r\n      <div class=\"scene\" ref=\"scene\">\r\n        <div class=\"glow\" ref=\"glow\"></div>\r\n\r\n        <!-- App 图标 -->\r\n        <div class=\"icon-pop\" ref=\"iconPop\">\r\n          <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\r\n            <rect x=\"5\" y=\"4\" width=\"14\" height=\"10\" rx=\"2.5\"/>\r\n            <path d=\"M3.5 12.5L8 16.5h8l4.5-4\"/>\r\n            <path d=\"M3.5 12.5v3A2.5 2.5 0 0 0 6 18h12a2.5 2.5 0 0 0 2.5-2.5v-3\"/>\r\n          </svg>\r\n        </div>\r\n\r\n        <!-- 纸箱与卡片 -->\r\n        <div class=\"box-wrap\" ref=\"boxWrap\">\r\n          <div class=\"flap-back fb-l\"></div>\r\n          <div class=\"flap-back fb-r\"></div>\r\n\r\n          <div class=\"cards\">\r\n            <div class=\"card c-left\" ref=\"cardL\" @click=\"onSplashCard('L')\">\r\n              <div class=\"card-in\">\r\n                <span class=\"shine\"></span>\r\n                <span class=\"cico ico-blue\">\r\n                  <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\r\n                    <rect x=\"6\" y=\"3\" width=\"12\" height=\"18\" rx=\"2\"/>\r\n                    <path d=\"M9.5 8h5M9.5 11.5h5\"/>\r\n                    <circle cx=\"12\" cy=\"16\" r=\"1.6\" fill=\"currentColor\" stroke=\"none\"/>\r\n                  </svg>\r\n                </span>\r\n                <span>\r\n                  <div class=\"ct\">合同速读</div>\r\n                  <div class=\"cs\">重点条款自动提出来</div>\r\n                </span>\r\n              </div>\r\n            </div>\r\n\r\n            <div class=\"card c-right\" ref=\"cardR\" @click=\"onSplashCard('R')\">\r\n              <div class=\"card-in\">\r\n                <span class=\"shine\"></span>\r\n                <span class=\"cico ico-green\">\r\n                  <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\r\n                    <circle cx=\"12\" cy=\"12\" r=\"8\"/>\r\n                    <circle cx=\"12\" cy=\"12\" r=\"4.5\"/>\r\n                    <circle cx=\"12\" cy=\"12\" r=\"1.2\" fill=\"currentColor\" stroke=\"none\"/>\r\n                  </svg>\r\n                </span>\r\n                <span>\r\n                  <div class=\"ct\">关注点跟踪</div>\r\n                  <div class=\"cs\">在意的每条都有回应</div>\r\n                </span>\r\n              </div>\r\n            </div>\r\n\r\n            <div class=\"card c-main\" ref=\"cardM\" @click=\"onSplashCard('M')\">\r\n              <div class=\"card-in\">\r\n                <span class=\"shine\"></span>\r\n                <span class=\"cico ico-purple\">\r\n                  <svg viewBox=\"0 0 24 24\" fill=\"currentColor\">\r\n                    <path d=\"M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H12l-4.2 3.6c-.6.5-1.3 0-1.3-.7V16H6.5A2.5 2.5 0 0 1 4 13.5z\"/>\r\n                  </svg>\r\n                </span>\r\n                <span>\r\n                  <div class=\"ct\">签前确认清单</div>\r\n                  <div class=\"cs\">按你的关注点生成</div>\r\n                </span>\r\n              </div>\r\n            </div>\r\n          </div>\r\n\r\n          <div class=\"box-front\">\r\n            <div class=\"box-face\"></div>\r\n            <div class=\"flap f-l\"></div>\r\n            <div class=\"flap f-r\"></div>\r\n            <div class=\"box-mouth\"></div>\r\n          </div>\r\n        </div>\r\n\r\n        <!-- 标题与按钮 -->\r\n        <div class=\"hero\">\r\n          <h1 ref=\"heroTitle\">\r\n            <span class=\"w\">开始</span> <span class=\"w\">体验</span> <span class=\"w\">功能</span>\r\n          </h1>\r\n          <div class=\"sub\" ref=\"heroSub\">把沟通里的口头承诺，变成合同里可核对的条款。</div>\r\n          <button type=\"button\" class=\"btn btn-main\" ref=\"btnMain\" @click=\"enterChat\">开始使用</button>\r\n          <button type=\"button\" class=\"btn btn-ghost\" ref=\"btnGhost\" @click=\"enterChat\">看看都能帮你做什么</button>\r\n        </div>\r\n      </div>\r\n\r\n      <!-- 状态栏 & Home 条：页面本身即手机屏，不再套手机壳 -->\r\n    </div>\r\n\r\n    <!-- 顶部进度条（贯穿全程） -->\r\n    <div class=\"topbar\" v-show=\"phase !== 'chat'\">\r\n      <svg class=\"chev\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 5l-7 7 7 7\"/></svg>\r\n      <div class=\"bar-track\">\r\n        <div class=\"bar-fill\" :style=\"{ width: progress + '%' }\"></div>\r\n        <div class=\"bar-knob\" :style=\"{ left: knobLeft }\"></div>\r\n      </div>\r\n    </div>\r\n\r\n    <!-- 转场白闪 -->\r\n    <div class=\"flash\" :class=\"{ on: flashOn }\"></div>\r\n\r\n    <!-- 玩偶（独立组件 <mascot-blob>）：动效全在组件里。\r\n         greet：docked 居中大只；cards / splash：fixed 浮标，可拖拽、可戳（splash 默认停在左上角） -->\r\n    <div\r\n      class=\"mascot-slot\" v-show=\"phase !== 'chat'\"\r\n      :class=\"{ 'is-greet': phase === 'greet', 'is-float': phase !== 'greet', 'is-splash': phase === 'splash' }\">\r\n      <mascot-blob\r\n        ref=\"mascotRef\"\r\n        :mode=\"phase === 'greet' ? 'docked' : 'float'\"\r\n        :size=\"phase === 'splash' ? 112 : null\"\r\n        :draggable=\"phase === 'greet' ? null : ''\"\r\n        :clickable=\"phase === 'greet' ? '' : null\"\r\n        :idle-cycle=\"phase === 'cards' ? '' : null\"\r\n        @mascot-drag-end=\"onMascotDragEnd\"\r\n        follow-pointer></mascot-blob>\r\n    </div>\r\n  </div>\r\n";
const { createApp } = Vue;

const app = createApp({
  components: { SwipeCardStack, TagMultiSelect, QianWorkbench, QianRequirements },
  data() {
    return {
      archive: QianArchive.state,
      phase: location.hash === '#chat' ? 'chat' : 'greet',
      selectedConcerns: [],          // greet → cards → splash
      greetIn: false,          // 打招呼入场
      transiting: false,       // 转场中（锁按钮 + 推镜）
      flashOn: false,          // 白闪
      splashIn: false,         // splash 层落定动画开关
      splashStarted: false,    // splash 时间轴只跑一次
      splashFocus: null,       // 当前弹到正上方展示的卡（'L'|'R'|'M'|null）
      progress: 4,             // 顶部进度条
      /* 签了吗 · 5 张固定卡（严格按用户截图）：3 张关注点问题左右滑 → 1 张费用多选 → 1 张总结
         type: 'select' 走组件 slot 通道；no/sub/chip 为问题卡的编号/说明/标签胶囊 */
      cards: [
        { id: 1, type: 'select', kind: 'swipe',  frame: 'question', no: '01',
          question: '押金什么时候退？', sub: '退还时间，扣款名目，都想写清楚。', chip: '押金速还' },
        { id: 2, type: 'select', kind: 'swipe',  frame: 'question', no: '02',
          question: '租期内会涨租吗？', sub: '固定租期与租金调整，是否约定明确。', chip: '租金调整' },
        { id: 3, type: 'select', kind: 'swipe',  frame: 'question', no: '03',
          question: '提前退租能转租吗？', sub: '沟通里答应的，合同里也要找到。', chip: '提前退租' },
        { id: 4, type: 'select', kind: 'select', question: '哪些费用想重点看?' },
        { id: 5, type: 'select', kind: 'swipe',  frame: 'report' },
      ],
      /* 卡4 多选选项（按截图：物业费/水电费/燃气费/网络费） */
      feeOptions: [
        { id: 'wuye',  label: '物业费', icon: 'star' },
        { id: 'water', label: '水电费', icon: 'zap' },
        { id: 'gas',   label: '燃气费', icon: 'zap' },
        { id: 'net',   label: '网络费', icon: 'music' },
      ],
      focusCount: 0,        // 用户累计选中的关注点（♥ / 多选子项），总结卡显示
      moodFull: false,      // 多选是否已选满 4 个（选满庆祝只触发一次）
      splashMascotMoved: false,   // 启动页玩偶是否被用户拖走（拖走后窗口变化不再拉回停靠位）
      newLeaseBusy: false,
    };
  },
  watch: { phase: { immediate:true, handler(value) { QianArchive.setUi({stage:value}); } } },
  computed: {
    requirementSummary() { return QianReviewConfig.cards.filter(c=>this.archive.requirements[c.id]?.answerState==='answered'&&this.archive.requirements[c.id]?.active!==false).map(c=>QianReviewConfig.describe(c.id,this.archive.requirements[c.id])); },
    knobLeft() {
      const pct = Math.max(4, Math.min(96, this.progress));
      return 'calc(' + pct + '% - ' + Math.min(32, pct * 0.4).toFixed(0) + 'px)';
    },
  },
  methods: {
    onRequirementProgress(index){this.progress=42+Math.min(8,index)*6.75;this.pulseKnob();},
    onRequirementAnswer(event){this.stopThink();if(event.direction==='right')this.celebrate();else this.setMascot('idle','记下你的选择啦~',1300);this.startThinkIdle();},
    enterChat() { this.stopThink(); this.phase = 'chat'; this.$nextTick(() => this.$refs.workbench.syncMascot()); },
    backToSplash() { this.phase = 'splash'; this.splashIn = true; this.$nextTick(() => { this.anchorSplashMascot(); this.startSplash(); }); },
    async startNewLease() {
      if (this.newLeaseBusy) return;
      if (!window.confirm('新开一份会清除当前租约的需求、上传资料、审查结果和提示词记录。确定继续吗？')) return;
      this.newLeaseBusy = true;
      const workbench = this.$refs.workbench;
      if (workbench && workbench.prepareNewLease) workbench.prepareNewLease();
      try {
        const result = await QianArchive.newLease();
        this.selectedConcerns = []; this.focusCount = 0; this.moodFull = false;
        this.progress = 4; this.phase = 'greet'; this.greetIn = false; this.transiting = false; this.flashOn = false;
        this.splashIn = false; this.splashStarted = false; this.splashFocus = null; this.splashMascotMoved = false;
        history.replaceState(null, '', location.pathname + location.search);
        QianArchive.setUi({ confirmed: false, stage: 'greet', requirementIndex: 0, triggered: [] });
        this.$nextTick(() => {
          if (workbench && workbench.finishNewLease) workbench.finishNewLease();
          this.setMascot('peek', '新租约已准备好，从这里重新开始。', 2600);
        });
        if (!result.saved) window.alert('当前页面已清空，但浏览器保存失败：' + result.error + '。刷新后旧档案可能恢复，请检查浏览器存储后重试。');
      } catch (error) {
        if (workbench && workbench.finishNewLease) workbench.finishNewLease();
        window.alert('新租约创建失败：' + (error.message || String(error)));
      } finally { this.newLeaseBusy = false; }
    },
    /* ── 玩偶：统一经 <mascot-blob> 实例驱动 ──
       组件常驻挂载（greet 阶段只是 v-show 隐藏），ref 始终可用；仍做空值保护 */
    mascotEl() {
      return this.$refs.mascotRef || null;
    },
    /* 姿态 + 话术气泡（duration 到期自动回 idle） */
    setMascot(mood, bubble, duration = 1400) {
      const m = this.mascotEl();
      if (m) m.setMood(mood, bubble, duration);
    },
    /* 环绕特效：name 取 dots/orbit/radar/progress/gather/wave/send/receive/dock/ball/whirl/standby/pencil/bang */
    mascotFx(name) {
      const m = this.mascotEl();
      if (m) m.fx(name);
    },
    /* ── 进度条 knob 脉冲（庆祝 / 里程碑共用） ── */
    pulseKnob() {
      const knob = document.querySelector('.bar-knob');
      if (!knob) return;
      knob.classList.remove('pulse');
      void knob.offsetWidth;                    // 重置动画
      knob.classList.add('pulse');
    },
    /* ── 庆祝演出：组件内 party 两跳一旋 + 彩色粒子迸发 + 随机话术；进度条 knob 同步脉冲 ── */
    celebrate() {
      const m = this.mascotEl();
      if (m) m.celebrate({ bubble: ['收到啦！', '记下来咯！', '好嘞~', '这就记上！'][Math.floor(Math.random() * 4)] });
      this.pulseKnob();
    },
    /* ── 打招呼 → 转场 → 滑卡 ── */
    startTransition() {
      if (this.transiting || this.phase !== 'greet') return;
      this.transiting = true;
      this.progress = 42;                       // 进度条 17 → 42
      setTimeout(() => { this.flashOn = true; }, 380);      // 推镜中白闪升起
      setTimeout(() => {
        this.phase = 'cards';                   // 白闪顶点切换阶段
        this.transiting = false;
        setTimeout(() => { this.flashOn = false; }, 90);  // 白闪落下 = 落定
        setTimeout(() => {
          this.anchorCardsMascot(); if (this.$refs.stackRef) this.$refs.stackRef.reset();   // 图层已显示，重排卡堆（隐藏时挂载 clientHeight=0，位移失真）
          this.mascotFx('dock');               // 玩偶以浮标身份落位：两颗点从身下升到头顶（播一轮自动停）
        }, 130);
        setTimeout(() => {
          this.setMascot('peek', '说说你最在意的事吧~', 2600);   // 引导话术
          this.startThinkIdle();                                  // 7s 无操作 → 思考
        }, 700);
      }, 1000);
    },
    /* 浮标定位 / 拖拽 / 点击戳一戳：全部由 <mascot-blob mode="float" draggable> 自己处理 */
    /* 启动页停靠位：手机屏左上角（24%, 20%）。浮标是 fixed 定位（相对视口），
       所以按手机屏当前的视口位置换算，而不是写死像素 */
    anchorCardsMascot() {
      const m = this.mascotEl(), phone = document.querySelector('.phone-box');
      if (!m || !phone) return;
      m.pos = {x:0,y:0}; const origin=m.getBoundingClientRect(), b=phone.getBoundingClientRect();
      m.pos={x:b.left+b.width*.84-origin.left,y:b.top+b.height*.11-origin.top};
    },
    anchorSplashMascot() {
      const m = this.mascotEl();
      const phone = document.querySelector('.phone-box');
      if (!m || !phone) return;
      m.pos = { x: 0, y: 0 };                   // 先归零，量出 fixed 参照系的原点
      const origin = m.getBoundingClientRect();
      const b = phone.getBoundingClientRect();
      m.pos = {
        x: b.left + b.width * 0.24 - origin.left,
        y: b.top + b.height * 0.20 - origin.top,
      };
    },
    onMascotDragEnd() {
      if (this.phase === 'splash') this.splashMascotMoved = true;
    },
    /* ── 空闲思考：滑卡阶段 7 秒无操作 → think()；任何交互退出并重新计时 ── */
    startThinkIdle() {
      clearTimeout(this._thinkIdle);
      this._thinkIdle = setTimeout(() => {
        if (this.phase !== 'cards' || this.transiting) return;
        const m = this.mascotEl();
        if (m) m.think(['嗯…让我想想', '你在想什么？', '需要我帮你判断吗？']);
      }, 7000);
    },
    stopThink() {
      clearTimeout(this._thinkIdle);
      this._thinkIdle = 0;
      const m = this.mascotEl();
      if (m) m.stopThink();
    },
    /* ── 卡配置表：组件 normalize 剥掉自定义字段，slot 里按 card.id 反查 ── */
    cardConfig(id) {
      return this.cards.find(c => c.id === id) || {};
    },
    /* ── 滑卡事件 ── */
    advanceProgress() {
      const before = this.progress;
      this.progress = Math.min(96, this.progress + 11);   // 每张卡完成 ≈ +11%，走完一轮 ≈ 96%
      /* 过 50% / 75%：小跳 + 粒子 + knob 脉冲 */
      if ((before < 50 && this.progress >= 50) || (before < 75 && this.progress >= 75)) {
        const m = this.mascotEl();
        if (m) { m.playTrick('hop'); m.spark(6, 0.7); }
        this.pulseKnob();
      }
    },
    onSwipe(dir, card) {
      this.advanceProgress();
      if (dir === 'right') {                               // ♥ 关心 → 记入关注点 + 庆祝
        this.focusCount++;
        const cfg = this.cardConfig(card.id);
        if (cfg.chip && !this.selectedConcerns.includes(cfg.chip)) this.selectedConcerns.push(cfg.chip);
        this.celebrate();
      } else {
        this.setMascot('idle', '好的，跳过啦~', 1300);     // × 跳过 → 轻量反馈
      }
    },
    onSkip() { this.$refs.stackRef.swipeLeft(); },
    onFocus() { this.$refs.stackRef.swipeRight(); },
    onReplay() {
      this.$refs.stackRef.reset();          // 卡堆回到第 1 张
      this.focusCount = 0; this.selectedConcerns = [];                  // 关注点清零重来
      this.moodFull = false;
      this.progress = 42;                   // 进度条回到转场落定位
      this.setMascot('peek', '再看一遍~', 1500);
    },
    onDrag(e) { /* 拖拽实时回调 */ },
    onMoodChange(list) {
      /* 选满 4 个：立即庆祝一次；退回 3 个以下才允许再次触发 */
      if (list.length >= 4 && !this.moodFull) {
        this.moodFull = true;
        const m = this.mascotEl();
        if (m) m.celebrate({ bubble: '选得不错！' });
        this.pulseKnob();
      } else if (list.length < 4) {
        this.moodFull = false;
      }
    },
    onMoodExceed(opt) {
      this.mascotFx('bang');                // 感叹号弹出，本体下压让位（播一轮自动停）
      this.setMascot('shy', '最多选 4 个哦~', 1500);
    },
    onMoodSubmit(list) {
      this.advanceProgress();
      this.focusCount += list.length;
      for (const opt of list) { const id = typeof opt === 'object' ? opt.id : opt; const match = this.feeOptions.find(x => x.id === id); const label = match ? match.label : (opt.label || String(opt)); if (!this.selectedConcerns.includes(label)) this.selectedConcerns.push(label); }       // 多选子项计入关注点
      this.moodFull = false;                // 提交后允许下一轮再触发“选满”庆祝
      this.$refs.stackRef.swipeUp();
      if (list.length) {
        /* 先「发送」再庆祝：特效激活期间本体会缩小让位，与庆祝的起跳错开一拍 */
        this.mascotFx('send');
        setTimeout(() => { if (this.phase === 'cards') this.celebrate(); }, 1600);
      } else {
        this.setMascot('shy', '先挑一个嘛~', 1500);
      }
    },
    onSwipeUp(card) { /* 上滑换卡 */ },
    /* ── 总结卡 → 转场 → 启动页（推镜/白闪与 greet→cards 完全同款） ── */
    goSplash() {
      if (this.transiting || this.phase !== 'cards') return;
      this.transiting = true;                 // cardlayer 推镜放大
      this.stopThink();                       // 离开滑卡阶段，停止空闲思考
      this.setMascot('peek', '好嘞，下一步~', 1500);
      const m = this.mascotEl();
      if (m) { m.playTrick('hop'); m.spark(10, 0.9); }   // 起跳 + 粒子，接白闪转场
      setTimeout(() => { this.flashOn = true; }, 380);    // 推镜中白闪升起
      setTimeout(() => {
        this.phase = 'splash';                // 白闪顶点切换阶段
        this.progress = 100;                  // 全流程走完
        this.transiting = false;
        this.splashIn = true;                 // splash 层落定动画
        this.splashMascotMoved = false;
        /* DOM 更新后（size 已切到 112）把浮标挪到启动页停靠位；此刻白闪不透明且盖在浮标上方，挪动不可见 */
        this.$nextTick(() => this.anchorSplashMascot());
        setTimeout(() => { this.flashOn = false; }, 90);   // 白闪落下 = 落定
        setTimeout(() => this.startSplash(), 60);          // 图层可见后启动时间轴
      }, 1000);
    },
    /* ── splash 卡片点击：弹到正上方展示，再点落回，点别的换卡 ── */
    onSplashCard(side) { if (side === 'L') { this.enterChat(); return; }
      this.splashFocus = this.splashFocus === side ? null : side;
      const names = { L: '合同速读', R: '关注点跟踪', M: '签前确认清单' };
      if (this.splashFocus) {
        const m = this.mascotEl();
        if (m) {
          m.fx('radar');                     // 扫描一下，1.5s 后收
          setTimeout(() => { if (m._fxName === 'radar') m.stopFx(); }, 1500);
        }
        this.setMascot('peek', names[side] + '，点开看看~', 1600);
      }
    },
    /* ── splash 弹簧物理时间轴（逐帧程序化驱动，移植自 splash-demo） ── */
    startSplash() {
      if (this.splashStarted || !this.$refs.scene) return;
      this.splashStarted = true;
      const el = {
        scene: this.$refs.scene, tint: this.$refs.bgTint, glow: this.$refs.glow,
        icon: this.$refs.iconPop, box: this.$refs.boxWrap,
        cardL: this.$refs.cardL, cardR: this.$refs.cardR, cardM: this.$refs.cardM,
        words: Array.from(this.$refs.heroTitle.querySelectorAll('.w')),
        sub: this.$refs.heroSub, btnMain: this.$refs.btnMain, btnGhost: this.$refs.btnGhost,
      };
      const clamp01 = (x) => Math.max(0, Math.min(1, x));
      const prog = (t, start, dur) => clamp01((t - start) / dur);
      const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
      const easeInOut = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
      const spring = (t, d, w) => 1 - Math.exp(-d * t) * Math.cos(w * t);
      const CARDS = [
        { key: 'L', el: el.cardL, at: 3.05, rotEnd: -9,  rotStart: -16, yStart: 105, phase: 0.0, d: 3.8, w: 10 },
        { key: 'R', el: el.cardR, at: 3.2,  rotEnd: 9,   rotStart: 16,  yStart: 105, phase: 1.3, d: 3.9, w: 10.5 },
        { key: 'M', el: el.cardM, at: 3.85, rotEnd: 0,   rotStart: 0,   yStart: 125, phase: 2.4, d: 3.4, w: 9,  main: true },
      ];
      CARDS.forEach(c => { c.inEl = c.el.querySelector('.card-in'); c._pp = 0; c._pv = 0; c._fp = 0; c.fx = 0; c.fy = 0; c._wasFocused = false; });
      const cardsLayer = el.box.querySelector('.cards');   // 聚焦时整体抬到纸箱上层

      /* 点击卡片的量测：记录该卡从原位到"正上方居中"的位移 */
      const measureFocus = (c) => {
        const spR = el.scene.getBoundingClientRect();
        const r = c.el.getBoundingClientRect();
        c.fx = (spR.left + spR.width / 2) - (r.left + r.width / 2);
        c.fy = (spR.top + spR.height * 0.09) - r.top;
      };

      const t0 = performance.now();
      let lastNow = performance.now();
      const frame = (now) => {
        const t = (now - t0) / 1000;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;

        /* 图标 pop → 溶解 */
        const iconIn = spring(Math.max(0, t - 0.5) * 1.4, 6, 8);
        const iconOut = easeInOut(prog(t, 2.05, 0.6));
        const iconScale = (0.5 + 0.5 * Math.min(iconIn, 1.15)) * (1 + 0.18 * iconOut);
        el.icon.style.opacity = clamp01(iconIn) * (1 - iconOut);
        el.icon.style.transform = 'translate(-50%,-50%) scale(' + iconScale.toFixed(4) + ')';

        /* 光晕：扩散 + 永久呼吸 */
        const glowP = easeOutCubic(prog(t, 2.1, 1.5));
        const breath = 0.12 * Math.sin(t * 1.5 + 1);
        const gScale = 0.35 + 0.65 * spring(Math.max(0, t - 2.1) * 0.85, 4.2, 6) + 0.03 * Math.sin(t * 1.1);
        el.glow.style.opacity = (0.85 * glowP * (1 + breath)).toFixed(3);
        el.glow.style.transform = 'translate(-50%,-50%) scale(' + gScale.toFixed(4) + ')';

        /* 纸箱弹簧升起 + 落位轻浮 */
        const boxP = spring(Math.max(0, t - 2.35) * 1.0, 5.2, 6.8);
        const bob = Math.sin(t * 2.6) * 0.5 * Math.min(1, Math.max(0, boxP));
        el.box.style.transform = 'translateY(' + ((1 - boxP) * 135 + bob).toFixed(3) + '%)';

        /* 卡片弹簧弹出 + squash&stretch + 阴影收紧 + 漂浮摇摆
           focus：点击后 fp→1（约 0.9s 缓动），姿态在原位与"正上方展示位"间混合 */
        for (const c of CARDS) {
          const p = spring(Math.max(0, t - c.at) * 1.15, c.d, c.w);
          const vel = (p - c._pp) / dt;
          c._pv = c._pv * 0.75 + vel * 0.25;
          c._pp = p;
          const sq = Math.max(-0.085, Math.min(0.085, c._pv * 0.06));
          const sy = 1 + sq;
          const sx = 1 - sq * 0.75;
          const settled = clamp01((t - c.at - 0.9) / 0.4);
          const floatY = Math.sin(t * 1.9 + c.phase) * 4 * settled;
          const floatR = Math.sin(t * 1.5 + c.phase) * 0.9 * settled;
          const br = 1 + 0.004 * Math.sin(t * 2.2 + c.phase);
          const rot = (c.rotStart - c.rotEnd) * (1 - p) + c.rotEnd + floatR;
          const sc = (0.7 + 0.3 * p) * br;
          const y = (1 - p) * c.yStart + floatY;

          /* focus 混合：激活时重新量测（布局可能变），fp 平滑追踪目标 */
          const want = (this.splashFocus === c.key && settled >= 1) ? 1 : 0;
          if (want === 1 && !c._wasFocused) { measureFocus(c); c._wasFocused = true; }
          if (want === 0) c._wasFocused = false;
          c._fp += (want - c._fp) * Math.min(1, dt * 3.2);       // ≈0.9s 缓动
          const fp = c._fp;
          /* 任一卡聚焦时把 .cards 抬到纸箱上层，跟随最大 fp 平滑进退，避免中途被纸箱裁掉 */
          const maxFp = Math.max(CARDS[0]._fp, CARDS[1]._fp, CARDS[2]._fp);
          cardsLayer.style.zIndex = maxFp > 0.02 ? 8 : '';

          c.el.style.opacity = clamp01(p * 2.4);
          const base = c.main ? 'translateX(-50%) ' : '';
          const fx = c.fx * fp, fy = c.fy * fp;
          /* 旋转/缩放在展示位归零转正 + 放大 1.06（按 fp 混合） */
          const mixRot = rot * (1 - fp);
          const mixSx = (sx + (1.06 - sx) * fp) * sc;
          const mixSy = (sy + (1.06 - sy) * fp) * sc;
          const mixY = y + fy;
          c.el.style.transform = base + 'translate(' + fx.toFixed(2) + 'px, ' + mixY.toFixed(2) + 'px) rotate(' + mixRot.toFixed(2) + 'deg) scale(' + mixSx.toFixed(4) + ', ' + mixSy.toFixed(4) + ')';

          /* 阴影：空中大而散 → 落位小而实 → 展示位再次加深悬浮感 */
          const lift = clamp01(1 - p);
          const shA = 0.16 - 0.07 * lift + 0.1 * fp;
          c.inEl.style.boxShadow =
            '0 ' + (12 + 26 * lift + 18 * fp).toFixed(1) + 'px ' + (16 + 34 * lift + 22 * fp).toFixed(1) + 'px rgba(76,29,149,' + shA.toFixed(3) + ')';

          /* 展示位稳定后：再扫一次高光引起注意 */
          if (fp > 0.85 && !c._shine2) {
            c._shine2 = true;
            c.inEl.classList.remove('shine-go');
            void c.inEl.offsetWidth;
            c.inEl.classList.add('shine-go');
          }
          if (fp < 0.1) c._shine2 = false;

          /* 落稳瞬间：扫光滑过一次 */
          if (!c._shined && settled >= 1) {
            c._shined = true;
            c.inEl.classList.add('shine-go');
          }
        }

        /* 背景渐变过渡 */
        el.tint.style.opacity = easeInOut(prog(t, 3.4, 1.5)).toFixed(3);

        /* 相机推近 */
        const camP = easeInOut(prog(t, 4.6, 2.2));
        el.scene.style.transform = 'scale(' + (1.035 - 0.035 * camP).toFixed(4) + ')';

        /* 标题逐词 + 副文案 + 按钮 */
        el.words.forEach((w, i) => {
          const p = easeOutCubic(prog(t, 4.7 + i * 0.12, 0.7));
          w.style.opacity = p.toFixed(3);
          w.style.transform = 'translateY(' + ((1 - p) * 14).toFixed(2) + 'px)';
          w.style.filter = 'blur(' + ((1 - p) * 8).toFixed(2) + 'px)';
        });
        const subP = easeOutCubic(prog(t, 5.15, 0.8));
        el.sub.style.opacity = subP.toFixed(3);
        el.sub.style.transform = 'translateY(' + ((1 - subP) * 12).toFixed(2) + 'px)';
        const btnP = easeOutCubic(prog(t, 5.45, 0.6));
        el.btnMain.style.opacity = btnP.toFixed(3);
        el.btnMain.style.transform = 'translateY(' + ((1 - btnP) * 14).toFixed(2) + 'px)';
        const btn2P = easeOutCubic(prog(t, 5.65, 0.6));
        el.btnGhost.style.opacity = btn2P.toFixed(3);
        el.btnGhost.style.transform = 'translateY(' + ((1 - btn2P) * 14).toFixed(2) + 'px)';

        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      this.setMascot('peek', '已经了解您关心什么了', 3000);
      this.mascotFx('pencil');               // 左上角小玩偶握着铅笔写线（播一轮自动停）
    },
    /* 待机时随机换姿态（原 startIdleCycle）：改由组件的 idle-cycle 属性负责 */
  },
  mounted() {
    /* 打招呼入场：气泡弹出 + 按钮上滑 + 进度条 4→17 */
    requestAnimationFrame(() => { this.greetIn = true; });
    setTimeout(() => { if(this.phase==='greet')this.progress = 17; }, 500);
    if(this.phase==='splash')this.$nextTick(()=>this.startSplash());
    if(this.phase==='cards')this.$nextTick(()=>{this.anchorCardsMascot();this.startThinkIdle();this.progress=42+Math.min(8,QianArchive.state.ui.requirementIndex||0)*6.75;});

    /* 窗口尺寸变化时手机屏会重新居中/缩放：启动页玩偶若没被用户拖走，跟着回到左上角停靠位 */
    window.addEventListener('resize', this.onResize = () => {
      if (this.phase === 'splash' && !this.splashMascotMoved) this.anchorSplashMascot();
    });

    /* 任何点击/拖拽都算一次交互：退出思考，滑卡阶段重新计时 */
    const box = document.querySelector('.phone-box');
    if (box) box.addEventListener('pointerdown', this.onAnyDown = () => {
      this.stopThink();
      if (this.phase === 'cards') this.startThinkIdle();
    });

    /* 玩偶的呼吸 / 眨眼 / 写笔记等常驻动画在 <mascot-blob> 内部自跑，宿主无需再维护循环 */
  },
});

/* <mascot-blob> 是原生 Web Component 而非 Vue 组件：
   必须在 mount 之前告知模板编译器按自定义元素处理 */
app.config.compilerOptions.isCustomElement = (tag) => tag === 'mascot-blob';
app.mount('#app');

})();
