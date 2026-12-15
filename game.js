import {Vector3 as V,Ray} from 'three/webgpu'
import {Director} from './director.js'
import {flat,mid,clamp,pick,blank,stats} from './combat.js'
import {kits} from './kits.js'
import {items} from './loot.js'

const prices={small:15,large:38,relic:95,shop:25,drone:30,chance:12}
export const labels={small:'Supply cache',large:'Armored cache',relic:'Relic vault',shop:'Tri-market',drone:'Repair drone',
  chance:'Fortune shrine',blood:'Blood shrine · 40% HP',combat:'Challenge shrine',scrap:'Scrapper',ship:'Board rescue ship'}
function friendly(kind,p,inv=blank()){
  return {kind,p,inv,h:kind==='drone'?1:kind==='turret'?1.6:2.1,fire:0,cd:[0,0,0,0,0],
    counter:0,hp:0,yaw:0,chill:0,burn:0,iframes:0}
}
export class Game extends Director{
  constructor(kind,out,makeWorld){
    super()
    this.out=out;this.makeWorld=makeWorld;this.kit=kits[kind]
    this.player=friendly(kind,new V())
    this.record={damage:0,kills:0,items:0,stages:0}
    this.elapsed=this.loop=this.xp=this.threat=0;this.level=1;this.gold=25;this.scrap=blank()
    this.allies=[]
    this.load(1)
  }
  notice(text,duration=2.4){this.out('notice',text,duration)}
  end(win){
    if(this.ended)return
    this.ended=true;this.win=win;this.sound(win?'win':'loss')
    this.out('end')
  }
  refresh(){
    for(const u of [this.player,...this.allies]){
      const growth=this.level-1, ratio=u.s?u.hp/u.s.max:1
      u.s=stats(u.inv,(u.kind==='drone'?65:this.kit.hp)*(1+.3*growth),this.kit.damage*(1+.2*growth))
      u.hp=u.s.max*ratio
      u.gear=u.inv.flatMap((n,id)=>n?[id]:[])
    }
    this.out('inventory')
  }
  load(stage){
    this.stage=stage;this.land=this.makeWorld(stage,Math.floor(Math.random()*1e7));this.bake()
    this.enemies=[];this.props=[];this.shots=[];this.zones=[]
    this.event=stage===6?'duel':'search';this.charge=0;this.boss=null;this.escape=0
    this.target=this.near=this.menu=this.gate=null;this.stageTime=0
    const u=this.player
    Object.assign(u,{vy:0,ground:true,jumps:0,coyote:.14,yaw:0,cd:[0,0,0,0,0],stocks:[0,4,1,2],burn:0,chill:0,
      roll:0,burst:0,hover:0,aim:false,charging:0,iframes:2,pad:0})
    u.p.copy(this.land.start)
    this.allies=this.allies.filter(a=>a.kind==='drone'&&a.hp>0)
    for(const a of this.allies)a.p.copy(u.p)
    this.refresh();u.hp=u.s.max
    this.view={yaw:0,pitch:-.135,origin:new V(),dir:new V(),focus:new V()}
    this.setCamera()
    this.budget=25;this.spawnTimer=0;this.order=null
    this.stageThreat=this.record.stages*1.35+this.loop*1.5
    this.threat=this.elapsed/72+this.stageThreat
    if(stage===6){
      const p=new V();p.y=this.floor(p)
      this.spawn('regent',p)
      this.props.push({type:'ship',p:u.p.clone().add(new V(0,0,6))})
    }else{
      this.gate=pick(this.land.gates).clone()
      this.props.push({type:'gate',p:this.gate})
      this.scatter()
      if(this.loop)this.spawn('hoarder',this.free(this.gate,6,18,2),pick(['volt','ice','fire']))
      for(const x of [-8,4,14]){
        let p=u.p.clone().add(new V(x,0,-22-Math.abs(x)))
        p.y=this.floor(p)
        if(this.solid(p,1,2)||flat(p,new V())>80)p=this.free(u.p,20,30)
        this.spawn(x===14?'wisp':'mite',p)
      }
    }
    for(let p of this.land.pads)this.props.push({type:'pad',p})
    this.out('stage');this.notice(this.land.name,3)
  }
  randomItem(tier){
    return pick(items.flatMap((it,id)=>it.tier===(tier??0)&&id<28?[id]:[]))
  }
  scatter(){
    // The scene director buys a guaranteed starter set, then rolls extras.
    let credit=108+this.stage*4
    const pool={small:3,large:6,relic:14,shop:6,drone:5,chance:4,blood:3,combat:4,printer:4,scrap:4}
    const queue=Object.keys(pool)
    while(credit>=3){
      const type=queue.shift()||pick(Object.keys(pool).filter(k=>pool[k]<=credit))
      credit-=pool[type]
      let p=this.free(this.player.p,7,76)
      if(this.props.length===1){
        const a=this.player.p.clone().add(new V(2,0,-5));a.y=this.floor(a)
        if(!this.solid(a,1,2))p=a
      }else if(this.props.length>11)p=this.free(new V(),4,78)
      let id=this.randomItem(Math.random()<.72?0:1)
      if(type==='shop')id=pick([28,29,30,31])
      this.props.push({type,p,id,price:prices[type],tries:0})
    }
  }
  give(id){
    let i=this.player.inv
    if(id>=28){i.fill(0,28);this.player.cd[4]=0}
    i[id]++;this.record.items++;this.refresh();this.sound('chest');this.out('item',id)
  }
  prompt(o){
    if(!o)return ''
    if(o.type==='gate')return this.event==='clear'?'Enter sky gate':'Ignite sky gate'
    if(o.type==='printer')return `Print ${items[o.id].name} · trade 1`
    return labels[o.type]+(o.price?`  /  $${o.price}`:'')
  }
  interact(){
    let o=this.near
    if(!o)return
    const {p,type,id,price}=o,u=this.player
    if(price>this.gold){this.notice('Need more credits');this.sound('error');return}
    if(type==='gate'){
      if(this.event==='clear'){
        if(this.stage===5)this.menu={type:'route'}
        else this.load(this.stage+1)
      }else if(this.event==='search'){
        this.event='hold';o.active=true;this.sound('gate')
        this.spawn(['golem','jelly','worm'][(this.stage-1)%3],this.free(p,13,20,2))
        this.notice('Hold the red circle for 90 seconds',3)
      }
      return
    }
    if(type==='ship'){this.end(true);return}
    if(type==='shop'){this.menu={type,o,choices:[this.randomItem(0),this.randomItem(1),id]};return}
    if(type==='scrap'){
      const choices=u.gear.filter(k=>k<28)
      if(!choices.length){this.notice('No passive items');return}
      this.menu={type,o,choices};return
    }
    if(type==='printer'){
      const tier=items[id].tier,pool=u.gear.filter(k=>k<28&&k!==id&&items[k].tier===tier)
      if(this.scrap[tier])this.scrap[tier]--
      else if(pool.length)u.inv[pick(pool)]--
      else{this.notice(`Need ${tier?'uncommon':'common'} gear or scrap`);return}
      this.give(id);return
    }
    const roll=Math.random()
    if(type==='blood'){
      if(u.hp<=.4*u.s.max){this.notice('Health too low');return}
      u.hp-=.4*u.s.max;this.gold+=42;this.notice('+42 credits');this.sound('hurt')
    }
    if(type==='chance'){
      this.gold-=price;o.price+=6
      if(roll>.52){this.sound('error');this.notice('No reward');return}
      this.give(this.randomItem(pick([0,0,1,4])));o.used=++o.tries>=2;return
    }
    if(type==='combat'){
      for(let j=0;j<5;j++)this.spawn(pick(['mite','brute','wisp']),this.free(p,8,19),j===0?'fire':'')
      this.notice('Ambush  /  Defeat the pack for credits')
    }
    if(type==='small')this.give(this.randomItem(roll<.73?0:roll<.97?1:2))
    if(type==='large')this.give(this.randomItem(roll<.78?1:roll<.94?2:4))
    if(type==='relic')this.give(this.randomItem(2))
    if(type==='drone')this.deploy('drone',p.clone())
    this.gold-=price||0;o.used=true;this.burst(p,0xffbd44,18)
  }
  choose(id){
    const {o,type,choices}=this.menu;this.menu=null
    if(id===null)return
    if(type==='route'){
      if(id===1)this.loop++
      this.load(id);return
    }
    if(!choices.includes(id))return
    if(type==='shop'){o.used=true;this.gold-=o.price;this.give(id)}
    if(type==='scrap'){
      this.player.inv[id]--;this.scrap[items[id].tier]++
      this.refresh();this.sound('chest');this.notice(`${items[id].name} scrapped`)
    }
  }
  deploy(kind,p){
    const turret=kind==='turret',same=this.allies.filter(a=>a.kind===kind)
    if(same.length>=(turret?2:4))this.allies.splice(this.allies.indexOf(same[0]),1)
    this.allies.push(friendly(kind,p,turret?this.player.inv:blank()))
    this.refresh();this.sound('deploy')
  }
  setCamera(){
    const {yaw,pitch,origin,dir,focus}=this.view
    dir.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
    focus.copy(this.player.p);focus.y+=1.63
    const offset=dir.clone().multiplyScalar(-5.2).add(new V(Math.cos(yaw)*.91,.38,-Math.sin(yaw)*.91))
    const length=offset.length()
    offset.normalize()
    const d=this.trace(focus,offset,length,.22)
    origin.copy(focus).addScaledVector(offset,Math.max(.2,d-.1))
  }
  movePlayer(dt,input){
    let {held,pressed}=input,u=this.player,{yaw,dir}=this.view
    const forward=new V(-Math.sin(yaw),0,-Math.cos(yaw)),side=new V(-forward.z,0,forward.x)
    let move=forward.clone().multiplyScalar(+held.has('KeyW')-held.has('KeyS')).addScaledVector(side,+held.has('KeyD')-held.has('KeyA')).normalize()
    u.run=move.length()
    u.yaw=yaw;u.pad-=dt
    if(pressed.has('KeyQ')&&u.cd[2]<=0){
      this.cool(2)
      if(u.kind==='flare'){
        u.roll=.46;u.iframes=.38;u.vector=u.run?move:forward;this.sound('roll')
      }else if(u.kind==='kite'){
        const before=u.p.clone()
        u.p.addScaledVector(dir,17*u.s.speed)
        for(let i=0;i<20&&(this.solid(u.p,.45,2)||flat(u.p,new V())>82);i++)u.p.lerp(before,.22)
        u.p.y=Math.min(u.p.y,38+this.floor(u.p));u.vy=0;u.iframes=.28
        this.line(before,u.p,0x5affef,.6,.23);this.sound('blink')
      }else{this.zone('shield',u.p,10,15);this.sound('shield')}
    }
    const sprint=held.has('ShiftLeft')||held.has('ShiftRight')
    const speed=8.2*u.s.speed*(sprint&&(u.kind!=='flare'||!held.has('M0'))?1.48:1)*(u.chill>0?.56:1)
    u.velocity=move.clone().multiplyScalar(speed)
    if(u.roll>0){u.roll=Math.max(0,u.roll-dt);this.move(u.p,u.vector,dt*23)}
    else this.move(u.p,move,dt*speed)
    if(pressed.has('Space')&&(u.coyote>0||u.jumps<u.inv[13])){
      if(u.coyote<=0)u.jumps++
      u.coyote=0;u.vy=13.2;this.sound('jump')
    }
    for(const pad of this.land.pads)if(u.pad<=0&&u.p.distanceTo(pad)<1.9){
      u.vy=28;u.pad=1.2;this.sound('pad');this.burst(pad,0x5fffea,30,2)
    }
    if(u.hover>0){u.hover-=dt;u.vy=0}
    else u.vy-=dt*(u.kind==='kite'&&held.has('Space')&&u.vy<0?16:29)
    const y=u.p.y
    u.p.y+=u.vy*dt
    if(u.vy>0&&this.solid(u.p,.4,1.8)){u.vy=0;u.p.y=y}
    let floor=this.floor(u.p)
    const roof=this.solid(u.p,.4,.02)
    if(roof&&roof.top<=y+.08)floor=Math.max(floor,roof.top)
    u.ground=u.p.y<=floor+.002;u.coyote-=dt
    if(u.ground){u.p.y=floor;u.vy=0;u.jumps=0;u.coyote=.125}
    this.setCamera()
  }
  cool(k){
    const u=this.player
    if(u.kind==='rig'&&(k===1||k===3)){
      u.stocks[k]--
      if(u.cd[k]>0)return
    }
    u.cd[k]=this.kit.skills[k][1]*u.s.cooldown
  }
  rail(pierce=false,stun=false){
    const u=this.player,{dir,origin,yaw}=this.view
    const ray=new Ray(origin,dir),hits=[]
    let range=pierce?142:this.trace(origin,dir,116)
    for(let m of this.enemies){
      const c=mid(m),d=c.clone().sub(origin).dot(dir)
      const radius=m.radius+(pierce?.88:.22)
      if(d<=0||d-radius>range)continue
      const closest=ray.at(d,new V())
      c.y+=clamp(closest.y-c.y,-m.h*.25,m.h*.25)
      if(c.distanceToSquared(closest)<radius**2)hits.push({m,d})
    }
    hits.sort((a,b)=>a.d-b.d)
    u.right=!u.right
    const muzzle=mid(u).add(new V(Math.cos(yaw),0,-Math.sin(yaw)).multiplyScalar(u.right?.48:-.48)).addScaledVector(dir,.88)
    muzzle.y+=.35
    if(!pierce&&hits.length)range=hits[0].d
    const end=ray.at(range,new V())
    this.line(muzzle,end,pierce?0x4ffeff:0xffdc86,pierce?.29:.044,pierce?.21:.074)
    this.burst(muzzle,0xffb136,5,.35);this.burst(end,0xffd777,6,.53)
    this.sound(pierce?'pierce':stun?'barrage':'shot');u.fire=.305
    this.out('shake',pierce?.135:.024)
    for(const [j,{m,d}] of hits.entries()){
      const factor=pierce?3+1.2*j:stun?1:clamp(1-(d-30)*.012,.54,1)
      this.hit(m,u.s.damage*factor,1,u,0,stun?.9:0)
      if(!pierce)break
    }
  }
  useEquipment(u){
    let id=u.gear.find(k=>k>=28)
    if(!id||u.cd[4]>0)return
    u.cd[4]=[15,20,30,18][id-28]*u.s.cooldown
    if(id===28)this.heal(u,u.s.max*.5)
    if(id===29){
      const pool=this.centerTargets(u.p,80)
      if(pool.length)for(let i=0;i<12;i++)this.seek('rocket',mid(u),pick(pool),u.s.damage*2,1,u)
    }
    if(id===30)for(const t of this.enemies)t.stun=5
    if(id===31){
      u.hp*=.75
      for(const t of this.centerTargets(u.p,27))this.hit(t,20*u.s.damage,1,u)
    }
    this.sound('shield');this.blast(mid(u),id===31?27:6,0x4fcaff)
  }
  skills(dt,{held,pressed}){
    const u=this.player,{dir,origin}=this.view,attack=held.has('M0')||pressed.has('M0'),rate=u.s.rate
    const ready=k=>u.kind==='rig'&&(k===3||k===1)?u.stocks[k]>0:u.cd[k]<=0
    const point=d=>{
      const q=u.p.clone().addScaledVector(dir,d);q.y=this.floor(q)
      return this.solid(q,.6,2)||flat(q,new V())>82?u.p.clone():q
    }
    if(pressed.has('KeyF'))this.useEquipment(u)
    if(u.roll>0)return
    if(u.kind==='kite'){
      this.target=this.closest(u.p,60)
      if(u.aim){
        const p=origin.clone().addScaledVector(dir,this.trace(origin,dir,52))
        p.y=this.floor(p);u.reticle=p
        if(pressed.has('M0')||pressed.has('KeyR')||u.hover<=0){
          this.zone('rain',p,8,6);u.aim=false;u.hover=0
        }
        return
      }
    }
    if(pressed.has('KeyR')&&ready(3)){
      this.cool(3)
      if(u.kind==='flare'){u.burst=Math.round(6*rate);u.next=0}
      if(u.kind==='kite'){
        u.aim=true;u.hover=4;u.p.y+=9;this.view.pitch=-.67;this.sound('blink')
        this.setCamera()
        u.reticle=point(12)
        this.notice('Aim cloudburst');return
      }
      if(u.kind==='rig')this.deploy('turret',point(3.6))
    }
    if(pressed.has('M2')&&ready(1)&&(u.kind!=='kite'||this.target)){
      this.cool(1)
      if(u.kind==='flare')this.rail(true)
      if(u.kind==='kite'){this.seek('disc',mid(u),this.target,2.5*u.s.damage,.8);this.sound('bounce')}
      if(u.kind==='rig'){
        const mines=this.zones.filter(z=>z.type==='mine')
        if(mines.length>=4)mines[0].life=0
        this.zone('mine',point(4),2,180);this.sound('mine')
      }
    }
    if(u.burst>0){
      u.next-=dt
      if(u.next<=0){this.rail(false,true);u.next+=.094/rate;u.burst--}
      return
    }
    if(!ready(0))return
    if(u.kind==='flare'&&attack){this.rail();u.cd[0]+=1/(6*rate)}
    if(u.kind==='kite'&&attack&&this.target){
      this.seek('arrow',mid(u),this.target,1.5*u.s.damage)
      this.sound('bow');u.fire=.39;u.cd[0]+=.5/rate
    }
    if(u.kind==='rig'){
      if(attack){
        if(!u.charging)this.sound('charge')
        u.charging+=dt*rate
      }
      if(u.charging&&(!attack||u.charging>=3)){
        const n=Math.min(8,1+Math.floor(u.charging*3.5))
        for(let j=0;j<n;j++){
          const p=mid(u);p.y+=.28
          const v=origin.clone().addScaledVector(dir,Math.max(6,this.trace(origin,dir,35))).sub(p).normalize().multiplyScalar(31)
          v.add(new V(Math.random()*3-1.5,4+j*.24,Math.random()*3-1.5))
          this.shots.push({type:'bomb',p,v,bounces:0,d:u.s.damage,life:2.6})
        }
        this.sound('grenade');u.charging=0;u.fire=.2;u.cd[0]=.7/rate
      }
    }
  }
  friend(u,dt){
    u.fire-=dt;u.iframes-=dt;u.burn-=dt;u.chill-=dt
    if(u.burn>0&&Math.floor((u.burn+dt)*2)!==Math.floor(u.burn*2))this.hurt(u,2)
    if(u.hp<=0)return
    this.heal(u,u.s.regen*dt)
    for(let k=0;k<5;k++){
      u.cd[k]=Math.max(k===0?-dt:0,u.cd[k]-dt)
      if(u.kind==='rig'&&(k===1||k===3)&&u.cd[k]<=0){
        const max=k===1?4:2
        if(u.stocks[k]<max&&++u.stocks[k]<max)u.cd[k]=this.kit.skills[k][1]*u.s.cooldown
      }
    }
    if(u===this.player)return
    const drone=u.kind==='drone'
    if(drone){
      const j=this.allies.indexOf(u)
      u.p.lerp(this.player.p.clone().add(new V((j%2?1:-1)*2,3,j)),dt*4)
    }
    const target=this.closest(u.p,drone?31:48)
    if(!target||u.cd[0]>0)return
    const dir=mid(target).sub(mid(u)),d=dir.length()
    if(this.trace(mid(u),dir.normalize(),d)<d-.5)return
    u.yaw=Math.atan2(-dir.x,-dir.z);u.fire=.13
    u.cd[0]=(drone?.63:.32)/u.s.rate
    this.sound('turret');this.line(mid(u),mid(target),0x67ffff,.076)
    this.hit(target,u.s.damage,1,u)
    if(!drone&&u.hp<u.s.max*.8)this.useEquipment(u)
  }
  tick(dt,input){
    if(this.menu||this.ended)return
    this.elapsed+=dt;this.stageTime+=dt
    this.threat=this.elapsed/72+this.stageThreat
    const u=this.player
    if(this.xp>=this.level*24){
      this.xp-=this.level*24;this.level++;this.refresh();this.heal(u,u.s.max*.25)
      this.notice(`Level ${this.level}`);this.sound('level')
    }
    this.friend(u,dt)
    this.movePlayer(dt,input)
    this.near=null
    let closest=Infinity
    for(const o of this.props){
      if(o.used||o.type==='pad'||(o.type==='gate'&&this.event==='hold')||(o.type==='ship'&&!this.escape))continue
      const d=o.p.distanceTo(u.p)
      if(d<(o.type==='ship'?9:o.type==='gate'?6:3.8)&&d<closest){this.near=o;closest=d}
    }
    if(input.pressed.has('KeyE')&&this.near){this.interact();return}
    this.skills(dt,input)
    for(const a of this.allies)this.friend(a,dt)
    this.direct(dt)
    for(const m of this.enemies)this.updateEnemy(m,dt)
    this.tickShots(dt);this.tickZones(dt)
    this.enemies=this.enemies.filter(m=>m.hp>0)
    this.allies=this.allies.filter(a=>a.hp>0)
    if(this.event==='hold'){
      if(flat(this.gate,u.p)<24)this.charge=Math.min(90,this.charge+dt)
      if(this.charge>=90&&this.boss.hp<=0){
        this.event='clear';this.record.stages++;this.sound('level');this.notice('Gate stable  /  Enter the sky gate',4)
      }
    }
    if(this.escape>0){
      this.escape-=dt
      if(this.escape<=0)this.end(false)
      else if(this.escape<58&&Math.floor(this.escape)!==Math.floor(this.escape+dt)){
        const point=this.free(u.p,3,12)
        this.zone('frost',point,6,1.3,{d:u.s.max*.22})
        this.burst(point,0xff6c33,24,3);this.out('shake',.16)
      }
    }
  }
}
