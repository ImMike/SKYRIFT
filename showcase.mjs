// Capture the poster and in-engine stills with `npm run dev` running.
// Only the isolated capture tab has access to the scene controls.
import { chromium } from 'playwright'

const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try {
  const page=await browser.newPage({viewport:{width:1800,height:1012}})
  page.on('pageerror',e=>console.error(e))
  await page.route('**/main.js*',async route=>{
    const response=await route.fetch()
    const source=(await response.text()).replaceAll('requestAnimationFrame(frame)','void 0')
    await route.fulfill({response,body:source+`
      window.studio={view,act,input,overlay,ctx,hud,game:()=>g,resize}
    `})
  })
  await page.goto('http://127.0.0.1:5198/')
  await page.waitForSelector('.home')
  await page.evaluate(()=>{document.getElementById('screen').requestPointerLock=undefined})
  const shot=(path,clip)=>page.screenshot({path,type:'jpeg',quality:94,clip})
  const titleFrame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>{
    studio.resize()
    studio.view.title(1.65,false)
    requestAnimationFrame(()=>done())
  })))
  const art=await page.addStyleTag({content:`
    #corner,.stamp,.menu{display:none}
    .home{top:49%;width:45%}
    .logo{margin:0 0 1.7vw -1.3%}
    .home:after{content:'THIRD-PERSON   /   ROGUELIKE SHOOTER';font:800 1.19vw Arial;
      display:block;letter-spacing:.29vw;white-space:pre;color:#fff2dd;
      border-left:.45vw solid #ff592d;padding-left:1.15vw}
  `})
  await titleFrame()
  await shot('media/skyrift.jpg',{x:0,y:130,width:1800,height:720})
  await page.setViewportSize({width:1200,height:676})
  await titleFrame()
  await shot('public/skyrift-social.jpg',{x:0,y:23,width:1200,height:630})
  await art.evaluate(el=>el.remove())
  await page.setViewportSize({width:1600,height:900})
  await titleFrame()
  await shot('media/title.jpg')
  // A single selection render of each actor, with the same meshes, poses
  // and lighting as survivor select. Crop to three equally sized cards.
  const portrait=await page.addStyleTag({content:`
    #corner,#ui,#sky,#shade{display:none}
    body{height:100vh;background:radial-gradient(ellipse 28% 55% at 70% 43%,var(--accent),#161529)}
    #screen{transform-origin:70% 57%;transform:translateY(-12px) scale(1.46)}
    body:after{content:attr(data-name);position:absolute;left:70%;top:83%;transform:translateX(-50%);
      color:#fff6e9;font:1000 italic 68px Arial;letter-spacing:-2px;text-shadow:0 4px #0b0a1f}
    body:before{content:attr(data-role);position:absolute;left:70%;top:92%;transform:translateX(-50%);
      font:700 21px Consolas,monospace;letter-spacing:6px;color:#fff}
  `})
  for(const [kind,role,accent] of [['flare','GUNSLINGER','#af3c21'],['kite','SKY ARCHER','#008d87'],['rig','MACHINIST','#ac7526']]){
    await page.evaluate(({kind,role,accent})=>{
      const {view}=studio
      document.body.style.setProperty('--accent',accent)
      document.body.dataset.name=kind.toUpperCase()
      document.body.dataset.role=role
      view.previewModel(kind);view.title(0,true)
    },{kind,role,accent})
    await shot(`media/${kind}.jpg`,{x:800,y:135,width:640,height:765})
  }
  await portrait.evaluate(el=>el.remove())
  for(const [name,stage,hero] of [
    ['sunweald',1,'kite'],['saffron-reach',2,'flare'],['vesper-hollow',3,'rig'],
    ['opal-fault',4,'kite'],['cinnabar-court',5,'flare'],['crown-of-day',6,'rig']
  ]){
    await page.evaluate(({stage,hero})=>{
      let seed=12963+stage
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/2**32)
      const {act,view,ctx,overlay,hud}=studio
      act('pick:'+hero);act('start')
      const g=studio.game()
      if(stage>1)g.load(stage)
      const u=g.player
      g.elapsed=stage*114-78;g.stageTime=36;g.gold=32+stage*11;g.level=stage*2
      g.record.stages=stage-1;g.threat=g.elapsed/72+g.record.stages*1.35
      for(const item of [0,1,2,10,11,13,0,3,18,22,17,24,19,23].slice(0,stage*2+1))g.give(item)
      const at=(x,z,h=0)=>{
        const p=u.p.clone();p.x+=x;p.z+=z;p.y=g.floor(p)+h;return p
      }
      if(stage!==6)g.enemies=[]
      if(stage===1){
        g.spawn('mite',at(-4,-9));g.spawn('mite',at(6,-11))
        g.target=g.spawn('wisp',at(2,-17))
        g.spawn('wisp',at(12,-22),'volt')
        u.p.y+=6;u.ground=false;u.aim=true;u.reticle=at(0,-16)
        u.fire=.18;g.view.pitch=-.48
      }
      if(stage===2){
        const b=g.spawn('jelly',at(4,-18))
        g.spawn('wisp',at(-6,-14),'fire');g.spawn('wisp',at(10,-10))
        u.fire=.3;g.view.pitch=.16
        g.hostile(b,u,18,20)
      }
      if(stage===3){
        g.deploy('turret',at(-4,-3));g.deploy('turret',at(4,-3))
        g.zone('shield',at(0,-4),10,15)
        g.spawn('brute',at(1,-14),'fire');g.spawn('sniper',at(-7,-11),'ice')
        g.spawn('wisp',at(6,-16));g.view.pitch=-.07
      }
      if(stage===4){
        g.spawn('wisp',at(7,-16),'ice')
        g.spawn('mite',at(-4,-11))
        u.run=1;g.view.pitch=-.04
      }
      if(stage===5){
        g.near=g.props[0];u.p.copy(g.gate);g.interact();g.near=null
        u.p.z+=13;u.p.y=g.floor(u.p)
        g.boss.p.copy(at(7,-16,4))
        g.spawn('brute',at(-7,-14),'volt');g.charge=54
        g.view.pitch=.082
      }
      if(stage===6){
        g.nextPhase(g.boss);g.enemies=[g.boss];g.boss.guard=0
        u.p.z=14;g.view.pitch=.08
        g.zone('spokes',g.boss.p,90,5.8,{angle:.39,m:g.boss,hit:new Set()})
        g.zones.at(-1).life=4
        g.spawn('wisp',at(-7,-14),'volt');g.spawn('brute',at(7,-12))
      }
      g.setCamera()
      for(const a of g.allies)g.friend(a,1/90)
      if(stage===2)g.rail(true)
      for(const m of g.enemies)m.yaw=Math.atan2(m.p.x-u.p.x,m.p.z-u.p.z)
      view.render(g,g.elapsed,1/90)
      overlay(ctx,g,view.cam,[],0,0,0)
      hud(g,'')
    },{stage,hero})
    await page.waitForSelector('#vitals strong',{timeout:3000})
    await shot(`media/${name}.jpg`)
  }
}finally{await browser.close()}
