/* A deterministic film demonstration plus an optional real pointer-driven trial.
 * Matches demo.html's cards/FAB progress/green multiselect/upward submit motion.
 * It never mutates demo.html, Vue components, movie playback, or downstream analysis.
 */
(() => {
  'use strict';
  window.QianleConcerns = { create(host, pauseMovie) {
    host.innerHTML=`
      <div class="interest-copy"><div class="eyebrow">01 / MAKE IT YOURS</div><h2>先说说，<br><em>你最在意什么？</em></h2><p>不必填一长串问卷。<br>左滑跳过，右滑关注，<br>再挑几个你想细看的费用项。</p><div class="interest-legends"><span><b>←</b>暂不关注</span><span>重点看<b>→</b></span></div></div>
      <div id="concernPhone" data-motion><div class="interest-screen">
        <div class="interest-status"><span>9:41</span><span>▮▮▮  ▰</span></div><div class="interest-island"></div>
        <div class="interest-appbar"><span>签了吗 · 我的关注点</span><small id="interestPage">01 / 04</small></div>
        <div class="interest-deck" id="interestDeck">
          <div class="interest-done" id="interestDone" data-completed="false"><div class="interest-done-icon">✓</div><h3>你的重点，记住了</h3><p id="interestDoneCopy">让每一条关注点<br>都成为合同审阅的依据。</p><small>专属提示词已准备就绪</small></div>
          <article class="interest-card interest-multi" id="interestMulti" data-motion><span class="interest-card-eyebrow">04 / 多选关注点</span><span class="interest-counter">已选 <b id="interestCount">0</b> / 4</span><h3>哪些费用想重点看？</h3><p>可以多选，签签逐项帮你核对。</p><div class="interest-options">${['物业费','水电费','燃气费','网络费'].map((label,i)=>`<button type="button" class="interest-option" aria-pressed="false" data-option="${i}"><span>✓</span>${label}<i class="interest-number"></i></button>`).join('')}</div><button type="button" class="interest-submit" id="interestSubmit" disabled>就选这些</button><span class="interest-multi-hint">选择后提交 · 卡片向上滑走</span></article>
          ${[
            ['押金什么时候退？','退还时间、扣款名目，<br>都想写清楚。','押金退还'],
            ['租期内会涨租吗？','固定租期与租金调整，<br>是否约定明确。','租金调整'],
            ['提前退租能转租吗？','沟通里答应的，<br>合同里也要找到。','提前退租']
          ].map((data,i)=>`<article class="interest-card" id="interestCard${i}" data-index="${i}" data-motion><span class="interest-card-eyebrow">0${i+1} / 我的关注点</span><span class="interest-stamp yes">重点看</span><span class="interest-stamp no">先跳过</span><h3>${data[0]}</h3><p>${data[1]}</p><em>${data[2]}</em><div class="interest-fabs"><span class="interest-fab nope">×</span><span class="interest-fab like">♥</span></div></article>`).join('')}
          <span class="interest-gesture" id="interestGesture"></span>
        </div>
        <div class="interest-bottom" id="interestBottom">左滑跳过 · 右滑重点看</div><div class="interest-home"></div>
        <button type="button" class="interest-reset" id="resetInterests" hidden>重新选择</button>
      </div></div>
      <aside class="interest-sidebar"><div class="interest-steps">${[0,1,2,3].map(()=>'<i></i>').join('')}</div><h3 id="interestGuideTitle">轻轻一划，说出重点。</h3><p id="interestGuideCopy">签约前的偏好选择，也可以轻松一点。</p><div class="interest-picked" id="interestPicked"></div><div class="interest-result" id="interestResult" data-motion><b>你的专属审阅重点，准备好了</b><small>将关注点转为定制提示词，<br>带入后续合同与录音核对。</small></div><button type="button" class="interest-try" id="tryInterests">暂停动画，亲手试试 ↗</button><p class="interest-try-note">试用仅演示选择手感，不影响后续预设分析。</p></aside>`;
    const $=id=>host.querySelector('#'+id),clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>x*x*(3-2*x),out=x=>1-(1-x)**3;
    const cards=[0,1,2].map(i=>$('interestCard'+i)),multi=$('interestMulti'),done=$('interestDone');
    const options=[...host.querySelectorAll('.interest-option')],stepEls=[...host.querySelectorAll('.interest-steps i')];
    const labels=['物业费','水电费','燃气费','网络费'];
    const skip=document.createElement('button'),approve=document.createElement('button');
    for(const [button,id,label,cls,text] of [[skip,'interestSkip','暂不关注','nope','×'],[approve,'interestApprove','重点关注','like','♥']]){
      button.id=id;button.type='button';button.className='interest-fab '+cls;button.setAttribute('aria-label',label);button.textContent=text;
    }
    const realFabs=document.createElement('div');realFabs.className='interest-fabs';realFabs.style.zIndex='35';realFabs.append(skip,approve);$('interestDeck').append(realFabs);
    let manual=false,step=0,selected=[],picked=[],animation=null,drag=null,completed=false,lastManual=0,optionBumps=new Map();
    const width=()=> $('interestDeck').clientWidth;
    const resetManual=()=>{step=0;selected=[];picked=[];animation=null;drag=null;completed=false;optionBumps.clear()};
    function finish(direction){
      if(step<3){if(direction>0)picked.push(['押金退还','租金调整','提前退租'][step]);step++}
      else completed=true;
    }
    function animate(direction){if(!manual||animation||completed)return;animation={start:performance.now(),direction,from:drag?.dx||0};drag=null}
    skip.addEventListener('click',()=>animate(-1));approve.addEventListener('click',()=>animate(1));
    options.forEach((button,i)=>button.addEventListener('click',()=>{
      if(!manual||step!==3||animation||completed)return;
      selected=selected.includes(i)?selected.filter(x=>x!==i):[...selected,i];optionBumps.set(i,performance.now());render(lastManual);
    }));
    $('interestSubmit').addEventListener('click',()=>{if(manual&&selected.length&&step===3)animate(0)});
    $('tryInterests').addEventListener('click',()=>{pauseMovie();manual=true;resetManual();$('resetInterests').hidden=false;render(lastManual)});
    $('resetInterests').addEventListener('click',()=>{if(manual){resetManual();render(lastManual)}});
    $('interestDeck').addEventListener('pointerdown',e=>{
      if(!manual||step>=3||animation||completed||e.target.closest('button')||(e.pointerType==='mouse'&&e.button!==0))return;
      drag={id:e.pointerId,start:e.clientX,dx:0};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();
    });
    $('interestDeck').addEventListener('pointermove',e=>{if(drag&&e.pointerId===drag.id){const scale=$('interestDeck').getBoundingClientRect().width/width();drag.dx=(e.clientX-drag.start)/scale;render(lastManual)}});
    const up=e=>{if(!drag||e.pointerId!==drag.id)return;const dx=drag.dx;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);if(e.type==='pointercancel'||Math.abs(dx)<width()*.33){drag=null;render(lastManual)}else animate(Math.sign(dx))};
    $('interestDeck').addEventListener('pointerup',up);$('interestDeck').addEventListener('pointercancel',up);
    const transform=(node,alpha,value,z)=>{node.style.opacity=clamp(alpha).toFixed(4);node.style.transform=value;if(z!=null)node.style.zIndex=z;node.style.pointerEvents=manual&&alpha>.5?'auto':'none'};
    function render(t){
      lastManual=t;const now=performance.now(),w=width();
      let active=0,dx=0,fly=0,upProgress=0,chosen=[],summary=false,activePicked=[];
      if(manual){
        active=step;chosen=selected.slice();summary=completed;activePicked=picked.slice();
        if(animation){const p=clamp((now-animation.start)/520),v=out(p);if(animation.direction===0)upProgress=v;else{dx=animation.from+(animation.direction*w*1.35-animation.from)*v;fly=v}
          if(p>=1){finish(animation.direction);animation=null;active=step;chosen=selected.slice();summary=completed;activePicked=picked.slice();dx=0;fly=0;upProgress=0}
        }else if(drag)dx=drag.dx;
      }else{
        const starts=[7.15,8.65,10.15],directions=[1,-1,1];active=starts.filter(at=>t>=at+1.12).length;
        if(active<3){const p=clamp((t-starts[active])/.88),v=smooth(p);dx=directions[active]*w*.72*v;fly=clamp((p-.69)/.31)}
        if(t>=8.27)activePicked.push('押金退还');if(t>=11.27)activePicked.push('提前退租');
        chosen=[12.0,12.4,12.8].reduce((arr,at,i)=>t>=at?[...arr,[0,1,3][i]]:arr,[]);
        upProgress=out(clamp((t-14.0)/.65));summary=t>=14.65;
      }
      host.classList.toggle('interest-phone-active',manual);host.style.pointerEvents='none';
      $('concernPhone').style.pointerEvents=manual?'auto':'none';$('tryInterests').style.pointerEvents='auto';
      const enter=out(clamp((t-6.05)/.6));$('concernPhone').style.opacity=enter.toFixed(4);$('concernPhone').style.transform=`translateY(${((1-enter)*65).toFixed(2)}px) scale(${(.96+.04*enter).toFixed(4)})`;
      cards.forEach((card,i)=>{
        if(i<active||summary){transform(card,0,`translateX(${w*1.35}px) rotate(22deg)`,10-i);return}
        const depth=i-active,ratio=clamp(Math.abs(dx)/(w*.42));
        if(depth===0)transform(card,1-fly,`translate(${dx.toFixed(2)}px,${(fly*18).toFixed(2)}px) rotate(${(dx*.065).toFixed(2)}deg)`,20);
        else transform(card,1,`translateY(${(-depth*7*(depth===1?1-ratio:1)).toFixed(2)}px) scale(${(1-depth*.035+(depth===1?.035*ratio:0)).toFixed(4)})`,20-depth);
        const fab=card.querySelector(dx>=0?'.like':'.nope'),other=card.querySelector(dx>=0?'.nope':'.like'),ease=depth===0?clamp(Math.abs(dx)/(w*.42*.55)):0;
        fab.style.transform=`translateX(${((dx>=0?-1:1)*w*.23*ease).toFixed(2)}px) scale(${(1+1.05*ease).toFixed(3)})`;other.style.transform='';
        card.querySelector('.yes').style.opacity=depth===0?clamp(dx/(w*.35)):0;card.querySelector('.no').style.opacity=depth===0?clamp(-dx/(w*.35)):0;
      });
      const multiDepth=Math.max(0,3-active);
      transform(multi,summary?0:1-upProgress,`translateY(${(-multiDepth*7-upProgress*430).toFixed(2)}px) rotate(${(-upProgress*4).toFixed(2)}deg) scale(${(1-multiDepth*.035).toFixed(4)})`,active>=3?20:16);
      const doneIn=summary?1:0;transform(done,doneIn,`scale(${summary?1:.93})`,summary?22:0);done.dataset.completed=String(summary);
      options.forEach((button,i)=>{
        const index=chosen.indexOf(i);button.setAttribute('aria-pressed',String(index>=0));button.querySelector('.interest-number').textContent=index>=0?index+1:'';
        const at=[12,12.4,12.8][[0,1,3].indexOf(i)];const elapsed=manual?(now-(optionBumps.get(i)??-9999))/1000:t-(at??-9999);
        const bounce=elapsed>0&&elapsed<.48?Math.sin(elapsed*Math.PI/.48)*Math.exp(-elapsed*3)*.12:0;
        button.style.transform=`scale(${(1+bounce).toFixed(4)},${(1-bounce*.5).toFixed(4)})`;button.disabled=!manual||active!==3||summary||!!animation;
      });
      $('interestCount').textContent=chosen.length;$('interestSubmit').disabled=!chosen.length||summary||!!animation;
      $('interestSubmit').style.transform=`scale(${(1-(upProgress>0&&upProgress<.2?.04:0)).toFixed(3)})`;
      realFabs.style.display=manual&&active<3&&!summary?'flex':'none';
      $('interestPage').textContent=summary?'完成 ✓':`0${Math.min(active+1,4)} / 04`;
      $('interestBottom').textContent=summary?'你的关注点 → 定制审阅重点':active===3?'多选关注 · 提交后上滑':'左滑跳过 · 右滑重点看';
      const text=summary?['你的重点，都记住了。','关注点汇成专属提示词，下一步带着它看合同。']:active===3?['再挑几项，一起关注。','费用项支持多选，点一下弹起来，提交后上滑进入下一步。']:['轻轻一划，说出重点。','左滑暂不关注，右滑重点看；选项随手势给你反馈。'];
      $('interestGuideTitle').textContent=text[0];$('interestGuideCopy').textContent=text[1];
      stepEls.forEach((el,i)=>el.classList.toggle('active',i<=active||summary));
      const tags=[...activePicked,...chosen.map(i=>labels[i])],key=tags.join('|');if($('interestPicked').dataset.key!==key){$('interestPicked').replaceChildren(...tags.map(label=>{const tag=document.createElement('span');tag.textContent='✓ '+label;return tag}));$('interestPicked').dataset.key=key}
      $('interestDoneCopy').textContent=`已整理 ${tags.length} 项关注点，\n让每一条都成为审阅的依据。`;
      const resultIn=manual?Number(summary):out(clamp((t-14.72)/.55));$('interestResult').style.opacity=resultIn.toFixed(3);$('interestResult').style.transform=`translateY(${((1-resultIn)*20).toFixed(2)}px) scale(${(.94+.06*resultIn).toFixed(4)})`;
      $('tryInterests').textContent=manual?'正在试用 · 点手机上的卡片':'暂停动画，亲手试试 ↗';
      const g=$('interestGesture');g.style.opacity=!manual&&active<3&&Math.abs(dx)>3&&fly<.9?.8:0;g.style.transform=`translateX(${(dx*.58-14).toFixed(2)}px)`;
    }
    return{render,reset(){manual=false;resetManual();$('resetInterests').hidden=true},state(){return{manual,step,selected:selected.slice(),completed}}};
  }};
})();
