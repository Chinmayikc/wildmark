import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const Y = new THREE.Vector3(0, 1, 0);
const vector = p => new THREE.Vector3(...p);
const ink = 0x111820, steel = 0x354452, edge = 0x67747c, dark = 0x212d38;
const brass = 0xd49242, gold = 0xffcf76, walnut = 0xa04a22;
const metal = new THREE.MeshPhongMaterial({vertexColors: true, shininess: 34, specular: 0x535b66});
const matte = new THREE.MeshLambertMaterial({vertexColors: true});

// Bake the small details together so each rigid part takes just a few draw calls.
class Parts {
  constructor() { this.batches = new Map(); }
  add(geometry, color, material = metal) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    if (!g.attributes.color) {
      const colors = new Float32Array(g.attributes.position.count * 3);
      const tint = new THREE.Color(color);
      for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (!this.batches.has(material)) this.batches.set(material, []);
    this.batches.get(material).push(g);
  }
  finish(parent) {
    for (const [material, pieces] of this.batches) {
      const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
      parent.add(mesh);
    }
    this.batches.clear();
  }
  block(p, size, color, rotation = [0, 0, 0], mat) {
    const g = new THREE.BoxGeometry(...size);
    g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)));
    this.add(g.translate(...p), color, mat);
  }
  tube(a, b, radius, color, end = radius, n = 16, mat) {
    const axis = vector(b).sub(vector(a));
    const g = new THREE.CylinderGeometry(end, radius, axis.length(), n).toNonIndexed();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, axis.normalize()));
    g.translate(...vector(a).lerp(vector(b), .5).toArray());
    g.computeVertexNormals();
    this.add(g, color, mat);
  }
  // A swept elliptical section, with optional contrasting facets along the grain.
  loft(path, color, n = 12, mat = matte, grain = 0) {
    const vertices = [], colors = [], base = new THREE.Color(color);
    const rings = path.map((p, i) => {
      const tangent = vector(path[Math.min(path.length-1, i+1)])
        .sub(vector(path[Math.max(0, i-1)])).normalize();
      const up = tangent.clone().cross(new THREE.Vector3(1, 0, 0)).normalize();
      const right = up.clone().cross(tangent);
      return Array.from({ length: n }, (_, j) => {
        const t = TAU * j / n;
        return vector(p).addScaledVector(right, Math.cos(t) * p[3])
          .addScaledVector(up, Math.sin(t) * (p[4] ?? p[3]));
      });
    });
    const triangle = (a, b, c, shade) => {
      for (const p of [a, b, c]) {
        vertices.push(p.x, p.y, p.z);
        colors.push(base.r * shade, base.g * shade, base.b * shade);
      }
    };
    for (let j = 0; j < n; j++) {
      const k = (j+1) % n;
      const shade = 1 + Math.sin(j*4.6) * grain;
      for (let i = 1; i < rings.length; i++) {
        const r = rings[i-1], s = rings[i];
        triangle(r[j], r[k], s[k], shade);
        triangle(r[j], s[k], s[j], shade);
      }
      triangle(vector(path[0]), rings[0][k], rings[0][j], .75);
      triangle(vector(path.at(-1)), rings.at(-1)[j], rings.at(-1)[k], .75);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    this.add(g, color, mat);
  }
}

// A blue-coated eyepiece reflecting the sky, ridgeline and tree line.
function eyepiece() {
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = 2 * i / size - 1, y = 2 * j / size - 1;
      const r = Math.hypot(x, y);
      const ridge = .05 + .1*Math.sin(x*5) + .055*Math.sin(15*x) - .3*x*x;
      const trees = -.1 + .045*Math.sin(54*x) + .09*Math.cos(17*x) + .05*Math.sin(x*98);
      const edgeLight = Math.max(0, 1 - 1.6 * Math.pow(r, 7));
      const sky = Math.max(.06, .9 - 1.1*y - .22*x);
      const l = (y > ridge ? sky : y > trees ? .2 : .04) * edgeLight;
      const glint = Math.max(0, 1 - 16 * Math.abs(r-.78)) * Math.max(0, -x+y-1.02) * 8;
      const flare = Math.max(0, 1 - 3.2*Math.hypot(x+.45, y-.59));
      const k = glint*.7 + flare*flare*1.5 + .2*Math.max(0, .9-r);
      const at = 4 * (j*size+i);
      data[at] = Math.min(255, 4 + 33*l + 134*k);
      data[at+1] = Math.min(255, 10 + 106*l + 164*k);
      data[at+2] = Math.min(255, 20 + 142*l + 189*k);
      data[at+3] = 255;
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.Mesh(new THREE.CircleGeometry(.0295, 32),
    new THREE.MeshBasicMaterial({map, toneMapped: false}));
}

