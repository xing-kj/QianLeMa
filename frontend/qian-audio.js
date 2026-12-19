/* Real audio transcription and durable transcript presentation for the white workbench. */
(function () {
  'use strict';
  const workbench = window.QianWorkbench, archive = window.QianArchive, agent = window.QianReviewAgent;
  if (!workbench || workbench.components.QianAudioResult) throw new Error('录音功能加载顺序错误或重复加载。');
  const original = { ...workbench.methods }, originalData = workbench.data;
  const cloneSpeakerNames = value => Array.isArray(value) ? value.map(item => ({ speaker: item.speaker, name: item.name })) : [];
  const validTime = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const formatTime = value => {
    if (!validTime(value)) return '时间未提供';
    const total = Math.floor(value), seconds = String(total % 60).padStart(2, '0');
    return total >= 3600 ? Math.floor(total / 3600) + ':' + String(Math.floor(total / 60) % 60).padStart(2, '0') + ':' + seconds : String(Math.floor(total / 60)).padStart(2, '0') + ':' + seconds;
  };
  const Result = {
    components: { QianQuickReview: window.QianQuickReview },
    props: { task: { type: Object, required: true }, storageStatus: Object },
    emits: ['retry', 'recheck', 'copy', 'ask', 'speaker-name'],
    data() { return { expanded: false, collapsed: !!this.task.audioCollapsed, playbackError: '', pendingSeek: null }; },
    watch: { 'task.audioCollapsed'(value) { this.collapsed = !!value; } },
    computed: {
      file() { return this.task.source?.files?.[0]; },
      transcription() { return this.task.source?.transcription || null; },
      segments() { return this.transcription?.segments || []; },
      visibleSegments() { return this.expanded ? this.segments : this.segments.slice(0, 4); },
      plainText() { const text = this.transcription?.text || ''; return this.expanded || text.length <= 280 ? text : text.slice(0, 280) + '…'; },
      canExpand() { return this.segments.length > 4 || (!this.segments.length && (this.transcription?.text.length || 0) > 280); },
      busy() { return ['queued', 'processing'].includes(this.task.state) && !this.task.review; },
      speakerIds() { return [...new Set(this.segments.map(segment => segment.speaker).filter(Boolean))]; },
      summary() { return this.task.review ? agent.visibleSummary(this.task.review) : ''; },
      savedLabel() { return this.storageStatus?.error ? '保存尚未成功，逐字稿仍保留在本页' : this.storageStatus?.saving ? '正在保存到本机租约档案…' : this.storageStatus?.saved ? '已保存到本机租约档案' : '逐字稿将随本次租约保存'; }
    },
    methods: {
      formatTime,
      speakerName(id) { return this.task.source.speakerNames?.find(item => item.speaker === id)?.name || ''; },
      speakerLabel(id) { const name = this.speakerName(id); return id ? '说话人 ' + (this.speakerIds.indexOf(id) + 1) + (name ? ' · ' + name : '') : '未区分说话人'; },
      seek(time) {
        if (!validTime(time) || !this.$refs.player) return;
        this.pendingSeek = time;
        if (this.$refs.player.readyState > 0) this.seekWhenReady();
        else this.$refs.player.load?.();
      },
      seekWhenReady() {
        if (this.pendingSeek === null || !this.$refs.player) return;
        const player = this.$refs.player, time = this.pendingSeek;
        this.pendingSeek = null;
        try {
          player.currentTime = Number.isFinite(player.duration) ? Math.min(time, player.duration) : time;
          Promise.resolve(player.play()).catch(() => { this.playbackError = '请点播放器的播放按钮继续收听。'; });
        } catch (_) { this.playbackError = '暂时无法定位这段录音，可以使用播放器手动收听。'; }
      }
    },
    template: `<section class="qa-result" :class="{'is-collapsed':collapsed}" aria-label="录音转写与沟通提炼">
      <div v-show="!collapsed" class="qa-result-body">
        <div v-if="file" class="qa-recording"><b>{{file.name}}</b><small v-if="file.duration">{{file.duration}}</small><audio ref="player" :src="file.url" controls preload="metadata" @loadedmetadata="seekWhenReady" @error="playbackError='这段录音暂时无法播放，已有逐字稿仍可查看。'"></audio><p v-if="playbackError" class="qa-note" role="status">{{playbackError}}</p></div>
        <div v-if="busy" class="qa-state" role="status"><strong>{{transcription?'正在提炼沟通重点…':'正在将录音转成文字…'}}</strong><p>签签会保留原话，并结合本次租约资料整理待确认事项。</p><div class="qa-steps"><span :class="{complete:!!transcription}">{{transcription?'✓':'1'}} 录音转文字</span><span :class="{active:!!transcription}">2 提炼与核对</span></div></div>
        <div v-if="!busy&&task.state==='failed'" class="qa-error" role="alert"><b>{{transcription?'逐字稿已保留，提炼尚未完成':'这次录音尚未完成转写'}}</b><p>{{task.error}}</p><button type="button" @click="$emit('retry')">{{transcription?'重新提炼（复用逐字稿）':'重新转写'}}</button></div>
        <div v-if="!busy&&!transcription&&task.state!=='failed'" class="qa-state"><strong>这份旧录音尚未转写</strong><p>原录音已保留，点击后开始转写并提炼。</p><button v-if="file" type="button" @click="$emit('retry')">转写并提炼</button></div>
      <section v-if="transcription" class="qa-transcript" aria-label="录音逐字稿"><header><h3>录音逐字稿</h3><button type="button" @click="$emit('copy',transcription.text)">复制全文</button></header><p class="qa-note">{{segments.length?'点时间可回听原录音。说话人编号用于区分声音，请结合录音确认身份。':'本次转写未提供分段时间，以下为完整录音文字。'}}</p>
        <details v-if="speakerIds.length" class="qa-speakers"><summary>确认说话人身份（选填）</summary><label v-for="id in speakerIds" :key="id"><span>{{'说话人 '+(speakerIds.indexOf(id)+1)}}</span><select :aria-label="'说话人 '+(speakerIds.indexOf(id)+1)+' 的身份'" :disabled="busy" :value="speakerName(id)" @change="$emit('speaker-name',{speaker:id,name:$event.target.value})"><option value="">未确认</option><option value="房东">房东</option><option value="租客">租客</option><option value="中介">中介</option><option value="其他">其他</option></select></label><p class="qa-note">确认身份后，可以重新提炼，录音原话会保留。</p></details>
        <p v-if="task.audioSpeakersChanged" class="qa-note">说话人身份已更新，重新提炼后应用到分析结果。</p><button v-if="task.audioSpeakersChanged&&!busy" type="button" class="qa-expand" @click="$emit('recheck')">按已确认的身份重新提炼</button>
        <ol v-if="segments.length" class="qa-segments"><li v-for="(segment,index) in visibleSegments" :key="index"><div><button v-if="segment.start!==null&&segment.start!==undefined" type="button" class="qa-time" :aria-label="'播放 '+formatTime(segment.start)+' 的录音'" @click="seek(segment.start)">{{formatTime(segment.start)}}</button><span v-else class="qa-time-unknown">时间未提供</span><b>{{speakerLabel(segment.speaker)}}</b></div><p>{{segment.text}}</p></li></ol><p v-else class="qa-plain">{{plainText}}</p>
        <button v-if="canExpand" type="button" class="qa-expand" :aria-expanded="expanded" @click="expanded=!expanded">{{expanded?'收起全文':'展开逐字稿全文'}}</button><p class="qa-save" :class="{'has-error':storageStatus?.error}" role="status">{{savedLabel}}</p>
      </section>
      <section v-if="task.review&&!task.isExample" class="qa-analysis"><h3>沟通重点与待确认事项</h3><p v-if="summary" class="qa-note">{{summary}}</p><button v-if="task.stale&&!busy" type="button" class="qa-expand" @click="$emit('recheck')">按最新租住要求重新核对</button><qian-quick-review :task="task" @copy="$emit('copy',$event)" @ask="$emit('ask',$event)" @seek="seek"></qian-quick-review></section>
      </div>
    </section>`
  };
  const replace = (before, after) => {
    if (!workbench.template.includes(before)) throw new Error('录音功能接入失败：' + before.slice(0, 65));
    workbench.template = workbench.template.replace(before, after);
  };
  replace('<div v-if="m.state===\'queued\'||m.state===\'processing\'" class="qw-progress"', `<qian-audio-result v-if="m.feature==='audio'" :task="m" :storage-status="archive.status" @retry="runTask(m.id)" @recheck="recheck(m)" @copy="copy" @ask="openFollow(m,$event)" @speaker-name="setAudioSpeaker(m,$event)"></qian-audio-result><div v-else-if="m.state==='queued'||m.state==='processing'" class="qw-progress"`);
  const originalResultHead = '<div class="qw-result-head"><span>{{title(m)}}</span><small>{{m.state===\'processing\'?\'处理中\':m.state===\'failed\'?\'未完成\':m.stale?\'条件已更新\':m.feature===\'audio\'&&m.isExample?\'录音识别未接入\':\'核对完成\'}}</small></div>';
  replace(originalResultHead, `<div v-if="m.feature==='audio'" class="qw-result-head qa-audio-head" :class="{'is-collapsed':m.audioCollapsed,'is-disabled':!audioCanCollapse(m)}" role="button" tabindex="0" :aria-expanded="String(!m.audioCollapsed)" :aria-disabled="String(!audioCanCollapse(m))" @click="toggleAudioDetails(m)" @keydown.enter.prevent="toggleAudioDetails(m)" @keydown.space.prevent="toggleAudioDetails(m)"><span>{{title(m)}}</span><small>{{audioStatus(m)}}</small><i aria-hidden="true">{{m.audioCollapsed?'＋':'－'}}</i></div><div v-else class="qw-result-head"><span>{{title(m)}}</span><small>{{m.state==='processing'?'处理中':m.state==='failed'?'未完成':m.stale?'条件已更新':m.feature==='audio'&&m.isExample?'录音识别未接入':'核对完成'}}</small></div>`);
  replace("MP3 / M4A / WAV · 每次 1 个", "MP3 / M4A / WAV 等 · 每次 1 个 · 不超过 50 MB");
  replace('accept="audio/mpeg,audio/mp4,audio/wav,.mp3,.m4a,.wav"', 'accept="audio/*,.mp3,.m4a,.wav,.aac,.flac,.ogg,.opus,.webm"');
  workbench.components.QianAudioResult = Result;
  workbench.computed.tasks = function () {
    return this.messages.filter(item => item.role === 'task' && !item.previewOnly && !item.hiddenFromResults && (item.state !== 'failed' || item.feature === 'audio') && !(item.isExample && item.mode === 'demo')).slice().reverse();
  };
  workbench.data = function () {
    const data = originalData.call(this);
    return { ...data, features: data.features.map(feature => feature.id === 'audio' ? { ...feature, hint: '录音转文字，提炼承诺并核对合同', action: '转写并提炼' } : feature) };
  };
  workbench.mixins.push({ beforeUnmount() { for (const controller of this._audioControllers?.values() || []) controller.abort(); } });
  Object.assign(workbench.methods, {
    audioStatus(task) {
      if (task.review && task.state !== 'failed') return '已转写并整理';
      if (task.state === 'failed') return task.source?.transcription ? '逐字稿已保留' : '转写未完成';
      if (task.state === 'processing' || task.state === 'queued') return task.source?.transcription ? '正在提炼' : '正在转写';
      return task.source?.transcription ? '已转写' : '录音待转写';
    },
    audioCanCollapse(task) {
      return !!task && !!(task.source?.transcription || task.review || task.state === 'failed') && (!['queued', 'processing'].includes(task.state) || !!task.review);
    },
    toggleAudioDetails(task) {
      if (!this.audioCanCollapse(task)) return;
      this.setAudioCollapsed(task, !task.audioCollapsed);
    },
    snapshotTask(task) {
      if (task.feature === 'audio') { task.isExample = false; task.mode = 'real'; task.audioSpeakersChanged = false; if (task.audioCollapsed === undefined) task.audioCollapsed = false; }
      return original.snapshotTask.call(this, task);
    },
    async addFiles(files, target) {
      if (target !== 'audio:files') return original.addFiles.call(this, files, target);
      const accepted = files.filter(file => {
        if (!/\.(mp3|m4a|wav|aac|flac|ogg|opus|webm)$/i.test(file.name)) { this.toast('请选择 MP3、M4A、WAV、AAC、FLAC、OGG、OPUS 或 WEBM 录音'); return false; }
        if (file.size > 50 * 1024 * 1024) { this.toast('录音不能超过 50 MB，请分段后上传'); return false; }
        return true;
      });
      if (!accepted.length) return;
      const epoch = this._uploadEpoch || 0, selected = accepted[0];
      const selection = (this._audioSelection || 0) + 1; this._audioSelection = selection; this.loadingFiles++;
      try {
        const url = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('录音读取失败')); reader.readAsDataURL(selected); });
        if (epoch !== (this._uploadEpoch || 0) || selection !== this._audioSelection) return;
        this.drafts.audio.files = [{ id: ++this.fileSequence, name: selected.name, size: selected.size, url, duration: '读取时长中', playError: false }];
        if (accepted.length > 1) this.toast('录音每次 1 个，已选择第一个');
      } catch (_) { if (epoch === (this._uploadEpoch || 0)) this.toast('录音读取失败，请更换文件'); }
      finally { if (epoch === (this._uploadEpoch || 0)) this.loadingFiles--; }
    },
    async collectEvidence(task, epoch) {
      if (task.feature !== 'audio') return original.collectEvidence.call(this, task, epoch);
      const file = task.source.files?.[0];
      if (!file?.url) throw new Error('录音文件不完整，请重新选择录音。');
      let transcription = task.source.transcription;
      if (!transcription || transcription.fileId !== file.id || transcription.filename !== file.name) {
        task.status = '正在将录音转成文字…';
        const controller = new AbortController();
        (this._audioControllers ||= new Map()).set(task.taskId, controller);
        let result;
        try { result = await window.QianService.transcribeAudio(file, { signal: controller.signal }); }
        finally { this._audioControllers.delete(task.taskId); }
        if (epoch !== this._epoch || task.leaseId !== archive.state.leaseId) throw new Error('租约已切换，旧录音结果已停止写入。');
        if (typeof result?.text !== 'string' || !result.text.trim()) throw new Error('没有识别到有效文字，请检查录音。');
        const segments = (result.segments || []).filter(segment => typeof segment.text === 'string' && segment.text.trim()).map(segment => ({ text: segment.text.trim(), speaker: segment.speaker == null ? '' : String(segment.speaker), start: validTime(segment.start) ? segment.start : null, end: validTime(segment.end) ? segment.end : null }));
        transcription = { text: result.text, segments, fileId: file.id, filename: file.name, completedAt: new Date().toISOString() };
        task.source.transcription = transcription;
        task.evidenceIds = []; task.extractionComplete = false;
        this.persistSession();
      }
      const present = archive.state.evidence.filter(item => !item.isExample && item.kind === 'audio' && (task.evidenceIds || []).includes(item.id));
      if (present.length && task.extractionComplete) return present;
      const parts = transcription.segments.length ? transcription.segments : [{ text: transcription.text, speaker: '', start: null, end: null }];
      const own = archive.addEvidence(parts.map((segment, index) => ({ kind: 'audio', content: segment.text, isExample: false, taskId: task.taskId, timestamp: validTime(segment.start) ? formatTime(segment.start) : null, locator: { fileId: file.id, fileName: file.name, segmentIndex: index, speaker: segment.speaker, start: segment.start, end: segment.end } })));
      task.evidenceIds = own.map(item => item.id); task.extractionComplete = true;
      task.status = '正在提炼沟通重点…'; this.persistSession();
      return own;
    },
    saveTaskPrompt(task, evidence) {
      if (task.feature !== 'audio') return original.saveTaskPrompt.call(this, task, evidence);
      const prompt = agent.buildPrompt({ taskId: task.taskId, task: { description: '根据本轮真实录音逐字稿提炼沟通承诺、未达成一致的事项和建议问法，并结合本次租约合同核对。逐字稿是自动识别结果，不能补写未识别的话。说话人编号仅区分声音，不能自行推断房东或租客身份；身份只采用用户明确提供的信息。原话必须引用录音证据，时间只能采用已有分段。没有合同时只提取承诺并标明待补合同核对。', note: task.source.note || '', speakerProvidedByUser: task.source.speaker || null, fixedChecks: window.QianReviewConfig.baseChecks, triggeredQuestions: archive.state.ui.triggered }, requirementsVersion: task.requirementsVersion, requirementsSnapshot: task.requirementsSnapshot, basics: task.basics, evidence, materials: evidence.filter(item => task.evidenceIds.includes(item.id)), isExample: false });
      prompt.task.speakerAssignments = cloneSpeakerNames(task.source.speakerNames);
      if (prompt.task.speakerAssignments.length) {
        prompt.text += '\n\n用户确认的本轮录音说话人身份（仅用于本轮录音，不修改其他材料的说话人）：' + JSON.stringify(prompt.task.speakerAssignments);
      }
      archive.savePrompt(prompt); task.promptId = prompt.id; return prompt;
    },
    setAudioSpeaker(task, { speaker, name }) {
      if (task.feature !== 'audio' || task.state === 'processing' || !['', '房东', '租客', '中介', '其他'].includes(name) || !task.source.transcription?.segments.some(segment => segment.speaker === speaker)) return;
      task.source.speakerNames = [...(task.source.speakerNames || []).filter(item => item.speaker !== speaker), ...(name ? [{ speaker, name }] : [])];
      task.audioSpeakersChanged = true;
      this.persistSession();
    },
    setAudioCollapsed(task, value) {
      if (task.feature !== 'audio' || ['queued', 'processing'].includes(task.state) && !task.review) return;
      task.audioCollapsed = !!value;
      this.persistSession();
    },
    runTask(id) {
      const task = this.messages.find(item => item.id === id);
      if (task?.feature === 'audio' && task.state !== 'processing' && task.isExample) {
        task.isExample = false; task.mode = 'real'; task.evidenceIds = []; task.extractionComplete = false;
        task.review = null; task.result = null; delete task.audioExample;
      }
      if (task?.feature === 'audio' && task.state !== 'processing') task.audioCollapsed = false;
      const running = original.runTask.call(this, id);
      if (task?.feature !== 'audio') return running;
      return Promise.resolve(running).then(result => {
        if (this.messages.includes(task) && task.state === 'failed') {
          this.materialsOpen = false;
          this.scrollTask(task);
        }
        return result;
      });
    },
    recheck(task) {
      if (task.feature === 'audio' && task.isExample && !task.source?.transcription) return;
      return original.recheck.call(this, task);
    },
    prepareNewLease(...args) {
      for (const controller of this._audioControllers?.values() || []) controller.abort();
      this._audioControllers?.clear();
      return original.prepareNewLease.apply(this, args);
    }
  });
  // Audio citations can seek only the recording that this result card actually owns.
  const quick = window.QianQuickReview, originalLabel = quick.methods.label;
  quick.emits.push('seek');
  quick.methods.audioTime = function (source) {
    const evidence = this.evidence.find(item => item.id === source.evidenceId), locator = evidence?.locator;
    return this.task.feature === 'audio' && evidence?.kind === 'audio' && locator?.fileId === this.task.source.files?.[0]?.id && validTime(locator.start) ? locator.start : null;
  };
  quick.methods.label = function (source) {
    const evidence = this.evidence.find(item => item.id === source.evidenceId);
    return originalLabel.call(this, source) + (evidence?.kind === 'audio' && validTime(evidence.locator?.start) ? ' · ' + formatTime(evidence.locator.start) : '');
  };
  const citation = '<small>{{label(s)}}</small>';
  if (!quick.template.includes(citation)) throw new Error('录音原话定位接入失败。');
  quick.template = quick.template.replaceAll(citation, `<button v-if="audioTime(s)!==null" type="button" class="qa-time" :aria-label="'播放原录音 '+label(s)" @click="$emit('seek',audioTime(s))">{{label(s)}}</button><small v-else>{{label(s)}}</small>`);
  window.QianAudio = { Result, formatTime };
})();
