import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI, TAU = 2 * PI;
const { sin, cos } = Math;
const sides = [-1, 1];
const ink = 0x11172d, rubber = 0x212c45, slate = 0x465876, steel = 0x8397b0;
const white = 0xf5f4e9, pearl = 0xbaceda, orange = 0xff5816, ember = 0xb72717;
const gold = 0xffb632, bone = 0xffe3a4, violet = 0x51427a;
const hot = (hex, power = 3) => new T.Color(hex).multiplyScalar(power);
const cyan = hot(0x29ecff), mint = hot(0x64ffb4), pink = hot(0xff396f);
const amber = hot(0xff7b17), sun = hot(0xffdf61), frost = hot(0xacfcff);
const V = (a) => new T.Vector3(...a);
const Y = new T.Vector3(0, 1, 0);

// Immutable geometry is built once per joint, not once per spawn. Pigments and
// bright inlays live in the same vertex stream, so plates cost no extra draws.
const armor = new T.MeshStandardMaterial({
  vertexColors: true, metalness: .16, roughness: .51, emissive: 0x050712
});
const light = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
const library = new Map();
const privateMeshes = new WeakMap();

class Forge {
  pieces = [];

  add(g, color, at, rotation) {
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    if (rotation) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
    if (at) g.translate(...at);
    const c = color.isColor ? color : new T.Color(color);
    const rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    this.pieces.push(g);
  }

  box(c, at, size, rotation) {
    this.add(new T.BoxGeometry(...size), c, at, rotation);
  }

  gem(c, at, size, rotation, detail = 0) {
    this.add(new T.IcosahedronGeometry(1, detail).scale(...size), c, at, rotation);
  }

  rod(c, a, b, r, end = r, n = 7) {
    const axis = V(b).sub(V(a));
    const g = new T.CylinderGeometry(end, r, axis.length(), n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y, axis.normalize()));
    this.add(g, c, V(a).lerp(V(b), .5).toArray());
  }

  ring(c, at, r, tube, rotation, segments = 16) {
    this.add(new T.TorusGeometry(r, tube, 5, segments), c, at, rotation);
  }

  // Loft sections in ascending order: height, full width, depth, x/z offset.
  // The octagonal cross section gives hard bevels even on tiny armor plates.
  shell(c, at, rows, rotation, bevel = .25) {
    const k = 1 - bevel;
    const outline = [[-k,-1],[k,-1],[1,-k],[1,k],[k,1],[-k,1],[-1,k],[-1,-k]];
    const rings = rows.map(([y,w,d,x=0,z=0]) =>
      outline.map(([a,b]) => [x+a*w/2,y,z+b*d/2]));
    const triangles = [];
    const top = rings[rings.length-1], base = rings[0];
    for (let i = 0; i < 8; ++i) {
      const j = (i+1)%8;
      for (let l = 1; l < rings.length; ++l) {
        const a = rings[l-1], b = rings[l];
        triangles.push(...a[i],...b[i],...b[j], ...a[i],...b[j],...a[j]);
      }
      if (i > 0 && i < 7) triangles.push(...base[0],...base[i],...base[j], ...top[0],...top[j],...top[i]);
    }
    this.faces(c, triangles, at, rotation);
  }

  // A ridged triangular prism. Useful for swept fins, feathers and shards.
  blade(c, a, b, tip, thickness) {
    const offset = V(b).sub(V(a)).cross(V(tip).sub(V(a))).setLength(thickness);
    const mid = V(a).lerp(V(b), .5).lerp(V(tip), .24);
    const u = mid.clone().add(offset).toArray(), v = mid.sub(offset).toArray();
    this.faces(c, [...a,...b,...u, ...b,...tip,...u, ...tip,...a,...u,
      ...b,...a,...v, ...tip,...b,...v, ...a,...tip,...v]);
  }

  faces(c, positions, at, rotation) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    this.add(g, c, at, rotation);
  }

  finish() {
    const result = mergeGeometries(this.pieces);
    for (const g of this.pieces) g.dispose();
    result.computeBoundingSphere();
    return result;
  }
}

function pivot(parent, at) {
  const p = new T.Group();
  p.position.set(...at);
  parent.add(p);
  return p;
}

function jointBuilder(kind) {
  return (parent, name, at, paint, material = armor) => {
    const key = `${kind}/${name}`;
    if (!library.has(key)) {
      const f = new Forge();
      paint(f);
      library.set(key, f.finish());
    }
    const m = new T.Mesh(library.get(key), material);
    m.name = key;
    m.position.set(...at);
    m.castShadow = m.receiveShadow = material === armor;
    parent.add(m);
    return m;
  };
}

// A ribbon has its own moving spine and baked bands of color across the folds.
// Two unequal tails, each cut on a diagonal. No new buffers during animation.
function scarf(root, chest, kite) {
  const pos = [], colors = [], index = [], samples = [];
  const bands = kite ? [0x1a9981,0x28ecc7,0x49ffed,0xa4ffda] :
    [0xbe1e11,0xff3810,0xff5613,0xff9b26];
  for (let tail = 0; tail < 2; tail++) {
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 4; j++) {
        const u = i/24, v = [-.5,-.36,.02,.42,.5][j];
        const color = new T.Color((i === 19 || i === 21) && j !== 0 ? 0xffdf8a : bands[j]);
        const first = samples.length;
        for (const a of [u, (i+1)/24]) for (const b of [v,[-.36,.02,.42,.5][j]]) {
          samples.push([tail,a,b]);
          pos.push(0,0,0);
          colors.push(...color.toArray());
        }
        index.push(first,first+1,first+2,first+1,first+3,first+2);
      }
    }
  }
  const geo = new T.BufferGeometry();
  const coords = new T.Float32BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',coords);
  geo.setAttribute('color',new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  // The unlit ribbon still needs a normal stream for the WebGPU pipeline.
  const normals = new Float32Array(pos.length);
  for (let i=2; i<normals.length; i+=3) normals[i]=1;
  geo.setAttribute('normal',new T.BufferAttribute(normals,3));
  const cloth = new T.Mesh(geo,light);
  cloth.name = 'wind silk';
  cloth.frustumCulled = false;
  chest.add(cloth);
  privateMeshes.get(root).add(cloth);
  return (t,run) => {
    const wind = 4*t;
    for (let i = 0; i < samples.length; i++) {
      const [tail,u,v] = samples[i];
      const s = u * (tail ? 1.38 : 1.84) + u**6 * v * (tail ? -.23 : .22);
      const wave = 5.8*s - wind + tail*.76;
      const width = (tail ? .148 : .21) * (1-.31*u*u);
      const twist = .48*sin(4*s-wind) + tail*.28;
      coords.setXYZ(i,
        .05+s*(.96-.38*run),
        .69 + .125*sin(3.7*s-.6) + u*.105*sin(wave) + v*width*cos(twist)
          + .08*u - tail*(.04+.30*u) - run*.15*u,
        .15 + .18*s + .09*sin(wave*.83)*u + v*width*sin(twist) + run*.61*s);
    }
    coords.needsUpdate = true;
  };
}

function helmet(f, p) {
  const {rig,kite,base,trim,glow} = p;
  f.shell(ink,[0,0,0],[[0,.19,.21],[.08,.295,.29],[.225,.346,.355],[.305,.28,.28]],null,.42);
  // Visor is proud of the cheek guards; the brow turns down at the nose.
  f.shell(0x101932,[0,0,-.077],[[.073,.14,.23],[.16,.305,.28],[.245,.335,.24]],null,.52);
  f.shell(base,[0,0,0],[[.214,.36,.369],[.292,.347,.376,0,.018],
    [.347,.239,.302,0,.03],[.36,.146,.185,0,.025]],null,.39);
  f.shell(trim,[0,0,0],[[.26,.054,.397],[.31,.065,.376,0,.012],[.366,.061,.20,0,.02]]);
  f.shell(base,[0,0,.118],[[.042,.158,.076],[.105,.29,.132],[.198,.318,.156],[.211,.29,.15]],null,.38);
  f.box(rubber,[0,.157,.2],[.15,.079,.017]);
  f.box(glow,[0,.171,.211],[.101,.014,.009]);
  f.box(trim,[0,.108,.19],[.048,.043,.021]);
  for (const s of sides) {
    f.box(glow,[s*.077,.182,-.208],[.138,.019,.023],[0,s*-.15,s*.165]);
    f.blade(base,[s*.155,.183,-.136],[s*.166,.076,-.025],[s*.047,.018,-.173],.039);
    f.rod(rubber,[s*.136,.146,.008],[s*.192,.146,.008],.09,.077,10);
    f.rod(trim,[s*.188,.146,.008],[s*.205,.146,.008],.068,.054,8);
    f.rod(ink,[s*.205,.146,.008],[s*.211,.146,.008],.039);
    f.rod(glow,[s*.211,.146,.008],[s*.215,.146,.008],.021);
    f.box(slate,[s*.093,.148,.191],[.021,.073,.02],[0,0,-s*.26]);
    if (rig) {
      f.box(trim,[s*.18,.235,.052],[.065,.14,.166]);
      f.rod(slate,[s*.151,.086,-.142],[s*.151,.086,-.207],.053);
    } else {
      const end = [s*(kite?.25:.22),kite?.42:.39,kite?.326:.294];
      f.blade(kite ? trim : base,[s*.169,.147,-.035],[s*.157,.215,.134],end,.036);
      f.blade(kite ? glow : trim,[s*.181,.191,-.006],[s*.187,.214,.055],
        [end[0]+s*.006,end[1]-.013,end[2]-.022],.012);
    }
  }
  if (rig) {
    f.box(ink,[0,.195,-.203],[.30,.103,.067]);
    f.box(glow,[0,.202,-.24],[.25,.032,.012]);
    f.box(slate,[0,.272,-.19],[.39,.036,.128]);
  }
  if (kite) f.blade(trim,[-.044,.317,.059],[.044,.317,.059],[0,.19,.49],.078);
}

