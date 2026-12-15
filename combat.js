import {Vector3 as V} from 'three/webgpu'
export const flat=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
export const mid=u=>u.p.clone().add(new V(0,u.h*.51,0))
export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
export const pick=a=>a[Math.floor(Math.random()*a.length)]
export const luck=(chance,n)=>Math.random()<1-(1-Math.min(chance,1))**(n+1)
export const blank=()=>Array(32).fill(0)
export function stats(inv,hp,base){
  const n=inv, glass=2**n[25]
  return {
    max:Math.max(1,(hp+25*n[5]+100*n[22])*(2**n[26])/glass),
    damage:base*(1+.5*n[20])*glass,
    speed:1+.14*n[2]+.25*n[24], rate:1+.15*n[0]+.25*n[24],
    cooldown:.85**n[14],heal:.5**n[26],regen:1.3+2*n[6]+3*n[22],
    block:1-1/(1+.15*n[4]),crit:.01+.1*n[1]
  }
}
const ARC=1,MISSILE=2,NOVA=4
export class Combat {
  sound(name){this.out('sound',name)}
  burst(p,col,n=10,size=1){this.out('burst',p,col,n,size)}
  line(a,b,col,width=.04,time=.09){this.out('line',a,b,col,width,time)}
  blast(p,r,col){this.out('blast',p,r,col);this.burst(p,col,14,r*.36)}
  centerTargets(p,r,skip){
    return this.enemies.filter(m=>m.hp>0&&m!==skip&&mid(m).distanceTo(p)<=r+m.radius)
  }
  closest(p,r,skip){
    let target
    for(const m of this.enemies){
      if(m.hp<=0||m===skip)continue
      let d=mid(m).distanceTo(p)
      if(d<r){target=m;r=d}
    }
    return target
  }
  heal(u,amt){u.hp=Math.min(u.s.max,u.hp+amt*u.s.heal)}
  hurt(u,d,src){
    if(!u||u.hp<=0||u.iframes>0||this.ended)return
    const n=u.inv
    if(luck(u.s.block,n[19])){this.out('number',mid(u),'BLOCK','#9affeb');return}
    if(src?.stolen){
      const i=src.stolen
      if(luck(.1*i[1],i[19]))d*=2
      d*= (1+i[20]*.5)*2**i[25]*(src.hp<src.max/2?1+i[27]:1)
      if(i[8]&&flat(u.p,src.p)<13)d*=1+.2*i[8]
      if(i[10]&&luck(.25,i[19])){
        this.out('arc',mid(src),mid(u));d*=1.8
        for(const a of this.allies)if(a!==u&&flat(u.p,a.p)<20)this.hurt(a,d*.45)
      }
      if(i[11]&&luck(.1,i[19]))this.hostile(src,u,28,d*3*i[11])
      if(i[18]){this.blast(mid(u),4,0xff8747);d*=1.6}
      src.hp=Math.min(src.max,src.hp+2*i[7]*.5**i[26])
    }
    if(src?.elite==='ice')u.chill=2
    if(src?.elite==='fire')u.burn=2.5
    u.hp=Math.max(0,u.hp-d)
    if(u===this.player){
      this.out('hurt',Math.min(1,d/u.s.max*4));this.sound('hurt')
      if(u.hp<=0)this.end(false)
    }else if(u.hp<=0)this.blast(mid(u),2,0xff8747)
  }
  // Proc flags travel with the hit (including through delayed missiles).
  // A proc may start a different effect, but never re-enter itself.
  hit(m,amount,coef=1,u=this.player,mask=0,stun=0){
    if(!m||m.hp<=0||this.ended||m.guard>0)return
    let i=u.inv,s=u.s,crit=false
    if(!mask){
      crit=luck(s.crit,i[19])
      if(crit)amount*=2
      if(m.boss)amount*=1+.2*i[16]
      if(flat(u.p,m.p)<=13)amount*=1+.2*i[8]
      if(u.hp<s.max*.5)amount*=1+i[27]
    }
    if(m.stolen){
      const block=1-(1+.15*m.stolen[4])**(-1-m.stolen[19])
      if(luck(Math.min(.65,block),0)){this.out('number',mid(m),'BLOCK','#91fdff');return}
    }
    const q=mid(m)
    m.stun=Math.max(m.stun,m.boss?stun*.08:stun)
    m.flash=.095
    this.record.damage+=Math.min(amount,m.hp)
    m.hp-=amount
    this.out('number',q,Math.round(amount),crit?'#ffdb39':mask?'#91fdff':'#fff')
    if(!mask)this.sound(crit?'crit':'hit')
    if(m.stolen)this.reclaim(m)
    if(m.hp<=0)this.kill(m,u)
    if(!coef)return
    if(u.hp>0)this.heal(u,2*i[7]*coef+(crit&&i[15]?4+4*i[15]:0))
    if(i[23]&&++u.counter%4===0){
      this.out('arc',q.clone().add(new V(0,18,0)),q)
      this.hit(m,2*s.damage*i[23],0,u,7)
    }
    if(i[10]&&!(mask&ARC)&&luck(.25*coef,i[19])){
      this.sound('lightning')
      let from=q
      for(const target of this.centerTargets(q,18+2*i[10],m).slice(0,1+2*i[10])){
        this.out('arc',from,mid(target));from=mid(target)
        this.hit(target,amount*.8,.2,u,mask|ARC)
      }
    }
    if(i[11]&&!(mask&MISSILE)&&luck(.1*coef,i[19])){
      const target=m.hp>0?m:this.closest(q,45)
      if(target)this.seek('rocket',mid(u),target,3*i[11]*amount,1,u,mask|MISSILE)
    }
    if(i[18]&&!(mask&NOVA)){
      const r=2+2*i[18]
      this.blast(q,r,0xff9e4c)
      for(const t of this.centerTargets(q,r))this.hit(t,.6*amount,0,u,mask|NOVA)
    }
  }
  kill(m,u){
    if(m.kind==='regent'&&m.phase<3){this.nextPhase(m);return}
    const i=u.inv,q=mid(m)
    this.record.kills++
    this.gold+=Math.round((m.boss?90:m.elite?20:6)*(1+.25*this.player.inv[9]))
    this.xp+=m.boss?60:m.elite?14:5
    this.sound('kill');this.burst(q,0xff7645,24,1.6)
    if(m.boss){
      if(m.kind==='regent'){this.escape=60;this.notice('CORE COLLAPSE  /  Return to the ship',5)}
      else this.give(pick([22,23,24]))
    }
    if(m.kind==='hoarder')this.give(this.randomItem())
    if(m.elite==='ice')this.zone('frost',m.p,5,1.4,{d:m.damage*2})
    if(i[17]&&u.hp>0)this.heal(u,8*i[17])
    if(u.cd)u.cd=u.cd.map(c=>Math.max(0,c-2*i[21]))
    if(i[3]){
      const r=8+4*i[3]
      this.blast(q,r,0xff6025)
      for(const t of this.centerTargets(q,r)){
        t.ignite={u,time:3,tick:0,d:u.s.damage*(.75+.75*i[3])/6}
      }
    }
    if(i[12])this.zone('pillar',m.p,10+2*i[12],.38,{u,d:u.s.damage*(.7+2.8*i[12])})
  }
  zone(type,p,r,life,extra={}){
    this.zones.push({type,p:p.clone(),r,life,total:life,tick:0,...extra})
  }
  seek(type,p,target,d,coef=1,u=this.player,mask=0,count=0){
    if(type==='rocket')this.sound('missile')
    this.shots.push({type,p:p.clone(),target,d,coef,u,mask,count,life:4,age:0,
      v:new V(Math.random()-.5,1.3,Math.random()-.5).multiplyScalar(15)})
  }
  hostile(m,u,speed,d,spread=0){
    const p=mid(m),v=mid(u).sub(p)
    if((m.kind==='sniper'||m.kind==='regent'||m.elite==='volt')&&u.velocity){
      v.addScaledVector(u.velocity,Math.min(1.05,v.length()/speed)*.94)
    }
    v.normalize().applyAxisAngle(new V(0,1,0),spread).multiplyScalar(speed)
    this.shots.push({type:'hostile',p,v,d,m,life:5})
  }
  tickShots(dt){
    for(const b of this.shots){
      b.life-=dt
      const old=b.p.clone()
      if(b.target){
        b.age+=dt
        if(b.target.hp<=0)b.target=this.closest(b.p,45)
        if(!b.target){b.life=0;continue}
        let delta=mid(b.target).sub(b.p),step=dt*(b.type==='arrow'?78:48)
        if(b.type==='rocket'&&b.age<.18)b.p.addScaledVector(b.v,dt)
        else if(delta.length()<step+b.target.radius){
          b.p.copy(mid(b.target))
          this.hit(b.target,b.d,b.coef,b.u,b.mask)
          if(b.type==='rocket')this.blast(b.p,1.8,0xff8c31)
          if(b.type==='disc'&&b.count<5){
            const t=this.closest(b.p,32,b.target)
            if(t){this.seek('disc',b.p,t,b.d*1.1,.8,b.u,0,b.count+1);this.sound('bounce')}
          }
          b.life=0
        }else b.p.addScaledVector(delta.normalize(),step)
      }else{
        b.p.addScaledVector(b.v,dt)
        if(b.type==='bomb'){
          b.v.y-=23*dt
          const ground=this.floor(b.p)+.2
          if(b.p.y<ground){
            b.p.y=ground;b.v.y=Math.abs(b.v.y)*.65;b.v.multiplyScalar(.84);b.bounces++
            this.sound('bounce')
          }
          if(b.bounces>2||b.life<=0||this.solid(b.p)||this.centerTargets(b.p,.42).length){
            this.blast(b.p,3.5,0x24ffcf);this.sound('boom')
            for(const t of this.centerTargets(b.p,3.5))this.hit(t,b.d)
            b.life=0
          }
        }else{
          if(this.zones.some(z=>z.type==='shield'&&z.p.distanceTo(old)>=z.r&&z.p.distanceTo(b.p)<z.r)){
            this.burst(b.p,0x53ffff);b.life=0;continue
          }
          if(this.solid(b.p)||b.p.y<this.floor(b.p)){b.life=0;continue}
          for(const a of [this.player,...this.allies]){
            if(a.hp>0&&mid(a).distanceTo(b.p)<1.03){
              this.hurt(a,b.d,b.m);b.life=0;break
            }
          }
        }
      }
      if(b.type!=='hostile')this.line(old,b.p,b.type==='rocket'?0xffa130:0x66fff6,.075,.135)
    }
    this.shots=this.shots.filter(b=>b.life>0)
  }
  tickZones(dt){
    for(const z of this.zones){
      z.life-=dt;z.tick-=dt
      let age=z.total-z.life
      if(z.type==='rain'&&z.tick<=0){
        z.tick+=.32
        for(let j=0;j<7;j++){
          const q=z.p.clone().add(new V(Math.random()-.5,0,Math.random()-.5).multiplyScalar(12))
          this.line(q.clone().add(new V(1,18,0)),q,0x80ffea,.056,.21)
        }
        this.sound('rain')
        for(let t of this.enemies)if(t.hp>0&&flat(t.p,z.p)<z.r+t.radius){
          this.hit(t,this.player.s.damage*.72,.7);t.slow=2
        }
      }
      if(z.type==='mine'&&age>.6){
        z.r=age>3?7.5:2
        if(this.centerTargets(z.p,z.r).length){
          this.blast(z.p,9,0x5fffe1);this.sound('boom')
          for(let t of this.centerTargets(z.p,9))this.hit(t,this.player.s.damage*(age>3?9:3))
          z.life=0
        }
      }
      if(z.life<=0&&z.type==='pillar'){
        this.line(z.p,z.p.clone().add(new V(0,14,0)),0xff6332,2,.35);this.blast(z.p,z.r,0xff6538)
        for(let t of this.centerTargets(z.p,z.r))this.hit(t,z.d,0,z.u,7)
      }
      if(z.type==='wave')z.r=age*17
      if(z.type==='spokes')z.angle+=dt*.63
      for(const u of [this.player,...this.allies]){
        const d=flat(z.p,u.p)
        if(d>z.r+1||u.hp<=0||!z.d||z.type==='pillar')continue
        if(z.type==='frost'&&z.life<=0){this.hurt(u,z.d);u.chill=3}
        if(z.type==='fire'&&z.tick<=0&&Math.abs(z.p.y-u.p.y)<2)this.hurt(u,z.d)
        if(u.p.y-this.floor(u.p)>1.45)continue
        if(z.type==='wave'&&Math.abs(d-z.r)<.65&&!z.hit.has(u)){
          this.hurt(u,z.d,z.m);z.hit.add(u)
        }
        if(z.type==='spokes'&&age>1){
          const theta=Math.atan2(u.p.z-z.p.z,u.p.x-z.p.x)-z.angle
          if(Math.abs(Math.sin(theta*4))<.19&&!z.hit.has(u)){
            this.hurt(u,z.d,z.m);z.hit.add(u)
          }
        }
      }
      if(z.type==='spokes'&&z.tick<=0){z.hit.clear();z.tick=.8}
      if(z.type==='fire'&&z.tick<=0)z.tick=.5
    }
    this.zones=this.zones.filter(z=>z.life>0)
  }
}
