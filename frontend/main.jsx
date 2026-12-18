import {Fragment, memo, useCallback, useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {createGame, hunts, weapons} from '../game.js'
import '../style.css'

function Icon({name}) {
  return <svg aria-hidden="true"><use href={'#'+name}/></svg>
}

const directions=['N','NE','E','SE','S','SW','W','NW']
const Ticks=memo(function Ticks({base}) {
  return Array.from({length:33},(_,i)=>{
    const idx=base+i-16
    const style={left:50+(i-16)*3.67+'%'}
    return <Fragment key={idx}>
      <b className={idx%9===0?'major':idx%3===0?'mid':''} style={style}/>
      {idx%9===0&&<span className={idx%18===0?'main':''} style={style}>{directions[(idx/9%8+8)%8]}</span>}
    </Fragment>
  })
})
const Compass=memo(function Compass({heading,waypoint}) {
  const angle=heading/5
  const base=Math.round(angle)
  return <div id="compass" aria-hidden="true">
    <div id="ticks">
      <div style={{transform:'translateX('+(base-angle)*3.67+'%)'}}><Ticks base={base}/></div>
    </div>
    <i/>
    <em id="waypoint" style={{display:waypoint===null?'none':'block',left:waypoint+'%'}}/>
  </div>
})

// Respond to a second finger even if the first is still steering the joystick.
function Action({command,value,dispatch,children,...props}) {
  const touched=useRef(-1000)
  function press(e){
    if(e.pointerType!=='touch')return
    e.preventDefault()
    touched.current=performance.now()
    dispatch(command,value)
  }
  return <button {...props} onPointerDown={press} onClick={e=>{
    if(e.detail===0||performance.now()-touched.current>700)dispatch(command,value)
  }}>{children}</button>
}

const Joystick=memo(function Joystick({dispatch}) {
  const pointer=useRef(null)
  const bounds=useRef(null),knob=useRef(null)
  function move(e){
    if(e.pointerId!==pointer.current)return
    const rect=bounds.current
    const dx=e.clientX-rect.left-rect.width/2,dy=e.clientY-rect.top-rect.height/2
    const radius=rect.width*.34
    const scale=Math.max(radius,Math.hypot(dx,dy))
    const x=dx/scale,y=dy/scale
    knob.current.style.transform='translate('+x*radius+'px,'+y*radius+'px)'
    dispatch('stick',{x,y})
  }
  function begin(e){
    if(pointer.current!==null)return
    pointer.current=e.pointerId
    bounds.current=e.currentTarget.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    move(e)
  }
  function end(e){
    if(pointer.current!==e.pointerId)return
    pointer.current=null
    knob.current.style.transform=''
    dispatch('stick',{x:0,y:0})
  }
  return <div id="stick" aria-label="Movement joystick" onPointerDown={begin} onPointerMove={move} onLostPointerCapture={end}>
    <i ref={knob}/>
  </div>
})

const Mission=memo(function Mission({dispatch,...state}) {
  const mission=hunts[state.level]
  return <>
    <header><Icon name="brand"/><h1>WILD<span>MARK</span></h1></header>
    <section id="mission">
      <div className="missionLabel"><Icon name="huntIcon"/>OBJECTIVE</div>
      <div id="task"><strong id="targetName">{mission.title}</strong><span id="progress"><b id="done">{state.collected}</b> / <span id="needed">{mission.goal}</span></span></div>
      <div id="bars">{Array.from({length:mission.goal},(_,i)=><i key={i} className={i<state.collected?'on':''}/>)}</div>
    </section>
    <div id="pursuit">
      <Action id="chase" dispatch={dispatch} command="chase" aria-pressed={state.chasing} title="Chase the target (C)">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="16" cy="4" r="2.3" fill="currentColor" stroke="none"/>
          <path d="M5 10l3-3 5.5.8L17 12l4-1M13.5 8l-3.4 6 5.4 2 1 5M9.8 14.7l-3 4.7L2 19" strokeWidth="2.5"/>
        </svg>
        {state.chasing?'Stop chase':'Chase'}<kbd>C</kbd>
      </Action>
      <output id="travel" hidden={!state.running&&!state.chasing}>
        {state.chasing?'Tracking':'Sprinting'} · {state.travelled} m
      </output>
    </div>
  </>
})

const Score=memo(function Score({dispatch,...state}) {
  const audio=state.muted?'Unmute audio':'Mute audio'
  return <div id="topActions">
    <div id="points" aria-label="Score">
      <Icon name="scoreIcon"/><span id="score">{state.score.toLocaleString('en-US')}</span>
      <div id="killReadout"><b id="kills">{state.kills}</b> <span>{state.kills===1?'Kill':'Kills'}</span></div>
    </div>
    <button className="round" id="sound" aria-label={audio} title={audio} onClick={()=>dispatch('sound')}>
      <Icon name={state.muted?'mutedIcon':'soundIcon'}/>
    </button>
    <button className="round" id="pause" aria-label="Pause and controls" title="Pause and controls (Esc)" onClick={()=>dispatch('pause')}><Icon name="pauseIcon"/></button>
  </div>
})

const Armory=memo(function Armory({weapon,dispatch,...state}) {
  return <>
    <div id="armory">
      <div id="weaponReadout">
        <strong id="weaponName">{weapon.name}</strong>
        <span className="ammo"><Icon name="clipIcon"/><b id="mag" style={{color:state.mag?'white':'#ff923b'}}>{state.mag}</b><span className="slash">/</span><span id="reserve">{state.reserve}</span></span>
      </div>
      <div id="choices" role="group" aria-label="Choose a weapon">
        {weapons.map((w,i)=><Action key={w.type} dispatch={dispatch} command="equip" value={i}
          aria-label={w.name} title={w.name+' ('+(i+1)+')'} aria-pressed={weapon===w}>
          <kbd>{i+1}</kbd><Icon name={w.type+'Icon'}/>
        </Action>)}
      </div>
    </div>
    <div id="controls">
      <Action className="round" id="reload" command="reload" dispatch={dispatch} aria-label="Reload" title="Reload (R)"><Icon name="reloadIcon"/><kbd>R</kbd></Action>
      <Action className="round" id="aim" command="aim" dispatch={dispatch} aria-label="Aim" title="Aim (Q or right click)" aria-pressed={state.zoomed}><Icon name="scopeIcon"/><kbd>Q</kbd></Action>
      <Action className="round" id="fire" command="fire" dispatch={dispatch} aria-label="Fire" title="Fire (Space)"><Icon name="fireIcon"/></Action>
    </div>
    <div id="loading" hidden={!state.reloading} style={{'--duration':weapon.reload+'s'}}>{weapon.type==='bow'?'Nocking arrow':'Reloading'}</div>
  </>
})

function Sight({state}){
  const {x,y,impact,notice,target}=state
  return <>
    <div id="cross" className={target?'acquired':''} style={{left:x,top:y}}>
      <i/><i/><i/><i/><b/>
    </div>
    {impact&&<div key={impact.id} id="impact" className={impact.hit?'hit':''} style={{left:impact.x+'%',top:impact.y+'%'}}/>}
    <div role="status" id="notice" hidden={!notice} className={notice?.points?'kill':''}>
      {notice?.message}
      {!!notice?.points&&<b key={notice.id}>+{notice.points} PTS</b>}
    </div>
  </>
}

function Menu({state,dispatch}) {
  const paused=state.mode==='paused',next=hunts[state.level+1]
  const touch=matchMedia('(pointer:coarse),(max-width:780px)').matches
  const stats=[['Score',state.score],['Kills',state.kills],['Accuracy',state.shots?Math.round(state.kills/state.shots*100)+'%':'—'],['Best',state.best]]
  const help=touch?
    [['Move / sprint','Joystick / push fully'],['Chase','Tap Chase'],['Look','Drag the view'],['Shoot','Tap animal or fire'],['Zoom','Scope button']]:
    [['Walk / sprint','W A S D / Shift'],['Chase / stop','C'],['Look','Drag or arrow keys'],['Shoot','Click or Space'],['Zoom','Right click or Q'],['Reload / Weapon','R / 1 2 3']]
  return <div id="menu">
    <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="menuTitle">
      <div className="kicker" id="menuLabel">ALPINE RESERVE · HUNT {state.level+1} / {hunts.length}</div>
      <h2 id="menuTitle">{paused?'Hunt paused':next?'Hunt complete':'Reserve cleared'}</h2>
      <div id="stats">{stats.map(([label,n])=><div key={label}><span>{label}</span><b>{n}</b></div>)}</div>
      <div id="instructions">{paused?
        help.map(([name,value])=><div key={name}>{name}<b>{value}</b></div>):
        next?<>Up next · <b>{next.title} × {next.goal}</b><br/>All weapons will be restocked.</>:
        <>All four hunts complete. You scored {state.score} points from {state.kills} kills.</>
      }</div>
      {paused&&<div id="quality" role="group" aria-label="Graphics quality">
        <span>Graphics</span>
        {['auto','smooth','high'].map(choice=><button key={choice} aria-pressed={state.graphics===choice}
          onClick={()=>dispatch('graphics',choice)}>{choice}</button>)}
      </div>}
      <button id="resume" autoFocus onClick={()=>dispatch('resume')}>{paused?'Resume hunt':next?'Next hunt':'Play again'}</button>
      <button id="restart" hidden={!paused} onClick={()=>dispatch('restart')}>Restart from first hunt</button>
    </section>
  </div>
}

function GameUI({state,dispatch}) {
  const weapon=weapons.find(w=>state.weapon===w.type)
  const playing=state.mode==='playing'
  return <>
    <div id="vignette"/>
    <div id="scope" hidden={!state.zoomed}>
      {state.zoomed&&<div id="glass">
        <i style={{top:'calc(50% + '+(state.y-innerHeight/2)+'px)'}}/>
        <b style={{left:state.x-innerWidth/2,right:innerWidth/2-state.x}}/>
        <span id="range" hidden={!state.target} className={state.target?.includes('Out of range')?'far':''}>{state.target}</span>
        <span id="magnification">{weapon.zoom}×</span>
      </div>}
    </div>
    <div id="hud" className={state.zoomed?'scoped':''} inert={!playing}>
      <Mission level={state.level} collected={state.collected} chasing={state.chasing}
        running={state.running} travelled={state.travelled} dispatch={dispatch}/>
      <Compass heading={state.heading} waypoint={state.waypoint}/>
      <Score score={state.score} kills={state.kills} muted={state.muted} dispatch={dispatch}/>
      <Sight state={state}/>
      <Joystick dispatch={dispatch}/>
      <Armory mag={state.mag} reserve={state.reserve} zoomed={state.zoomed} reloading={state.reloading}
        weapon={weapon} dispatch={dispatch}/>
      {!state.engaged&&<div id="hint">
        <div>{[...'WASD'].map(k=><kbd key={k}>{k}</kbd>)} Move</div>
        <div><kbd>Shift</kbd> Sprint</div>
        <div><Icon name="mouseIcon"/> Drag to look</div>
        <div><Icon name="mouseIcon"/> Click to shoot</div>
      </div>}
    </div>
    {!playing&&<Menu state={state} dispatch={dispatch}/>}
  </>
}

function App(){
  const canvas=useRef(null),game=useRef(null)
  const [state,update]=useState(null)
  const [error,setError]=useState('')
  const dispatch=useCallback((name,value)=>game.current?.action(name,value),[])
  useEffect(()=>{
    try{game.current=createGame(canvas.current,update)}
    catch(err){
      console.error(err)
      setError('Unable to start. Check that WebGL 2 and graphics acceleration are enabled.')
    }
    return ()=>game.current?.destroy()
  },[])
  return <>
    <canvas ref={canvas} id="view" aria-label="Hunting reserve. Aim with the pointer, tap an animal to shoot, or use Chase to follow it."/>
    {state&&<GameUI state={state} dispatch={dispatch}/>}
    <div id="splash" hidden={state?.ready}><Icon name="brand"/><span>WILDMARK</span><small>{error||'Entering the reserve…'}</small></div>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)