function powerPack(f, p) {
  const {rig,kite,base,trim,glow} = p;
  f.shell(ink,[0,0,.197],[[.162,.208,.118],[.28,.372,.19],[.538,.391,.183],[.59,.24,.13]]);
  f.shell(slate,[0,0,.281],[[.195,.157,.032],[.394,.294,.064],[.565,.226,.044]]);
  for (const s of sides) {
    const x = s*(rig?.224:.163);
    f.shell(base,[x,.36,.236],[[-.177,.061,.082],[-.051,.115,.168],[.178,.124,.149],
      [.226,.072,.113]], [0,0,-s*.215]);
    f.box(trim,[x+s*.024,.478,.313],[.119,.061,.02],[0,0,-s*.215]);
    f.box(rubber,[x,.337,.32],[.067,.158,.018],[0,0,-s*.215]);
    f.box(glow,[x,.341,.334],[.024,.131,.014],[0,0,-s*.215]);
    f.rod(slate,[x-s*.032,.227,.247],[x-s*.047,.15,.263],.052,.04);
    f.rod(glow,[x-s*.047,.151,.263],[x-s*.049,.136,.268],.032);
    if (rig) {
      f.rod(ink,[x,.243,.31],[x,.692,.31],.097);
      f.rod(trim,[x,.302,.31],[x,.631,.31],.108);
      for (const h of [.31,.56,.617]) f.rod(rubber,[x,h,.31],[x,h+.023,.31],.11);
      f.rod(glow,[x,.69,.31],[x,.713,.31],.063);
    }
  }
  f.box(ink,[0,.439,.316],[.176,.176,.025],[0,0,PI/4]);
  f.ring(trim,[0,.439,.332],.096,.014,null,8);
  f.rod(glow,[0,.439,.334],[0,.439,.348],.071,.065,6);
  f.rod(ink,[0,.439,.348],[0,.439,.354],.047,.04,6);
  f.box(glow,[0,.439,.362],[.038,.038,.012],[0,0,PI/4]);
  for (let i=0; i<3; ++i) f.box(i===0?glow:ink,[0,.307-i*.031,.313],[.139-i*.02,.015,.018]);
  if (kite) for (let i=0; i<4; i++) {
    const a = [.035*i,.26,.334], b = [.24+.057*i,.756+.046*(i%2),.359];
    f.rod(ink,a,b,.014);
    f.blade(glow,b,[b[0]-.064,b[1]-.138,b[2]],[b[0]+.047,b[1]-.014,b[2]],.012);
  }
}

function torso(f,p) {
  const {base,trim,rig,kite,glow} = p;
  f.shell(rubber,[0,0,0],[[-.073,.345,.229],[.202,.322,.228],[.487,.494,.312],[.596,.346,.254]]);
  for (let i=0; i<3; i++) f.box(i===0?slate:ink,[0,.114+i*.066,-.108],[.282+i*.025,.058,.066],[.12,0,0]);
  f.shell(base,[0,0,0],[[.274,.322,.293],[.43,.56,.378],[.538,.525,.325],[.606,.297,.275]]);
  f.shell(ink,[0,0,0],[[-.031,.433,.286],[.062,.409,.282]]);
  f.box(trim,[0,.024,-.154],[.123,.072,.03]);
  for (const s of sides) {
    f.box(slate,[s*.217,.009,.05],[.091,.119,.172],[0,0,s*.12]);
    f.box(trim,[s*.223,.055,.06],[.092,.037,.185]);
    f.box(ink,[s*.14,.045,.143],[.066,.135,.055]);
    f.blade(trim,[s*.225,.496,-.165],[s*.208,.4,-.178],[0,.323,-.165],.028);
    f.box(glow,[s*.076,.437,-.193],[.122,.019,.018],[0,0,s*.357]);
    f.rod(ink,[s*.215,.493,.099],[s*.14,.266,.165],.042);
  }
  powerPack(f,p);
  f.rod(ink,[0,.575,0],[0,.746,0],.12);
  const scarfColor = rig ? slate : kite ? 0x16b09c : 0xff4312;
  f.shell(scarfColor,[0,.635,0],[[-.067,.355,.323],[-.015,.437,.4],[.063,.414,.381]],[-.105,0,.075],.44);
  f.rod(rig ? ink : kite ? mint : 0xff7217,[0,.643,0],[0,.688,0],.22,.196,11);
  f.gem(scarfColor,[.106,.656,.158],[.115,.088,.103]);
}

function leg(f,p,s,shin) {
  const {base,trim,glow,rig} = p;
  if (!shin) {
    f.shell(rubber,[0,0,0],[[-.431,.136,.163],[-.157,.201,.211],[-.027,.174,.206]]);
    f.shell(base,[s*.023,0,-.011],[[-.341,.154,.173],[-.211,.205,.239],[-.073,.183,.207]]);
    f.box(trim,[s*.111,-.205,.019],[.034,.175,.153],[0,0,-s*.108]);
    f.box(ink,[s*.068,-.25,.103],[.086,.048,.031]);
    f.rod(ink,[0,-.314,0],[0,-.37,0],.102);
    if (rig) f.box(slate,[s*.121,-.19,0],[.085,.21,.217]);
    return;
  }
  f.rod(ink,[-.088,0,0],[.088,0,0],.092);
  f.shell(rubber,[0,0,0],[[-.437,.123,.139],[-.19,.184,.205],[-.04,.148,.147]]);
  f.shell(base,[0,0,-.015],[[-.392,.148,.154],[-.158,.219,.241,0,.031],[-.076,.187,.188]]);
  f.shell(trim,[0,0,-.076],[[-.126,.134,.082],[.005,.194,.122],[.071,.137,.073]]);
  f.box(slate,[0,-.199,.124],[.111,.162,.042],[.206,0,0]);
  f.box(glow,[0,-.178,.151],[.057,.026,.013],[.206,0,0]);
  f.box(trim,[s*.087,-.241,.01],[.022,.116,.122],[.1,0,s*.11]);
  f.shell(ink,[0,0,0],[[-.551,.201,.355,0,-.056],[-.498,.21,.366,0,-.056],[-.406,.157,.207]]);
  f.shell(base,[0,0,-.088],[[-.494,.21,.279],[-.443,.193,.232],[-.396,.145,.141,0,.064]]);
  f.box(trim,[0,-.467,.094],[.157,.073,.056]);
  f.box(glow,[0,-.465,.126],[.082,.02,.01]);
}