function addScope(p, parent) {
  const y = .088;
  const tube = (z, end, r, color, r2 = r) =>
    p.tube([0,y,z], [0,y,end], r, color, r2, 24);
  // Flared objective, central body and ocular housing.
  tube(-.4,-.395,.04,edge,.043);
  tube(-.395,-.338,.043,dark);
  tube(-.386,-.38,.0436,brass);
  tube(-.348,-.339,.044,ink);
  tube(-.338,-.282,.043,steel,.024);
  tube(-.282,-.126,.024,dark);
  for (const z of [-.259,-.143]) {
    p.block([0,.044,z],[.042,.055,.031],dark);
    tube(z-.013,z+.013,.029,steel);
    tube(z-.011,z+.011,.0293,ink);
    p.block([0,y,z],[.078,.014,.024],steel);
    for (const side of [-1,1]) {
      p.tube([side*.034,y+.006,z],[side*.034,y+.009,z],.004,edge,.004,6);
    }
  }
  tube(-.224,-.174,.031,steel);
  // Windage and elevation dials with knurling and index marks.
  for (const axis of [[0,1],[-1,0],[1,0]]) {
    const point = h => [axis[0]*h,y+axis[1]*h,-.199];
    p.tube(point(.019),point(.041),.021,dark);
    p.tube(point(.035),point(.038),.022,brass);
    p.tube(point(.04),point(.056),.023,ink);
    p.tube(point(.056),point(.058),.023,steel,.021);
    for (let j = 0; j < 20; j++) {
      const t = j*TAU/20;
      const rib = h => point(h).map((v,i) => v + .023 * [axis[1]*Math.sin(t),axis[0]*Math.sin(t),Math.cos(t)][i]);
      p.tube(rib(.044),rib(.055),.0016,j===0 ? gold : steel,.0016,4);
    }
  }
  tube(-.126,-.102,.024,steel,.034);
  tube(-.102,-.078,.035,ink);
  for (let j = 0; j < 32; j++) {
    const x = .035*Math.cos(j*TAU/32), h = y+.035*Math.sin(j*TAU/32);
    p.tube([x,h,-.1],[x,h,-.08],.0016,steel,.0016,5);
  }
  tube(-.078,-.072,.036,brass);
  tube(-.072,-.025,.0355,dark,.038);
  tube(-.025,-.021,.039,edge);
  tube(-.021,-.004,.04,ink);
  tube(-.004,0,.04,dark,.037);
  tube(0,.0005,.034,edge);
  tube(.0005,.001,.0325,ink);
  const lens = eyepiece();
  lens.position.set(0,y,.0011);
  parent.add(lens);
}

