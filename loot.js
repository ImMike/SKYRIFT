import * as T from 'three/webgpu';

// Y up, front +Z. A negative swatch is a self-lit inlay.
const PI = Math.PI, TAU = 2 * PI, Q = PI / 2;
const ink = 0x172035, rubber = 0x0c1221, alloy = 0x526780, silver = 0xabc4d3,
  ivory = 0xeee7cc, teal = 0x1c8996, blue = 0x35489a, orange = 0xe46223,
  saffron = 0xffb52c, gold = 0xd89942, brass = 0x96522e, basalt = 0x313047,
  jade = 0x258579, wine = 0x852443, plum = 0x6b4399;
const ice = -0x4affff, mint = -0x52ffaf, sun = -0xffbb31, pearl = -0xfff6cd,
  fire = -0xff3722, pink = -0xff4480, violet = -0xb480ff;
const sides = [-1, 1];

// Build flat-shaded triangle batches once per model, separated only where
// something has to move independently or use a different shading model.
class Batch {
  frame = new T.Matrix4();
  bins = [[], []];
  tints = [[], []];
  paint = new T.Color();

  at(x, y, z, rx, ry, rz, fn) {
    const parent = this.frame;
    this.frame = new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz))
      .setPosition(x, y, z).premultiply(parent);
    fn();
    this.frame = parent;
  }
  radial(n, fn, phase = 0) {
    for (let i = 0; i < n; i++) this.at(0, 0, 0, 0, phase + TAU * i / n, 0, () => fn(i));
  }
  point(x, y, z) {
    return new T.Vector3(x, y, z).applyMatrix4(this.frame);
  }
  face(c, a, b, d, e) {
    const k = +(c < 0), pos = this.bins[k], rgb = this.tints[k];
    const { r, g, b: blueChannel } = this.paint.setHex(Math.abs(c));
    for (const p of e ? [a, b, d, a, d, e] : [a, b, d]) {
      pos.push(p.x, p.y, p.z);
      rgb.push(r, g, blueChannel);
    }
  }
  // Convex horizontal sections, wound from +Z towards +X when seen from above.
  loft(c, lower, upper) {
    const n = Math.max(lower.length, upper.length);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (lower.length === 1) this.face(c, lower[0], upper[j], upper[i]);
      else if (upper.length === 1) this.face(c, lower[i], lower[j], upper[0]);
      else this.face(c, lower[i], lower[j], upper[j], upper[i]);
      if (i && j) {
        if (lower.length > 1) this.face(c, lower[0], lower[j], lower[i]);
        if (upper.length > 1) this.face(c, upper[0], upper[i], upper[j]);
      }
    }
  }
  box(c, x, y, z, w, h, d, cut = 0, taper = 1) {
    const row = (height, scale) => {
      const a = w / 2, b = d / 2, k = Math.min(cut, a * .95, b * .95);
      const outline = k ? [[-a+k,b],[a-k,b],[a,b-k],[a,-b+k],[a-k,-b],[-a+k,-b],[-a,-b+k],[-a,b-k]]
        : [[-a,b],[a,b],[a,-b],[-a,-b]];
      return outline.map(([u,v]) => this.point(x + u * scale, height, z + v * scale));
    };
    this.loft(c, row(y - h / 2, 1), row(y + h / 2, taper));
  }
  drum(c, x, y, z, r, h, n = 8, top = r) {
    const row = (height, radius) => radius === 0 ? [this.point(x, height, z)] :
      Array.from({ length: n }, (_, i) => this.point(
        x + radius * Math.sin(i * TAU / n), height, z + radius * Math.cos(i * TAU / n)));
    this.loft(c, row(y - h / 2, r), row(y + h / 2, top));
  }
  jewel(c, x, y, z, r, h, n = 5, split = .45) {
    this.drum(c, x, y - h * split / 2, z, 0, h * split, n, r);
    this.drum(c, x, y + h * (1 - split) / 2, z, r, h * (1 - split), n, 0);
  }
  ring(c, r, width, y, depth, steps = 24, start = 0, end = TAU) {
    let prev;
    for (let i = 0; i <= steps; i++) {
      const a = start + (end - start) * i / steps;
      const p = (s, t) => this.point(Math.sin(a) * s, y + t, Math.cos(a) * s);
      const row = [p(r, -depth/2), p(r, depth/2), p(r-width, depth/2), p(r-width, -depth/2)];
      if (prev) {
        for (let k = 0; k < 4; k++) {
          const j = (k + 1) % 4;
          this.face(c, prev[k], row[k], row[j], prev[j]);
        }
      }
      if (end - start < TAU - .0001) {
        if (!i) this.face(c, ...row);
        if (i === steps) this.face(c, ...row.reverse());
      }
      prev = row;
    }
  }
  meshes() {
    const meshes = [];
    this.bins.forEach((data, i) => {
      if (!data.length) return;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(data, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(this.tints[i], 3));
      g.computeVertexNormals();
      meshes.push({ geometry: g, light: !!i });
    });
    return meshes;
  }
}

function cross(b, c, x, y, z, size) {
  b.box(c, x, y, z, size * .32, size, size * .32);
  b.box(c, x, y, z, size, size * .32, size * .29);
}