function arm(f,p,s,fore) {
  const {base,trim,glow,rig,kite} = p;
  if (!fore) {
    f.rod(rubber,[0,.018,0],[0,-.328,0],.092,.069);
    f.rod(slate,[0,-.182,0],[0,-.218,0],.086);
    f.shell(rig ? trim : base,[s*.02,0,0],[[-.159,.167,.208],[-.052,.249,.286],
      [.057,.221,.239],[.092,.135,.16]], [0,0,s*.166]);
    f.shell(kite ? glow : trim,[s*.058,0,0],[[-.112,.201,.24],[-.048,.207,.292],[.024,.173,.241]], [0,0,s*.166]);
    f.box(ink,[s*.081,-.031,.14],[.069,.057,.019],[0,0,s*.16]);
    f.box(glow,[s*.081,-.027,.154],[.041,.011,.01]);
    if (rig) {
      f.box(base,[s*.075,.022,0],[.272,.181,.346],[0,0,-s*.15]);
      for (let i=-1;i<=1;i++) f.box(ink,[s*.084+i*.063,.022,.175],[.03,.11,.014],[0,0,-.4]);
    }
    if (kite) f.blade(trim,[s*.049,.066,.036],[s*.139,-.08,.036],[s*.235,.212,.189],.061);
  } else {
    f.gem(ink,[0,0,0],[.089,.09,.089]);
    f.shell(base,[0,0,0],[[-.273,.124,.154],[-.097,.18,.198],[-.029,.136,.161]]);
    f.box(rubber,[s*.072,-.144,0],[.041,.171,.098]);
    f.box(glow,[s*.095,-.135,0],[.016,.101,.027]);
    f.rod(trim,[0,-.274,0],[0,-.227,0],.091,.086);
    f.rod(ink,[0,-.316,0],[0,-.265,0],.064);
  }
}

function sidearm(f,s) {
  f.box(ink,[0,-.014,-.01],[.072,.231,.092],[.215,0,0]);
  f.shell(rubber,[0,.1,-.112],[[-.064,.094,.352],[.032,.12,.388],[.061,.079,.32]]);
  f.box(white,[0,.132,-.092],[.125,.09,.292]);
  f.box(orange,[0,.122,-.235],[.136,.107,.072]);
  f.box(ink,[0,.187,-.039],[.067,.027,.12]);
  f.box(cyan,[s*.065,.138,-.09],[.013,.023,.151]);
  f.rod(ink,[0,.106,-.263],[0,.106,-.353],.064,.057,8);
  f.rod(cyan,[0,.106,-.354],[0,.106,-.361],.037);
  f.box(cyan,[0,.114,.061],[.05,.035,.02]);
  f.box(slate,[0,.022,-.128],[.048,.066,.034]);
}

function bow(f) {
  f.rod(ink,[0,-.189,0],[0,.189,0],.041);
  for (const s of sides) {
    const a=[0,s*.129,0], b=[0,s*.499,-.185], c=[0,s*.862,.039];
    f.rod(white,a,b,.062,.035);
    f.blade(0x22948e,[0,s*.261,.02],b,[0,s*.726,-.024],.067);
    f.blade(white,b,[0,s*.616,-.044],c,.034);
    f.rod(mint,b,c,.015,.008);
    f.rod(mint,c,[0,0,.309],.005);
    f.rod(gold,[-.059,b[1],b[2]],[.059,b[1],b[2]],.047);
  }
  f.rod(mint,[-.04,.07,.305],[-.04,.07,-.516],.014);
  f.rod(mint,[-.04,.07,-.46],[-.04,.07,-.613],.057,.001,4);
}

function launcher(f,s) {
  if (s < 0) {
    f.rod(ink,[0,-.235,.06],[0,.32,-.058],.04);
    f.box(slate,[0,.289,-.058],[.217,.097,.104]);
    for (const a of sides) f.box(gold,[a*.094,.366,-.077],[.062,.137,.109],[0,0,-a*.21]);
    return;
  }
  f.box(ink,[0,.086,.034],[.104,.269,.185]);
  f.rod(slate,[0,.167,.172],[0,.167,-.492],.141,.139,10);
  f.rod(gold,[0,.167,.054],[0,.167,-.249],.183,.186,10);
  for (let i=0;i<8;i++) {
    const x=.166*cos(i*PI/4), y=.167+.166*sin(i*PI/4);
    f.rod(ink,[x,y,.055],[x,y,-.256],.04);
    f.rod(amber,[x,y,.06],[x,y,.081],.029);
  }
  f.rod(ink,[0,.167,-.386],[0,.167,-.502],.159);
  f.ring(amber,[0,.167,-.509],.106,.014);
}

function ranger(root,part,kind) {
  const rig = kind==='rig', kite = kind==='kite';
  const p = {rig,kite, base:rig?0x51667b:kite?0xd2fff6:white,
    trim:rig?gold:kite?0x149d98:orange, glow:rig?amber:kite?mint:cyan};
  const center = pivot(root,[0,1,0]);
  const chest = part(center,'torso',[0,0,0],f=>torso(f,p));
  if (rig) chest.scale.set(1.18,1,1.08);
  if (kite) chest.scale.set(.92,.98,.95);
  const head = part(chest,'helm',[0,rig?.711:.691,-.027],f=>helmet(f,p));
  const silk = !rig && scarf(root,chest,kite);
  const limbs = sides.map(s=>{
    const thigh = part(center,`hip${s}`,[s*(rig?.147:.115),-.014,0],f=>leg(f,p,s,false));
    const knee = part(thigh,`knee${s}`,[0,-.43,0],f=>leg(f,p,s,true));
    const shoulder = part(chest,`upper${s}`,[s*(rig?.35:.306),.503,0],f=>arm(f,p,s,false));
    const elbow = part(shoulder,`lower${s}`,[0,-.324,0],f=>arm(f,p,s,true));
    const hand = part(elbow,`grip${s}`,[0,-.343,0],f=>{
      f.box(ink,[0,0,0],[.133,.13,.141]);
      f.box(p.trim,[s*.061,0,.01],[.023,.076,.084]);
      for (let i=0;i<3;i++) f.box(slate,[0,i*.035-.035,-.071],[.104,.027,.029]);
      if (kite) { if (s===-1) bow(f); }
      else if (rig) launcher(f,s);
      else sidearm(f,s);
    });
    return {s,thigh,knee,shoulder,elbow,hand};
  });
  return {
    mount: chest,
    pose(t,run,fire,air,roll) {
      const stride = t*(rig?9:12), step = sin(stride), breath = sin(t*2.6);
      const tuck = sin(PI*roll);
      center.position.y = 1.024 + run*(.035-.054*cos(2*stride)) + .09*air - .22*tuck;
      center.rotation.x = -TAU*roll;
      chest.position.y = .011*breath;
      chest.rotation.set(-.043-.245*run-.22*tuck, -.14*step*run + .035*sin(t*1.4),.042*step*run);
      head.rotation.set(.036+.155*run+.022*sin(2*t),(.178+.115*sin(1.13*t))*(1-fire)+.12*step*run,.025*breath);
      if (silk) silk(t,run);
      for (const {s,thigh,knee,shoulder,elbow,hand} of limbs) {
        const swing = s*step*run;
        thigh.rotation.set(.096+s*.081+.765*swing+.34*run+(.64+s*.37)*air+.84*tuck,0,s*(.124+.047*air));
        knee.rotation.x = -.154 - run*(.62+.54*s*cos(stride)) - .85*air - 1.27*tuck;
        const recoil = fire*(.08+.08*sin(33*t+s));
        let raise = -.105-.45*swing+.09*s+.024*breath;
        let bend = .33+.38*run+.18*air;
        if (kite && s===1) {
          raise += (.26-raise)*fire;
          bend += (1.91-bend)*fire;
        } else {
          raise += (1.28 + .25*run - raise)*fire;
          bend += (.31 + recoil - bend)*fire;
        }
        shoulder.rotation.set(raise+.44*tuck,0,s*(.158+.32*air+.07*run));
        elbow.rotation.x = bend+.61*tuck;
        const idle = kite ? -.24 : rig ? -.56 : -1.12;
        hand.rotation.set(idle*(1-fire) - (raise+bend-.24)*(1-fire) - fire*(PI/2+.04),
          -s*.095*(1-fire),kite ? -.39*(1-fire) : -s*.097);
      }
    }
  };
}

const shellBlue = 0x313063, coral = 0xe45669, rose = 0x90336a, lilac = 0xb097ee;
const jade = 0x188986, rock = 0x53647b, sand = 0xc89b5b;
const origin = [0,0,0];

