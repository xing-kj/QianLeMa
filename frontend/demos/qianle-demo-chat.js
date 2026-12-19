/* 签了吗 · 34 秒产品动画。关注点手机幕增加六秒，后续镜头顺延。 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const root=$('composition'),movie=$('movie'),DURATION=34,W=1240,H=697.5;
  const clamp=n=>Math.max(0,Math.min(1,n)),progress=(t,a,d)=>clamp((t-a)/d);
  const cubic=x=>1-(1-x)**3,smooth=x=>x*x*(3-2*x);
  const spring=(t,d=5,w=8)=>t<=0?0:1-Math.exp(-d*t)*(Math.cos(w*t)+d/w*Math.sin(w*t));
  const band=$('headband'),mic=$('mic'),bandLength=band.getTotalLength(),micLength=mic.getTotalLength();
  band.style.strokeDasharray=bandLength;mic.style.strokeDasharray=micLength;
  const ranges=[['introScene',0,3.15,'签签登场'],['promiseScene',2.9,6.25,'沟通里的承诺'],['concernScene',6,10.2,'你关心的重点'],['uploadScene',9.9,14.15,'合同与录音一起核对'],['scanScene',13.9,17.3,'逐条寻找条款依据'],['reportScene',17.05,20.25,'专属审阅清单'],['compareScene',20,24.25,'录音原话 vs 合同小字'],['dark',24,29,'签之前，问一句签了吗']];
  const introNotes=[document.querySelector('.note-a'),document.querySelector('.note-b')];
  const waveGroups=['islandWave','sourceWave'].map(id=>{
    const box=$(id);for(let i=0;i<(id==='voiceBars'?16:9);i++)box.appendChild(document.createElement('i'));
    return [...box.children];
  });
  const concernUI=QianleConcerns.create($('concernScene'),()=>{playing=false;last=performance.now()});
  // Compact 390x396 WeChat window rendered at 2.4x (100 frames from 11.7s):
  // 合同是标准模板 → 58" 语音 → 补进合同 → 好的，我整理一下发你.
  const clip=$('promiseClip'),CLIP_START=2.9,CLIP_LEN=100/30;
  let clipForce=true;
  $('timeline').max=DURATION;
  // Preserve downstream authored timing: the longer phone scene occupies 6–16s.
  const storyTime=t=>t<=6?t:t<16?6+(t-6)*.4:t-6;
  // Reuse the same SVG geometry at the dock, rather than loading another mascot asset.
  const avatarSvg=$('mascot').querySelector('svg').cloneNode(true);
  avatarSvg.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
  avatarSvg.querySelector('circle').setAttribute('fill','#fff');
  avatarSvg.querySelectorAll('path[fill="#fff"]').forEach((n,i)=>{n.setAttribute('d',QianleMascotFX.eyePath('normal',i?14.5:-12.5));n.setAttribute('fill','#101513')});
  avatarSvg.querySelectorAll('path').forEach(n=>{n.style.strokeDasharray='none';n.style.strokeDashoffset='0'});
  $('islandAvatar').appendChild(avatarSvg);
  const poses=[
    [0,845,348,.12,0,0],[.8,845,348,1.04,-5,1],[2.6,845,348,1.03,4,1],
    [3.45,986,401,.78,-8,1],[5.85,986,401,.78,6,1],
    [6.8,254,500,.63,7,1],[9.25,254,500,.63,-4,1],
    [10.4,400,617,.27,0,1],[10.85,400,617,.27,0,0],[13.25,400,617,.27,0,0],
    [14.05,198,222,.59,-6,1],[16.8,198,222,.59,5,1],
    [17.6,244,293,.69,-5,1],[19.65,244,293,.69,4,1],
    [20.45,1080,536,.49,-8,1],[23.65,1080,536,.49,4,1],
    [24.35,1120,730,.25,0,0],[25.7,620,347,.24,0,0],[26.3,620,347,.72,-4,1],[28,620,347,.72,2,1]
  ];
  let time=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,last=performance.now(),frameId=0;
  // 鼠标眼神跟随仅预览开启；自动化渲染（webdriver）与“减少动态”下自动关闭，保证逐帧确定性。
  const POINTER_FOLLOW=!matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.webdriver;
  function pose(t){let i=0;while(i<poses.length-1&&poses[i+1][0]<t)i++;const a=poses[i],b=poses[Math.min(i+1,poses.length-1)],p=a===b?1:smooth(progress(t,a[0],b[0]-a[0]));return a.map((v,j)=>j===0?t:v+(b[j]-v)*p)}
  function motion(node,opacity,transform='none'){if(!node)throw new Error('Missing motion node');node.style.opacity=clamp(opacity).toFixed(4);node.style.transform=transform}
  const wave=(t,start,dur=0.6)=>cubic(progress(t,start,dur));
  function appear(node,t,start,{x=0,y=24,scale=.94,rotate=0,damping=5,frequency=8}={}){
    const p=spring(Math.max(0,t-start),damping,frequency),alpha=wave(t,start,.2);
    motion(node,alpha,`translate(${((1-p)*x).toFixed(3)}px,${((1-p)*y).toFixed(3)}px) rotate(${((1-p)*rotate).toFixed(3)}deg) scale(${(scale+(1-scale)*p).toFixed(5)})`);
    return p;
  }
  function designCenter(node){const a=node.getBoundingClientRect(),b=root.getBoundingClientRect(),s=b.width/W;return{x:(a.left+a.width/2-b.left)/s,y:(a.top+a.height/2-b.top)/s}}
  function render(movieTime){
    const t=storyTime(movieTime);
    root.style.transform=`scale(${movie.clientWidth/W})`;
    root.classList.toggle('ending',t>=24.25);
    for(const [id,a,b] of ranges){const alpha=Math.min(wave(t,a,.28),1-smooth(progress(t,b-.28,.28)));$(id).style.opacity=alpha.toFixed(4);$(id).style.visibility=alpha>.001?'visible':'hidden';$(id).style.pointerEvents='none'}
    // Intro: small anticipatory dip, then the mascot rises into a breathing orbit.
    const introIn=cubic(progress(t,.12,.7));document.querySelector('.intro-copy').style.opacity=introIn;
    document.querySelector('.intro-copy').style.transform=`translateY(${((1-introIn)*20).toFixed(2)}px)`;
    document.querySelector('.intro-lines').style.transform=`scale(${(.92+.08*introIn+.006*Math.sin(t*1.4)).toFixed(4)})`;
    introNotes.forEach((n,i)=>motion(n,wave(t,1.15+i*.22,.6),`translateY(${(Math.sin(t*1.8+i)*4+(1-wave(t,1.15+i*.22,.6))*20).toFixed(2)}px) rotate(${i?8:-9}deg)`));
    // Chat promises: the real conversation replaces the old two-bubble mock.
    appear($('promiseA'),t,3.00,{x:-170,y:0,scale:1});
    appear($('promiseB'),t,3.16,{x:170,y:0,scale:1});
    appear($('chatWindow'),t,2.96,{y:36,scale:.97});
    appear($('promiseNote'),t,5.05,{y:15,scale:.94});
    // Keep the clip locked to the movie clock: play only while the scene is on,
    // correct drift instead of seeking every frame.
    const clipLen=clip.duration||CLIP_LEN;
    const clipT=movieTime-CLIP_START,clipOn=clipT>=0&&clipT<clipLen;
    if(clipOn&&playing){if(clip.paused)clip.play().catch(()=>{})}else if(!clip.paused)clip.pause();
    if(clipOn){const goal=Math.min(clipLen-.001,clipT);if(!clip.seeking&&(clipForce||Math.abs(clip.currentTime-goal)>.18)){clip.currentTime=goal;clipForce=false}}
    concernUI.render(movieTime);
    // Phone slides into frame; attachment chips complete before the progress bar.
    const phoneP=cubic(progress(t,10.04,.95));$('phone').style.transform=`translateY(${((1-phoneP)*460).toFixed(3)}px)`;
    [['docToken','docZone',10.65,-1],['audioToken','audioZone',10.94,1]].forEach(([id,slot,at,dir])=>{
      const p=spring(Math.max(0,t-at),6,9);motion($(id),wave(t,at,.19),`translate(${((1-p)*dir*180).toFixed(2)}px,${((1-p)*-85).toFixed(2)}px) rotate(${((1-p)*dir*9).toFixed(2)}deg) scale(${(.75+.25*p).toFixed(4)})`);
      $(slot).style.borderColor=t>at+.5?'#86cfa6':'#c4d6ca';$(slot).style.background=t>at+.5?'#eef9f2':'#fcfefd';
      $(slot).querySelector('.slot-hint').style.opacity=(1-wave(t,at,.2)).toFixed(4);
    });
    const done=cubic(progress(t,11.3,1.7));$('progressFill').style.width=(done*100).toFixed(2)+'%';$('progressLabel').textContent=Math.round(done*100)+'%';
    $('progressText').textContent=t<11.8?'正在提取合同文字与录音内容':t<12.5?'按你的关注点比对条款':'已完成初步核对 · 整理审阅结果';
    const islandP=spring(Math.max(0,t-11.35),5.8,8);motion($('island'),wave(t,11.35,.22),`translateY(${((1-islandP)*40).toFixed(2)}px) scale(${(.9+.1*islandP).toFixed(4)})`);
    // The contract is readable; scanning reveals statuses in document order.
    appear($('contractSheet'),t,14.15,{x:0,y:30,scale:.91});
    appear($('scanSource'),t,14.38,{x:-35,y:12,scale:.95});
    $('sourceLink').style.opacity=wave(t,14.8,.35).toFixed(4);
    const scan=cubic(progress(t,14.55,1.85));motion($('scanBeam'),(t>14.55&&t<16.6)?Math.min(wave(t,14.55,.2),1-progress(t,16.35,.25)):0,`translateY(${(scan*330).toFixed(3)}px)`);
    [1,2,3].forEach(i=>{
      const alpha=wave(t,14.78+(i-1)*.46,.34),clause=$('clause'+i);
      clause.style.background=i===1?`rgba(12,167,90,${(.06*alpha).toFixed(3)})`:`rgba(239,180,56,${(.07*alpha).toFixed(3)})`;
      clause.querySelector('.risk-tag').style.opacity=alpha.toFixed(4);
      clause.querySelector('.risk-tag').style.transform=`scale(${(.8+.2*spring(Math.max(0,t-14.78-(i-1)*.46),6,9)).toFixed(4)})`;
      clause.querySelector('.clause-copy').style.opacity=(.38+.62*alpha).toFixed(3);
    });
    // One concise, personalized checklist instead of a wall of AI text.
    appear($('reportCard'),t,17.36,{x:0,y:65,scale:.84,damping:5.5,frequency:7.5});
    [1,2,3].forEach(i=>appear($('reportLine'+i),t,17.7+(i-1)*.2,{x:-27,y:0,scale:1,damping:6,frequency:8}));
    appear($('reportButton'),t,18.6,{y:18,scale:.94});
    motion($('reportSpark'),wave(t,18.4,.4),`translateY(${(Math.sin(t*2)*4).toFixed(2)}px) rotate(${(12+Math.sin(t*1.5)*5).toFixed(2)}deg)`);
    // Highlight spoken/written mismatch without declaring a binding legal verdict.
    appear($('audioProof'),t,20.34,{x:-130,y:25,scale:.96});
    appear($('contractProof'),t,20.62,{x:130,y:25,scale:.96});
    motion($('proofConnector'),wave(t,21,.4),`scaleX(${wave(t,21,.5).toFixed(4)})`);
    appear($('versus'),t,21.05,{y:0,scale:.2,damping:6,frequency:10});
    const note=spring(Math.max(0,t-21.55),6,9),shake=t>22.0&&t<22.32?Math.sin((t-22)*47)*2:0;
    motion($('compareCaption'),wave(t,21.55,.3),`translateX(calc(-50% + ${shake.toFixed(2)}px)) scale(${(.9+.1*note).toFixed(4)})`);
    // End card: emblem reveals itself, then contracts while the living mascot takes its place.
    const emblem=spring(Math.max(0,t-24.5),5,7),fade=1-smooth(progress(t,25.46,.35));
    motion($('brandIcon'),wave(t,24.5,.25)*fade,`scale(${((.42+.58*emblem)*(.35+.65*fade)).toFixed(4)}) rotate(${((1-emblem)*-8).toFixed(2)}deg)`);
    appear($('endLeft'),t,25.38,{x:-120,y:0,scale:1,damping:6,frequency:8});
    appear($('endRight'),t,25.7,{x:120,y:0,scale:1,damping:6,frequency:8});
    appear($('endSub'),t,26.25,{y:13,scale:1});
    // Shared avatar stays at top z layer, using measured dock/slot locations.
    const p=pose(t),entry=spring(Math.max(0,t),6,8),float=Math.sin(t*2)*4*p[3],tilt=p[4]+Math.sin(t*2.3)*1.8;
    let x=p[1],y=p[2]+float,s=p[3]*(t<.8?entry:1),o=p[5],dockBlend=0;
    // Keep the global guide below the phone scene's gesture legend.
    if(movieTime>=6&&movieTime<=16){const blend=smooth(progress(movieTime,6,.65))*(1-smooth(progress(movieTime,15.7,.3)));x+=(373-x)*blend;y+=(607+float-y)*blend;s+=(.46-s)*blend}
    if(t>10.1&&t<14.1){dockBlend=smooth(progress(t,10.1,.6))*(1-smooth(progress(t,13.3,.7)));const target=designCenter($('islandAvatar'));x+=(target.x-x)*dockBlend;y+=(target.y-y)*dockBlend;s+=(.25-s)*dockBlend;const avatarOpacity=smooth(progress(t,10.55,.3))*(1-smooth(progress(t,13.2,.35)));$('islandAvatar').style.opacity=avatarOpacity.toFixed(4)}else $('islandAvatar').style.opacity=t>14.1?'0':'1';
    if(t>=25.4){const target=designCenter($('endSlot')),settle=smooth(progress(t,25.4,.8));x+=(target.x-x)*settle;y+=(target.y-y)*settle}
    // Gaze targets: weighted blend of nearby scene anchors, then relative to the mascot.
    const gazeTargets={3:'chatWindow',4.6:'chatWindow',6:'chatWindow',8:'interestDeck',9.9:'interestDeck',11:'island',13.8:'island',15:'contractSheet',16.9:'contractSheet',18:'reportCard',20:'reportCard',21:'audioProof',22:'contractProof',23.6:'contractProof'};
    let gx=0,gy=0,gw=0;
    for(const at in gazeTargets){
      const k=Math.max(0,1-Math.abs(t-Number(at))/1.6);
      if(k>0){const c=designCenter($(gazeTargets[at]));gx+=c.x*k;gy+=c.y*k;gw+=k}
    }
    const cx=gw>0?(gx/gw-x):0,cy=gw>0?(gy/gw-y):0;
    motion($('mascot'),o,QianleMascotFX.update(t,{x,y,s,tilt,dock:dockBlend,gaze:[cx,cy],gazeAmp:.12,pointer:POINTER_FOLLOW}));
    const white=(t>=10&&t<13.75)||t>=24.5;$('face').setAttribute('fill',white?'#fff':'#101513');$('eyeL').setAttribute('fill',white?'#101513':'#fff');$('eyeR').setAttribute('fill',white?'#101513':'#fff');
    const bandDraw=cubic(progress(t,.73,1.1));band.style.strokeDashoffset=(bandLength*(1-bandDraw)).toFixed(2);$('cupL').style.opacity=$('cupR').style.opacity=smooth(progress(t,1.24,.3)).toFixed(4);const micDraw=cubic(progress(t,1.45,.65));mic.style.strokeDashoffset=micLength*(1-micDraw);$('micBall').style.opacity=progress(t,1.9,.18).toFixed(4);
    waveGroups.forEach((bars,g)=>bars.forEach((bar,i)=>{bar.style.height=(5+Math.abs(Math.sin(t*(g===1?8:5.8)+i*.78))*(g===1?21:14)).toFixed(2)+'px'}));
    $('timecode').textContent=`00:${String(Math.floor(movieTime)).padStart(2,'0')} / 00:34`;
    $('timeline').value=movieTime;
    const current=ranges.filter(([,a,b])=>t>=a&&t<b).at(-1);$('sceneName').textContent=current?current[3]:'签之前，问一句签了吗';
  }
  function tick(now){if(playing){time=Math.min(DURATION,time+(now-last)/1000);if(time>=DURATION)playing=false}last=now;render(time);$('playBtn').textContent=playing?'❚❚ 暂停':'▶ 继续';frameId=requestAnimationFrame(tick)}
  function seek(value){concernUI.reset();clipForce=true;time=Math.max(0,Math.min(DURATION,Number(value)||0));last=performance.now();playing=false;render(time);$('playBtn').textContent='▶ 继续'}
  function replay(){concernUI.reset();clipForce=true;time=0;last=performance.now();playing=true;render(time)}
  const api={seek,replay,pause(){playing=false;last=performance.now()},play(){if(time>=DURATION){concernUI.reset();time=0}playing=true;last=performance.now()},state(){const t=storyTime(time),active=ranges.filter(([,a,b])=>t>=a&&t<b).at(-1);return{time,playing,duration:DURATION,scene:active?.[3]??'签之前，问一句签了吗',interests:concernUI.state()}}};
  window.QianleMovie=api;
  $('playBtn').addEventListener('click',()=>playing?api.pause():api.play());$('replayBtn').addEventListener('click',replay);
  $('timeline').addEventListener('input',event=>seek(event.target.value));
  window.addEventListener('keydown',event=>{if(event.target.matches('input,textarea'))return;if(event.code==='Space'){event.preventDefault();playing?api.pause():api.play()}else if(event.key==='ArrowRight'){event.preventDefault();seek(time+1/30)}else if(event.key==='ArrowLeft'){event.preventDefault();seek(time-1/30)}else if(event.key.toLowerCase()==='r')replay()});
  document.addEventListener('visibilitychange',()=>{last=performance.now()});
  render(0);frameId=requestAnimationFrame(tick);
})();
