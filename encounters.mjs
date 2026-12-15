// Integration run: expose the live game only to this isolated test page.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--use-angle=d3d11']})
try{
  const page=await browser.newPage({viewport:{width:1600,height:900}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)})
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  await page.route('**/main.js*',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:(await response.text())+'\nwindow.probe=()=>({g,view,mode});'})
  })
  await page.goto('http://127.0.0.1:5198/?'+(process.argv[2]||''))
  await page.locator('[data-act=select]').click()
  await page.locator('[data-act="pick:rig"]').click()
  await page.locator('[data-act=start]').click()
  await page.waitForSelector('#vitals strong')
  console.log('Backend',await page.evaluate(()=>probe().view.api))
  const bench=async label=>{
    console.log(label,await page.evaluate(async()=>{
      const frames=[],frame=()=>new Promise(r=>requestAnimationFrame(r))
      for(let i=0;i<28;i++)await frame()
      let prev=await frame()
      for(let j=0;j<120;j++){
        const next=await frame()
        frames.push(next-prev);prev=next
      }
      const {g,view}=probe()
      return {enemies:g.enemies.length,calls:view.renderer.info.render.drawCalls,
        fps:Math.round(120000/frames.reduce((a,b)=>a+b)),ms95:frames.sort((a,b)=>a-b)[114]}
    }))
  }
  for(let stage=1;stage<=5;stage++){
    await page.evaluate(stage=>{
      const {g}=probe()
      if(stage>1)g.load(stage)
      g.enemies.length=0
      g.near=g.props.find(o=>o.type==='gate')
      g.player.p.copy(g.gate)
      g.interact()
      g.player.iframes=200
      g.player.p.z+=11;g.player.p.y=g.floor(g.player.p)
      g.boss.p.copy(g.gate);g.boss.p.z-=11;g.boss.p.y=g.floor(g.boss.p)+(stage===2?4:0)
      g.view.pitch=.015
      if(stage===1){
        for(let i=0;i<29;i++)g.give(i)
        for(let j=0;j<30;j++)g.spawn(['mite','wisp','brute','sniper','hoarder'][j%5],g.free(g.gate,6,23),['ice','fire','volt'][j%3])
        // Keep the crowd alive for the entire frame sample.
        for(const m of g.enemies)m.base=m.max=m.hp=1e7
        g.deploy('turret',g.free(g.player.p,2,5))
        g.deploy('turret',g.free(g.player.p,2,5))
        g.zone('shield',g.player.p,10,15)
        g.zone('mine',g.gate,2,5)
      }
    },stage)
    if(stage===1)await bench('Crowded holdout')
    await page.waitForFunction(stage=>probe().g.stage===stage&&probe().g.stageTime>.36,stage)
    if(stage===2)await page.screenshot({path:'screens/guardian.jpg',quality:93})
    await page.evaluate(()=>{
      const {g}=probe()
      g.boss.guard=0;g.hit(g.boss,1e9,0)
      g.player.p.copy(g.gate);g.charge=89.99
    })
    await page.waitForFunction(()=>probe().g.event==='clear')
  }
  await page.keyboard.press('e')
  await page.locator('[data-act="choose:6"]').click()
  await page.waitForFunction(()=>probe().g.stage===6)
  await page.evaluate(()=>{
    const {g}=probe()
    g.player.iframes=200;g.player.p.z=22;g.view.pitch=0
    g.hit(g.boss,1e9,0)
  })
  await page.waitForFunction(()=>probe().g.zones.some(z=>z.type==='spokes'))
  await bench('Citadel phase 2')
  await page.screenshot({path:'screens/citadel.jpg',quality:93})
  assert.equal(await page.evaluate(()=>{
    const {g}=probe()
    g.hit(g.boss,1e9,0)
    return g.player.gear.length
  }),0)
  await page.waitForFunction(()=>probe().g.boss.guard<=0)
  assert.equal(await page.evaluate(()=>{
    const {g}=probe()
    // The stolen Slipshield can legitimately block a lethal test hit.
    for(let i=0;i<32&&g.boss.hp>0;i++)g.hit(g.boss,1e9,0)
    g.player.p.copy(g.land.start)
    return g.player.gear.length
  }),29)
  await page.keyboard.press('e')
  await page.waitForFunction(()=>probe().mode==='end')
  assert.equal(await page.evaluate(()=>probe().g.win),true)
  assert.deepEqual(errors,[])
  console.log('All biomes, citadel, theft, recovery and escape passed.')
}finally{await browser.close()}