function mite(root,part) {
  const body = part(root,'shell',[0,.61,0],f=>{
    f.gem(ink,origin,[.53,.313,.563]);
    f.shell(rose,origin,[[-.1,.97,1.04],[.155,1.14,1.23],[.32,.87,.912,0,.116]],null,.52);
    f.gem(coral,[0,.269,.063],[.554,.304,.536],null,1);
    f.blade(bone,[-.142,.5,.159],[.142,.5,.159],[0,.686,.501],.087);
    f.gem(ink,[0,.042,-.532],[.39,.188,.133]);
    for (const s of sides) {
      f.gem(pink,[s*.139,.044,-.639],[.091,.065,.046]);
      f.gem(sun,[s*.257,.057,-.598],[.038,.036,.031]);
      f.blade(bone,[s*.211,-.056,-.478],[s*.289,-.091,-.521],[s*.09,-.264,-.759],.075);
      f.blade(coral,[s*.41,.27,-.345],[s*.502,.041,.206],[s*.76,.348,.19],.109);
      for (let i=0;i<3;i++) f.box(ink,[s*.318,.416,.068+i*.093],[.131,.032,.041],[0,0,-s*.63]);
    }
  });
  // Each tripod contains alternating feet from the two sides.
  const tripods = sides.map(s=>part(root,`tripod${s}`,[0,.56,0],f=>{
    for (let i=-1;i<=1;i++) {
      const a=i===0?s:-s, z=i*.385;
      const knee=[a*(i===0?.885:.782),.151,z], foot=[a*(i===0?1.108:.891),-.56,z*1.48];
      f.rod(shellBlue,[a*.267,0,z*.57],knee,.124,.076,5);
      f.gem(coral,knee,[.144,.156,.154]);
      f.rod(ink,knee,foot,.112,.014,5);
      f.blade(rose,knee,[knee[0]+a*.128,.156,z],foot,.062);
    }
  }));
  const pincers = sides.map(s=>part(body,`pincer${s}`,[s*.365,0,-.262],f=>{
    f.rod(shellBlue,origin,[s*.256,-.084,-.313],.11);
    f.gem(coral,[s*.256,-.084,-.36],[.219,.196,.232]);
    f.blade(bone,[s*.395,-.19,-.43],[s*.407,.026,-.401],[s*.21,-.101,-.789],.095);
    f.blade(rose,[s*.108,-.157,-.411],[s*.109,.015,-.371],[s*.161,-.062,-.679],.083);
  }));
  return {mount:body,pose(t,run,fire){
    body.position.y=.61+.023*sin(t*5)+run*.051*cos(t*22);
    body.rotation.x=.065*sin(t*3)-.19*fire;
    sides.forEach((s,i)=>{
      tripods[i].position.set(0,.56+.165*run*Math.max(0,s*sin(t*13)),s*.152*cos(t*13)*run);
      pincers[i].rotation.set(.123*sin(4*t+s)+fire*.52,s*(fire*.44-.09),s*.12);
    });
  }};
}

function wisp(root,part) {
  const body = part(root,'ray',[0,.75,0],f=>{
    f.gem(shellBlue,origin,[.303,.282,.6],null,1);
    f.gem(lilac,[0,.089,-.061],[.27,.205,.535]);
    f.gem(ink,[0,-.053,-.458],[.281,.196,.19]);
    f.blade(violet,[-.044,.172,-.232],[.044,.172,.315],[0,.614,.352],.064);
    f.blade(mint,[0,.208,-.156],[0,.296,.111],[0,.551,.308],.046);
    for (const s of sides) {
      f.blade(lilac,[s*.233,.016,-.321],[s*.128,.086,-.374],[s*.356,.12,-.798],.079);
      f.blade(jade,[s*.145,-.087,.163],[s*.067,.072,.416],[s*.372,-.384,1.22],.057);
      f.rod(mint,[s*.164,-.128,.14],[s*.223,-.579,.434],.023,.007,5);
      f.gem(mint,[s*.223,-.579,.434],[.033,.092,.033]);
    }
  });
  body.scale.y=1.175;
  const eye=part(body,'iris',[0,-.056,-.628],f=>{
    f.ring(mint,origin,.087,.018,null,10);
    f.gem(frost,origin,[.033,.077,.045]);
  },light);
  const wings=sides.map(s=>part(body,`fin${s}`,[s*.186,0,0],f=>{
    f.blade(violet,[0,.062,-.389],[0,-.056,.452],[s*1.054,.045,.414],.094);
    for(let i=0;i<4;i++){
      const x=s*(.904-.22*i);
      f.blade(i%2?jade:lilac,[x,.052,.167],[x-s*.225,.06,.09],[x+s*.198,-.111,.686+.075*i],.035);
    }
    f.blade(lilac,[0,.025,-.442],[0,.116,-.133],[s*1.119,.043,.463],.044);
    f.rod(mint,[s*.064,.073,-.389],[s*1.109,.044,.449],.022,.009,5);
  }));
  return {mount:body,pose(t,run,fire){
    body.position.y=.75+.091*sin(2.77*t);
    body.rotation.set(-.17*run+.124*fire,0,.114*sin(2*t));
    eye.scale.setScalar(1+.45*fire+.1*sin(t*7));
    sides.forEach((s,i)=>wings[i].rotation.z=s*(.48*sin(4.1*t)+.12*run));
  }};
}

