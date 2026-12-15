import * as T from 'three/webgpu'
import {color,positionWorld,cameraPosition,mix,smoothstep,vec3,fog,densityFogFactor,float} from 'three/tsl'
import {actor,disposeActor} from './actors.js'
import {prop,disposeProp} from './loot.js'
import {world} from './world.js'
import {clamp,mid} from './combat.js'
const V=T.Vector3,up=new V(0,1,0),white=0xffffff
const makeLight=(c,p,x,y,z)=>{
  const l=new T.DirectionalLight(c,p);l.position.set(x,y,z);return l
}
function atmosphere(scene,w){
  const v=positionWorld.sub(cameraPosition).normalize(),sun=vec3(.54,.48,-.81).normalize().dot(v).max(0)
  const haze=color(w.haze),light=color(w.sun)
  const sky=mix(haze,color(w.sky),smoothstep(-.1,.6,v.y))
  const mat=new T.MeshBasicNodeMaterial({side:T.BackSide,fog:false,depthWrite:false})
  mat.colorNode=sky.add(light.mul(sun.pow(12).mul(.4).add(sun.pow(420).mul(1.2)).add(smoothstep(.993,.994,sun))))
  const dome=new T.Mesh(new T.SphereGeometry(320,36,18),mat)
  dome.renderOrder=-1;scene.add(dome)
  // Integrate a stratified haze along the camera-to-surface segment.
  const falloff=h=>h.mul(-.065).clamp(-2,2).exp()
  const a=cameraPosition.y,b=positionWorld.y
  const depth=falloff(a).add(falloff(b)).add(falloff(a.add(b).mul(.5)).mul(4)).div(6)
  scene.fogNode=fog(haze.add(light.mul(sun.pow(9).mul(.27))),densityFogFactor(float(.005).add(depth.mul(.004))))
  return dome
}
const box=new T.BoxGeometry(),ball=new T.IcosahedronGeometry(1,1),shard=new T.OctahedronGeometry()
const ring=new T.RingGeometry(.95,1,80).rotateX(-Math.PI/2)
const disk=new T.CircleGeometry(1,32).rotateX(-Math.PI/2)
const bubble=new T.SphereGeometry(1,32,16)
// Angular hit test in Combat uses sin(4θ); derive each sector from that
// threshold so the safe gaps match the visible blades at every distance.
const halfWidth=Math.asin(.19)/4
const sector=new T.CylinderGeometry(1,1,1,6,1,false,Math.PI/2-halfWidth,2*halfWidth)
const mats=new Map()
function mesh(geo,color,opacity=1){
  const key=`${color}:${opacity}`
  if(!mats.has(key))mats.set(key,new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1,side:T.DoubleSide}))
  return new T.Mesh(geo,mats.get(key))
}
// The gate cylinder and shockwaves must meet the actual rolling terrain,
// even on the downhill side or beneath a floating guardian.
function terrainBand(land,z,b){
  const n=128,points=new Float32Array((n+1)*6),indices=[]
  for(let i=0;i<n;i++){
    const j=i*2
    indices.push(j,j+1,j+2,j+2,j+1,j+3)
  }
  const geom=b.band=new T.BufferGeometry()
  const pos=new T.BufferAttribute(points,3)
  geom.setAttribute('position',pos);geom.setIndex(indices)
  const gate=z.type==='gate',rain=z.type==='rain'
  const band=mesh(geom,rain?0x48ffff:gate?0xff2027:0xff7033,rain?.91:gate?.42:.62)
  band.frustumCulled=false;b.root.add(band)
  b.follow=()=>{
    for(let i=0;i<=n;i++){
      const a=i/n*Math.PI*2,x=Math.cos(a),v=Math.sin(a)
      const h=land.height(z.p.x+x*z.r,z.p.z+v*z.r)-z.p.y
      if(rain){
        pos.setXYZ(2*i,x*.95,h+.05,v*.95);pos.setXYZ(2*i+1,x,h+.18,v)
      }else{
        pos.setXYZ(2*i,x,h-.42,v);pos.setXYZ(2*i+1,x,h+(gate?2.5:1.3),v)
      }
    }
    pos.needsUpdate=true
  }
  b.follow();geom.computeVertexNormals()
  if(gate)b.follow=null
}
class Effects{
  constructor(scene){
    this.list=[]
    this.obj=new T.Object3D()
    this.batch=new T.InstancedMesh(box,new T.MeshBasicMaterial(),1600)
    this.batch.frustumCulled=false;this.batch.count=0
    this.batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.batch)
  }
  add(p,v,c,size,life,dir){
    if(this.list.length>=1600)return
    this.list.push({p,v,c:new T.Color(c),size,life,total:life,dir})
  }
  line(a,b,c,w=.05,t=.12){
    const v=b.clone().sub(a)
    this.add(a.clone().lerp(b,.5),null,c,w,t,v)
  }
  burst(p,c,n,s){
    for(let j=0;j<n;j++){
      const v=new V().randomDirection().multiplyScalar((3+Math.random()*5)*s)
      this.add(p.clone(),v,c,.035+Math.random()*.105,Math.random()*.45+.16)
    }
  }
  arc(a,b){
    let prev=a
    for(let i=1;i<=8;i++){
      let next=a.clone().lerp(b,i/8)
      if(i<8)next.addScaledVector(new V().randomDirection(),.54)
      this.line(prev,next,i%2?0x8fffff:white,.135,.21)
      prev=next
    }
  }
  tick(dt){
    const {obj,batch}=this
    batch.count=0
    this.list=this.list.filter(e=>{
      if((e.life-=dt)<=0)return false
      const s=e.size*e.life/e.total
      if(e.v){e.v.y-=dt*9;e.p.addScaledVector(e.v,dt)}
      obj.position.copy(e.p)
      obj.scale.set(s,s,e.dir?e.dir.length():s*2)
      obj.lookAt(e.p.clone().add(e.dir||e.v));obj.updateMatrix()
      batch.setMatrixAt(batch.count,obj.matrix);batch.setColorAt(batch.count++,e.c)
      return true
    })
    batch.instanceMatrix.needsUpdate=true
    if(batch.instanceColor)batch.instanceColor.needsUpdate=true
  }
}
export class View{
  async init(canvas){
    this.renderer=new T.WebGPURenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance',
      forceWebGL:location.search.includes('webgl')||!navigator.gpu})
    await this.renderer.init()
    this.api=this.renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2'
    this.stage=new T.Scene()
    this.cam=new T.PerspectiveCamera(63,1,.09,450)
    this.preview=new T.Scene()
    this.preview.add(new T.HemisphereLight(0xffe8e4,0x765694,1.12),makeLight(0xffb370,4.8,-4,4,-4),
      makeLight(0xff6033,4,4,1,-3),makeLight(0xcde4ff,1.18,-3,3,4))
    this.portrait=new T.OrthographicCamera(-1,1,1,-1,.1,40)
    this.portrait.position.set(0,1.5,10);this.portrait.lookAt(0,1.04,0)
    this.previewModel('flare')
    this.models=new Map();this.shake=0;this.fx=new Effects(this.stage);this.scale=1
    this.resize()
  }
  resize(){
    const a=innerWidth/innerHeight
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.65)*this.scale)
    this.renderer.setSize(innerWidth,innerHeight,false)
    this.cam.aspect=a;this.cam.updateProjectionMatrix()
    const c=this.portrait
    c.left=-a*2.44;c.right=-c.left;c.top=2.44;c.bottom=-c.top;c.updateProjectionMatrix()
  }
  previewModel(kind){
    if(this.hero){this.preview.remove(this.hero);disposeActor(this.hero)}
    this.hero=actor(kind)
    this.preview.add(this.hero)
  }
  title(time,select){
    const a=this.cam.aspect
    this.hero.position.set(.2*4.88*a,-.284,0)
    this.hero.rotation.y=select?Math.PI-.64+Math.sin(time*.48)*.26:.66+Math.sin(time*.42)*.035
    this.hero.userData.pose(time,0,0,0,0)
    this.renderer.render(this.preview,this.portrait)
  }
  clear(){
    for(let [o,b] of this.models)this.remove(o,b)
    if(this.land){
      this.stage.remove(this.land.group,this.sky,...this.lights);this.land.dispose()
      this.sky.geometry.dispose();this.sky.material.dispose()
      this.land=null
    }
    this.fx.list.length=0
  }
  create(stage,seed){
    this.clear()
    const w=this.land=world(stage,seed)
    this.sky=atmosphere(this.stage,w)
    this.lights=[new T.HemisphereLight(0xe2f4ff,0xbeb2c6,1.62),makeLight(w.sun,2.28,5,8,-4),makeLight(0xb9faff,1.18,-4,2,3)]
    this.stage.add(w.group,...this.lights)
    return w
  }
  remove(o,b){
    b.root.removeFromParent()
    b.band?.dispose()
    if(b.prop&&b.prop!==b.root)b.prop.removeFromParent()
    if(b.shadow)b.shadow.removeFromParent()
    if(o.kind)disposeActor(b.root)
    if(b.prop)disposeProp(b.prop)
    this.models.delete(o)
  }
  model(o,create){
    let b=this.models.get(o)
    if(!b){
      b={root:new T.Group()}
      create(b)
      this.stage.add(b.root);this.models.set(o,b)
    }
    b.seen=true;b.root.position.copy(o.p)
    return b
  }
  character(u,t,g){
    const b=this.model(u,b=>{
      b.root=actor(u.kind,u.elite)
      // Keep the ribbon clear of the over-the-right-shoulder sightline.
      const scarf=b.root.getObjectByName('wind silk')
      if(scarf)scarf.scale.x=-.78
      b.shadow=mesh(disk,0x171124,.38)
      this.stage.add(b.shadow)
    })
    const model=b.root
    if(u.gear&&u.gear!==b.gear){model.userData.attach(u.gear);b.gear=u.gear}
    model.rotation.y=u.yaw
    const roll=u.roll?1-u.roll/.46:0
    const attacking=u.charging>0?1:clamp((u.fire||0)*8,0,1)
    model.userData.pose(t+(u.time?u.time*.16:0),u.run||0,attacking,u.ground===false?1:0,roll)
    if(u===g.player&&attacking){
      const torso=model.getObjectByName(`${u.kind}/torso`)
      if(torso)torso.rotation.x+=g.view.pitch*.66*attacking
      if(u.kind==='flare'){
        const arm=model.getObjectByName(`flare/upper${u.right?1:-1}`)
        if(arm)arm.rotation.x+=Math.max(0,u.fire-.18)*1.22
      }
    }
    const size=(u.radius||.67)*(u.flash>0?1.06:1)
    b.shadow.scale.setScalar(size)
    const y=g.floor(u.p),sample=u.p.clone()
    sample.x+=.34
    let dx=y-g.floor(sample);sample.x-=.34;sample.z+=.34
    b.shadow.quaternion.setFromUnitVectors(up,new V(dx,.34,y-g.floor(sample)).normalize())
    b.shadow.position.copy(u.p);b.shadow.position.y=y+.07
    if(u.stun>0||u.guard>0)this.fx.burst(mid(u),0x7cffff,1,.25)
    if(u.flash>0)this.fx.burst(mid(u),0xffbf53,2,.86)
    const behind=mid(u).sub(g.view.focus).dot(g.view.dir)
    model.visible=u===g.player?g.view.origin.distanceTo(g.view.focus)>1.22:
      behind>-.5||mid(u).distanceTo(g.view.origin)>4+size
  }
  zone(z,g,t){
    const r=z.r,type=z.type
    const b=this.model(z,b=>{
      const col=type==='shield'||type==='mine'||type==='rain'?0x41ffe1:type==='frost'?0x6ad8ff:0xff3729
      const outline=mesh(ring,col,.94)
      b.root.add(outline)
      if(type==='mine'){
        b.prop=prop('mine');this.stage.add(b.prop);b.prop.position.copy(z.p)
      }
      if(type==='shield')b.root.add(mesh(bubble,col,.19))
      if(type==='spokes'){
        for(let j=0;j<8;j++){
          const blade=mesh(sector,0xff4625,.39)
          blade.rotation.y=j*Math.PI/4
          blade.position.y=.4;b.root.add(blade)
          const edge=mesh(box,0xffcc72,.88)
          edge.rotation.y=blade.rotation.y+halfWidth
          edge.position.set(.5*Math.cos(edge.rotation.y),.88,-.5*Math.sin(edge.rotation.y))
          edge.scale.set(1,.08,.003);b.root.add(edge)
        }
      }else if(type==='wave'||type==='gate'||type==='rain'){
        terrainBand(g.land,z,b)
        outline.visible=false
      }else b.root.add(mesh(disk,col,.16))
    })
    if(b.prop)b.prop.userData.tick(t,r>2)
    b.follow?.()
    b.root.position.y+=.15
    b.root.scale.set(r,type==='shield'?r:1,r)
    if(type==='spokes'){
      b.root.rotation.y=-z.angle
      b.root.scale.y=z.total-z.life<1?.04:1
    }
    if(type==='fire')this.fx.burst(z.p,0xff5624,2,.7)
  }
  render(g,t,dt){
    const c=this.cam,{origin,dir}=g.view
    c.position.copy(origin).addScaledVector(new V().randomDirection(),this.shake)
    this.shake*=Math.exp(-20*dt);c.lookAt(origin.clone().add(dir));c.updateMatrixWorld()
    this.sky.position.copy(origin)
    for(const b of this.models.values())b.seen=false
    for(const u of [g.player,...g.allies,...g.enemies])this.character(u,t,g)
    for(const o of g.props){
      const b=this.model(o,b=>{b.root=b.prop=prop(o.type,o.id)})
      b.root.userData.tick(t,!!(o.used||o.active))
      const behind=o.p.clone().sub(g.player.p).dot(dir)<-.25
      b.root.visible=!behind||o.p.distanceTo(origin)>(o.type==='gate'||o.type==='ship'?8:3.5)
    }
    for(const z of g.zones)this.zone(z,g,t)
    if(g.event==='hold'){
      this.boundary??={type:'gate',r:24};this.boundary.p=g.gate;this.zone(this.boundary,g,t)
    }
    if(g.player.aim&&g.player.reticle){
      this.aim??={type:'rain',r:8};this.aim.p=g.player.reticle;this.zone(this.aim,g,t)
    }
    for(const s of g.shots){
      const b=this.model(s,b=>{
        const col=s.type==='hostile'?0xff3720:s.type==='rocket'?0xffc052:0x53fff7
        const core=mesh(shard,0xfffacb);core.scale.setScalar(.2)
        const halo=mesh(ball,col,.8);halo.scale.setScalar(s.type==='hostile'?.39:.26)
        b.root.add(core,halo)
      })
      if(s.target)b.root.lookAt(s.target.p)
      if(s.type==='arrow')b.root.scale.set(.55,.55,3)
      if(s.type==='disc')b.root.scale.set(2,.42,2)
    }
    for(const [o,b] of this.models)if(!b.seen)this.remove(o,b)
    this.fx.tick(dt)
    this.renderer.render(this.stage,c)
  }
}
