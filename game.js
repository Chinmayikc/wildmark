import * as T from 'three'
import {buildWorld,ground,seeded,lakeLevel} from './landscape.js'
import {createAnimal} from './wildlife.js'
import {createWeapon} from './weapons.js'
import {createSound} from './sound.js'

const {abs,cos,sin,atan2,min,max,hypot,exp}=Math
const {clamp,lerp,degToRad,radToDeg}=T.MathUtils

export const hunts=[
  {title:'Hunt deer',types:['stag','doe'],goal:3},
  {title:'Hunt boar',types:['boar'],goal:3},
  {title:'Hunt hares',types:['hare'],goal:4},
  {title:'Hunt stags',types:['stag'],goal:3},
]
const species={
  stag:{name:'Red stag',center:1.05,score:150},doe:{name:'Doe',center:.88,score:100},
  boar:{name:'Wild boar',center:.53,score:125},hare:{name:'Hare',center:.23,score:175}
}

export const weapons=[
  {type:'rifle',name:'Hunting Rifle',size:5,supply:30,zoom:3,range:85,delay:.68,reload:1.42},
  {type:'shotgun',name:'Shotgun',size:2,supply:18,zoom:1.6,range:24,delay:.36,reload:1.66},
  {type:'bow',name:'Recurve Bow',size:1,supply:20,zoom:2,range:40,delay:.18,reload:.8},
]

