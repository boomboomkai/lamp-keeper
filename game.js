(() => {
'use strict';
const debug = window.LK_DEBUG || /[?&]debug=1(?:&|$)/.test(window.location?.search || '');
const canvas = document.getElementById('game'), c = canvas?.getContext('2d');
let shakeEnabled = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, muted=false;
let s, held, buffer, invincible, seed;
const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const clampX = (x,r) => Math.max(r,Math.min(1280-r,x));
function reset(mode='fight'){
  seed = (window.LK_SEED ?? Math.floor(Math.random()*4294967296))>>>0;
  held={}; buffer={}; invincible=false;
  s={mode,time:0,ticks:0,shake:0,stop:0,slow:0,hazards:[],
    hero:{x:260,y:590,dir:1,hp:100,trail:100,stamina:100,flasks:3,vy:0,
      land:0,roll:0,cool:0,attack:0,combo:0,chain:0,heal:0,hurt:0,flash:0,
      immune:0,moving:false,power:false},
    boss:{x:970,y:590,dir:-1,hp:900,trail:900,phase:1,action:'idle',kind:'',
      timer:75,duration:75,flash:0,targets:[],moving:false,last:'',second:false}};
  clearFX();
}
const keys={KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',
  KeyW:'jump',ArrowUp:'jump',Space:'jump',KeyJ:'attack',KeyZ:'attack',
  KeyK:'roll',KeyX:'roll',ShiftLeft:'roll',ShiftRight:'roll',KeyL:'heal',KeyC:'heal',
  Enter:'start',Escape:'pause',KeyP:'pause',KeyM:'mute'};
function press(name,down=true){
  name=keys[name]||keys['Key'+name.toUpperCase()]||name;
  if(!down){held[name]=false; return}
  if(held[name]) return;
  held[name]=true;
  if(name==='start'){
    if(s.mode==='paused') s.mode='fight'; else if(s.mode!=='fight') reset();
  }
  else if(name==='mute') muted=!muted;
  else if(name==='shake') shakeEnabled=!shakeEnabled;
  else if(name==='pause' && ['paused','fight'].includes(s.mode)){
    s.mode=s.mode==='paused'?'fight':'paused'; held={}; buffer={};
  } else if(s.mode==='fight') buffer[name]=8;
}
function impact(frames,strength){
  s.stop=Math.max(s.stop,frames); s.shake=Math.max(s.shake,strength);
}
function hurt(damage,unrollable=false){
  const h=s.hero;
  if(h.immune || invincible) return;
  if(h.roll && !unrollable){
    if(h.roll>=16 && !h.perfect){
      h.power=h.perfect=true; s.slow=30; burst(h.x,h.y-85,'heal'); sound('heal');
    }
    return;
  }
  h.hp=Math.max(0,h.hp-damage); h.flash=9; h.hurt=17; h.immune=45;
  h.heal=h.attack=h.roll=h.chain=0;
  impact(6,10); sound('hurt'); burst(h.x,h.y-85,'hit');
  if(!h.hp) s.mode='lose';
}
function player(){
  const {hero:h,boss:b}=s;
  for(const k of ['cool','hurt','immune','land','chain','flash','attack','roll'])
    if(h[k]) h[k]--;
  if(!h.roll) h.stamina=Math.min(100,h.stamina+.36);
  const move=Number(!!held.right)-Number(!!held.left);
  h.moving=false;
  if(h.heal && !--h.heal){
    h.hp=Math.min(100,h.hp+35); h.flasks--; sound('heal'); burst(h.x,h.y-75,'heal');
  }
  if(!h.hurt && !h.heal && !h.roll){
    if(buffer.roll && !h.cool && h.stamina>=30 && h.attack<=18){
      buffer.roll=0; h.attack=0; h.roll=26; h.cool=38; h.stamina-=30;
      h.dir=move||h.dir; h.perfect=false; sound('roll');
    }else if(!h.attack){
      if(move) h.dir=move;
      if(buffer.jump && h.y===590){h.vy=-17; buffer.jump=0; burst(h.x,590,'dust')}
      if(buffer.heal && h.flasks && h.hp<100 && !h.vy){
        h.heal=42; buffer.heal=0;
      }else if(buffer.attack || held.attack){
        buffer.attack=0; h.combo=h.chain?h.combo%3+1:1; h.chain=65;
        h.attack=h.combo===3?46:40; h.dir=Math.sign(b.x-h.x)||h.dir; sound('swing');
      }else {h.x+=move*6.6; h.moving=!!move}
    }
  }
  if(h.roll) h.x+=h.dir*9;
  if(h.roll && h.y===590 && !(h.roll%4)) burst(h.x,590,'water');
  h.x=clampX(h.x,46);
  h.y+=h.vy; h.vy+=.72;
  if(h.y>=590){
    if(h.vy>2){h.land=8;burst(h.x,590,'water')}
    h.y=590; h.vy=0;
  }
  const reach=(b.x-h.x)*h.dir;
  if(h.attack===24 && reach>=-75 && reach<=230){
    b.hp=Math.max(0,b.hp-(h.combo===3?30:18)*(h.power?2:1));
    h.power=false; b.flash=7; impact(h.combo===3?6:3,h.combo===3?9:4);
    burst(h.x+h.dir*Math.min(145,reach),h.y-100,'hit'); sound('hit');
    if(!b.hp){s.mode='win';s.hazards=[];b.flash=0;sound('win')}
  }
  for(const k in buffer) if(buffer[k]) buffer[k]--;
}
function enemy(){
  const {hero:h,boss:b}=s, fast=b.phase===2, speed=fast?1.2:1;
  const face=()=>b.dir=Math.sign(h.x-b.x)||b.dir;
  function enter(action,n){b.action=action; b.duration=b.timer=Math.round(n/speed)}
  function recover(){enter('recover',78); b.second=false}
  function wind(kind){
    b.kind=b.last=kind; face(); enter('wind',kind==='smash'?45:60);
    if(kind==='debris') b.targets=[-1,0,1].map(i=>clampX(clampX(h.x,205)+i*165,40));
  }
  b.moving=false;
  if(b.flash) b.flash--;
  if(!fast && b.hp<=450){
    b.phase=2; b.second=false; s.hazards=[]; enter('roar',70); sound('smash'); s.shake=8; return;
  }
  b.timer--;
  if(b.action==='idle'){
    face();
    if(Math.abs(b.x-h.x)>180){b.x=clampX(b.x+b.dir*2.7*speed,110); b.moving=true}
    if(!b.timer){
      const options=['smash','charge','debris',...(fast?['tide']:[])].filter(k=>k!==b.last);
      wind(options[Math.floor(random()*options.length)]);
    }
  }else if(b.action==='charge'){
    b.x=clampX(b.x+b.dir*16*speed,110);
    if(Math.abs(h.x-b.x)<104 && h.y>440 && !b.connected){hurt(25); b.connected=true}
    if(b.x===110 || b.x===1170 || !b.timer) recover();
  }else if(!b.timer){
    if(b.action==='recover' && b.second) wind('smash');
    else if(b.action==='recover'||b.action==='roar') enter('idle',45+random()*28);
    else if(b.action==='wind'){
      sound('smash');
      if(b.kind==='charge'){enter('charge',75);b.connected=false;return}
      if(b.kind==='debris'){
        for(const x of b.targets) s.hazards.push({kind:'rock',x,y:0,vx:0,vy:20*speed});
      }else{
        impact(4,12);
        if(b.kind==='smash'){
          const dx=(h.x-b.x)*b.dir;
          if(dx>=-30 && dx<=300) hurt(26);
          burst(b.x+b.dir*150,590,'water');
        }
        s.hazards.push({kind:b.kind==='tide'?'tide':'wave',x:b.x,y:590,vx:b.dir*11*speed,vy:0});
      }
      if(fast && b.kind==='smash' && !b.second){b.second=true;enter('recover',34)}
      else recover();
    }
  }
}
function projectiles(){
  const h=s.hero;
  s.hazards=s.hazards.filter(p=>{
    p.x+=p.vx; p.y+=p.vy;
    const rock=p.kind==='rock', tide=p.kind==='tide';
    if(Math.abs(p.x-h.x)<(rock?60:39) && (rock?p.y>=h.y-135 && p.y<=h.y+30:h.y>590-(tide?90:48))){
      hurt(tide?28:18,tide); return false;
    }
    if(rock && p.y>=590){burst(p.x,590,'water'); return false}
    return p.x>-50 && p.x<1330;
  });
}
function tick(){
  if(s.mode!=='fight') return;
  s.time=++s.ticks/60;
  if(s.stop){s.stop--;return}
  if(s.slow && --s.slow%2) return;
  s.shake=Math.max(0,s.shake-1);
  player();
  if(s.mode==='fight') enemy();
  if(s.mode==='fight') projectiles();
  if(s.mode!=='fight'){
    s.shake=s.slow=s.stop=0;
    s.hazards=[];
    Object.assign(s.hero,{attack:0,roll:0,flash:0,moving:false,y:590,vy:0});
    Object.assign(s.boss,{action:'idle',flash:0,moving:false});
  }
  for(const a of [s.hero,s.boss]) a.trail+=(a.hp-a.trail)*.045;
}


;
const {ui,setupUI,unlockAudio,sound}=(()=>{
  const gold='#e4bb76',ivory='#fff2cf',dark='#071624ed'
  const pointers=new Map()
  let touch=false,hover='',audio,master,beat=-1,noise
  const actions=[
    ['left',84,623,116,116,'左'],['right',218,623,116,116,'右'],
    ['jump',1196,478,118,118,'跳'],['attack',1196,623,128,128,'斬'],
    ['roll',1056,623,116,116,'滾'],['heal',1056,478,106,106,'藥']
  ]
  // 勝負分出後先讓倒下的動畫演完，再蓋上結算畫面。
  let uiTime=0
  function ending(){
    if(s.mode!=='win'&&s.mode!=='lose')return false
    s.endAt??=uiTime
    return uiTime-s.endAt<(s.mode==='win'?2:1.2)
  }
  function buttons(){
    const playing=s.mode==='fight'
    const list=[['shake',954,48,166,54,'畫面震動 '+(shakeEnabled?'開':'關')],
      ['mute',1110,48,128,54,'音效 '+(muted?'關':'開')]]
    if(playing){
      list.push(['pause',1221,48,78,54,'暫停'])
      if(touch)list.push(...actions)
    }else if(!ending()){
      const paused=s.mode==='paused'
      list.push([paused?'pause':'start',640,415,290,74,paused?'繼續戰鬥':s.mode==='title'?'開始守燈':'再次挑戰'])
    }
    return list
  }
  function target(e){
    const r=canvas.getBoundingClientRect()
    const x=(e.clientX-r.left)*1280/r.width,y=(e.clientY-r.top)*720/r.height
    return buttons().find(([,a,b,w,h])=>Math.abs(x-a)<=w/2&&Math.abs(y-b)<=h/2)?.[0]
  }
  function setupUI(){
    touch=matchMedia('(pointer:coarse)').matches
    window.addEventListener('keydown',()=>touch=false)
    canvas.addEventListener('pointermove',e=>{
      hover=target(e)
      canvas.style.cursor=hover?'pointer':'default'
    })
    canvas.addEventListener('pointerdown',e=>{
      e.preventDefault()
      unlockAudio()
      if(e.pointerType==='touch')touch=true
      const key=target(e)
      if(!key)return
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId,key)
      press(key,true)
    })
    const release=e=>{
      unlockAudio()
      const key=pointers.get(e.pointerId)
      pointers.delete(e.pointerId)
      hover=''
      if(key&&![...pointers.values()].includes(key))press(key,false)
    }
    for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,release)
    window.addEventListener('blur',()=>pointers.clear())
  }
  function text(str,x,y,size,col=ivory,heading=false,align='center'){
    c.font=size+'px '+(heading?'Heading':'Body')+',sans-serif'
    c.textAlign=align
    c.textBaseline='middle'
    c.fillStyle=col
    c.fillText(str,x,y)
  }
  function box(x,y,w,h,fill,edge=gold,cut=9){
    c.beginPath()
    c.moveTo(x+cut,y)
    for(const [a,b] of [[w-cut,0],[w,cut],[w,h-cut],[w-cut,h],[cut,h],[0,h-cut],[0,cut]])c.lineTo(x+a,y+b)
    c.closePath()
    c.fillStyle=fill
    c.fill()
    c.strokeStyle=edge
    c.lineWidth=1.5
    c.stroke()
  }
  function panel(x,y,w,h){
    box(x,y,w,h,dark,'#997443',13)
    for(const a of [x+13,x+w-13])for(const b of [y+13,y+h-13]){
      c.fillStyle=gold
      c.beginPath()
      c.arc(a,b,2.5,0,Math.PI*2)
      c.fill()
      c.fillStyle='#80633e'
      c.fillRect(a-2,b,4,1)
    }
  }
  function bar(x,y,w,h,v,trail,max,col){
    box(x,y,w,h,'#020911','#896d4d',3)
    for(const [value,color] of [[trail,ivory],[v,col]]){
      c.fillStyle=color
      c.fillRect(x+2,y+2,(w-4)*Math.max(0,Math.min(1,value/max)),h-4)
    }
    c.fillStyle='#ffffff40'
    c.fillRect(x+2,y+2,(w-4)*v/max,2)
  }
  function lantern(x,y){
    c.save()
    c.translate(x,y)
    c.strokeStyle=gold
    c.lineWidth=3
    c.beginPath()
    c.arc(0,-21,8,Math.PI,Math.PI*2)
    c.stroke()
    box(-16,-17,32,37,'#b45a21',gold,6)
    box(-8,-15,16,33,'#ffdd77',ivory,5)
    c.fillStyle=gold
    for(const a of [-22,22])c.fillRect(-18,a,36,4)
    c.restore()
  }
  function hud(){
    const h=s.hero,b=s.boss
    panel(24,22,400,121)
    lantern(68,79)
    text('燈守 小燭',108,49,23,ivory,true,'left')
    text(h.hp+' ／ 100',397,49,19,ivory,false,'right')
    bar(108,67,290,18,h.hp,h.trail,100,'#cb513d')
    bar(108,91,290,10,h.stamina,h.stamina,100,'#4db8a6')
    for(let i=0;i<3;i++){
      const x=110+i*25
      box(x,111,15,17,i<h.flasks?'#f09d38':'#162530',gold,4)
      c.fillStyle=gold
      c.fillRect(x+4,107,7,4)
    }
    text(h.heal?'回復中':h.power?'完美閃避・下擊加倍':'回復藥',190,119,18,gold,false,'left')
    panel(299,615,682,82)
    text('鏽潮船長・錨骸',640,641,26,ivory,true)
    text(b.phase===2?'狂潮':'初潮',332,641,18,gold,false,'left')
    text(b.hp+' ／ 900',947,641,18,ivory,false,'right')
    bar(330,663,620,17,b.hp,b.trail,900,b.phase===2?'#e35329':'#bb5337')
    if(b.action==='roar'||b.action==='wind'){
      box(486,85,308,49,dark,gold)
      text(b.action==='roar'?'鏽潮暴湧':({smash:'重錨落下',charge:'船長衝鋒',debris:'落石來襲',tide:'潮浪來襲・跳躍'})[b.kind],640,110,24,gold,true)
    }
  }
  function ui(t){
    uiTime=t
    c.save()
    if(s.mode==='fight'||ending())hud()
    else{
      const title=s.mode==='title',win=s.mode==='win',pause=s.mode==='paused'
      const fade=c.createLinearGradient(0,0,0,720)
      fade.addColorStop(0,'#03122268')
      fade.addColorStop(.35,'#031222c9')
      fade.addColorStop(.7,'#03122240')
      fade.addColorStop(1,'#031222da')
      c.fillStyle=fade
      c.fillRect(0,0,1280,720)
      lantern(640,111)
      c.fillStyle=gold
      for(const x of [442,682])c.fillRect(x,111,156,2)
      const name=title?'燈守與鏽潮':pause?'戰鬥暫停':win?'長燈未熄':'燈火已熄'
      text(name,640,235,106,'#081421',true)
      text(name,640,229,106,ivory,true)
      const detail=title?'擊敗鏽潮船長，守住碼頭最後一盞燈。':win?'耗時 '+s.time.toFixed(1)+' 秒　剩餘生命 '+s.hero.hp:pause?'潮浪無法翻滾閃避，請跳躍越過。':'再點起一盞燈，迎戰鏽潮。'
      text(detail,640,322,27,gold)
      if(title||pause){
        panel(112,604,1056,104)
        if(touch){
          text('左、右移動　　跳躍越浪　　連按斬擊三次　　翻滾閃避　　喝藥回復',640,637,25)
          text('在命中前一刻翻滾，下次攻擊傷害加倍。',640,677,23,gold)
        }else{
          text('移動  A／D 或 ←／→　　跳躍  W／↑／空白鍵　　連斬  J／Z　　翻滾  K／X／Shift',640,637,23)
          text('喝藥  L／C　　 暫停  P／Esc　　 靜音  M　　 開始或重來  Enter',640,677,22,gold)
        }
      }
    }
    for(const [key,x,y,w,h,label] of buttons()){
      const active=hover===key||[...pointers.values()].includes(key),big=w>240
      const pad=h>90
      if(pad)c.globalAlpha=active?.95:.69
      box(x-w/2,y-h/2,w,h,active?'#f8d38d':big?'#dda956':dark,active||big?ivory:'#bc955d',pad?26:12)
      if(big)box(x-w/2+6,y-h/2+6,w-12,h-12,'transparent','#77491e',8)
      text(label,x,y,pad?38:big?32:21,active||big?'#091c29':ivory,big||pad)
      c.globalAlpha=1
    }
    c.restore()
    if(!audio)return
    const now=audio.currentTime
    master.gain.setTargetAtTime(muted?0:s.mode==='paused'?.15:.72,now,.025)
    const tick=Math.floor(s.time*1.6)
    if(s.mode==='fight'&&tick!==beat){
      beat=tick
      if(!(tick%2))tone(100,36,.5,.38)
      else if(s.boss.phase===2)tone(150,50,.21,.25)
      if(s.boss.phase===2)tone(73,73,.58,.08,'triangle')
    }
  }
  function unlockAudio(){
    if(typeof window==='undefined')return
    const AC=window.AudioContext||window.webkitAudioContext
    if(!AC)return
    if(audio){if(audio.state==='suspended')audio.resume();return}
    audio=new AC()
    master=audio.createGain()
    master.gain.value=muted?0:.72
    const limiter=audio.createDynamicsCompressor()
    limiter.threshold.value=-9
    limiter.ratio.value=20
    limiter.attack.value=.002
    limiter.knee.value=2
    master.connect(limiter).connect(audio.destination)
    noise=audio.createBuffer(1,audio.sampleRate*4,audio.sampleRate)
    const data=noise.getChannelData(0)
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    for(const [freq,level] of [[3700,.054],[245,.23],[55,.085]]){
      const wave=freq===55?audio.createOscillator():audio.createBufferSource()
      if(freq===55)wave.frequency.value=freq
      else{wave.buffer=noise;wave.loop=true}
      const filter=audio.createBiquadFilter(),gain=audio.createGain()
      filter.frequency.value=freq
      gain.gain.value=level
      wave.connect(filter).connect(gain).connect(master)
      wave.start()
      if(freq===245){
        const lfo=audio.createOscillator(),depth=audio.createGain()
        lfo.frequency.value=.13
        depth.gain.value=115
        lfo.connect(depth).connect(filter.frequency)
        lfo.start()
      }
    }
  }
  function tone(a,b,d,v,type='sine',delay=0){
    const start=audio.currentTime+delay,g=audio.createGain()
    let node
    if(type==='noise'){
      node=audio.createBufferSource()
      node.buffer=noise
      const filter=audio.createBiquadFilter()
      filter.frequency.setValueAtTime(a,start)
      filter.frequency.exponentialRampToValueAtTime(b,start+d)
      node.connect(filter).connect(g)
    }else{
      node=audio.createOscillator()
      node.type=type
      node.frequency.setValueAtTime(a,start)
      node.frequency.exponentialRampToValueAtTime(b,start+d)
      node.connect(g)
    }
    g.gain.setValueAtTime(.001,start)
    g.gain.exponentialRampToValueAtTime(v,start+.012)
    g.gain.exponentialRampToValueAtTime(.001,start+d)
    g.connect(master)
    node.start(start)
    node.stop(start+d)
  }
  const cues={
    swing:[[5000,460,.22,.34,'noise']],roll:[[1200,100,.32,.34,'noise']],
    hit:[[320,48,.16,.45,'triangle'],[7600,720,.14,.43,'noise']],
    smash:[[120,29,.8,.65],[3300,110,.7,.6,'noise']],
    hurt:[[215,43,.39,.42,'triangle']],heal:[[530,790,.36,.2],[1050,1050,.6,.16,'sine',.15]],
    win:[[440,440,3,.32],[880,880,2.2,.19],[1193,1193,1.5,.11],[1764,1764,.9,.07]]
  }
  function sound(name){
    if(audio&&!muted)for(const args of cues[name]||[])tone(...args)
  }
  return {ui,setupUI,unlockAudio,sound}
})()

