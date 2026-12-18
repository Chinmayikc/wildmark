import * as T from 'three'

const {sin, cos, abs, max, min, hypot, floor, PI} = Math
const TAU = 2 * PI
const sat = n => max(0, min(n, 1))
const smooth = n => sat(n) ** 2 * (3 - 2 * sat(n))
const mix = (a,b,t) => a + (b-a)*t
const col = h => new T.Color(h)
const blend = (a,b,t) => col(a).lerp(col(b),sat(t))
export const lakeLevel = -1.43
export function ground(x,z) {
  const shore = z + 25 + 3*sin(.28*x+.6) - .009*x*x
  const valley = 0.22*sin(x*.41 + z*.2) + 0.19*sin(z*.54-.28*x) + .12*sin(.7*x+.15*z)
  const hill = max(0,hypot(x,z*.74)-12)
  const farBank=1.12+sin(x*.27)*.67+sin(x*.57)*.28+max(0,-z-67)*.125
  const slope=valley + .029*z + min(9,hill**1.22*(.066 + .04*cos(x*.22-z*.17)))
    - 4.6*smooth((7-shore)/11) + max(0,hypot(x,z)-46)*.07
  return mix(slope,farBank,smooth((-z-45)/17))
}
export function seeded(seed) {
  return () => ((seed = Math.imul(1664525,seed) + 1013904223 >>> 0) / 4294967296)
}
// Group static geometry in tiles so the GPU only receives visible parts of the reserve.
class Batch {
  constructor(size=0,inner=0){
    this.size=size
    this.inner=inner
    if(size)this.tiles=new Map()
    else{
      this.used=0
      this.pos=new Float32Array(1152)
      this.colors=new Float32Array(1152)
    }
  }
  tri(a,b,c,ca,cb=ca,cc=ca) {
    if(this.size){
      // Only the dense central meadow benefits from fine-grained culling.
      const central=this.inner && abs(a[0])<this.inner && abs(a[2])<this.inner
      const tileSize=central?this.size/3:this.size
      const key=floor(a[0]/tileSize)+floor(a[2]/tileSize)*256+(central?1000000:0)
      let tile=this.tiles.get(key)
      if(!tile)this.tiles.set(key,tile=new Batch())
      tile.tri(a,b,c,ca,cb,cc)
      return
    }
    const i=this.used
    if(i===this.pos.length){
      const p=new Float32Array(i*2),t=new Float32Array(i*2)
      p.set(this.pos);t.set(this.colors)
      this.pos=p;this.colors=t
    }
    const p=this.pos,t=this.colors
    p[i]=a[0];p[i+1]=a[1];p[i+2]=a[2]
    p[i+3]=b[0];p[i+4]=b[1];p[i+5]=b[2]
    p[i+6]=c[0];p[i+7]=c[1];p[i+8]=c[2]
    t[i]=ca.r;t[i+1]=ca.g;t[i+2]=ca.b
    t[i+3]=cb.r;t[i+4]=cb.g;t[i+5]=cb.b
    t[i+6]=cc.r;t[i+7]=cc.g;t[i+8]=cc.b
    this.used+=9
  }
  mesh(scene, material) {
    if(!material)material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
    if(this.size){
      const meshes=[]
      for(const tile of this.tiles.values())meshes.push(tile.mesh(scene,material))
      this.tiles.clear()
      return meshes
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(this.pos.slice(0,this.used),3))
    g.setAttribute('color',new T.BufferAttribute(this.colors.slice(0,this.used),3))
    const obj = new T.Mesh(g,material)
    obj.matrixAutoUpdate=false
    scene.add(obj)
    return obj
  }
}