function chest(part, type) {
  const relic = type === 'relic', big = type === 'large';
  const w = relic ? 2.25 : big ? 2.5 : 1.65, d = big ? 1.44 : 1.17;
  const h = relic ? 1.02 : big ? .94 : .7, lh = big || relic ? .52 : .36;
  const shell = relic ? plum : big ? orange : teal, trim = relic ? gold : big ? saffron : ivory;
  const light = relic ? violet : big ? sun : ice;
  part('base', b => {
    b.box(rubber, 0, .105, 0, w, .21, d, .17);
    b.box(shell, 0, h / 2, 0, w, h - .23, d, .17, 1.02);
    b.box(ink, 0, h - .095, 0, w+.06, .19, d+.06, .16);
    b.box(rubber, 0, h+.003, 0, w-.23, .02, d-.24, .1);
    for (const s of sides) {
      b.box(trim, s*w*.35, h/2, 0, .155, h, d+.08, .04);
      b.box(alloy, s*w*.5, h*.55, 0, .11, .23, .65, .05);
      b.box(ink, s*w*.51, h*.55, 0, .12, .1, .46);
      for (const f of sides) {
        b.box(ink, s*w*.19, h*.52, f*d*.508, w*.19, .2, .04);
        b.box(light, s*w*.19, h*.52, f*(d*.508+.02), w*.14, .038, .025);
      }
    }
    if (relic) b.ring(gold, 1.38, .09, .06, .12, 8, PI/8, TAU+PI/8);
  });
  // Lid is modeled in the rear hinge's frame.
  part('lid', b => {
    b.box(light, 0, .026, d/2, w+.03, .052, d+.03, .15);
    b.box(shell, 0, lh/2+.045, d/2, w+.06, lh, d+.06, .16, .88);
    b.box(ink, 0, lh+.058, d/2, w*.53, .045, d*.68, .1);
    for (const s of sides) {
      b.box(trim, s*w*.35, lh/2+.07, d/2, .17, lh+.08, d+.115, .05, .91);
      b.box(trim, 0, .055, d/2+s*(d/2+.034), .43, .39, .12, .045);
      b.at(0,.06,d/2+s*(d/2+.1),0,0,PI/4, () => {
        b.box(ink,0,0,0,.26,.26,.05);
        b.box(light,0,0,0,.14,.14,.07);
      });
      if (relic) b.at(s*.93,lh+.03,d/2,0,0,-s*.36, () => {
        b.drum(gold,0,.18,0,.2,.54,4,.025);
      });
    }
    if (relic) {
      b.drum(gold,0,lh+.12,d/2,.4,.07,6);
      b.jewel(violet,0,lh+.28,d/2,.26,.55,6);
    } else {
      for (let i = big ? -1 : 0; i <= (big ? 1 : 0); i++) {
        b.at(i*.26, lh+.09, d/2, 0, .5, 0, () => b.box(light,0,0,0,.12,.028,.43));
      }
    }
  });
  return (p,t,u) => {
    p.lid.position.set(0,h,-d/2);
    p.lid.rotation.x = -1.89*u;
  };
}

function shop(part) {
  part('base', b => {
    b.box(ink,0,.15,0,4.35,.3,1.52,.24,.94);
    b.box(teal,0,.49,0,3.95,.57,1.21,.16);
    b.box(ivory,0,.8,0,4.29,.18,1.5,.16);
    for (const s of sides) {
      b.box(ink,0,.5,s*.61,3.6,.28,.055);
      for (let i = -1; i <= 1; i++) b.box(sun,i*1.34,.5,s*.65,.43,.085,.04);
    }
    for (let i = -1; i <= 1; i++) {
      const c = [ice,sun,violet][i+1];
      b.at(i*1.34,0,0,0,0,0, () => {
        b.drum(ink,0,.97,0,.59,.17);
        b.ring(c,.47,.055,1.065,.035,12);
        b.drum(ink,0,2.18,0,.62,.19,8,.57);
        b.drum(ivory,0,2.34,0,.64,.17,8,.49);
        b.drum(c,0,2.44,0,.21,.04);
        for (const s of sides) {
          b.box(alloy,s*.53,1.57,0,.13,1.14,.29,.04);
          b.box(c,s*.53,1.57,0,.06,.84,.306);
        }
      });
    }
  });
  part('goods', b => {
    b.at(-1.34,0,0,0,PI/4,-.25, () => {
      b.box(teal,0,0,0,.48,.56,.48,.07);
      b.box(ice,0,0,0,.51,.12,.51,.08);
      b.box(ice,0,0,0,.12,.58,.5);
    });
    b.at(0,0,0,Q,.28,0, () => {
      b.ring(gold,.35,.14,0,.16,8);
      b.ring(sun,.28,.057,0,.18,8);
    });
    b.jewel(violet,1.34,0,0,.31,.82);
    b.drum(plum,1.34,0,0,.33,.11,5);
  });
  return (p,t,u) => {
    p.goods.position.y = 1.57 + .069*Math.sin(2.6*t) - .68*u;
    p.goods.scale.y = 1-u;
    p.goods.visible = u < .99;
  };
}

function shrine(part, type) {
  const luck = type === 'chance', blood = type === 'blood';
  const body = blood ? wine : luck ? jade : basalt, light = blood ? pink : luck ? mint : fire;
  part('base', b => {
    b.drum(basalt,0,.14,0,1.24,.28,8,1.1);
    b.drum(brass,0,.32,0,1.06,.1);
    b.drum(body,0,.62,0,.93,.53,8,.64);
    b.drum(gold,0,.92,0,.7,.12,8,.91);
    b.drum(ink,0,1.03,0,.92,.14,8,.98);
    b.ring(light,.8,.064,1.11,.034,16);
    b.radial(8, () => {
      b.at(0,.63,.76,-.47,0,0, () => {
        b.box(brass,0,0,0,.16,.56,.09);
        b.box(light,0,0,.05,.072,.28,.034);
      });
    });
    if (luck) {
      b.at(0,2,0,Q,0,0, () => {
        b.ring(gold,1.23,.22,0,.36,24,.32,TAU-.32);
        b.ring(body,1.18,.12,0,.39,24,.38,TAU-.38);
        b.ring(mint,1.126,.037,0,.406,24,.45,TAU-.45);
      });
      b.jewel(sun,0,3.21,0,.18,.48,4);
    } else if (blood) {
      b.drum(wine,0,1.22,0,.69,.28,10,1.04);
      b.ring(gold,1.1,.11,1.38,.1,10);
      b.drum(pink,0,1.366,0,.85,.02,10);
      b.radial(6, () => {
        b.at(0,1.35,1,-.22,0,0, () => {
          b.drum(ivory,0,.37,0,.125,.91,5,0);
        });
      });
    } else {
      for (const s of sides) {
        b.at(s*.82,.63,0,0,0,-s*.39, () => {
          b.box(basalt,0,.81,0,.52,1.62,.64,.12,.72);
          b.box(gold,0,1.51,0,.45,.13,.54,.07);
          b.box(fire,0,.83,0,.079,1.14,.65);
          b.at(0,1.53,0,0,0,s*.73, () => b.drum(brass,0,.58,0,.32,1.32,4,0));
        });
      }
    }
  });
  part('idol', b => {
    if (luck) {
      b.at(0,0,0,.56,.33,.66, () => {
        b.box(ivory,0,0,0,.83,.83,.83,.055);
        const dice = [[],[[0,0]],[[-1,-1],[1,1]],[[-1,-1],[0,0],[1,1]],
          [[-1,-1],[1,-1],[-1,1],[1,1]]];
        dice[5] = [...dice[4],[0,0]];
        dice[6] = [...dice[4],[-1,0],[1,0]];
        [1,2,6,5,3,4].forEach((n,i) => b.at(0,0,0,i<4?0:i===4?Q:-Q,i<4?i*Q:0,0, () => {
          for (const [x,y] of dice[n]) b.box(n===1?wine:ink,x*.22,y*.22,.418,.116,.116,.02);
        }));
      });
    } else if (blood) {
      b.jewel(wine,0,-.15,0,.47,1.48,8,.26);
      b.jewel(pink,0,-.15,0,.48,.96,8,.33);
      for (const s of sides) b.jewel(pearl,s*.22,.02,s*.34,.067,.26,4);
    } else {
      b.box(alloy,0,.13,0,1.13,.67,.76,.19,.83);
      b.box(ink,0,-.28,0,.61,.42,.57,.12,1.4);
      for (const s of sides) {
        b.at(s*.39,.41,0,0,0,-s*.53, () => b.drum(gold,0,.29,0,.16,.67,4,0));
        for (const f of sides) {
          b.at(s*.235,.05,f*.385,0,0,s*.34, () => {
            b.box(ink,0,0,0,.48,.21,.08);
            b.box(fire,0,0,0,.34,.094,.093);
          });
          b.box(ivory,s*.18,-.38,f*.293,.117,.35,.13,.02,1.38);
        }
      }
    }
  });
  return (p,t,u) => {
    p.idol.position.y = (blood ? 2.18 : 1.96) + .085*Math.sin(2.4*t) - .86*u;
    p.idol.rotation.y = t*(luck ? .81 : .48) + u*2;
    p.idol.scale.setScalar(1-.98*u);
    p.idol.visible = u < .99;
  };
}