;
const fxPool = Array.from({length:350},()=>({life:0}));
let fxHead=0, stageArt, lastScene, finishAge=0;
const poses = {};
function clearFX(){
  for(const p of fxPool) p.life=0;
  poses.hero=poses.boss=null;
  finishAge=0;
}
function burst(x,y,type){
  if(!stageArt)return;
  const rain=type==='water', up=type==='heal', dust=type==='dust';
  for(let n=rain?8:up?6:dust?9:22;n--;){
    const p=fxPool[fxHead++%350], r=Math.random;
    p.x=x+(r()-.5)*(up?82:30); p.y=y;
    p.vx=(r()-.5)*(up?1:dust?5:rain?8:17);
    p.vy=-(r()*(rain?5:dust?2:up?3:9)+1);
    p.g=up?-.015:dust?.08:rain?.29:.38;
    p.life=p.max=up?45:rain?15:dust?20:25;
    p.size=dust?8:rain?2:2+r()*3;
    p.color=up?'#ffeda1':dust?'#939eab99':rain?'#9adcff':n%3?'#ffae43':'#fff8c9';
  }
}
function makeStage(){
  const art={};
  for(const [name,url] of Object.entries({bg:'assets/bg.jpg',fg:'assets/fg.webp',hero:'assets/hero.webp',boss:'assets/boss.webp'})){
    const img=new Image();
    img.onload=()=>{art[name]=img};
    img.src=url;
  }
  for(const [name,color] of [['lamp','255,139,29'],['fog','146,190,222'],['red','255,51,9']]){
    const a=art[name]=document.createElement('canvas');
    a.width=a.height=192;
    const g=a.getContext('2d'), light=g.createRadialGradient(96,96,0,96,96,96);
    for(const [d,v] of [[0,1],[.18,.56],[.48,.18],[1,0]])light.addColorStop(d,'rgba('+color+','+v+')');
    g.fillStyle=light; g.fillRect(0,0,192,192);
  }
  art.mask=document.createElement('canvas');
  art.mask.width=art.mask.height=640;
  return art;
}
function shine(x,y,r,alpha,name='lamp',height=r){
  c.save(); c.globalCompositeOperation='lighter'; c.globalAlpha*=alpha;
  c.drawImage(stageArt[name],x-r,y-height,2*r,2*height); c.restore();
}
const pick=(list,f)=>list[Math.max(0,Math.min(list.length-1,Math.floor(f)))];
// 依照戰鬥狀態選出要畫哪一格；第二個值是動作名稱，換動作時才做擠壓緩衝。
function heroFrame(u,age){
  if(u.hp<=0) return [age<26?'kneel':'dead','lose'];
  if(u.hurt) return ['hurt','hurt'];
  if(u.roll) return [pick(['roll0','roll1','roll2','roll3'],(26-u.roll)/6.5),'roll'];
  if(u.heal) return ['drink','drink'];
  if(u.attack){
    const n='abc'[(u.combo||1)-1], full=u.combo===3?46:40, a=u.attack;
    return [n+(a>24+(full-24)*.42?0:a>24?1:a>11?2:3),'atk'+n];
  }
  if(u.y<590) return [u.vy<-6?'rise':u.vy<5?'apex':'fall','air'];
  if(u.moving) return ['run'+((Math.floor(u.x*u.dir/27)%8+8)%8),'run'];
  if(u.land) return ['land','land'];
  return ['idle','idle'];
}
function bossFrame(u,age){
  if(u.hp<=0) return [age<28?'stagger':age<62?'collapse':'down','lose'];
  const f=1-u.timer/(u.duration||1), left=u.timer, k=u.kind;
  if(u.action==='roar') return ['roar','roar'];
  if(u.action==='wind'){
    if(k==='smash') return [left<=5?'smash2':f<.34?'smash0':'smash1','smash'];
    if(k==='charge') return [left<=6?'dash1':'dash0','charge'];
    if(k==='tide') return [left<=4?'smash2':'tide0','tide'];
    return ['summon','summon'];
  }
  if(u.action==='charge') return [pick(['dash2','dash3','dash4','dash3'],(75-u.timer)/5%4),'charge'];
  if(u.action==='recover'){
    if(k==='smash') return [f<.3?'smash3':f<.74?'smash4':'smash5','smash'];
    if(k==='charge'&&f<.62) return ['dash5','skid'];
    if(k==='tide'&&f<.55) return ['tide1','tide'];
    if(k==='debris'&&f<.3) return ['summon','summon'];
  }
  if(u.moving) return ['walk'+((Math.floor(u.x*u.dir/27)%6+6)%6),'walk'];
  return ['idle','idle'];
}
function actor(t,u,isBoss,dt){
  const key=isBoss?'boss':'hero', m=window.META?.[key], img=stageArt[key];
  const dash=u.action==='charge'||u.roll>0, wind=u.action==='wind', strike=u.attack>12&&u.attack<=24;
  const p=poses[key]??={clip:'',h:1,age:9,dead:0,ghosts:[]};
  p.dead=u.hp<=0?p.dead+dt:0;
  const [name,clip]=(isBoss?bossFrame:heroFrame)(u,p.dead);
  if(p.clip!==clip){p.clip=clip;p.age=0}
  p.age=Math.min(8,p.age+dt);
  const still=clip==='idle'||clip==='drink'||clip==='summon';
  const target=1+(still?Math.sin(t*(isBoss?2.6:4))*.014:0)+(u.land?-.07:clip==='air'?.03:strike?-.03:0);
  p.h+=(target-p.h)*(1-Math.pow(.48,dt));
  const h=p.h-.045*Math.sin(Math.PI*p.age/8), size=isBoss?340:165, scale=size/(m?.bodyH||size);
  const F=m?.frames[name];
  function stamp(f,white){
    if(!img||!f){
      c.fillStyle=white?'white':isBoss?'#984a2b':'#397599'; c.fillRect(-size*.25,-size,size*.5,size); return;
    }
    const [x,y,w,hh,ax,ay]=f;
    c.save(); if(isBoss)c.scale(-1,1); c.scale(scale,scale);
    if(white){
      const a=stageArt.mask, g=a.getContext('2d');
      g.clearRect(0,0,a.width,a.height); g.drawImage(img,x,y,w,hh,0,0,w,hh);
      g.globalCompositeOperation='source-in'; g.fillStyle='#fff'; g.fillRect(0,0,w,hh);
      g.globalCompositeOperation='source-over';
      c.globalAlpha*=isBoss?.38:.8; c.drawImage(a,0,0,w,hh,-ax,-ay,w,hh);
    }else c.drawImage(img,x,y,w,hh,-ax,-ay,w,hh);
    c.restore();
  }
  // 翻滾與衝鋒的殘影：用真正經過的位置與動作，不是複製同一格。
  p.ghosts=p.ghosts.filter(g=>(g.life-=dt)>0);
  if(dash&&dt&&(p.gap=(p.gap||0)+dt)>=3){p.gap=0;p.ghosts.push({x:u.x,y:u.y,dir:u.dir,f:F,life:13})}
  for(const g of p.ghosts){
    c.save(); c.translate(g.x,g.y); c.scale(g.dir,1); c.globalAlpha=g.life/13*.3; stamp(g.f); c.restore();
  }
  c.save(); c.translate(u.x,u.y); c.scale(u.dir*(2-h),h);
  stamp(F); if(u.flash>0){c.save();stamp(F,true);c.restore()}
  const L=F&&F.length>6?[F[6]*scale*(isBoss?-1:1),F[7]*scale]:null;
  if(isBoss&&u.hp>0&&L){
    const [x,y]=L;
    shine(x,y,wind?115:65,wind?.72+.26*Math.cos(t*18):.55,u.phase===2?'red':'lamp');
    if(wind)shine(x,y,85,.85,'lamp',9);
  }else if(!isBoss&&u.hp>0){
    const power=u.power||s.slow||u.heal;
    if(L){
      const [x,y]=L;
      shine(x,y,105+(power?85:0)+Math.min(300,finishAge*2),.69+.1*Math.sin(t*8));
      if(power)shine(x,y,48,.9,'fog');
    }
    if(strike){
      const f=(24-u.attack)/12, n=u.combo;
      c.save(); c.translate(8,n===3?-70:-83); c.scale(n===3?1.24:1,n===2?-.78:.78); c.rotate(-.85+f*1.6);
      c.globalAlpha=1-f*.8;
      c.beginPath(); c.moveTo(0,-147); c.bezierCurveTo(223,-130,220,100,6,144);
      c.bezierCurveTo(170,82,183,-86,0,-147);
      c.fillStyle='#ffac36';c.fill();c.strokeStyle='#fff4be';c.lineWidth=3;c.stroke();c.restore();
    }
  }
  c.restore();
}
function warningStrip(x,w,progress,t){
  c.save(); c.translate(x,590);
  c.fillStyle='rgba(255,61,15,'+(.18+.14*progress)+')'; c.fillRect(0,-27,w,32);
  c.fillStyle='#ff6741';c.fillRect(0,-3,w,5);
  c.fillStyle='#fff4ac'; c.fillRect(w*(1-progress)/2,-4,w*progress,3);
  for(let i=12;i<w;i+=32){
    const y=-18+Math.sin(t*12)*4;
    c.beginPath(); c.moveTo(i-7,y-7); c.lineTo(i+7,y-7);c.lineTo(i,y);c.fill();
  }
  c.restore();
}
function weather(t,near){
  const speed=near?840:515,len=near?23:11;
  c.strokeStyle=near?'#beeaff52':'#a5c6e441'; c.lineWidth=near?1.6:1;
  c.beginPath();
  for(let i=near?85:155;i--;){
    const y=(i*97.31+t*speed)%790-35;
    const x=((i*317.21-t*speed*.28)%1400+1400)%1400-40;
    c.moveTo(x,y); c.lineTo(x-len*.28,y+len);
    if(near&&y>580&&y<615){
      c.moveTo(x-6,582);c.lineTo(x,590);c.lineTo(x+8,584);
    }
  }
  c.stroke();
}
function scene(t){
  stageArt??=makeStage();
  const dt=lastScene===undefined?1:Math.max(0,Math.min(4,(t-lastScene)*60)); lastScene=t;
  const {bg,fg}=stageArt, m=window.META?.fg, a=s.hero, b=s.boss;
  const shake=shakeEnabled?Math.min(12,s.shake||0):0;
  c.save(); c.translate(Math.sin(t*185)*shake,Math.cos(t*151)*shake);
  c.imageSmoothingEnabled=false;
  c.fillStyle='#132942'; c.fillRect(-20,-20,1320,760);
  if(bg)c.drawImage(bg,-60+(640-a.x)*.022+Math.sin(t*.24)*6,-74,1400,934);
  const lightning=Math.max(0,1-Math.abs(t%17-12)*2);
  if(lightning){c.fillStyle='rgba(188,220,255,'+.22*lightning+')';c.fillRect(-20,-20,1320,760)}
  weather(t,false);
  for(let i=0;i<5;i++)shine((i*445+t*21)%2200-420,450+47*Math.sin(t*.41+i),510,.15,'fog',90);
  if(fg&&m?.w)c.drawImage(fg,-60,590-m.floorY*1400/m.w,1400,m.h*1400/m.w);
  else{c.fillStyle='#16202d';c.fillRect(-20,590,1320,150);c.fillStyle='#72859a';c.fillRect(-20,590,1320,6)}
  for(const x of [79,1201])shine(x,292,150,.65+.07*Math.sin(t*7+x));
  for(const u of [a,b]){
    c.fillStyle='#02091baa';c.beginPath();c.ellipse(u.x,590,u===b?129:52,10,0,0,Math.PI*2);c.fill();
  }
  actor(t,b,true,dt); actor(t,a,false,dt);
  if(b.action==='wind'){
    const f=Math.max(0,Math.min(1,1-b.timer/b.duration));
    if(b.kind==='debris')for(const x of b.targets)warningStrip(x-60,120,f,t);
    else if(b.kind==='smash')warningStrip(b.x-(b.dir===1?30:300),330,f,t);
    else warningStrip(b.dir===1?b.x:0,b.dir===1?1280-b.x:b.x,f,t);
  }
  for(const z of s.hazards){
    if(z.kind==='rock'){
      warningStrip(z.x-60,120,Math.min(1,Math.max(0,z.y/590)),t);
      c.save();c.translate(z.x,z.y);c.rotate(t*5);c.fillStyle='#5a3940';c.strokeStyle='#ff9754';c.lineWidth=4;
      c.beginPath();c.moveTo(-32,-16);c.lineTo(-8,-39);c.lineTo(38,-18);c.lineTo(21,32);c.lineTo(-25,28);c.closePath();c.fill();c.stroke();c.restore();
    }else{
      const tide=z.kind==='tide', H=tide?90:48;
      shine(z.x,590-H/2,91,.8,tide?'fog':'lamp');
      c.save();c.translate(z.x,590);c.scale(Math.sign(z.vx||1),1);
      c.fillStyle=tide?'#2498ae':'#ca5e2e';c.strokeStyle=tide?'#cdfdff':'#ffdc7b';c.lineWidth=5;
      c.beginPath();c.moveTo(-85,0);c.quadraticCurveTo(-36,-H*.4,-20,-H*.86);
      c.quadraticCurveTo(10,-H*1.23,36,-H*.68);c.quadraticCurveTo(3,-H*.78,34,0);c.fill();c.stroke();c.restore();
    }
  }
  if(s.mode==='win'){finishAge+=dt;if(dt&&Math.random()<dt*.48)burst(a.x+(Math.random()-.5)*640,590,'heal')}
  for(const p of fxPool)if(p.life>0){
    c.globalAlpha=p.life/p.max;c.fillStyle=p.color;c.fillRect(p.x,p.y,p.size,p.size*1.6);
    p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.g*dt;
  }
  c.globalAlpha=1; weather(t,true);c.restore();
}

