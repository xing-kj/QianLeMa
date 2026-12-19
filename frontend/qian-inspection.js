/* Guided inspection for the white V2 workbench; photos stay in the rental archive. */
(function () {
  'use strict';
  const workbench = window.QianWorkbench;
  if (!workbench || workbench.components.QianInspectionPanel) throw new Error('看房清单加载顺序错误或重复加载。');
  const item = (id, name, tip, photoHint) => ({ id, name, tip, photoHint });
  const groups = [
    { id: 'entrance', name: '大门门锁', items: [
      item('door-lock', '大门与门锁', '开关门几次，试试门锁和钥匙是否顺畅、卡不卡。', '拍门锁和门框；卡顿或破损的位置再拍近照。'),
      item('door-floor', '门口地板与旧磨损', '检查门口地板有没有划痕、起翘和旧磨损。', '拍门口地面全景和已有划痕。')
    ] },
    { id: 'bathroom', name: '卫生间', items: [
      item('bath-odor', '异味与下水返味', '进门闻一闻有无霉味、臭味或下水返味，在备注里记录。', '可拍地漏和下水口；气味需现场判断并备注。'),
      item('bath-toilet', '马桶冲水、排水与裂纹', '冲一次水，观察水量和排水，再掀起垫圈看看有没有裂纹。', '拍马桶整体和裂纹、漏水等问题位置。'),
      item('bath-sink', '洗手池水压、热水与漏水', '打开冷热水，试水压和热水速度，看看池子底下漏不漏水。', '拍洗手池和下方管道连接处。'),
      item('bath-drain', '卫生间排水速度', '放一池水后拔掉塞子，观察排水是否顺畅、地面是否积水。', '拍排水口和积水位置。'),
      item('bath-shower', '花洒、溢水与接头霉斑', '试花洒水量，看看接头是否漏水、发霉，地面会不会溢水。', '拍花洒、接头和淋浴区地面。'),
      item('bath-pests', '小飞虫', '看看地漏和下水口附近有没有小飞虫。', '发现虫子时拍下位置和近照。')
    ] },
    { id: 'kitchen', name: '厨房', items: [
      item('kitchen-drain', '水槽排水', '水槽放满水再拔掉塞子，看看下水速度，有没有堵塞。', '拍水槽和排水不畅的位置。'),
      item('kitchen-pipes', '下水管、橱柜与合页', '打开橱柜检查管道漏水、柜内霉变和合页锈蚀。', '拍水槽下方、橱柜内部和问题合页。'),
      item('kitchen-hood', '油烟机照明与排烟', '把照明和排烟都打开试一遍。', '拍油烟机整体和已有损坏；运行情况写在备注里。'),
      item('kitchen-surfaces', '墙地砖与厨房门', '检查墙地砖有无开裂、空鼓，厨房门是否好关。', '拍墙地砖全景和开裂、破损的位置。')
    ] },
    { id: 'appliances', name: '家电', items: [
      item('appliance-fridge', '冰箱', '打开冰箱闻异味，检查搁架、抽屉和遗留物。', '拍冰箱外观和内部。'),
      item('appliance-ac', '空调制冷与制热', '制冷、制热都试一遍，不制冷或有异响时做备注。', '拍空调外观、遥控器显示和异常位置。'),
      item('appliance-washer', '洗衣机运行与清洁', '试试能不能运转，检查内筒清洁情况，入住前安排清洁。', '拍洗衣机外观、内筒和已有损坏。'),
      item('appliance-remotes', '遥控器与能效标签', '各种遥控器都按一遍，留意家电能效标签。', '把遥控器和家电能效标签拍清楚。')
    ] },
    { id: 'furniture', name: '家具', items: [
      item('furniture-wardrobe', '衣柜', '柜门全部打开，看看有没有遗留物，闻闻异味。', '拍衣柜整体、内部和已有磨损。'),
      item('furniture-bed', '床板、床骨与床垫', '掀开床看床板和床骨是否完好，检查床垫底下是否干净。', '拍床架、床板、床垫两面和已有损坏。')
    ] },
    { id: 'windows', name: '门窗灯光', items: [
      item('windows-lights', '灯光与窗帘滑轨', '每个房间的灯都打开试试，拉动窗帘检查滑轨。', '拍各房间灯具和窗帘，异常位置补近照。'),
      item('windows-noise', '关窗隔音', '关窗后在屋内听两分钟，记录噪声来源和感受。', '可拍窗户与密封处；隔音效果需现场试听并备注。')
    ] }
  ];
  const clone = value => JSON.parse(JSON.stringify(value));
  const ready = file => !!file?.url && !file.loading && !file.interrupted;
  const makeChecks = () => groups.flatMap(group => group.items.map(definition => ({ ...definition, group: group.name, groupId: group.id, status: 'pending', note: '', photos: [] })));
  function allPhotos(checks, files, legacy = []) {
    return [...files, ...checks.flatMap(check => check.photos || []), ...legacy.flatMap(check => check.photos || [])];
  }
  function summarize(checks = [], files = [], legacyChecks = []) {
    const sections = groups.map(group => {
      const items = checks.filter(check => group.items.some(definition => definition.id === check.id));
      const photos = files.filter(file => file.inspectionGroup === group.id);
      return { ...group, items, photos, checked: items.filter(check => check.status !== 'pending').length, hasOverview: photos.some(ready) };
    });
    const uniquePhotos = new Map(allPhotos(checks, files, legacyChecks).map(file => [file.id, file]));
    const issues = checks.filter(check => check.status === 'issue');
    return {
      total: checks.length, checked: checks.filter(check => check.status !== 'pending').length,
      issues, pending: checks.filter(check => check.status === 'pending'), groups: sections,
      photoCount: [...uniquePhotos.values()].filter(ready).length,
      missingIssuePhotos: issues.filter(check => !check.photos.some(ready)),
      missingOverviews: sections.filter(group => group.items.length && !group.hasOverview),
      unassigned: files.filter(file => !groups.some(group => group.id === file.inspectionGroup)),
      legacyChecks, legacyIssues: legacyChecks.filter(check => check.status === 'issue')
    };
  }
  function trapFocus(event, container) {
    if (event.key !== 'Tab' || !container) return;
    const nodes = [...container.querySelectorAll('button,input,textarea,select,[tabindex="0"]')].filter(node => !node.disabled && node.getBoundingClientRect().width);
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  const Photos = {
    props: { files: { type: Array, default: () => [] }, readonly: Boolean }, emits: ['preview', 'remove'],
    methods: { ready },
    template: `<ul v-if="files.length" class="qi-photos" aria-label="已添加照片">
      <li v-for="file in files" :key="file.id">
        <button v-if="ready(file)" type="button" class="qi-thumb" :aria-label="'查看照片：'+file.name" @click="$emit('preview',file,$event.currentTarget)"><img :src="file.url" :alt="file.name" loading="lazy"></button>
        <span v-else class="qi-thumb qi-photo-pending" role="status">{{file.interrupted?'未读入，请重新添加':'准备照片中…'}}</span>
        <button v-if="!readonly" type="button" class="qi-remove" :aria-label="'移除照片：'+file.name" @click="$emit('remove',file)">×</button>
      </li>
    </ul>`
  };
  const Lightbox = {
    props: { photo: { type: Object, required: true } }, emits: ['close'],
    mounted() { this.$refs.close.focus({ preventScroll: true }); },
    methods: { key(event) { if (event.key === 'Escape') { event.stopPropagation(); this.$emit('close'); } else trapFocus(event, this.$el); } },
    template: `<div class="qi-lightbox" role="dialog" aria-modal="true" :aria-label="'查看照片：'+photo.name" @click.self="$emit('close')" @keydown="key"><button ref="close" type="button" class="qi-lightbox-close" @click="$emit('close')" aria-label="关闭照片">×</button><img :src="photo.url" :alt="photo.name"><p>{{photo.name}}<small v-if="photo.addedAt">添加于 {{new Date(photo.addedAt).toLocaleString('zh-CN')}}</small></p></div>`
  };
  const previewMethods = {
    showPhoto(photo, trigger) { this.preview = photo; this._photoTrigger = trigger; },
    closePhoto() { this.preview = null; this.$nextTick(() => { if (this._photoTrigger?.isConnected) this._photoTrigger.focus({ preventScroll: true }); this._photoTrigger = null; }); }
  };
  const Panel = {
    components: { QianInspectionPhotos: Photos, QianInspectionLightbox: Lightbox },
    props: { checks: Array, files: Array, note: String, legacyChecks: { type: Array, default: () => [] }, loadingFiles: Number, storageStatus: Object },
    emits: ['close', 'choose', 'remove', 'update-check', 'update-note', 'assign-group', 'save'],
    data() { return { activeGroup: groups.find(group => this.checks.some(check => check.groupId === group.id && check.status === 'pending'))?.id || groups[0].id, reviewOpen: false, preview: null, chromeCollapsed: false }; },
    computed: {
      summary() { return summarize(this.checks, this.files, this.legacyChecks); },
      currentGroup() { return this.summary.groups.find(group => group.id === this.activeGroup) || this.summary.groups[0]; },
      lastGroup() { return this.activeGroup === groups[groups.length - 1].id; },
      savedText() { return this.loadingFiles ? '正在准备照片' : this.storageStatus?.error ? '尚未保存' : this.storageStatus?.saving ? '正在保存' : this.storageStatus?.saved ? '已保存到本机' : '草稿待保存'; }
    },
    mounted() { this._lastBodyScrollTop = this.$refs.body.scrollTop; this.$refs.close.focus({ preventScroll: true }); },
    methods: {
      ...previewMethods,
      selectGroup(id) {
        this.activeGroup = id; this.chromeCollapsed = false; this._chromeScrollDirection = 0; this._chromeScrollDistance = 0; this._lastBodyScrollTop = 0;
        this.$nextTick(() => { this.$refs.body.scrollTo({ top: 0, behavior: 'auto' }); });
      },
      applyChromeGesture(delta) {
        const direction = Math.sign(delta);
        if (!direction) return;
        if (direction !== this._chromeScrollDirection) { this._chromeScrollDirection = direction; this._chromeScrollDistance = 0; }
        this._chromeScrollDistance += Math.abs(delta);
        if (this._chromeScrollDistance >= (direction > 0 ? 16 : 12)) {
          this.chromeCollapsed = direction > 0; this._chromeScrollDistance = 0;
        }
      },
      handleWheel(event) {
        if (event.ctrlKey || event.target?.closest?.('textarea,select,input,[contenteditable="true"]') || Math.abs(event.deltaX || 0) > Math.abs(event.deltaY || 0)) return;
        const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? event.currentTarget.clientHeight : 1;
        this.applyChromeGesture(event.deltaY * scale);
      },
      handleTouchStart(event) {
        if (event.touches.length !== 1 || event.target.closest?.('textarea,select,input,[contenteditable="true"]')) { this._chromeTouch = null; return; }
        const touch = event.touches[0];
        this._chromeTouch = { x: touch.clientX, y: touch.clientY, lastY: touch.clientY, axis: null };
      },
      handleTouchMove(event) {
        const previous = this._chromeTouch;
        if (!previous || event.touches.length !== 1) { this._chromeTouch = null; return; }
        const touch = event.touches[0], x = touch.clientX - previous.x, y = touch.clientY - previous.y;
        if (!previous.axis && Math.max(Math.abs(x), Math.abs(y)) > 6) previous.axis = Math.abs(y) > Math.abs(x) ? 'y' : 'x';
        const delta = previous.lastY - touch.clientY; previous.lastY = touch.clientY;
        if (previous.axis === 'y') this.applyChromeGesture(delta);
      },
      handleTouchEnd() { this._chromeTouch = null; },
      toggleStatus(check, status) { this.$emit('update-check', { id: check.id, status: check.status === status ? 'pending' : status }); },
      nextGroup() { const index = groups.findIndex(group => group.id === this.activeGroup); if (index === groups.length - 1) this.requestSave(); else this.selectGroup(groups[index + 1].id); },
      requestSave() {
        if (this.loadingFiles) return;
        if (this.summary.pending.length || this.summary.missingIssuePhotos.length || this.summary.missingOverviews.length) {
          this.reviewOpen = true; this.$nextTick(() => this.$refs.confirm.querySelector('button').focus());
        } else this.$emit('save');
      },
      saveAnyway() { if (this.loadingFiles) return; this.reviewOpen = false; this.$emit('save'); },
      continuePhotos() {
        const missing = this.summary.missingIssuePhotos[0], overview = this.summary.missingOverviews[0], pending = this.summary.pending[0];
        this.reviewOpen = false; this.selectGroup(missing?.groupId || overview?.id || pending?.groupId || this.activeGroup);
        this.$nextTick(() => this.$refs.close.focus({ preventScroll: true }));
      },
      closeReview() { this.reviewOpen = false; this.$nextTick(() => this.$refs.save?.focus({ preventScroll: true })); },
      key(event) {
        if (this.preview) return;
        if (event.key === 'Escape') { event.stopPropagation(); if (this.reviewOpen) this.closeReview(); else this.$emit('close'); }
        else trapFocus(event, this.reviewOpen ? this.$refs.confirm : this.$refs.sheet);
      }
    },
    template: `<div class="qw-overlay qi-overlay" @click.self="$emit('close')" @keydown="key">
      <section ref="sheet" class="qi-sheet" role="dialog" aria-modal="true" aria-labelledby="qi-title">
        <div class="qi-main" :class="{'qi-chrome-collapsed':chromeCollapsed}" :inert="preview||reviewOpen?'':null">
          <header class="qi-header" :inert="chromeCollapsed?'':null" :aria-hidden="chromeCollapsed?'true':null"><button ref="close" type="button" class="qi-back" @click="$emit('close')" aria-label="返回工作台，保留草稿">‹</button><div><h2 id="qi-title">看房检查</h2><p>检查一处，留下一处的现场记录</p></div><span class="qi-save-state" role="status">{{savedText}}</span></header>
          <div class="qi-progress" :inert="chromeCollapsed?'':null" :aria-hidden="chromeCollapsed?'true':null"><div><strong>已检查 {{summary.checked}}<small> / {{summary.total}} 项</small></strong><span>照片 {{summary.photoCount}} 张 · 问题 {{summary.issues.length}} 项</span></div><progress :value="summary.checked" :max="summary.total" aria-label="看房检查进度"></progress></div>
          <nav class="qi-regions" :inert="chromeCollapsed?'':null" :aria-hidden="chromeCollapsed?'true':null" aria-label="检查区域"><button v-for="group in summary.groups" :key="group.id" type="button" :aria-pressed="activeGroup===group.id" :class="{active:activeGroup===group.id}" @click="selectGroup(group.id)"><b>{{group.name}}</b><small>{{group.checked}}/{{group.items.length}} 已查 · {{group.hasOverview?'已留全景':'待拍全景'}}</small></button></nav>
          <main ref="body" class="qi-body" tabindex="-1" @wheel.passive="handleWheel" @touchstart.passive="handleTouchStart" @touchmove.passive="handleTouchMove" @touchend.passive="handleTouchEnd" @touchcancel.passive="handleTouchEnd">
            <section class="qi-overview"><div><h3>{{currentGroup.name}}</h3><p>先留一张区域全景，问题位置再补近照。</p></div><div class="qi-photo-actions"><button type="button" @click="$emit('choose',{groupId:activeGroup,camera:true})">拍全景</button><button type="button" @click="$emit('choose',{groupId:activeGroup,camera:false})">从相册选</button></div><qian-inspection-photos :files="currentGroup.photos" @preview="showPhoto" @remove="file=>$emit('remove',{id:file.id})"></qian-inspection-photos></section>
            <article v-for="(check,index) in currentGroup.items" :key="check.id" class="qi-check" :class="{'has-issue':check.status==='issue'}">
              <div class="qi-check-heading"><span>{{String(index+1).padStart(2,'0')}}</span><h4>{{check.name}}</h4><small>{{check.status==='ok'?'正常':check.status==='issue'?'有问题':'待检查'}}</small></div><p class="qi-tip">{{check.tip}}</p>
              <div class="qi-status-actions"><button type="button" :aria-pressed="check.status==='ok'" :class="{selected:check.status==='ok'}" @click="toggleStatus(check,'ok')">✓ 正常</button><button type="button" :aria-pressed="check.status==='issue'" :class="{selected:check.status==='issue'}" @click="toggleStatus(check,'issue')">! 有问题</button></div>
              <label v-if="check.status==='issue'||check.note" class="qi-label">现场备注<textarea :value="check.note" maxlength="1000" :aria-label="check.name+'现场备注'" placeholder="哪里有问题？和对方怎么说的？" @input="$emit('update-check',{id:check.id,note:$event.target.value})"></textarea></label>
              <p v-if="summary.missingIssuePhotos.some(item=>item.id===check.id)" class="qi-photo-reminder">还没留下问题照片，建议补拍全景和近照。</p><p class="qi-photo-hint">{{check.photoHint}}</p>
              <div class="qi-photo-actions"><button type="button" @click="$emit('choose',{checkId:check.id,camera:true})">拍照留证</button><button type="button" @click="$emit('choose',{checkId:check.id,camera:false})">从相册选</button><small v-if="check.photos.length">已添加 {{check.photos.length}} 张</small></div>
              <qian-inspection-photos :files="check.photos" @preview="showPhoto" @remove="file=>$emit('remove',{id:file.id,checkId:check.id})"></qian-inspection-photos>
            </article>
            <section v-if="summary.unassigned.length" class="qi-unassigned"><h3>待归类照片</h3><p>选择所属区域，照片会保留在这次看房记录里。</p><div v-for="file in summary.unassigned" :key="file.id"><qian-inspection-photos :files="[file]" @preview="showPhoto" @remove="file=>$emit('remove',{id:file.id})"></qian-inspection-photos><label class="qi-label">{{file.name}}<select aria-label="照片所属区域" @change="$emit('assign-group',{id:file.id,groupId:$event.target.value})"><option value="">选择区域</option><option v-for="group in summary.groups" :key="group.id" :value="group.id">{{group.name}}</option></select></label></div></section>
            <details v-if="legacyChecks.length" class="qi-legacy"><summary>原有检查记录 · {{legacyChecks.length}} 项</summary><article v-for="check in legacyChecks" :key="check.id"><b>{{check.group}} · {{check.name}}</b><p>{{check.status==='issue'?'有问题':check.status==='ok'?'已检查正常':'待检查'}}{{check.note?'：'+check.note:''}}</p><qian-inspection-photos :files="check.photos" readonly @preview="showPhoto"></qian-inspection-photos></article></details>
            <label class="qi-label qi-overall-note">本次看房补充说明<textarea :value="note" maxlength="3000" placeholder="还有什么想记下来？" @input="$emit('update-note',$event.target.value)"></textarea></label>
            <p class="qi-help">正常项也可以拍照。异味、隔音和运行效果请现场检查并记录。每次最多选 12 张，本次看房最多 60 张。</p><p v-if="storageStatus?.error" class="qi-storage-error" role="alert">保存未成功：{{storageStatus.error}}。先保留页面，可在租约档案中导出备份。</p>
          </main>
          <footer class="qi-footer"><button ref="save" type="button" class="qi-secondary" :disabled="!!loadingFiles" @click="requestSave">保存记录</button><button type="button" class="qi-primary" :disabled="lastGroup&&!!loadingFiles" @click="nextGroup">{{lastGroup?'完成检查':'下一处'}} <span aria-hidden="true">›</span></button></footer>
        </div>
        <div v-if="reviewOpen" class="qi-confirm-scrim" @click.self="closeReview"><section ref="confirm" class="qi-confirm" role="dialog" aria-modal="true" aria-labelledby="qi-confirm-title"><h3 id="qi-confirm-title">保存前，再看一眼</h3><p>未完成的内容会保留，之后可以继续补齐。</p><ul><li v-if="summary.pending.length">还有 <b>{{summary.pending.length}}</b> 项未检查</li><li v-if="summary.missingOverviews.length"><b>{{summary.missingOverviews.length}}</b> 个区域待拍全景：{{summary.missingOverviews.map(group=>group.name).join('、')}}</li><li v-if="summary.missingIssuePhotos.length"><b>{{summary.missingIssuePhotos.length}}</b> 处问题还没照片：{{summary.missingIssuePhotos.map(check=>check.name).join('、')}}</li></ul><button type="button" class="qi-primary" @click="continuePhotos">继续检查、补拍</button><button type="button" class="qi-secondary" :disabled="!!loadingFiles" @click="saveAnyway">先保存，稍后补齐</button></section></div>
      </section><qian-inspection-lightbox v-if="preview" :photo="preview" @close="closePhoto"></qian-inspection-lightbox>
    </div>`
  };
  const Result = {
    components: { QianInspectionPhotos: Photos, QianInspectionLightbox: Lightbox },
    props: { task: { type: Object, required: true } }, emits: ['continue', 'copy'],
    data() { return { preview: null }; },
    computed: {
      summary() { const source = this.task.source; return summarize(source.checks || [], source.files || [], source.legacyChecks || []); },
      visibleIssues() { return [...this.summary.issues.map(check => ({ ...check, legacy: false })), ...this.summary.legacyIssues.map(check => ({ ...check, legacy: true }))]; },
      recordDate() { const value = this.task.source.recordedAt || this.task.startedAt; return value ? new Date(value).toLocaleString('zh-CN') : ''; },
      message() { return '本次看房想确认以下事项：\n' + this.visibleIssues.map(check => '• ' + check.group + ' · ' + check.name + '：' + (check.note || '请确认处理安排。')).join('\n'); }
    },
    methods: previewMethods,
    template: `<section class="qi-result" aria-label="看房检查记录"><div :inert="preview?'':null"><div class="qi-result-stats"><strong>{{summary.checked}}<small> / {{summary.total}} 项已查</small></strong><span>{{summary.photoCount}} 张照片 · {{summary.issues.length+summary.legacyIssues.length}} 项问题</span></div><p v-if="recordDate" class="qi-record-date">记录于 {{recordDate}}</p>
      <p v-if="summary.missingIssuePhotos.length||summary.missingOverviews.length" class="qi-photo-reminder">待补拍：{{summary.missingOverviews.length}} 个区域全景，{{summary.missingIssuePhotos.length}} 处问题照片。</p>
      <article v-for="check in visibleIssues" :key="(check.legacy?'legacy-':'')+check.id" class="qi-result-issue"><h4><span v-if="check.legacy" class="qi-legacy-badge">原有记录 · </span>{{check.group}} · {{check.name}}</h4><p>{{check.note||'已标记有问题，待补充说明。'}}</p><qian-inspection-photos :files="check.photos" readonly @preview="showPhoto"></qian-inspection-photos><small v-if="!check.photos.some(file=>file.url&&!file.loading)">{{check.legacy?'原有记录未附照片；可在对应的新检查项补拍。':'还没有现场照片，继续检查时可以补拍。'}}</small></article>
      <p v-if="summary.pending.length" class="qi-pending-note">待检查 {{summary.pending.length}} 项：{{summary.pending.map(check=>check.name).join('、')}}</p>
      <details class="qi-record-details"><summary>查看各区域照片与全部检查记录</summary><article v-for="group in summary.groups.filter(group=>group.items.length)" :key="group.id"><h4>{{group.name}}</h4><qian-inspection-photos :files="group.photos" readonly @preview="showPhoto"></qian-inspection-photos><div v-for="check in group.items" :key="check.id" class="qi-record-row"><b>{{check.name}}</b><span>{{check.status==='ok'?'正常':check.status==='issue'?'有问题':'待检查'}}</span><p v-if="check.note">{{check.note}}</p><qian-inspection-photos :files="check.photos" readonly @preview="showPhoto"></qian-inspection-photos></div></article><div v-if="summary.unassigned.length"><h4>待归类照片</h4><qian-inspection-photos :files="summary.unassigned" readonly @preview="showPhoto"></qian-inspection-photos></div><article v-for="check in summary.legacyChecks" :key="'legacy-'+check.id"><h4>原有记录 · {{check.name}}</h4><p>{{check.status==='issue'?'有问题':check.status==='ok'?'正常':'待检查'}}{{check.note?'：'+check.note:''}}</p><qian-inspection-photos :files="check.photos" readonly @preview="showPhoto"></qian-inspection-photos></article><template v-if="!summary.groups.some(group=>group.items.length)"><article v-for="check in task.source.checks" :key="check.id"><h4>{{check.group}} · {{check.name}}</h4><p>{{check.status==='issue'?'有问题':check.status==='ok'?'正常':'待检查'}}{{check.note?'：'+check.note:''}}</p><qian-inspection-photos :files="check.photos" readonly @preview="showPhoto"></qian-inspection-photos></article></template></details>
      <p v-if="task.source.note" class="qi-pending-note">备注：{{task.source.note}}</p><div class="qi-result-actions"><button type="button" class="qi-primary" @click="$emit('continue')">继续检查、补拍</button><button v-if="summary.issues.length||summary.legacyIssues.length" type="button" class="qi-secondary" @click="$emit('copy',message)">复制待确认事项</button></div></div><qian-inspection-lightbox v-if="preview" :photo="preview" @close="closePhoto"></qian-inspection-lightbox></section>`
  };
  const original = { ...workbench.methods }, originalData = workbench.data, originalComputed = { ...workbench.computed };
  const replace = (before, after) => {
    if (!workbench.template.includes(before)) throw new Error('看房清单接入失败：' + before.slice(0, 60));
    workbench.template = workbench.template.replace(before, after);
  };
  replace('<qian-quick-review v-if="m.review"', '<qian-quick-review v-if="m.review&&m.feature!==\'inspection\'"');
  const resultStart = '<template v-else><div class="qw-inspection-summary">';
  const start = workbench.template.indexOf(resultStart), end = workbench.template.indexOf('</template>', start);
  if (start < 0 || end < 0) throw new Error('找不到原看房结果模板。');
  workbench.template = workbench.template.slice(0, start) + `<template v-else><qian-inspection-result :task="m" @continue="follow(m,'continue')" @copy="copy"></qian-inspection-result></template>` + workbench.template.slice(end + '</template>'.length);
  replace('<div v-if="sheet" class="qw-overlay"', `<qian-inspection-panel v-if="sheet==='inspection'" :checks="checks" :files="drafts.inspection.files" :note="drafts.inspection.note" :legacy-checks="drafts.inspection.legacyChecks||[]" :loading-files="loadingFiles" :storage-status="archive.status" @choose="chooseInspectionPhoto" @remove="removeInspectionPhoto" @update-check="updateInspectionCheck" @update-note="drafts.inspection.note=$event" @assign-group="assignInspectionGroup" @close="closeSheet" @save="start"></qian-inspection-panel>
  <div v-if="sheet&&sheet!=='inspection'" class="qw-overlay"`);
  replace(':class="{added:drafts[f.id].files.length||tasks.some(t=>t.feature===f.id)||failureTasks.some(t=>t.feature===f.id)}"', ':class="{added:drafts[f.id].files.length||tasks.some(t=>t.feature===f.id)||failureTasks.some(t=>t.feature===f.id)||(f.id===\'inspection\'&&inspectionHasContent)}"');
  workbench.components = { ...workbench.components, QianInspectionPanel: Panel, QianInspectionResult: Result };
  workbench.computed = {
    ...originalComputed,
    inspectionHasContent() {
      const draft = this.drafts.inspection;
      return !!(draft.files.length || draft.note || draft.legacyChecks?.length || this.checks.some(check => check.status !== 'pending' || check.note || check.photos.length));
    },
    materialCount() {
      return this.features.filter(feature => {
        const draft = this.drafts[feature.id];
        return draft.files.length || this.tasks.some(task => task.feature === feature.id) || this.failureTasks.some(task => task.feature === feature.id) || (feature.id === 'inspection' && this.inspectionHasContent);
      }).length;
    }
  };
  workbench.data = function () {
    const data = originalData.call(this);
    return { ...data, checks: makeChecks(), features: data.features.map(feature => feature.id === 'inspection' ? { ...feature, hint: '6个区域逐项检查，拍照留证', action: '保存看房记录' } : feature) };
  };
  Object.assign(workbench.methods, {
    featureStatus(id) {
      if (id === 'inspection' && this.inspectionHasContent) {
        const summary = summarize(this.checks, this.drafts.inspection.files, this.drafts.inspection.legacyChecks || []);
        return `${this.inspectionMessage ? '继续记录' : '看房草稿'} · ${summary.checked}/${summary.total} 项 · ${summary.photoCount} 张照片`;
      }
      return original.featureStatus.call(this, id);
    },
    ensureInspectionChecklist() {
      const definitions = makeChecks(), current = new Map(this.checks.map(check => [check.id, check]));
      const known = new Set(definitions.map(check => check.id));
      const old = this.checks.filter(check => !known.has(check.id) && (check.status !== 'pending' || check.note || check.photos.length));
      if (old.length) {
        const legacy = this.drafts.inspection.legacyChecks || [];
        for (const check of old) if (!legacy.some(saved => saved.id === check.id)) legacy.push(clone(check));
        this.drafts.inspection.legacyChecks = legacy;
      }
      this.checks = definitions.map(definition => ({ ...definition, ...(current.get(definition.id) || {}), group: definition.group, groupId: definition.groupId, name: definition.name, tip: definition.tip, photoHint: definition.photoHint }));
    },
    hydrate(...args) {
      this._inspectionReadEpoch = (this._inspectionReadEpoch || 0) + 1;
      const value = original.hydrate.apply(this, args); this.ensureInspectionChecklist();
      for (const file of allPhotos(this.checks, this.drafts.inspection.files, this.drafts.inspection.legacyChecks)) if (file.loading && !file.url) file.interrupted = true;
      if (this.hydrated) this.persistSession();
      return value;
    },
    prepareNewLease(...args) { this._inspectionReadEpoch = (this._inspectionReadEpoch || 0) + 1; const value = original.prepareNewLease.apply(this, args); this.ensureInspectionChecklist(); return value; },
    openFeature(id) { const value = original.openFeature.call(this, id); if (id === 'inspection') this.ensureInspectionChecklist(); return value; },
    getTarget(target) { return target.startsWith('inspection:overview:') ? this.drafts.inspection.files : original.getTarget.call(this, target); },
    updateInspectionCheck(patch) {
      const check = this.checks.find(check => check.id === patch.id); if (!check) return;
      if (['pending', 'ok', 'issue'].includes(patch.status)) {
        check.status = patch.status;
        if (patch.status !== 'pending') this.reactMascot?.('peek', '记下啦', 650);
      }
      if (typeof patch.note === 'string') check.note = patch.note;
    },
    chooseInspectionPhoto({ checkId, groupId, camera = false }) {
      if (this.sheet !== 'inspection' || (checkId && !this.checks.some(check => check.id === checkId)) || (groupId && !groups.some(group => group.id === groupId))) return;
      this.readerTarget = checkId ? 'check:' + checkId : groupId ? 'inspection:overview:' + groupId : 'inspection:files';
      const input = camera ? this.$refs.cameraInput : this.$refs.imageInput; input.value = ''; input.click();
    },
    removeInspectionPhoto({ id, checkId }) {
      const list = checkId ? this.checks.find(check => check.id === checkId)?.photos : this.drafts.inspection.files;
      if (list) this.remove(list, id);
    },
    assignInspectionGroup({ id, groupId }) {
      if (!groups.some(group => group.id === groupId)) return;
      const file = this.drafts.inspection.files.find(file => file.id === id);
      if (file) { file.inspectionGroup = groupId; file.purpose = 'overview'; }
    },
    async addFiles(files, target) {
      if (!target.startsWith('check:') && !target.startsWith('inspection:')) return original.addFiles.call(this, files, target);
      const list = this.getTarget(target); if (!list) return;
      const epoch = this._inspectionReadEpoch || 0, uploadEpoch = this._uploadEpoch || 0;
      let room = Math.max(0, 60 - allPhotos(this.checks, this.drafts.inspection.files, this.drafts.inspection.legacyChecks).length);
      const accepted = [];
      for (const file of files) {
        if (!/^image\//.test(file.type) && !/\.(?:jpe?g|png|webp|heic|heif|gif)$/i.test(file.name)) { this.toast('请选择现场照片。'); continue; }
        if (!room || accepted.length >= 12) { this.toast(room ? '每次最多选择12张照片，可分批继续添加。' : '本次看房最多保留60张照片，可整理后继续添加。'); break; }
        accepted.push(file); room--;
      }
      const groupId = target.startsWith('inspection:overview:') ? target.split(':')[2] : this.checks.find(check => 'check:' + check.id === target)?.groupId;
      const reserved = accepted.map(file => ({ id: ++this.fileSequence, name: file.name, url: '', loading: true, addedAt: new Date().toISOString(), ...(groupId ? { inspectionGroup: groupId, purpose: target.startsWith('check:') ? 'detail' : 'overview' } : {}) }));
      list.push(...reserved); this.loadingFiles += reserved.length;
      await Promise.all(accepted.map(async (file, index) => {
        const pending = reserved[index], current = () => epoch === (this._inspectionReadEpoch || 0) && uploadEpoch === (this._uploadEpoch || 0);
        try {
          const url = await this.readInspectionImage(file);
          if (current() && list.includes(pending)) { pending.url = url; pending.loading = false; }
        } catch (error) {
          if (current()) { this.remove(list, pending.id); this.toast(error.message || '照片读取失败，请重新选择。'); }
        } finally { if (current()) this.loadingFiles = Math.max(0, this.loadingFiles - 1); }
      }));
    },
    readInspectionImage(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file), image = new Image();
        image.onload = () => {
          try {
            const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
            if (!context || !image.width || !image.height) throw new Error('无法读取照片，请换成清晰的 JPG、PNG 或 WebP 图片。');
            for (let attempt = 0; attempt < 5; attempt++) {
              const scale = Math.min(1, (1600 * Math.pow(.85, attempt)) / Math.max(image.width, image.height));
              canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
              context.drawImage(image, 0, 0, canvas.width, canvas.height);
              const data = canvas.toDataURL('image/jpeg', .82 - attempt * .04);
              if (data.length <= 2000000) { resolve(data); return; }
            }
            reject(new Error('这张照片过大，请裁剪后重新添加。'));
          } catch (error) { reject(error); } finally { URL.revokeObjectURL(url); }
        };
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('照片无法读取，请换成 JPG、PNG 或 WebP 图片。')); };
        image.src = url;
      });
    },
    inspectionResult(source) {
      const summary = summarize(source.checks, source.files, source.legacyChecks);
      return { ...summary, issues: [...summary.issues, ...summary.legacyIssues], note: source.note || '' };
    },
    start(...args) {
      if (this.sheet === 'inspection') { if (this.loadingFiles) return; this.ensureInspectionChecklist(); this.drafts.inspection.recordedAt = new Date().toISOString(); }
      return original.start.apply(this, args);
    }
  });
  window.QianInspection = { groups, makeChecks, summarize, Panel, Result, Photos, Lightbox };
})();
