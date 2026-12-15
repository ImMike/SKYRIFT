import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Sky, haze, sunlight; lowland, upland, trail; bedrock, stone, trim, light.
const realms = [
  ['Sunweald',       0x259bba, 0xffefc1, 0xffdc91, 0x258863, 0xaaca52, 0xc6ab71, 0x334956, 0x819789, 0xd59c44, 0x8dffe3],
  ['Saffron Reach',  0x3088ae, 0xffcb91, 0xffda96, 0xb95432, 0xf5b755, 0xffce7b, 0x683733, 0xd9834d, 0x2c797c, 0x5cffe8],
  ['Vesper Hollow',  0x1b1241, 0x825298, 0xffaddf, 0x241e49, 0x714599, 0x77538b, 0x201938, 0x544273, 0x9467b1, 0x61fff5],
  ['Opal Fault',     0x211e50, 0x989bd9, 0xe7daff, 0x535078, 0xb6bad3, 0xd3cee3, 0x302946, 0x8988a8, 0xd0ae73, 0xa4efff],
  ['Cinnabar Court', 0x5e477a, 0xffada0, 0xffdfae, 0x72233e, 0xe34439, 0xa37972, 0x21243b, 0x586076, 0xe3aa5a, 0xffdfa2],
  ['Crown of Day',   0x315392, 0xffddbc, 0xffe7b7, 0x343855, 0xaeb5ce, 0x716f8c, 0x24293f, 0xcec8bb, 0xe0a455, 0xffefa4],
];

const { sin, cos, PI, hypot, exp, floor, min, max, abs } = Math;
const tau = 2 * PI;
const sat = v => max(0, min(1, v));
const smooth = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const polar = (p, r, a, dy = 0) => [p[0] + r * cos(a), p[1] + dy, p[2] + r * sin(a)];
const up = (p, h) => [p[0], p[1] + h, p[2]];

