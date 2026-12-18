import * as THREE from 'three';

// Each animal is a single flat-shaded skin. All measurements are in metres,
// with the skeleton and cross sections authored in the same rest pose.
const tau = Math.PI * 2;
const sides = [-1, 1];
const fur = new THREE.MeshLambertMaterial({vertexColors: true, flatShading: true});
const black = 0x251a1b;
const cream = 0xffe2b1;
const boneWhite = 0xfff1ce;
const hoof = 0x342425;
const mix = THREE.MathUtils.lerp;

function sculptor() {
  const position = [], color = [], skinIndex = [], skinWeight = [], bones = [];
  const tint = new THREE.Color();
  let state = 12345;
  function joint(parent, x, y, z = 0) {
    const bone = new THREE.Bone();
    bone.pivot = new THREE.Vector3(x, y, z);
    bone.position.copy(bone.pivot);
    if (parent) {
      parent.add(bone);
      bone.position.sub(parent.pivot);
    }
    bone.slot = bones.push(bone) - 1;
    return bone;
  }

  function facet(bone, shade, a, b, c) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    tint.setHex(shade).multiplyScalar(.90 + state * 4.6e-11);
    for (const [x,y,z,w = 1] of [a,b,c]) {
      position.push(x,y,z);
      color.push(tint.r,tint.g,tint.b);
      skinIndex.push(bone.slot,bone.parent?.slot || 0,0,0);
      skinWeight.push(w,1-w,0,0);
    }
  }

  // Section format [x,y,z,depth,width,weight]. The optional weight blends
  // a ring into its parent joint, keeping the silhouette closed as it bends.
  function loft(bone, axis, rows, paint, count = 8) {
    let last;
    const u = new THREE.Vector3(), v = new THREE.Vector3(), dir = new THREE.Vector3();
    rows.forEach(([x,y,z,r,s = r,w], i) => {
      if (axis === 'x') {
        u.set(0,1,0); v.set(0,0,1);
      } else if (axis === 'down') {
        u.set(1,0,0); v.set(0,0,1);
      } else {
        const a = rows[i-1] || rows[i], b = rows[i+1] || rows[i];
        dir.set(b[0]-a[0], b[1]-a[1], b[2]-a[2]).normalize();
        u.set(-dir.y,dir.x,0).normalize();
        v.crossVectors(dir,u);
      }
      const ring = [];
      for (let j=0; j<count; j++) {
        const dy = r*Math.cos(tau*j/count), dz = s*Math.sin(tau*j/count);
        ring.push([x+dy*u.x+dz*v.x,y+dy*u.y+dz*v.y,z+dy*u.z+dz*v.z,w]);
      }
      if (last) {
        for (let j=0; j<count; j++) {
          const k = (j+1)%count;
          const shade = typeof paint === 'function' ? paint(i-1,Math.cos(tau*(j+.5)/count)) : paint;
          if (rows[i-1][3]) facet(bone,shade,last[j],last[k],ring[j]);
          if (r) facet(bone,shade,ring[j],last[k],ring[k]);
        }
      }
      last = ring;
    });
  }

  function oval(bone, x,y,z, rx,ry,rz, shade) {
    loft(bone,'x',[[x-rx,y,z,0],[x-rx*.52,y,z,ry*.84,rz*.84],
      [x+rx*.43,y,z,ry,rz],[x+rx,y,z,0]],shade,6);
  }

  function finish(height,radius) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
    geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skinIndex,4));
    geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(skinWeight,4));
    geometry.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geometry,fur);
    mesh.add(bones[0]);
    mesh.bind(new THREE.Skeleton(bones));
    mesh.castShadow = mesh.receiveShadow = true;
    // Covers the full reach of the antlers even during grazing.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,height/2,0),radius);
    return mesh;
  }
  return {joint,loft,oval,finish};
}