// All walkers use a three-unit skeleton. The broad colossus, hunched bruiser,
// stilt-legged marksman and scavenger each have their own armor and reach.
function walker(root,part,kind) {
  const tall = kind==='golem', slim = kind==='sniper', cargo = kind==='hoarder';
  const scale = tall?3:slim?2/3:1;
  const frame = pivot(root,origin);
  frame.scale.setScalar(scale);
  const hide = tall?rock:slim?violet:cargo?jade:rose;
  const plate = tall?0x9bafbd:slim?lilac:cargo?sand:coral;
  const glow = tall?cyan:slim?pink:cargo?sun:amber;
  const hipY = slim?1.477:1.036;
  const span = slim?.183:tall?.415:.318;
  const trunk = part(frame,'trunk',[0,hipY,0],f=>{
    if (tall) {
      f.shell(ink,origin,[[-.179,1.025,.724],[.28,1.18,.82],[1.247,1.776,1.146]]);
      for(let i=0;i<3;i++) {
        const y=.13+i*.288;
        f.shell(rock,[0,y,0],[[-.144,1.1+i*.19,.908],[.089,1.4+i*.188,1.04],[.139,1.35+i*.18,.944]]);
        f.box(cyan,[0,y,-.535],[.081,.22,.042]);
      }
      f.shell(plate,[0,1.162,0],[[-.341,1.36,.975],[.034,2.12,1.304],[.33,1.811,1.09]]);
      f.shell(rock,[0,1.521,-.286],[[-.304,.746,.694],[.208,.706,.631],[.371,.41,.435]]);
      f.box(ink,[0,1.414,-.68],[.511,.511,.182],[0,0,PI/4]);
      f.box(cyan,[0,1.414,-.781],[.324,.324,.062],[0,0,PI/4]);
      f.box(ink,[0,1.414,-.824],[.167,.167,.06],[0,0,PI/4]);
      for(const s of sides) {
        f.box(rock,[s*.613,1.029,-.57],[.317,.793,.238],[0,0,-s*.643]);
        f.box(cyan,[s*.6,1.038,-.695],[.069,.56,.025],[0,0,-s*.643]);
        f.blade(plate,[s*.427,1.259,.268],[s*.887,1.193,.287],[s*.841,1.977,.47],.261);
      }
    } else if (slim) {
      f.shell(shellBlue,origin,[[-.17,.44,.404],[.294,.321,.286],[.763,.638,.564],[.961,.314,.32]]);
      f.gem(plate,[0,.706,-.094],[.374,.27,.319]);
      f.gem(ink,[0,1.036,-.137],[.302,.293,.393]);
      f.rod(hide,[0,1.039,-.321],[0,1.039,-.532],.184,.174,8);
      f.rod(glow,[0,1.039,-.534],[0,1.039,-.569],.115,.112,8);
      for (const s of sides) {
        f.blade(plate,[s*.198,.997,-.35],[s*.062,1.248,-.013],[s*.337,1.539,.367],.082);
        f.blade(hide,[s*.309,.715,.097],[s*.076,.889,.108],[s*.6,-.21,.627],.121);
        f.box(glow,[s*.123,.713,-.38],[.156,.034,.039],[0,0,s*.591]);
      }
    } else if (cargo) {
      f.gem(hide,[0,.48,-.09],[.81,.779,.681],null,1);
      f.shell(0x663858,[0,.843,.423],[[-.832,1.204,.927],[-.518,1.738,1.228],[.56,1.77,1.25],[.886,1.31,.954]]);
      for(let j=-1;j<=1;j++) {
        f.box(sand,[j*.55,.99,.526],[.492,1.383,1.061],[0,0,-j*.091]);
        f.box(ink,[j*.55,1.071,1.071],[.388,.286,.061]);
        f.box(glow,[j*.55,1.064,1.111],[.106,.101,.034],[0,0,.785]);
        f.gem(j===0?sun:mint,[j*.433,1.622,.467],[.213,.347,.211],[.14,0,-j*.304]);
      }
      for (const h of [.509,1.307]) f.box(ink,[0,h,.482],[1.851,.094,1.264]);
      f.gem(ink,[0,.843,-.589],[.502,.436,.386]);
      f.gem(plate,[0,1.013,-.575],[.602,.336,.43]);
      for(const s of sides) {
        f.gem(glow,[s*.174,.792,-.919],[.093,.081,.052]);
        f.blade(bone,[s*.38,.72,-.761],[s*.264,.516,-.697],[s*.593,.863,-1.154],.092);
      }
    } else {
      f.gem(shellBlue,[0,.706,.036],[.949,.869,.648],null,1);
      f.shell(hide,[0,.709,0],[[-.647,.979,.78],[.399,1.951,1.396],[.782,1.125,.81]]);
      f.gem(ink,[0,1.054,-.531],[.534,.602,.468]);
      f.gem(plate,[0,1.299,-.45],[.636,.457,.548]);
      f.box(glow,[0,1.058,-.968],[.574,.069,.044]);
      for(const s of sides) {
        f.blade(bone,[s*.248,.846,-.851],[s*.444,.922,-.574],[s*.672,1.5,-.939],.153);
        f.blade(plate,[s*.338,1.416,.04],[s*.742,.907,.277],[s*.9,1.958,.516],.216);
        for(let i=0;i<3;i++) f.box(glow,[s*(.313+.065*i),.339+i*.135,-.589-i*.046],[.302,.041,.066],[0,0,s*.31]);
      }
    }
  });
  const limbs = sides.map(s=>{
    const leg = part(frame,`stride${s}`,[s*span,hipY,0],f=>{
      const w = slim?.127:tall?.329:.259, y=-hipY;
      f.rod(ink,origin,[0,y*.524,-.137],w,w*.759,6);
      f.rod(hide,[0,y*.524,-.137],[0,y*.91,.038],w*.958,w*.647,6);
      if (tall) {
        f.shell(rock,[0,y,0],[[.012,.653,.87,0,-.137],[.381,.738,.662],[.478,.532,.601]]);
        f.box(glow,[0,-.56,-.322],[.384,.048,.112]);
        f.box(plate,[0,-.747,-.343],[.431,.301,.243]);
      } else {
        f.gem(plate,[0,y*.527,-.144],[w*1.12,w*1.31,w*1.263]);
        f.shell(hide,[0,y,0],[[0,w*2.19,w*3,0,-w*.581],[w*.95,w*1.725,w*1.952]]);
        for (const a of sides) f.rod(bone,[a*w*.56,y+.128,-w],[a*w*.66,y+.016,-w*2.612],w*.418,.014,5);
      }
    });
    const arm = part(trunk,`reach${s}`,[s*(slim?.352:tall?1.11:.897),slim?.715:1.069,0],f=>{
      if (slim) {
        f.gem(hide,origin,[.241,.258,.269]);
        f.rod(ink,origin,[s*.112,-.467,.125],.127,.078);
        f.rod(plate,[s*.112,-.467,.125],[0,-.382,-.421],.123,.079);
        f.gem(ink,[0,-.382,-.417],[.119,.129,.151]);
        if (s===1) {
          f.rod(shellBlue,[0,-.217,.511],[0,-.217,-1.739],.139,.083,6);
          f.rod(glow,[0,-.217,-1.74],[0,-.217,-1.854],.08);
          for (const a of sides) f.blade(plate,[0,-.21,-.517],[0,-.21+a*.186,-.488],[0,-.21+a*.124,-2.065],.076);
          f.ring(glow,[0,-.217,-1.376],.188,.017);
        }
      } else if(tall) {
        f.shell(rock,origin,[[-.39,.685,.839],[.279,.99,1.135],[.501,.781,.862]]);
        f.rod(cyan,origin,[s*.217,-1.345,-.226],.131);
        f.box(plate,[s*.09,-.576,-.04],[.551,.303,.601],[.153,0,0]);
        f.shell(rock,[s*.201,-1.159,-.212],[[-.461,.845,.948],[-.255,.998,1.116],[.322,.77,.783]], [.186,0,0]);
        for(let i=-1;i<=1;i++) f.box(plate,[s*.204+i*.265,-1.473,-.745],[.242,.473,.396],[.203,0,0]);
        f.box(glow,[s*.211,-1.038,-.684],[.539,.074,.053]);
      } else {
        f.gem(plate,origin,[.46,.443,.52]);
        f.rod(hide,origin,[s*.267,-.656,.097],.299,.197,6);
        f.rod(ink,[s*.267,-.656,.097],[s*.169,-1.262,-.472],.179,.317,6);
        if (cargo) {
          f.gem(plate,[s*.169,-1.15,-.409],[.374,.344,.428]);
          for(const a of sides) f.blade(bone,[s*.17+a*.241,-1.22,-.513],[s*.17+a*.109,-1.181,-.723],[s*.17+a*.14,-1.674,-.99],.088);
        } else {
          f.gem(hide,[s*.199,-1.238,-.449],[.532,.526,.604],null,1);
          f.rod(plate,[s*.243,-.774,-.079],[s*.202,-1.071,-.295],.426,.489,8);
          for (let i=-1;i<=1;i++) f.gem(glow,[s*.189+i*.217,-1.308,-.925],[.085,.156,.091]);
          f.blade(bone,[s*.178,.334,-.144],[s*.321,.145,.076],[s*.627,.766,.196],.12);
        }
      }
    });
    return {s,leg,arm};
  });
  return {mount:trunk,pose(t,run,fire){
    const phase = t*(tall?4:slim?10:7), stride=sin(phase)*run;
    trunk.position.y = hipY+.037*sin(t*3)+.08*run*sin(phase)**2;
    trunk.rotation.set(-.117*run+.059*fire,-.099*stride,.033*stride);
    for (const {s,leg,arm} of limbs) {
      leg.rotation.x=s*stride*(slim?.683:.443);
      arm.rotation.x = .062*sin(3*t+s) + (slim&&s>0 ? .104*fire : -.386*s*stride+fire*(s>0?1.115:.643));
      arm.rotation.z = s*(.054+.033*cos(2.6*t)+.14*fire);
    }
  }};
}

function machine(root,part,drone) {
  if (!drone) part(root,'stand',origin,f=>{
    f.rod(ink,[0,.116,0],[0,.787,0],.211,.171,8);
    f.rod(steel,[0,.257,0],[0,.595,0],.252,.228,8);
    for(let i=0;i<3;i++) {
      const x=.546*sin(i*TAU/3), z=.546*cos(i*TAU/3);
      f.rod(rubber,[0,.506,0],[x,.083,z],.093,.113,5);
      f.rod(orange,[x,.193,z],[x,0,z],.097,.164,6);
    }
    f.rod(orange,[0,.631,0],[0,.767,0],.336,.292,10);
  });
  const body=part(root,'optronics',[0,drone?.49:1.047,0],f=>{
    f.shell(white,origin,[[-.272,.36,.437],[-.105,.698,.714],[.174,.687,.741],[.279,.493,.649]]);
    f.gem(ink,[0,0,-.321],[.319,.218,.125]);
    f.rod(cyan,[0,0,-.397],[0,0,-.471],.117,.089,10);
    f.rod(ink,[0,0,-.473],[0,0,-.483],.049);
    f.box(orange,[0,.214,.044],[.133,.151,.667]);
    f.rod(ink,[-.197,.155,.193],[-.197,.514,.294],.021);
    f.gem(cyan,[-.197,.516,.294],[.041,.043,.041]);
    for (const s of sides) {
      f.box(slate,[s*.291,.034,0],[.166,.223,.344]);
      f.box(cyan,[s*.163,-.012,.351],[.096,.043,.047]);
      if(drone) {
        f.ring(orange,[s*.569,.03,0],.236,.052,[PI/2,0,0]);
        f.rod(rubber,[s*.566,-.067,0],[s*.566,.106,0],.107,.093);
        f.blade(white,[s*.153,-.163,.191],[s*.307,-.13,.054],[s*.443,-.412,.4],.063);
      }
    }
  });
  const rotors=drone && sides.map(s=>part(body,`rotor${s}`,[s*.569,.036,0],f=>{
    for(let i=0;i<3;i++) f.blade(cyan,origin,[.185*sin(i*TAU/3),0,.185*cos(i*TAU/3)],
      [.182*sin(i*TAU/3+.498),0,.182*cos(i*TAU/3+.498)],.012);
  },light));
  const guns=part(body,'blasters',[0,drone?-.226:0,0],f=>{
    for (const s of sides) {
      const x=s*(drone?.169:.427), r=drone?.059:.114, z=drone?-.512:-.793;
      f.rod(ink,[x,0,.218],[x,0,z],r*1.165,r*.83,8);
      f.rod(slate,[x,0,.173],[x,0,z*.414],r*1.264);
      f.rod(orange,[x,0,z*.776],[x,0,z*.936],r);
      f.rod(cyan,[x,0,z],[x,0,z-.018],r*.62);
    }
  });
  return {mount:body,pose(t,run,fire){
    body.rotation.y = .245*sin(2*t)*(1-fire);
    guns.position.z = fire*(.065+.055*sin(35*t));
    if (drone) {
      body.position.y=.488+.064*sin(t*4);
      body.rotation.x=-.158*run;
      body.rotation.z=.088*sin(t*3);
      rotors[0].rotation.y=t*28;
      rotors[1].rotation.y=-t*28;
    }
  }};
}

