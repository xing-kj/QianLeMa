/* White workbench presentation for sign-demo-white-v2.html only. */
(function () {
  'use strict';

  const workbench = window.QianWorkbench;
  if (!workbench || typeof workbench.template !== 'string') {
    throw new Error('白底工作台未加载：请确认 qian-workbench.js 先于本文件加载。');
  }
  if (workbench.template.includes('qw-white-materials')) {
    throw new Error('白底工作台扩展已加载，不能重复挂载。');
  }

  const originalScroll = workbench.methods.scroll;
  const originalScrollTask = workbench.methods.scrollTask;
  const originalOpenFeature = workbench.methods.openFeature;
  const replacements = [
    [
      '<header class="qw-head">',
      '<header class="qw-head" :inert="sheet?\'\':null">'
    ],
    [
      '<div><b>问问签签</b><small>针对材料结果继续确认</small></div>',
      '<div class="qw-chat-identity"><mascot-blob ref="chatMascot" size="40" mood="idle" follow-pointer></mascot-blob><div class="qw-chat-title"><b>继续问签签</b><small>{{textBusy?\'正在整理回复…\':working?\'正在核对资料…\':\'围绕本次租约资料继续确认\'}}</small></div></div>'
    ],
    [
      '还有其他问题想确认？和签签聊聊 <span>↗</span>',
      '继续问签签 <span aria-hidden="true">↗</span>'
    ],
    [
      '复制</button></article></div><div v-if="pendingPreference" class="qr-preference">',
      '复制</button></article><div v-if="textBusy" class="qw-chat-loading" role="status"><span aria-hidden="true">…</span>签签正在整理回复…</div></div><div v-if="pendingPreference" class="qr-preference">'
    ],
    [
      '<mascot-blob ref="mascot" size="43" mood="idle" follow-pointer>',
      '<mascot-blob ref="mascot" size="48" body-scale="0.30" mood="idle" follow-pointer>'
    ],
    [
      '<section class="qw" :class=',
      '<section class="qw qw-white" :class='
    ],
    [
      '<div class="qw-welcome-icon">✦</div>',
      ''
    ],
    [
      '<span class="qw-brand">签了吗<span>RENT WITH CARE</span></span>',
      ''
    ],
    [
      '  <button ref="materialToggle"',
      `  <div ref="whiteMaterials" class="qw-white-materials" :class="{'is-hidden':whiteMaterialsHidden}" :inert="whiteMaterialsHidden?'':null" :aria-hidden="whiteMaterialsHidden?'true':null" @focusin="revealWhiteMaterials">
    <div ref="whiteMaterialsInner" class="qw-white-materials-inner">
  <button ref="materialToggle"`
    ],
    [
      '@click="materialsOpen=!materialsOpen"',
      '@click="toggleWhiteMaterials"'
    ],
    [
      '</button></div><div v-if="failureTasks.length"',
      `</button></div>
      <nav class="qw-white-tools" aria-label="租约资料管理">
        <button type="button" @click="openWhiteDossier('requirements',$event)"><span>我的租住要求</span><i aria-hidden="true">›</i></button>
        <button type="button" @click="openWhiteDossier('prompts',$event)"><span>审查提示词</span><i aria-hidden="true">›</i></button>
        <button type="button" @click="openWhiteDossier('archive',$event)"><span>租约档案</span><i aria-hidden="true">›</i></button>
      </nav>
      <section v-if="latestContractReview" class="qm-history" aria-label="上次合同核对已上传资料">
        <header class="qm-history-head"><div><b>上次核对资料</b><small>可查看原资料并继续补充</small></div><span>{{latestReviewMaterialCount}} 项</span></header>
        <section v-for="group in latestReviewMaterialGroups" :key="group.kind" class="qm-history-group">
          <h3>{{group.label}} <small>{{group.entries.length}}{{group.unit}}</small></h3>
          <article v-for="file in group.entries" :key="file.id" class="qm-history-item">
            <img v-if="group.kind!=='audio'" :src="file.url" :alt="file.name">
            <span v-else class="qm-history-audio-icon" aria-hidden="true">≋</span>
            <div><b>{{file.name}}</b><audio v-if="group.kind==='audio'" :src="file.url" controls preload="none"></audio></div>
          </article>
        </section>
        <button type="button" class="qm-followup" :disabled="reviewInProgress()" @click="prepareFollowupReview(latestContractReview)">补充资料再审查 ↗</button>
      </section>
      <div v-if="failureTasks.length"`
    ],
    [
      '  <main class="qw-messages qw-report-list" ref="messages" aria-live="polite">',
      `    </div>
  </div>
  <div class="qw-white-reader">
  <main class="qw-messages qw-report-list" ref="messages" aria-live="polite" aria-label="资料检查结果" tabindex="0" @scroll.passive="onWhiteScroll" @wheel.passive="onWhiteWheel" @touchstart.passive="onWhiteTouchStart" @touchmove.passive="onWhiteTouchMove" @touchend.passive="onWhiteTouchEnd" @touchcancel.passive="onWhiteTouchEnd" @keydown="onWhiteKey">`
    ],
    [
      '  </main>',
      '  </main>\n  </div>'
    ],
    [
      '  <input ref="imageInput"',
      '  <qian-dossier-panel v-if="dossierView" :view="dossierView" @close="closeWhiteDossier"></qian-dossier-panel>\n  <input ref="imageInput"'
    ]
  ];

  let template = workbench.template;
  for (const [before, after] of replacements) {
    if (!template.includes(before)) {
      throw new Error('白底工作台扩展找不到预期模板片段：' + before.slice(0, 60));
    }
    template = template.replace(before, after);
  }

  // Chat reviews remain immutable archive tasks; project their text into the conversation.
  workbench.computed.conversationMessages = function () {
    return this.messages.flatMap(message => {
      if (message.isExample) return [];
      if (message.role !== 'task') return message.text && !message.files?.length ? [message] : [];
      if (!message.taskId?.startsWith('chat-') || message.state !== 'done' || !message.review) return [];
      const review = message.review, agent = window.QianReviewAgent;
      const paragraphs = [
        agent.visibleSummary(review),
        ...agent.visibleItems(review, this.archive.requirements).map(item =>
          [item.headline || item.title, item.reason, item.ask || item.nextStep].filter(Boolean).join('\n')),
        ...(Array.isArray(review.questions) ? review.questions : [])
      ].filter(Boolean);
      return [{ ...message, role: 'ai', text: paragraphs.join('\n\n') || '这次没有生成可显示的回复，请再问一次。' }];
    });
  };

  workbench.mixins.push({
    data() {
      return { whiteMaterialsHidden: false };
    },
    watch: {
      conversationOpen(value) {
        if (value) this.$nextTick(() => { this.syncMascot(); this.scroll(); });
      },
      sheet(value) {
        if (value) this.revealWhiteMaterials();
      },
      'archive.status.saved'() {
        this.$nextTick(() => this.flushMascotCelebration());
      },
      'archive.status.saving'(value) {
        if (!value) this.$nextTick(() => this.flushMascotCelebration());
      },
      'archive.status.error'(value) {
        if (!value || !this._mascotPendingCelebration) return;
        this._mascotPendingCelebration = null;
        this.reactMascot('shy', '记录还没保存成功', 1500);
      },
      materialsOpen() {
        this.revealWhiteMaterials();
        this.$nextTick(this.measureWhiteLayout);
      },
      active(value) {
        if (value) {
          this.revealWhiteMaterials();
          this.$nextTick(this.measureWhiteLayout);
        }
      }
    },
    mounted() {
      this.measureWhiteLayout();
      if (window.ResizeObserver) {
        this._whiteResize = new window.ResizeObserver(this.measureWhiteLayout);
        for (const node of [this.$el, this.$refs.whiteMaterialsInner, this.$refs.messages]) {
          this._whiteResize.observe(node);
        }
      } else {
        window.addEventListener('resize', this.measureWhiteLayout);
      }
    },
    beforeUnmount() {
      this._whiteResize?.disconnect();
      window.removeEventListener('resize', this.measureWhiteLayout);
      cancelAnimationFrame(this._whiteLayoutFrame);
      cancelAnimationFrame(this._whiteScrollFrame);
    }
  });

  Object.assign(workbench.methods, {
    reactMascot(mood, bubble, duration = 1000) {
      if (this.working) return;
      for (const mascot of [this.$refs.mascot, this.$refs.chatMascot].filter(Boolean)) {
        if (mascot.mood === 'think') mascot.stopThink();
        mascot.setMood(mood, undefined, duration);
        if (bubble) mascot.say(bubble, duration);
      }
    },
    syncMascot() {
      const mascots = [this.$refs.mascot, this.$refs.chatMascot].filter(Boolean);
      if (!mascots.length) return;
      if (this.working) {
        if (!this._mascotWasWorking) {
          this._mascotPriorTaskIds = this.messages.filter(item => item.role === 'task').map(item => item.taskId);
          this._mascotWorkTaskIds = this.messages.filter(item => item.role === 'task' && item.state === 'processing').map(item => item.taskId);
          this._mascotWasWorking = true;
        }
        for (const mascot of mascots) {
          if (mascot.mood !== 'think') mascot.think(['正在逐项核对…', '我在整理需要确认的地方…', '再核对一遍重点…'], 2400);
        }
        return;
      }
      if (!this._mascotWasWorking) {
        for (const mascot of mascots) if (mascot.mood === 'think') mascot.stopThink();
        return;
      }
      this._mascotWasWorking = false;
      for (const mascot of mascots) mascot.stopThink();
      const priorTaskIds = new Set(this._mascotPriorTaskIds || []), workTaskIds = new Set(this._mascotWorkTaskIds || []);
      this._mascotPriorTaskIds = null; this._mascotWorkTaskIds = null;
      const task = [...this.messages].reverse().find(item => item.role === 'task' && (workTaskIds.has(item.taskId) || !priorTaskIds.has(item.taskId)) && ['done', 'failed'].includes(item.state));
      if (!task || task.state === 'failed') {
        this.reactMascot('shy', '刚才没完成，可以重试', 1500);
        return;
      }
      const checks = task.source?.checks || [];
      if (task.feature === 'inspection' && checks.length === 20 && checks.every(check => check.status !== 'pending')) {
        this._mascotPendingCelebration = task.taskId;
        this.$nextTick(() => this.flushMascotCelebration());
        return;
      }
      this.reactMascot('happy', '整理好了', 1300);
    },
    flushMascotCelebration() {
      const taskId = this._mascotPendingCelebration;
      if (!taskId || this.working || !this.archive?.status?.saved || this.archive.status.saving || this.archive.status.error) return;
      const task = this.messages.find(item => item.role === 'task' && item.taskId === taskId);
      if (!task || task.state !== 'done' || task.feature !== 'inspection' || task.source?.checks?.length !== 20 || !task.source.checks.every(check => check.status !== 'pending')) return;
      this._mascotPendingCelebration = null;
      for (const mascot of [this.$refs.mascot, this.$refs.chatMascot].filter(Boolean)) {
        mascot.celebrate({ bubble: '检查完成，已保存' });
      }
    },
    openFeature(...args) {
      const result = originalOpenFeature.apply(this, args);
      if (!this.working) this.reactMascot('peek', '我来看看', 900);
      return result;
    },
    resetWhiteGesture() {
      this._whiteDirection = 0;
      this._whiteDistance = 0;
    },
    revealWhiteMaterials() {
      this.whiteMaterialsHidden = false;
      this.resetWhiteGesture();
    },
    toggleWhiteMaterials() {
      this.revealWhiteMaterials();
      this.materialsOpen = !this.materialsOpen;
    },
    measureWhiteLayout() {
      if (this._whiteLayoutFrame) return;
      this._whiteLayoutFrame = requestAnimationFrame(() => {
        this._whiteLayoutFrame = null;
        const height = this.$el.clientHeight;
        if (!height) return;
        this.$el.style.setProperty('--qw-material-panel-height', Math.round(height * .45) + 'px');
        this._whiteMaterialHeight = this.$refs.whiteMaterialsInner.scrollHeight;
        const box = this.$refs.messages;
        if (box.scrollHeight <= box.clientHeight + 1) this.revealWhiteMaterials();
      });
    },
    applyWhiteGesture(delta) {
      const box = this.$refs.messages;
      if (!Number.isFinite(delta) || !delta || !box || !this.active || this.sheet || this.dossierView || this.conversationOpen) {
        this.resetWhiteGesture();
        return;
      }
      if (delta > 0) {
        // Keep short results stable even when hiding an expanded materials panel would enlarge the viewport.
        const extraSpace = this.whiteMaterialsHidden ? 0 : (this._whiteMaterialHeight || 64);
        if (box.scrollHeight - box.clientHeight <= extraSpace + 24) {
          this.resetWhiteGesture();
          return;
        }
        const focused = document.activeElement;
        if (focused && this.$refs.whiteMaterials.contains(focused) && focused.matches(':focus-visible')) {
          this.resetWhiteGesture();
          return;
        }
      }
      const direction = Math.sign(delta);
      if (direction !== this._whiteDirection) this._whiteDistance = 0;
      this._whiteDirection = direction;
      this._whiteDistance = Math.min(40, (this._whiteDistance || 0) + Math.abs(delta));
      if (this._whiteDistance < (direction > 0 ? 28 : 14)) return;
      if (direction > 0 && !this.whiteMaterialsHidden) {
        // Pointer input may leave the upload button focused; never hide the active focus target.
        if (document.activeElement && this.$refs.whiteMaterials.contains(document.activeElement)) box.focus({ preventScroll: true });
        this.whiteMaterialsHidden = true;
      } else if (direction < 0) {
        this.whiteMaterialsHidden = false;
      }
      this._whiteDistance = 0;
    },
    onWhiteWheel(event) {
      if (event.ctrlKey || Math.abs(event.deltaX || 0) > Math.abs(event.deltaY)) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.$refs.messages.clientHeight : 1;
      this.applyWhiteGesture(event.deltaY * unit);
    },
    onWhiteTouchStart(event) {
      this.resetWhiteGesture();
      const touch = event.touches.length === 1 ? event.touches[0] : null;
      this._whiteTouch = touch ? { x: touch.clientX, y: touch.clientY, lastY: touch.clientY, axis: null } : null;
    },
    onWhiteTouchMove(event) {
      const previous = this._whiteTouch;
      if (!previous || event.touches.length !== 1) {
        this.onWhiteTouchEnd();
        return;
      }
      const touch = event.touches[0];
      const x = touch.clientX - previous.x, y = touch.clientY - previous.y;
      if (!previous.axis && Math.max(Math.abs(x), Math.abs(y)) > 6) previous.axis = Math.abs(y) > Math.abs(x) ? 'y' : 'x';
      const delta = previous.lastY - touch.clientY;
      previous.lastY = touch.clientY;
      if (previous.axis === 'y') this.applyWhiteGesture(delta);
    },
    onWhiteTouchEnd() {
      this._whiteTouch = null;
      this.resetWhiteGesture();
    },
    onWhiteKey(event) {
      if (event.target !== this.$refs.messages) return;
      if (event.key === 'Home') {
        this.revealWhiteMaterials();
        return;
      }
      const page = this.$refs.messages.clientHeight * .8;
      const delta = { ArrowDown: 40, ArrowUp: -40, PageDown: page, PageUp: -page, End: page, ' ': event.shiftKey ? -page : page }[event.key];
      if (delta) this.applyWhiteGesture(delta);
    },
    onWhiteScroll() {
      if (this._whiteScrollFrame) return;
      this._whiteScrollFrame = requestAnimationFrame(() => {
        this._whiteScrollFrame = null;
        if (!this.active || this.sheet || this.dossierView || this.conversationOpen) return;
        // Scroll events also come from layout changes and automatic result positioning; only real gestures hide the bar.
        if (this.$refs.messages.scrollTop <= 4) this.revealWhiteMaterials();
      });
    },
    scroll(...args) {
      this.resetWhiteGesture();
      return originalScroll.apply(this, args);
    },
    scrollTask(...args) {
      this.resetWhiteGesture();
      return originalScrollTask.apply(this, args);
    },
    openWhiteDossier(view, event) {
      this._whiteDossierTrigger = event?.currentTarget;
      this.revealWhiteMaterials();
      this.dossierView = view;
      this.$nextTick(() => this.$el.querySelector('.qd-panel button')?.focus());
    },
    closeWhiteDossier() {
      this.dossierView = null;
      this.$nextTick(() => {
        const trigger = this._whiteDossierTrigger;
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        else this.$refs.materialToggle?.focus({ preventScroll: true });
        this._whiteDossierTrigger = null;
      });
    }
  });

  workbench.template = template;
})();