// A slanted eye socket follows the taper of the cheek. Build the iris and
// its catchlight in the same plane to keep them seated from every angle.
function eye(loft,head,s,x,y,z,width,height,slant,rim) {
  function layer(dx,dy,dz,rx,ry,rz,shade) {
    loft(head,'x',[[-1,0],[-.48,.86],[.45,1],[1,0]].map(([u,v])=>{
      const a = dx+u*rx;
      return [x+a,y+dy,s*(z+dz-slant*a),v*ry,v*rz];
    }),shade,8);
  }
  layer(0,0,-.36*height,width*1.56,height*1.46,height*.68,rim);
  layer(.039*width,0,.15*height,width,height,.53*height,black);
  layer(.32*width,.25*height,.64*height,.17*width,.25*height,.13*height,boneWhite);
}

function antlers({loft}, head, side) {
  const branch = (nodes, colors) => loft(head,'curve',
    nodes.map(([x,y,z,r]) => [x,y,side*z,r]), i => colors[i],6);
  const bark = 0x714537, oak = 0x92603c, honey = 0xba8251, tan = 0xe0b074;
  branch([[.89,1.93,.066,.042],[.91,2,.11,.046],[.858,2.114,.183,.038],
    [.748,2.227,.265,.033],[.609,2.30,.352,.029],[.506,2.416,.402,.023],
    [.432,2.54,.515,.015],[.404,2.643,.548,0]],[bark,bark,oak,honey,tan,tan,cream]);
  branch([[.89,2.016,.121,.032],[1.018,2.075,.162,.023],[1.09,2.166,.179,.015],
    [1.122,2.26,.191,0]],[oak,tan,cream]);
  branch([[.79,2.181,.234,.03],[.907,2.285,.23,.021],[.96,2.394,.226,.012],
    [.974,2.484,.204,0]],[honey,tan,cream]);
  branch([[.637,2.279,.333,.028],[.699,2.423,.324,.02],[.748,2.521,.318,.012],
    [.749,2.599,.308,0]],[honey,tan,cream]);
  branch([[.52,2.39,.397,.024],[.562,2.523,.417,.017],[.569,2.672,.416,0]],[tan,cream]);
  branch([[.51,2.4,.4,.021],[.391,2.443,.559,.015],[.332,2.526,.637,0]],[tan,cream]);
}

