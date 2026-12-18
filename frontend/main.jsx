import {Fragment, memo, useCallback, useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {createGame, hunts, weapons} from '../game.js'
import {botSkills, MatchmakingClient, OfflineBotAgent} from './competition.js'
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

const Mission=memo(function Mission({dispatch,onCompetition,...state}) {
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
      <button id="compete" onClick={onCompetition} title="Compete online or race an offline bot">
        <b>VS</b><span>Compete</span>
      </button>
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

function CompetitionPanel({value,localScore,gameMode,onOnline,onBot,onCancel,onClose,onLeave,onAgain}){
  const [name,setName]=useState(()=>{
    try{return localStorage.wildmarkHunterName||'Hunter'}catch{return 'Hunter'}
  })
  const [skill,setSkill]=useState('ranger')
  const searching=value.status==='searching'
  const active=value.status==='playing'
  const finished=value.status==='complete'
  const failed=value.status==='error'||value.status==='expired'
  const winner=value.result?.winner
  return <div id="competition" role="presentation">
    <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="competitionTitle">
      <div className="kicker">WILDMARK · HEAD TO HEAD</div>
      <h2 id="competitionTitle">{finished?'Match complete':searching?'Finding a rival':active?'Competition':failed?'Matchmaking unavailable':'Choose a rival'}</h2>
      {finished?<>
        <div className={'matchResult '+(winner==='you'?'win':winner==='draw'?'draw':'lose')}>
          {winner==='you'?'You win':winner==='draw'?'Draw':'Rival wins'}
        </div>
        <div className="duelScore"><span>You <b>{localScore}</b></span><span>{value.opponentName||'Rival'} <b>{value.opponentScore||0}</b></span></div>
        <p className="matchHelp">{value.mode==='online'?'This match is finished. Queue again to find a new hunter.':'Your hunt and the bot hunt are complete.'}</p>
        <button className="matchPrimary" onClick={onAgain}>Play another match</button>
        <button className="matchSecondary" onClick={onLeave}>Return to solo hunt</button>
      </>:searching?<>
        <div className="queuePulse" aria-hidden="true"><i/><i/><i/></div>
        <p className="matchHelp">{value.message||'Looking for another hunter…'} Your 2 minute hunt starts as soon as a player joins.</p>
        <button className="matchSecondary" onClick={onCancel}>Cancel search</button>
      </>:active?<>
        <div className="duelScore"><span>You <b>{localScore}</b></span><span>{value.opponentName||'Rival'} <b>{value.opponentScore||0}</b></span></div>
        {gameMode==='complete'?<>
          <p className="matchHelp">{value.opponentDone?'Both hunts are complete. Preparing the result…':'Your hunt is complete. Waiting for your rival to finish.'}</p>
          <button className="matchSecondary" onClick={onLeave}>Leave competition</button>
        </>:<>
          <p className="matchHelp">{value.mode==='online'
            ?(value.opponentDone?'Your rival has finished. Complete your hunt to see the result.':'Online race · '+value.secondsLeft+' seconds left')
            :'Offline bot · '+(value.opponentDone?'The bot has finished its hunt.':'The bot is tracking targets.')}</p>
          <button className="matchPrimary" onClick={onClose}>Back to hunt</button>
          <button className="matchSecondary" onClick={onLeave}>Leave competition</button>
        </>}
      </>:<>
        {failed&&<p className="matchError" role="status">{value.message||'Could not connect to the online matchmaking server.'}</p>}
        <label className="hunterName">Hunter name
          <input maxLength={18} value={name} onChange={event=>setName(event.target.value)} placeholder="Your name"/>
        </label>
        <button className="matchOption onlineOption" onClick={()=>{
          const hunter=name.trim().slice(0,18)||'Hunter'
          try{localStorage.wildmarkHunterName=hunter}catch{}
          onOnline(hunter)
        }}>
          <b>Online matchmaking</b><span>Find a player on this game server</span>
        </button>
        <div className="skillTitle">Offline bot skill</div>
        <div className="botSkills" role="group" aria-label="Offline bot difficulty">
          {botSkills.map(option=><button key={option.id} aria-pressed={skill===option.id} onClick={()=>setSkill(option.id)}>{option.name.replace('Alpine ','').replace('Master ','')}</button>)}
        </div>
        <button className="matchOption botOption" onClick={()=>onBot(skill)}>
          <b>Race the offline agent</b><span>No network needed · works offline</span>
        </button>
        <p className="matchHelp">Online play needs the Wildmark matchmaking server. Use <code>npm start</code> on the same host, or deploy the Node server for players over the internet.</p>
        <button className="matchSecondary" onClick={onClose}>Return to hunt</button>
      </>}
    </section>
  </div>
}

function MatchBadge({competition,score}){
  if(!['playing'].includes(competition.status)||!['online','bot'].includes(competition.mode))return null
  return <output id="matchBadge" aria-label="Competition score">
    <b>VS</b><span>{competition.opponentName||'Rival'}</span>
    <strong>{score} : {competition.opponentScore||0}</strong>
    {competition.mode==='online'&&<small>{competition.secondsLeft}s</small>}
  </output>
}

function GameUI({state,dispatch,competition,onCompetition,onOnline,onBot,onCancel,onClose,onLeave,onAgain}) {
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
        running={state.running} travelled={state.travelled} dispatch={dispatch} onCompetition={onCompetition}/>
      <Compass heading={state.heading} waypoint={state.waypoint}/>
      <MatchBadge competition={competition} score={competition.mode==='online'?competition.playerScore??state.score:state.score}/>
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
    {competition.open&&<CompetitionPanel value={competition} localScore={competition.mode==='online'?competition.playerScore??state.score:state.score} gameMode={state.mode}
      onOnline={onOnline} onBot={onBot} onCancel={onCancel} onClose={onClose}
      onLeave={onLeave} onAgain={onAgain}/>}
  </>
}

function App(){
  const canvas=useRef(null),game=useRef(null)
  const [state,update]=useState(null)
  const [error,setError]=useState('')
  const [competition,setCompetition]=useState({open:false,mode:'',status:'idle'})
  const competitionRef=useRef(competition),gameStateRef=useRef(null)
  const online=useRef(null),bot=useRef(null)
  const onlineReady=useRef(false),startedOnline=useRef(false)
  const dispatch=useCallback((name,value)=>game.current?.action(name,value),[])
  const patchCompetition=useCallback(patch=>setCompetition(current=>{
    const next={...current,...patch}
    competitionRef.current=next
    return next
  }),[])
  function replaceCompetition(next){competitionRef.current=next;setCompetition(next)}
  function openCompetition(){
    if(competitionRef.current.status!=='playing')dispatch('pause')
    patchCompetition({open:true})
  }
  function startBot(skill){
    online.current?.leave()
    online.current=null
    startedOnline.current=false
    onlineReady.current=false
    bot.current=new OfflineBotAgent(skill)
    replaceCompetition({open:false,mode:'bot',status:'playing',skill,opponentName:bot.current.name,
      opponentScore:0,opponentKills:0,opponentDone:false,result:null})
    dispatch('restart')
  }
  async function startOnline(name){
    online.current?.leave()
    bot.current=null
    startedOnline.current=false
    onlineReady.current=false
    const client=new MatchmakingClient(snapshot=>{
      if(snapshot.status==='playing'&&!startedOnline.current){
        startedOnline.current=true
        onlineReady.current=false
        dispatch('restart')
      }
      const current=competitionRef.current
      const next={...current,...snapshot,mode:'online',
        open:snapshot.status==='complete'||snapshot.status==='error'||snapshot.status==='expired'
          ?true:snapshot.status==='playing'?false:current.open}
      competitionRef.current=next
      setCompetition(next)
      if(snapshot.status==='complete'&&gameStateRef.current?.mode==='playing')dispatch('pause')
    })
    online.current=client
    replaceCompetition({open:true,mode:'online',status:'searching',message:'Looking for another hunter…'})
    try{await client.join(name)}
    catch(error){patchCompetition({mode:'online',status:'error',message:error.message||'Could not reach the matchmaking server.',open:true})}
  }
  async function cancelSearch(){
    const client=online.current
    online.current=null
    await client?.leave()
    bot.current=null
    replaceCompetition({open:false,mode:'',status:'idle'})
    if(gameStateRef.current?.mode==='paused')dispatch('resume')
  }
  async function leaveCompetition(){
    const client=online.current
    online.current=null
    await client?.leave()
    bot.current=null
    onlineReady.current=false
    startedOnline.current=false
    replaceCompetition({open:false,mode:'',status:'idle'})
    dispatch('restart')
  }
  async function playAnotherMatch(){
    const client=online.current
    online.current=null
    await client?.leave()
    bot.current=null
    onlineReady.current=false
    startedOnline.current=false
    replaceCompetition({open:true,mode:'',status:'idle'})
  }
  function closeCompetition(){
    const current=competitionRef.current
    if(current.status==='searching'){cancelSearch();return}
    patchCompetition({open:false})
    if(!['playing','complete'].includes(current.status)&&gameStateRef.current?.mode==='paused')dispatch('resume')
  }
  useEffect(()=>{
    try{game.current=createGame(canvas.current,update)}
    catch(err){
      console.error(err)
      setError('Unable to start. Check that WebGL 2 and graphics acceleration are enabled.')
    }
    return ()=>{game.current?.destroy();online.current?.leave()}
  },[])
  useEffect(()=>{gameStateRef.current=state},[state])
  useEffect(()=>{
    if(competition.mode!=='bot'||competition.status!=='playing')return
    let previous=performance.now()
    const timer=setInterval(()=>{
      const now=performance.now()
      const result=bot.current?.advance((now-previous)/1000)
      previous=now
      if(!result)return
      const current=competitionRef.current
      if(result.kills!==current.opponentKills||result.done!==current.opponentDone){
        patchCompetition({opponentName:result.name,opponentScore:result.score,
          opponentKills:result.kills,opponentDone:result.done})
      }
      const human=gameStateRef.current
      if(result.done&&human?.mode==='complete'&&current.status!=='complete'){
        const winner=human.score===result.score?'draw':human.score>result.score?'you':'opponent'
        patchCompetition({status:'complete',result:{winner},opponentScore:result.score,
          opponentKills:result.kills,opponentDone:true,open:true})
      }
    },250)
    return ()=>clearInterval(timer)
  },[competition.mode,competition.status,patchCompetition])
  useEffect(()=>{
    gameStateRef.current=state
    if(!state)return
    const current=competitionRef.current
    if(current.mode==='online'&&current.status==='playing'&&online.current){
      if(!onlineReady.current&&state.mode==='playing'&&state.score===0&&state.kills===0&&state.shots===0)onlineReady.current=true
      if(onlineReady.current)online.current.update({score:state.score,kills:state.kills,shots:state.shots,done:state.mode==='complete'})
    }
    if(state.mode==='complete'&&current.status==='playing'&&['bot','online'].includes(current.mode))
      patchCompetition({open:true})
  },[state?.mode,state?.score,state?.kills,state?.shots,competition.mode,competition.status,patchCompetition])
  return <>
    <canvas ref={canvas} id="view" aria-label="Hunting reserve. Aim with the pointer, tap an animal to shoot, or use Chase to follow it."/>
    {state&&<GameUI state={state} dispatch={dispatch} competition={competition}
      onCompetition={openCompetition} onOnline={startOnline} onBot={startBot}
      onCancel={cancelSearch} onClose={closeCompetition} onLeave={leaveCompetition}
      onAgain={playAnotherMatch}/>}
    <div id="splash" hidden={state?.ready}><Icon name="brand"/><span>WILDMARK</span><small>{error||'Entering the reserve…'}</small></div>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)

