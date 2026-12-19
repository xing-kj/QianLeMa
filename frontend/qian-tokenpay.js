/* TokenDance 钱包面板：OAuth、余额、充值、兑换与余额不足后的原请求恢复。 */
(function () {
  'use strict';

  const workbench = window.QianWorkbench;
  const service = window.QianService;
  if (!workbench || !service || typeof workbench.template !== 'string') {
    throw new Error('Token 钱包加载顺序错误：请确认工作台和 qian-service.js 已先加载。');
  }
  if (workbench.template.includes('qtp-overlay')) throw new Error('Token 钱包面板不能重复挂载。');

  const mascotNotice = `<div v-if="tokenPay.recovery?.action==='top_up_balance' && !tokenPayOpen" class="qtp-mascot-notice" role="status"><button type="button" @click="openTokenPay">我的 Token 不够花了 · 打开钱包 ↗</button><button type="button" @click="cancelTokenPayRecovery()">暂不充值</button></div>`;
  for (const ref of ['mascot', 'chatMascot']) {
    const mascot = new RegExp(`<mascot-blob ref="${ref}"[^>]*></mascot-blob>`);
    if (!mascot.test(workbench.template)) throw new Error('Token 钱包入口找不到签签吉祥物。');
    workbench.template = workbench.template.replace(mascot, `<div class="qtp-mascot-anchor">
      <button ref="${ref}Wallet" class="qtp-mascot-trigger" type="button" aria-label="点击签签，打开 Token 钱包；右击查看演示选项" @click="openTokenPay" @contextmenu="openTokenPayMenu($event, '${ref}')" @keydown.shift.f10="openTokenPayMenu($event, '${ref}')">$&</button>
      <div v-if="tokenPayMenu === '${ref}'" class="qtp-mascot-menu" role="group" aria-label="签签演示选项" @keydown.esc.stop="closeTokenPayMenu(true)">
        <b>签签 · 演示菜单</b>
        <button ref="tokenPayNormal" type="button" :aria-pressed="!demoArmed" @click="chooseTokenPayDemo(false)">{{!demoArmed ? '✓ ' : ''}}正常使用</button>
        <button type="button" :aria-pressed="demoArmed" @click="chooseTokenPayDemo(true)">{{demoArmed ? '✓ ' : ''}}下一次演示余额不足</button>
      </div>
    </div>${mascotNotice}`);
  }

  const panel = `<div v-if="tokenPayOpen" class="qtp-overlay" role="presentation" @click.self="closeTokenPay" @keydown.esc="closeTokenPay">
    <section class="qtp-panel" role="dialog" aria-modal="true" aria-labelledby="qtp-title" @keydown="tokenPayKeydown">
      <header class="qtp-header"><div><span class="qtp-eyebrow">TOKEN WALLET</span><h2 id="qtp-title">Token 钱包</h2><p>{{tokenPay.connected?'余额和充值都在这里完成':'连接后使用自己的 TokenDance 额度'}}</p></div><button ref="tokenPayClose" class="qtp-close" type="button" aria-label="关闭 Token 钱包" @click="closeTokenPay">×</button></header>
      <div class="qtp-body">
        <section v-if="tokenPay.recovery?.liveDemo" class="qtp-test-card">
          <div><b>演示模式 · 模拟充值</b><p>余额不足，本次任务已暂停。模拟到账后，原任务将使用原有 AI 服务继续处理。</p><p>本次演示不会创建真实支付单，也不会扣除 TokenPay 余额。</p></div>
          <button type="button" class="qtp-test-paid" @click="resolveTokenPayRecovery('模拟到账，签签正在继续处理刚才的任务…')">模拟到账</button>
          <button type="button" class="qtp-secondary" @click="cancelTokenPayRecovery()">取消演示</button>
        </section>
        <section v-else-if="testModeRequested" class="qtp-test-card">
          <div><b>开发测试模式</b><p>模拟请求和支付，不会扣费或创建真实充值单。</p></div>
          <template v-if="tokenPay.testMode.enabled">
            <button type="button" class="qtp-secondary" :disabled="tokenPay.testBusy || !!tokenPay.testId || !!tokenPay.recovery" @click="runTokenPayTest">模拟余额不足</button>
            <template v-if="tokenPay.testId && tokenPay.recovery?.simulation">
              <button type="button" class="qtp-test-paid" :disabled="tokenPay.testBusy" @click="setTokenPayTestPayment('paid')">模拟到账并自动重试</button>
              <button type="button" class="qtp-secondary" :disabled="tokenPay.testBusy" @click="setTokenPayTestPayment('failed')">模拟支付失败</button>
              <button type="button" class="qtp-secondary" :disabled="tokenPay.testBusy" @click="setTokenPayTestPayment('expired')">模拟支付过期</button>
            </template>
          </template>
          <p v-if="tokenPay.testMessage" role="status">{{tokenPay.testMessage}}</p>
        </section>
        <div v-else-if="tokenPay.loading && !tokenPay.connected" class="qtp-loading" role="status"><span class="qtp-spinner"></span>正在读取钱包状态…</div>
        <section v-else-if="!tokenPay.connected" class="qtp-connect-card">
          <div class="qtp-connect-mark">✦</div><h3>一键连接 Token 钱包</h3><p v-if="tokenPay.recovery?.action==='connect_wallet'">首次使用 AI 需要先连接钱包，授权完成后会继续刚才的任务。</p><p v-else>登录 TokenDance 并确认授权后，签签会在本机安全保存 API Key。完整 Key 不会进入页面、地址栏或浏览器存储。</p>
          <div class="qtp-lock-row"><span>固定 APP URL</span><code>{{tokenPay.appUrl}}</code><b>{{tokenPay.appUrlLocked?'已锁定':'待授权'}}</b></div>
          <button class="qtp-primary" type="button" :disabled="tokenPay.loading" @click="connectTokenPay">{{tokenPay.loading?'正在打开授权页…':'连接 Token 钱包'}} <b>↗</b></button>
          <p v-if="tokenPay.message" class="qtp-message" role="alert">{{tokenPay.message}}</p>
        </section>
        <template v-else>
          <section class="qtp-balance-card">
            <div><span>{{tokenPay.balanceError && tokenPay.balance ? '上次查询余额' : '可用余额'}}</span><strong>{{formatCredits(tokenPay.balance?.balance)}}</strong><small>TokenDance 账户额度</small></div>
            <button type="button" class="qtp-refresh" :disabled="tokenPay.balanceLoading || tokenPay.disconnecting" @click="refreshTokenPay(false)">{{tokenPay.balanceLoading?'刷新中…':'刷新余额 ↻'}}</button>
          </section>
          <p v-if="tokenPay.balanceError" class="qtp-message" role="status">{{tokenPay.balanceError}}</p>
          <div class="qtp-key-line"><span>已连接 · Key {{tokenPay.keyHint}}</span><button type="button" class="qtp-disconnect" :disabled="tokenPay.disconnecting || tokenPay.paymentBusy || tokenPay.redeemBusy" @click="disconnectTokenPay">{{tokenPay.disconnecting?'断开中…':'断开连接'}}</button></div>
          <p v-if="tokenPay.message" class="qtp-message" role="status">{{tokenPay.message}}</p>
           <div v-if="tokenPay.needsReauthorization" class="qtp-recovery" role="status"><b>需要更新应用授权</b><p>当前 Key 绑定的是旧 App URL。重新授权后，签了吗的模型调用会归到新的正式应用。</p><button type="button" class="qtp-secondary" :disabled="tokenPay.loading" @click="connectTokenPay">重新授权签了吗应用</button></div>
           <div v-else-if="tokenPay.recovery" class="qtp-recovery" role="status"><b>{{tokenPay.recovery.action==='reauthorize_api_key'?'授权需要更新':tokenPay.recovery.action==='api_key_quota'?'本周期额度已用完':'余额不足，本次请求已暂停'}}</b><p>{{tokenPay.recovery.action==='reauthorize_api_key'?'请重新连接 Token 钱包后继续。':tokenPay.recovery.action==='api_key_quota'?'请等待额度周期重置，或重新连接并申请新的额度。充值不会解除当前 Key 的周期限额。':'选择充值金额，到账后签签会自动继续刚才的请求。'}}</p><button v-if="['reauthorize_api_key','api_key_quota'].includes(tokenPay.recovery.action)" type="button" class="qtp-secondary" @click="connectTokenPay">重新连接 Token 钱包</button></div>
          <section v-if="!tokenPay.recovery || tokenPay.recovery.action==='top_up_balance'" class="qtp-topup-card">
            <div class="qtp-section-head"><div><h3>充值金额</h3><p>充值进入当前 TokenDance 账户</p></div><span>¥</span></div>
            <div class="qtp-amounts"><button v-for="amount in [10,30,50]" :key="amount" type="button" :class="{selected:tokenPay.amount===amount}" @click="tokenPay.amount=amount">¥{{amount}}</button><label :class="{selected:![10,30,50].includes(tokenPay.amount)}"><span>自定义</span><input v-model.number="tokenPay.amount" type="number" min="1" max="100000" step="1" aria-label="自定义充值金额" placeholder="金额"></label></div>
            <button class="qtp-primary" type="button" :disabled="tokenPay.paymentBusy || tokenPay.disconnecting" @click="beginTokenPayPayment">{{tokenPay.paymentBusy?'创建支付中…':'确认充值'}} <b>↗</b></button>
            <p class="qtp-hint">单笔 ¥1–¥100,000，整数金额。实际付款需由你在支付页面确认。</p>
          </section>
          <section v-if="tokenPay.payment" class="qtp-payment-card">
            <div class="qtp-section-head"><div><h3>{{tokenPay.payment.status==='paid'?'充值已到账':tokenPay.payment.status==='pending'?'等待支付':'支付状态'}}</h3><p>{{tokenPay.paymentMessage}}</p></div><span :class="['qtp-status',tokenPay.payment.status]">{{paymentStatusLabel(tokenPay.payment.status)}}</span></div>
            <div v-if="tokenPay.payment.status==='pending'" class="qtp-pay-content">
              <div v-if="!tokenPay.isMobile && tokenPay.payment.payment_url" class="qtp-qr-wrap"><div class="qtp-qr" v-html="tokenPay.payment.qrSvg" aria-label="充值二维码"></div><small>使用微信或支付宝扫码支付</small></div>
              <div v-if="tokenPay.isMobile" class="qtp-mobile-pay"><p>移动端使用支付宝支付。点击后会唤起支付宝，返回页面后仍会继续核对到账状态。</p><button v-if="tokenPay.payment.alipay_url" class="qtp-primary" type="button" @click="launchAlipay">打开支付宝支付 <b>↗</b></button><p v-else class="qtp-message">当前会话没有支付宝深链，请改用电脑扫码或重新创建会话。</p></div>
              <div class="qtp-pay-actions"><button type="button" class="qtp-secondary" @click="checkTokenPayPayment">我已完成支付，刷新状态</button><button type="button" class="qtp-cancel" @click="cancelTokenPayRecovery()">暂不充值</button></div>
            </div>
            <div v-else-if="tokenPay.payment.status==='paid'" class="qtp-paid"><span>✓</span><b>到账已确认，正在恢复刚才的请求…</b></div>
            <div v-else class="qtp-payment-failed"><p>{{tokenPay.payment.status==='expired'?'支付会话已过期，请重新创建充值会话。':'这次支付没有完成，请重新创建充值会话。'}}</p><button type="button" class="qtp-secondary" @click="beginTokenPayPayment">重新创建会话</button></div>
          </section>
           <section class="qtp-redeem-card"><div><h3>兑换额度</h3><p>已有 TokenDance 兑换码？</p></div><form @submit.prevent="redeemTokenPay"><input v-model.trim="tokenPay.redeemCode" maxlength="256" placeholder="输入兑换码" aria-label="TokenDance 兑换码"><button type="submit" class="qtp-secondary" :disabled="tokenPay.redeemBusy || tokenPay.disconnecting">{{tokenPay.redeemBusy?'兑换中…':'兑换'}}</button></form><p v-if="tokenPay.redeemMessage" class="qtp-message" :class="{success:tokenPay.redeemSuccess}" role="status">{{tokenPay.redeemMessage}}</p></section>
           <section v-if="!tokenPay.needsReauthorization" class="qtp-pricing-card"><div class="qtp-section-head"><div><h3>应用分润价目</h3><p>实时 Markdown · 按平台价格</p></div><button type="button" class="qtp-secondary" :disabled="tokenPay.pricingLoading" @click="loadTokenPayPricing">{{tokenPay.pricingLoading?'查询中…':tokenPay.pricing?'刷新价目':'查询价目'}}</button></div><p v-if="tokenPay.pricingError" class="qtp-message" role="status">{{tokenPay.pricingError}}</p><pre v-if="tokenPay.pricing" class="qtp-pricing-markdown">{{tokenPay.pricing}}</pre></section>
           <p class="qtp-fixed-note">APP URL：<code>{{tokenPay.appUrl}}</code><br>首次绑定后保持不变，用于归集本应用调用量。</p>
        </template>
      </div>
    </section>
  </div>`;
  const inputMarker = '  <input ref="imageInput"';
  if (!workbench.template.includes(inputMarker)) throw new Error('Token 钱包面板找不到工作台底部挂载点。');
  workbench.template = workbench.template.replace(inputMarker, panel + '\n' + inputMarker);

  function qrSvg(value) {
    if (!value || typeof window.qrcode !== 'function') return '';
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(value);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true, alt: { text: 'TokenDance 充值二维码' }, title: { text: 'TokenDance 充值二维码' } });
    } catch (_) {
      return '';
    }
  }

  function mobileDevice() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 700);
  }

  function installTestModeEnabled() {
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('tokenpay-test') === '1';
  }

  workbench.mixins.push({
    data() {
      return {
        tokenPayOpen: false,
        tokenPayMenu: '', demoArmed: false,
        testModeRequested: installTestModeEnabled(),
        tokenPay: {
          connected: false, keyHint: '', appUrl: 'https://tokendance.space/apps/01MA6J915H9HWM9YW4H4ZYY2F3', boundAppUrl: '', appUrlLocked: false, needsReauthorization: false, provider: 'none',
          loading: false, disconnecting: false, balanceLoading: false, balance: null, balanceError: '', amount: 10, paymentBusy: false,
          payment: null, paymentMessage: '', isMobile: mobileDevice(), message: '', recovery: null,
          testMode: { enabled: false }, testBusy: false, testId: '', testMessage: '',
          redeemCode: '', redeemBusy: false, redeemMessage: '', redeemSuccess: false,
          pricing: '', pricingLoading: false, pricingError: '',
        },
      };
    },
    mounted() {
      this._tokenPayRecoveryHandler = error => this.waitForTokenPayRecovery(error);
      service.setRecoveryHandler(this._tokenPayRecoveryHandler, this.testModeRequested ? null : () => this.beforeWorkbenchAI());
      this._dismissTokenPayMenu = event => {
        if (!event.target.closest('.qtp-mascot-anchor')) this.closeTokenPayMenu();
      };
      document.addEventListener('pointerdown', this._dismissTokenPayMenu);
      this._tokenPayMessageHandler = async event => {
        if (event.data?.type === 'tokenpay-disconnected' && this._tokenPayDisconnectPopup &&
            event.source === this._tokenPayDisconnectPopup && event.origin === new URL(service.tokenPayDisconnectConfirmationUrl).origin) {
          this._tokenPayDisconnectPopup = null;
          this.finishTokenPayDisconnect();
          return;
        }
        if (this.tokenPay.disconnecting || !this._tokenPayPopup || event.origin !== this._tokenPayOAuthOrigin || event.source !== this._tokenPayPopup || event.data?.type !== 'tokenpay-oauth') return;
        this._tokenPayPopup = null;
        if (event.data.status !== 'connected') {
          this.tokenPay.message = 'Token 钱包授权没有完成，请重试。';
          return;
        }
        const generation = this._tokenPayGeneration;
        await this._tokenPayRefresh;
        if (generation !== this._tokenPayGeneration || this.tokenPay.disconnecting) return;
        const status = await this.refreshTokenPay(false);
        if (generation !== this._tokenPayGeneration || !status?.connected) return;
        this.toast('Token 钱包已连接。');
        if (['connect_wallet', 'reauthorize_api_key', 'api_key_quota'].includes(this.tokenPay.recovery?.action)) this.resolveTokenPayRecovery('已连接钱包，签签继续处理刚才的任务…');
      };
      window.addEventListener('message', this._tokenPayMessageHandler);
      if (this.testModeRequested) this.loadTokenPayTestMode();
      else {
        this.consumeTokenPayCallback();
        this.refreshTokenPay(true);
      }
    },
    beforeUnmount() {
      service.clearRecoveryHandler(this._tokenPayRecoveryHandler);
      document.removeEventListener('pointerdown', this._dismissTokenPayMenu);
      window.removeEventListener('message', this._tokenPayMessageHandler);
      clearTimeout(this._tokenPayPollTimer);
      if (this._tokenPayRecoveryPending) {
        this._tokenPayRecoveryPending.reject(new Error('Token 钱包面板已关闭，原请求未重试。'));
        this._tokenPayRecoveryPending = null;
      }
    },
  });

  const syncMascot = workbench.methods.syncMascot;
  const prepareNewLease = workbench.methods.prepareNewLease;
  Object.assign(workbench.methods, {
    prepareNewLease(...args) {
      prepareNewLease.apply(this, args);
      this.demoArmed = false;
      this.closeTokenPayMenu();
      this.closeTokenPay();
    },
    syncMascot() {
      if (this.tokenPay.recovery?.action === 'top_up_balance') {
        this.showTokenPaySadMood();
      } else {
        syncMascot.call(this);
      }
    },
    formatCredits(value) {
      if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
      return '¥' + (Number(value) / 1000000).toFixed(2);
    },
    paymentStatusLabel(status) {
      return { pending: '等待中', paid: '已到账', failed: '未完成', closed: '已关闭', refunded: '已退款', expired: '已过期' }[status] || '查询中';
    },
    tokenPayKeydown(event) {
      if (event.key !== 'Tab') return;
      const nodes = [...this.$refs.tokenPayClose?.closest('.qtp-panel')?.querySelectorAll('button,input') || []].filter(node => !node.disabled && node.getClientRects().length);
      if (!nodes.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    },
    openTokenPay() {
      this.closeTokenPayMenu();
      this.sheet = null;
      this.tokenPayOpen = true;
      if (!this.testModeRequested && !this.tokenPay.recovery?.liveDemo) this.refreshTokenPay(false);
      this.$nextTick(() => this.$refs.tokenPayClose?.focus());
    },
    openTokenPayMenu(event, mascot) {
      if (this.testModeRequested || this.tokenPayOpen) return;
      event.preventDefault();
      this.tokenPayMenu = mascot;
      this.$nextTick(() => {
        const button = this.$refs.tokenPayNormal;
        (Array.isArray(button) ? button[0] : button)?.focus();
      });
    },
    closeTokenPayMenu(restoreFocus = false) {
      const mascot = this.tokenPayMenu;
      this.tokenPayMenu = '';
      if (restoreFocus && mascot) this.$refs[mascot + 'Wallet']?.focus();
    },
    chooseTokenPayDemo(enabled) {
      this.closeTokenPayMenu(true);
      this.demoArmed = enabled && !this.tokenPay.recovery;
      if (!enabled && this.tokenPay.recovery?.liveDemo) this.cancelTokenPayRecovery('已退出演示，本次任务未提交。');
      this.toast(this.demoArmed ? '已准备：下一次 AI 操作将演示余额不足' : enabled ? '请先结束当前钱包操作' : '已回到正常使用');
    },
    async beforeWorkbenchAI() {
      if (!this.demoArmed) return;
      // Reserve the one-shot demo before awaiting OAuth, so another request cannot take it.
      this.demoArmed = false;
      await this._tokenPayRefresh;
      if (!this.tokenPay.connected) {
        const connected = await this.waitForTokenPayRecovery({ recoveryAction: 'connect_wallet' });
        if (!connected) throw new Error('请先完成当前钱包操作，再重试。');
      }
      const ready = await this.waitForTokenPayRecovery({ recoveryAction: 'top_up_balance', code: 'tokenpay_live_demo' });
      if (!ready) throw new Error('请先完成当前钱包操作，再重试。');
    },
    closeTokenPay() {
      if (this._tokenPayRecoveryPending) { this.cancelTokenPayRecovery(); return; }
      this.tokenPayOpen = false;
    },
    async consumeTokenPayCallback() {
      const result = new URLSearchParams(location.search).get('tokenpay');
      if (!result) return;
      const clean = new URL(location.href);
      clean.searchParams.delete('tokenpay');
      history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
      this.tokenPayOpen = true;
      if (result === 'connected') this.toast('Token 钱包已连接，正在读取余额。');
      else this.toast('Token 钱包授权没有完成，请重试。');
      await this.refreshTokenPay(false);
      this.$nextTick(() => this.$refs.tokenPayClose?.focus());
    },
    async refreshTokenPay(silent = false) {
      if (this.tokenPay.disconnecting) return null;
      if (this._tokenPayRefresh) return this._tokenPayRefresh;
      const generation = this._tokenPayGeneration;
      this._tokenPayRefresh = (async () => {
        if (!silent) {
          this.tokenPay.loading = true;
          this.tokenPay.message = '';
        }
        try {
          const status = await service.getTokenPayStatus();
          if (generation !== this._tokenPayGeneration) return null;
          if (this.tokenPay.keyHint !== status.key_hint || this.tokenPay.boundAppUrl !== (status.bound_app_url || '') || !status.connected) {
            this.tokenPay.balance = null;
            this.tokenPay.balanceError = '';
            this.tokenPay.pricing = '';
            this.tokenPay.pricingError = '';
          }
          Object.assign(this.tokenPay, { connected: !!status.connected, keyHint: status.key_hint || '', appUrl: status.app_url || this.tokenPay.appUrl, boundAppUrl: status.bound_app_url || '', appUrlLocked: !!status.app_url_locked, needsReauthorization: !!status.needs_reauthorization, provider: status.provider || 'none' });
          if (this.tokenPay.connected) {
            this.tokenPay.balanceLoading = true;
            try {
              const balance = await service.getTokenPayBalance();
              if (generation !== this._tokenPayGeneration) return null;
              this.tokenPay.balance = balance;
              this.tokenPay.balanceError = '';
            } catch (error) {
              if (generation !== this._tokenPayGeneration) return null;
              this.tokenPay.balanceError = error.status === 504 ? '余额刷新超时，请点「刷新余额」重试。' : (error.message || '余额暂时读取失败。');
            } finally {
              if (generation === this._tokenPayGeneration) this.tokenPay.balanceLoading = false;
            }
            await this.restorePendingTokenPayPayment();
          }
          if (this.tokenPay.recovery?.action === 'top_up_balance') this.showTokenPaySadMood();
          return status;
        } catch (error) {
          if (!silent && generation === this._tokenPayGeneration) this.tokenPay.message = error.message || 'Token 钱包状态读取失败。';
          return null;
        } finally {
          if (generation === this._tokenPayGeneration) {
            this.tokenPay.loading = false;
            this._tokenPayRefresh = null;
          }
        }
      })();
      return this._tokenPayRefresh;
    },
    async disconnectTokenPay() {
      if (this.tokenPay.disconnecting || this.tokenPay.paymentBusy || this.tokenPay.redeemBusy) return;
      if (location.protocol === 'file:' || this._tokenPayNeedsDisconnectConfirmation) {
        this._tokenPayDisconnectPopup = window.open(service.tokenPayDisconnectConfirmationUrl, 'qianle-tokenpay-disconnect', 'popup,width=470,height=320');
        if (!this._tokenPayDisconnectPopup) this.tokenPay.message = '浏览器拦截了确认窗口。请允许弹窗后，再点「断开连接」。';
        return;
      }
      if (!window.confirm('断开此工作台的钱包连接？之后使用 AI 需要重新授权。已发起的支付不会自动取消。')) return;
      this.tokenPay.disconnecting = true;
      try {
        await service.disconnectTokenPay();
        this.finishTokenPayDisconnect();
      } catch (error) {
        if (error.status === 403) {
          this._tokenPayNeedsDisconnectConfirmation = true;
          this.tokenPay.message = '请再点一次「断开连接」，在弹出的确认窗口中完成。';
        } else this.tokenPay.message = error.message || '暂时无法断开钱包，请重试。';
      } finally { this.tokenPay.disconnecting = false; }
    },
    finishTokenPayDisconnect() {
      this._tokenPayGeneration = (this._tokenPayGeneration || 0) + 1;
      this._tokenPayRefresh = null;
      this._tokenPayPopup?.close();
      this._tokenPayPopup = null;
      clearTimeout(this._tokenPayPollTimer);
      this.demoArmed = false;
      if (this._tokenPayRecoveryPending) this.cancelTokenPayRecovery('钱包已断开，原请求没有重试。', true);
      Object.assign(this.tokenPay, {
        connected: false, keyHint: '', balance: null, balanceError: '', balanceLoading: false,
        boundAppUrl: '', needsReauthorization: false, pricing: '', pricingError: '',
        loading: false, payment: null, paymentMessage: '', redeemCode: '', redeemMessage: '',
        message: '已断开连接，可以重新授权。',
      });
    },
    async connectTokenPay() {
      if (this.tokenPay.loading) return;
      this.tokenPay.loading = true; this.tokenPay.message = '';
      const popup = window.open('about:blank', 'qianle-tokenpay-oauth', 'popup,width=520,height=720');
      if (!popup) {
        this.tokenPay.loading = false;
        this.tokenPay.message = '浏览器拦截了授权弹窗，请允许本站打开弹窗后重试。';
        return;
      }
      this._tokenPayPopup = popup;
      try {
        const result = await service.startTokenPayOAuth();
        if (!result?.auth_url) throw new Error('授权地址没有返回，请稍后重试。');
        const callback = new URL(result.auth_url).searchParams.get('callback_url');
        this._tokenPayOAuthOrigin = new URL(callback).origin;
        popup.location.assign(result.auth_url);
        this.tokenPay.loading = false;
      } catch (error) {
        popup.close();
        this._tokenPayPopup = null;
        this.tokenPay.loading = false;
        this.tokenPay.message = error.message || '无法打开 TokenDance 授权页。';
      }
    },
    async loadTokenPayTestMode() {
      try {
        const serverMode = await service.getTokenPayTestMode();
        this.tokenPay.testMode.enabled = serverMode.enabled === true && serverMode.session_based === true;
        if (!this.tokenPay.testMode.enabled) this.tokenPay.testMessage = '测试模式尚未在本机后端开启。';
      } catch (_) {
        this.tokenPay.testMessage = '无法读取本机测试模式。';
      }
    },
    showTokenPaySadMood() {
      for (const mascot of [this.$refs.mascot, this.$refs.chatMascot]) {
        mascot?.stopThink();
        mascot?.setMood('shy', '我的 Token 不够花了，先给我充点额度吧。', 0);
      }
    },
    async runTokenPayTest() {
      if (!this.tokenPay.testMode.enabled || this.tokenPay.testBusy || this.tokenPay.testId || this.tokenPay.recovery) return;
      this.tokenPay.testBusy = true;
      this.tokenPay.testMessage = '';
      try {
        const { id } = await service.triggerTokenPayTestInsufficientBalance();
        if (!id) throw new Error('模拟会话未建立，请重试。');
        this.tokenPay.testId = id;
        service.runTokenPayTestRequest(id).then(result => {
          this.tokenPay.testMessage = result.text;
          this.toast(result.text);
        }).catch(error => {
          this.tokenPay.testMessage = error.message || '模拟测试未完成。';
        }).finally(() => { this.tokenPay.testId = ''; });
      } catch (error) {
        this.tokenPay.testMessage = error.message || '模拟测试失败。';
      } finally { this.tokenPay.testBusy = false; }
    },
    async setTokenPayTestPayment(status) {
      if (!this.tokenPay.testId || !this.tokenPay.recovery?.simulation || this.tokenPay.testBusy) return;
      this.tokenPay.testBusy = true;
      try {
        const result = await service.setTokenPayTestPaymentStatus(this.tokenPay.testId, status);
        if (!this.tokenPay.recovery?.simulation) return;
        if (result.status === 'paid') this.resolveTokenPayRecovery('', true);
        else this.cancelTokenPayRecovery(`模拟支付${this.paymentStatusLabel(result.status)}，原请求未重试。`, true);
      } catch (error) { this.tokenPay.testMessage = error.message || '模拟支付失败。'; }
      finally { this.tokenPay.testBusy = false; }
    },
    waitForTokenPayRecovery(error) {
      const simulation = error.code === 'tokenpay_test_recovery';
      const liveDemo = error.code === 'tokenpay_live_demo';
      if (!simulation && this.testModeRequested) return false;
      if (this._tokenPayRecoveryPending) {
        const recovery = this.tokenPay.recovery;
        return !liveDemo && recovery.simulation === simulation && recovery.liveDemo === liveDemo && recovery.action === error.recoveryAction ? this._tokenPayRecoveryPending.promise : false;
      }
      this.closeTokenPayMenu();
      this.tokenPayOpen = error.recoveryAction !== 'top_up_balance';
      this.tokenPay.recovery = { action: error.recoveryAction, simulation, liveDemo };
      this.tokenPay.message = '';
      if (error.recoveryAction === 'connect_wallet') this.tokenPay.connected = false;
      if (error.recoveryAction === 'top_up_balance') this.showTokenPaySadMood();
      if (error.recoveryAction === 'api_key_quota') {
        const mascot = this.$refs.mascot;
        mascot?.setMood('shy', '这个周期的额度用完啦，充值不会解除本周期限额。', 0);
      }
      const promise = new Promise((resolve, reject) => { this._tokenPayRecoveryPending = { resolve, reject, promise: null }; });
      this._tokenPayRecoveryPending.promise = promise;
      if (simulation) this.tokenPay.testMessage = '余额不足，本次模拟请求已暂停。';
      if (this.tokenPayOpen) this.$nextTick(() => this.$refs.tokenPayClose?.focus());
      return promise;
    },
    cancelTokenPayRecovery(message = '你暂未充值，原请求没有重试。', keepOpen = false) {
      const pending = this._tokenPayRecoveryPending;
      if (!pending) { this.tokenPayOpen = false; return; }
      this._tokenPayRecoveryPending = null;
      this.tokenPay.recovery = null;
      pending.reject(new Error(message));
      this.tokenPayOpen = keepOpen;
      this.resetTokenPayMascots();
    },
    resolveTokenPayRecovery(message = '充值已到账，签签正在继续刚才的请求…', keepOpen = false) {
      const pending = this._tokenPayRecoveryPending;
      if (!pending) return;
      this._tokenPayRecoveryPending = null;
      this.tokenPay.recovery = null;
      pending.resolve(true);
      if (message) this.toast(message);
      this.tokenPayOpen = keepOpen;
      this.resetTokenPayMascots();
    },
    resetTokenPayMascots() {
      for (const mascot of [this.$refs.mascot, this.$refs.chatMascot]) {
        mascot?.setMood('idle', '', 0);
      }
      this.syncMascot();
    },
    async beginTokenPayPayment() {
      if (this.tokenPay.disconnecting) return;
      if (!this.tokenPay.connected) { this.tokenPay.message = '请先连接 Token 钱包。'; return; }
      const amount = Number(this.tokenPay.amount);
      if (!Number.isInteger(amount) || amount < 1 || amount > 100000) { this.tokenPay.message = '充值金额须为 1 至 100000 元的整数。'; return; }
      this.tokenPay.paymentBusy = true; this.tokenPay.message = ''; this.tokenPay.payment = null; clearTimeout(this._tokenPayPollTimer);
      try {
        const payment = await service.createTokenPayPayment(amount);
        payment.qrSvg = qrSvg(payment.payment_url);
        this.tokenPay.payment = payment;
        this.tokenPay.paymentMessage = '每 3 秒自动核对一次，只有确认 paid 才会继续原请求。';
        this.scheduleTokenPayPoll();
      } catch (error) { this.tokenPay.message = error.message || '充值会话创建失败，请稍后重试。'; }
      finally { this.tokenPay.paymentBusy = false; }
    },
    async restorePendingTokenPayPayment() {
      if (this.tokenPay.payment || this.tokenPay.paymentBusy) return;
      const generation = this._tokenPayGeneration;
      try {
        const result = await service.getPendingTokenPayPayments();
        const session = result.sessions?.[0];
        if (!session || generation !== this._tokenPayGeneration || this.tokenPay.payment || this.tokenPay.paymentBusy) return;
        session.status = 'pending';
        this.tokenPay.isMobile = mobileDevice();
        session.qrSvg = this.tokenPay.isMobile ? '' : qrSvg(session.payment_url);
        this.tokenPay.payment = session;
        this.tokenPay.paymentMessage = '已恢复未完成的充值会话，继续核对到账状态。';
        this.scheduleTokenPayPoll();
      } catch (_) {
        // Session restoration is best-effort; wallet status and balance remain available.
      }
    },
    scheduleTokenPayPoll() {
      clearTimeout(this._tokenPayPollTimer);
      if (this.tokenPay.payment?.status !== 'pending') return;
      const expiredAt = Number(this.tokenPay.payment.expired_at || 0);
      if (expiredAt && Date.now() / 1000 >= expiredAt) { this.tokenPay.payment.status = 'expired'; this.tokenPay.paymentMessage = '支付会话已过期。'; return; }
      this._tokenPayPollTimer = setTimeout(() => this.checkTokenPayPayment(true), 3000);
    },
    async checkTokenPayPayment(silent = false) {
      const payment = this.tokenPay.payment;
      if (!payment?.id || payment.status !== 'pending' || this._tokenPayPaymentChecking) return;
      this._tokenPayPaymentChecking = true;
      try {
        const status = await service.getTokenPayPaymentStatus(payment.id);
        if (payment !== this.tokenPay.payment) return;
        Object.assign(payment, status);
        if (status.status === 'paid') {
          payment.qrSvg = '';
          this.tokenPay.paymentMessage = '到账已确认。';
          await this.refreshTokenPay(true);
          if (payment !== this.tokenPay.payment || this.tokenPay.disconnecting) return;
          if (this.tokenPay.recovery?.action === 'top_up_balance' && !this.tokenPay.recovery.simulation && !this.tokenPay.recovery.liveDemo) this.resolveTokenPayRecovery();
        } else if (['failed', 'closed', 'refunded', 'expired'].includes(status.status)) {
          this.tokenPay.paymentMessage = '支付状态：' + this.paymentStatusLabel(status.status) + '。';
        } else {
          this.tokenPay.paymentMessage = silent ? '仍在等待支付，签签会继续查询。' : '还没有确认到账，请稍候。';
          this.scheduleTokenPayPoll();
        }
      } catch (error) {
        if (payment !== this.tokenPay.payment) return;
        this.tokenPay.paymentMessage = error.message || '支付状态暂时无法读取，稍后会继续查询。';
        this.scheduleTokenPayPoll();
      } finally { this._tokenPayPaymentChecking = false; }
    },
    launchAlipay() {
      const url = this.tokenPay.payment?.alipay_url;
      if (!url) { this.tokenPay.paymentMessage = '当前会话没有支付宝深链，请改用电脑扫码。'; return; }
      window.location.assign(url);
    },
    async redeemTokenPay() {
      if (!this.tokenPay.redeemCode || this.tokenPay.disconnecting) return;
      this.tokenPay.redeemBusy = true; this.tokenPay.redeemMessage = ''; this.tokenPay.redeemSuccess = false;
      try {
        const result = await service.redeemTokenPayCode(this.tokenPay.redeemCode);
        this.tokenPay.redeemCode = ''; this.tokenPay.redeemSuccess = true;
        this.tokenPay.redeemMessage = '已兑换 ' + this.formatCredits(result.credits) + ' 额度。';
        await this.refreshTokenPay(true);
      } catch (error) { this.tokenPay.redeemMessage = error.message || '兑换失败，请检查兑换码。'; }
      finally { this.tokenPay.redeemBusy = false; }
    },
    async loadTokenPayPricing() {
      if (!this.tokenPay.connected || this.tokenPay.needsReauthorization || this.tokenPay.pricingLoading) return;
      const appUrl = this.tokenPay.boundAppUrl;
      this.tokenPay.pricingLoading = true;
      this.tokenPay.pricingError = '';
      try {
        const result = await service.getTokenPayProfitSharePricing();
        if (appUrl !== this.tokenPay.boundAppUrl || this.tokenPay.disconnecting) return;
        this.tokenPay.pricing = result.markdown;
      } catch (error) {
        if (appUrl !== this.tokenPay.boundAppUrl || this.tokenPay.disconnecting) return;
        this.tokenPay.pricingError = error.message || '应用分润价目暂时无法读取。';
      } finally {
        this.tokenPay.pricingLoading = false;
      }
    },
  });
})();