function supportHand(p, bow) {
  const glove = 0x503528, hide = 0x79513a, skin = 0xd68655;
  p.loft([
    [-.31,-.28,.3,.102],[-.215,-.21,.216,.095],[-.15,-.164,.165,.075],
    [-.137,-.157,.154,.082],[-.109,-.13,.127,.065],[-.106,-.128,.122,.075],
    [-.089,-.113,.1,.064],[-.087,-.111,.093,.057]
  ],0x475638,12,matte,.15);
  p.tube([-.09,-.115,.101],[-.075,-.097,.082],.061,0x293124,.057,12,matte);
  p.tube([-.075,-.097,.083],[-.056,-.076,.055],.056,glove,.052,12,matte);
  p.tube([-.074,-.096,.082],[-.067,-.088,.071],.057,ink,.056,12,matte);
  p.loft([
    [-.056,-.074,.062,.05],[-.04,-.056,.03,.05,.06],
    [-.029,-.048,-.013,.045,.055],[-.016,-.043,-.052,.034,.044]
  ],glove);
  // Leather knuckle panels, wrist buckle and exposed fingertips.
  p.loft([[-.09,-.06,.034,.011,.024],[-.081,-.049,.009,.013,.033],
    [-.07,-.046,-.031,.01,.025]],hide,8);
  p.block([-.098,-.047,.093],[.031,.018,.008],brass,[-1.24,-.52,-.51]);
  p.block([-.1,-.044,.094],[.023,.011,.005],ink,[-1.24,-.52,-.51],matte);
  if (bow) {
    for (let j=0;j<4;j++) {
      const y = .008 - j*.025;
      p.loft([[-.044,y,-.01,.016],[-.027,y,-.039,.016],[.012,y,-.037,.014]],hide,8);
      p.loft([[.012,y,-.037,.013],[.035,y,-.02,.012],[.036,y,.005,.009]],skin,8);
    }
    p.loft([[-.064,-.023,.026,.02],[-.026,-.008,.04,.018],[-.011,0,.04,.016]],hide,8);
    p.loft([[-.011,0,.04,.016],[.014,.012,.038,.015],[.032,.017,.024,.01]],skin,8);
  } else {
    for (let j=0;j<4;j++) {
      const z = -.047+j*.027;
      p.loft([[-.023,-.051,z,.016],[.016,-.053,z,.016],[.041,-.046,z,.013]],hide,8);
      p.loft([[.04,-.045,z,.013],[.052,-.029,z,.013],[.05,-.014,z,.01]],skin,8);
    }
    p.loft([[-.065,-.051,.03,.025],[-.061,-.022,.001,.021],[-.058,-.003,-.027,.018]],hide,8);
    p.loft([[-.058,-.003,-.027,.017],[-.057,.002,-.045,.016],
      [-.055,.007,-.079,.015],[-.054,.005,-.089,.009]],skin,8);
  }
}