function machine(part, type) {
  const scrap = type === 'scrap', c = scrap ? saffron : ivory, light = scrap ? sun : mint;
  part('base', b => {
    b.box(ink,0,.155,0,2.45,.31,1.73,.17);
    b.box(c,0,.59,0,2.27,.72,1.58,.16);
    b.box(alloy,0,1.03,0,2.39,.21,1.7,.12);
    for (const s of sides) {
      b.box(ink,0,.59,s*.791,1.64,.51,.06);
      b.box(light,-.56,.64,s*.825,.31,.16,.04);
      for (let i = 0; i < 5; i++) b.box(alloy,.13+i*.132,.59,s*.83,.06,.33,.04);
    }
    if (scrap) {
      // Oversize flared hopper with a pair of interleaved toothed rollers.
      b.box(ink,0,1.34,0,1.94,.46,1.34,.09,1.24);
      for (const s of sides) {
        b.box(orange,s*1.12,1.67,0,.32,.42,1.75,.08);
        b.box(saffron,0,1.68,s*.78,2.2,.27,.22);
        for (let i=-3; i<=3; i++) b.at(i*.286,1.68,s*.896,0,0,-.52,
          () => b.box(ink,0,0,0,.135,.295,.018));
        b.at(0,1.59,s*.33,0,0,Q, () => {
          b.drum(alloy,0,0,0,.26,1.95,8);
          for (let i=-2; i<=2; i++) b.drum(silver,0,i*.35+s*.08,0,.37,.16,6);
        });
      }
    } else {
      b.drum(ink,0,1.157,0,.73,.064,12);
      b.ring(mint,.58,.046,1.2,.035,12);
      for (const s of sides) {
        b.box(teal,s*.96,1.8,0,.39,1.55,1.26,.1);
        b.box(ink,s*.96,1.83,0,.21,1.29,1.37);
        b.box(mint,s*.96,1.85,0,.058,.96,1.386);
      }
      b.box(ivory,0,2.64,0,2.46,.39,1.65,.17,.88);
      b.box(ink,0,2.45,0,1.52,.12,1.13);
      b.drum(alloy,0,2.31,0,.21,.25,8,.42);
      b.drum(mint,0,2.163,0,.18,.05);
    }
  });
  part('hologram', b => {
    if (scrap) {
      b.at(0,0,0,Q,0,0, () => b.radial(3, () => {
        b.ring(sun,.4,.104,0,.12,5,0,1.52);
        b.at(.35,0,0,Q,0,0, () => b.drum(sun,0,.027,0,.175,.26,3,0));
      }));
    } else {
      b.at(0,0,0,.6,0,.72, () => {
        b.box(jade,0,0,0,.48,.48,.48,.05);
        for (const s of sides) for (const f of sides) {
          b.box(mint,s*.23,f*.23,0,.038,.038,.5);
          b.box(mint,0,s*.23,f*.23,.5,.038,.038);
          b.box(mint,s*.23,0,f*.23,.038,.5,.038);
        }
      });
    }
  });
  return (p,t,u) => {
    p.hologram.rotation.y = t*1.2;
    p.hologram.position.y = (scrap ? 2.64 : 1.68) + .058*Math.sin(t*3.3) - u*.57;
    p.hologram.scale.setScalar(1-u);
    p.hologram.visible = u < .995;
  };
}

function drone(part) {
  part('body', b => {
    b.box(ink,0,0,0,1.07,.54,1.27,.22);
    b.box(saffron,0,.23,0,1.14,.43,1.26,.24,.79);
    b.box(alloy,0,-.13,0,2.39,.2,.26,.04);
    b.at(0,.024,.62,Q,0,0, () => {
      b.drum(alloy,0,0,0,.32,.15,10);
      b.drum(ink,0,.086,0,.257,.06,10);
      b.drum(fire,0,.13,0,.146,.048,10);
    });
    b.at(.29,.58,-.33,0,0,-.32, () => {
      b.box(ink,0,0,0,.055,.46,.055);
      b.jewel(sun,0,.25,0,.083,.19);
    });
    for (const s of sides) {
      b.at(1.11*s,0,0,s<0 ? .12 : -.52,0,s<0 ? 0 : -.36, () => {
        const end = s<0 ? TAU : 5.19;
        b.ring(saffron,.62,.13,0,.24,14,0,end);
        b.ring(rubber,.52,.081,0,.25,14,0,end);
        b.radial(4,i => {
          if (s<0 || i!==3) b.at(0,0,.237,0,0,.32, () => b.box(alloy,0,0,0,.146,.047,.39));
        });
        b.drum(ink,0,0,0,.158,.27);
      });
      b.box(ink,s*.36,-.34,0,.16,.23,1.02,.055);
    }
  });
  part('repair', b => cross(b,sun,0,0,0,.56));
  return (p,t,u) => {
    p.body.position.y = .717+u*u*4;
    p.body.rotation.set(.19*(1-u),.32*u,.32*(1-u));
    p.body.visible = u<.999;
    p.repair.position.y = 1.92+.1*Math.sin(3*t);
    p.repair.rotation.y = t*1.6;
    p.repair.visible = !u;
  };
}