function jelly(root,part) {
  const bell=part(root,'bell',[0,5.56,0],f=>{
    f.gem(shellBlue,[0,-.13,0],[1.946,1.178,1.936],null,1);
    f.gem(violet,[0,.312,0],[2.477,1.658,2.477],null,1);
    f.rod(mint,[0,-.138,0],[0,.064,0],2.425,2.573,16);
    f.rod(jade,[0,.065,0],[0,.41,0],2.613,2.333,16);
    f.gem(lilac,[0,1.618,0],[.881,.854,.867]);
    for(let i=0;i<12;i++) {
      const a=i*PI/6,x=sin(a),z=cos(a);
      f.blade(i%2?lilac:jade,[x*2.47-z*.609,.208,z*2.47+x*.609],
        [x*2.47+z*.609,.208,z*2.47-x*.609],[x*.34,2.016,z*.34],.224);
      f.gem(i%2?mint:cyan,[x*2.121,.794,z*2.121],[.114,.256,.114],[.42*z,0,-.42*x]);
      f.blade(violet,[x*2.181-z*.661,-.172,z*2.181+x*.661],
        [x*2.181+z*.661,-.172,z*2.181-x*.661],[x*2.414,-1.085,z*2.414],.164);
    }
    f.gem(ink,[0,-.577,-1.564],[.882,.778,.57],null,1);
    f.ring(lilac,[0,-.604,-2.013],.54,.082);
  });
  const heart=part(bell,'pearl',[0,-.612,-2.138],f=>{
    f.ring(cyan,origin,.377,.059);
    f.gem(frost,origin,[.156,.342,.113]);
    f.gem(mint,[0,-.629,2.138],[.57,.726,.57]);
  },light);
  const tendrils=[];
  for(let k=0;k<3;k++) tendrils.push(part(bell,`veil${k}`,[0,-.547,0],f=>{
    for(let i=0;i<4;i++) {
      const a=i*PI/2+k*PI/6+.241;
      let prev=[sin(a)*1.235,0,cos(a)*1.235];
      for(let j=1;j<=7;j++) {
        const r=1.325+.389*sin(1.252*j+k), b=a+.354*sin(.8*j+i);
        const next=[r*sin(b),-j*(.667-.055*((i+k)%3)),r*cos(b)];
        f.rod(j===3||j===6?mint:k===1?jade:violet,prev,next,.158-.015*j,.146-.015*j,5);
        prev=next;
      }
      f.gem(k%2?cyan:mint,prev,[.099,.228,.099]);
    }
  }));
  return {mount:bell,pose(t,run,fire){
    const beat=sin(2.412*t);
    bell.position.y=5.56+.168*beat;
    bell.scale.set(1-.036*beat,.998+.036*beat,1-.036*beat);
    heart.scale.setScalar(1+.13*sin(6*t)+.547*fire);
    tendrils.forEach((v,i)=>v.rotation.set(.128*cos(2*t+2*i)+.115*run,.219*sin(t+i),.173*sin(1.77*t+2*i)));
  }};
}

function worm(root,part) {
  const plates=[];
  let parent=pivot(root,origin);
  parent.scale.y=.982;
  for(let k=0;k<3;k++) {
    const r=1.53-.124*k;
    parent=part(parent,`coil${k}`,[0,k?2.134:0,0],f=>{
      f.rod(ember,[0,0,0],[0,2.233,0],r*.817,r*.753,10);
      for(let j=0;j<3;j++) {
        const y=.712*j;
        f.rod(amber,[0,y,0],[0,y+.16,0],r*.902,r*.913,10);
        f.rod(ink,[0,y+.131,0],[0,y+.664,0],r,r*.881,10);
        f.shell(0x503451,[0,y,0],[[.174,1.32,.294,0,-r*.911],[.567,1.472,.328,0,-r*.841],
          [.69,.866,.286,0,-r*.819]]);
        for(const s of sides) {
          f.blade(0x864254,[s*r*.783,y+.134,-.492],[s*r*.692,y+.617,.455],[s*r*1.375,y+.845,.672],.242);
          f.blade(orange,[s*r*.893,y+.164,-.398],[s*r*.766,y+.363,-.552],[s*r*1.293,y+.796,.533],.054);
          f.box(amber,[s*.351,y+.413,-r*.905-.142],[.497,.081,.088],[0,0,s*.291]);
        }
      }
    });
    plates.push(parent);
  }
  const skull=part(parent,'skull',[0,2.127,-.055],f=>{
    f.gem(ink,[0,.568,-.102],[1.684,1.287,1.51],null,1);
    f.gem(0x783952,[0,1.169,-.256],[1.543,.906,1.575],null,1);
    f.gem(ember,[0,.467,-1.442],[1.132,.897,.424]);
    f.ring(ink,[0,.469,-1.573],.947,.286,null,10);
    f.ring(amber,[0,.469,-1.869],.621,.089,null,10);
    f.gem(sun,[0,.469,-1.89],[.394,.394,.14]);
    for (let i=0;i<9;i++) {
      const a=i*TAU/9;
      f.rod(bone,[.938*sin(a),.469+.938*cos(a),-1.728],[.57*sin(a),.469+.57*cos(a),-2.267],.158,.009,5);
    }
    for (const s of sides) {
      f.blade(ink,[s*.419,1.707,-.711],[s*1.241,1.127,-.286],[s*1.609,2.573,.849],.329);
      f.blade(orange,[s*.919,1.67,-.622],[s*1.269,1.306,-.338],[s*1.671,2.555,.867],.116);
      f.gem(sun,[s*1.003,1.21,-1.232],[.287,.149,.178],[0,0,s*.414]);
      f.blade(0x753951,[s*1.081,.84,-1.041],[s*1.19,.124,-1.106],[s*1.854,.259,-2.333],.267);
    }
  });
  const jaw=part(skull,'jaw',[0,-.372,-.866],f=>{
    f.gem(ink,[0,-.014,-.667],[1.231,.481,1.077]);
    for(const s of sides) {
      f.rod(bone,[s*.746,.024,-1.273],[s*.777,.727,-1.658],.229,.006,5);
      f.box(amber,[s*.421,-.171,-1.532],[.613,.124,.164],[0,0,s*.32]);
    }
  });
  return {mount:skull,pose(t,run,fire){
    plates[0].rotation.set(0,0,0);
    plates[1].rotation.set(.066+.049*sin(2*t-1)-.117*fire,0,.113*sin(1.73*t-1.224));
    plates[2].rotation.set(-.22+.049*sin(2*t-2)-.117*fire,0,.113*sin(1.73*t-2.448));
    skull.rotation.x=.066*cos(t*3)+.156*fire;
    jaw.rotation.x=-.183-.121*sin(t*4)-.522*fire;
  }};
}