function makeSky(scene,random) {
  const pixels = new Uint8Array(256*256)
  for(let i=0;i<pixels.length;i++) pixels[i]=random()*255
  const noise = new T.DataTexture(pixels,256,256,T.RedFormat)
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.minFilter=noise.magFilter=T.LinearFilter
  noise.needsUpdate=true
  const sky = new T.Mesh(new T.SphereGeometry(680,32,18),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{noiseMap:{value:noise}},
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform sampler2D noiseMap;
      float n(vec2 p) {return texture2D(noiseMap,p/256.).r;}
      void main(){
        vec3 rd=normalize(dir);
        vec3 sun=normalize(vec3(-.424,.287,-1.));
        float d=distance(rd,sun);
        float up=clamp(rd.y,0.,1.);
        vec3 c=mix(vec3(1.,.886,.673),vec3(.49,.772,.855),smoothstep(0.,.33,up));
        c=mix(c,vec3(.035,.326,.58),smoothstep(.18,.62,up));
        vec2 p=rd.xz/(up+.041)*2.;
        float cloud=n(p)*.55+n(p*2.5)*.24+n(p*5.4)*.13+n(p*14.)*.06+n(p*32.)*.02;
        vec3 cc=mix(vec3(.99,.928,.82),vec3(1.,.985,.928),smoothstep(.54,.71,cloud));
        c=mix(c,cc,.86*smoothstep(.525,.664,cloud)*smoothstep(0.,.21,up));
        c=mix(c,vec3(1.,.819,.462),.43*exp(-3.7*d));
        c+=vec3(.5,.30,.11)*exp(-d*9.)+vec3(.21,.23,.32)*exp(-d*19.);
        c=mix(c,vec3(1.,1.,.946),1.-smoothstep(.031,.032,d));
        gl_FragColor=vec4(c,1.);
      }`
  }))
  sky.renderOrder=50
  scene.add(sky)
  return sky
}

// Separate ridge lines with atmospheric color baked into the facets.
function mountains(scene,random) {
  const peak=(t,x,w,h)=>max(0,1-abs(t-x)/w)*h
  const ridges = new Batch()
  for(let k=0;k<3;k++) {
    const R=[355,215,124][k], N=[276,222,180][k]
    const layers = []
    for(let j=0;j<=N;j++) {
      const t=(j%N)*TAU/N - PI
      const r = .018*sin(t*21)+.009*cos(t*43)+.014*random()
      let h=.29+.08*sin(7*t)+.04*sin(15*t)
      if(abs(t)<1.06) h=.122+max(peak(t,.11,.31,.22),peak(t,.356,.22,.143),peak(t,-.125,.18,.088),peak(t,-.6,.228,.135),peak(t,.69,.222,.198))
      if(k===1)h=.065+.048*cos(t*9+1)+.188*smooth((abs(t)-.08)*1.54)+peak(t,.42,.27,.102)
      if(k===2)h=.016+.035*sin(t*10-.96)+.168*smooth((abs(t)-.03)*2.1)
      h+=r
      const pts=[]
      for(let l=0;l<=9;l++) {
        const a=t+.047*sin(17*t+l*.31)*l/9+(random()-.5)*.032
        const dist = R*(1.-.36*l/9+.044*sin(26*t+.16*l)+.046*(random()-.5))
        const y=R*(mix(h,-.065,l/9)+(l>0?(random()-.5)*.028:0))
        pts.push([sin(a)*dist,y,-cos(a)*dist])
      }
      layers.push(pts)
    }
    layers[N]=layers[0]
    function face(a,b,c) {
      const e1=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a))
      const e2=new T.Vector3().fromArray(c).sub(new T.Vector3().fromArray(a))
      const normal=e1.cross(e2).normalize()
      const height=(a[1]+b[1]+c[1])/(3*R)
      const lit=sat(-.97*normal.x+.46*normal.y-.16*normal.z+.08)
      const snow= k===0 && height>.218+random()*.033-.03*lit
      let tint = snow?blend(0xadd1dc,0xfff5da,lit*1.7) :
        blend([0x517593,0x416979,0x285763][k],[0xabbeba,0x82988c,0x637f6a][k],lit)
      const haze=sat(1-height*3.4)
      tint.lerp(col([0xffe5c2,0xbcd4cb,0x91bdb5][k]),haze*haze*[.97,.9,.8][k])
      const glow=sat(1-abs(a[0]/R+.4)*1.65)
      tint.lerp(col(0xffdda3),glow*glow*(.32-k*.083))
      ridges.tri(a,b,c,tint)
    }
    for(let i=0;i<N;i++)for(let l=0;l<9;l++){
      const a=layers[i][l],b=layers[i+1][l],c=layers[i][l+1],d=layers[i+1][l+1]
      face(a,b,c);face(c,b,d)
    }
  }
  ridges.mesh(scene,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false}))
}

function terrainShade() {
  const dim=1152, scale=dim/128, data=new Uint8Array(dim*dim)
  function mark(x,z,h,r,tree) {
    const end=tree?h*1.6:h*.85
    const x0=x*scale+dim/2,z0=z*scale+dim/2
    const x1=min(dim,x0+scale*(r+.43*end)),z1=min(dim,z0+scale*(r+end))
    for(let i=max(0,floor(z0-r*scale));i<z1;i++){
      for(let j=max(0,floor(x0-r*scale));j<x1;j++){
        const dx=(j-x0)/scale, dz=(i-z0)/scale, d=hypot(dx,dz)
        const t=dz/end
        const width=tree?r*(.95-.62*t)*(.93+.17*sin(t*42)):r
        let f=sat(1.2-d/r)
        if(t>=0 && t<1)f=max(f,sat((width-abs(dx-dz*.43))*6)*smooth((1-t)*8))
        data[i*dim+j]=max(data[i*dim+j],255*f)
      }
    }
  }
  return {mark,read:(x,z)=>data[floor((z+64)*scale)*dim+floor((x+64)*scale)]/255||0}
}
function woodland(scene,random,shade,obstacles) {
  const trees=new Batch(25)
  function pine(x,z,h,gold=false) {
    const y=ground(x,z)-.13, d=hypot(x,z)
    if(y<lakeLevel-.06)return
    const near=d<26, far=d>46
    const r=h*(.14+random()*.085)
    const trunk=h*(.013+random()*.009)
    if(!far){
      obstacles.push({x,z,r:trunk+.24,solid:trunk*.85,height:h})
      shade.mark(x,z,h,r*1.18,true)
    }
    const base=gold?blend(0x925021,0x9c762c,random()):blend(0x0d3630,0x163835,random())
    const top=gold?blend(0xff961e,0xffde55,random()):blend(0x236150,0x82973b,random()**2)
    const leafStart=h*(.13+random()*.23)
    const stretch=h-leafStart
    const sides=near?7:4
    for(let j=0;j<sides;j++) {
      const a=j*TAU/sides, b=(j+1)*TAU/sides
      const p=[x+trunk*sin(a),y-.2,z+trunk*cos(a)], q=[x+trunk*sin(b),y-.2,z+trunk*cos(b)]
      const tip=[x,y+h*.94,z]
      const c=blend(0x251e1c,0x724c30,sat(.15-.64*sin(a)-.42*cos(a)))
      trees.tri(p,q,tip,c)
    }
    const tiers=near?8:far?4:5
    for(let l=0;l<tiers;l++) {
      const t=l/tiers, w=(1-.77*t)*r*(.88+random()*.23)
      const bottom=y+leafStart+t*stretch*.88, apex=min(y+h,bottom+stretch*(.32+.15*random()))
      const count=near?18:far?5:8
      const start=random()*TAU
      const ring=[]
      for(let j=0;j<count;j++) {
        const a=j*TAU/count+start
        const radius=w*(j%2?.95+random()*.24:.62+random()*.26)
        ring.push([x+sin(a)*radius,bottom+(random()-.58)*w*.38-(j%2)*w*.19,z+cos(a)*radius])
      }
      const peak=[x+.1*w*(random()-.5),apex,z+.1*w*(random()-.5)]
      for(let j=0;j<count;j++) {
        const a=(j+.5)*TAU/count+start
        const light=sat(.28-.28*sin(a)-.31*cos(a)+.23*t)
        const tint=base.clone().lerp(top,light*light).multiplyScalar(.52+random()*.6)
        if(!gold && x<-3 && z<0)tint.lerp(col(0xc8ae52),sat(sin(a)*.3+.25*t-.34)*.54)
        const p=ring[j],q=ring[(j+1)%count]
        trees.tri(p,q,peak,tint,tint,tint.clone().multiplyScalar(1.54))
        if(near && j%2){
          const toe=[x+(p[0]-x)*1.25,p[1]-w*.16,z+(p[2]-z)*1.25]
          const mid=[mix(p[0],x,.48),mix(p[1],apex,.5),mix(p[2],z,.48)]
          trees.tri(toe,q,mid,tint.clone().multiplyScalar(1.45))
          trees.tri(toe,ring[j-1],mid,tint)
        }
      }
    }
  }
  // Open glade facing north. Tall trees on the wings frame the view across the lake.
  const placed=[
    [-6.1,-5.8,11],[-7.7,-8.8,7],[-7.3,-10.4,8.4],[-8.3,-14,5.5,true],[-10,-13,9.4],
    [-9.5,-18.4,6],[-7.9,-19,4.2],[-8.6,-22,3.5,true],[-12.8,-20,8.7],[-13,-27,6],
    [5.8,-5.9,10.6],[6.3,-9,7],[7.5,-10.6,10],[7.1,-12.2,6.1,true],[8.7,-14.8,8.5],
    [10.5,-17.2,6.6],[8.5,-19.4,5.2],[9.8,-22.4,7.5],[8.3,-24,3.8],[12,-23,8.7],
    [13.5,-27,6.2],[16.8,-28,7.7],[18.3,-32,6.9],[10.5,-26.8,4.4,true],
    [-3.8,3.5,8],[4.1,2.6,9.8],[6,6,5],[-7,4.6,7,true]
  ]
  placed.forEach(p=>pine(...p))
  for(let i=0;i<1320;i++) {
    const x=(random()-.5)*154,z=(random()-.5)*150
    if(hypot(x,z)<10 || (z<0 && z>-35 && abs(x)<max(10,-z*.57)))continue
    if(hypot(x,z)<44 && sin(x*.4)+cos(z*.33)+random()*.72 < .57) continue
    pine(x,z,3+random()**1.5*(z<-50?3:8),random()<.07)
  }
  for(let i=0;i<620;i++)pine(random()*113-56,-54-random()*22,1.6+random()*4.8)
  trees.mesh(scene)
}

function scatter(scene,random,shade,obstacles){
  const batch=new Batch(23)
  const ico=new T.IcosahedronGeometry(1,0).getAttribute('position')
  function stone(x,z,r,h,shrub=false){
    const y=ground(x,z)
    if(y<lakeLevel-.16) return
    const a=random()*TAU
    const base=shrub?blend(0x254422,0x425124,random()):blend(0x464746,0x736450,random())
    const high=shrub?blend(0x89a63c,0xe1ae27,random()):blend(0xb0aea0,0xe2cfad,random())
    if(!shrub && r>.36){
      shade.mark(x,z,h,r*1.35,false)
      if(h>.58)obstacles.push({x,z,r:r*.84,solid:r*.77,height:h*.89})
    }
    const pts = []
    for(let j=0;j<ico.count;j++){
      const dx=ico.getX(j),dy=ico.getY(j),dz=ico.getZ(j)
      pts.push([x+(dx*cos(a)+dz*sin(a)+dy*.22)*r,y+(dy+.13*dx-.11*dz)*h,z+(.8*dz*cos(a)-.8*dx*sin(a))*r])
      if(j%3===2) {
        const [p,q,t]=pts
        const height=((p[1]+q[1]+t[1])/3-y)/h
        const light=sat(height*.8+.23-.14*dx-.15*dz+random()*.16)
        batch.tri(p,q,t,base.clone().lerp(high,light**1.4))
        pts.length=0
      }
    }
  }
  for(const [x,z,r] of [[-4.4,-5.8,1.13],[-4.9,-7,.84],[-3.75,-5.2,.63],[-7.5,-14,1.34],[4.3,-6.5,1.16],[5.55,-6.4,1.32],[3.67,-5.9,.46],[7,-17,1.16],[-7,-21,1],[1,-23,.44],[3.4,-21,.63],[-2.7,-3.1,.48]]){
    stone(x,z,r,r*.79)
  }
  for(let i=0;i<390;i++) {
    const x=(random()-.5)*78,z=(random()-.5)*78
    if(z<3&&abs(x)<max(5,-z*.3)&&z>-18)continue
    const s=.12+random()**2*(abs(x)>9?1.8:.63)
    stone(x,z,s,s*(.48+random()*.69))
    for(let j=0;j<3;j++)stone(x+s*(random()-.5)*2.4,z+s*(random()-.5)*2,.22+random()*.36,.24+random()*.46,true)
  }
  for(let i=0;i<600;i++){
    const x=random()*26-13,z=random()*26-18,r=.025+random()**3*.135
    stone(x,z,r,r*.61)
  }
  batch.mesh(scene)
}
function trail(x,z) {
  return abs(x-(sin(z*.36-.34)*1.2+1.08+.22*z/5))
}
function meadow(scene,random,shade,compact,shadows,wind){
  const land=new Batch(24,24)
  function soil(x,z){
    const y=ground(x,z)
    const soil=blend(0x637430,0xd5ad4c,.47+.22*sin(.65*x+.5*z)+.22*cos(x*.24-.54*z)+random()*.11)
    const shadow=shade.read(x,z)
    soil.lerp(col(0xd8ad74),max(sat(1-(trail(x,z)-.38+random()*.25)*2),sat(1.5-(y-lakeLevel)*2)))
    soil.lerp(col(0x3c5130),shadow*.92)
    soil.multiplyScalar(.81+random()*.22)
    return {p:[x,y,z],c:soil}
  }
  const coords=[]
  for(let x=0;x<83;x+=x<12?.39:x<29?.77:1.9)coords.push(x)
  coords.unshift(...coords.slice(1).reverse().map(x=>-x))
  const grid=coords.map(z=>coords.map(x=>soil(x+(random()-.5)*.19,z+(random()-.5)*.19)))
  for(let j=1;j<grid.length;j++)for(let i=1;i<grid.length;i++){
    const a=grid[j-1][i-1],b=grid[j-1][i],c=grid[j][i-1],d=grid[j][i]
    land.tri(a.p,c.p,b.p,a.c,c.c,b.c)
    land.tri(c.p,d.p,b.p,c.c,d.c,b.c)
  }
  const shaded = waving=>{
    const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
    mat.onBeforeCompile=shader=>{
      shader.uniforms.shadeMap={value:shadows}
      shader.uniforms.wind=wind
      shader.vertexShader='uniform sampler2D shadeMap;uniform float wind;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`#include <begin_vertex>
          float sun=texture2D(shadeMap,position.xz/96.+.5).r;
          vColor.rgb*=mix(vec3(.22,.31,.38),vec3(1.),sun);
          ${waving?'if(gl_VertexID%3==2) transformed.x+=.017*sin(position.x*1.8+wind*1.9+position.z*.62);':''}
        `)
    }
    mat.customProgramCacheKey=()=>waving?'grass':'earth'
    return mat
  }
  land.mesh(scene,shaded(false))
  const grass=new Batch(9,9)
  const amount=compact?24700:40400
  for(let i=0;i<amount*1.18;i++){
    const side=i<amount*.36?12:i<amount*.73?34:77
    const x=(random()-.5)*side,z=(random()-.5)*side-(side===77?0:side*.235)
    const y=ground(x,z)
    if(y<lakeLevel+.14)continue
    const edge=sat((trail(x,z)-.3+random()*.16)*1.4)
    if(edge<random()*.83)continue
    const shadeFactor=shade.read(x,z)
    const lush=.52+.24*sin(x*1.52+z*.3)+.22*sin(z*2.05-x*.54)
    const h=(.09+random()*.21)*(.54+lush*1.15)*edge
    const broad=side===77?.084:.041
    const warm=sat(.34+random()*.7-.23*cos(z*1.8+x*.57)+.17*sin(x*1.5+.25*z))
    const root=blend(0x586720,0xaf6e1c,warm).lerp(col(0x203e25),shadeFactor)
    const tip=blend(0xa4b440,0xffdb67,warm).lerp(col(0x66813b),shadeFactor).multiplyScalar(.66+random()*.61)
    const n=side===12?5:3
    for(let j=0;j<n;j++){
      const a=random()*TAU
      const dx=x+random()*.2-.1,dz=z+random()*.18-.09
      const lean=random()*.19,w=broad*(.38+random()*.9)
      grass.tri([dx-w*cos(a),y-.04,dz+w*sin(a)],[dx+w*cos(a),y-.035,dz-w*sin(a)],
        [dx+lean*sin(a)+.04,y+h*(.66+random()*.68),dz+lean*cos(a)],root,root,tip)
    }
    if(random()<.026 && lush>.4 && h>.14) {
      const flw=blend(0xffeaca,0xff910e,sin(x*1.4+z*.67)*1.5+.19)
      const pos=y+h*1.3
      grass.tri([x-.014,y,z],[x+.014,y,z],[x+.035,pos,z],root)
      for(let j=0;j<5;j++){
        const a=TAU*j/5, b=a+1.06
        grass.tri([x+.035,pos,z],[x+.035+.05*sin(a),pos+.046,z+.05*cos(a)],[x+.035+.05*sin(b),pos+.028,z+.05*cos(b)],flw)
      }
    }
  }
  // Tufts were scattered in random order, so a prefix remains evenly distributed.
  // Select the visible fraction per tile without allocating another geometry.
  const patches=grass.mesh(scene,shaded(true))
  for(const {geometry} of patches)geometry.computeBoundingSphere()
  return (camera,density)=>{
    const zoom=Math.min(3,52/camera.fov)
    for(const {geometry} of patches){
      const {center,radius}=geometry.boundingSphere
      const distance=(center.distanceTo(camera.position)-radius)/zoom
      const coverage=density*(1-.81*smooth((distance-8)/17))
      geometry.setDrawRange(0,3*Math.floor(geometry.attributes.position.count*coverage/3))
    }
  }
}


function lake(scene){
  const water = new T.Mesh(new T.PlaneGeometry(124,100),new T.ShaderMaterial({
    uniforms:{uTime:{value:0}},
    vertexShader:`
      varying vec3 wp;
      void main() {
        wp=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:`
      uniform float uTime;
      varying vec3 wp;
      float hash(vec2 p) {return fract(sin(dot(p,vec2(13.6,46.7)))*5842.2);}
      void main(){
        vec3 d=normalize(wp-cameraPosition);
        vec2 p=wp.xz;
        float ripple=sin(p.x*2.+p.y*6.+sin(p.y)+uTime)+sin(p.y*1.39+uTime*.7);
        float sky=smoothstep(18.,65.,-p.y+ripple*2.);
        vec3 c=mix(vec3(.16,.606,.616),vec3(.63,.814,.82),sky);
        c+=.057*ripple;
        float sun=1.-smoothstep(.01,.34,abs(d.x+.39)+.062*ripple);
        c=mix(c,vec3(1.,.84,.54),.48*sun);
        float glitter=hash(floor(p*vec2(2.,10.)+sin(uTime+floor(p.y*10.))*.24));
        c+=vec3(.69,.63,.44)*step(.951,glitter)*sun;
        gl_FragColor=vec4(c,1.);
      }`
  }))
  water.rotation.x=-PI/2
  water.position.set(0,lakeLevel,-52)
  scene.add(water)
  return water
}
function birds(scene,random){
  const flock=[]
  const dark=new T.MeshBasicMaterial({color:0x1c3436,side:T.DoubleSide})
  for(let j=0;j<8;j++){
    const group=new T.Group()
    for(const sign of [-1,1]){
      const wing=new T.BufferGeometry()
      wing.setAttribute('position',new T.Float32BufferAttribute([0,0,.19,.5*sign,.2,.05,.93*sign,.1,.16,0,0,.19,0,.06,-.1,.5*sign,.2,.05],3))
      group.add(new T.Mesh(wing,dark))
    }
    const a=random()-.5
    group.position.set(a*13,12+abs(a)*5+random()*2,-53+random()*6)
    group.scale.setScalar(.51+random()*.24)
    scene.add(group)
    flock.push({group,x:group.position.x,y:group.position.y})
  }
  return t=>{
    flock.forEach(({group,x,y},j)=>{
      group.position.x=x+8*sin(t*.069-.54)
      group.position.y=y+.46*sin(j+t*.67)
      group.children[0].rotation.z=.4*sin(t*(3+j*.23)+j)
      group.children[1].rotation.z=-group.children[0].rotation.z
    })
  }
}
// Single-channel contact shadows. The sun direction is fixed, so only a change
// in ground position requires an upload. Bone animation does not move the patch.
function animalShadows(compact){
  const side=compact?384:480,scale=side/96
  const pixels=new Uint8Array(side*side).fill(255)
  const texture=new T.DataTexture(pixels,side,side,T.RedFormat)
  texture.minFilter=texture.magFilter=T.LinearFilter
  const previous=[]
  let last=-1
  function update(time,animals){
    if(time>=last&&time-last<.05)return
    let changed=time<last || animals.length!==previous.length
    last=time
    for(let i=0;i<animals.length;i++){
      const {x,z}=animals[i].root.position
      const key=Math.round(x*25)*4096+Math.round(z*25)
      if(previous[i]!==key)changed=true
      previous[i]=key
    }
    if(!changed)return
    pixels.fill(255)
    for(const {root,type} of animals){
      const size=(type==='hare'?.43:type==='stag'?1:.81)*scale
      const cx=side*.5+root.position.x*scale+.25*size
      const cy=side*.5+root.position.z*scale+.375*size
      const w=1.375*size,h=.875*size
      for(let y=max(0,floor(cy-h));y<=min(side-1,cy+h);y++){
        const v=(y+.5-cy)/h,mid=cx+.375*size*v
        for(let x=max(0,floor(mid-w));x<=min(side-1,mid+w);x++){
          const u=(x+.5-mid)/w
          const shade=10+245*smooth((u*u+v*v-.08)/.92)
          const i=y*side+x
          if(shade<pixels[i])pixels[i]=shade
        }
      }
    }
    texture.needsUpdate=true
  }
  return {texture,update}
}

