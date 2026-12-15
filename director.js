import {Vector3 as V} from 'three/webgpu'
import {Combat,flat,mid,clamp,pick,blank} from './combat.js'
import {bossNames} from './kits.js'

// height, hit radius, health, speed, damage, director cost
const species={
  mite:[1.3,.88,36,5.3,8,7], wisp:[1.5,1,34,4,8,10],
  brute:[3,1.5,130,3.9,18,21], sniper:[2,1,66,3.5,14,15], hoarder:[3,1.6,330,3,21,45],
  golem:[9,3.7,1120,3.3,22,0], jelly:[8,3.7,940,3,18,0], worm:[9,3.4,1080,6,19,0],
  regent:[6,2.8,1150,6,19,0]
}
export class Director extends Combat {
  floor(p){return this.land.height(p.x,p.z)}
  // Spatial hash used by camera, ballistic traces and locomotion.
  bake(){
    this.cells=new Map()
    for(const s of this.land.solids){
      let r=s.r+2
      for(let a=Math.floor((s.x-r)/5);a<=Math.floor((s.x+r)/5);a++)
        for(let b=Math.floor((s.z-r)/5);b<=Math.floor((s.z+r)/5);b++){
          const k=a*1000+b
          if(!this.cells.has(k))this.cells.set(k,[])
          this.cells.get(k).push(s)
        }
    }
    this.flow=null
  }
  solid(p,r=0,h=0){
    return this.cells.get(Math.floor(p.x/5)*1000+Math.floor(p.z/5))?.find(s=>
      p.y+h>s.bottom&&p.y<s.top&&(p.x-s.x)**2+(p.z-s.z)**2<(r+s.r)**2)
  }
  trace(origin,dir,range,step=.42){
    const a=origin.clone()
    for(let d=step;d<=range;d+=step){
      a.addScaledVector(dir,step)
      if(this.solid(a)||a.y<this.floor(a))return Math.max(.1,d-step)
    }
    return range
  }
  move(p,v,dt,r=.42,h=1.8,step=.7){
    let x=p.x,z=p.z
    p.x+=v.x*dt;p.z+=v.z*dt
    const len=Math.hypot(p.x,p.z)
    if(len>83){p.x*=83/len;p.z*=83/len}
    for(let k=0;k<3;k++){
      const s=this.solid(p,r,h)
      if(!s)break
      const a=Math.atan2(p.z-s.z,p.x-s.x)
      p.x=s.x+Math.cos(a)*(s.r+r+.002);p.z=s.z+Math.sin(a)*(s.r+r+.002)
    }
    if(this.floor(p)>p.y+step){
      let nx=p.x
      p.x=x
      if(this.floor(p)>p.y+step){p.z=z;p.x=nx}
      if(this.floor(p)>p.y+step||this.solid(p,r,h)){p.x=x;p.z=z}
    }
  }
  // One reverse flood per player grid cell gives all walkers a shared detour.
  flowTo(p){
    const index=q=>Math.round(q.x/2)+43+(Math.round(q.z/2)+43)*87
    let root=index(this.player.p),k=index(p)
    if(root!==this.flow?.root){
      const prev=new Int32Array(87*87).fill(-1),queue=[root],a=new V()
      prev[root]=root
      for(let i=0;i<queue.length;i++){
        const q=queue[i]
        for(const n of [q-1,q+1,q-87,q+87]){
          if(prev[n]!==-1)continue
          a.set((n%87-43)*2,0,(Math.floor(n/87)-43)*2)
          if(a.lengthSq()>84**2)continue
          a.y=this.floor(a)
          if(!this.solid(a,.54,1.7)){queue.push(n);prev[n]=q}
        }
      }
      this.flow={prev,root}
    }
    const n=this.flow.prev[k]
    if(n<0)return this.player.p
    return new V((n%87-43)*2,0,(Math.floor(n/87)-43)*2)
  }
  free(origin,min,max,r=1){
    const p=new V()
    for(let j=0;j<100;j++){
      const a=Math.random()*6.283,d=min+Math.random()*(max-min)
      p.set(origin.x+Math.cos(a)*d,0,origin.z+Math.sin(a)*d)
      if(p.length()>80)continue
      p.y=this.floor(p)
      if(!this.solid(p,r,2)&&!this.props.some(o=>flat(p,o.p)<4))return p
    }
    return origin.clone()
  }
  spawn(kind,p,elite=''){
    const [h,radius,hp,speed,d]=species[kind],boss=!!bossNames[kind]
    const base=hp*(elite?2.6+this.loop*.32:1)
    const max=base*(1+.26*this.threat)
    if(kind==='jelly'||kind==='wisp')p.y+=4
    const m={kind,p,h,radius,hp:max,max,base,speed,elite,boss,phase:1,stun:0,flash:0,slow:0,guard:0,
      damage:d*(1+.14*this.threat)*(elite?1.6:1),cd:1+Math.random(),special:2,step:0,yaw:0,run:0,time:Math.random()*5}
    this.enemies.push(m)
    this.burst(mid(m),elite?0xff745d:0xc2a6ff,14,1.2)
    if(boss)this.boss=m
    return m
  }
  direct(dt){
    if(this.stage===6||this.event==='clear')return
    const hold=this.event==='hold'
    this.budget+=dt*(5.1+.7*this.threat)*(hold?1.52:1)
    this.spawnTimer-=dt
    if(this.spawnTimer>0||this.enemies.length>=32)return
    // Reserve a spawn before paying for it. Buying whatever is affordable
    // each frame would spend every early credit on the cheapest crawler.
    if(!this.order){
      const pool=['mite','mite','mite','wisp','wisp','brute','sniper']
      if(this.loop)pool.push('hoarder')
      const kind=pick(pool)
      const elite=Math.random()<Math.min(.67,.11+this.threat*.025)?pick(['fire','ice','volt']):''
      this.order={kind,elite,cost:species[kind][5]*(elite?2:1)}
    }
    const {kind,elite,cost}=this.order
    if(cost>this.budget)return
    this.order=null;this.budget-=cost
    this.spawnTimer=.5+Math.random()*.68
    this.spawn(kind,this.free(this.player.p,hold?19:25,hold?36:44),elite)
  }
  nextPhase(m){
    m.phase++;m.hp=m.max;m.guard=1.6;m.cd=2;m.special=1.7;m.dash=m.warning=null
    m.p.set(0,0,0);m.p.y=this.floor(m.p)
    this.shots=[];this.zones=this.zones.filter(z=>!z.m)
    if(m.phase===2){
      this.notice('PHASE II   /   Jump the rotating blades',4)
      for(let i=0;i<5;i++)this.spawn(i%2?'brute':'wisp',this.free(m.p,12,32),'volt')
    }else{
      this.notice('PHASE III   /   Deal damage to recover your gear',5);this.sound('steal')
      const u=this.player
      m.stolen=u.inv.slice();m.vault=[]
      for(let id=0;id<32;id++){
        for(let j=0;j<u.inv[id];j++)m.vault.push(id)
      }
      m.total=m.vault.length
      u.inv.fill(0);this.refresh()
    }
  }
  reclaim(m){
    const keep=Math.max(0,Math.floor(m.total*m.hp/m.max))
    if(keep>=m.vault.length)return
    while(m.vault.length>keep){
      const id=m.vault.pop()
      m.stolen[id]--;this.player.inv[id]++
    }
    this.sound('chest');this.refresh()
  }
  wave(m){
    this.zone('wave',m.p,1,3.6,{m,d:m.damage*1.27,hit:new Set()})
    this.sound('slam');this.out('shake',.28);this.burst(m.p,0xff692d,24,3)
  }
  updateEnemy(m,dt){
    if(m.hp<=0)return
    const max=m.base*(1+.26*this.threat)
    m.hp*=max/m.max
    m.max=max
    m.damage=species[m.kind][4]*(1+.14*this.threat)*(m.elite?1.6+.1*this.loop:1)
    if(m.ignite){
      const f=m.ignite
      f.time-=dt;f.tick-=dt
      if(f.tick<=0){f.tick+=.5;this.burst(mid(m),0xff6933,6);this.hit(m,f.d,0,f.u,7)}
      if(f.time<=0)m.ignite=null
    }
    m.stun-=dt;m.flash-=dt;m.slow-=dt;m.guard-=dt;m.fire=Math.max(0,(m.fire||0)-dt)
    if(m.stun>0||m.guard>0||m.hp<=0)return
    const p=m.p,kind=m.kind,air=kind==='wisp'||kind==='jelly',boss=m.boss
    let u=this.player,d=flat(p,u.p)
    if(!boss)for(const a of this.allies)if(a.hp>0&&flat(p,a.p)<d*.8){u=a;d=flat(p,a.p)}
    const stolen=m.stolen||empty
    m.time+=dt;m.cd-=dt*(1+.15*stolen[0]+.25*stolen[24]);m.special-=dt/.85**stolen[14]
    if(m.stolen)m.hp=Math.min(m.max,m.hp+dt*(2*stolen[6]+3*stolen[22])*.5**stolen[26])
    const ranged=air||kind==='sniper'||kind==='hoarder'||boss
    const reach=air?17:kind==='sniper'?23:kind==='hoarder'?14:boss?6:kind==='brute'?3:2
    let v=u.p.clone().sub(p);v.y=0;v.normalize()
    m.yaw=Math.atan2(-v.x,-v.z)
    if(kind==='regent'&&m.phase===1&&m.special<=.65&&!m.warning){
      m.warning=v.clone()
      const a=p.clone();a.y+=.4
      this.line(a,a.clone().addScaledVector(v,31),0xff5344,.6,.68)
      this.sound('enemy')
    }
    if(m.warning&&m.special>0){m.run=0;m.fire=.16;return}
    if(m.dash){
      this.move(p,m.dash,dt,1,4,6);p.y=this.floor(p)
      if((m.dashTime-=dt)<0||d<3){m.dash=null;this.wave(m)}
      return
    }
    if(d>reach||air){
      const probe=p.clone().addScaledVector(v,2.2)
      if(!air&&!boss&&(m.detour>0||this.solid(probe,.7,1.8)||this.floor(probe)>p.y+1.7)){
        m.detour=m.detour>0?m.detour-dt:1
        v.copy(this.flowTo(p)).sub(p);v.y=0;v.normalize()
      }
      if(air&&d<=reach)v.set(v.z,0,-v.x)
      for(const other of this.enemies){
        if(other===m)continue
        const dist=flat(p,other.p)
        if(dist>0&&dist<Math.min(3,m.radius+other.radius)){
          v.x+=(p.x-other.p.x)/dist*.68;v.z+=(p.z-other.p.z)/dist*.68
        }
      }
      const speed=m.speed*(m.slow>0?.44:1)*(1+.14*stolen[2]+.25*stolen[24])
      this.move(p,v.normalize().multiplyScalar(speed),dt,boss?1.4:.52,m.h,boss||air?20:3)
      m.run=1
    }else m.run=0
    const targetY=this.floor(p)+(air?4.7+Math.sin(m.time*1.6)*1.4:0)
    p.y+=clamp(targetY-p.y,-dt*16,dt*14)
    if(m.special<=0){
      m.special=boss?5.8:3.5
      if(m.elite==='fire')this.zone('fire',p,3.6,4,{d:m.damage*.28})
      if(m.elite==='volt')for(const a of [-.17,0,.17])this.hostile(m,u,20,m.damage*.62,a)
      if(kind==='regent'){
        if(m.phase===2){
          this.zone('spokes',p,90,5.8,{m,angle:0,d:m.damage,hit:new Set()});this.sound('slam')
        }else if(m.phase===1){m.dash=m.warning.multiplyScalar(40);m.warning=null;m.dashTime=.72;this.sound('enemy')}
        else if(stolen[29])for(let i=-5;i<=5;i++)this.hostile(m,u,19,m.damage*.55,i*.11)
        else if(stolen[30]){u.chill=5;this.blast(u.p,6,0x69dfff)}
        else if(stolen[31]){m.hp*=.75;this.wave(m);this.reclaim(m)}
        else if(stolen[28])m.hp=Math.min(m.max,m.hp+m.max*.04)
        else this.wave(m)
      }
      if(kind==='worm'){
        const q=this.free(u.p,5,10,2);this.line(p,q,0xff7242,1,.28);p.copy(q)
        this.zone('fire',p,6,4,{d:m.damage*.25});this.wave(m)
      }
      if(kind==='golem'||kind==='jelly')this.wave(m)
    }
    if(m.cd<=0){
      if(ranged&&d<56){
        this.sound('enemy');m.fire=.26
        const n=kind==='jelly'?5:kind==='regent'?3:boss||kind==='hoarder'?1:0
        for(let j=-n;j<=n;j++)this.hostile(m,u,kind==='sniper'?31:boss?22:14,m.damage*(n?.68:1),j*.125)
        m.cd=boss?1.7:kind==='sniper'?3.3:2.7
      }else if(!ranged&&d<reach+.25&&Math.abs(p.y-u.p.y)<2.4){
        this.hurt(u,m.damage,m);this.line(mid(m),mid(u),0xff7451,.1,.11);m.cd=1.55;m.fire=.22
      }
    }
  }
}
const empty=blank()