function regent(root,part) {
  const body=part(root,'sovereign',[0,3.43,0],f=>{
    f.shell(ink,origin,[[-1.479,.314,.591],[-.921,1.017,.822],[.391,1.886,1.156],[.887,.931,.863]]);
    f.shell(white,origin,[[-.647,.59,.658],[-.112,1.401,1.012],[.544,2.05,1.217],[.807,1.216,.986]]);
    f.box(gold,[0,.134,-.591],[.882,.882,.188],[0,0,PI/4]);
    f.ring(ink,[0,.134,-.741],.436,.129,null,12);
    f.ring(amber,[0,.134,-.825],.335,.044,null,12);
    f.gem(sun,[0,.134,-.851],[.164,.324,.178]);
    f.shell(ink,[0,1.118,0],[[-.391,.392,.618],[.13,.782,.816],[.584,.507,.484]]);
    f.box(amber,[0,1.122,-.413],[.557,.085,.079]);
    f.blade(gold,[-.172,1.372,-.406],[.172,1.372,-.406],[0,.778,-.594],.079);
    for(const s of sides) {
      f.blade(bone,[s*.132,1.336,-.136],[s*.471,.929,-.048],[s*.708,2.25,.131],.167);
      f.box(sand,[s*.58,.546,-.446],[.916,.129,.204],[0,0,s*.459]);
      f.gem(gold,[s*1.159,.594,.053],[.721,.502,.648]);
      f.blade(white,[s*.603,.766,.023],[s*1.532,.349,-.281],[s*1.976,1.367,.337],.358);
      f.rod(ink,[s*.366,-.741,0],[s*.61,-2.685,.143],.349,.204,6);
      f.shell(sand,[s*.61,-2.711,0],[[-.612,.192,.314,0,-.28],[.117,.541,.713],[.55,.416,.5]]);
      f.blade(white,[s*.088,-.616,-.309],[s*.646,-.587,-.261],[s*1.07,-2.581,-.632],.231);
      f.blade(0x763760,[s*.299,-.578,.328],[s*1.13,-.373,.602],[s*1.741,-3.386,1.277],.274);
      f.blade(gold,[s*.644,-.567,-.333],[s*.719,-.794,-.413],[s*1.088,-2.773,-.648],.071);
    }
    f.blade(ink,[-.39,-.674,-.416],[.39,-.674,-.416],[0,-2.694,-.746],.123);
    f.box(sun,[0,-1.229,-.617],[.219,.219,.062],[0,0,PI/4]);
    f.rod(ink,[-1.25,.464,0],[-1.535,-.334,.175],.242);
    f.rod(gold,[-1.535,-.334,.175],[-1.211,-.565,-1.158],.364,.186,8);
    f.gem(ink,[-1.211,-.565,-1.16],[.314,.349,.321]);
    for(let i=0;i<4;i++) f.rod(bone,[-1.418+i*.138,-.579,-1.264],[-1.446+i*.127,-.297,-1.644],.096,.035,5);
  });
  const halo=part(body,'orrery',[0,1.065,.449],f=>{
    f.ring(gold,origin,1.287,.078,null,32);
    f.ring(sun,origin,1.061,.022,null,32);
    for(let i=0;i<24;i++) {
      const a=i*PI/12;
      f.box(i%3?bone:gold,[1.222*sin(a),1.222*cos(a),0],[i%3?.052:.136,i%3?.174:.452,.128],[0,0,-a]);
      if(i%6===0) f.gem(sun,[1.477*sin(a),1.477*cos(a),0],[.091,.113,.091]);
    }
  });
  const wings=sides.map(s=>part(body,`pinion${s}`,[s*.745,.405,.469],f=>{
    f.rod(ink,origin,[s*2.078,1.099,.818],.241,.174,6);
    f.rod(gold,[s*.61,.23,.142],[s*2.397,1.136,.957],.142,.11,6);
    f.ring(gold,[s*2.132,1.028,.746],.409,.085,null,10);
    f.gem(sun,[s*2.132,1.028,.746],[.191,.363,.172]);
    for(let i=0;i<6;i++) {
      const x=2.175-.206*i,y=.939-.178*i;
      const end=[s*(4.75-.457*i),1.89-.748*i,1.977+.126*i];
      f.blade(i%2?bone:white,[s*x,y+.217,.956],[s*(x-.096),y-.328,.71],end,.156);
      f.blade(gold,[s*x,y+.16,.791],[s*(x+.211),y-.269,.684],[end[0]+s*.093,end[1]-.09,end[2]-.165],.086);
      f.rod(amber,[s*(x+.26),y-.078,.716],[end[0],end[1]-.11,end[2]-.209],.035,.009,5);
    }
  }));
  const mace=part(body,'sundial',[1.221,.501,0],f=>{
    f.rod(ink,origin,[.474,-.912,.204],.247);
    f.rod(sand,[.474,-.912,.204],[.617,-1.465,-.796],.407,.249,8);
    f.gem(ink,[.617,-1.465,-.796],[.32,.377,.369]);
    f.rod(ink,[.617,-1.465,.201],[.617,-1.465,-3.176],.114);
    f.rod(gold,[.617,-1.465,-1.252],[.617,-1.465,-2.717],.14,.174);
    f.rod(ink,[.617,-1.465,-2.573],[.617,-1.465,-3.844],.763,.567,8);
    for (let i=0;i<8;i++) {
      const x=sin(i*PI/4), y=cos(i*PI/4);
      f.blade(gold,[.617+x*.423,-1.465+y*.423,-2.328],[.617+x*.456,-1.465+y*.456,-4.023],
        [.617+x*1.061,-1.465+y*1.061,-3.27],.223);
    }
    f.ring(amber,[.617,-1.465,-3.812],.56,.054);
    f.rod(bone,[.617,-1.465,-3.769],[.617,-1.465,-4.442],.378,.013,6);
  });
  return {mount:body,pose(t,run,fire){
    body.position.y=3.43+.116*sin(t*2);
    body.rotation.y=.075*sin(1.5*t)-.163*fire;
    halo.rotation.z=t*.264;
    sides.forEach((s,i)=>wings[i].rotation.set(.071*sin(2.3*t),-s*(.2*run+.133*sin(2*t)),s*(.082*sin(2*t)-.091*fire)));
    mace.rotation.set(.087+.077*sin(1.86*t)+1.327*fire,-.149,.054);
  }};
}

function eliteAura(root,part,elite,height) {
  const fire=elite==='fire', ice=elite==='ice';
  const orbit=part(root,`aura-${elite}`,[0,height*.65,0],f=>{
    for(let i=0;i<6;i++) {
      const a=i*PI/3,x=sin(a),z=cos(a),h=i%2?.1:-.157;
      const p=(r,y,offset=0)=>[r*x+offset*z,y+h,r*z-offset*x];
      if(fire) {
        f.blade(hot(0xff3513,2),p(.486,0,-.077),p(.481,-.037,.06),p(.413,.332,.155),.033);
        f.blade(sun,p(.503,0,-.036),p(.506,-.023,.053),p(.53,.171,.056),.023);
        f.gem(amber,p(.42,.43,.165),[.012,.036,.012]);
      } else if(ice) {
        f.rod(cyan,p(.394,-.101),p(.498,.047),.003,.065,4);
        f.rod(frost,p(.498,.047),p(.623,.245),.065,.002,4);
        f.gem(cyan,p(.481,.202,.071),[.018,.034,.018]);
      } else {
        const bolts=[p(.418,-.113,-.211),p(.483,.034,.013),p(.485,-.026,-.02),p(.427,.188,.147)];
        for(let j=0;j<3;j++) f.rod(j===1?frost:sun,bolts[j],bolts[j+1],.014,.009,4);
        f.gem(sun,bolts[3],[.024,.024,.024]);
      }
    }
  },light);
  return t=>{
    orbit.rotation.y=t*(fire?1.47:ice?-.83:3.3);
    orbit.position.y=height*(.606+.043*sin(4*t));
    orbit.scale.set(height,height*(1+(fire?.178:ice?.039:.246)*sin(t*(fire?21:ice?3:31))),height);
  };
}

// Loot catalog order. Shape, enamel and luminous detail are independent so
// the inventory stays recognizable even without its HUD illustrations.
const charms = [
  [17,orange,amber], [4,steel,pink], [15,pearl,cyan], [12,ember,amber],
  [28,jade,cyan], [9,coral,pink], [13,jade,mint], [20,white,pink],
  [8,steel,amber], [6,gold,sun], [21,slate,cyan], [3,orange,amber],
  [18,orange,sun], [25,pearl,mint], [5,gold,cyan], [24,rose,pink],
  [22,gold,amber], [14,jade,mint], [26,orange,sun], [29,lilac,sun],
  [0,coral,pink], [10,bone,cyan], [27,sand,mint], [19,steel,cyan],
  [23,gold,amber], [31,violet,frost], [7,jade,cyan], [16,violet,cyan],
  [2,white,mint], [1,orange,amber], [11,pearl,frost], [30,violet,pink]
];

