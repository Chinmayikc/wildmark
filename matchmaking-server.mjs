import {randomUUID} from 'node:crypto'

const queueLifetime=60_000
const matchDuration=120_000
const matchRetention=30*60_000

function send(res,status,payload){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
  res.end(JSON.stringify(payload))
}

async function body(req){
  let raw=''
  for await(const chunk of req){
    raw+=chunk
    if(raw.length>4096)throw Object.assign(new Error('Request is too large.'),{status:413})
  }
  try{return raw?JSON.parse(raw):{}}
  catch{throw Object.assign(new Error('Invalid JSON.'),{status:400})}
}

function publicMatch(match,playerId,now){
  if(match.status==='playing'&&(now>=match.endsAt||match.players.every(player=>player.done))){
    match.status='complete'
    match.finishedAt=now
    const [first,second]=match.players
    match.winner=first.score===second.score?null:first.score>second.score?first.id:second.id
  }
  const me=match.players.find(player=>player.id===playerId)
  const opponent=match.players.find(player=>player.id!==playerId)
  return {
    status:match.status,startedAt:match.startedAt,endsAt:match.endsAt,
    me:{score:me.score,kills:me.kills,shots:me.shots,done:me.done},
    opponent:{name:opponent.name,score:opponent.score,kills:opponent.kills,shots:opponent.shots,done:opponent.done},
    result:match.status==='complete'?{winner:match.winner===null?'draw':match.winner===playerId?'you':'opponent'}:null
  }
}

export function createMatchmakingApi(){
  const tickets=new Map()
  const matches=new Map()
  const queue=[]

  function prune(now=Date.now()){
    for(const [id,ticket] of tickets){
      if(ticket.status==='waiting'&&now-ticket.createdAt>queueLifetime)ticket.status='expired'
      if(ticket.status!=='waiting'&&now-ticket.updatedAt>matchRetention)tickets.delete(id)
    }
    for(const [id,match] of matches){
      if(match.status==='playing'&&now-match.endsAt>matchRetention){
        match.status='complete'
        match.finishedAt=match.endsAt
        const [first,second]=match.players
        match.winner=first.score===second.score?null:first.score>second.score?first.id:second.id
      }
      if(match.status==='complete'&&now-match.finishedAt>matchRetention)matches.delete(id)
    }
  }

  function pair(first,second,now){
    const match={
      id:randomUUID(),status:'playing',startedAt:now,endsAt:now+matchDuration,finishedAt:0,winner:null,
      players:[first,second].map(ticket=>({id:ticket.playerId,name:ticket.name,score:0,kills:0,shots:0,done:false}))
    }
    matches.set(match.id,match)
    for(let i=0;i<2;i++){
      const ticket=[first,second][i],opponent=[first,second][1-i]
      Object.assign(ticket,{status:'matched',matchId:match.id,opponentName:opponent.name,endsAt:match.endsAt,updatedAt:now})
    }
  }

  async function handle(req,res,parsedUrl=new URL(req.url,'http://wildmark.local')){
    const path=parsedUrl.pathname
    if(!path.startsWith('/api/'))return false
    try{
      const now=Date.now()
      prune(now)
      if(path==='/api/matchmaking/health'&&req.method==='GET'){
        send(res,200,{ok:true,queued:queue.filter(id=>tickets.get(id)?.status==='waiting').length})
        return true
      }
      if(path==='/api/matchmaking/queue'&&req.method==='POST'){
        const data=await body(req)
        const safeName=String(data.name||'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,18)
        const ticket={id:randomUUID(),playerId:randomUUID(),name:safeName||'Hunter',status:'waiting',createdAt:now,updatedAt:now}
        let opponent=null
        while(queue.length&&!opponent){
          const queued=tickets.get(queue.shift())
          if(queued?.status==='waiting'&&now-queued.createdAt<=queueLifetime)opponent=queued
        }
        tickets.set(ticket.id,ticket)
        if(opponent)pair(opponent,ticket,now)
        else queue.push(ticket.id)
        send(res,201,{ticketId:ticket.id,status:ticket.status})
        return true
      }
      const queueId=path.match(/^\/api\/matchmaking\/queue\/([\w-]+)$/)
      if(queueId){
        const ticket=tickets.get(queueId[1])
        if(!ticket){send(res,404,{error:'Matchmaking ticket not found.'});return true}
        if(req.method==='GET'){
          if(ticket.status==='matched'){
            send(res,200,{status:ticket.status,matchId:ticket.matchId,playerId:ticket.playerId,opponentName:ticket.opponentName,endsAt:ticket.endsAt})
          }else send(res,200,{status:ticket.status,name:ticket.name})
          return true
        }
        if(req.method==='DELETE'){
          if(ticket.status==='waiting'){ticket.status='cancelled';ticket.updatedAt=now}
          if(ticket.status==='matched'){
            const match=matches.get(ticket.matchId)
            if(match?.status==='playing'){
              match.status='complete';match.finishedAt=now
              match.winner=match.players.find(player=>player.id!==ticket.playerId)?.id||null
            }
          }
          send(res,200,{ok:true})
          return true
        }
      }
      const matchRoute=path.match(/^\/api\/matches\/([\w-]+)(?:\/(state|leave))?$/)
      if(matchRoute){
        const match=matches.get(matchRoute[1])
        if(!match){send(res,404,{error:'Match not found.'});return true}
        const part=matchRoute[2]
        if(!part&&req.method==='GET'){
          const playerId=parsedUrl.searchParams.get('player')
          if(!match.players.some(player=>player.id===playerId)){send(res,403,{error:'This player is not in the match.'});return true}
          send(res,200,publicMatch(match,playerId,now))
          return true
        }
        if(part==='state'&&req.method==='POST'){
          const data=await body(req)
          const player=match.players.find(item=>item.id===data.playerId)
          if(!player){send(res,403,{error:'This player is not in the match.'});return true}
          player.score=Math.max(player.score,Math.min(100_000,Math.floor(Number(data.score)||0)))
          player.kills=Math.max(player.kills,Math.min(10_000,Math.floor(Number(data.kills)||0)))
          player.shots=Math.max(player.shots,Math.min(20_000,Math.floor(Number(data.shots)||0)))
          player.done=player.done||data.done===true
          send(res,200,{ok:true})
          return true
        }
        if(part==='leave'&&req.method==='POST'){
          const data=await body(req)
          if(!match.players.some(player=>player.id===data.playerId)){send(res,403,{error:'This player is not in the match.'});return true}
          if(match.status==='playing'){
            match.status='complete';match.finishedAt=now
            match.winner=match.players.find(player=>player.id!==data.playerId)?.id||null
          }
          send(res,200,{ok:true})
          return true
        }
      }
      send(res,404,{error:'Matchmaking route not found.'})
      return true
    }catch(error){
      if(!res.headersSent)send(res,error.status||400,{error:error.message||'Unable to process matchmaking request.'})
      else res.end()
      return true
    }
  }
  return {handle}
}
