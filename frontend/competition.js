const skills={
  scout:{name:'Trail Scout',minimum:12,spread:5,accuracy:.7},
  ranger:{name:'Alpine Ranger',minimum:8.5,spread:4.5,accuracy:.86},
  tracker:{name:'Master Tracker',minimum:5.5,spread:3.5,accuracy:.95}
}

export const botSkills=Object.entries(skills).map(([id,skill])=>({id,name:skill.name}))

export class OfflineBotAgent{
  constructor(skill='ranger'){
    this.skill=skills[skill]?skill:'ranger'
    this.profile=skills[this.skill]
    this.name=this.profile.name
    this.elapsed=0
    this.nextShot=this.interval()
    this.kills=0
    this.shots=0
    this.score=0
    this.done=false
  }
  interval(){return this.profile.minimum+Math.random()*this.profile.spread}
  advance(seconds){
    if(this.done)return this.snapshot()
    this.elapsed+=Math.max(0,seconds)
    while(this.elapsed>=this.nextShot&&!this.done){
      this.shots++
      if(Math.random()<=this.profile.accuracy){
        this.kills++
        this.score+=Math.random()<.52?150:100
        if(this.kills>=3)this.done=true
      }
      if(!this.done)this.nextShot+=this.interval()
    }
    return this.snapshot()
  }
  snapshot(){return {name:this.name,kills:this.kills,shots:this.shots,score:this.score,done:this.done}}
}

async function request(path,options={}){
  const response=await fetch(path,{cache:'no-store',...options,headers:{'Content-Type':'application/json',...options.headers}})
  const data=await response.json().catch(()=>({}))
  if(!response.ok)throw new Error(data.error||'Matchmaking server returned an error.')
  return data
}

export class MatchmakingClient{
  constructor(onUpdate){
    this.onUpdate=onUpdate
    this.ticketId=null
    this.matchId=null
    this.playerId=null
    this.timer=null
    this.stopped=false
    this.lastState=''
  }
  async join(name){
    const ticket=await request('/api/matchmaking/queue',{
      method:'POST',body:JSON.stringify({name})
    })
    this.ticketId=ticket.ticketId
    this.emit({status:'searching',message:'Looking for another hunter…'})
    this.poll()
  }
  emit(value){
    if(!this.stopped)this.onUpdate?.(value)
  }
  schedule(){
    if(!this.stopped)this.timer=setTimeout(()=>this.poll(),900)
  }
  async poll(){
    if(this.stopped)return
    try{
      if(!this.matchId){
        const ticket=await request('/api/matchmaking/queue/'+this.ticketId)
        if(ticket.status==='waiting'){
          this.emit({status:'searching',message:'Looking for another hunter…'})
          this.schedule()
          return
        }
        if(ticket.status==='expired'){
          this.emit({status:'expired',message:'No opponent joined in time. Try again or challenge the bot.'})
          this.stop()
          return
        }
        if(ticket.status!=='matched')throw new Error('The matchmaking queue was closed.')
        this.matchId=ticket.matchId
        this.playerId=ticket.playerId
        this.emit({status:'playing',mode:'online',matchId:this.matchId,opponentName:ticket.opponentName,endsAt:ticket.endsAt})
      }
      const match=await request('/api/matches/'+this.matchId+'?player='+encodeURIComponent(this.playerId))
      if(match.status==='complete'){
        this.emit({
          status:'complete',mode:'online',opponentName:match.opponent.name,
          playerScore:match.me.score,playerKills:match.me.kills,
          opponentScore:match.opponent.score,opponentKills:match.opponent.kills,
          opponentDone:match.opponent.done,result:match.result
        })
        this.stop()
        return
      }
      this.emit({
        status:'playing',mode:'online',opponentName:match.opponent.name,
        playerScore:match.me.score,playerKills:match.me.kills,
        opponentScore:match.opponent.score,opponentKills:match.opponent.kills,
        opponentDone:match.opponent.done,
        secondsLeft:Math.max(0,Math.ceil((match.endsAt-Date.now())/1000))
      })
      this.schedule()
    }catch(error){
      this.emit({status:'error',mode:'online',message:error.message||'Could not reach the matchmaking server.'})
      this.stop()
    }
  }
  async update({score,kills,shots,done}){
    if(!this.matchId||this.stopped)return
    const state={score,kills,shots,done}
    const signature=JSON.stringify(state)
    if(signature===this.lastState)return
    this.lastState=signature
    try{
      await request('/api/matches/'+this.matchId+'/state',{
        method:'POST',body:JSON.stringify({...state,playerId:this.playerId})
      })
    }catch(error){
      this.emit({status:'error',mode:'online',message:error.message||'Connection to the match was lost.'})
      this.stop()
    }
  }
  async leave(){
    this.stop()
    try{
      if(this.matchId)await request('/api/matches/'+this.matchId+'/leave',{
        method:'POST',body:JSON.stringify({playerId:this.playerId})
      })
      else if(this.ticketId)await request('/api/matchmaking/queue/'+this.ticketId,{method:'DELETE'})
    }catch{}
  }
  stop(){
    this.stopped=true
    clearTimeout(this.timer)
  }
}
