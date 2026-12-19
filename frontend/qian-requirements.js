(function(){
const cfg=window.QianReviewConfig;
window.QianRequirements={
  name:'QianRequirements',components:{QianRentalDeck},
  props:{initialView:{type:String,default:'wizard'},embedded:Boolean,transiting:Boolean,singleKey:{type:String,default:null}},emits:['complete','close','answer','progress'],
  data(){return {archive:QianArchive.state,view:this.initialView,index:QianArchive.state.ui.requirementIndex||0,editingKey:this.singleKey,returnTo:'summary',touch:null,deckStart:Math.max(0,Math.min(8,QianArchive.state.ui.requirementIndex||0)),deckCards:[...cfg.cards.map((c,i)=>({id:i+1,type:'select',title:c.title})),{id:9,type:'select',title:'你的要求，记住了'}],detailKey:null,summaryOpen:false,deckBusy:false};},
  computed:{
    card(){return [...cfg.cards,...cfg.conditionalCards].find(c=>c.id===this.editingKey)||cfg.cards[Math.min(this.index,7)];},
    requirement(){return this.archive.requirements[this.card.id]||{answer:null,answerState:'unanswered',conditions:{},strength:'尚未明确'};},
    summaryCards(){return [...cfg.cards,...cfg.conditionalCards.filter(c=>this.archive.ui.triggered.includes(c.id))];},
    visibleFields(){const r=this.requirement;if(this.card.id==='shared_facilities')return r.answerState==='answered'&&r.active===false?[]:this.card.followups;if(r.answerState!=='answered'||r.active===false)return [];if(this.card.id==='cohabitants'&&r.answer==='alone')return [];return this.card.followups.filter(f=>!f.when||f.when.values.some(v=>{const value=f.when.field==='answer'?r.answer:r.conditions[f.when.field];return Array.isArray(value)?value.includes(v):value===v;}));},
    answeredCount(){return cfg.cards.filter(c=>this.archive.requirements[c.id]?.answerState!=='unanswered').length;},
    additional(){return cfg.conditionalCards;},strengths(){return cfg.strengths;}
  },
  methods:{
    deckConfig(card){return cfg.cards[Number(card.id)-1];},
    deckTag(card){return ['提前退租','找人接手','房间改动','宠物入住','停车位','付款周期','租期内调租','到期续租'][Number(card.id)-1]||'我的租住要求';},
    deckRequirement(card){return this.archive.requirements[this.deckConfig(card)?.id];},
    deckAnswer(card){const c=this.deckConfig(card),r=this.archive.requirements[c?.id];return c?.options.find(o=>o.value===r?.answer)?.label||(r?.answerState==='undecided'?'还没想好':'');},
    allowDeckSwipe(card){return !this.deckBusy&&!this.detailKey&&!this.summaryOpen&&this.deckConfig(card)?.type==='binary';},
    deckChoose(dir){if(this.deckBusy||this.detailKey||this.summaryOpen)return;if(this.$refs.deck?.[dir<0?'swipeLeft':'swipeRight']())this.deckBusy=true;},
    deckSelect(card,value){const key=this.deckConfig(card)?.id;if(key)QianArchive.updateRequirement(key,{answerState:value==='undecided'?'undecided':'answered',answer:value},'card');},
    deckSwiped(dir,card){const c=this.deckConfig(card);if(!c||c.type!=='binary')return;const answer=c.options[dir<0?0:1].value;this.deckSelect(card,answer);this.deckAdvance(card,dir<0?'left':'right');},
    deckUp(card){if(this.deckConfig(card))this.deckAdvance(card,'up');},
    deckAdvance(card,direction){this.deckBusy=true;const c=this.deckConfig(card),r=this.archive.requirements[c.id],key=c.id;this.index=Math.min(8,Number(card.id));QianArchive.setUi({requirementIndex:this.index});this.$emit('progress',this.index);this.$emit('answer',{key,answer:r.answer,direction});clearTimeout(this._deckTimer);this._deckTimer=setTimeout(()=>{this.deckBusy=false;},490);},
    deckSkip(card){if(this.deckBusy||this.detailKey||this.summaryOpen||this.$refs.deck?.isBusy())return;this.deckSelect(card,'undecided');this.$refs.deck?.swipeUp();},
    deckSubmit(card){if(this.detailKey||this.summaryOpen||this.$refs.deck?.isBusy()||this.deckBusy||this.deckRequirement(card)?.answerState==='unanswered')return;this.$refs.deck?.swipeUp();},
    deckBack(){if(this.deckBusy||this.detailKey||this.summaryOpen||this.index<=0)return;const previous=this.index-1;if(this.$refs.deck?.goTo(previous)){this.index=previous;QianArchive.setUi({requirementIndex:previous});this.$emit('progress',previous);}},
    deckReplay(){if(this.deckBusy)return;if(this.$refs.deck?.goTo(0)){this.index=0;QianArchive.setUi({requirementIndex:0});this.$emit('progress',0);}},
    deckComplete(){this.summaryOpen=false;this.complete();},
    describe(card){return cfg.describe(card.id,this.archive.requirements[card.id]);},
    select(value){QianArchive.updateRequirement(this.card.id,{answerState:value==='undecided'?'undecided':'answered',answer:value},'card');},
    setField(field,event){let value=event.target.value;if(field.type==='number'){value=value===''?null:Number(value);if(value!==null&&(!Number.isFinite(value)||value<0)){event.target.setCustomValidity('请输入非负数，未确定可以留空');return;}event.target.setCustomValidity('');}QianArchive.updateRequirement(this.card.id,{conditions:{[field.id]:value}},'card');},
    selectField(field,value){const patch={conditions:{[field.id]:value}};if(field.type==='multi'){const prior=this.requirement.conditions[field.id]||[],next=prior.includes(value)?prior.filter(v=>v!==value):[...prior,value];patch.conditions[field.id]=next;if(this.card.id==='shared_facilities'){patch.answer=next.length?'needed':null;patch.answerState=next.length?'answered':'unanswered';}}QianArchive.updateRequirement(this.card.id,patch,'card');},
    selected(field,value){const current=this.requirement.conditions[field.id];return Array.isArray(current)?current.includes(value):current===value;},
    strength(value){QianArchive.updateRequirement(this.card.id,{strength:value,conditions:{strengthExplicit:true}},'card');},
    next(){if(this.singleKey){this.$emit('close');return;}if(this.editingKey){this.editingKey=null;this.view=this.returnTo;return;}if(this.index<7){this.index++;QianArchive.setUi({requirementIndex:this.index});}else this.view='summary';this.scrollTop();},
    unsure(){this.select('undecided');this.next();},
    back(){if(this.singleKey){this.$emit('close');return;}if(this.editingKey){this.editingKey=null;this.view='summary';}else if(this.index>0){this.index--;QianArchive.setUi({requirementIndex:this.index});}else this.view='summary';this.scrollTop();},
    edit(card){this.editingKey=card.id;this.view='wizard';this.scrollTop();},
    trigger(card){QianArchive.trigger(card.id,'user','用户主动补充');this.edit(card);},
    scrollTop(){this.$nextTick(()=>{const el=this.$refs.scroll;if(el)el.scrollTop=0;});},
    complete(){QianArchive.setUi({confirmed:true,confirmedVersion:this.archive.revision});this.$emit('complete');},
    basic(key,value){QianArchive.updateBasics({[key]:value},'confirmation');if(key==='rentalType'&&value==='shared'){QianArchive.trigger('shared_facilities','basic','用户选择合租');QianArchive.trigger('cohabitants','basic','确认共同居住安排');}},
    pointerDown(e){if(e.target.closest('button,input,textarea,select'))return;this.touch={x:e.clientX,y:e.clientY};},
    pointerUp(e){if(!this.touch)return;const dx=e.clientX-this.touch.x,dy=e.clientY-this.touch.y;this.touch=null;if(this.card.type==='binary'&&Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.6)this.select(this.card.options[dx>0?1:0].value);}
  },
  beforeUnmount(){clearTimeout(this._deckTimer);},
  template:`<section :class="embedded?'qr embedded':'qr-original'"><template v-if="embedded">
    <header class="qr-header"><div><span class="qr-eyebrow">YOUR RENTAL REQUIREMENTS</span><h2>{{view==='summary'?'把你的要求，再确认一遍':'先说说，你想怎么住'}}</h2></div><button v-if="embedded" @click="$emit('close')" aria-label="关闭租住要求">×</button><span v-else class="qr-count">{{view==='summary'?answeredCount+'/8':editingKey?'补充':String(index+1).padStart(2,'0')+' / 08'}}</span></header>
    <div class="qr-scroll" ref="scroll">
      <template v-if="view==='wizard'"><div class="qr-question" :key="card.id" @pointerdown="pointerDown" @pointerup="pointerUp"><span class="qr-question-tag">{{editingKey?'租住要求':String(index+1).padStart(2,'0')+' · 你的租住要求'}}</span><h3>{{card.title}}</h3><p>{{card.help}}</p><small v-if="card.type==='binary'">← 左滑选择左项 · 右滑选择右项 →</small><div class="qr-options" :class="{binary:card.type==='binary'}" ><button v-for="option in card.options" :key="option.value" :class="{selected:requirement.answer===option.value}" @click="select(option.value)">{{option.label}}</button></div>
      <div v-for="field in visibleFields" :key="field.id" class="qr-followup"><label :for="'qr-'+field.id">{{field.label}}</label><div v-if="field.type==='choice'||field.type==='multi'" class="qr-field-options"><button v-for="option in field.options" :key="option.value" :class="{selected:selected(field,option.value)}" @click="selectField(field,option.value)">{{option.label}}</button></div><input v-else :id="'qr-'+field.id" :type="field.type==='number'?'number':'text'" min="0" :value="requirement.conditions[field.id]??''" :placeholder="field.type==='number'?'未确定可留空':'可以先留空，稍后补充'" @input="setField(field,$event)"></div>
      <div class="qr-strength" v-if="requirement.answerState==='answered'&&requirement.active!==false"><label>这项要求对你有多重要？<small>未选择时保留尚未明确</small></label><div class="qr-field-options"><button v-for="value in strengths" :class="{selected:requirement.conditions.strengthExplicit&&requirement.strength===value}" @click="strength(value)">{{value}}</button></div></div></div></template>
      <template v-else><p class="qr-summary-intro">这是审查时要逐项核对的要求。还没想好的部分可以继续保留，之后随时修改。</p><div class="qr-basics"><h3>房屋与租约基本信息 <small>选填</small></h3><label>房屋位置<input :value="archive.basics.address||''" placeholder="未确定可留空" @input="basic('address',$event.target.value)"></label><label>所在地区<input :value="archive.basics.region||''" placeholder="用于核实适用地区，未填不推断" @input="basic('region',$event.target.value)"></label><label>租住方式<select :value="archive.basics.rentalType||''" @change="basic('rentalType',$event.target.value)"><option value="">未选择</option><option value="whole">整租</option><option value="shared">合租</option><option value="undecided">未确定</option></select></label></div>
      <button class="qr-summary-item" v-for="card in summaryCards" :key="card.id" @click="edit(card)"><span><b>{{card.title}}</b><small>{{describe(card)}}</small></span><i>修改 ↗</i></button>
      <div class="qr-fixed"><b>这些项目始终会审查</b><p>主体与出租权限、房屋租期、租金付款、六类费用、押金、维修、交接、违约解除与争议解决。</p><small>默认费用及维修目标需要核实，不代表双方已达成约定。</small></div><details class="qr-extra"><summary>按情况补充租住要求 ＋</summary><button v-for="card in additional" @click="trigger(card)">{{card.title}} <span>补充 ↗</span></button></details></template>
    </div>
    <footer class="qr-footer"><span class="qr-save" :class="{error:archive.status.error}">{{archive.status.error?'尚未保存：'+archive.status.error:archive.status.saving?'正在保存…':archive.status.saved?'已保存到当前浏览器 · 需求 v'+archive.revision:'正在准备档案…'}}</span><div v-if="view==='wizard'" class="qr-nav"><button class="qr-back" @click="back">返回修改</button><button class="qr-unsure" @click="unsure">还没想好</button><button class="qr-next" :disabled="requirement.answerState==='unanswered'" @click="next">{{singleKey?'保存并继续':editingKey?'保存并返回':index===7?'核对我的要求':'下一张'}} ↗</button></div><button v-else class="qr-confirm" @click="complete">{{embedded?'确认并回到聊天':'确认要求，开始使用'}} ↗</button></footer>
  </template><template v-else><div class="cardlayer settle" :class="{push:transiting}">
<qian-rental-deck ref="deck" :cards="deckCards" :visible="5" :start-index="deckStart" :interactive="!detailKey&&!summaryOpen&&!transiting" :allow-swipe="allowDeckSwipe" :auto-demo="false" :show-hint="false" @swipe-left="deckSwiped(-1,$event)" @swipe-right="deckSwiped(1,$event)" @swipe-up="deckUp">
<template #card="{card,gen}"><div class="swipe-host" :key="card.id+'-'+gen" :class="'tone-'+(card.id===9?5:(Number(card.id)-1)%3+1)">
<template v-if="card.id!==9"><div class="q-eyebrow">{{String(card.id).padStart(2,'0')}} / 我的租住要求</div>
<div class="q-box" :class="{'qr-choice-box':deckConfig(card).type!=='binary'}"><div class="q-title">{{deckConfig(card).title}}</div><div class="q-sub">{{deckConfig(card).help}}</div>
<template v-if="deckConfig(card).type==='binary'"><div class="q-chip"><i></i>{{deckAnswer(card)||deckTag(card)}}</div></template>
<div v-else class="tms-wrap qr-choice-wrap"><div class="tms-grid"><button v-for="o in deckConfig(card).options" :key="o.value" class="tms-pill" :class="{'tms-on':deckRequirement(card)?.answer===o.value}" @click.stop="deckSelect(card,o.value)"><span>{{o.label}}</span></button></div></div></div>
<template v-if="deckConfig(card).type==='binary'"><div class="q-actions"><button type="button" class="q-fab q-nope scs-fab scs-nope" :disabled="deckBusy" :aria-label="deckConfig(card).options[0].label" @click.stop="deckChoose(-1)"><svg class="scs-fico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button><button type="button" class="q-fab q-like scs-fab scs-like" :disabled="deckBusy" :aria-label="deckConfig(card).options[1].label" @click.stop="deckChoose(1)"><svg class="scs-fico" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.7-9.8-9A5.6 5.6 0 0 1 12 6.2 5.6 5.6 0 0 1 21.8 12c-2.3 4.3-9.8 9-9.8 9z"/></svg></button></div></template>
<div v-else class="q-actions col qr-choice-actions"><button class="next-btn" :disabled="deckBusy||deckRequirement(card)?.answerState==='unanswered'" @click.stop="deckSubmit(card)">就选这个，继续 →</button></div></template>
<template v-else><div class="sum-box"><div class="sum-icon"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M4 12.5l5 5L20 6.5"/></svg></div><div class="sum-title">你的要求，记住了</div><div class="sum-sub">已整理 {{answeredCount}} 项租住要求，<br>让每一条都成为核对的依据。</div><div class="sum-foot">具体条件已记下，随时可以修改</div></div><div class="q-actions col"><button class="next-btn" @click.stop="deckComplete">下一步 →</button><button class="replay-btn" @click.stop="deckReplay">↻ 返回修改</button></div></template>
</div></template></qian-rental-deck></div>
<p v-if="archive.status.error" class="qr-deck-error">尚未保存：{{archive.status.error}}</p>
<div v-if="detailKey||summaryOpen" class="qd-overlay qr-deck-overlay" @click.self="detailKey=null;summaryOpen=false" @keydown.esc.stop="detailKey=null;summaryOpen=false"><section class="qd-panel" role="dialog" aria-modal="true" :aria-label="summaryOpen?'核对我的租住要求':'补充具体条件'"><qian-requirements v-if="detailKey" :key="detailKey" embedded :single-key="detailKey" initial-view="wizard" @close="detailKey=null"></qian-requirements><qian-requirements v-else embedded initial-view="summary" @complete="deckComplete" @close="summaryOpen=false"></qian-requirements></section></div></template></section>`
};
})();