function pad(part) {
  part('base', b => {
    b.drum(ink,0,.14,0,1.76,.28,12,1.55);
    b.drum(teal,0,.29,0,1.46,.11,12);
    b.drum(rubber,0,.36,0,1.21,.078,12);
    b.ring(ice,1.34,.066,.36,.034,24);
    b.radial(6, () => {
      b.box(ivory,0,.25,1.54,.57,.35,.62,.08,.83);
      b.box(ice,0,.43,1.54,.29,.028,.29);
    });
    b.radial(3, () => {
      for (const s of sides) b.at(s*.165,.412,.72,0,s*.7,0, () => b.box(ice,0,0,0,.46,.035,.126));
    });
  });
  part('lift', b => {
    for (let i=0; i<2; i++) for (const s of sides) b.at(s*.25,i*.33,0,0,0,-s*.52, () =>
      b.box(i?pearl:ice,0,0,0,.65,.112,.12));
  });
  return (p,t,u) => {
    p.lift.position.y = .81+.15*Math.sin(t*4)+.4*u;
    p.lift.rotation.y = t*1.4;
    p.lift.visible = u<.99;
  };
}

function mine(part) {
  part('base', b => {
    b.drum(ink,0,.086,0,.55,.17,10,.49);
    b.drum(orange,0,.197,0,.44,.1,10,.35);
    b.drum(rubber,0,.276,0,.32,.08,10);
    b.ring(fire,.491,.028,.18,.03,10);
    b.radial(5, () => b.box(alloy,0,.115,.47,.16,.23,.33,.04,.68));
  });
  part('fuse', b => b.drum(fire,0,0,0,.217,.145,8,.124));
  return (p,t,u) => {
    p.fuse.position.y = .37;
    p.fuse.scale.setScalar(.75+.24*Math.sin(10*t));
    p.base.visible = p.fuse.visible = u<.15;
  };
}

function ship(part) {
  part('hull', b => {
    b.drum(ink,0,1.43,0,1.45,1.08,8,1.99);
    b.drum(orange,0,2.14,0,2.11,.52,8,2.02);
    b.drum(ivory,0,3.09,0,2.02,1.41,8,1.62);
    b.drum(ink,0,4.17,0,1.67,.85,8,1.18);
    b.drum(ivory,0,4.78,0,1.28,.43,8,.71);
    b.drum(orange,0,5.03,0,.74,.17);
    b.drum(silver,0,5.58,0,.065,1.13);
    b.jewel(fire,0,6.16,0,.137,.28);
    b.radial(8, () => {
      b.at(0,4.13,1.347,-.49,0,0, () => {
        b.box(blue,0,0,0,.87,.73,.076,.038);
        b.box(ice,0,.22,.049,.68,.053,.024);
      });
    }, PI/8);
    b.radial(4, () => {
      b.at(0,1.31,2.51,-.6,0,0, () => {
        b.box(alloy,0,0,0,.32,2.77,.38,.079);
        b.box(ink,0,.37,0,.47,1.2,.49,.084);
      });
      b.box(ink,0,.18,3.27,1.08,.36,1.06,.19,.82);
      b.box(saffron,0,.365,3.27,.79,.16,.72,.13);
      b.drum(alloy,0,2.54,2.04,.69,1.72,8,.59);
      b.drum(orange,0,3.63,2.04,.66,.66,8,.21);
      b.drum(rubber,0,1.49,2.04,.77,.58,8,.49);
      b.drum(ice,0,1.18,2.04,.59,.085,8);
      b.box(ivory,0,2.71,2.65,.51,.92,.115);
      b.box(sun,0,2.43,2.72,.32,.092,.044);
    }, PI/4);
    b.box(ink,0,2.71,1.84,1.39,1.88,.39,.11);
    b.box(teal,0,2.71,2.05,1.14,1.71,.075);
    b.box(ice,0,3.24,2.1,.71,.14,.046);
    b.box(alloy,0,2.53,2.1,.066,1.17,.049);
    for (let i=0; i<7; i++) b.box(ink,0,1.62-i*.25,2.25+i*.29,1.48,.24,.46,.06);
    for (const s of sides) b.box(sun,s*.63,1.76,2.25,.12,.06,.36);
  });
  part('jets', b => b.radial(4, () => {
    b.drum(ice,0,-.5,2.04,0,1,7,.47);
    b.drum(pearl,0,-.2,2.04,0,.4,7,.52);
  }, PI/4));
  return (p,t,u) => {
    p.hull.position.y = u*u*12;
    p.jets.visible = u>0;
    p.jets.position.y = 1.17 + p.hull.position.y;
    p.jets.scale.y = (1+3*u)*(.93+.07*Math.sin(t*45));
  };
}