// React owns the interface and controls. Three.js owns simulation and drawing.
export function createGame(canvas,onView){
  const controller=new AbortController()
  const listen=(node,name,fn,options={})=>node.addEventListener(name,fn,{...options,signal:controller.signal})
  const random=seeded(2317)
  const coarse=matchMedia('(pointer:coarse)').matches
  const sound=createSound()
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.autoClear=false
  const camera=new T.PerspectiveCamera(52,innerWidth/innerHeight,.06,840)
  camera.rotation.order='YXZ'
  const viewmodel=new T.PerspectiveCamera(52,innerWidth/innerHeight,.01,10)
  const scene=new T.Scene(),hands=new T.Scene()
  const world=buildWorld(scene,coarse || innerWidth<800)
  // Populate only the cells an obstacle touches. Collision queries then inspect
  // a few nearby trunks and rocks, even when finding a route across the map.
  const cells=new Map()
  for(const o of world.obstacles){
    const r=o.r+.2
    for(let ix=Math.floor((o.x-r)/4);ix<=Math.floor((o.x+r)/4);ix++){
      for(let iz=Math.floor((o.z-r)/4);iz<=Math.floor((o.z+r)/4);iz++){
        const key=ix+iz*128
        if(!cells.has(key))cells.set(key,[])
        cells.get(key).push(o)
      }
    }
  }
  hands.add(new T.HemisphereLight(0xffffff,0xffdec0,1.8))
  const light=new T.DirectionalLight(0xfff5dc,2)
  light.position.set(-5,6,2)
  hands.add(light)

  const arsenal=weapons.map(w=>({...w,model:createWeapon(w.type)}))
  for(const w of arsenal)hands.add(w.model.root)
  const animals=[]
  const keys=new Set()
  const stick={x:0,y:0}
  const ray=new T.Raycaster()
  const intersections=[]
  const aimPoint=new T.Vector2(),point=new T.Vector3()
  const cursor=new T.Vector2(.5,.5)
  const focusPoint=new T.Vector3()
  let tracking=null,chasing=null,target=null,waypoint=null
  let path=[],nextRoute=0,travelled=0,running=false
  let impact=null,notice=null,sequence=0,lastView={},animFrame
  let level=0,weapon=arsenal[0],kills=0,shots=0,score=0,collected=0,muted=false
  let yaw=0,pitch=-.045,zoomed=false,zoomer=1,baseFov=52,eyeHeight=1.94
  let time=0,engaged=false,walk=0,nextStep=0,stride=0
  let reloadLeft=0,wait=0,kick=0,autoReload=0,noticeUntil=0,finishAt=0
  let mode='playing',drag=null,last=performance.now(),hasStarted=false
  let best=0,graphics='auto'
  const profiles=['auto','smooth','high']
  let detail=0,elapsed=0,frames=0,fastWindows=0
  try{
    best=Number(localStorage.wildmarkBest)||0
    muted=localStorage.wildmarkMute==='yes'
    if(profiles.includes(localStorage.wildmarkGraphics))graphics=localStorage.wildmarkGraphics
  }catch{}
  function save(){
    try{
      localStorage.wildmarkBest=best
      localStorage.wildmarkMute=muted?'yes':'no'
      localStorage.wildmarkGraphics=graphics
    }catch{}
  }

  function publish(){
    const view={
      mode,level,score,best,kills,shots,collected,muted,engaged,zoomed,graphics,ready:hasStarted,
      heading:Math.round(radToDeg(yaw)*10)/10,waypoint,
      weapon:weapon.type,mag:weapon.mag,reserve:weapon.left,reloading:reloadLeft>0,
      x:Math.round(cursor.x*innerWidth),y:Math.round(cursor.y*innerHeight),
      target,impact,notice,chasing:!!chasing,running,travelled:Math.floor(travelled)
    }
    if(Object.keys(view).some(k=>view[k]!==lastView[k])){
      lastView=view
      onView(view)
    }
  }
  function updateResolution(){
    const cap=graphics==='high'?2450000:coarse?760000:1500000
    const pixelRatio=min(devicePixelRatio,coarse?1.65:1.6,Math.sqrt(cap/(innerWidth*innerHeight)))
    renderer.setDrawingBufferSize(innerWidth,innerHeight,pixelRatio*[1,.85,.7][detail])
    elapsed=frames=fastWindows=0
  }
  function adapt(dt){
    if(graphics!=='auto'||dt<=0||dt>.25)return
    frames++
    elapsed+=dt
    if(elapsed<1.2)return
    const fps=frames/elapsed
    frames=elapsed=0
    fastWindows=fps>=54?fastWindows+1:0
    // Drop promptly under sustained load, recover gradually to avoid flicker.
    if(fps<39&&detail<2){detail++;updateResolution()}
    else if(fastWindows>=4&&detail>0){detail--;updateResolution()}
  }
  function resize(){
    const ratio=innerWidth/innerHeight
    const wasPortrait=camera.aspect<1
    detail=graphics==='smooth'?2:0
    updateResolution()
    baseFov=52+clamp(1-ratio,0,.65)*20
    camera.aspect=viewmodel.aspect=ratio
    viewmodel.updateProjectionMatrix()
    const factor=clamp((1.3-ratio)/.85,0,1)
    for(const w of arsenal){
      const bow=w.type==='bow'
      w.model.root.position.set(lerp(bow?0:.014,bow?-.03:-.05,factor),
        lerp(bow?0:-.015,bow?-.02:-.06,factor),factor*(bow?-.12:-.18))
    }
    if(hasStarted){
      if(!engaged&&wasPortrait!==(ratio<1)){herd();tracking=animals[0]}
      draw()
    }
  }

  function objective(a){return hunts[level].types.includes(a.type)}
  function nearest(){
    let best=Infinity,selected=null
    for(const a of animals){
      if(!a.root.visible||a.fallen||!objective(a))continue
      const {x,z}=a.root.position
      const dx=x-camera.position.x,dz=z-camera.position.z
      const error=atan2(dx,-dz)-yaw
      const priority=hypot(dx,dz)+abs(atan2(sin(error),cos(error)))*5
      if(priority<best){best=priority;selected=a}
    }
    return selected
  }
  function guide(){
    const a=engaged&&!finishAt&&(chasing||nearest())
    if(!a){waypoint=null;return}
    const p=a.root.position
    const dir=atan2(p.x-camera.position.x,camera.position.z-p.z)-yaw
    waypoint=Math.round(clamp(50+radToDeg(atan2(sin(dir),cos(dir)))*.734,3,97)*10)/10
  }
  function notify(message,duration=1.45,points=0){
    notice={id:++sequence,message,points}
    noticeUntil=time+duration
  }
  function setAim(value){
    zoomed=value
    target=null
  }
  function engage(){engaged=true}
  function refreshWeapon(){
    for(const w of arsenal)w.model.root.visible=w===weapon
  }
  function equip(index){
    if(mode!=='playing'||finishAt||weapon===arsenal[index])return
    engage()
    reloadLeft=autoReload=kick=0

    setAim(false)
    weapon=arsenal[index]
    wait=.16
    sound.equip(weapon.type)
    refreshWeapon()
    if(!weapon.mag)reload()
  }
  function reload(){
    if(finishAt||mode!=='playing'||reloadLeft)return
    if(weapon.mag===weapon.size){notify(weapon.type==='bow'?'Arrow ready':'Fully loaded',.8);return}
    if(!weapon.left){notify('Out of ammo · Switch weapons');return}
    setAim(false)
    autoReload=0
    reloadLeft=weapon.reload

    sound.reload(weapon.type,weapon.reload)
  }
  function updateReload(dt){
    if(autoReload>0){
      autoReload=max(0,autoReload-dt)
      if(!autoReload)reload()
    }
    if(!reloadLeft)return
    reloadLeft=max(0,reloadLeft-dt)
    if(!reloadLeft){
      const rounds=min(weapon.size-weapon.mag,weapon.left)
      weapon.mag+=rounds
      weapon.left-=rounds

      refreshWeapon()
    }
  }

  function allowed(x,z,r=.05){
    if(hypot(x,z)>39||ground(x,z)<lakeLevel+.21)return false
    const nearby=cells.get(Math.floor(x/4)+Math.floor(z/4)*128)
    if(!nearby)return true
    for(const o of nearby){
      if((x-o.x)**2+(z-o.z)**2<(o.r+r)**2)return false
    }
    return true
  }
  function addAnimal(type,x,z,heading,index){
    let a=animals[index]
    if(!a||a.type!==type){
      if(a){
        a.clearImpacts?.()
        scene.remove(a.root)
        a.root.traverse(n=>{n.geometry?.dispose();n.skeleton?.dispose()})
      }
      a={...createAnimal(type,index*953+21),type}
      animals[index]=a
      scene.add(a.root)
    }
    a.clearImpacts()
    Object.assign(a,{heading,move:0,pace:0,alert:0,fallen:0,rest:6+random()*9,phase:random()*30})
    a.root.visible=true
    a.root.rotation.set(0,heading,0)
    a.root.position.set(x,ground(x,z),z)
    a.root.scale.setScalar(1)
    a.update(0,0,0)
  }
  function herd(){
    const narrow=clamp((1.24-camera.aspect)/.84,0,1)
    const primary=hunts[level].types[0],small=primary==='hare'
    const second=level===0?'doe':primary
    const nearX=lerp(-1.92,-1.03,narrow)
    const group=[
      [primary,nearX,small?-5.35:-8.1,-.12],
      [second,lerp(4.35,2.04,narrow),small?-8.2:-12.65,3.17],
      [level===0?'boar':second,-5.66,-14,-.12],[primary,-7.2,-5.4,-.23],
      [primary,8.7,1.44,3.66],[primary,-3.26,10.45,.5],
      ['doe',6.27,11.31,.72],['boar',-8.45,3,2.36],['boar',10.67,-9.65,1.14],
      ['hare',-4.3,-3.75,.14],['hare',2.8,4.23,2.5],['stag',9.7,5.8,2.9],
      ['boar',-13,-6.5,-1.1],['stag',-9.3,13.8,.8],['doe',-12,8,-.23]
    ]
    group.forEach(([type,x,z,dir],i)=>{
      for(let attempt=0;attempt<20&&!allowed(x,z,.15);attempt++){x*=.94;z*=.94}
      addAnimal(type,x,z,dir,i)
    })
  }

  function startHunt(which=0){
    if(!which)score=kills=shots=0
    level=which
    time=collected=finishAt=walk=reloadLeft=autoReload=kick=wait=nextStep=stride=travelled=0
    engaged=running=false
    impact=notice=chasing=target=null
    for(const w of arsenal){w.mag=w.size;w.left=w.supply}
    if(!which)weapon=arsenal[0]
    setAim(false)
    yaw=0;pitch=level===2?-.16:-.045;zoomer=1
    camera.position.set(0,ground(0,0)+eyeHeight,0)
    herd()
    tracking=animals[0]
    refreshWeapon()
    resume()
  }
  function startle(a){
    if(a.fallen||!a.root.visible||a.alert>.65)return
    const {x,z}=a.root.position
    a.heading=atan2(camera.position.z-z,x-camera.position.x)+(random()-.5)*1.94
    a.alert=1
    a.move=1.36+random()*1.55
    a.rest=3+random()*4
  }
  function moveHerd(dt){
    for(const [index,a] of animals.entries()){
      const obj=a.root,p=obj.position
      if(!obj.visible)continue
      if(a.fallen){
        // A kill is final for this hunt. Keep the full-size body where it fell.
        obj.visible=true
        a.fall(time-a.fallen)
        a.updateImpacts(time)
        continue
      }
      const distance=p.distanceTo(camera.position)
      const shy=distance<(a===chasing?8.1:running?6.5:3.7)
      if(shy)startle(a)
      if(a.move>0){
        a.move=max(0,a.move-dt)
        a.alert=max(0,a.alert-dt*.38)
        const diff=a.heading-obj.rotation.y
        obj.rotation.y+=atan2(sin(diff),cos(diff))*(1-exp(-dt*8))
        const speed=.55+(a===chasing?4.6:3.4)*a.alert
        const dx=cos(obj.rotation.y)*speed*dt,dz=-sin(obj.rotation.y)*speed*dt
        if(allowed(p.x+dx,p.z+dz,.1)){
          p.x+=dx;p.z+=dz
          p.y=ground(p.x,p.z)
        }else{
          a.heading=atan2(p.z,-p.x)+(random()-.5)
          obj.rotation.y=lerp(obj.rotation.y,a.heading,.27)
        }
        a.pace=speed
      }else{
        if(engaged)a.rest-=dt
        a.pace=max(0,a.pace-5*dt)
        a.alert=max(0,a.alert-1.5*dt)
        if(a.rest<=0){
          a.heading=obj.rotation.y+random()*2-1
          a.move=2+random()*3
          a.rest=4+random()*6
        }
      }
      // Keep the lead animal looking up while the player takes in the opening view.
      if(index===0&&!engaged)a.phase=1.5+sin(time*.95)*1.45-time
      // Animate on the render cadence, including animals behind the hunter.
      // Throttling and skipping these poses made mobile motion visibly jump.
      a.update(time+a.phase,a.pace,max(a.alert,shy?1:0))
      a.updateImpacts(time)
    }
  }

  // Reject shots that pass through a bank, tree trunk or large boulder.
  function blocked(distance){
    const {origin,direction}=ray.ray
    for(let t=.45;t<distance-.21;t+=.33){
      const x=origin.x+t*direction.x,z=origin.z+t*direction.z
      if(origin.y+t*direction.y<ground(x,z)-.03)return true
    }
    const flat=direction.x**2+direction.z**2
    for(const o of world.obstacles){
      const u=o.x-origin.x,v=o.z-origin.z
      const t=(u*direction.x+v*direction.z)/flat
      if(t<.15||t>=distance-.24)continue
      if((u-direction.x*t)**2+(v-direction.z*t)**2>o.solid**2)continue
      if(origin.y+t*direction.y<ground(o.x,o.z)+o.height)return true
    }
    return false
  }
  const bestImpactPoint=new T.Vector3(),impactRayPoint=new T.Vector3()
  function hitTest(clientX,clientY,preview=false,captureImpact=false){
    aimPoint.set(clientX/innerWidth*2-1,1-clientY/innerHeight*2)
    ray.setFromCamera(aimPoint,camera)
    let bestDist=Infinity,match=null
    for(const animal of animals){
      const {root,fallen,type}=animal
      if(fallen||!root.visible)continue
      const d=root.position.distanceTo(camera.position)
      const center=species[type].center
      const tolerance=weapon.type==='shotgun'?min(.83,d*.044):0
      const margin=(coarse?12:4)*2*d*Math.tan(degToRad(camera.fov/2))/innerHeight
      point.copy(root.position)
      point.y+=center
      const offset=ray.ray.distanceToPoint(point)
      if(offset>2+margin+tolerance)continue
      const inside=offset<=min(.31,center*.56)+margin+tolerance
      let distance=ray.ray.origin.distanceTo(point)
      let exact=null
      // The tolerance sphere already guarantees a candidate for a centred
      // reticle. Precise shots and the scope always use the animated surface.
      if(!preview||!inside){
        intersections.length=0
        exact=ray.intersectObject(root,true,intersections)[0]
        if(!exact&&!inside)continue
        if(exact)distance=exact.distance
      }
      if(distance<bestDist&&!blocked(distance)){
        match=animal;bestDist=distance
        if(captureImpact){
          if(exact)bestImpactPoint.copy(exact.point)
          else bestImpactPoint.copy(ray.ray.at(distance,impactRayPoint))
        }
      }
    }
    return captureImpact
      ? {match,distance:bestDist,impactPoint:match?bestImpactPoint.clone():null,shotDirection:match?ray.ray.direction.clone():null}
      : {match,distance:bestDist}
  }

  function aimBody(a){
    focusPoint.copy(a.root.position)
    focusPoint.y+=species[a.type].center
    return focusPoint
  }
  function aimAt(x,y){
    if(zoomed && hypot(x-innerWidth/2,y-innerHeight/2)>min(innerWidth,innerHeight)*.455)return false
    tracking=null
    cursor.set(x/innerWidth,y/innerHeight)
    return true
  }
  function aimed(captureImpact=false){
    return hitTest(cursor.x*innerWidth,cursor.y*innerHeight,false,captureImpact)
  }
  function alignCamera(dir,amount){
    const delta=atan2(dir.x,-dir.z)-yaw
    yaw+=atan2(sin(delta),cos(delta))*amount
    pitch=lerp(pitch,atan2(dir.y,hypot(dir.x,dir.z)),amount)
  }
  function toggleAim(){
    if(reloadLeft||finishAt||mode!=='playing')return
    engage()
    if(!zoomed){
      // Bring the exact sight line under the centre of the magnified lens.
      const hit=aimed()
      tracking=chasing||hit.match
      alignCamera(tracking?aimBody(tracking).sub(camera.position):ray.ray.direction,1)
      cursor.set(.5,.5)
    }else if(!chasing)tracking=null
    setAim(!zoomed)
    sound.click()
    updateCamera()
    camera.updateMatrixWorld()
    updateSight()
  }
  let nextProbe=0,lastX=-1,lastY=-1
  function updateSight(){
    if(tracking){
      const p=aimBody(tracking).project(camera)
      if(p.z<1&&abs(p.x)<1&&abs(p.y)<1)cursor.set((1+p.x)/2,(1-p.y)/2)
      else cursor.set(.5,.5)
    }
    const changed=abs(lastX-cursor.x)*innerWidth+abs(lastY-cursor.y)*innerHeight>4
    if(time>=nextProbe||time+.09<nextProbe||changed||zoomed&&!target){
      nextProbe=time+.065
      lastX=cursor.x;lastY=cursor.y
      const {match,distance}=hitTest(cursor.x*innerWidth,cursor.y*innerHeight,!zoomed)
      target=null
      if(match){
        target=species[match.type].name+' · '+Math.round(distance)+' m'
        if(distance>weapon.range)target+=' · Out of range'
      }
    }
    if(!zoomed){
      const aspect=viewmodel.aspect
      const x=(.5-cursor.x)*aspect,y=.5-cursor.y
      // Pivot the view weapon toward the same ray while retaining the stock in view.
      weapon.model.root.rotation.set(clamp(y*.49,-.15,.32),clamp(x*.65,-.38,.47),0,'YXZ')
    }
  }
  function shoot(x,y){
    if(mode!=='playing'||wait>0||reloadLeft||finishAt)return
    if(x!==undefined&&!aimAt(x,y))return
    if(!weapon.mag){reload();return}
    engage()
    const {match,distance,impactPoint,shotDirection}=aimed(true)
    const hit=!!match&&distance<=weapon.range
    shots++;weapon.mag--
    kick=1;wait=weapon.delay
    sound.shoot(weapon.type)
    impact={id:++sequence,x:cursor.x*100,y:cursor.y*100,hit}
    if(hit){
      // Mark it first, so neither follow-up shots nor the tracker can count it twice.
      match.attachImpact(impactPoint,shotDirection,weapon.type,time)
      match.fallen=time||.00001
      if(match===chasing)chasing=null
      if(match===tracking)tracking=null
      target=null
      kills++
      const value=species[match.type].score+(weapon.type==='bow'?50:0)
      score+=value
      if(objective(match))collected++
      if(score>best){best=score;save()}
      sound.hit()
      notify(species[match.type].name+' killed · '+Math.round(distance)+' m',2.25,value)
      if(collected>=hunts[level].goal)finishAt=time+1.8
    }else if(match)notify('Out of range · Move closer')
    else notify('Miss',.72)
    for(const animal of animals){
      const d=animal.root.position.distanceTo(camera.position)
      if(d<(weapon.type==='bow'?6:weapon.type==='rifle'?19:23))startle(animal)
    }
    if(!weapon.mag&&!finishAt){
      if(weapon.left)autoReload=weapon.delay
      else if(!arsenal.some(w=>w.left||w.mag)){
        for(const w of arsenal)w.left=w.supply
        autoReload=weapon.delay
      }else if(!hit)notify('Out of ammo · Switch weapons')
    }
    publish()
  }

  // The hunter takes a direct line across open ground. Near rocks and trees,
  // look for a walkable detour on the reserve grid, then skip redundant turns.
  function clearPath(from,to){
    const steps=Math.ceil(hypot(to.x-from.x,to.z-from.z)/.24)
    for(let i=1;i<=steps;i++){
      const t=i/steps
      if(!allowed(lerp(from.x,to.x,t),lerp(from.z,to.z,t)))return false
    }
    return true
  }
  const n=161,passable=new Int8Array(n*n),parent=new Int32Array(n*n),queue=new Uint16Array(n*n)
  const neighborSteps=[1,-1,n,-n]
  function route(from,to){
    if(clearPath(from,to))return [to]
    const cell=i=>({x:(i%n-80)*.5,z:(Math.floor(i/n)-80)*.5})
    const index=p=>Math.round(p.x*2)+80+n*(Math.round(p.z*2)+80)
    const start=index(from),goal=index(to)
    let tail=1
    queue[0]=start
    parent.fill(-1)
    parent[start]=start
    let best=start,dist=Infinity
    for(let i=0;i<tail;i++){
      const id=queue[i],p=cell(id),d=hypot(p.x-to.x,p.z-to.z)
      if(d<dist){dist=d;best=id}
      if(id===goal||dist<.65)break
      for(const step of neighborSteps){
        const j=id+step
        if(parent[j]!==-1)continue
        if(!passable[j]){
          const p=cell(j)
          passable[j]=allowed(p.x,p.z,.12)?1:-1
        }
        if(passable[j]>0){
          parent[j]=id
          queue[tail++]=j
        }
      }
    }
    const result=[]
    for(let id=best;id!==start;id=parent[id]){
      const p=cell(id)
      result.unshift(p)
      if(clearPath(from,p))break
    }
    return result.length?result:[to]
  }
  function release(){
    tracking=chasing=null
    cursor.set(.5,.5)
  }
  function chase(){
    if(mode!=='playing'||finishAt)return
    engage()
    if(chasing){release();running=false;return}
    chasing=aimed().match||nearest()
    if(!chasing)return
    tracking=chasing
    nextRoute=0
    setAim(false)
    sound.click()
  }
  function movement(dt){
    const key=code=>Number(keys.has(code))
    let x=key('KeyD')-key('KeyA')+stick.x,z=key('KeyW')-key('KeyS')-stick.y
    let intensity=min(1,hypot(x,z))
    const h=key('ArrowRight')-key('ArrowLeft'),v=key('ArrowUp')-key('ArrowDown')
    if(h||v||intensity>.04){
      if(!engaged||tracking||chasing||h||v)release()
      engage()
    }
    const look=dt*1.41/zoomer
    yaw+=h*look
    pitch=clamp(pitch+v*look,-1.18,1.16)
    const p=camera.position
    let dx=sin(yaw)*z+cos(yaw)*x,dz=-cos(yaw)*z+sin(yaw)*x
    let pace=zoomed?1.65:keys.has('ShiftLeft')||keys.has('ShiftRight')||hypot(stick.x,stick.y)>.93?7.6:4.15
    if(chasing){
      const goal=chasing.root.position
      if(time>=nextRoute){
        path=route(p,goal)
        nextRoute=time+.31
      }
      while(path.length>1&&hypot(path[0].x-p.x,path[0].z-p.z)<.26)path.shift()
      const dest=path[0]||goal
      dx=dest.x-p.x;dz=dest.z-p.z
      const d=hypot(goal.x-p.x,goal.z-p.z)
      pace=min(zoomed?3.75:6.9,max(0,(d-4.3)*2.1))
      intensity=min(1,pace/3)
      tracking=chasing
    }
    const length=hypot(dx,dz)
    running=pace*intensity>5
    if(intensity>.04&&length>0){
      const step=min(length,pace*dt*intensity)/length
      const prevX=p.x,prevZ=p.z
      if(allowed(p.x+dx*step,p.z))p.x+=dx*step
      if(allowed(p.x,p.z+dz*step))p.z+=dz*step
      const moved=hypot(p.x-prevX,p.z-prevZ)
      travelled+=moved
      if(hypot(p.x,p.z)>38.6&&!notice)notify('Reserve boundary')
      if(moved<.0001){running=false;intensity=0}
      else if(time>nextStep){sound.step();nextStep=time+(running?.26:zoomed?.56:.39)}
    }
    walk=lerp(walk,intensity,1-exp(-dt*10))
    stride+=dt*(running?21:13)
    const height=ground(p.x,p.z)+eyeHeight+walk*(running?.077:.038)*sin(stride)
    p.y=lerp(p.y,height,1-exp(-dt*18))
    if(tracking&&(chasing||zoomed))alignCamera(aimBody(tracking).sub(p),1-exp(-dt*(chasing?7:15)))
  }
  function updateCamera(){
    camera.fov=radToDeg(2*Math.atan(Math.tan(degToRad(baseFov*.5))/zoomer))
    camera.updateProjectionMatrix()
    camera.rotation.set(pitch+kick*.023,-yaw,0,'YXZ')
  }
  function draw(){
    updateCamera()
    guide()
    weapon.model.update(time,walk*(running?1.38:1),kick,reloadLeft?1-reloadLeft/weapon.reload:0)
    world.update(time,camera,animals,[1,.81,.64][detail])
    renderer.render(scene,camera)
    updateSight()
    if(!zoomed){
      renderer.clearDepth()
      renderer.render(hands,viewmodel)
    }
  }
  function frame(now){
    const dt=clamp((now-last)*.001,0,.09)
    adapt((now-last)*.001)
    last=now
    if(mode==='playing'){
      time+=dt
      if(time>=noticeUntil)notice=null
      wait=max(0,wait-dt)
      kick*=exp(-14*dt)
      zoomer=lerp(zoomer,zoomed?weapon.zoom:1,1-exp(-dt*19))
      updateReload(dt)
      moveHerd(dt)
      movement(dt)
      draw()
      if(finishAt&&time>=finishAt)showMenu('complete')
      hasStarted=true
      publish()
    }
    if(mode==='playing')animFrame=requestAnimationFrame(frame)
  }

  function resetControls(){
    keys.clear()
    stick.x=stick.y=0
    drag=null
  }
  function showMenu(state){
    cancelAnimationFrame(animFrame)
    resetControls()
    mode=state
    sound.setPaused(true)
    if(state==='complete')sound.complete()
    publish()
  }
  function resume(){
    mode='playing'
    sound.setPaused(false)
    elapsed=frames=0
    last=performance.now()
    cancelAnimationFrame(animFrame)
    animFrame=requestAnimationFrame(frame)
    publish()
  }
  function pause(){
    if(mode==='playing'&&!finishAt)showMenu('paused')
    else if(mode==='paused')resume()
  }
  function toggleSound(){
    muted=!muted
    sound.setMuted(muted)
    save()
    sound.click()
  }
  function action(name,value){
    switch(name){
      case 'resume': sound.click();if(mode==='paused')resume();else startHunt((level+1)%hunts.length);break
      case 'restart': sound.click();startHunt();break
      case 'pause': pause();break
      case 'sound': toggleSound();break
      case 'reload': reload();break
      case 'aim': toggleAim();break
      case 'fire': shoot();break
      case 'equip': equip(value);break
      case 'chase': chase();break
      case 'stick': Object.assign(stick,value);break
      case 'graphics':
        if(profiles.includes(value)){graphics=value;resize();save()}
        break
    }
    publish()
  }
  listen(window,'resize',()=>{resize();publish()})
  listen(window,'blur',resetControls)
  listen(document,'visibilitychange',()=>{
    if(document.hidden&&mode==='playing'&&!finishAt)showMenu('paused')
  })
  listen(window,'contextmenu',e=>e.preventDefault())
  listen(window,'pointerdown',sound.unlock,{capture:true})
  listen(window,'keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    const k=e.code
    if(mode==='playing'&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(k))e.preventDefault()
    if(e.repeat)return
    sound.unlock()
    if(k==='Escape'||k==='KeyP'){action('pause');return}
    if(k==='KeyM'){action('sound');return}
    if(mode!=='playing')return
    keys.add(k)
    const cmd={Space:'fire',KeyR:'reload',KeyQ:'aim',KeyC:'chase'}[k]
    if(cmd)action(cmd)
    if(['Digit1','Digit2','Digit3'].includes(k))action('equip',Number(k[5])-1)
  })
  listen(window,'keyup',e=>keys.delete(e.code))
  listen(canvas,'pointerdown',e=>{
    if(mode!=='playing'||drag)return
    if(e.button===2){
      if(!chasing&&!zoomed)aimAt(e.clientX,e.clientY)
      action('aim')
      return
    }
    if(e.button!==0)return
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}
  })
  listen(canvas,'pointermove',e=>{
    if(mode!=='playing'||finishAt)return
    if(!drag){
      if(!chasing&&e.pointerType==='mouse')aimAt(e.clientX,e.clientY)
      return
    }
    if(drag.id!==e.pointerId)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!drag.moved&&hypot(dx,dy)<(e.pointerType==='mouse'?4:8))return
    engage()
    release()
    drag.moved=true
    const rate=1.68/(Math.min(innerHeight,innerWidth*1.28)*zoomer)
    yaw+=dx*rate
    pitch=clamp(pitch-dy*rate,-1.18,1.16)
    drag.x=e.clientX;drag.y=e.clientY
  })
  listen(canvas,'pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return
    if(!drag.moved){
      if(chasing)shoot()
      else shoot(e.clientX,e.clientY)
    }
    drag=null
  })
  listen(canvas,'lostpointercapture',e=>{if(drag?.id===e.pointerId)drag=null})
  listen(canvas,'webglcontextlost',()=>{if(mode==='playing')showMenu('paused')})
  listen(canvas,'webglcontextrestored',draw)
  resize()
  sound.setMuted(muted)
  startHunt()
  return {
    action,
    destroy(){
      cancelAnimationFrame(animFrame)
      controller.abort()
      sound.dispose()
      world.dispose()
      for(const layer of [scene,hands])layer.traverse(node=>{
        node.geometry?.dispose()
        node.skeleton?.dispose()
        const mats=Array.isArray(node.material)?node.material:[node.material]
        for(const mat of mats){
          mat?.map?.dispose()
          mat?.dispose()
        }
      })
      renderer.dispose()
    }
  }
}
