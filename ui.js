import {kits,keys,tiers,formatTime,difficulties,bossNames} from './kits.js'
import {items,colors} from './loot.js'
import {flat,clamp,mid} from './combat.js'
export const $=id=>document.getElementById(id)
const icons={
  play:'M6 3L21 12L6 21Z', book:'M12 6L3 4V18L12 20L21 18V4L12 6V20',
  gear:'M3 6H8M12 6H21M3 12H14M18 12H21M3 18H6M10 18H21M8 4H12V8H8ZM14 10H18V14H14ZM6 16H10V20H6Z',
  sound:'M3 9H7L12 5V19L7 15H3ZM15 8Q19 12 15 16M18 5Q25 12 18 19',
  mute:'M3 9H7L12 5V19L7 15H3ZM16 9L22 15M22 9L16 15',
  full:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
  back:'M11 5L4 12L11 19M4 12H21',next:'M6 5L13 12L6 19M13 5L20 12L13 19',
  flare0:'M2 16L13 5H18V10L7 21ZM11 19L20 10M3 10L10 3',flare1:'M2 15L22 3L10 20L11 12ZM3 21L7 17',
  flare2:'M19 7A9 9 0 1 0 21 14M19 2V8H13M7 12H16M13 9L16 12L13 15',flare3:'M2 14L14 2M3 21L21 3M10 22L22 10M6 6L10 10M14 14L18 18',
  kite0:'M3 4Q21 4 21 21L3 4M3 21L20 4M14 4H20V10',kite1:'M4 3L21 10L4 21L10 11Z',
  kite2:'M2 4L10 12L2 20M11 4L19 12L11 20',kite3:'M4 2V17M1 13L4 17L7 13M12 6V21M9 17L12 21L15 17M20 2V17M17 13L20 17L23 13',
  rig0:'M5 10L10 5L18 8L21 16L16 21L8 18ZM11 5L14 2L21 5L18 8M4 15L1 18M8 19L5 22',
  rig1:'M2 20L6 13H18L22 20ZM8 13V9H16V13M12 6V2M5 8L2 5M19 8L22 5',
  rig2:'M2 18A10 10 0 0 1 22 18ZM12 8L7 18M12 8L17 18',rig3:'M5 5H15V13H5ZM15 7H22V10H15M10 13V21M10 14L3 21M10 14L17 21'
}
export function icon(name){
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${name==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[name]}"/></svg>`
}
const action=(id,label,img,primary=false)=>`<button data-act="${id}" class="action ${primary?'primary':''}">${icon(img)}${label}${primary?`<span class="end">${icon('next')}</span>`:''}</button>`
const back=`<button data-act="back" class="back">${icon('back')} Back</button>`
const kicker=text=>`<div class="kicker"><i class="stripes"></i>${text}</div>`
const dialog=(title,content,wide=false)=>`<section class="dialog"><div class="window ${wide?'wide':''}"><h2>${title}</h2>${content}</div></section>`
const slot=(id,n=1)=>`<button class="slot" data-id="${id}" aria-label="${items[id].name}" style="--tier:${colors[items[id].tier]}">${items[id].icon}${n>1?`<b>${n}</b>`:''}</button>`
const card=id=>`<button class="card" data-act="choose:${id}" style="--tier:${colors[items[id].tier]}">${items[id].icon}<span><strong>${items[id].name}</strong><p>${items[id].desc}</p></span></button>`
const row=(name,value)=>`<div class="row">${name}<b>${value}</b></div>`
const controls=[['Move / aim','WASD + Mouse'],['Sprint / jump','Shift / Space'],['Primary / secondary','LMB / RMB'],['Utility / special','Q / R'],['Equipment / interact','F / E'],['Inspect gear','Tab'],['Pause','Esc / P']]
export function corner(muted){
  $('corner').innerHTML=`<button data-act="sound" aria-label="Toggle audio">${icon(muted?'mute':'sound')}</button><button data-act="full" aria-label="Fullscreen">${icon('full')}</button>`
}
export function page(mode,kind,g,settings,api){
  const kit=kits[kind]
  const ui=$('ui')
  if(mode==='title'){
    ui.innerHTML=`<section class="home">${$('logo').innerHTML}<div class="menu">
      ${action('select','Play','play',true)}${action('guide','Field guide','book')}${action('settings','Settings','gear')}
    </div></section><div class="stamp"><i class="stripes"></i>V1.0 <span>/</span> ${api} <span>/</span> <a href="https://github.com/ImMike/SKYRIFT" target="_blank" rel="noopener noreferrer" aria-label="View SKYRIFT on GitHub">GitHub ↗</a></div>`
  }else if(mode==='select'){
    ui.innerHTML=`<section class="panel">${kicker('Survivor select')}<h1>${kind}</h1>
      <div class="tabs">${Object.keys(kits).map(k=>`<button class="tab ${k===kind?'current':''}" data-act="pick:${k}">${k}</button>`).join('')}</div>
      <div class="name"><h3>${kit.role}</h3><b>${kit.hp} HP &nbsp; / &nbsp; ${kit.damage} DMG</b></div>
      <div>${kit.skills.map(([name,cd,text],i)=>`<div class="skill" title="${text}"><kbd>${keys[i]}</kbd><div><strong>${name} <small>${cd?cd+'s':'Primary'}</small></strong><p>${text}</p></div></div>`).join('')}</div>
      <div class="actions">${action('start','Launch run','play',true)}${back}</div></section>`
  }else if(mode==='settings'){
    const opts={music:'Music',sfx:'Sound effects',sense:'Mouse sensitivity',shake:'Camera shake',quality:'Render scale'}
    ui.innerHTML=dialog('Settings',Object.keys(opts).map(k=>`<label class="row">${opts[k]}<input type="range" min="${k==='quality'?50:k==='sense'?10:0}" max="${k==='sense'?200:100}" value="${settings[k]}" data-setting="${k}"><b>${settings[k]}%</b></label>`).join('')+`<div class="actions">${back}</div>`)
  }else if(mode==='guide'||mode==='inventory'){
    const guide=mode==='guide'
    const ids=guide?items.map((_,i)=>i):g.player.gear
    ui.innerHTML=dialog(guide?'Field guide':'Inventory',`<div class="help">
      <div><h3>Controls</h3>${controls.map(([key,value])=>row(key,value)).join('')}</div>
      ${guide?`<div><h3>Find the sky gate</h3><p>Follow rising red sparks. Defeat enemies for credits and spend them at caches. Approach a device and press E to use it.</p><br><h3>Hold your ground</h3><p>Stay in the red ring for 90 seconds and defeat its guardian. After five gates, choose another orbit or storm the citadel.</p><br><h3>Build a chain</h3><p>Hits can trigger lightning, missiles and blasts. Stack matching gear to amplify it. A printer prefers scrap of its own rarity.</p></div>`:
      `<div><h3>${kind} · Lv ${g.level}</h3>${row('Base damage',g.player.s.damage.toFixed(1))}${row('Attack speed',Math.round(g.player.s.rate*100)+'%')}${row('Crit chance',Math.min(100,Math.round(g.player.s.crit*100))+'%')}${row('Scrap',tiers.map((name,i)=>g.scrap[i]?`${name} ×${g.scrap[i]}`:'').filter(Boolean).join(' · ')||'None')}</div>`}</div>
      <div class="grid">${ids.map(id=>slot(id,guide?1:g.player.inv[id])).join('')}</div><div class="info" id="info">Open a supply cache to collect your first item.</div>
      <div class="actions">${back}</div>`,true)
    if(ids.length)inspect(ids[0])
  }else if(mode==='pause'){
    ui.innerHTML=dialog('Paused',`<div class="menu">${action('resume','Resume','play',true)}${action('guide','Field guide','book')}${action('settings','Settings','gear')}${action('quit','End run','back')}</div>`)
  }else if(mode==='end'){
    ui.innerHTML=dialog(g.win?'Sky reclaimed':'Signal lost',`${kicker(`${kind}  /  ${g.land.name}`)}${row('Time alive',formatTime(g.elapsed))}${row('Damage dealt',Math.round(g.record.damage).toLocaleString())}${row('Enemies defeated',g.record.kills)}${row('Items collected',g.record.items)}${row('Stages cleared',g.record.stages)}
      <div class="actions">${action('start','Retry','play',true)}${action('title','Main menu','back')}</div>`)
  }else if(mode==='choice'){
    const {type,choices}=g.menu
    ui.innerHTML=type==='route'?dialog('Align the sky gate',`<div class="menu">${action('choose:6','Ascend to the citadel','next',true)}${action('choose:1','Loop to Sunweald','back')}</div>`):
      dialog(type==='shop'?'Choose one · $25':'Scrap one item',choices.map(card).join('')+back)
  }else if(mode==='play'){
    ui.innerHTML=`<section id="hud"><div class="top"><div id="loot"></div><div class="block" id="status"></div></div>
      <div id="task" class="block"></div><div id="boss"></div><div id="notice"></div><div id="prompt" class="block"></div>
      <div class="foot"><div class="block" id="vitals"></div><div id="quick"></div></div></section>`
    inventory(g)
  }
}
export function inspect(id){
  const it=items[id]
  if($('info'))$('info').innerHTML=`<h3 style="color:${colors[it.tier]}">${it.name} · ${tiers[it.tier]}${id>=28?' / Equipment':''}</h3><p>${it.desc}</p>`
}
export function inventory(g){
  if($('loot'))$('loot').innerHTML=g.player.gear.map(id=>slot(id,g.player.inv[id])).join('')
}
const bar=(fraction,text='')=>`<div class="bar"><i style="transform:scaleX(${fraction})"></i>${text?`<strong>${text}</strong>`:''}</div>`
function update(id,text){
  const el=$(id)
  if(el._text!==text){el.innerHTML=text;el._text=text}
}
export function hud(g,message){
  const u=g.player,danger=g.threat/1.7,eq=u.gear.find(k=>k>=28)
  const depth=Math.min(7,Math.floor(danger))
  update('status',`<em>${difficulties[depth]}</em><strong>${formatTime(g.elapsed)}</strong><div class="danger"><i style="left:${Math.min(99,danger*12.5)}%"></i></div>${String(g.stage+5*g.loop).padStart(2,'0')} / ${g.land.name}`)
  update('vitals',`<small>$ ${g.gold}</small>${u.kind.toUpperCase()} &nbsp; LV ${g.level}${bar(u.hp/u.s.max,`${Math.ceil(u.hp)} / ${Math.ceil(u.s.max)}`)}<div style="background:#ffbc68;width:${100*g.xp/(24*g.level)}%;height:3px"></div>`)
  update('quick',[...keys,'F'].map((key,k)=>{
    if(k===4&&!eq)return ''
    const stock=u.kind==='rig'&&(k===1||k===3)
    const cd=u.cd[k]
    return `<div class="ability">${k===4?items[eq].icon:icon(u.kind+k)}${key}${stock?`<small>×${u.stocks[k]}</small>`:''}${k&&cd>0&&(!stock||!u.stocks[k])?`<i>${cd.toFixed(1)}</i>`:''}</div>`
  }).join(''))
  const b=g.boss
  update('boss',b?.hp>0?`${bossNames[b.kind]} ${b.kind==='regent'?'/ '+['','I','II','III'][b.phase]:''}${bar(b.hp/b.max)}`:'')
  const inside=g.gate&&flat(g.gate,u.p)<24
  const task={search:'Find the sky gate',clear:'Enter the sky gate',duel:g.escape?`Escape · ${formatTime(g.escape)}`:'Destroy the Orrery',
    hold:g.charge>=90?'Defeat the guardian':`${inside?'Hold the gate':'Return to the ring'} · ${Math.floor(g.charge*100/90)}%`}
  update('task',task[g.event])
  update('prompt',g.near?`<kbd>E</kbd> &nbsp;${g.prompt(g.near)}`:u.charging?`Charge   ${Math.min(8,1+Math.floor(u.charging*3.5))} / 8`:u.aim?'Click to release':g.elapsed<8&&g.event==='search'?'WASD Move  ·  Shift Sprint  ·  E Interact  ·  Tab Gear':'')
  update('notice',message)
}
export function overlay(c,g,cam,numbers,dt,hurt,fps){
  const w=innerWidth,h=innerHeight,x=w/2,y=h/2
  c.clearRect(0,0,w,h)
  if(hurt>0){
    const glow=c.createRadialGradient(x,y,h*.28,x,y,w*.58)
    glow.addColorStop(0,'#ff270000');glow.addColorStop(1,`rgba(255,50,28,${hurt})`);c.fillStyle=glow;c.fillRect(0,0,w,h)
  }
  c.textAlign='center';c.font='bold 16px Arial';c.lineWidth=3;c.strokeStyle='#18132b'
  function point(q){
    const v=q.clone().project(cam)
    return v.z<1&&v.z>-1?[x*(1+v.x),y*(1-v.y)]:null
  }
  for(const m of g.enemies){
    let q=mid(m),p=point(q)
    const dir=q.clone().sub(cam.position),range=dir.length()
    if(!p||p[0]<0||p[0]>w||p[1]<0||p[1]>h){
      if(range<15||m.boss){
        const angle=Math.atan2(dir.x,-dir.z)+g.view.yaw
        c.save();c.translate(x,y);c.rotate(angle)
        c.fillStyle=m.boss?'#ffb035':'#ff5438'
        c.beginPath();c.moveTo(0,-h*.2);c.lineTo(6,-h*.18);c.lineTo(-6,-h*.18);c.fill();c.restore()
      }
      continue
    }
    if(g.trace(cam.position,dir.normalize(),range,.8)<range-1.1&&g.target!==m)continue
    if(g.target===m){
      c.strokeStyle='#95ffff';c.lineWidth=2;c.beginPath();c.arc(...p,20,0,Math.PI*2);c.stroke()
    }
    q.y+=m.h*.58+.42;p=point(q)
    if(!p||m.boss)continue
    c.fillStyle='#100e20b8';c.fillRect(p[0]-22,p[1],44,5)
    c.fillStyle=({volt:'#4cfaff',fire:'#ffa432',ice:'#bedbff'})[m.elite]||'#ff6853';c.fillRect(p[0]-21,p[1]+1,42*m.hp/m.max,3)
  }
  c.strokeStyle='#120c20';c.lineWidth=3
  for(const n of numbers){
    n.life-=dt;n.q.y+=dt*2.4
    const p=point(n.q)
    if(!p)continue
    c.globalAlpha=clamp(n.life*4,0,1);c.fillStyle=n.color;c.strokeText(n.text,...p);c.fillText(n.text,...p)
  }
  c.globalAlpha=1
  if(g.escape||g.event==='clear'||g.event==='hold'||(g.event==='search'&&g.stageTime>30)){
    const q=g.escape?g.land.start:g.gate
    const delta=q.clone().sub(g.player.p),angle=Math.atan2(delta.x,-delta.z)+g.view.yaw
    const ax=x+clamp(Math.sin(angle)*(Math.cos(angle)<0?4:1),-.91,.91)*x
    const ay=Math.cos(angle)<0?h*.72:h*.27
    c.fillStyle='#ffcf63';const text=`◆ ${Math.round(delta.length())} m`
    c.strokeText(text,ax,ay);c.fillText(text,ax,ay)
  }
  c.fillStyle='#151222aa';c.fillRect(x-3,y-3,6,6);c.fillStyle='white';c.fillRect(x-1.5,y-1.5,3,3)
  for(let j=0;j<4;j++){
    c.save();c.translate(x,y);c.rotate(j*Math.PI/2)
    const offset=6+Math.max(0,g.player.fire)*25
    c.fillStyle='#1010209c';c.fillRect(offset,-2,10,4);c.fillStyle='white';c.fillRect(offset+1,-1,8,2);c.restore()
  }
  if(fps)c.fillText(`${fps} fps`,w-55,h-12)
}
