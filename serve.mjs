// Serve the standalone game only. LAN access is opt-in.
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {readFile} from 'node:fs/promises'
import {createMatchmakingApi} from './matchmaking-server.mjs'

const lan=process.argv.includes('--lan')
const host=process.env.HOST||(lan||process.argv.includes('--host')||process.env.VERCEL?'0.0.0.0':'127.0.0.1')
const port=Number(process.env.PORT||4173)
const game=new URL('./index.html',import.meta.url)
const matchmaking=createMatchmakingApi()
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://wildmark.local')
  if(await matchmaking.handle(req,res,url))return
  const path=url.pathname
  if(!['GET','HEAD'].includes(req.method)||!['/','/index.html'].includes(path)){
    res.writeHead(404).end()
    return
  }
  try{
    const page=await readFile(game)
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'})
    res.end(req.method==='HEAD'?undefined:page)
  }catch{
    res.writeHead(500).end('Build the game with npm run build first.')
  }
})
server.listen(port,host,()=>{
  console.log('Play Wildmark at http://127.0.0.1:'+port)
  if(lan||host==='0.0.0.0'){
    console.log('On the same Wi-Fi, open the address for your local network.')
    for(const [name,items] of Object.entries(networkInterfaces())){
      for(const item of items){
        if(item.family==='IPv4'&&!item.internal)console.log(name+'  http://'+item.address+':'+port)
      }
    }
  }
  console.log('Press Ctrl+C to stop.')
})
