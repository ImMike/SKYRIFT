// A painted sky made of successively smaller, cooler ridges. All coordinates
// are relative to the horizon, so the sun stays round on ultrawide screens.
export function vista(canvas) {
  const H=canvas.height=1440,W=canvas.width=Math.round(H*innerWidth/innerHeight)
  const c=canvas.getContext('2d',{willReadFrequently:true}), x=W*.7, y=H*.409
  let seed=1047
  const r=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
  function poly(col,...p){
    c.fillStyle=col;c.beginPath()
    for(let i=0;i<p.length;i+=2)c.lineTo(p[i],p[i+1])
    c.closePath();c.fill()
  }
  function grad(a,b,...colors){
    let g=c.createLinearGradient(0,a,0,b)
    colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col))
    return g
  }
  function disc(a,b,s,col){
    c.fillStyle=col;c.beginPath();c.arc(a,b,s,0,2*Math.PI);c.fill()
  }
  c.fillStyle=grad(0,1350,'#20213b','#91384c','#f86a48','#ffc570','#ff9061','#913952','#221a34')
  c.fillRect(0,0,W,H)
  let glow=c.createRadialGradient(x,y,50,x,y,910)
  glow.addColorStop(0,'#fff69d');glow.addColorStop(.36,'#ffa044be');glow.addColorStop(1,'#ff582000')
  c.fillStyle=glow;c.fillRect(0,0,W,H)
  for(let i=0;i<1100;i++)disc(r()*W,r()*500,r()**5*2,'#fff6ce91')
  for(let i=0;i<5;i++){
    let a=r()*W,b=r()*340
    poly('#ffeabb82',a,b,a+185,b-98,a+2,b+2)
  }
  for(let i=0;i<3;i++){
    c.beginPath();c.ellipse(x,y,415+i*9,415+i*9,0,0,7)
    c.lineWidth=i==0?2:.7;c.strokeStyle='#ffe7ac66';c.stroke()
  }
  disc(x,y,364,grad(y-364,y+245,'#ffed99','#fff9cf','#fff6b4'))
  disc(x+362,y-242,23,'#fff8ca')
  // Swept, broken cloud banks with lit edges
  function cloud(a,b,len,depth,body,edge) {
    const end=b+len*.11
    for(let i=0;i<36;i++){
      let u=r(),v=r(),h=depth*(1-u)*v,xx=a+len*u,yy=b+u*len*.11+h,sz=(.1+r()*.32)*len
      poly(i<9?edge:body,xx-sz*.7,yy-sz*.08,xx,yy-h*.62,xx+sz,yy+sz*.115,xx+sz*.16,yy+h*.24)
    }
    poly(edge,a+len*.35,b+len*.04+depth*.12,a+len*1.4,end+len*.045,a+len*.68,b+len*.075+depth*.19)
  }
  for(let i=0;i<27;i++)cloud(r()*W-300,r()*570+95,145+r()*700,4+r()*35,'#ffd78747','#fff09c77')
  cloud(x-1350,50,1050,185,'#3b2540','#be4451')
  cloud(x-1430,218,1210,133,'#712944','#ed5743')
  cloud(x+365,240,830,100,'#893143','#fc623c')
  cloud(x+260,447,710,68,'#e8553a','#ff863e')
  for(let i=0;i<46;i++)cloud(r()*W-140,580+r()*480,260+r()*580,r()*90,'#ffb764','#ffdf88')
  function spire(a,b,w,h,base,lit){
    poly(base,a-w,b,a-w*.59,b-h*.83,a+w*.2,b-h,a+w*.73,b-h*.49,a+w,b)
    poly(lit,a+w*.2,b-h,a+w*.73,b-h*.49,a+w,b,a+w*.42,b-h*.18)
  }
  for(let k=0;k<4;k++){
    let b=755+k*91,base=['#f18258','#d85746','#a53d48','#6a2b44'][k]
    let lit=['#ffa65c','#ff894f','#ef6947','#b44342'][k]
    for(let a=-90;a<W+180;a+=10+r()*95){
      let h=(35+r()**3*350)*(.35+Math.min(1,Math.abs(x-a)/600))
      spire(a,b,30+r()*140,h,base,lit)
    }
    c.fillStyle=grad(b-110,b+80,base+'00',base,lit);c.fillRect(0,b-110,W,190)
  }
  function island(a,b,s,depth){
    c.save();c.translate(a,b);c.scale(s,s)
    const dark=depth?'#271e36':'#7b3142', mid=depth?'#52243b':'#ae4041',hi=depth?'#b63f3a':'#e4563e'
    for(let i=0;i<14;i++){let v=r()*310-150;spire(v,0,r()*27,r()**3*89+5,dark,mid)}
    for(let i=0;i<3;i++){
      let u=-45+i*40,h=[115,210,134][i]
      poly(dark,u-17,0,u-12,-h,u+8,-h-17,u+14,0)
      poly(hi,u+8,-h-17,u+14,-h-9,u+18,-35,u+12,-28)
      for(let j=0;j<3;j++)poly('#ff9e50',u+1,-h+6+j*14,u+5,-h+5+j*14,u+5,-h+11+j*14,u+1,-h+12+j*14)
    }
    poly(dark,-200,0,-56,-16,170,-10,191,4,100,85,-58,103,-155,64)
    for(let i=0;i<29;i++){
      let u=i*12-173,h=(r()*.64+.5)*(236-Math.abs(u))
      poly(i%3?dark:mid,u,-6,u+32,6,u+21,h*.64,u-13,h,u-16,h*.35)
      poly(i%5?mid:hi,u+32,6,u+21,h*.64,u-13,h,u+13,h*.57)
    }
    for(let i=0;i<35;i++){
      let u=r()*442-221,v=r()*270+58,l=r()**3*20+2
      poly(dark,u,v,u+l,v-l*.4,u+l*.5,v+l*2)
    }
    for(let i=0;i<6;i++){
      let u=80+r()*52
      c.fillStyle=grad(18,450,'#ffca68','#ff5d29','#ff652500');c.fillRect(u,9,1+r()**3*9,436)
    }
    c.restore()
  }
  island(x-356,595,.35,false);island(x+585,453,.8,true)
  island(x-795,478,1.08,true);island(x+294,733,.24,false)
  for(let i=0;i<26;i++){
    let a=x+(r()-.55)*1570,b=170+r()*570,l=2+r()**4*38
    if(Math.abs(a-x)<199)continue
    poly('#552338',a,b,a+l,b-l*.52,a+l*.94,b+l*.13,a+l*.21,b+l*1.59)
    poly('#ef5839',a+l,b-l*.52,a+l*1.12,b+.32*l,a+l*.21,b+l*1.59)
  }
  for(let i=0;i<19;i++){
    let a=x-183-r()*232,b=453+r()*103-Math.sin(i)*45,l=r()*12+5
    poly('#622e32',a-l,b-4,a,b,a+l,b-7,a+4,b,a,b+4)
  }
  for(let i=0;i<30;i++)cloud(r()*W-300,901+r()*430,300+r()*700,r()*75,'#f26447','#ff964d')
  // Basalt promontory, lit grass, and overlapping facets
  const ground=a=>1110+Math.min(105,Math.abs(a-x)*.18)+Math.sin(a*.024)*6
  poly('#110f21',x-439,1191,x-276,1154,x,1111,W,ground(W)-20,W,H,x-151,H,x-295,1332,x-390,1296)
  for(let a=x-436;a<W+35;a+=17){
    let b=ground(a)-r()*19, w=22+r()*102,h=45+r()*165
    poly('#20172a',a,b,a+w,b-12,a+w+42,b+h,a+83,b+h+63,a+21,b+70)
    poly('#351b2d',a,b,a+w,b-12,a+w-32,b+21,a+33,b+35)
    poly('#e64928',a,b,a+w,b-12,a+w-34,b-4,a+7,b+6)
  }
  for(let i=0;i<W*.88;i++){
    let a=x-319+r()*(W-x+346),b=ground(a)+r()*39, h=4+r()**4*97
    if(Math.abs(a-x)<119)h*=.12
    poly(['#141224','#291527','#691f29','#c43322','#ff6322'][i%5],a-7,b,a+h*.35,b-h*.78,a+h*.67,b-h,a+2,b)
  }
  let shade=c.createLinearGradient(0,0,W*.67,0)
  ;['#060b1be8','#100e23cf','#1a102181','#20091300'].forEach((col,i)=>shade.addColorStop(i/3,col))
  c.fillStyle=shade;c.fillRect(0,0,W,H)
  c.fillStyle=grad(1040,H,'#07081800','#090c1bdb');c.fillRect(0,1040,W,H)
  // Fine print grain breaks up banding in the sunset.
  let img=c.getImageData(0,0,W,H)
  for(let i=0;i<img.data.length;i+=4){
    let n=(r()-.5)*9
    img.data[i]+=n;img.data[i+1]+=n;img.data[i+2]+=n
  }
  c.putImageData(img,0,0)
}
