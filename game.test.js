import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V} from 'three/webgpu'
import {Game} from './game.js'
import {blank,stats} from './combat.js'
import {world} from './world.js'
import {items} from './loot.js'

const input=(held=[],pressed=held)=>({held:new Set(held),pressed:new Set(pressed)})
const dt=1/90
function setup(kind='flare',out=()=>{}){
  const g=new Game(kind,out,()=>({
    height:()=>0,solids:[],pads:[],gates:[new V(0,0,-37)],start:new V()
  }))
  g.enemies=[];g.spawnTimer=1000
  g.player.iframes=0;g.view.pitch=0;g.setCamera()
  return g
}
test('linear, hyperbolic, geometric and lunar stat stacks',()=>{
  assert.equal(items.length,32)
  const i=blank()
  for(let k of [0,4,14,25])i[k]=2
  const s=stats(i,100,12)
  assert.equal(s.rate,1.3)
  assert.equal(s.cooldown,.85**2)
  assert.equal(s.damage,48)
  assert.equal(s.max,25)
  assert.equal(s.block,1-1/1.3)
})
test('rail passes through a wall and gains 120% base per target',()=>{
  const g=setup()
  g.land.solids.push({x:0,z:-4,r:2,bottom:-1,top:5});g.bake()
  const a=g.spawn('brute',new V(0,0,-8)),b=g.spawn('brute',new V(0,0,-18))
  g.player.s.crit=0
  g.rail()
  assert.equal(a.hp,a.max)
  g.rail(true)
  assert.equal(a.max-a.hp,36)
  assert.ok(Math.abs(b.max-b.hp-50.4)<1e-7)
})
test('rolling protects briefly and coyote jump only fires once',()=>{
  const g=setup(),u=g.player
  g.tick(dt,input(['KeyQ','KeyD']))
  g.hurt(u,60)
  assert.equal(u.hp,110)
  for(let j=0;j<45;j++)g.tick(dt,input())
  g.hurt(u,10);assert.equal(u.hp,100);assert.ok(u.p.x>9)
  u.p.y=1.5;g.tick(dt,input())
  g.tick(dt,input(['Space']))
  assert.ok(u.vy>12)
  let v=u.vy;g.tick(dt,input(['Space']));assert.ok(u.vy<v)
})
test('seeker disc makes six escalating hits, then stops',()=>{
  const g=setup('kite')
  g.player.s.crit=0
  g.spawn('brute',new V(0,0,-8));g.spawn('brute',new V(3,0,-11))
  g.skills(dt,input(['M2']))
  for(let j=0;j<140;j++)g.tickShots(dt)
  assert.equal(g.shots.length,0)
  assert.ok(Math.abs(g.record.damage-30*(1.1**6-1)/.1)<1e-6)
})
test('Kite can phase up and confirm a ground-targeted rain',()=>{
  const g=setup('kite')
  g.view.pitch=1.35;g.setCamera();g.tick(dt,input(['KeyQ']))
  assert.ok(g.player.p.y>15)
  g.tick(dt,input(['KeyR']));assert.equal(g.player.aim,true)
  g.tick(dt,input(['M0']))
  assert.equal(g.zones[0].type,'rain');assert.equal(g.zones[0].p.y,0)
})
test('Rig charges eight shots; a dome blocks inbound but not interior shots',()=>{
  const g=setup('rig')
  for(let i=0;i<181;i++)g.skills(dt,input(['M0'],[]))
  g.skills(dt,input())
  assert.equal(g.shots.length,8)
  g.shots=[]
  g.movePlayer(dt,input(['KeyQ']))
  const m=g.spawn('sniper',new V(0,0,-11))
  g.hostile(m,g.player,20,10)
  for(let i=0;i<60;i++)g.tickShots(dt)
  assert.equal(g.player.hp,130)
  m.p.z=-4;g.hostile(m,g.player,20,10)
  for(let i=0;i<30;i++)g.tickShots(dt)
  assert.equal(g.player.hp,120)
})
test('two live turret inventories, independent counters and bounded nested proc chains',t=>{
  const g=setup('rig')
  g.skills(dt,input(['KeyR']));g.skills(dt,input(['KeyR']));g.skills(dt,input(['KeyR']))
  assert.equal(g.allies.length,2)
  for(let id of [0,10,11,18,23])g.give(id)
  for(const a of g.allies)assert.deepEqual(a.inv,g.player.inv)
  const m=g.spawn('golem',new V(0,0,-8))
  g.spawn('golem',new V(0,0,-12))
  t.mock.method(Math,'random',()=>.001)
  g.hit(m,10,1,g.allies[0])
  assert.ok(g.shots.length>0)
  for(let j=0;j<240;j++)g.tickShots(dt)
  assert.equal(g.shots.length,0)
  assert.equal(g.allies[1].counter,0);assert.equal(g.player.counter,0)
  assert.ok(g.allies[0].counter>1)
  assert.ok(g.record.damage>60)
})
test('actual biome collision grids connect spawn to every gate',()=>{
  for(let stage=1;stage<=5;stage++){
    const g=setup()
    g.land=world(stage,127)
    g.player.p.copy(g.land.start);g.bake()
    for(const p of g.land.gates){
      assert.equal(g.solid(p,.4,1.7),undefined)
      g.flowTo(p)
      const cell=Math.round(p.x/2)+43+(Math.round(p.z/2)+43)*87
      assert.notEqual(g.flow.prev[cell],-1)
    }
    g.land.dispose()
  }
})
test('the stage-five gate needs time inside and guardian death; looping raises threat',()=>{
  const g=setup()
  g.load(5);g.enemies=[];g.spawnTimer=1000
  g.near=g.props[0];g.interact()
  g.boss.stun=200
  for(let j=0;j<90;j++)g.tick(dt,input())
  assert.equal(g.charge,0)
  g.player.p.copy(g.gate)
  for(let j=0;j<8101;j++)g.tick(dt,input())
  assert.equal(g.charge,90);assert.equal(g.event,'hold')
  g.hit(g.boss,1e8,0);g.tick(dt,input());g.tick(dt,input(['KeyE']))
  assert.equal(g.menu.type,'route')
  let before=g.threat
  g.choose(1)
  assert.equal(g.loop,1);assert.equal(g.stage,1);assert.ok(g.threat>before)
})
test('three-phase citadel strips stacks and equipment, returns them by damage, then allows extraction',()=>{
  const g=setup()
  g.load(6)
  for(let id of [0,0,0,1,1,23,28])g.give(id)
  const b=g.boss,gear=g.player.inv.slice()
  g.hit(b,1e7,0);assert.equal(b.phase,2)
  b.guard=0;g.hit(b,1e7,0);assert.equal(b.phase,3)
  assert.deepEqual(g.player.inv,blank())
  b.guard=0;g.hit(b,b.max*.36,0,g.player,7)
  assert.ok(b.vault.length>0&&b.vault.length<7)
  g.hit(b,1e7,0);assert.deepEqual(g.player.inv,gear)
  assert.equal(g.escape,60);g.tick(dt,input(['KeyE']))
  assert.equal(g.win,true)
})
test('armed mines triple their burst and recharge one stock at a time',()=>{
  const g=setup('rig'),u=g.player
  u.s.crit=0
  g.skills(dt,input(['M2']))
  const p=g.zones[0].p
  for(let i=0;i<285;i++)g.tickZones(dt)
  const m=g.spawn('brute',p.clone().add(new V(4,0,0)))
  g.tickZones(dt)
  assert.equal(m.max-m.hp,9*14)
  assert.equal(u.stocks[1],3)
  g.skills(dt,input(['M2']))
  for(let i=0;i<721;i++)g.friend(u,dt)
  assert.equal(u.stocks[1],3)
  assert.ok(u.cd[1]>7.9)
})
test('attack speed increases both overdrive count and cadence',()=>{
  const g=setup()
  const u=g.player
  for(let i=0;i<4;i++)g.give(0)
  g.skills(dt,input(['KeyR']))
  assert.equal(u.burst,9)
  assert.ok(u.next<.055)
  assert.equal(u.cd[3],9)
})
test('scrap is spent before a random same-tier item; shop consumes only one choice',()=>{
  const g=setup()
  g.give(0);g.give(1)
  const use=type=>{
    g.near=g.props.find(o=>o.type===type)
    g.interact()
  }
  use('scrap');g.choose(1)
  const printer=g.props.find(o=>o.type==='printer');printer.id=2
  use('printer')
  assert.equal(g.scrap[0],0);assert.equal(g.player.inv[0],1);assert.equal(g.player.inv[2],1)
  use('shop')
  const market=g.near,id=g.menu.choices[2]
  g.choose(id)
  assert.ok(market.used);assert.equal(g.gold,0);assert.equal(g.player.inv[id],1)
})
test('reserved elite eventually spawns even with a low continuous income',()=>{
  const g=setup()
  g.spawnTimer=g.budget=0
  g.order={kind:'brute',elite:'volt',cost:42}
  for(let i=0;i<700;i++)g.direct(dt)
  assert.equal(g.enemies.length,0)
  for(let i=0;i<50;i++)g.direct(dt)
  assert.equal(g.enemies[0].elite,'volt')
})
