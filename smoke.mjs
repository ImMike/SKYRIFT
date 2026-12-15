import {chromium} from 'playwright'
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--use-angle=d3d11']})
try{
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  let errors=0
  page.on('pageerror',e=>{console.log(e.stack);errors++})
  page.on('console',m=>{if(['warning','error'].includes(m.type()))console.log(m.text().slice(0,600))})
  await page.goto(`http://127.0.0.1:5198/?fps&${process.argv[2]||''}`)
  page.setDefaultTimeout(20000)
  const click=id=>page.locator(`[data-act="${id}"]`).click()
  const snap=async id=>{
    await page.screenshot({path:`screens/${process.argv[2]||'auto'}-${id}.jpg`,quality:94})
    console.log(id,await page.locator('#ui').innerText())
  }
  await page.waitForSelector('.home')
  await snap('title')
  await click('select')
  await snap('select')
  await click('pick:kite')
  await click('pick:rig')
  await click('pick:'+(process.argv[3]||'flare'))
  await click('start')
  await page.waitForSelector('#vitals strong')
  await snap('stage')
  await page.mouse.down()
  await page.keyboard.down('w')
  await page.keyboard.press('r')
  await page.evaluate(()=>new Promise(done=>{
    let n=0,start=performance.now()
    function frame(){
      if(++n===121){console.warn('120 frame fps: '+120000/(performance.now()-start));done()}
      else requestAnimationFrame(frame)
    }requestAnimationFrame(frame)
  }))
  await page.mouse.up()
  await page.keyboard.up('w')
  await page.keyboard.press('e')
  await snap('combat')
  await page.keyboard.press('Tab')
  await page.waitForSelector('.info')
  await page.keyboard.press('Tab')
  await page.keyboard.press('p')
  await click('quit')
  await click('title')
  console.log('Return to title:',await page.locator('.stamp').innerText())
  if(errors)process.exitCode=1
}finally{await browser.close()}