function gate(part) {
  part('base', b => {
    b.drum(basalt,0,.18,0,4.62,.36,16,4.32);
    b.drum(ink,0,.37,0,3.99,.14,16);
    b.ring(gold,4.19,.09,.367,.05,32);
    b.ring(fire,3.77,.043,.45,.022,48);
    b.ring(brass,2.73,.16,.46,.05,32);
    b.radial(16, i => {
      b.box(i%2 ? brass : gold,0,.46,3.3,.14,.07,i%2?.49:.83);
    });
    for (const s of sides) {
      b.at(s*3.48,.29,0,0,0,-s*.165, () => {
        b.box(ink,0,1.39,0,1.26,2.8,1.92,.24,.56);
        b.box(brass,0,2.73,0,.84,.29,1.24,.14);
        b.drum(basalt,0,3.84,0,.62,2.16,4,.11);
        b.drum(gold,0,5.11,0,.17,.66,4,0);
        for (const f of sides) {
          b.at(0,1.51,f*.796,-f*.15,0,0, () => {
            b.box(gold,0,0,0,.32,2.21,.076);
            b.box(fire,0,0,0,.122,1.63,.105);
          });
        }
      });
    }
    b.at(0,4.15,0,Q,0,0, () => {
      b.ring(ink,3.59,.47,0,.66,48);
      b.ring(brass,3.14,.125,0,.76,48);
      b.ring(fire,3.035,.064,0,.39,48);
      b.radial(16, i => {
        b.ring(i%2 ? basalt : alloy,3.81,.58,0,.9,3,-.174,.174);
        b.box(gold,0,0,3.49,.123,.962,.57);
        b.box(fire,0,0,3.49,.067,.99,.37);
        if (i && !(i%4)) {
          b.box(brass,0,0,3.79,.73,1.02,.56,.1);
          b.at(0,0,4.38,Q,0,0, () => b.drum(gold,0,0,0,.36,.86,4,0));
        }
      });
    });
  });
  part('orrery', b => b.at(0,0,0,Q,0,0, () => {
    b.ring(gold,2.76,.062,0,.095,48);
    b.radial(12, i => {
      b.ring(fire,2.63,.052,0,.09,4,.05,.41);
      b.box(gold,0,0,2.72,.1,.15,i%3 ? .26 : .62);
      if (!(i%3)) {
        b.at(0,0,2.34,Q,0,0, () => {
          b.jewel(brass,0,0,0,.249,.89,4);
          b.jewel(fire,0,0,0,.26,.47,4);
        });
      }
    });
  }));
  part('heart', b => {
    b.jewel(fire,0,0,0,.392,1.75,6);
    b.jewel(pearl,0,0,0,.417,.59,6);
    b.at(0,0,0,Q,0,0, () => {
      b.ring(gold,1.19,.096,0,.146,16);
      b.radial(8, () => b.box(fire,0,0,1.24,.09,.18,.33));
    });
  });
  part('vortex', b => b.at(0,0,0,Q,0,0, () => {
    b.ring(-0x982033,2.97,2.96,0,.032,48);
    b.radial(7, () => {
      for (let i=0; i<4; i++) b.ring(i%2 ? fire : -0xff732e, 2.91-i*.52,.14-i*.027,0,.06,7,
        .35*i,.35*i+.74);
    });
    b.drum(pearl,0,0,0,.68,.11,24);
  }));
  part('ember', b => b.jewel(fire,0,0,0,.036,.184,4));
  return (p,t,u,dt) => {
    p.orrery.position.y = 4.15;
    p.orrery.rotation.z += dt*(.13+u*.84);
    p.heart.position.y = 4.15+.13*Math.sin(t*1.9);
    p.heart.rotation.y = t*.89;
    p.heart.scale.setScalar(1-u);
    p.heart.visible = u<.99;
    p.vortex.visible = u>0;
    p.vortex.position.y = 4.15;
    p.vortex.rotation.z = -t*.76;
    p.vortex.scale.setScalar(u);
    // One instanced draw, including the distant high sparks above the crown.
    const sparks = p.ember, m = sparks.userData.matrix;
    for (let i=0; i<sparks.count; i++) {
      const f = (i*.618034+t*(.081+.012*(i%7)))%1;
      const a = i*2.4 + t*.38 + f*2.1, r = (1.63+(i%11)*.3)*(1-f*.61);
      const s = (.66+(i%5)*.22)*Math.sin(PI*f)*(1+.55*u);
      m.makeScale(s,s*(1+u),s).setPosition(r*Math.sin(a),.48+f*(9+i%6),r*Math.cos(a));
      sparks.setMatrixAt(i,m);
    }
    sparks.instanceMatrix.needsUpdate = true;
  };
}

const models = { small: chest, large: chest, relic: chest, shop, chance: shrine,
  combat: shrine, blood: shrine, printer: machine, scrap: machine, drone, gate, pad, ship, mine };
const hull = new T.MeshStandardMaterial({ vertexColors: true, roughness: .67, metalness: .18 });
const lit = new T.MeshBasicMaterial({ vertexColors: true });
lit.color.setScalar(2.25);
const spent = new T.MeshBasicMaterial({ vertexColors: true });
spent.color.setScalar(.072);
const cache = new Map(), live = new WeakMap();

export function prop(type, id = 0) {
  if (!Object.hasOwn(models,type)) throw new RangeError(`Unknown prop: ${type}`);
  if (!cache.has(type)) {
    const parts = new Map();
    const animate = models[type]((name, build) => {
      const batch = new Batch();
      build(batch);
      parts.set(name,batch.meshes());
    },type);
    cache.set(type,{ type, parts, animate, refs: 0 });
  }
  const kit = cache.get(type);
  kit.refs++;
  const root = new T.Group(), p = {}, signals = [];
  root.name = type;
  for (const [name, meshes] of kit.parts) {
    if (name === 'ember') {
      const sparks = new T.InstancedMesh(meshes[0].geometry,lit,76);
      sparks.instanceMatrix.setUsage(T.DynamicDrawUsage);
      sparks.userData.matrix = new T.Matrix4();
      sparks.boundingSphere = new T.Sphere(new T.Vector3(0,7,0),9);
      p[name] = sparks;
    } else {
      const group = p[name] = new T.Group();
      for (const { geometry, light } of meshes) {
        const mesh = new T.Mesh(geometry, light ? lit : hull);
        mesh.castShadow = mesh.receiveShadow = !light;
        if (light) signals.push(mesh);
        group.add(mesh);
      }
    }
    p[name].name = name;
    root.add(p[name]);
  }
  live.set(root,{ kit, sparks: p.ember });
  const phase = Math.abs((Number(id)||0)*2.39996)%TAU;
  const duration = type==='ship' ? 2.3 : type==='gate' ? 1.32 : type==='mine' ? .1 : .47;
  let last, progress = 0, dimmed = false;
  root.userData.tick = (t, used = false) => {
    const dt = last === undefined ? 0 : Math.max(0,t-last);
    if (last === undefined && used) progress = 1;
    last = t;
    progress = T.MathUtils.clamp(progress + (used ? dt : -dt)/duration,0,1);
    const dim = progress>.18 && type!=='gate' && type!=='ship';
    if (dim!==dimmed) {
      for (const mesh of signals) mesh.material = dim ? spent : lit;
      dimmed = dim;
    }
    kit.animate(p,t+phase,progress*progress*(3-2*progress),dt);
  };
  kit.animate(p,phase,0,0);
  return root;
}