// Local +Z points away from the mounting rail. Cache the individual charms;
// only the single merged inventory mesh belongs to this particular actor.
function miniature(item) {
  const key=`charm/${item}`;
  if(library.has(key)) return library.get(key);
  const f=new Forge();
  const [id,enamel,glow]=charms[item];
  f.box(ink,[0,0,-.022],[.064,.068,.063]);
  switch(id) {
    case 0: // canister
    case 1: // paired cells
    case 2: // vial
    case 3: { // booster
      const r=id===1?.021:.036;
      for(const x of id===1?[-.025,.025]:[0]) {
        f.rod(id===2?glow:enamel,[x,-.05,0],[x,.054,0],r,r,8);
        for (const y of [-.052,.04]) f.rod(steel,[x,y,0],[x,y+.016,0],r+.005);
        f.rod(ink,[x,.056,0],[x,.074,0],r*.66);
        f.box(glow,[x,0,r],[.013,.058,.009]);
      }
      if (id===2) {
        f.rod(white,[0,.069,0],[0,.084,0],.031);
        for(const a of [0,PI/2]) f.box(white,[0,0,.043],[.057,.015,.009],[0,0,a]);
      }
      if (id===3) for (const s of sides) f.blade(gold,[s*.03,.009,0],[s*.028,-.043,0],[s*.061,-.074,0],.012);
      break;
    }
    case 4: // lens
    case 5: // orbital gyroscope
    case 6: // sun coin
    case 7: { // turbine
      f.rod(slate,[0,0,-.01],[0,0,.017],.05,.05,10);
      f.ring(id===6?gold:enamel,[0,0,.023],.05,.011,null,10);
      if (id===4) {
        f.rod(rose,[0,0,.017],[0,0,.026],.042);
        for(const a of [0,PI/2]) f.box(white,[0,0,.031],[.009,.121,.009],[0,0,a]);
      }
      if (id===5) f.ring(glow,[0,0,.032],.052,.006,[.924,0,.56]);
      if (id===6) f.box(gold,[0,0,.022],[.054,.054,.015],[0,0,PI/4]);
      if (id===7) for(let i=0;i<5;i++) {
        const a=i*TAU/5;
        f.box(pearl,[.027*sin(a),.027*cos(a),.026],[.014,.034,.012],[0,0,-a+.39]);
      }
      f.gem(glow,[0,0,.036],[.02,.02,.018]);
      break;
    }
    case 8: // knuckle
    case 9: // first aid
    case 10: // hourglass
    case 11: { // bell
      if (id===11) {
        f.rod(enamel,[0,-.036,0],[0,.037,0],.052,.027,8);
        f.ring(glow,[0,-.037,0],.052,.006,[PI/2,0,0],8);
        f.gem(glow,[0,-.04,0],[.021,.022,.021]);
        f.ring(steel,[0,.047,0],.022,.008,null,8);
        break;
      }
      if (id===10) {
        for (const s of sides) {
          f.rod(glow,[0,s*.046,0],origin,.035,.008,6);
          f.box(gold,[0,s*.052,0],[.088,.018,.067]);
          f.rod(steel,[s*.039,-.05,0],[s*.039,.05,0],.005);
        }
        break;
      }
      f.box(enamel,origin,[.105,.087,.047]);
      f.box(ink,[0,.009,.025],[.085,.041,.009]);
      if (id===8) for(let i=0;i<3;i++) f.box(gold,[-.03+.03*i,.023,.036],[.021,.051,.021]);
      if (id===9) for(const a of [0,PI/2]) f.box(white,[0,0,.032],[.065,.019,.011],[0,0,a]);
      break;
    }
    case 12: // crystal
    case 13: // geode
    case 14: // flower
    case 15: { // feather
      const count=[1,3,6,4][id-12];
      for(let i=0;i<count;i++){
        const a=id===14?i*TAU/count:(i-(count-1)*.5)*.55;
        f.gem(i%2?enamel:glow,[sin(a)*.039,cos(a)*.039,.015],[.019,.047,.018],[0,0,-a]);
      }
      if(id===15) f.blade(white,[-.03,.009,0],[.021,.021,0],[.044,-.081,.021],.017);
      f.gem(gold,[0,0,.028],[.032,.029,.028]);
      break;
    }
    case 16: // circuit
    case 17: // coil
    case 18: // cooling fins
    case 19: { // fuse
      f.box(slate,origin,[.086,.11,.043]);
      for(let i=-2;i<=2;i++) {
        f.box(i%2?enamel:glow,[0,i*.02,.026],[id===17?.102:.072,.009,.016],[0,0,id===17?.118:0]);
      }
      if(id===16) f.box(ink,[0,.013,.034],[.052,.052,.009],[0,0,.785]);
      if(id===18) for(const s of sides) f.box(white,[s*.039,0,.036],[.011,.128,.023]);
      if(id===19) f.rod(gold,[0,0,.042],[0,.088,.042],.017);
      break;
    }
    case 20: // horn
    case 21: // fork
    case 22: // crown
    case 23: { // claw
      const n=id-19;
      f.rod(sand,[-.045,0,0],[.045,0,0],.022);
      for(let i=0;i<n;i++) {
        const x=(i-(n-1)*.5)*.029;
        f.rod(id===22?gold:bone,[x,0,0],[x*1.33,id===23?-.067:.081-Math.abs(x),.039],.018,.001,5);
      }
      f.gem(glow,[0,0,.026],[.017,.021,.016]);
      break;
    }
    case 24: // iris
    case 25: // bird
    case 26: // sentinel
    case 27: { // root heart
      if(id===24) {
        f.gem(enamel,origin,[.071,.045,.04]);
        f.ring(gold,[0,0,.034],.027,.006,null,8);
        f.gem(glow,[0,0,.043],[.012,.024,.01]);
        break;
      }
      f.gem(enamel,origin,[.058,.063,.045]);
      for(const s of sides){
        f.gem(glow,[s*.021,.018,.036],[.012,.013,.013]);
        f.blade(id===25?white:gold,[s*.028,0,0],[s*.022,.032,0],
          [s*(id===25?.084:.057),id===27?-.068:.059,.026],.012);
      }
      if(id===26) f.ring(cyan,[0,.077,0],.039,.006,[PI/2,0,0],8);
      break;
    }
    default: { // sealed relics: kite, prism, star and orbit
      const n=id-24;
      f.ring(gold,origin,.057,.009,null,n);
      f.gem(glow,[0,0,.019],[.024,.046,.025]);
      for(let i=0;i<n;i++) f.gem(enamel,[.059*cos(i*TAU/n),.059*sin(i*TAU/n),0],[.013,.014,.015]);
    }
  }
  const g=f.finish();
  library.set(key,g);
  return g;
}

function inventory(root,mount,kind) {
  const owned=privateMeshes.get(root);
  let rack=null;
  return ids=>{
    if(rack) {
      mount.remove(rack);
      rack.geometry.dispose();
      owned.delete(rack);
      rack=null;
    }
    if(!ids.length || !privateMeshes.has(root)) return;
    const machine=kind==='turret'||kind==='drone';
    const pieces=ids.map((id,i)=>{
      const geom=miniature(id).clone();
      const side=i%2?1:-1;
      if(i<12) {
        // Paired rails beside the power cell, then two rows across the belt.
        const row=Math.floor(i/2);
        const x=row<4?.19:row===4?.073:.207;
        const y=row<4?.522-.129*row:.013;
        const z=kind==='rig'&&row<3?.449:row<3?.358:row===3?.266:.196;
        geom.rotateY(.167*side).translate(side*x,y,z);
      } else {
        const row=Math.floor((i-12)/5), col=(i-12)%5;
        geom.scale(.79,.79,.79);
        geom.rotateY(PI).translate((col-2)*.101,.493-.115*row,-.211+.018*Math.abs(col-2));
      }
      if(machine) geom.scale(1.26,.931,1.31).translate(0,-.21,i<12?0:-.172);
      return geom;
    });
    rack=new T.Mesh(mergeGeometries(pieces),armor);
    for(const g of pieces) g.dispose();
    rack.name='inventory';
    mount.add(rack);
    owned.add(rack);
  };
}

const heights={flare:2.1,kite:2.1,rig:2.1,mite:1.3,wisp:1.5,brute:3,sniper:2,
  hoarder:3,golem:9,jelly:8,worm:9,regent:6,turret:1.6,drone:1};
const constructors={flare:ranger,kite:ranger,rig:ranger,mite,wisp,brute:walker,
  sniper:walker,hoarder:walker,golem:walker,jelly,worm,regent,
  turret:(root,part)=>machine(root,part,false),drone:(root,part)=>machine(root,part,true)};

export function actor(kind,elite='') {
  if(!Object.hasOwn(constructors,kind)) throw new RangeError(`Unknown actor: ${kind}`);
  const root=new T.Group();
  root.name=kind;
  privateMeshes.set(root,new Set());
  const part=jointBuilder(kind);
  const rig=constructors[kind](root,part,kind);
  const aura=elite && eliteAura(root,part,elite,heights[kind]);
  root.userData.pose=(t,run=0,fire=0,air=0,roll=0)=>{
    rig.pose(t,run,fire,air,roll);
    if(aura) aura(t);
  };
  root.userData.attach=inventory(root,rig.mount,kind);
  root.userData.pose(0);
  return root;
}

export function disposeActor(group) {
  const owned=privateMeshes.get(group);
  if(!owned) return;
  privateMeshes.delete(group);
  for (const mesh of owned) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  owned.clear();
  delete group.userData.pose;
  delete group.userData.attach;
}