function gun(parent, shotgun) {
  const p = new Parts(), action = new THREE.Group(), hand = new THREE.Group();
  parent.add(action, hand);
  hand.position.set(0,-.014,shotgun ? -.431 : -.407);
  const glove = new Parts();
  supportHand(glove, false);
  glove.finish(hand);
  const barrel = new Parts();
  const front = shotgun ? action : parent;
  // The forward wooden grip tapers into a dark metal nose cap.
  barrel.loft([
    [0,-.022,-.568,.027,.027],[0,-.022,-.55,.039,.035],
    [0,-.023,-.45,.043,.039],[0,-.026,-.274,.045,.042],
    [0,-.026,-.24,.041,.039]
  ],walnut,20,matte,.31);
  barrel.loft([[0,-.022,-.582,.028,.029],[0,-.022,-.558,.037,.034]],dark,16,metal);
  barrel.loft([[0,-.022,-.559,.038,.035],[0,-.022,-.553,.039,.035]],brass,16,metal);
  for (const x of shotgun ? [-.023,.023] : [0]) {
    const r = shotgun ? .023 : .018;
    const length = shotgun ? .948 : .847;
    barrel.tube([x,0,-length],[x,0,-.197],r,steel,r+.005);
    barrel.tube([x,0,-length-.004],[x,0,-length+.028],r+.002,dark);
    barrel.tube([x,0,-length+.028],[x,0,-length+.036],r+.002,brass);
    barrel.tube([x,0,-.3],[x,0,-.238],r+.006,dark);
    barrel.tube([x,0,-.259],[x,0,-.253],r+.007,edge);
  }
  if (shotgun) {
    barrel.block([0,.019,-.58],[.013,.012,.711],ink);
    barrel.block([0,.029,-.91],[.007,.012,.023],gold);
    for (let i=0; i<14; i++) barrel.block([0,.025,-.28-i*.045],[.016,.002,.006],steel);
    barrel.block([0,.014,-.138],[.089,.025,.19],dark);
    barrel.block([0,.024,-.138],[.079,.008,.19],steel);
    barrel.block([0,.029,-.145],[.012,.004,.176],dark);
    barrel.block([0,.031,-.147],[.003,.001,.154],brass);
    for (const z of [-.217,-.208,-.091]) {
      barrel.block([0,.028,z],[.079,.002,.005],ink);
    }
    for (const side of [-1,1]) {
      const x = side*.024;
      barrel.tube([x,0,-.232],[x,0,-.04],.025,dark);
      barrel.tube([x,0,-.042],[x,0,-.037],.022,brass);
      barrel.tube([x,0,-.037],[x,0,-.036],.018,gold);
      barrel.tube([x,0,-.036],[x,0,-.035],.009,ink);
      barrel.tube([x,0,-.035],[x,0,-.034],.007,edge);
      barrel.tube([x,.027,-.126],[x,.031,-.126],.007,brass);
      barrel.block([x,.031,-.126],[.003,.001,.011],ink);
      p.block([side*.049,-.022,-.131],[.007,.036,.18],brass);
      p.block([side*.053,-.022,-.15],[.002,.024,.12],dark);
      p.tube([side*.054,-.021,-.185],[side*.056,-.021,-.185],.009,gold,.009,8);
      p.block([side*.031,.028,-.01],[.005,.006,.071],brass);
    }
    p.loft([[0,0,-.04,.057,.035],[0,0,.009,.055,.034],[0,0,.031,.05,.026]],steel,16,metal);
    p.loft([[0,0,.025,.053,.03],[0,0,.034,.051,.024]],brass,16,metal);
    p.loft([[0,.029,-.06,.014,.008],[0,.034,.015,.009,.008],
      [0,.032,.048,.016,.007]],ink,12,metal);
    for (let j=0; j<4; j++) p.block([0,.04,.025+j*.006],[.014,.002,.002],steel);
  } else {
    addScope(p, parent);
    p.tube([0,0,-.276],[0,0,.016],.036,dark);
    p.tube([0,0,-.023],[0,0,.012],.04,steel);
    p.block([0,.028,-.169],[.049,.018,.234],ink);
    p.block([-.032,.007,-.155],[.016,.028,.16],steel);
    p.block([-.041,.008,-.154],[.003,.017,.123],ink);
    p.tube([-.043,.008,-.214],[-.043,.008,-.095],.006,brass);
    p.block([-.043,.008,-.112],[.006,.013,.007],gold);
    const bolt = new Parts();
    bolt.tube([0,0,-.053],[0,0,.04],.03,edge);
    bolt.tube([0,0,.028],[0,0,.047],.031,dark,.023);
    bolt.tube([0,0,-.01],[.067,.01,0],.011,steel,.009);
    bolt.tube([.067,.01,0],[.097,-.022,.008],.009,steel,.011);
    bolt.tube([.083,-.007,.004],[.092,-.016,.007],.014,brass);
    bolt.loft([[.091,-.015,.007,.013],[.105,-.029,.011,.02],
      [.114,-.038,.013,.02],[.119,-.043,.014,.013]],ink,12,metal);
    bolt.finish(action);
  }
  barrel.finish(front);
  const h = shotgun ? -.032 : -.04;
  p.loft([[0,h,-.25,.044,.039],[0,h,-.192,.048,.044],
    [0,h,-.068,.051,.05],[0,h,.022,.053,.051],[0,h-.017,.114,.044,.041],
    [0,h-.026,.187,.057,.065],[0,h-.023,.345,.062,.075]
  ],shotgun ? 0x8c4328 : 0xb85826,24,matte,.28);
  p.loft([[0,h,-.247,.045,.041],[0,h,-.239,.046,.042]],brass,16,metal);
  for (const z of [-.208,-.071]) {
    p.tube([-.048,h+.005,z],[-.052,h+.005,z],.008,brass);
    p.tube([-.052,h+.005,z],[-.053,h+.005,z],.005,ink,.005,6);
  }
  p.finish(parent);
  return (_,open) => {
    if (shotgun) {
      action.rotation.x = -.31*open;
      action.position.y = .06*open;
      hand.position.y = -.014 - .07*open;
    } else {
      action.rotation.z = 1.1*open;
      action.position.z = .072*open*open;
    }
  };
}

