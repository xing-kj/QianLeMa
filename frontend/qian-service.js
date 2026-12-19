(function () {
  'use strict';
  // 统一服务地址：从 FastAPI 提供的 /app 页面打开时走同源；保留 file:// 原型的本机回退。
  // 供应商地址和密钥只由服务端读取，浏览器永远不直接持有 DeepSeek 密钥。
  const fallbackBase = 'http://127.0.0.1:8310';
  const localHost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const tokenPayTestPage = localHost && new URLSearchParams(location.search).get('tokenpay-test') === '1';
  const sameOrigin = /^https?:$/.test(location.protocol) && (!localHost || location.port === '8310' || tokenPayTestPage) ? location.origin : fallbackBase;
  const BASE = (window.QianApiBase || sameOrigin).replace(/\/$/, '');
  const API = BASE + '/rental-review';
  const SIGN_SYSTEM = '你是签签，租房合同小助手。请用温柔、简短的中文回复，一般不超过三句话。';
  const CONTRACT_EXTRACT_PROMPT = '逐字识别合同图片中的全部可辨认文字，保留条款编号、金额、期限、限制及附注。不审查、不总结，不补全无法辨认的文字。';
  const CHAT_EXTRACT_PROMPT = '按顺序逐字提取聊天截图，保留可见发送人、时间和原话；不可见的信息注明未知，不编造承诺。';
  let recoveryHandler = null;
  let workbenchGate = null;

  class QianServiceError extends Error {
    constructor(message, details = {}) {
      super(message);
      this.name = 'QianServiceError';
      Object.assign(this, details);
    }
  }

  function errorFromResponse(response, data, fallback) {
    let detail = data && data.detail;
    let message = typeof detail === 'string' ? detail : '';
    if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
      message = typeof detail.message === 'string' ? detail.message : '';
    }
    if (!message && Array.isArray(detail)) {
      const imageIssue = detail.find(item => Array.isArray(item.loc) && item.loc.includes('image'));
      if (imageIssue?.type === 'string_too_long') message = '这张图片太大，已保留上传资料。请重新选图或拆成单页后重试。';
      else if (imageIssue?.type === 'missing') message = '图片没有完整传到 AI 服务，资料已保留，请重新上传后重试。';
      else if (imageIssue) message = '图片格式或内容无法识别，资料已保留，请换成清晰的 JPG、PNG 或 WebP 图片后重试。';
    }
    const structured = detail && typeof detail === 'object' && !Array.isArray(detail) ? detail : {};
    return new QianServiceError(message || fallback || ('AI 请求失败（HTTP ' + response.status + '），资料已保留，请重试。'), {
      status: response.status,
      code: typeof structured.code === 'string' ? structured.code : '',
      recoveryAction: typeof structured.action === 'string' ? structured.action : '',
    });
  }

  async function withRecovery(operation) {
    let retried = false;
    while (true) {
      try {
        return await operation();
      } catch (error) {
        if (!error?.recoveryAction || retried || typeof recoveryHandler !== 'function') throw error;
        retried = true;
        const accepted = await recoveryHandler(error);
        if (!accepted) throw error;
      }
    }
  }

  async function request(path, body, local) {
    if (tokenPayTestPage) throw new Error('钱包测试页只运行模拟请求，请在正常工作台使用 AI。');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 195000);
    try {
      let response;
      try {
        response = await fetch(API + (local ? '/local' : '') + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        throw new Error(location.protocol === 'file:'
          ? '连接不到签了吗 AI 服务，请先运行“启动签了吗AI.cmd”，再重试。资料已保留。'
          : '签了吗后端暂时没有响应，请确认服务仍在运行后重试。资料已保留。');
      }
      let data;
      try { data = await response.json(); } catch (_) {
        throw new Error('AI 服务返回格式异常，请重试。');
      }
      if (!response.ok) {
        throw errorFromResponse(response, data, 'AI 请求失败（HTTP ' + response.status + '），资料已保留，请重试。');
      }
      if (typeof data.text !== 'string' || !data.text.trim()) throw new Error('AI 没有返回有效内容，请重试。');
      return data.text.trim();
    } finally { clearTimeout(timer); }
  }

  function callAI(history, system) {
    const body = {
      system: system || SIGN_SYSTEM,
      messages: history.map(message => ({
        role: message.role === 'ai' || message.role === 'assistant' ? 'assistant' : 'user',
        content: String(message.text || ''),
      })),
    };
    return runAI(local => request('/chat', body, local));
  }

  function describeImage(image, prompt) {
    return runAI(local => request('/image', { image, prompt: prompt || CONTRACT_EXTRACT_PROMPT }, local));
  }

  async function transcribeAudioOnce(file, options, local) {
    if (tokenPayTestPage) throw new Error('钱包测试页只运行模拟请求，请在正常工作台转写录音。');
    const limit = 50 * 1024 * 1024;
    if (!/\.(mp3|m4a|wav|aac|flac|ogg|opus|webm)$/i.test(file?.name || '')) throw new Error('请选择支持的录音格式：MP3、M4A、WAV、AAC、FLAC、OGG、OPUS 或 WEBM。');
    if (file.size > limit) throw new Error('录音不能超过 50 MB，请分段后上传。');
    const match = String(file.url || '').match(/^data:([^;,]*);base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) throw new Error('录音内容无法读取，请重新选择录音。');
    const encoded = match[2].replace(/\s/g, '');
    const bytes = encoded.length * 3 / 4 - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
    if (bytes > limit) throw new Error('录音不能超过 50 MB，请分段后上传。');
    let binary;
    try { binary = atob(encoded); } catch (_) { throw new Error('录音内容无法读取，请重新选择录音。'); }
    if (!binary.length) throw new Error('录音为空，请重新选择录音。');
    const body = new FormData();
    body.append('file', new Blob([Uint8Array.from(binary, char => char.charCodeAt(0))], { type: match[1] || 'application/octet-stream' }), file.name);
    const controller = new AbortController(), abort = () => controller.abort();
    if (options.signal?.aborted) controller.abort();
    else options.signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 650000);
    try {
      let response;
      const endpoint = local ? API + '/local/audio/transcribe' : BASE + '/audio/transcribe';
      try { response = await fetch(endpoint, { method: 'POST', body, signal: controller.signal }); }
      catch (error) {
        if (error.name === 'AbortError') throw error;
        throw new Error('连接不到录音转写服务，录音已保留，请确认签了吗后端正在运行。');
      }
      let result;
      try { result = await response.json(); } catch (_) { throw new Error('转写服务返回格式异常，录音已保留，请稍后重试。'); }
      if (!response.ok) throw errorFromResponse(response, result, '录音转写失败（HTTP ' + response.status + '），录音已保留。');
      if (typeof result.text !== 'string' || !result.text.trim()) throw new Error('没有识别到有效文字，请检查录音是否清晰。');
      const seconds = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
      const segments = (Array.isArray(result.segments) ? result.segments : []).filter(segment => typeof segment?.text === 'string' && segment.text.trim()).map(segment => {
        const start = seconds(segment.start), end = seconds(segment.end);
        return { text: segment.text.trim(), speaker: typeof segment.speaker === 'string' || typeof segment.speaker === 'number' ? String(segment.speaker) : '', start, end: start !== null && end !== null && end < start ? null : end };
      });
      return { text: result.text.trim(), segments };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  }

  function transcribeAudio(file, options = {}) {
    return runAI(local => transcribeAudioOnce(file, options, local), options.signal);
  }

  async function runAI(operation, signal) {
    const gate = workbenchGate;
    signal?.throwIfAborted();
    if (gate) await gate();
    return withRecovery(() => {
      signal?.throwIfAborted();
      return operation(!!gate);
    });
  }

  async function localApi(path, options = {}) {
    const response = await fetch(BASE + path, {
      method: options.method || 'GET',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
    let data;
    try { data = await response.json(); } catch (_) { data = {}; }
    if (!response.ok) throw errorFromResponse(response, data, 'Token 钱包请求失败（HTTP ' + response.status + '）。');
    return data;
  }

  // 原入口保留别名，玩偶打招呼和前置流程无需改版。
  window.QianService = {
    callAI, describeImage, transcribeAudio,
    callQwen: callAI, qwenDescribeImage: describeImage,
    CONTRACT_EXTRACT_PROMPT, CHAT_EXTRACT_PROMPT,
    QianServiceError,
    setRecoveryHandler(handler, beforeRequest = null) {
      recoveryHandler = handler;
      workbenchGate = beforeRequest;
    },
    clearRecoveryHandler(handler) {
      if (!handler || recoveryHandler === handler) {
        recoveryHandler = null;
        workbenchGate = null;
      }
    },
    getTokenPayStatus() { return localApi('/tokenpay/status'); },
    getTokenPayTestMode() { return localApi('/tokenpay/test-mode'); },
    triggerTokenPayTestInsufficientBalance() { return localApi('/tokenpay/test/insufficient-balance', { method: 'POST' }); },
    runTokenPayTestRequest(id) {
      return withRecovery(() => localApi('/tokenpay/test/sessions/' + encodeURIComponent(id) + '/chat', { method: 'POST' }));
    },
    setTokenPayTestPaymentStatus(id, status) {
      return localApi('/tokenpay/test/sessions/' + encodeURIComponent(id) + '/payment-status', { method: 'POST', body: { status } });
    },
    startTokenPayOAuth() { return localApi('/tokenpay/oauth/start'); },
    disconnectTokenPay() { return localApi('/tokenpay/disconnect', { method: 'POST', body: {} }); },
    tokenPayDisconnectConfirmationUrl: BASE + '/tokenpay/disconnect/confirm',
    getTokenPayBalance() { return localApi('/tokenpay/balance'); },
    getTokenPayProfitSharePricing() { return localApi('/tokenpay/profit-share/pricing'); },
    createTokenPayPayment(amount) { return localApi('/tokenpay/payment/sessions', { method: 'POST', body: { amount } }); },
    getTokenPayPaymentStatus(id) { return localApi('/tokenpay/payment/sessions/' + encodeURIComponent(id)); },
    getPendingTokenPayPayments() { return localApi('/tokenpay/payment/sessions'); },
    redeemTokenPayCode(code) { return localApi('/tokenpay/redeem', { method: 'POST', body: { code } }); },
  };
})();