function deer(model, stag) {
  const {joint,loft,oval} = model;
  const body = joint(null,0,1.05);
  const neck = joint(body,.422,1.054);
  const head = joint(neck,.84,1.84);
  const tail = joint(body,-.755,1.223);
  const legs = [], ears = [];
  const back = stag ? 0x984520 : 0xac6033;
  const flank = stag ? 0xbd612a : 0xcd8044;
  const chest = stag ? 0x77361e : 0xad6337;
  const mane = stag ? 0x4c291e : 0x95502a;
  const fawn = 0xdb8945;
  const sand = 0xf5bb7b;

  loft(body,'x',[
    [-.857,1.1,0,0],[-.788,1.105,0,.18,.185],[-.63,1.074,0,.286,.265],
    [-.44,1.066,0,.277,.266],[-.235,1.075,0,.244,.229],
    [.036,1.036,0,.284,.265],[.292,1.037,0,.328,.277],
    [.436,1.056,0,.337,.265],[.576,1.056,0,.282,.227],
    [.681,1.096,0,.179,.136],[.717,1.118,0,0]
  ],(i,d) => {
    if (i<1 || (i===1 && d<.1)) return d>.79 ? back : cream;
    if (i>7) return chest;
    if (d<-.89) return sand;
    if (d<-.55) return fawn;
    if (d>.72) return back;
    return flank;
  },12);
  loft(tail,'curve',[[-.699,1.259,0,0],[-.775,1.238,0,.068,.07],
    [-.837,1.135,0,.048,.061],[-.841,1.012,0,0]],(i,d)=>d>.2?cream:back);

  // Dark ruff with irregular points along the brisket and a lighter throat.
  const m = stag ? 1 : .83;
  loft(neck,'curve',[
    [.292,1.017,0,0,0,0],[.407,1.133,0,.278,.245,.13],
    [.527,1.282,0,.284*m,.221*m,.74],[.615,1.432,0,.243*m,.186*m],
    [.702,1.62,0,.173*m,.139*m],[.773,1.776,0,.14,.114],[.872,1.865,0,.103,.106],
    [.928,1.877,0,0]
  ],(i,d) => {
    if (i>3 && d<-.64) return i===4 ? sand : cream;
    if (i<2 && d>.2) return back;
    if (d<-.2 || d>.85) return mane;
    return chest;
  },10);
  if (stag) {
    for (let i=0; i<3; i++) {
      const y = 1.17+i*.124, x = .678+i*.044;
      loft(neck,'down',[[x-.05,y+.164,0,0],[x,y+.06,0,.097,.12],
        [x+.064,y-.077,0,0]],mane,6);
    }
  }
  loft(head,'x',[
    [.711,1.856,0,0],[.774,1.848,0,.13,.114],[.862,1.841,0,.159,.143],
    [.968,1.813,0,.148,.128],[1.052,1.768,0,.119,.092],
    [1.16,1.696,0,.085,.081],[1.231,1.681,0,.059,.066],[1.253,1.683,0,0]
  ],(i,d) => {
    if (d<-.77) return cream;
    if (i>3 && d<.22) return sand;
    if (d>.75 || i<2) return chest;
    return d<-.1 ? fawn : back;
  },10);
  oval(head,1.219,1.706,0,.06,.049,.084,black);
  for (const s of sides) {
    oval(head,1.174,1.659,s*.057,.051,.006,.014,hoof);
    eye(loft,head,s,.977,1.846,.118,.041,.029,.39,sand);
    oval(head,.914,1.895,s*.111,.069,.023,.025,chest);
    const ear = joint(head,.811,1.907,s*.095);
    ears.push(ear);
    const l = stag ? 1 : 1.14;
    loft(ear,'curve',[[.83,1.887,s*.063,0],[.781,1.937,s*.152,.051,.069],
      [.714,1.99,s*.247*l,.055,.076],[.668,2.026,s*.31*l,.04,.057],
      [.621,2.07,s*.382*l,0]],(i,d)=>i===3?chest:(d<-.4?cream:flank));
    if (stag) antlers(model,head,s);

    for (const front of [false,true]) {
      const x = front ? .44 : -.565;
      const z = s*(front?.147:.16);
      const leg = joint(body,x,1.123,z);
      const knee = joint(leg,x+(front?-.002:-.128),.442,z);
      legs.push({leg,knee,front,s});
      const sections = front ? [
        [.382,1.317,.093,0,0,0],[.425,1.114,.132,.178,.149,.28],
        [.393,.909,.148,.148,.125,.77],[.353,.762,.151,.102,.084,1],
        [.411,.561,.151,.056,.053,1],[.438,.442,.151,.057,.047,1],
        [.448,.39,.151,0,0,1]
      ] : [
        [-.566,1.345,.095,0,0,0],[-.585,1.144,.121,.193,.166,.24],
        [-.562,.944,.152,.208,.147,.61],[-.507,.789,.161,.161,.115,1],
        [-.583,.631,.161,.094,.076,1],[-.691,.462,.161,.073,.049,1],
        [-.691,.39,.161,0,0,1]
      ];
      loft(leg,'down',sections.map(([a,b,c,r,w,t])=>[a,b,c*s,r,w,t]),
        (i,d)=> i===0 ? back : (i<3 ? flank : d<-.4 ? sand : back));
      const a = knee.pivot.x;
      loft(knee,'down',[
        [a,.509,z,0,0,0],[a,.44,z,.056,.05,.38],[a,.375,z,.041,.041],
        [a-.018,.168,z,.036,.034],[a-.018,.131,z,.046,.042],
        [a+.018,.061,z,.04,.04],[a+.025,.042,z,0]
      ],(i,d)=>i>3 || d>.2 ? chest : sand);
      loft(knee,'down',[[a+.008,.108,z,0],[a+.01,.085,z,.057,.049],
        [a+.044,.019,z,.085,.058],[a+.048,.004,z,.079,.056],[a+.05,.004,z,0]],hoof);
    }
  }
  return {body,neck,head,tail,legs,ears,mesh:model.finish(2.67,2.33)};
}