;
;
reset('title');
if(debug) window.LK={
  state:()=>s, step(n=1){while(n-->0) tick()}, press, start:()=>reset(),
  setBossHp(v){if(Number.isFinite(v))s.boss.hp=Math.max(1,Math.min(900,v))},
  god(b){invincible=!!b}
};
if(!document.fonts || !canvas) return;
setupUI();
for(const event of ['keydown','keyup']) window.addEventListener(event,e=>{
  const name=keys[e.code];
  if(!name) return;
  e.preventDefault();
  if(e.repeat) return;
  if(event==='keydown') unlockAudio();
  press(name,event==='keydown');
});
function blur(){
  if(s.mode==='fight') s.mode='paused';
  held={}; buffer={};
}
window.addEventListener('blur',blur);
document.addEventListener('visibilitychange',()=>{if(document.hidden) blur()});
let last,acc=0,clock=0;
function frame(now){
  const delta=Math.min(100,now-(last??now)); last=now;
  acc+=delta;
  while(acc>=1000/60){ tick(); acc-=1000/60 }
  if(s.mode!=='paused') clock+=delta/1000;
  scene(clock); ui(clock);
  requestAnimationFrame(frame);
}
Promise.allSettled(['Heading','Body'].map(f=>document.fonts.load('24px '+f,'燈守'))).then(()=>requestAnimationFrame(frame));
})();
