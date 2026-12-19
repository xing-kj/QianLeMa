/* All actionable questions remain visible; only supporting evidence is folded. */
(function(){
const copyIcon='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="6" y="6" width="10" height="11" rx="2"/><path d="M12 6V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h2"/></svg>';
window.QianQuickReview={
 props:{task:{type:Object,required:true}},emits:['copy','ask','continue'],
 computed:{
  review(){return this.task.review;},
  summary(){return window.QianReviewAgent.visibleSummary(this.review);},
  items(){return window.QianReviewAgent.visibleItems(this.review,window.QianArchive.state.requirements);},
  detailItems(){return window.QianReviewAgent.visibleReviewItems(this.review,window.QianArchive.state.requirements);},
  groups(){return [{kind:'first',title:'先问清楚',items:this.items.filter(i=>i.attention==='first')},{kind:'next',title:'再确认',items:this.items.filter(i=>i.attention==='next')}].filter(g=>g.items.length);},
  evidence(){return window.QianArchive.state.evidence;}
 },
 methods:{materialKind(kind){return {contract:'合同',audio:'录音',chat:'聊天截图',inspection:'看房记录'}[kind]||'材料';},label(s){const e=this.evidence.find(e=>e.id===s.evidenceId);if(!e)return '来源待核实';const loc=e.locator||{},name=loc.fileName||loc.name||loc.label;return(e.isExample?'示例 · ':'')+this.materialKind(e.kind)+(name?' · '+name:'')+(loc.imageIndex?' · 第'+loc.imageIndex+'张':'');}},
 template:`<section class="qn-review qn-visible-review" :class="{'qn-outdated':task.stale}" aria-label="合同核对结果">
  <p v-if="review.hasContract===false&&task.feature!=='inspection'" class="qn-contract-note">还没有合同，以下是承诺和待核对事项。</p>
  <p v-if="task.stale" class="qn-contract-note">要求已更新，这份结果需要重新核对。</p>
  <section v-for="group in groups" :key="group.kind" class="qn-question-group" :class="'qn-'+group.kind" :aria-label="group.title">
   <h3 class="qn-list-title">{{group.title}}<span>{{group.items.length}}</span></h3>
   <article v-for="it in group.items" :key="it.id" class="qn-issue qn-visible-issue" :class="group.kind==='first'?'is-urgent':'is-next'" :data-issue-id="it.id">
    <div class="qn-issue-body"><h4>{{it.headline}}</h4>
     <p v-if="it.reason&&it.reason!==it.headline" class="qn-reason">{{it.reason}}</p>
     <div class="qn-ask"><p>{{it.ask}}</p><button class="qn-copy" :aria-label="'复制：'+it.headline" @click="$emit('copy',it.ask)">${copyIcon}复制</button></div>
     <details class="qn-evidence"><summary>原文与依据 <span>⌄</span></summary><div>
      <span class="qn-status">{{it.status}}</span><p v-if="!it.sources.length">当前缺少可定位原文，需要补充材料后核实。</p>
      <blockquote v-for="(s,k) in it.sources" :key="k"><p>“{{s.quote}}”</p><small>{{label(s)}}</small></blockquote>
      <small>对应的要求或核对目标</small><p>{{it.requirement}}</p><button @click="$emit('ask',it)">继续问签签 ↗</button>
     </div></details>
    </div>
   </article>
  </section>
  <p v-if="!items.length&&task.feature!=='inspection'" class="qn-empty">{{review.hasContract===false?'补充合同照片后继续核对。':'目前没有发现需要追问的问题，核对明细可查看已明确的安排与尚未完成的检查。'}}</p>
  <details class="qn-full qr-review"><summary>核对明细 <span>{{detailItems.length}} 项 <i>⌄</i></span></summary><div class="qn-full-body">
    <p v-if="summary" class="qw-summary">{{summary}}</p>
   <details class="qw-risk" v-for="(it,i) in detailItems" :key="it.id||i"><summary><b>{{it.title}}</b><span class="qr-status">{{it.status}}</span></summary><div class="qw-risk-body">
    <small>用户要求或待核对目标</small><p>{{it.requirement}}</p><small>材料实际表述</small><p>{{it.statement}}</p>
    <blockquote v-for="(s,k) in it.sources" :key="k"><p>{{s.quote}}</p><small>{{label(s)}}</small></blockquote><p v-if="!it.sources.length" class="qw-source-note">尚无可定位来源，需补充核实。</p>
    <small>条款清晰度 / 费用影响 / 基础风险</small><p>{{it.clarity}} / {{it.costImpact}} / {{it.basicRisk}}</p><div class="qw-advice">{{it.nextStep}}</div>
   </div></details>
   
  </div></details>
  <button v-if="task.feature==='promise'" class="qw-result-secondary qn-continue" @click="$emit('continue')">补充合同继续核对 ＋</button>
 </section>`
};
})();