function boar(model) {
  const {joint,loft,oval} = model;
  const body = joint(null,0,.574);
  const head = joint(body,.381,.624);
  const tail = joint(body,-.575,.678);
  const legs = [], ears = [];
  const bristle = 0x68493a;
  const coal = 0x372a29;
  const walnut = 0x513932;
  const ash = 0x916c52;
  loft(body,'x',[
    [-.682,.539,0,0],[-.619,.565,0,.156,.162],[-.445,.558,0,.226,.237],
    [-.227,.55,0,.255,.258],[.022,.575,0,.303,.297],
    [.21,.614,0,.302,.299],[.367,.622,0,.245,.232],
    [.497,.593,0,.142,.17],[.565,.563,0,0]
  ],(i,d)=>d>.83 || d<-.53 ? coal : (i>4 ? walnut : bristle),10);
  for (let i=0;i<10;i++) {
    const x = -.236+.066*i;
    const y = .825+Math.sin(i*.282)*.122;
    loft(body,'down',[[x-.097,y,0,0],[x,y-.051,0,.086,.065],
      [x+.011,y-.178,0,0]],i%2 ? walnut : coal,5);
  }
  loft(tail,'curve',[[-.54,.685,0,0],[-.658,.667,0,.019],
    [-.69,.562,0,.017],[-.731,.462,0,.037],[-.773,.436,0,0]],coal,5);
  loft(head,'x',[
    [.254,.62,0,0],[.393,.603,0,.24,.225],[.512,.584,0,.206,.195],
    [.594,.538,0,.17,.153],[.696,.484,0,.149,.123],
    [.829,.426,0,.104,.105],[.896,.42,0,.071,.093],[.91,.421,0,0]
  ],(i,d)=>d<-.62 ? coal : i>3 || d<.1 ? bristle : walnut,10);
  oval(head,.897,.434,0,.058,.091,.115,0x483336);
  for (const s of sides) {
    oval(head,.933,.442,s*.042,.014,.026,.022,black);
    oval(head,.771,.391,s*.105,.109,.011,.018,black);
    eye(loft,head,s,.588,.614,.145,.033,.022,.52,ash);
    oval(head,.549,.655,s*.165,.067,.034,.028,walnut);
    loft(head,'curve',[[.754,.365,s*.082,.033],[.772,.38,s*.148,.035],
      [.793,.438,s*.198,.026],[.783,.505,s*.205,.015],[.748,.549,s*.199,0]],
      i=>i===0?0xc9a178:boneWhite,6);
    const ear = joint(head,.405,.746,s*.136);
    ears.push(ear);
    loft(ear,'curve',[[.409,.678,s*.104,0],[.421,.769,s*.151,.049,.094],
      [.423,.845,s*.202,.037,.078],[.461,.922,s*.246,0]],(i,d)=>d<-.45?ash:coal,7);
    for (const front of [false,true]) {
      const x = front ? .24 : -.43;
      const z = s*.145;
      const leg = joint(body,x,.57,z);
      const a = x+(front?-.012:-.026);
      const knee = joint(leg,a,.186,z);
      legs.push({leg,knee,front,s});
      loft(leg,'down',[
        [x,.749,z*.76,0,0,0],[x,.586,z,.17,front?.153:.124,.41],
        [x,.428,z,.148,.113,.7],[x+(front?-.025:.037),.281,z,.091,.077],
        [a,.187,z,.058,.047],[a,.128,z,0]
      ],(i,d)=>i>2||d<-.45?coal:front?walnut:bristle);
      loft(knee,'down',[[a,.238,z,0,0,0],[a,.174,z,.053,.047,.6],
        [a,.096,z,.042,.04],[a+.024,.06,z,.066,.054],[a+.039,.006,z,.069,.058],
        [a+.039,.001,z,0]],i=>i>1?black:coal,6);
    }
  }
  return {body,head,tail,legs,ears,mesh:model.finish(.96,1.24)};
}