export function world(stage, seed) {
  const [name, sky, haze, sun, low, high, trail, dark, stone, trim, light] = realms[stage - 1];
  const group = new T.Group();
  group.name = name;
  const solids = [];
  const salt = (seed ^ Math.imul(stage, 0x9e3779b1)) | 0;
  let state = salt;
  function rand(a = 0, b = 1) {
    let h = state = (state + 0x6d2b79f5) | 0;
    h = Math.imul(h ^ (h >>> 15), h | 1);
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    return a + (b - a) * (((h ^ (h >>> 14)) >>> 0) / 4294967296);
  }
  const pick = list => list[floor(rand(0, list.length))];
  const spot = (radius = 83) => polar([0, 0, 0], radius * Math.sqrt(rand()), rand(0, tau));
  const colors = new Map();
  function color(c) {
    if (typeof c !== 'number') return c;
    if (!colors.has(c)) colors.set(c, new T.Color(c));
    return colors.get(c);
  }
  const tint = (c, f) => color(c).clone().multiplyScalar(f);
  const mix = (a, b, t) => color(a).clone().lerp(color(b), sat(t));

  // Paint triangles directly in linear RGB. Collapse the separate construction
  // passes into one static draw per finish; no per-prop scene graph or updates.
  function batch() {
    const parts = [];
    let positions = [], rgb = [];
    function tri(a, b, c, ca, cb = ca, cc = ca) {
      positions.push(...a, ...b, ...c);
      ca = color(ca); cb = color(cb); cc = color(cc);
      rgb.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
    }
    function quad(a, b, c, d, ca, cb = ca, cc = ca, cd = ca) {
      tri(a, b, c, ca, cb, cc);
      tri(a, c, d, ca, cc, cd);
    }
    function flush() {
      if (!positions.length) return;
      const geom = new T.BufferGeometry();
      geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geom.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
      parts.push(geom);
      positions = []; rgb = [];
    }
    function finish(label, options, unlit = false) {
      flush();
      if (!parts.length) return;
      const geom = parts.length === 1 ? parts[0] : mergeGeometries(parts);
      if (parts.length > 1) parts.forEach(g => g.dispose());
      parts.length = 0;
      geom.computeVertexNormals();
      geom.computeBoundingSphere();
      const Material = unlit ? T.MeshBasicMaterial : T.MeshStandardMaterial;
      const mesh = new T.Mesh(geom, new Material({ vertexColors: true, ...options }));
      mesh.name = label;
      mesh.receiveShadow = !unlit;
      group.add(mesh);
    }
    return { tri, quad, flush, finish };
  }
  const rock = batch(), metal = batch(), glow = batch(), leaf = batch();
  const flush = () => [rock, metal, glow, leaf].forEach(b => b.flush());

  // Stacked polygon cross sections. Each row is [height, radius, paint, dx, dz].
  function loft(p, rows, n = 7, rough = 0, out = rock, angle = 0, depth = 1) {
    const rim = [];
    for (let i = 0; i < n; i++) {
      const a = angle + tau * i / n, k = rough ? rand(1 - rough, 1 + rough) : 1;
      rim.push([k * cos(a), k * sin(a) * depth]);
    }
    let prev, last;
    for (const [dy, r, c, dx = 0, dz = 0] of rows) {
      const y = p[1] + dy;
      const ring = rim.map(([x, z]) => [p[0] + dx + r * x, y, p[2] + dz + r * z]);
      if (prev) for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        out.quad(prev[i], ring[i], ring[j], prev[j], last, c, c, last);
      }
      // Light strips are open sleeves; their caps would cover the gills.
      if (out !== glow && (!prev || dy === rows[rows.length - 1][0])) {
        for (let i = 2; i < n; i++) {
          if (prev) out.tri(ring[0], ring[i], ring[i - 1], c);
          else out.tri(ring[0], ring[i - 1], ring[i], c);
        }
      }
      prev = ring;
      last = c;
    }
  }
  function rod(a, b, r, s, c, d = c, n = 5, out = rock) {
    const dir = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)).normalize();
    const u = new T.Vector3(0, 1, 0);
    if (abs(dir.y) > .95) u.set(1, 0, 0);
    u.cross(dir).normalize();
    const v = u.clone().cross(dir);
    let prev, top;
    for (let i = 0; i <= n; i++) {
      const ang = tau * i / n;
      const off = u.clone().multiplyScalar(cos(ang)).addScaledVector(v, sin(ang));
      const l = off.clone().multiplyScalar(r).add(new T.Vector3(...a)).toArray();
      const h = off.multiplyScalar(s).add(new T.Vector3(...b)).toArray();
      if (i) {
        out.quad(prev, top, h, l, c, d, d, c);
        out.tri(b, h, top, d);
      }
      prev = l; top = h;
    }
  }
  const frame = (x, z, a) => (u, y, v = 0) => [x + cos(a) * u - sin(a) * v, y, z + sin(a) * u + cos(a) * v];
  // Extrude a counter-clockwise profile in a local vertical plane.
  function relief(at, shape, back, front, c, out = rock) {
    const a = shape.map(([x, y]) => at(x, y, back));
    const b = shape.map(([x, y]) => at(x, y, front));
    const shade = tint(c, .76);
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      out.quad(a[i], a[j], b[j], b[i], shade);
      if (i > 1) {
        out.tri(b[0], b[i - 1], b[i], c);
        out.tri(a[0], a[i], a[i - 1], c);
      }
    }
  }
  function block(at, x, y, z, w, h, d, c, out) {
    relief(at, [[x-w/2,y], [x+w/2,y], [x+w/2,y+h], [x-w/2,y+h]], z-d/2, z+d/2, c, out);
  }

  // All walking queries use the exact two triangles drawn in a grid cell.
  // The winding trail and elevated clearings stay readable across seeds.
  const step = 2, extent = 98, cells = extent * 2 / step, size = cells + 1;
  const heights = new Float32Array(size * size);
  const occlusion = new Float32Array(heights.length).fill(1);
  const diagonals = new Uint8Array(heights.length);
  const spawn = [0, stage === 6 ? 50 : 60];
  const exits = [[-56, -32], [9, -65], [57, -23]];
  const phase = rand(-PI, PI);
  function reliefY(x, z) {
    const hill = (cx, cz, w, h) => h * exp(-((x - cx) ** 2 + (z - cz) ** 2) / (w * w));
    const wave = 2.8 * sin(x * .068 + phase) * cos(z * .078) + 1.5 * cos(x * .107 + z * .06 - phase);
    let y = wave;
    switch (stage) {
      case 1:
        y += hill(-56,-36,27,14) + hill(55,5,27,10) + hill(-37,45,24,8)
          + hill(9,-65,22,10) + hill(4,13,29,-5) + hill(0,67,22,8);
        break;
      case 2:
        y += 3 * sin(.079*x + .1*z) + hill(-49,27,29,11) + hill(45,-49,26,13) + hill(0,6,24,-5);
        break;
      case 3:
        y += hill(0,0,39,-11) + hill(55,3,25,9) + hill(-32,-41,27,6) + hill(-45,45,22,8);
        break;
      case 4:
        for (const [cx, cz, r] of [[-24,14,28], [42,-24,24], [-35,-51,18], [34,56,18]]) {
          const t = hypot(x - cx, z - cz) / r;
          y += r * (.094 * exp(-((t - 1) ** 2) * 14) - .25 * exp(-t*t*2.8));
        }
        break;
      case 5:
        y = wave * .45 + 6 * smooth(10, 29, abs(x)) + 5 * smooth(22, 41, -z)
          + hill(0,62,24,6) - hill(-48,26,19,6);
        break;
      default: return 0;
    }
    return y;
  }
  const clearings = [spawn, ...exits].map(([x,z]) => [x, z, reliefY(x,z)]);
  if (stage !== 6) {
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = step * i - extent, z = step * j - extent, id = j * size + i;
      let y = reliefY(x,z) + .32 * sin(x * .29 + z * .17) * cos(z * .33) + rand(-.095, .095);
      for (const [cx, cz, h] of clearings) y += (h - y) * smooth(15, 7, hypot(x-cx, z-cz));
      const edge = hypot(x,z) + 1.4 * sin(x*.2) * cos(z*.13);
      heights[id] = y - 34 * smooth(88,97,edge);
      diagonals[id] = rand() < .5;
    }
  }
  function height(x,z) {
    if (stage === 6) return 0;
    const u = max(0, min(cells, (x + extent) / step));
    const v = max(0, min(cells, (z + extent) / step));
    const i = min(cells - 1, floor(u)), j = min(cells - 1, floor(v));
    const dx = u - i, dz = v - j, k = j * size + i;
    const a = heights[k], b = heights[k+1], c = heights[k+size], d = heights[k+size+1];
    if (diagonals[k]) return dx + dz <= 1
      ? a + dx*(b-a) + dz*(c-a) : d + (1-dx)*(c-d) + (1-dz)*(b-d);
    return dx >= dz ? a + dx*(b-a) + dz*(d-b) : a + dx*(d-c) + dz*(c-a);
  }
  const ground = (x,z) => [x, height(x,z), z];
  const point = ([x,z]) => new T.Vector3(...ground(x,z));
  const start = point(spawn), gates = exits.map(point), pads = [];
  function shadow(x,z,r,alpha) {
    const u = (x+extent)/step, v = (z+extent)/step, w = r/step;
    for (let j = max(0,floor(v-w)); j <= min(cells,v+w); j++) {
      for (let i = max(0,floor(u-w)); i <= min(cells,u+w); i++) {
        const k = j*size+i;
        occlusion[k] = max(.23, occlusion[k] * (1 - alpha * sat(1 - ((u-i)**2 + (v-j)**2) / (w*w))));
      }
    }
  }
  function solid([x,y,z], r, top, bottom = y - 4) {
    solids.push({ x, z, r, bottom, top });
    if (bottom < y + 1) shadow(x,z, r * 1.5 + 1.3, .65);
  }
  function free(x,z,r) {
    return !clearings.some(([a,b]) => (x-a)**2+(z-b)**2 < (r+8)**2)
      && !pads.some(p => (x-p.x)**2+(z-p.z)**2 < (r+3.4)**2)
      && !solids.some(s => (x-s.x)**2+(z-s.z)**2 < (r+s.r)**2);
  }

  function vine(p, len) {
    const h = up(p,-len), m = polar(p, .3, rand(0,tau), -len*.56);
    const c = stage === 3 ? 0x924ebc : 0x326645;
    rod(p,m,.12,.08,c,c,3);
    rod(m,h,.08,.015,c,high,3);
    for (let i = 0; i < len; i += .7) {
      const a = up(p,-i), b = polar(a,.5,i*4,-.3);
      leaf.tri(up(a,.25),b,up(a,-.55),c,stage === 3 ? light : high,c);
    }
  }
  function crag(p, r, h, cap, n = 7) {
    const dx = rand(-.24,.24)*r, dz = rand(-.2,.2)*r;
    const face = tint(stone,rand(.64,1.05)), rim = cap || tint(face,1.23);
    const bottom = -min(h*.7+1, r+4);
    const rows = [[bottom,1.1*r,dark], [.16*h,r,mix(dark,face,.48)], [.82*h,.93*r,face,dx,dz]];
    if (stage === 2) {
      rows.splice(2,0,[h*.4,r*.86,0xaa5031,dx,dz],[h*.5,r*.95,0xf29c57,dx,dz]);
    }
    rows.push([h*.96,r,face,dx,dz],[h,r*.83,rim,dx,dz]);
    loft(p,rows,n,.17,rock,rand(0,tau));
  }
  function boulder(p,r,h,grass = false) {
    crag(p,r,h,grass ? high : null);
    solid(p,r,p[1]+h,p[1]-r-2);
  }
  function cave(x,z,angle) {
    const at = frame(x,z,angle);
    let y = -Infinity;
    for (const [u,v,r,h] of [[-11,0,5,14],[11,0,5.4,17],[-7,-8,5,13],[3,-9,6,14],[10,-7,5,15]]) {
      const [a,,b] = at(u,0,v), p = ground(a,b);
      boulder(p,r,h,stage===1);
      y = max(y,p[1]+7);
    }
    for (const side of [-1,1]) {
      const p = at(4.7*side,y,-1);
      loft(p, [[0,7,dark],[1.6,10,dark],[5,9,stone],[6,8,stage===1?high:stone]], 9,.1);
      solid(ground(p[0],p[2]),9,y+6,y);
      if (stage===1 || stage===3) for (let j=0;j<6;j++) vine(polar(p,9,rand(.3,2.5),4.7),rand(3,8));
    }
    shadow(x,z,16,.78);
  }

  // Voussoirs are individual, slightly uneven blocks with a recessed bronze
  // course. In the desert the same masonry becomes a two-storey waterway.
  function arch(at, u, y, r, thickness, depth, count, live, moss, deck) {
    const arc = (a,s) => [u + cos(a)*s, y + sin(a)*s];
    for (let i=0; i<count; i++) {
      const a = (i+.012)*PI/count, b = (i+.988)*PI/count;
      const key = i === (count-1)/2;
      const inner = key ? r-thickness*.21 : r;
      const outer = r+thickness*(key ? 1.34 : rand(.95,1.05));
      const d = depth*(key ? .63 : .5);
      const band = (v,w) => [arc(a,v),arc(a,w),arc(b,w),arc(b,v)];
      relief(at,band(inner,outer),-d,d,tint(stone,rand(.83,1.18)));
      if (live || key) {
        relief(at,band(inner+.13*thickness,inner+.24*thickness),-d-.08,d+.08,key?light:trim,key?glow:metal);
        if (key) relief(at,band(outer-.56*thickness,outer-.1*thickness),-d-.13,d+.13,trim,metal);
      }
      if (moss && sin(a) > .42) {
        relief(at,band(outer-.25,outer+rand(.26,.68)),-d-.16,d+.16,pick([0x56833c,0x769943,0x93ac42]));
        for (const side of [-1,1]) {
          for (let j=0; j<3; j++) vine(at(...arc(rand(a,b),outer),side*(d+.14)),rand(1,9));
        }
      }
    }
    if (!live) return;
    const n = Math.ceil(2*r/(.74*depth));
    for (let i=0; i<n; i++) {
      const t = r*((i+.5)*2/n-1), [x,,z] = at(u+t,0);
      const bottom = y + Math.sqrt(max(0,r*r-t*t));
      const top = deck ? y+r+thickness+1.28 : y+Math.sqrt((r+thickness)**2-t*t);
      solid(ground(x,z),depth*.54,top,bottom);
      shadow(x,z,depth*1.35,.11);
    }
  }
  function arcade(x,z,angle,bays,r,base,live = true,tiers = 1) {
    const at = frame(x,z,angle), w = r*.28, d = r*.43, pitch = 2*r+w;
    const y = base + r*1.49*(tiers-1);
    const moss = stage===1 && live, deck = stage===2 || (moss && r<14);
    for (let i=0; i<=bays; i++) {
      const u = (i-bays/2)*pitch;
      const [px,,pz] = at(u,0), p = ground(px,pz), foot = live ? p[1]-w-2 : -29;
      block(at,u,foot,0,w*1.4,y-foot,d,dark);
      block(at,u,foot,0,w*1.03,y-foot,d*1.13,stone);
      block(at,u,foot,0,w*1.86,w*2.1,d*1.48,mix(stone,dark,.5));
      for (const side of [-1,1]) {
        block(at,u,foot,side*d*.573,w*.36,y-foot,.24,trim,metal);
        block(at,u,y-r*.49,side*d*.595,w*.085,r*.27,.28,light,glow);
        if (moss) {
          const v = side*d*.602, cy = y-w*.91;
          const jewel = k => [[u-w*k,cy],[u,cy-w*k],[u+w*k,cy],[u,cy+w*k]];
          relief(at,jewel(.35),v-.12,v+.12,dark);
          relief(at,jewel(.24),v-.17,v+.17,trim,metal);
          relief(at,jewel(.13),v-.23,v+.23,light,glow);
        }
      }
      if (live) solid(p,d*.69,deck ? y+r+w+1.28 : y+w*.25,foot);
      for (let t=0; t<tiers; t++) {
        const spring = base + t*r*1.49;
        block(at,u,spring-w*.54,0,w*1.65,w*.6,d*1.4,tint(stone,1.23));
        block(at,u,spring-w*.58,0,w*1.69,.32,d*1.45,trim,metal);
        if (i<bays) arch(at,u+pitch/2,spring,r,w,d,r>15?17:9,live,moss && !deck,deck);
        if (deck) {
          const cap = spring+r+w;
          block(at,u,spring,0,w,cap-spring,d,mix(dark,stone,.6));
          if (i===bays) continue;
          const mid = u+pitch/2;
          block(at,mid,cap,0,pitch+w,.92,d*1.15,moss ? stone : 0xffb666);
          block(at,mid,cap+.92,0,pitch+w,.36,d*1.1,moss ? high : trim,moss ? rock : metal);
          for (const side of [-1,1]) {
            block(at,mid,cap+1,side*d*.44,pitch,.72,.44,stone);
            if (moss) for (let j=0;j<13;j++) vine(at(mid+rand(-r,r),cap+1.3,side*d*.54),rand(.9,6));
          }
        }
      }
    }
  }
  function shards(p, r, h, live = true) {
    const c = stage===3 ? pick([0xff77cf,0xb792ff,0x60f5ff]) : 0xb6deff;
    for (let i=0;i<5;i++) {
      const a = i*2.4, s = i ? rand(.25,.8) : 1;
      const b = polar(p,i ? r*.54 : 0,a,-.38), k = i ? r*.6 : r*.16;
      const x = k*cos(a), z = k*sin(a);
      loft(b,[[0,.39*r,dark],[h*s*.72,.32*r,mix(stone,c,.47),x,z],
        [h*s,.025*r,c,x*1.32,z*1.32]],5,.13,rock,a);
      const tip = [b[0]+x*1.32,b[1]+h*s,b[2]+z*1.32];
      const edge = polar([b[0]+x,b[1]+h*s*.72,b[2]+z],.33*r,a);
      glow.tri(tip,edge,polar(edge,.13*r,a+PI/2),c);
    }
    if (live) solid(p,r,p[1]+h);
  }
  function fungus(p,h,live = true) {
    const r = h*rand(.32,.53), c = pick([0x975bfa,0xdf4dba,0x547bef]);
    const cap = up(p,h*.82), edge = mix(c,light,.63);
    loft(p,[[-2,h*.13,dark],[h*.18,h*.077,0x56436e],[h*.65,h*.047,0xb593d5,h*.044],
      [h*.81,h*.13,edge]],7,.1);
    loft(cap,[[-.13*h,.12*r,0x8e55c1],[-.025*h,r,edge],[.042*h,.95*r,c],
      [.16*h,.47*r,tint(c,.72)],[.19*h,.12*r,tint(c,.96)]],11,.06);
    loft(cap,[[-.032*h,.995*r,edge],[-.009*h,1.01*r,light]],11,0,glow);
    for (let i=0;i<15;i++) {
      const a = tau*i/15, inner = up(cap,-.132*h), outer = polar(cap,r*.96,a,-.025*h);
      glow.tri(inner,outer,polar(outer,.033*r,a+1.57),c,light,light);
      if (h > 9 && rand()<.26) vine(outer,rand(.12,.41)*h);
    }
    if (live) {
      solid(p,.1*h,p[1]+h*.8);
      solid(p,r,p[1]+h,p[1]+h*.775);
      shadow(p[0],p[2],r*1.5,.43);
    }
  }
  function tower(p, r, h, live = false) {
    const [x,y,z] = p, a = Math.atan2(z,x), at = frame(x,z,a);
    const c = stage===5 ? 0x992737 : stone;
    loft(p,[[-r-2,r,dark],[.14*h,r,stone],[.16*h,.83*r,trim],
      [.8*h,.63*r,dark],[.81*h,.76*r,stone],[h,.09*r,c]],6,0,rock,a);
    loft(p,[[h*.74,.71*r,light],[h*.765,.71*r,light]],6,0,glow,a);
    for (const side of [-1,1]) {
      const u = side*r*.73;
      block(at,0,y,u,r*.63,h*.88,r*.31,c);
      block(at,0,y+h*.46,u,r*.68,h*.02,r*.4,trim,metal);
      block(at,0,y+h*.81,u,r*.19,h*.23,r*.12,trim,metal);
    }
    block(at,0,y+h*.26,0,r*1.68,h*.4,r*.085,light,glow);
    if (live) solid(p,r,y+h,y-r-2);
  }
  function halo(at, u, y, radius, width, c, broken = false) {
    const arc = (t,r) => [u+cos(t)*r,y+sin(t)*r];
    for (let i=0;i<48;i++) {
      if (broken && ((i>15 && i<22) || i%9===4 || (i>29 && i<37))) continue;
      const a = i*tau/48, b = (i+.98)*tau/48;
      const r = radius + (broken ? rand(-.45,.45)*width : 0);
      const k = i%6===0 ? width*1.6 : width;
      relief(at,[arc(a,r),arc(a,r+k),arc(b,r+k),arc(b,r)],-k*.6,k*.6,c,metal);
      if (i%6!==0) {
        relief(at,[arc(a,r-.2*k),arc(a,r),arc(b,r),arc(b,r-.2*k)],-k*.5,k*.5,light,glow);
      }
    }
  }
  function landmarks() {
    switch (stage) {
      case 1:
        arcade(-4,-16,-.22,1,19,15);
        arcade(-52,12,1.12,1,10,15);
        cave(42,28,-.65);
        boulder(ground(-37,-51),6,12,true);
        boulder(ground(36,-50),5,17,true);
        break;
      case 2:
        arcade(0,-10,.32,5,9,16,true,2);
        arcade(-40,35,-.85,2,8,16);
        cave(43,-46,0);
        break;
      case 3:
        cave(-33,-8,.42);
        for (const [x,z,h] of [[32,-36,33],[-47,27,31],[46,25,29],[-19,-44,39],[16,4,27]]) {
          fungus(ground(x,z),h);
        }
        break;
      case 4:
        halo(frame(-10,-50,-.38),0,45,31,3.6,stone,true);
        for (const [x,z,r,h] of [[-30,-19,6,18],[32,12,5,17],[-42,34,5,10],[37,-45,4,13]]) {
          shards(ground(x,z),r,h);
        }
        break;
      case 5:
        for (const s of [-1,1]) {
          tower(ground(s*18,-28),4.6,38,true);
          tower(ground(s*34,28),3.9,21,true);
          tower(ground(s*59,3),4.5,29,true);
        }
        halo(frame(0,-28,0),0,32,17,1.6,trim);
        halo(frame(0,-28,.65),0,32,13,.5,stone);
        break;
    }
  }

  // Rings share their edges with the adjacent courses, including the gold
  // joints. Nothing on the fighting floor rises above the walking plane.
  function arena() {
    const origin = [0,0,0];
    const rings = [[0,dark],[4,trim],[4.45,stone],[12,trim],[12.42,dark],[13,light],[13.18,low],
      [19,trim],[19.25,stone],[31,0x9599ae],[42,dark],[43,trim],[43.4,low],[45,light],[45.2,stone],
      [58,0x9599ae],[71,trim],[71.5,low],[79,trim],[80,dark],[83,light],[83.35,stone],[87,dark]];
    for (let i=0;i<96;i++) {
      const a = tau*i/96, b = tau*(i+1)/96;
      const pt = (r,t) => polar(origin,r,t);
      for (let j=0;j<rings.length-1;j++) {
        const [r,c] = rings[j], R = rings[j+1][0];
        const out = c===light ? glow : c===trim ? metal : rock;
        const col = tint(c,rand(.86,1.05));
        const joint = R-r>3 && r>0 ? a+.0027 : a;
        if (joint!==a) metal.quad(pt(r,a),pt(r,joint),pt(R,joint),pt(R,a),dark);
        if (r===0) rock.tri(origin,pt(R,b),pt(R,a),col);
        else if (R-r>3 && i%4===0) {
          const l = pt(r,joint), m = pt(r,b), n = pt(R,b), o = pt(R,joint);
          const tip = pt(r+(R-r)*.68,(a+b)/2);
          metal.tri(l,m,tip,trim);
          rock.tri(tip,m,n,col);
          rock.tri(tip,n,o,col);
          rock.tri(tip,o,l,col);
        } else out.quad(pt(r,joint),pt(r,b),pt(R,b),pt(R,joint),col);
      }
      rock.quad(pt(87,a),pt(87,b),up(pt(87,b),-33),up(pt(87,a),-33),stone,stone,dark,dark);
    }
    for (let i=0;i<24;i++) {
      const a = tau*i/24, p = polar(origin,93,a);
      tower(p,5,i%3===0?37:11);
      const at = frame(p[0],p[2],a);
      block(at,0,-22,0,11,22,18,dark);
      block(at,0,-2,0,12,2,19,trim,metal);
    }
    halo(frame(0,-113,0),0,56,37,2.6,trim);
    halo(frame(0,-113,0),0,56,29,1,stone);
  }

  function horizon() {
    const origin = [0,0,0];
    for (let i=0;i<45;i++) {
      const a = i*2.4, p = polar(origin,rand(145,222),a,-44);
      const r = rand(24,61), h = rand(63,147);
      if (stage===5 || stage===6) {
        tower(p,r*.29,h);
        if (i%3) tower(polar(p,19,a+1.4),r*.15,h*.77);
      } else if (stage===2) crag(p,r*.73,h);
      else {
        const peak = stage===1 ? 0xe8f7e0 : stone;
        loft(p,[[0,r,dark],[h*.62,r*.4,stone],[h*.81,r*.23,stone,r*.17],
          [h*.83,r*.21,peak,r*.18],[h,.01*r,peak,r*.31]],7,.29);
      }
    }
    if (stage===1) {
      arcade(-63,-110,-.39,2,20,23,false);
      arcade(123,39,1.7,1,26,21,false);
    }
    if (stage===2) {
      arcade(14,-118,-.29,7,13,16,false,2);
      arcade(117,0,1.5,5,11,23,false,2);
    }
    if (stage===3) {
      loft([0,67,0],[[0,164,dark],[30,171,dark]],24,.08);
      for (let i=0;i<85;i++) {
        const p = spot(139);
        loft(up(p,68),[[-rand(4,31),.24,stone],[0,rand(3,15),dark]],6,.28);
      }
    }
    if (stage===6) return;
    for (let i=0;i<31;i++) {
      const a = i*tau/31+rand(-.065,.065), r = rand(7,19);
      const p = polar(origin,95+r*1.24,a,-33), h = rand(37,84);
      if (stage===3) {
        crag(p,r,105);
        if (i%2) fungus(polar(origin,96,a),rand(18,38),false);
      } else if (stage===5) {
        tower(p,r*.55,h+16);
        if (i%2===0) crag(p,r,h*.65,high);
      } else if (stage!==4 || i%3===0) {
        crag(p,r,h,stage===1?high:null);
        if (stage===1 && i%4===0) {
          const q = polar(p,r*.9,a+PI,h-.5);
          for (let k=-1;k<=1;k++) {
            const at = frame(q[0],q[2],a+PI/2), y = q[1]-abs(k)*1.4;
            const c = k===0?0xacf4e7:0x62c9d5;
            leaf.quad(at(1.4*k-1,y),at(1.4*k+1,y),at(1.4*k+1,-33,4),at(1.4*k-1,-33,4),c,c,stone,stone);
          }
        }
      }
    }
    for (let i=0;i<(stage===4?61:17);i++) {
      const a = rand(0,tau), p = polar(origin,rand(73,152),a,rand(24,78));
      const r = rand(1.4,stage===4?12:7);
      if (stage===3) continue;
      loft(p,[[-r*1.9,.09*r,dark,r*.3],[-r*.32,r,stone],[0,.86*r,stage===1?high:stone]],6,.22);
      if (stage===4) shards(p,r*.65,r*1.4,false);
      if (stage===5 && i%2) tower(p,r*.44,r*2.2);
    }
  }

  function trailWeight(x,z) {
    const middle = stage===5 ? abs(x) : abs(x-5*sin(z*.09)-3*sin(z*.18+phase));
    const fork = abs(z+abs(x)*.59-8-6*sin(x*.09));
    return smooth(5.3,1.3,stage===5 ? min(middle,abs(z)) : min(middle,fork));
  }
  function field(x,z) {
    return .47 + .24*sin(x*.18+phase+cos(z*.2))*cos(z*.155)
      + .19*sin(x*.071-z*.13) + .12*cos(z*.35+x*.33);
  }
  function paintTerrain() {
    const vertices = [], paint = [];
    for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
      const k = i + j*size, x = i*step-extent, z = j*step-extent, y = heights[k];
      const dx = (heights[k+1]-heights[k-1])*.25 || 0;
      const dz = (heights[k+size]-heights[k-size])*.25 || 0;
      const slope = hypot(dx,dz);
      const t = field(x,z) + rand(-.1,.1) + .013*y - .12*slope;
      const grass = mix(low,high,t*t);
      const path = trailWeight(x,z)*rand(.57,.86)*(stage===4?.13:1);
      const c = grass.lerp(color(trail),path).lerp(color(stone),smooth(.59,.99,slope)*.87);
      c.lerp(color(dark),smooth(87,96,hypot(x,z)));
      paint.push(c.multiplyScalar(occlusion[k]));
      vertices.push([x,y,z]);
    }
    function patch(a,b,c) {
      const k = rand(.91,1.055);
      rock.tri(vertices[a],vertices[b],vertices[c],tint(paint[a],k),tint(paint[b],k),tint(paint[c],k));
    }
    for (let j=0;j<cells;j++) for (let i=0;i<cells;i++) {
      const a = i+j*size, b = a+1, c = a+size, d = c+1;
      if (hypot(i*step-extent,j*step-extent)>98) continue;
      if (diagonals[a]) { patch(a,c,b); patch(c,d,b); }
      else { patch(a,c,d); patch(a,d,b); }
    }
  }

  function placePads() {
    // Fit pads on gentle ground after the fixed landmarks but before dressing.
    // Distribute them over two rings, favoring level sites near each spoke.
    for (const radius of [31, 68]) {
      const n = radius===31 ? 4 : 8;
      for (let i=0;i<n;i++) {
        const angle = tau*(i+.5)/n;
        if (stage===6) {
          pads.push(point([radius*cos(angle),radius*sin(angle)]));
          continue;
        }
        let site, best = Infinity;
        for (let j=0;j<80;j++) {
          const a = angle + rand(-.31,.31), r = radius + rand(-9,9);
          const x = cos(a)*r, z = sin(a)*r;
          if (!free(x,z,4)) continue;
          const rise = hypot(height(x+2,z)-height(x-2,z),height(x,z+2)-height(x,z-2));
          const score = rise + .7*abs(a-angle) + .02*abs(radius-r);
          if (score<best) { site = [x,z]; best = score; }
        }
        if (!site) continue;
        const pad = point(site);
        // Level the footprint in the mesh itself so the rim never floats.
        const u = Math.round((pad.x+extent)/step), v = Math.round((pad.z+extent)/step);
        for (let j=v-3;j<=v+3;j++) for (let k=u-3;k<=u+3;k++) {
          const dist = hypot(k*step-extent-pad.x,j*step-extent-pad.z);
          const id = j*size+k;
          heights[id] += (pad.y-heights[id])*smooth(5.8,3.7,dist);
        }
        pad.y = height(pad.x,pad.z);
        pads.push(pad);
      }
    }
  }
  function tree(p,h) {
    const autumn = stage===5, a = rand(0,tau);
    const bark = autumn ? 0x282034 : 0x503b36;
    const crown = autumn ? pick([0xdc1b3a,0xff482c,0xf65461]) : pick([0x309453,0x63ac45,0x248675,0xadc445]);
    const tip = autumn ? 0xff9a59 : 0xe4eb73;
    const bend = polar(p,h*.086,a,h*.37);
    rod(up(p,-1.5),bend,h*.086,h*.051,dark,bark,7);
    for (let i=0;i<5;i++) {
      const q = polar(p,h*.17,i*2.4);
      rod(up(p,h*.13),up(ground(q[0],q[2]),-.25),h*.055,.07,bark,dark,4);
    }
    for (let i=0;i<5;i++) {
      const b = a+i*2.4, k = i===4?0:rand(.18,.29);
      const end = polar(bend,h*k,b,h*(.21+.09*i));
      const joint = polar(bend,h*k*.73,b,h*(.12+.061*i));
      rod(bend,joint,h*.038,h*.023,bark,bark);
      rod(joint,end,h*.024,h*.012,bark,stone);
      const r = rand(.18,.3)*h;
      const c = tint(crown,rand(.81,1.08));
      loft(end,[[-.27*r,.56*r,mix(dark,c,.22)],[.05*r,r,c],[.48*r,.74*r,c],
        [.68*r,.28*r,mix(c,tip,.31)]],7,.21,rock,b);
      shadow(end[0]+1.6,end[2]+.9,r*1.6,.245);
    }
    solid(p,h*.077,p[1]+h*.46);
  }
  function plant(x,z,h) {
    if (!free(x,z,max(h*.23,2.3))) return;
    if (pads.some(p => hypot(p.x-x,p.z-z)<.56*h+2.1)) return;
    const p = ground(x,z);
    if (stage===3) fungus(p,h);
    else tree(p,h);
  }
  function dress() {
    if (stage===1 || stage===5) {
      for (const [x,z,h] of [[-16,51,12],[22,46,11],[-37,14,15],[28,-7,12],[-32,-29,10],[32,-54,13]]) {
        plant(x,z,h);
      }
    }
    for (let i=0;i<101;i++) {
      const [x,,z] = spot(81), r = rand(1.3,stage===2?5.4:4.6);
      if (trailWeight(x,z)>.26 || !free(x,z,r+1.7)) continue;
      if (abs(x)<11 && z>8) continue;
      const p = ground(x,z);
      if (stage===3 || stage===4) shards(p,r*.74,r*rand(1,2.7));
      else if (stage===5 && i%3===0) tower(p,r*.74,r*3.1,true);
      else boulder(p,r,r*rand(.56,stage===2?3.4:1.7),stage===1 && rand()<.68);
    }
    if (stage===2 || stage===4) return;
    for (let i=0;i<110;i++) {
      const [x,,z] = spot();
      if (trailWeight(x,z)>.18 || (abs(x)<13 && z>8)) continue;
      plant(x,z,rand(6,stage===3?19:14));
    }
  }

  // Clumps and flower drifts follow the same moisture field as the soil.
  function grass(p,h,c,n) {
    const root = tint(low,.5);
    for (let i=0;i<n;i++) {
      const a = i*2.4+rand(-.5,.5), b = polar(p,h*.18,a,-.085);
      const tip = polar(b,h*rand(.3,1),a,h*rand(.48,1.24));
      const w = h * (stage===2?.21:.118);
      leaf.tri(polar(b,w,a+1.57),polar(b,w,a-1.57),tip,root,root,c);
    }
  }
  function flower(p,h,c) {
    const a = rand(0,tau), end = polar(p,h*.28,a,h);
    const stem = stage===3 ? 0xb980fe : 0x609137;
    leaf.tri(polar(p,.052,a+1.57),polar(p,.052,a-1.57),end,stem);
    const out = stage===3 ? glow : leaf;
    for (let i=0;i<5;i++) {
      const b = a+tau*i/5;
      out.tri(end,polar(end,h*.31,b,.11*h),polar(end,h*.26,b+.99,.18*h),0xffd76d,c,c);
    }
  }
  function scatter() {
    const landing = (x,z) => pads.some(p => (x-p.x)**2+(z-p.z)**2<4.9)
      || clearings.some(([a,b]) => (x-a)**2+(z-b)**2<10);
    const tips = [0xcfe866,0x76bea1,0xb68efa,stone,0xff8560][stage-1];
    const petals = [[0xffc528,0xfffcdc,0xff8150],[0xff5127,0xffefb7],[light,0xff88ee],[],[0xffdfaf,0xff767b]][stage-1];
    const count = [8500,1300,4100,0,6100][stage-1];
    for (let i=0;i<count;i++) {
      const [x,,z] = spot(88), t = field(x,z);
      if (rand()<trailWeight(x,z) || t<.23 || landing(x,z)) continue;
      const h = rand(.24,.72)*(.73+t*.7);
      const c = stage===2 ? mix(0x236364,tips,rand()) : mix(high,tips,rand());
      grass(ground(x,z),h,c,stage===2?8:5);
    }
    const clusters = stage===4 ? 0 : stage===2 ? 44 : 143;
    for (let i=0;i<clusters;i++) {
      const p = spot(84), c = pick(petals);
      if (trailWeight(p[0],p[2])>.6) continue;
      for (let j=0;j<9;j++) {
        const [x,,z] = polar(p,rand(.12,3.3),j*2.4);
        if (!landing(x,z)) flower(ground(x,z),rand(.32,.85),c);
      }
    }
    for (let i=0;i<(stage===4?1800:750);i++) {
      const [x,,z] = spot(87), p = ground(x,z);
      if (landing(x,z)) continue;
      const r = rand(.08,.5), c = mix(dark,stone,rand(.19,1));
      loft(p,[[-.29*r,r,c],[.56*r,.67*r,tint(c,1.4)]],4,.3,rock,i,.74);
    }
  }

  if (stage===6) arena();
  else landmarks();
  placePads();
  flush();
  horizon();
  flush();
  if (stage!==6) {
    dress();
    paintTerrain();
    flush();
    scatter();
  }
  rock.finish('Earth and masonry', { roughness: .93 });
  metal.finish('Burnished inlays', { roughness: .43, metalness: .46 });
  leaf.finish('Meadow', { roughness: .92, side: T.DoubleSide });
  glow.finish('Luminous accents', { side: T.DoubleSide }, true);

  function dispose() {
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    group.clear();
    group.removeFromParent();
  }
  return { group, height, solids, pads, start, gates, name, sky, haze, sun, dispose };
}
