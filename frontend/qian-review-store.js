(function (global) {
  'use strict';
  const clone = value => JSON.parse(JSON.stringify(value));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const now = () => new Date().toISOString();
  const uid = prefix => prefix + '-' + (global.crypto && global.crypto.randomUUID ? global.crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  const states = ['unanswered', 'undecided', 'answered'];
  const strengths = ['尚未明确', '必须满足', '优先希望', '可以协商'];
  const forbidden = ['__proto__', 'prototype', 'constructor'];
  function safe(value) {
    if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') throw new Error('档案含有不可保存的数据');
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('档案含有无效数字');
    if (value && typeof value === 'object') Object.keys(value).forEach(key => { if (forbidden.includes(key)) throw new Error('档案含有不安全字段'); safe(value[key]); });
    return value;
  }
  function json(value) { safe(value); return clone(value); }
  function immutable(value) { if (value && typeof value === 'object') { Object.keys(value).forEach(key => immutable(value[key])); Object.freeze(value); } return value; }
  const initial = { schemaVersion: 1, leaseId: uid('lease'), revision: 0, requirements: {}, basics: {}, changes: [], evidence: [], prompts: [], reviews: [], ui: { confirmed: false, stage: 'greet', requirementIndex: 0, triggered: [] }, workbench: null };
  const status = { ready: false, saving: false, saved: false, error: '' };
  const state = global.Vue.reactive(Object.assign(initial, { status }));
  let db = null, initialization = null, loading = true, replaying = false, restored = false, writeQueue = Promise.resolve(), persistId = 0;
  const pending = [];
  function requirement(key) { return { key, answerState: 'unanswered', answer: null, conditions: {}, strength: '尚未明确', active: true, version: 0 }; }
  function seed() {
    const config = global.QianReviewConfig || {};
    [].concat(config.cards || [], config.conditionalCards || []).forEach(card => { if (card && typeof card.id === 'string' && !forbidden.includes(card.id) && !state.requirements[card.id]) state.requirements[card.id] = requirement(card.id); });
  }
  seed();
  function snapshot() { const result = {}; Object.keys(state).forEach(key => { if (key !== 'status') result[key] = state[key]; }); return clone(result); }
  function replace(data) { Object.keys(state).forEach(key => { if (key !== 'status' && !Object.prototype.hasOwnProperty.call(data, key)) delete state[key]; }); Object.keys(data).forEach(key => { if (key !== 'status') state[key] = ['changes', 'evidence', 'prompts', 'reviews'].includes(key) ? data[key].map(item => immutable(clone(item))) : clone(data[key]); }); seed(); }
  function assert(condition, message) { if (!condition) throw new Error(message || '档案格式无效'); }
  function object(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
  function configuredCards() { const config = global.QianReviewConfig || {}; return [].concat(config.cards || [], config.conditionalCards || []); }
  function validateResultRows(rows, ids) {
    assert(Array.isArray(rows));
    rows.forEach(row => {
      assert(object(row) && ['key', 'title', 'requirement', 'statement', 'clarity', 'costImpact', 'basicRisk', 'nextStep'].every(key => typeof row[key] === 'string') && ['符合', '不符合', '附条件符合', '未约定', '待核实'].includes(row.status) && Array.isArray(row.sources));
      if (row.attention !== undefined) assert(['first','next','none'].includes(row.attention), '问题优先级无效');
      for (const field of ['headline','reason','ask']) if (row[field] !== undefined) assert(typeof row[field] === 'string', '现场提问格式无效');
      row.sources.forEach(source => assert(object(source) && typeof source.evidenceId === 'string' && ids.has(source.evidenceId) && typeof source.quote === 'string', '结果引用了不存在的证据'));
    });
  }
  function validateSession(session, archive) {
    if (session === null) return;
    const message = '工作台会话结构无效';
    const check = condition => assert(condition, message);
    const count = value => Number.isInteger(value) && value >= 0;
    const identifier = value => (typeof value === 'string' && value.length > 0) || (Number.isInteger(value) && value > 0);
    const features = ['contract', 'audio', 'promise', 'inspection'];
    const modes = ['demo', 'real'];
    const ids = new Set(archive.evidence.map(item => item.id));
    const promptIds = new Set(archive.prompts.map(item => item.id));
    const cards = configuredCards();
    const strings = value => Array.isArray(value) && value.every(item => typeof item === 'string');
    const version = value => count(value) && value <= archive.revision;
    let maxFile = 0;
    function attachment(file) {
      check(object(file) && identifier(file.id) && typeof file.name === 'string' && typeof file.url === 'string');
      check((file.url === '' && file.loading === true) || /^data:(?:image\/[a-z0-9.+-]+|audio\/[a-z0-9.+-]+|application\/octet-stream)?(?:;[^,]*)?,/i.test(file.url));
      if (typeof file.id === 'number') maxFile = Math.max(maxFile, file.id);
      ['loading', 'playError'].forEach(key => { if (file[key] !== undefined) check(typeof file[key] === 'boolean'); });
      if (file.duration !== undefined) check(typeof file.duration === 'string');
      if (file.addedAt !== undefined) check(typeof file.addedAt === 'string' && Number.isFinite(Date.parse(file.addedAt)));
      if (file.inspectionGroup !== undefined) check(['entrance','bathroom','kitchen','appliances','furniture','windows'].includes(file.inspectionGroup));
      if (file.purpose !== undefined) check(['overview','detail'].includes(file.purpose));
      if (file.interrupted !== undefined) check(typeof file.interrupted === 'boolean');
      if (file.read !== undefined) check(['reading', 'done', 'failed'].includes(file.read));
      if (file.readError !== undefined) check(typeof file.readError === 'string');
      if (file.materialKind !== undefined) check(['audio', 'chat', 'contract'].includes(file.materialKind));
      if (file.readAt !== undefined) check(typeof file.readAt === 'string' && Number.isFinite(Date.parse(file.readAt)));
      if (file.text !== undefined) check(typeof file.text === 'string');
      if (file.segments !== undefined) {
        check(Array.isArray(file.segments));
        const seconds = value => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
        file.segments.forEach(segment => check(object(segment) && typeof segment.text === 'string' && typeof segment.speaker === 'string' && seconds(segment.start) && seconds(segment.end)));
      }
    }
    function files(list) { check(Array.isArray(list)); list.forEach(attachment); }
    function inspection(list) {
      check(Array.isArray(list));
      list.forEach(item => { check(object(item) && identifier(item.id) && typeof item.group === 'string' && typeof item.name === 'string' && ['pending', 'ok', 'issue'].includes(item.status) && typeof item.note === 'string'); files(item.photos); });
    }
    function draft(value) {
      check(object(value)); files(value.files); files(value.contracts);
      check((value.resumeTaskId === null || identifier(value.resumeTaskId)) && typeof value.note === 'string' && typeof value.speaker === 'string' && strings(value.focus) && typeof value.focusTouched === 'boolean' && typeof value.useExisting === 'boolean');
      if (value.checks !== undefined) inspection(value.checks);
      if (value.legacyChecks !== undefined) inspection(value.legacyChecks);
      if (value.recordedAt !== undefined) check(typeof value.recordedAt === 'string' && Number.isFinite(Date.parse(value.recordedAt)));
      if (value.photos !== undefined) files(value.photos);
      if (value.existingContract !== undefined) check(typeof value.existingContract === 'string');
      if (value.supplementary !== undefined) {
        check(object(value.supplementary));
        files(value.supplementary.audio);
        files(value.supplementary.chat);
      }
      if (value.transcription !== undefined) {
        const transcript = value.transcription;
        check(object(transcript) && typeof transcript.text === 'string' && transcript.text.trim().length > 0 && Array.isArray(transcript.segments));
        check(identifier(transcript.fileId) && typeof transcript.filename === 'string' && value.files.some(file => file.id === transcript.fileId && file.name === transcript.filename));
        check(typeof transcript.completedAt === 'string' && Number.isFinite(Date.parse(transcript.completedAt)));
        const seconds = value => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
        transcript.segments.forEach(segment => {
          check(object(segment) && typeof segment.text === 'string' && typeof segment.speaker === 'string' && seconds(segment.start) && seconds(segment.end));
          check(segment.start === null || segment.end === null || segment.end >= segment.start);
        });
        if (value.speakerNames !== undefined) {
          check(Array.isArray(value.speakerNames));
          const named = new Set();
          value.speakerNames.forEach(item => {
            check(object(item) && typeof item.speaker === 'string' && !named.has(item.speaker) && ['房东', '租客', '中介', '其他'].includes(item.name) && transcript.segments.some(segment => segment.speaker === item.speaker));
            named.add(item.speaker);
          });
        }
      }
    }
    function requirementSnapshot(requirements, maximum) {
      check(object(requirements));
      Object.keys(requirements).forEach(key => {
        const item = requirements[key], card = cards.find(candidate => candidate.id === key);
        check(!!card && object(item) && item.key === key && states.includes(item.answerState) && (item.answer === null || typeof item.answer === 'string') && object(item.conditions) && strengths.includes(item.strength) && typeof item.active === 'boolean' && count(item.version) && item.version <= maximum);
        if (item.answer !== null && Array.isArray(card.options)) check(card.options.some(option => option.value === item.answer) || (item.answerState === 'undecided' && item.answer === 'undecided'));
      });
    }
    function review(value) {
      check(object(value) && typeof value.summary === 'string' && ['priorities', 'questions', 'triggers'].every(key => strings(value[key])));
      if (value.hasContract !== undefined) check(typeof value.hasContract === 'boolean');
      if (value.presentationVersion !== undefined) check(typeof value.presentationVersion === 'string');
      validateResultRows(value.items, ids);
    }
    function result(value, feature) {
      check(object(value));
      if (feature === 'inspection') {
        check(count(value.checked) && count(value.total) && value.checked <= value.total && typeof value.note === 'string');
        inspection(value.issues); inspection(value.pending); files(value.unassigned);
      } else {
        check(typeof value.summary === 'string' && Array.isArray(value.items));
        value.items.forEach(item => {
          const fields = feature === 'contract' ? ['topic', 'original', 'issue', 'advice'] : feature === 'audio' ? ['time', 'topic', 'said'] : ['topic', 'said', 'written', 'advice'];
          check(object(item) && fields.every(key => typeof item[key] === 'string'));
          if (feature === 'promise') check(['mismatch', 'missing', 'ok', 'pending'].includes(item.level));
        });
        if (feature === 'audio') check(typeof value.transcript === 'string' && strings(value.questions));
      }
    }
    check(object(session) && modes.includes(session.mode) && features.includes(session.current));
    check(object(session.drafts) && features.every(key => Object.prototype.hasOwnProperty.call(session.drafts, key)));
    features.forEach(key => draft(session.drafts[key]));
    inspection(session.checks); check(Array.isArray(session.messages));
    check(count(session.fileSequence) && count(session.taskSequence));
    check(object(session.memory) && typeof session.memory.contract === 'string' && typeof session.memory.chat === 'string');
    ['inspectionMessage', 'lastPromiseTask'].forEach(key => check(session[key] === null || identifier(session[key])));
    const taskIds = new Set(), messageIds = new Set(); let maxTask = 0;
    session.messages.forEach(item => {
      check(object(item) && identifier(item.id) && !messageIds.has(item.id) && ['task', 'user', 'ai'].includes(item.role)); messageIds.add(item.id);
      if (typeof item.id === 'number') maxTask = Math.max(maxTask, item.id);
      if (item.isExample !== undefined) check(typeof item.isExample === 'boolean');
      if (item.feature !== undefined) check(features.includes(item.feature));
      if (item.files !== undefined) files(item.files);
      if (item.requirementKey !== undefined) check(cards.some(card => card.id === item.requirementKey));
      ['requirementVersion', 'requirementsVersion'].forEach(key => { if (item[key] !== undefined) check(version(item[key])); });
      if (item.role !== 'task') { check(typeof item.text === 'string'); return; }
      taskIds.add(item.id);
      check(features.includes(item.feature) && modes.includes(item.mode) && ['queued', 'processing', 'done', 'failed'].includes(item.state) && typeof item.taskId === 'string' && item.taskId.length > 0 && item.leaseId === archive.leaseId && typeof item.isExample === 'boolean');
       draft(item.source); if (item.feature === 'inspection') inspection(item.source.checks);
       if (item.materialFailure != null) {
         const failure = item.materialFailure;
         check(object(failure) && item.feature === 'contract' && object(item.source.supplementary) && ['contract', 'audio', 'chat'].includes(failure.kind));
         const attachments = failure.kind === 'contract' ? [...item.source.files, ...item.source.contracts] : item.source.supplementary[failure.kind];
         check(attachments.some(file => file.id === failure.id));
       }
      check(version(item.requirementsVersion)); requirementSnapshot(item.requirementsSnapshot, item.requirementsVersion); check(object(item.basics));
      check(Array.isArray(item.evidenceIds) && item.evidenceIds.every(id => ids.has(id)));
      if (item.promptId !== undefined) check(typeof item.promptId === 'string' && promptIds.has(item.promptId));
      ['status', 'error', 'lineage'].forEach(key => { if (item[key] !== undefined) check(typeof item[key] === 'string'); });
       ['stale', 'extractionComplete'].forEach(key => { if (item[key] !== undefined) check(typeof item[key] === 'boolean'); });
       ['materialsPending', 'hiddenFromResults'].forEach(key => { if (item[key] !== undefined) check(typeof item[key] === 'boolean'); });
       if (item.audioCollapsed !== undefined) check(typeof item.audioCollapsed === 'boolean');
      if (item.parentId !== undefined) check(item.parentId === null || identifier(item.parentId));
      if (item.review !== undefined && item.review !== null) review(item.review);
      if (item.result !== undefined && item.result !== null) result(item.result, item.feature);
      if (item.audioExample !== undefined) check(object(item.audioExample) && typeof item.audioExample.time === 'string' && typeof item.audioExample.transcript === 'string');
    });
    check(session.fileSequence >= maxFile && session.taskSequence >= maxTask);
    ['inspectionMessage', 'lastPromiseTask'].forEach(key => { if (session[key] !== null) check(taskIds.has(session[key])); });
    features.forEach(key => { if (session.drafts[key].resumeTaskId !== null) check(taskIds.has(session.drafts[key].resumeTaskId)); });
    session.messages.filter(item => item.role === 'task').forEach(item => { if (item.parentId != null) check(taskIds.has(item.parentId)); });
    if (session.pendingPreference !== null) {
      const proposal = session.pendingPreference;
      check(object(proposal) && typeof proposal.text === 'string' && typeof proposal.explicit === 'boolean' && Array.isArray(proposal.changes));
      proposal.changes.forEach(change => {
        const card = cards.find(candidate => candidate.id === change.key);
        check(!!card && object(change.patch));
        const patch = change.patch;
        if (patch.answerState !== undefined) check(states.includes(patch.answerState));
        if (patch.answer !== undefined) check(patch.answer === null || (typeof patch.answer === 'string' && (!Array.isArray(card.options) || card.options.some(option => option.value === patch.answer))));
        if (patch.conditions !== undefined) check(object(patch.conditions));
        if (patch.strength !== undefined) check(strengths.includes(patch.strength));
        if (patch.active !== undefined) check(typeof patch.active === 'boolean');
      });
    }
  }
  function validate(input) {
    const data = json(input);
    assert(object(data) && data.schemaVersion === 1, '不支持的档案版本');
    assert(typeof data.leaseId === 'string' && data.leaseId.length > 0 && Number.isInteger(data.revision) && data.revision >= 0);
    assert(object(data.requirements) && object(data.basics) && object(data.ui) && Array.isArray(data.ui.triggered) && data.ui.triggered.every(key => typeof key === 'string'));
    assert(typeof data.ui.confirmed === 'boolean' && typeof data.ui.stage === 'string' && Number.isInteger(data.ui.requirementIndex) && data.ui.requirementIndex >= 0);
    const cards = configuredCards();
    Object.keys(data.requirements).forEach(key => {
      const item = data.requirements[key];
      const card = cards.find(candidate => candidate.id === key);
      assert(card, '档案含有未知需求标识');
      if (item && item.answer !== null && Array.isArray(card.options)) assert(card.options.some(option => option.value === item.answer) || (item.answerState === 'undecided' && item.answer === 'undecided'), '档案含有未知需求选项');
      assert(object(item) && item.key === key && states.includes(item.answerState) && (item.answer === null || typeof item.answer === 'string') && object(item.conditions) && strengths.includes(item.strength) && typeof item.active === 'boolean' && Number.isInteger(item.version) && item.version >= 0 && item.version <= data.revision);
    });
    ['changes', 'evidence', 'prompts', 'reviews'].forEach(key => assert(Array.isArray(data[key])));
    assert(data.workbench === null || object(data.workbench));
    const ids = new Set();
    data.evidence.forEach(item => { assert(object(item) && typeof item.id === 'string' && item.id && !ids.has(item.id) && item.leaseId === data.leaseId && ['contract', 'chat', 'inspection', 'audio'].includes(item.kind) && typeof item.content === 'string' && (item.timestamp === null || typeof item.timestamp === 'string') && typeof item.isExample === 'boolean' && object(item.locator)); ids.add(item.id); });
    ['prompts', 'reviews'].forEach(key => {
      const own = new Set();
      data[key].forEach(item => {
        assert(object(item) && typeof item.id === 'string' && item.id && !own.has(item.id)); own.add(item.id);
        if (key === 'prompts') assert(typeof item.text === 'string');
        if (item.leaseId !== undefined) assert(item.leaseId === data.leaseId);
        const version = item.requirementsVersion === undefined ? item.requirementVersion : item.requirementsVersion;
        assert(Number.isInteger(version) && version >= 0 && version <= data.revision, '记录需求版本无效');
        ['requirementsVersion', 'requirementVersion'].forEach(field => { if (item[field] !== undefined) assert(Number.isInteger(item[field]) && item[field] >= 0 && item[field] <= data.revision, '记录需求版本无效'); });
        if (item.evidenceIds !== undefined) assert(Array.isArray(item.evidenceIds) && item.evidenceIds.every(id => ids.has(id)));
        if (item.items !== undefined) validateResultRows(item.items, ids);
        if (item.result !== undefined) {
          assert(object(item.result) && typeof item.result.summary === 'string' && ['priorities', 'questions', 'triggers'].every(field => Array.isArray(item.result[field]) && item.result[field].every(value => typeof value === 'string')));
          validateResultRows(item.result.items, ids);
        }
      });
    });
    validateSession(data.workbench, data);
    data.changes.forEach(change => assert(object(change) && typeof change.id === 'string' && typeof change.time === 'string' && Number.isInteger(change.version) && change.version > 0 && change.version <= data.revision && typeof change.source === 'string' && Object.prototype.hasOwnProperty.call(change, 'before') && Object.prototype.hasOwnProperty.call(change, 'after')));
    delete data.status;
    return data;
  }
  function open() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) return reject(new Error('当前环境不支持 IndexedDB，档案暂存于内存'));
      const request = global.indexedDB.open('qianle-review-archive-v1', 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('archives')) request.result.createObjectStore('archives'); };
      request.onerror = () => reject(request.error || new Error('无法打开档案存储'));
      request.onblocked = () => reject(new Error('档案存储被其他窗口占用'));
      request.onsuccess = () => { db = request.result; db.onversionchange = () => { db.close(); db = null; state.status.error = '档案存储版本已变更，请重新打开页面'; state.status.saved = false; }; resolve(); };
    });
  }
  function load() { return new Promise((resolve, reject) => { const tx = db.transaction('archives', 'readonly'); const request = tx.objectStore('archives').get('current'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error || new Error('无法读取档案')); tx.onabort = () => reject(tx.error || new Error('读取档案已中断')); }); }
  function ready() {
    if (!initialization) initialization = (async () => {
      try { await open(); const saved = await load(); if (saved) { replace(validate(saved)); restored = true; state.status.saved = pending.length === 0 && !state.status.saving; } }
      catch (error) { state.status.error = error.message || String(error); state.status.saved = false; }
      finally { loading = false; replaying = true; const operations = pending.splice(0); if (restored) operations.forEach(operation => operation()); replaying = false; seed(); state.status.ready = true; }
      return state;
    })();
    return initialization;
  }
  function save(data) { return new Promise((resolve, reject) => { if (!db) return reject(new Error(state.status.error || '档案存储不可用，当前修改保留于内存')); const tx = db.transaction('archives', 'readwrite'); tx.objectStore('archives').put(data, 'current'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error('档案保存失败')); tx.onabort = () => reject(tx.error || new Error('档案保存中断')); }); }
  function persist() {
    const id = ++persistId;
    state.status.saved = false; state.status.saving = true;
    const captured = state.status.ready ? Promise.resolve(snapshot()) : ready().then(() => snapshot());
    const result = writeQueue.catch(() => {}).then(async () => { const data = await captured; await save(data); if (id === persistId) { state.status.saved = true; state.status.error = ''; } return data; }).catch(error => { state.status.saved = false; state.status.error = error.message || String(error); throw error; }).finally(() => { if (id === persistId) state.status.saving = false; });
    writeQueue = result;
    return result;
  }
  function queue() { if (!replaying) persist().catch(() => {}); }
  function mutate(operation) { if (loading && !replaying) pending.push(operation); return operation(); }
  function stale() {
    // Results are immutable: invalidation metadata lives alongside their saved output.
    state.reviews = state.reviews.map(review => immutable(Object.assign({}, clone(review), { requiresUpdate: true })));
    const session = state.workbench;
    function visit(value) { if (!value || typeof value !== 'object') return; if ((value.taskId || value.task) && (value.requirementVersion !== undefined || value.requirementsVersion !== undefined)) value.stale = true; Object.keys(value).forEach(key => visit(value[key])); }
    if (session) { const copy = clone(session); visit(copy); state.workbench = copy; }
  }
  function record(key, before, after, source) { const version = ++state.revision; state.changes.push(immutable({ id: uid('change'), key, before: clone(before), after: clone(after), time: now(), source, version })); stale(); }
  function updateRequirement(key, patch, source = 'card') {
    assert(typeof key === 'string' && !forbidden.includes(key), '无效需求标识'); patch = json(patch); assert(object(patch));
    return mutate(() => {
      const before = state.requirements[key] || requirement(key), after = clone(before);
      ['answerState', 'answer', 'strength', 'active'].forEach(field => { if (Object.prototype.hasOwnProperty.call(patch, field)) after[field] = patch[field]; });
      if (Object.prototype.hasOwnProperty.call(patch, 'conditions')) { assert(object(patch.conditions)); after.conditions = Object.assign({}, after.conditions, patch.conditions); }
      assert(states.includes(after.answerState) && strengths.includes(after.strength) && (after.answer === null || typeof after.answer === 'string') && typeof after.active === 'boolean');
      if (Object.prototype.hasOwnProperty.call(patch, 'answer') || Object.prototype.hasOwnProperty.call(patch, 'answerState')) {
        if (after.answerState !== 'answered' || after.answer === null || ['no_plan', 'not_needed', 'leave', 'undecided'].includes(after.answer)) after.active = false;
        else if (!Object.prototype.hasOwnProperty.call(patch, 'active')) after.active = true;
      }
      if (same(before, after)) return before;
      after.version = state.revision + 1; state.requirements[key] = after; record(key, before, after, source); queue(); return after;
    });
  }
  function updateBasics(patch, source = 'basic') { patch = json(patch); assert(object(patch)); return mutate(() => { const before = clone(state.basics), after = Object.assign({}, before, patch); if (same(before, after)) return state.basics; state.basics = after; record('basics', before, after, source); queue(); return after; }); }
  function setUi(patch) { patch = json(patch); assert(object(patch)); return mutate(() => { state.ui = Object.assign({}, state.ui, patch); queue(); return state.ui; }); }
  function setSession(session) { const copy = json(session); validateSession(copy, state); return mutate(() => { state.workbench = clone(copy); queue(); return state.workbench; }); }
  function trigger(key, source, reason) { assert(typeof key === 'string' && !forbidden.includes(key)); return mutate(() => { if (!state.ui.triggered.includes(key)) { state.ui.triggered.push(key); if (!Array.isArray(state.ui.triggerHistory)) state.ui.triggerHistory = []; state.ui.triggerHistory.push({ key, source: source || 'unknown', reason: reason || '', time: now() }); queue(); } return state.ui.triggered; }); }
  function addEvidence(records) {
    assert(Array.isArray(records));
    const prepared = records.map(item => { const copy = json(item); assert(object(copy) && ['contract', 'chat', 'inspection', 'audio'].includes(copy.kind) && typeof copy.content === 'string' && object(copy.locator)); return Object.assign({}, copy, { id: copy.id || uid('evidence'), timestamp: Object.prototype.hasOwnProperty.call(copy, 'timestamp') ? copy.timestamp : null, createdAt: copy.createdAt || now(), isExample: copy.isExample === true }); });
    const added = [];
    mutate(() => { prepared.forEach(item => { assert(!state.evidence.some(existing => existing.id === item.id), '证据标识重复'); const saved = immutable(Object.assign({}, clone(item), { leaseId: state.leaseId })); state.evidence.push(saved); added.push(saved); }); queue(); });
    return added.slice(0, prepared.length);
  }
  function append(collection, record) { const copy = json(record); assert(object(copy)); copy.id = copy.id || uid(collection === 'prompts' ? 'prompt' : 'review'); if (collection === 'prompts') assert(typeof copy.text === 'string'); copy.createdAt = copy.createdAt || now(); copy.isExample = copy.isExample === true; let result; mutate(() => { assert(!state[collection].some(existing => existing.id === copy.id), '记录标识重复'); const version = copy.requirementsVersion === undefined ? (copy.requirementVersion === undefined ? state.revision : copy.requirementVersion) : copy.requirementsVersion; const metadata = { leaseId: state.leaseId, requirementsVersion: version }; if (collection === 'reviews') metadata.requiresUpdate = copy.requiresUpdate === true || version < state.revision; result = immutable(Object.assign({}, clone(copy), metadata)); state[collection].push(result); queue(); }); return result; }
  async function importData(input) {
    const validated = validate(input);
    await ready(); await writeQueue.catch(() => {});
    replace(validated); return persist();
  }
  async function newLease() {
    await ready();
    await writeQueue.catch(() => {});
    const blank = { schemaVersion: 1, leaseId: uid('lease'), revision: 0, requirements: {}, basics: {}, changes: [], evidence: [], prompts: [], reviews: [], ui: { confirmed: false, stage: 'greet', requirementIndex: 0, triggered: [] }, workbench: null };
    configuredCards().forEach(card => { blank.requirements[card.id] = requirement(card.id); });
    replace(blank);
    try { await persist(); return { saved: true, leaseId: state.leaseId }; }
    catch (error) { return { saved: false, error: error.message || String(error), leaseId: state.leaseId }; }
  }
  global.QianArchive = { state, ready, updateRequirement, updateBasics, trigger, setUi, setSession, persist, addEvidence, savePrompt: record => append('prompts', record), saveReview: record => append('reviews', record), snapshot, importData, newLease };
})(window);