function hare(model) {
  const {joint,loft,oval} = model;
  const body = joint(null,0,.21);
  const head = joint(body,.187,.31);
  const tail = joint(body,-.261,.18);
  const legs = [], ears = [];
  const coat = 0xaf7346;
  const furTip = 0x70442d;
  const cheek = 0xe9aa71;
  loft(body,'x',[
    [-.307,.165,0,0],[-.242,.185,0,.131,.104],[-.134,.206,0,.162,.134],
    [-.029,.213,0,.135,.119],[.102,.214,0,.106,.093],
    [.169,.261,0,.104,.093],[.222,.296,0,0]
  ],(i,d)=>d<-.54?cream:d>.8?furTip:coat,10);
  oval(tail,-.302,.207,0,.071,.062,.058,cream);
  loft(head,'x',[
    [.1,.338,0,0],[.167,.352,0,.091,.081],[.244,.355,0,.106,.092],
    [.321,.339,0,.078,.069],[.365,.32,0,.047,.044],[.386,.332,0,0]
  ],(i,d)=>d<-.48?cream:d<.14?cheek:coat,10);
  oval(head,.375,.334,0,.019,.013,.017,black);
  for (const s of sides) {
    eye(loft,head,s,.294,.371,.069,.026,.023,.405,cheek);
    const ear = joint(head,.186,.413,s*.035);
    ears.push(ear);
    loft(ear,'curve',[[.202,.377,s*.028,0],[.172,.47,s*.046,.02,.035],
      [.13,.573,s*.076,.027,.054],[.101,.642,s*.098,.022,.042],
      [.091,.686,s*.107,0]],(i,d)=>i===3?black:d<-.6?0xe9ae8c:coat,8);
    for (const front of [false,true]) {
      const x = front ? .122 : -.157;
      const z = s*(front?.049:.075);
      const leg = joint(body,x,.217,z);
      const a = x+(front?.018:-.04);
      const knee = joint(leg,a,.061,z);
      legs.push({leg,knee,front,s});
      loft(leg,'down',[[x,front?.285:.34,z*.78,0,0,0],
        [x,.206,z,front?.042:.118,front?.042:.071,.64],
        [x+.021,.133,z,front?.034:.122,front?.032:.065],
        [a,.054,z,front?.022:.067,.032],[a,.024,z,0]],(i,d)=>d>.15&&front?cream:coat);
      const toe = a+(front?.075:.17);
      loft(knee,'x',[[a-.048,.036,z,0],[a-.025,.033,z,.034,.032],
        [a+.015,.036,z,.036,.035],[toe-.034,.03,z,.03,.031],
        [toe,.024,z,.024,.023],[toe+.014,.02,z,0]],(i,d)=>i>2||d<-.25?cream:cheek);
    }
  }
  return {body,head,tail,legs,ears,mesh:model.finish(.69,.76)};
}

