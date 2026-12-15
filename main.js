import {View} from './render.js'
import {Game} from './game.js'
import {Sound} from './audio.js'
import {items} from './loot.js'
import {clamp,flat} from './combat.js'
import {vista} from './vista.js'
import {$,page,corner,inspect,hud,inventory,overlay} from './ui.js'

const screen=$('screen'),ink=$('ink'),ctx=ink.getContext('2d')
const view=new View(),sound=new Sound()
const settings={music:38,sfx:62,sense:85,shake:62,quality:100,muted:false}
try{Object.assign(settings,JSON.parse(localStorage.skyrift||'{}'))}catch{}
const input={held:new Set(),pressed:new Set()}
let mode='boot',kind='flare',g,previous='title',numbers=[],message='',messageLeft=0,hurt=0
let time=0,last=0,acc=0,frames=0,fps=0,fpsAt=0,hudAt=0
const motes=Array.from({length:110},()=>[Math.random(),Math.random(),Math.random()])
function resize(){
  const d=Math.min(devicePixelRatio,2)
  ink.width=innerWidth*d;ink.height=innerHeight*d;ctx.setTransform(d,0,0,d,0,0)
  if(!g)vista($('sky'))
  if(view.cam)view.resize()
}
function apply(){
  try{localStorage.skyrift=JSON.stringify(settings)}catch{}
  const gain=settings.muted?0:.01
  sound.levels(settings.music*gain,settings.sfx*gain)
  corner(settings.muted)
  if(view.scale!==settings.quality/100){view.scale=settings.quality/100;view.resize()}
}
function out(type,a,b,c,d,e){
  switch(type){
    case 'sound':sound.play(a);break
    case 'number':numbers.push({q:a.clone(),text:b,color:c,life:.74});break
    case 'arc':view.fx.arc(a,b);break
    case 'burst':view.fx.burst(a,b,c,d);break
    case 'line':view.fx.line(a,b,c,d,e);break
    case 'blast':
      for(let i=0;i<18;i++){
        const u=a.clone(),v=a.clone()
        u.x+=Math.cos(i*.35)*b;u.z+=Math.sin(i*.35)*b
        v.x+=Math.cos((i+1)*.35)*b;v.z+=Math.sin((i+1)*.35)*b
        view.fx.line(u,v,c,.17,.29)
      }
      break
    case 'hurt':hurt=clamp(.28+a,0,1);view.shake=.17*settings.shake/100;break
    case 'shake':view.shake=Math.max(view.shake,a*settings.shake/100);break
    case 'inventory':if(g)inventory(g);break
    case 'notice':message=a;messageLeft=b;break
    case 'item':message=`${items[a].icon}${items[a].name}<small>${items[a].desc}</small>`;messageLeft=3.6;break
    case 'stage':numbers=[];hurt=0;break
  }
}
function lock(){
  try{screen.requestPointerLock?.()?.catch(()=>{})}catch{}
}
function show(next){
  mode=next
  input.held.clear();input.pressed.clear();acc=0
  if(mode==='play')lock()
  else if(document.pointerLockElement)document.exitPointerLock()
  document.body.classList.toggle('playing',!!g)
  page(mode,kind,g,settings,view.api)
  hudAt=0
}
function act(command){
  if(mode==='boot')return
  sound.unlock();sound.play('click')
  const [id,arg]=command.split(':')
  switch(id){
    case 'sound':settings.muted=!settings.muted;apply();break
    case 'full':
      if(document.fullscreenElement)document.exitFullscreen()
      else document.documentElement.requestFullscreen?.().catch(()=>{})
      break
    case 'title':
      g=null;view.clear();kind='flare';view.previewModel(kind);resize();show('title');break
    case 'select':show('select');break
    case 'pick':kind=arg;view.previewModel(kind);show('select');break
    case 'guide':case 'settings':previous=mode;show(id);break
    case 'back':
      if(mode==='choice'){g.choose(null);show('play')}
      else if(mode==='inventory'||mode==='pause')show('play')
      else if(mode==='select')act('title')
      else show(previous)
      break
    case 'start':
      sound.play('start')
      g=new Game(kind,out,(...a)=>view.create(...a))
      show('play');last=performance.now();break
    case 'resume':show('play');break
    case 'choose':g.choose(Number(arg));show('play');break
    case 'quit':g.end(false);show('end');break
  }
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('button')
  if(btn?.dataset.act)act(btn.dataset.act)
  if(btn?.dataset.id)inspect(+btn.dataset.id)
})
document.addEventListener('input',e=>{
  const k=e.target.dataset.setting
  if(!k)return
  settings[k]=+e.target.value
  e.target.nextElementSibling.textContent=`${settings[k]}%`
  apply()
})
function hover(e){
  const el=e.target.closest('button')
  if(!el||el.contains(e.relatedTarget))return
  sound.play('hover')
  if(el.dataset.id)inspect(+el.dataset.id)
}
document.addEventListener('mouseover',hover)
document.addEventListener('focusin',hover)
function press(code){input.pressed.add(code);input.held.add(code)}
document.addEventListener('keydown',e=>{
  if(mode==='boot'||e.repeat)return
  const code=e.code
  if(code==='Escape'||code==='KeyP'){
    if(mode==='play')show('pause')
    else if(!['title','end'].includes(mode))act('back')
    return
  }
  if(code==='Tab'&&(mode==='play'||mode==='inventory')){
    e.preventDefault();show(mode==='play'?'inventory':'play');return
  }
  if(mode==='play'){e.preventDefault();press(code)}
  else if(mode==='select'&&['Digit1','Digit2','Digit3'].includes(code))act('pick:'+['flare','kite','rig'][Number(code.at(-1))-1])
  else if(code==='Enter'&&!document.activeElement.closest('button')){
    if(mode==='title')act('select')
    else if(mode==='select')act('start')
  }
})
document.addEventListener('keyup',e=>input.held.delete(e.code))
document.addEventListener('contextmenu',e=>e.preventDefault())
screen.addEventListener('mousedown',e=>{
  if(mode!=='play')return
  if(!document.pointerLockElement)lock()
  press('M'+e.button)
})
document.addEventListener('mouseup',e=>input.held.delete('M'+e.button))
document.addEventListener('mousemove',e=>{
  if(mode!=='play')return
  const factor=settings.sense*.000027
  g.view.yaw-=e.movementX*factor
  g.view.pitch=clamp(g.view.pitch-e.movementY*factor,-1.4,1.47)
})
document.addEventListener('pointerlockchange',()=>{
  if(!document.pointerLockElement&&mode==='play')show('pause')
})
window.addEventListener('blur',()=>{if(mode==='play')show('pause')})
window.addEventListener('resize',resize)
function titleFrame(){
  view.title(time,mode==='select')
  let w=innerWidth,h=innerHeight
  ctx.clearRect(0,0,w,h)
  for(const [a,b,s] of motes){
    const x=(a+time*.026*s)%1*w,y=(b+100-time*.033*s)%1*h,l=s**3*8
    ctx.fillStyle=`rgba(255,${Math.floor(s*110+88)},63,${.45+.4*Math.sin(time*2+a*50)})`
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+l,y-l);ctx.lineTo(x+l*.6,y);ctx.fill()
  }
}
function frame(now){
  const dt=clamp((now-last)*.001,0,.1)
  last=now;time+=dt;frames++
  if(now-fpsAt>=1000){fps=Math.round(frames*1000/(now-fpsAt));frames=0;fpsAt=now}
  if(!g)titleFrame()
  else if(mode==='play'){
    acc+=dt
    while(acc>=1/90&&!g.ended&&!g.menu){
      g.tick(1/90,input);input.pressed.clear();acc-=1/90
    }
    view.render(g,g.elapsed,dt)
    overlay(ctx,g,view.cam,numbers,dt,hurt,location.search.includes('fps')&&fps)
    numbers=numbers.filter(n=>n.life>0)
    hurt=Math.max(0,hurt-dt*2);messageLeft-=dt
    if(now>=hudAt){hud(g,messageLeft>0?message:'');hudAt=now+66}
    if(g.ended)show('end')
    else if(g.menu)show('choice')
  }
  const intensity=mode==='play'?(g.boss?.hp>0?1:Math.min(.95,.24+g.enemies.length*.064)):0
  sound.tick(intensity,g?.stage||0,g?.gate?clamp(1-flat(g.gate,g.player.p)/24,0,1):0)
  requestAnimationFrame(frame)
}
async function boot(){
  resize();await view.init(screen);apply();show('title')
  view.title(0,false)
  $('boot').remove()
  last=performance.now();requestAnimationFrame(frame)
}
boot().catch(e=>{
  console.error(e)
  $('boot').textContent=`Could not initialize graphics: ${e.message}. Enable WebGPU or WebGL2 and reload.`
})