export function buildWorld(scene,compact){
  const random=seeded(1733),shade=terrainShade(),obstacles=[]
  scene.background=col(0xb5dbde)
  scene.fog=new T.FogExp2(0x9ac1be,.0178)
  const sky=makeSky(scene,random)
  mountains(scene,random)
  woodland(scene,random,shade,obstacles)
  scatter(scene,random,shade,obstacles)
  const shadows=animalShadows(compact),wind={value:0}
  const detail=meadow(scene,random,shade,compact,shadows.texture,wind)
  const water=lake(scene)
  const animateBirds=birds(scene,random)
  scene.add(new T.HemisphereLight(0xfff5e6,0xffdaac,1.62))
  const key=new T.DirectionalLight(0xffebbb,2.24)
  key.position.set(-5,6,-4)
  scene.add(key)
  const fill=new T.DirectionalLight(0xfff3e8,1.05)
  fill.position.set(5,4,4)
  scene.add(fill)
  return {
    obstacles,
    dispose(){
      shadows.texture.dispose()
      sky.material.uniforms.noiseMap.value.dispose()
    },
    update(t,cam,animals=[],density=1){
      shadows.update(t,animals)
      detail(cam,density)
      wind.value=t
      water.material.uniforms.uTime.value=t
      sky.position.copy(cam.position)
      animateBirds(t)
    }
  }
}