export function createAnimal(species, seed = 0) {
  const isBoar = species === 'boar', isHare = species === 'hare';
  const isStag = species === 'stag';
  const model = sculptor();
  const {mesh,body,head,neck,tail,ears,legs} =
    isBoar ? boar(model) : isHare ? hare(model) : deer(model,isStag);
  const root = new THREE.Group();
  root.name = mesh.name = species;
  root.add(mesh);
  if (species === 'doe') mesh.scale.set(.855,.832,.81);
  const phase = tau*(seed*.618033989%1);
  let previous = 0, step = phase, moving = 0, alarm = 0;
  let collapse = null;
  const impacts = [];
  const worldUp = new THREE.Vector3(0,1,0);
  const outward = new THREE.Vector3();
  const tangentUp = new THREE.Vector3();
  const tangentRight = new THREE.Vector3();
  const worldQuaternion = new THREE.Quaternion();
  const localQuaternion = new THREE.Quaternion();
  const impactBasis = new THREE.Matrix4();

  function disposeImpact(group) {
    group.removeFromParent();
    group.traverse(node => {
      node.geometry?.dispose();
      if (Array.isArray(node.material)) node.material.forEach(material => material.dispose());
      else node.material?.dispose();
    });
  }

  // The shot is a small bone child, so the projectile and stain follow the
  // exact animated part of the animal while it recoils and settles.
  function attachImpact(worldPoint, shotDirection, weaponType, bornAt = 0) {
    root.updateMatrixWorld(true);
    let bone = mesh.skeleton.bones[0], nearest = Infinity;
    for (const candidate of mesh.skeleton.bones) {
      const d = candidate.getWorldPosition(new THREE.Vector3()).distanceToSquared(worldPoint);
      if (d < nearest) { nearest = d; bone = candidate; }
    }

    const group = new THREE.Group();
    group.name = 'animal-impact';
    bone.add(group);
    group.position.copy(bone.worldToLocal(worldPoint.clone()));

    outward.copy(shotDirection).negate().normalize();
    tangentUp.copy(worldUp).addScaledVector(outward,-worldUp.dot(outward));
    if (tangentUp.lengthSq() < .001) tangentUp.set(0,0,1).addScaledVector(outward,-outward.z);
    tangentUp.normalize();
    tangentRight.crossVectors(tangentUp,outward).normalize();
    tangentUp.crossVectors(outward,tangentRight).normalize();
    impactBasis.makeBasis(tangentRight,tangentUp,outward);
    worldQuaternion.setFromRotationMatrix(impactBasis);
    bone.getWorldQuaternion(localQuaternion).invert();
    group.quaternion.copy(localQuaternion.multiply(worldQuaternion));

    const blood = new THREE.MeshBasicMaterial({
      color: 0x7d1018, side: THREE.DoubleSide, transparent: true,
      opacity: .93, depthWrite: false, polygonOffset: true,
      polygonOffsetFactor: -1, polygonOffsetUnits: -2
    });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(.028,8),blood);
    pool.position.z = .004;
    group.add(pool);
    const stain = new THREE.Shape();
    stain.moveTo(-.022,.014);
    stain.bezierCurveTo(-.047,-.012,-.033,-.077,0,-.13);
    stain.bezierCurveTo(.034,-.078,.047,-.014,.022,.014);
    stain.bezierCurveTo(.011,.026,-.011,.026,-.022,.014);
    const smear = new THREE.Mesh(new THREE.ShapeGeometry(stain),blood);
    smear.position.z = .006;
    group.add(smear);

    if (weaponType === 'bow') {
      const shaftMaterial = new THREE.MeshStandardMaterial({color:0xd6b47c,roughness:.62});
      const pointMaterial = new THREE.MeshStandardMaterial({color:0xc9d1cf,metalness:.58,roughness:.3});
      const featherMaterial = new THREE.MeshStandardMaterial({color:0xb84539,roughness:.58});
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,.32,5),shaftMaterial);
      shaft.rotation.x = Math.PI/2;
      shaft.position.z = .115;
      shaft.castShadow = true;
      group.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.016,.058,5),pointMaterial);
      tip.rotation.x = -Math.PI/2;
      tip.position.z = -.036;
      tip.castShadow = true;
      group.add(tip);
      for (let i=0;i<3;i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(.008,.042,.022),featherMaterial);
        fin.position.set(0,0,.238);
        fin.rotation.z = i*Math.PI/3;
        group.add(fin);
      }
    } else {
      const jacket = new THREE.MeshStandardMaterial({color:0xd29a45,metalness:.42,roughness:.4});
      const nose = new THREE.MeshStandardMaterial({color:0xc4c8c4,metalness:.7,roughness:.25});
      const casing = new THREE.Mesh(new THREE.CylinderGeometry(.016,.016,.14,6),jacket);
      casing.rotation.x = Math.PI/2;
      casing.position.z = .09;
      casing.castShadow = true;
      group.add(casing);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.012,.044,6),nose);
      tip.rotation.x = -Math.PI/2;
      tip.position.z = .018;
      tip.castShadow = true;
      group.add(tip);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(.017,.017,.018,6),nose);
      base.rotation.x = Math.PI/2;
      base.position.z = .163;
      group.add(base);
    }

    const dripGeometry = new THREE.SphereGeometry(.012,6,5);
    const drips = [];
    for (let i=0;i<3;i++) {
      const dripMaterial = new THREE.MeshBasicMaterial({color:0x8f111b,transparent:true,opacity:.9,depthWrite:false});
      const drop = new THREE.Mesh(dripGeometry,dripMaterial);
      drop.position.set((i-1)*.019,-.026-i*.012,.013);
      drop.visible = false;
      group.add(drop);
      drips.push(drop);
    }
    impacts.push({group,bornAt,drips});
  }

  function updateImpacts(time) {
    for (const impact of impacts) {
      for (let i=0;i<impact.drips.length;i++) {
        const drop = impact.drips[i];
        const age = time-impact.bornAt-i*.17;
        drop.visible = age >= 0 && age < .82;
        if (!drop.visible) continue;
        const progress = age/.82;
        drop.position.y = -.026-i*.012-progress*.115;
        drop.scale.setScalar(1-progress*.58);
        drop.material.opacity = .9*(1-progress);
      }
    }
  }

  function clearImpacts() {
    for (const impact of impacts) disposeImpact(impact.group);
    impacts.length = 0;
  }
  function update(time, speed = 0, alert = 0) {
    if (collapse || time===0) {
      collapse = null;
      previous = moving = alarm = 0;
      step = phase;
      body.position.copy(body.pivot);
      for (const bone of mesh.skeleton.bones) bone.rotation.set(0,0,0);
    }
    const dt = Math.min(.1,Math.max(0,time-previous));
    previous = time;
    const t = time + phase;
    const run = THREE.MathUtils.smoothstep(speed,1.8,5);
    moving = THREE.MathUtils.damp(moving,Math.min(speed*2,1),13,dt);
    alarm = THREE.MathUtils.damp(alarm,alert,9,dt);
    const calm = (1-moving)*(1-alarm);
    const rate = isHare ? 3.1 : isBoar ? 1.61 : 1;
    step += tau*rate*Math.min(speed/(1.49+run*1.55),2.75)*dt;
    const stride = Math.sin(step), landing = Math.sin(step*2);
    const nod = Math.sin(t*1.62);
    const listen = THREE.MathUtils.smoothstep(Math.sin(t*.86),.24,.93);
    const flick = Math.pow(Math.max(0,Math.sin(t*3.1)),18);
    const rest = Math.sin(t*2.9);
    const hop = isHare ? Math.max(0,stride)*.136 : .026*landing+.04*run*stride;
    body.position.y = body.pivot.y + moving*hop/rate + rest*.003*calm/rate;
    body.rotation.z = moving*run*.066*Math.cos(step) + .006*rest*calm;
    tail.rotation.z = -.15*moving+.17*flick;
    tail.rotation.y = .25*Math.sin(t*3)+flick*.42;
    for (let i=0; i<2; i++) {
      const twitch = Math.pow(Math.max(0,Math.sin(t*3.42+i)),18);
      ears[i].rotation.x = (i===0?1:-1)*(.24*twitch+.045*nod-.11*alarm);
      ears[i].rotation.z = (isHare?.96:.34)*moving+.08*nod-.127*alarm;
    }
    if (neck) {
      // Counter-rotate the skull when the neck dips so the muzzle reaches
      // the grass, with the antler beam still curving up above the crown.
      const feedWave = isStag ? Math.sin(.243*t-1.71) : Math.sin(.347*time+phase-1.67);
      const feed = calm*THREE.MathUtils.smoothstep(feedWave,.736,.969);
      neck.rotation.z = .028*nod-.236*moving+.082*alarm-1.962*feed;
      head.rotation.z = .047*Math.sin(t*1.09)+1.52*feed+.128*moving+.034*alarm;
      head.rotation.y = (1-feed)*(-.64+.096*Math.sin(.78*t)+.30*listen)*calm
        -.10*moving-.72*alarm*(1-moving);
    } else {
      head.rotation.z = isHare ? .12*nod+.22*alarm-.13*moving :
        -.21*calm+.184*Math.sin(t*1.94)*calm+.029*rest+.28*alarm;
      head.rotation.y = (-.21+.24*nod)*calm-.37*alarm;
    }
    for (const {leg,knee,front,s} of legs) {
      const walkOffset = (front?0:Math.PI) + (s>0 ? 0 : Math.PI);
      const runOffset = (front?.26:2.73) + s*.41;
      const angle = step+(isHare?(front?0:Math.PI):mix(walkOffset,runOffset,run));
      const lift = Math.max(0,Math.cos(angle));
      const stretch = front ? -1 : 1;
      const swing = (isHare?.61:.345+.227*run)*Math.sin(angle);
      const flex = stretch*(.50+.62*run)*lift;
      const stance = isBoar ? -.074 : front || isHare ? stretch*.081 : .161;
      leg.rotation.z = (s*stance)*(1-moving)+(swing-.42*flex)*moving;
      knee.rotation.z = moving*flex;
    }
  }

  // Start from the actual stride, including any grazing or head turn. Only
  // bones move, so the caller's placement, heading and mesh scale stay intact.
  function fall(seconds) {
    if (!collapse) {
      collapse = {
        startY: body.position.y,
        pose: mesh.skeleton.bones.map(b => b.rotation.clone()),
        settled: false
      };
    }
    if (collapse.settled) return;
    const t = Math.max(0,seconds)/(isHare ? .36 : isBoar ? .51 : .66);
    const smooth = (from,to) => THREE.MathUtils.smoothstep(t,from,to);
    const bend = (bone,x,y,z,f) => {
      const start = collapse.pose[bone.slot];
      bone.rotation.set(mix(start.x,x,f),mix(start.y,y,f),mix(start.z,z,f));
    };
    const side = Math.cos(phase)<0 ? 1 : -1;
    const height = isHare ? .135 : isBoar ? .289 : .277;
    const roll = isHare ? 1.38 : isBoar ? 1.36 : 1.46;
    const drop = smooth(.144,.7);
    const lean = smooth(.08,.77);
    const settle = smooth(.71,.83)*(1-smooth(.83,1));
    const pitch = (neck ? -.106 : -.072)*smooth(.02,.35)*(1-smooth(.35,.72));
    body.position.y = mix(collapse.startY,height,drop)+height*.104*settle;
    body.position.z = side*height*1.14*lean;
    bend(body,side*(roll*lean+.048*settle),0,pitch,smooth(0,.12));
    bend(tail,0,.21*side,.42,drop);

    // Forelegs give way first. Hocks and knees bend in opposite directions.
    for (const {leg,knee,front,s} of legs) {
      const upper = s!==side;
      const fold = front ? smooth(.01,.45) : smooth(.12,.57);
      const reach = upper ? .78 : 1;
      const swing = front ? 1.11 : -.64;
      bend(leg,upper ? -.34*side*lean : 0,0,swing*reach,fold);
      bend(knee,0,0,isHare ? (front ? -.89 : .76) : (front ? -2.12 : 1.95)*reach,fold);
    }
    const grazing = neck && collapse.pose[neck.slot].z < -1.25;
    const sink = grazing ? smooth(.015,.62) : smooth(.1,.85);
    if (neck) {
      bend(neck,0,-.135*side,-.96,sink);
      bend(head,-side*(isStag ? .95 : .42),-.1*side,.69,sink);
    } else {
      bend(head,0,(isHare ? -.24 : -.1)*side,isHare ? -.4 : -.17,sink);
    }
    for (const ear of ears) bend(ear,neck ? -.63*side : 0,0,isHare ? 1.06 : .19,smooth(.12,.86));
    collapse.settled = t>=1;
  }
  update(0);
  return {root,update,fall,attachImpact,updateImpacts,clearImpacts};
}