function recurve(parent) {
  const p = new Parts();
  supportHand(p,true);
  p.tube([0,-.115,0],[0,.064,0],.025,walnut);
  for (let i=-9; i<5; i++) p.tube([0,i*.011,0],[0,i*.011+.009,0],.027,ink);
  const x = -.042, y = .075;
  p.tube([0,y-.01,0],[x,y-.01,0],.005,brass);
  const strings = [];
  for (const s of [1,-1]) {
    const limb = [
      [0,s*.061,0,.029,.032],[0,s*.12,-.006,.025,.043],
      [0,s*.187,-.042,.023,.046],[0,s*.235,-.057,.026,.033],
      [0,s*.32,-.065,.029,.016],[0,s*.42,-.042,.026,.014],
      [0,s*.533,.023,.021,.012],[0,s*.643,.066,.018,.011],
      [0,s*.717,.055,.014,.01],[0,s*.777,.025,.009,.008]
    ];
    p.loft(limb,0xad5825,12,matte,.23);
    p.loft(limb.slice(3).map(([a,b,c,w,d])=>[a,b,c+d*.75,w*.91,d*.43]),ink,8);
    for (let j=1; j<4; j++) {
      const h = .26+j*.016;
      p.tube([0,s*h,-.059],[0,s*(h+.011),-.06],.032,j===2 ? ink : brass);
    }
    p.tube([0,s*.118,-.006],[0,s*.13,-.014],.041,brass);
    p.tube([0,s*.728,.053],[0,s*.756,.037],.014,dark);
    p.tube([0,s*.748,.041],[0,s*.755,.037],.015,gold);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(.0019,.0019,1,6),
      new THREE.MeshLambertMaterial({color:0x28231d}));
    const anchor = new THREE.Vector3(0,s*.746,.042);
    parent.add(line);
    strings.push({line,anchor});
  }
  p.finish(parent);
  const arrow = new THREE.Group(), a = new Parts();
  a.tube([0,0,-.8],[0,0,0],.006,0xd1924e);
  for (const z of [-.786,-.774,-.196,-.18,-.042,-.026]) {
    a.tube([0,0,z],[0,0,z+.008],.007,dark);
  }
  a.tube([0,0,-.819],[0,0,-.793],.009,brass);
  a.tube([0,0,-.871],[0,0,-.817],0,steel,.023,3);
  for (let j=0; j<3; j++) {
    const t = j*TAU/3;
    const quill = (r,z) => [Math.cos(t)*r,Math.sin(t)*r,z];
    for (const [z1,z2,r1,r2,color] of [
      [-.168,-.117,.004,.013,0xf56b25],[-.117,-.093,.013,.016,0xffeacd],
      [-.093,-.051,.016,.018,0xe8571b],[-.051,-.038,.018,.002,0xffd398]
    ]) {
      const g = new THREE.BufferGeometry();
      const points = [quill(.004,z1),quill(.004,z2),quill(r2*1.55,z2),quill(r1*1.55,z1)];
      g.setFromPoints(points.map(vector));
      g.setIndex([0,1,2,2,3,0,2,1,0,0,3,2]);
      const feathers = g.toNonIndexed();
      feathers.computeVertexNormals();
      a.add(feathers,color,matte);
    }
  }
  a.finish(arrow);
  parent.add(arrow);
  return (progress,open,recoil) => {
    const released = progress > .01 && progress < .49 || recoil > .08;
    const draw = released ? 0 : progress < .49 ? 1 : THREE.MathUtils.smoothstep(progress,.57,.97);
    const nock = new THREE.Vector3(released ? 0 : x,y,.026+.412*draw);
    for (const {line,anchor} of strings) {
      const dir = nock.clone().sub(anchor);
      line.position.copy(anchor).lerp(nock,.5);
      line.scale.y = dir.length();
      line.quaternion.setFromUnitVectors(Y,dir.normalize());
    }
    arrow.visible = !released;
    arrow.position.set(x,y,nock.z);
  };
}

export function createWeapon(type) {
  const root = new THREE.Group(), model = new THREE.Group();
  root.add(model);
  const bow = type === 'bow', shotgun = type === 'shotgun';
  const animate = bow ? recurve(model) : gun(model, shotgun);
  const position = bow ? [.108,-.175,-.724] : shotgun ? [.143,-.137,-.372] : [.131,-.19,-.397];
  const rotation = bow ? [.077,.062,-.36] : shotgun ? [.031,.061,.036] : [.085,.062,.158];
  function update(time, movement = 0, recoil = 0, reload = 0) {
    const breathe = Math.sin(time * 1.85);
    const sway = movement * Math.sin(time * 7);
    const lift = Math.sin(reload*Math.PI);
    const open = THREE.MathUtils.smoothstep(reload,.1,.32) * (1-THREE.MathUtils.smoothstep(reload,.66,.87));
    model.position.set(position[0]+.0015*Math.cos(time*1.5)+.012*sway-.068*lift,
      position[1]+.0026*breathe+.007*movement*Math.sin(time*14)-.02*lift,
      position[2]+.043*recoil-.032*lift);
    model.rotation.set(rotation[0]+.002*breathe+.14*recoil-.092*lift,
      rotation[1]+.012*sway+.15*lift, rotation[2]+.024*sway-.051*recoil+.36*lift);
    animate(reload,open,recoil);
  }
  update(0);
  return {root,update};
}