export function disposeProp(group) {
  const instance = live.get(group);
  if (!instance) return;
  const { kit, sparks } = instance;
  live.delete(group);
  delete group.userData.tick;
  sparks?.dispose();
  if (!--kit.refs) {
    for (const meshes of kit.parts.values()) for (const mesh of meshes) mesh.geometry.dispose();
    cache.delete(kit.type);
  }
}

export const colors = ['#edf4ff', '#67ef97', '#ff5265', '#ffc94b', '#62bdff'];

// Each icon is standalone: no font, CSS, filter or document-wide SVG IDs.
const edge = '#13182c', white = '#fff7d7';
function path(fill, d, stroke = edge, width = 3) {
  return `<path fill="${fill}" d="${d}" stroke="${stroke}" stroke-width="${width}"/>`;
}
function dot(fill, x, y, radius, stroke = edge, width = 3) {
  return `<circle fill="${fill}" cx="${x}" cy="${y}" r="${radius}" stroke="${stroke}" stroke-width="${width}"/>`;
}
const facet = (c,d) => path(c,d,'none',0);
const line = (c,d,w=3) => path('none',d,c,w);
function item(name, desc, tier, ...layers) {
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><g stroke-linejoin="round" stroke-linecap="round">${layers.join('')}</g></svg>`;
  return { name, desc, tier, icon };
}

// Index is the gameplay ID. Equipment occupies the last four slots.
export const items = [
  item('Ratchet Coil', '+15% attack speed per stack.', 0,
    path('#647996','M5 43 39 9l15 2 5 13-34 34-13-3Z'),
    path('#ff9e36','M7 37 18 26l6 17 16 5-11 11-17-5ZM23 21 34 10l6 17 16 5-11 11-17-5Z'),
    facet(white,'M10 37 17 30l2 6-7 7ZM26 21l7-7 2 6-7 7Z'),
    line('#ffdb74','M45 8l6-4m5 16 5-4M6 24l7-7')),
  item('Pinpoint Lens', '+10% critical hit chance per stack.', 0,
    dot('#9eacc7',32,32,25), dot('#52234d',32,32,19), dot('#ff5368',32,32,14,'none'),
    facet('#c42957','M20 39 42 21q11 11-3 22-11 6-19-4'),
    line(edge,'M32 3v16M32 45v16M3 32h16M45 32h16',5),
    line(white,'M32 4v12M32 48v12M4 32h12M48 32h12'),
    path(white,'M32 23l3 6 6 3-6 3-3 6-3-6-6-3 6-3Z',edge,2)),
  item('Skydrift Sole', '+14% movement speed per stack.', 0,
    path('#95edff','M5 8 32 17l5 19L15 26l7-2-12-7 6-1Z'),
    path('#467da4','M27 10 43 14l-1 17 15 9 3 9L20 57l-9-11 12-13Z'),
    facet('#87e5e7','M29 15l8 2-4 16-12 8 5-8Z'),
    path(white,'M12 45l21-2 22-7 5 7v7L20 58Z'),
    line(edge,'M25 51l4 5m6-8 4 5m6-8 4 6'),
    line('#a6fbff','M4 32h10M6 38h6')),
  item('Ember Husk', 'Kills burn nearby enemies for 150% base damage (+75% per stack) within 12 m (+4 m per stack).', 0,
    path('#ee5931','M30 4Q34 18 15 26l2-11Q0 35 15 50q15 16 34 2 15-14 2-33l-4 11Q46 12 30 4Z'),
    path('#ffc23e','M29 54Q13 44 28 30l2 8 11-19q12 31-12 35Z',edge,2),
    path('#68334e','M15 44l16-7 16 6-2 10-15 7-13-8Z'),
    line(white,'M21 45l8 3 6-6m-6 6 2 7')),
  item('Slipshield', 'Chance to block a hit: 15% × stacks ÷ (1 + 15% × stacks).', 0,
    path('#526a92','M6 14 32 5l26 9-5 25-21 20L11 39Z'),
    path('#61d4de','M12 18 32 11l20 7-4 18-16 16-16-16Z'),
    facet('#2a8ca7','M32 13v36L18 35l-4-16Z'),
    path(white,'M32 17l6 10 9 3-9 4-6 11-5-11-10-4 10-3Z'),
    line(white,'M50 8l8 4-1 6')),
  item('Marrow Cell', '+25 maximum HP per stack.', 0,
    path('#8b4763','M7 16 18 7l14 9L46 7l11 9v20L32 58 7 36Z'),
    path('#f96b73','M7 16 18 7l14 9L46 7l11 9-4 15-21 19-21-19Z'),
    facet('#ffb199','M11 17l8-6 7 5-8 2-5 8Z'),
    path(white,'M27 19h10v7h7v9h-7v7H27v-7h-7v-9h7Z',edge,2)),
  item('Dew Fern', 'Regenerate 2 HP per second per stack.', 0,
    path('#3fbe86','M30 57Q35 26 6 14q-4 30 24 33Q18 6 56 5 56 38 32 35L34 57Z'),
    line(edge,'M30 42 47 15M16 26l12 16'),
    facet('#c6f678','M33 29Q32 11 52 9L41 15Z'),
    path('#64d8ff','M48 30q-4 9-11 15-6 13 9 15 19-2 2-30Z'),
    line(white,'M41 49q-1 4 3 5')),
  item('Siphon Fang', 'Heal 2 HP per hit per stack, scaled by the hit’s proc coefficient.', 0,
    path('#b7a3c6','M5 13Q25 2 52 15L43 27 22 25Z'),
    path(white,'M18 16q19-5 32 2Q51 42 21 59q13-20-3-43Z'),
    facet('#cab3b0','M42 20q-1 17-13 29l3-12 5-18Z'),
    path('#ef3f62','M16 28Q-3 49 15 52q16-1 1-24Z'),
    line(white,'M11 43l1 3')),
  item('Breach Knuckle', '+20% damage per stack against enemies within 13 m.', 0,
    path('#7b5366','M6 39 21 24l22 16-16 19L9 54Z'),
    path('#ff9343','M13 26 27 9l9 1 4-5 8 3 1 6 7 1 4 7-5 10 1 7-14 11-20-6Z'),
    line(edge,'M36 10l-9 13 14 9 8-18M28 23l-8-6M41 32l11 3'),
    path('#ffc668','M12 27 29 20l9 6-3 6-11 2-2 10Z'),
    line(white,'M9 11l5 6M4 23l6 1M21 4l1 6')),
  item('Mintmark', '+25% gold earned per stack.', 0,
    path('#ac5c30','M7 21h43v23q-22 20-43 2Z'),
    line('#ffb538','M10 29q17 12 36 0M10 38q17 12 36 0M10 46q17 12 36 0',4),
    path('#ffdc65','M7 21Q9 6 34 9q20 3 15 14Q31 40 7 21Z'),
    dot('#f8ad32',40,37,19),
    path(white,'M40 22l11 15-11 14-11-14Z'),
    facet('#eb8530','M40 29l5 8-5 7-5-7Z')),

  item('Forked Current', '25% chance to arc for 80% total damage to 3 targets (+2 per stack) within 20 m (+2 m per stack).', 1,
    line(edge,'M11 47 23 22 52 13 42 44',9),
    line('#69e8ff','M11 47 23 22 52 13 42 44',4),
    dot('#8be9fa',11,48,7),dot('#8be9fa',52,13,7),dot('#8be9fa',43,46,9),
    path('#ffe974','M27 4 14 34h13l-4 25 24-35H33L43 4Z'),
    facet(white,'M29 7 19 30h5L35 7Z')),
  item('Comet Pod', '10% chance to fire a missile for 300% total damage (+300% per stack).', 1,
    path('#ff9b39','M19 32 6 45l7-1-9 16 17-9-1 7 12-14Z'),
    path('#ea4e49','M13 30 7 26l14-12 16 2 11 11 1 16-13 12-2-9Z'),
    path('#cedfea','M14 31Q36 2 59 5 60 26 33 48Z'),
    path('#e74d43','M38 11 53 26 59 5Z'),
    dot('#50cdf6',34,28,6),line(edge,'M19 27l18 17')),
  item('Solar Vent', 'Kills erupt for 350% base damage (+280% per stack) within 12 m (+2 m per stack).', 1,
    path('#ee5931','M21 48 9 18l13 9 6-23 8 14 10-9-3 20 12-7-12 27Z'),
    path('#ffda4d','M28 52 20 27l10 8 4-17 5 19 7-6-8 20Z',edge,2),
    path('#665275','M4 44 20 39l8 12h10l7-11 15 6-7 11-38 2Z'),
    line('#ff9956','M13 47l8 3 2 5m29-9-6 5')),
  item('Second Wind', 'Gain 1 extra midair jump per stack.', 1,
    path('#7eb1dd','M28 50Q4 46 4 10l23 14 5 12 6-13 22-13Q59 46 37 50Z'),
    path(white,'M5 7 26 20l6 16 6-16L59 7l-5 14-12 8 12-2-7 10-11 2-4 17-6-16-10-3-6-10 12 3-12-9Z'),
    path('#61e7c1','M18 24 32 4l14 20-14-5Z'),
    line('#a4f2f5','M17 54l14 6 15-6')),
  item('Phase Dial', 'Multiply cooldown durations by 0.85 per stack.', 1,
    path('#b3a8d9','M24 5h17v9H24ZM45 18l7-8 7 7-8 9Z'),
    dot('#a8d2ef',31,36,23),dot('#354363',31,36,17),
    path('#70f5be','M31 19a17 17 0 0 1 17 17H31Z',edge,2),
    line(white,'M31 23v14l-8 7',4),
    dot('#77eec2',31,36,4),
    line('#98ffff','M4 26h12M3 34h9M5 42h9')),
  item('Ruby Iris', 'Critical hits heal 8 HP (+4 per stack).', 1,
    path(white,'M3 29Q30-8 61 29 34 62 3 29Z'),
    dot('#ff5971',32,28,16),
    path('#512244','M32 14 40 28 32 42 24 28Z'),
    dot(white,26,21,4,'none'),
    path('#5bedb1','M37 37h9v7h8v9h-8v7h-9v-7h-8v-9h8Z')),
  item('Crown Splitter', '+20% damage to bosses per stack.', 1,
    path('#f1a93a','M6 13 22 27 32 9 43 28 58 13 53 51H11Z'),
    path('#ffde67','M10 40H54L51 53H13Z'),
    path('#f27440','M39 4 22 33h10L21 60l24-33H34L49 4Z'),
    facet(white,'M40 7 27 30h3L44 7Z'),
    line('#ffe487','M6 30l6 5m46-5-6 5')),
  item('Harvest Bloom', 'Kills restore 8 HP per stack.', 1,
    path('#248669','M31 58Q7 55 5 34q16 2 26 13 8-12 27-13-3 18-27 24Z'),
    path('#e36a87','M32 49Q8 46 9 21l12 4L32 5l11 20 11-4Q55 46 32 49Z'),
    path('#ffb48d','M32 48Q17 31 32 17 46 32 32 48Z'),
    path('#a5ffd1','M28 29h8v7h7v8h-7v7h-8v-7h-7v-8h7Z',edge,2)),

  item('Nova Seed', 'Hits explode for 60% total damage within 4 m (+2 m per stack).', 2,
    path('#f14f35','M4 10 24 19 31 3 39 20 59 9 49 29 61 39 43 41 45 60 30 47 11 57 16 40 3 34 18 28Z'),
    path('#ffc747','M17 21 30 28 32 15 37 29 49 21 41 34 50 38 37 38 40 49 30 41 20 48 24 37 12 35 25 31Z',edge,2),
    dot(white,32,34,6,'none')),
  item('Crooked Star', 'Reroll failed chance effects once more per stack.', 2,
    path('#a773ed','M8 17 37 4 56 16 58 46 25 59 6 46Z'),
    path('#f5d7ff','M8 17 37 4 56 16 25 29Z'),
    path('#cd97ec','M25 29 56 16 58 46 25 59Z'),
    dot(edge,32,16,4,'none'),dot(edge,15,31,3,'none'),dot(edge,17,43,3,'none'),
    path('#ffe475','M41 22l4 10 9 1-9 7-4 12-3-9-10-1 10-8Z',edge,2)),
  item('Redshift Core', '+50% damage per stack.', 2,
    path('#7a304e','M5 22 18 7 42 5 59 21 57 41 35 59 14 50Z'),
    path('#f53c56','M5 22 22 26 18 7 34 17 42 5 43 23 59 21 48 33 57 41 39 39 35 59 26 40 14 50 17 34Z'),
    path('#ffa740','M19 29 35 17 46 31 32 48Z'),
    facet(white,'M27 29 35 21 39 29 32 39Z'),
    line('#ff9974','M7 10l6 5M51 53l7 5M52 9l6-4')),
  item('Stolen Hour', 'Kills subtract 2 seconds per stack from active cooldowns.', 2,
    path('#a88cb7','M14 10h36q3 14-13 22 16 9 13 23H14q-3-13 12-23Q11 24 14 10Z'),
    path('#fff0ba','M18 18h28L32 33ZM17 53l15-12 15 12Z'),
    path('#ef9060','M9 5h46v8H9ZM9 51h46v8H9Z'),
    line('#fff0ba','M32 33v7'),
    path('#ff535c','M53 16 41 35h8l-4 12 16-21h-9Z',edge,2)),

  item('Oldroot Heart', '+100 maximum HP and +3 HP per second per stack.', 3,
    path('#997041','M14 39 4 27l9 1L7 9l11 13 11-5 5-13 5 14 11 3 7-10-4 17 7-1-9 13-6 8 4 10-16-6-17 7 5-12Z'),
    path('#7bde76','M12 30 22 19l10 7 11-7 10 11-6 10-15 11-14-11Z'),
    facet('#d2f896','M15 30l7-7 6 5-8 7Z'),
    line(white,'M32 32v11m-6-6h12',4)),
  item('Storm Tithe', 'Every fourth hit calls lightning for 200% base damage per stack.', 3,
    path('#667bae','M11 33Q1 18 17 16 22 0 38 9 52 6 51 20 67 25 53 37H15Z'),
    path('#d3f3ff','M11 24q-2-9 10-9Q32 0 44 17l-10 4-8-2-6 8Z',edge,2),
    path('#ffdd51','M33 17 18 40h12l-8 21 29-32-15 2 8-14Z'),
    line('#8beaff','M8 43l-3 9M16 44l-4 12M50 43l-5 12M58 43l-3 9')),
  item('Dawn Talon', '+25% movement speed and +25% attack speed per stack.', 3,
    dot('#fa8838',32,30,21),dot('#fed868',32,30,14,edge,2),
    path('#fff3c4','M4 10 28 21l13 19-15-5 6 14-17-10 4-6-11-9 8 1ZM60 6 44 31 27 59l3-16 8-15 1-12Z'),
    path('#88d8db','M33 44 58 28 48 42l6 1-22 14Z')),

  item('Glass Eclipse', 'Double damage and halve maximum HP per stack.', 4,
    dot('#353669',32,32,25),
    path('#66caff','M29 5Q6 39 46 49 29 64 13 48 0 31 14 14Z'),
    path('#9c96ff','M39 5 24 30 34 33 23 59 56 24 42 25 51 8Z'),
    facet('#f4fdff','M41 8 29 28 37 29 31 46 49 27 38 29 46 9Z'),
    line('#a8eeff','M12 12l5 5M6 48l5-3M48 51l6 6')),
  item('Tidal Shell', 'Double maximum HP and halve healing per stack.', 4,
    path('#4b75bd','M7 39Q0 14 25 6q27-4 33 21l-4 16-17 15H21Z'),
    path('#8ce8ff','M21 53Q2 40 14 20q13-17 31-3 15 19-4 28-17 6-19-10-1-13 11-12l6 6-7 2q-6 6 4 7 12-2 5-14-10-10-21 1-8 13 11 25Z'),
    path('#d4ccff','M42 46l7-8 7 5-4 11-15 5Z')),
  item('Undertow', 'Below half HP, gain +100% damage per stack.', 4,
    path('#353269','M6 16 17 7l15 8 15-8 11 9-3 19-23 23L9 35Z'),
    path('#548eef','M7 31q10-10 24 0 14 8 25-4l-1 9-23 22L9 35Z'),
    path('#f192db','M36 5 22 25h9L20 42l19-7-4 10 13-18-10 1 6-10h-9Z',edge,2),
    line('#d6faff','M15 37l13 13')),

  item('Patch Flask', 'Restore 50% of maximum HP. 15 s cooldown.', 0,
    path('#7391ad','M21 5h22v13l9 9v26l-6 6H18l-6-6V27l9-9Z'),
    path(white,'M17 4h30v10H17ZM12 28h40v24H12Z'),
    path('#ed4959','M27 29h10v6h7v10h-7v6H27v-6h-7V35h7Z',edge,2),
    line('#d9fdff','M20 23l5-5h12')),
  item('Starling Rack', 'Fire 12 missiles for 200% damage each. 20 s cooldown.', 1,
    path('#597194','M5 27 34 7l24 19v22L26 60 5 47Z'),
    path('#9cd5bf','M5 27 34 7l24 19-31 15Z'),
    path('#293556','M27 41 58 26v22L27 60Z'),
    dot('#ff8d47',15,31,7),dot('#ff8d47',29,23,7),dot('#ff8d47',42,16,7),
    line(white,'M13 29l3-2M27 21l3-2M40 14l3-2'),
    line('#93ffd0','M34 48l17-8')),
  item('Zero Bell', 'Freeze all enemies for 5 seconds. 30 s cooldown.', 2,
    dot('#afeaff',32,9,6),dot('#9c8deb',32,53,7),
    path('#4d69b1','M6 48Q15 41 14 27 14 12 32 10 50 12 50 27 49 41 58 48l-3 4H9Z'),
    path('#b6eefa','M6 47h52v6H6Z'),
    line('#d5ffff','M32 16v25M21 22l22 13M21 35l22-13M28 18l4 4 4-4M28 39l4-4 4 4',3),
    dot(white,32,29,4,edge,1.5)),
  item('Rift Offering', 'Sacrifice 25% of current HP to unleash a 2000% damage blast. 18 s cooldown.', 4,
    path('#604fbb','M5 16 23 28 32 4l8 23 19-12-9 22 10 7-17 5-11 11-12-11-16-5 10-7Z'),
    path('#75cbff','M3 31 19 34 32 46 45 34l16-3-16 16-13 7-13-7Z'),
    path('#ef4075','M32 7Q28 18 20 26 10 47 32 47q22 0 12-21Z'),
    path(white,'M32 20l3 10 8 3-8 3-3 8-3-8-8-3 8-3Z',edge,1.5)),
];
