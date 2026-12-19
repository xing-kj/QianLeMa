/* Prepare one contract review from a frozen list of attachments. */
(function () {
  'use strict';
  const workbench = window.QianWorkbench, archive = window.QianArchive, agent = window.QianReviewAgent;
  if (!workbench || workbench.__qianMaterials) throw new Error('补充材料模块加载顺序错误或重复加载。');
  workbench.__qianMaterials = true;
  const original = { ...workbench.methods }, originalData = workbench.data, originalCanStart = workbench.computed.canStart;
  const clone = value => JSON.parse(JSON.stringify(value));
  const ready = file => !!file.url && !file.loading;
  const names = { contract: '合同', audio: '录音', chat: '聊天截图' };
  const COMBINED_TASK = '以本轮合同为主审查；如有录音逐字稿或聊天记录，逐项核对哪些承诺已写进合同、哪些没写、哪些与条款冲突、哪些被后续沟通推翻。不要把口头承诺当成合同约定。';
  const contractPrompt = () => window.QianReviewWorkflow.extractionPrompt;

  function replace(before, after) {
    if (!workbench.template.includes(before)) throw new Error('补充材料接入失败：' + before.slice(0, 65));
    workbench.template = workbench.template.replace(before, after);
  }

  replace('上传合同开始检查 <span>', '准备合同资料 <span>');
  replace('材料逐项核对 · 上传后查看优先问题', '材料逐项核对 · 提交后查看优先问题');
  replace('<div class="qw-sheet-body">', `<div class="qw-sheet-body">
    <template v-if="sheet==='contract'">
      <p class="qm-intro">添加的资料先保存在草稿里，点击「提交给签签审查」后才开始读取。</p>
      <section v-for="group in reviewMaterialGroups" :key="group.kind" :id="'qm-'+group.kind" class="qm-group" :aria-label="group.label">
        <header class="qm-group-head">
          <div><h3>{{group.label}} <small>{{group.kind==='contract'?'必选':'选填'}}</small></h3>
          <span class="qm-selection" :class="{ready:group.count>0}">{{group.count?'✓ 已添加 '+group.count+group.unit:'尚未添加'}}</span></div>
          <button type="button" class="qm-add" @click="chooseReviewMaterial(group.kind)">{{group.kind==='audio'&&group.count?'更换录音':'＋ 添加'+group.label}}</button>
          <button v-if="group.kind==='contract'" type="button" class="qm-add" @click="chooseReviewMaterial('contract',true)">拍照</button>
        </header>
        <article v-for="item in group.entries" :key="item.file.id" class="qm-item">
          <header>
            <img v-if="group.kind!=='audio'&&item.file.url" :src="item.file.url" :alt="item.file.name">
            <b>{{item.file.name}}</b><small>{{item.file.loading?'准备中…':'✓'}}</small>
            <button type="button" class="qw-text-action" :aria-label="'移除 '+item.file.name" @click="remove(item.list,item.file.id)">移除</button>
          </header>
          <audio v-if="group.kind==='audio'" :src="item.file.url" controls preload="none"></audio>
        </article>
        <label v-if="group.kind==='audio'&&group.count" class="qw-label">沟通对象 <small>选填</small><input v-model="drafts.audio.speaker" placeholder="例如：房东王先生"></label>
      </section>
    </template>
    <template v-else>`);
  // Keep the existing non-contract sheets and the shared notes field.
  replace(`      <label class="qw-label">{{sheet==='audio'?'重点关注什么？':'补充说明'}}`, `      </template><label class="qw-label">{{sheet==='audio'?'重点关注什么？':'补充说明'}}`);
  replace(`<span>{{loadingFiles?'正在准备图片…':sheet==='inspection'?'未检查的项目会保留在记录里':'关闭后保留草稿，点击开始才提交'}}</span>`, `<span>{{sheet==='contract'?reviewMaterialSummary:loadingFiles?'正在准备图片…':sheet==='inspection'?'未检查的项目会保留在记录里':'关闭后保留草稿，点击开始才提交'}}</span>`);

  replace('<p>{{task.error||\'资料识别失败，请重试。\'}}</p></div><button @click.stop="runTask(task.id)">重试这份资料 ↻</button>', `<p>{{task.error||'资料识别失败，请重试。'}}</p></div><div class="qm-retry-actions"><button v-if="task.materialFailure && task.materialFailure.kind!=='contract'" type="button" :disabled="reviewInProgress()" @click.stop="skipFailedMaterial(task)">移除失败附件并继续</button><button type="button" :disabled="task.feature==='contract' && reviewInProgress()" @click.stop="runTask(task.id)">重试这份资料 ↻</button></div>`);

  workbench.computed.latestContractReview = function () {
    return [...this.messages].reverse().find(task => task.role === 'task' && task.feature === 'contract' && !task.isExample && task.state === 'done') || null;
  };
  workbench.computed.latestReviewMaterialGroups = function () {
    const task = this.latestContractReview;
    if (!task) return [];
    const source = task.source;
    const supplementary = source.supplementary || {};
    return [
      { kind: 'contract', label: names.contract, unit: ' 页', entries: [...(source.files || []), ...(source.contracts || [])].filter(ready) },
      { kind: 'audio', label: names.audio, unit: ' 段', entries: (supplementary.audio || []).filter(ready) },
      { kind: 'chat', label: names.chat, unit: ' 张', entries: (supplementary.chat || []).filter(ready) },
    ].filter(group => group.entries.length);
  };
  workbench.computed.latestReviewMaterialCount = function () {
    return this.latestReviewMaterialGroups.reduce((count, group) => count + group.entries.length, 0);
  };
  workbench.computed.reviewMaterialGroups = function () {
    const groups = [
      { kind: 'contract', unit: ' 页', lists: [this.drafts.contract.files, this.drafts.contract.contracts, this.drafts.promise.contracts] },
      { kind: 'audio', unit: ' 段', lists: [this.drafts.audio.files] },
      { kind: 'chat', unit: ' 张', lists: [this.drafts.promise.files] },
    ];
    return groups.map(group => {
      const entries = group.lists.flatMap(list => list.map(file => ({ file, list })));
      return { ...group, entries, label: names[group.kind], count: entries.filter(({ file }) => ready(file)).length };
    });
  };
  workbench.computed.reviewMaterialSummary = function () {
    if (this.loadingFiles) return '正在准备附件…';
    const [contract, ...optional] = this.reviewMaterialGroups;
    if (!contract.count) return '请先添加合同，录音和聊天可跳过';
    if (this.reviewInProgress()) return '有一份合同正在核对，草稿会保留';
    return [contract, ...optional].filter(group => group.count).map(group => `${group.label} ${group.count}${group.unit}`).join(' · ');
  };
  workbench.computed.canStart = function () {
    if (this.sheet === 'contract') return !this.loadingFiles && !this.reviewInProgress() && this.reviewMaterialGroups[0].count > 0;
    return originalCanStart.call(this);
  };
  workbench.data = function () {
    const data = originalData.call(this);
    return { ...data, features: data.features.map(feature => {
      if (feature.id === 'contract') return { ...feature, title: '准备合同资料', hint: '先添加合同，再按需补充录音和聊天', action: '提交给签签审查' };
      if (feature.id === 'audio') return { ...feature, hint: '选填 · 为合同核对补充录音' };
      if (feature.id === 'promise') return { ...feature, hint: '选填 · 为合同核对补充聊天截图' };
      return feature;
    }) };
  };

  Object.assign(workbench.methods, {
    prepareFollowupReview(task) {
      if (!task || task.state !== 'done' || task.feature !== 'contract') return;
      const { supplementary, speaker } = task.source;
      const merge = (saved, draft) => [...new Map([...saved, ...draft].map(file => [file.id, file])).values()];
      this.drafts.contract.files = merge([...task.source.files, ...task.source.contracts], this.drafts.contract.files);
      this.drafts.contract.contracts = [];
      this.drafts.audio.files = merge(supplementary?.audio || [], this.drafts.audio.files);
      this.drafts.promise.files = merge(supplementary?.chat || [], this.drafts.promise.files);
      if (!this.drafts.audio.speaker) this.drafts.audio.speaker = speaker || '';
      this.openFeature('contract');
    },
    openFeature(id) {
      const optional = { audio: 'audio', promise: 'chat' }[id];
      const result = original.openFeature.call(this, optional ? 'contract' : id);
      if (optional) this.$nextTick(() => this.$refs.sheet?.querySelector('#qm-' + optional)?.scrollIntoView?.({ block: 'nearest' }));
      return result;
    },
    chooseReviewMaterial(kind, camera = false) {
      this.readerTarget = { contract: 'contract:files', audio: 'audio:files', chat: 'promise:files' }[kind];
      const input = kind === 'audio' ? this.$refs.audioInput : camera ? this.$refs.cameraInput : this.$refs.imageInput;
      input.value = '';
      input.click();
    },
    async receive(files) {
      if (!this.active || !files.length) return;
      const uploadEpoch = this._uploadEpoch || 0;
      const recordings = files.filter(file => /^audio\//.test(file.type) || /\.(mp3|m4a|wav|aac|flac|ogg|opus|webm)$/i.test(file.name));
      const images = files.filter(file => !recordings.includes(file));
      if (images.length) await original.receive.call(this, images);
      if (recordings.length && this.active && uploadEpoch === (this._uploadEpoch || 0)) {
        if (this.sheet !== 'contract') this.openFeature('audio');
        await this.addFiles(recordings, 'audio:files');
      }
    },
    featureStatus(id) {
      const group = this.reviewMaterialGroups.find(group => group.kind === ({ contract: 'contract', audio: 'audio', promise: 'chat' })[id]);
      return group?.count ? `✓ 已添加 ${group.count}${group.unit}` : original.featureStatus.call(this, id);
    },
    reviewInProgress() {
      return this.messages.some(task => task.feature === 'contract' && !task.isExample && ['queued', 'processing'].includes(task.state));
    },
    prepareContractReviewSource(source) {
      const [contract, audio, chat] = this.reviewMaterialGroups;
      source.files = clone(contract.entries.map(entry => entry.file).filter(ready));
      source.contracts = [];
      source.existingContract = '';
      source.supplementary = {
        audio: clone(audio.entries.map(entry => entry.file).filter(ready)),
        chat: clone(chat.entries.map(entry => entry.file).filter(ready)),
      };
      source.speaker = audio.count ? this.drafts.audio.speaker : '';
      for (const note of [audio.count ? this.drafts.audio.note : '', chat.count ? this.drafts.promise.note : '']) {
        if (note.trim()) source.note += (source.note ? '\n' : '') + note;
      }
      this.drafts.audio.files = [];
      this.drafts.audio.speaker = '';
      this.drafts.audio.note = '';
      this.drafts.promise.files = [];
      this.drafts.promise.contracts = [];
      this.drafts.promise.note = '';
    },
    async collectEvidence(task, epoch) {
      if (task.feature !== 'contract' || task.isExample || !task.source.supplementary) return original.collectEvidence.call(this, task, epoch);
      const source = task.source, own = [];
      const reusable = new Set([...task.evidenceIds, ...archive.state.reviews.filter(review => !review.isExample).flatMap(review => review.evidenceIds || [])]);
      const groups = [
        ['contract', [...source.files, ...source.contracts]],
        ['audio', source.supplementary.audio],
        ['chat', source.supplementary.chat],
      ];
      task.materialFailure = null;
      for (const [kind, files] of groups) {
        for (const [index, file] of files.entries()) {
          const cached = archive.state.evidence.filter(entry => !entry.isExample && entry.kind === kind && entry.locator.fileId === file.id &&
            (entry.taskId === task.taskId || reusable.has(entry.id)));
          if (cached.length) {
            own.push(...cached);
            continue;
          }
          task.status = `正在读取${names[kind]} ${index + 1} / ${files.length}…`;
          let text, segments = [];
          try {
            if (file.read === 'done' && file.text?.trim()) {
              text = file.text;
              segments = file.segments || [];
            } else if (kind === 'audio') {
              const transcript = await window.QianService.transcribeAudio(file);
              text = transcript.text;
              segments = transcript.segments || [];
            } else {
              text = await window.QianService.describeImage(file.url, kind === 'chat' ? window.QianService.CHAT_EXTRACT_PROMPT : contractPrompt());
            }
            if (!text?.trim()) throw new Error('没有读到有效内容，请检查文件后重试');
          } catch (error) {
            task.materialFailure = { kind, id: file.id };
            throw new Error(`${file.name}读取失败：${error.message || '请重试'}。`);
          }
          if (epoch !== this._epoch || task.leaseId !== archive.state.leaseId) throw new Error('档案已切换，旧任务停止');
          const parts = kind === 'audio' && segments.length ? segments : [{ text: text.trim() }];
          const entries = archive.addEvidence(parts.map((part, segmentIndex) => ({
            kind, content: part.text, taskId: task.taskId,
            timestamp: kind === 'audio' && Number.isFinite(part.start) ? new Date(part.start * 1000).toISOString().slice(11, 19) : null,
            locator: kind === 'audio' ? { fileId: file.id, fileName: file.name, segmentIndex, speaker: part.speaker || source.speaker || '', start: part.start ?? null, end: part.end ?? null } : { fileId: file.id, fileName: file.name, imageIndex: index + 1, pageNumber: null, sender: null, messageTime: null },
          })));
          own.push(...entries);
          task.evidenceIds.push(...entries.map(entry => entry.id));
          this.triggerFromText(text, 'material');
          this.refreshMemory();
          this.persistSession();
        }
      }
      task.evidenceIds = own.map(entry => entry.id);
      task.extractionComplete = true;
      return own;
    },
    contextFor(task, own) {
      return task.feature === 'contract' && task.source.supplementary ? own : original.contextFor.call(this, task, own);
    },
    saveTaskPrompt(task, evidence) {
      if (task.feature !== 'contract' || task.isExample || !task.source.supplementary) return original.saveTaskPrompt.call(this, task, evidence);
      const prompt = agent.buildPrompt({ taskId: task.taskId, task: { description: COMBINED_TASK, note: task.source.note || '', speakerProvidedByUser: task.source.speaker || null, fixedChecks: window.QianReviewConfig.baseChecks, triggeredQuestions: archive.state.ui.triggered }, requirementsVersion: task.requirementsVersion, requirementsSnapshot: task.requirementsSnapshot, basics: task.basics, evidence, materials: evidence, isExample: false });
      archive.savePrompt(prompt);
      task.promptId = prompt.id;
      return prompt;
    },
    skipFailedMaterial(task) {
      const failed = task.materialFailure;
      if (task.state !== 'failed' || !failed || !task.source.supplementary || failed.kind === 'contract' || this.reviewInProgress()) return;
      this.remove(task.source.supplementary[failed.kind], failed.id);
      const upload = this.messages.find(message => message.id === 'upload' + task.id);
      if (upload?.files) this.remove(upload.files, failed.id);
      task.materialFailure = null;
      this.runTask(task.id);
    },
    hydrate(...args) {
      const result = original.hydrate.apply(this, args);
      for (const group of this.reviewMaterialGroups) {
        for (const list of group.lists) {
          for (const file of [...list]) {
            if (file.loading && !file.url) this.remove(list, file.id);
          }
        }
      }
      return result;
    },
  });
})();
