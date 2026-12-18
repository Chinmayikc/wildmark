// Serve the standalone game only. LAN access is opt-in.
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {readFile} from 'node:fs/promises'

const lan=process.argv.includes('--lan')
const port=Number(process.env.PORT||4173)
const game=new URL('./index.html',import.meta.url)
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0]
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
server.listen(port,lan?'0.0.0.0':'127.0.0.1',()=>{
  console.log('Play Wildmark at http://127.0.0.1:'+port)
  if(lan){
    console.log('On the same Wi-Fi, open the address for your local network.')
    for(const [name,items] of Object.entries(networkInterfaces())){
      for(const item of items){
        if(item.family==='IPv4'&&!item.internal)console.log(name+'  http://'+item.address+':'+port)
      }
    }
  }
  console.log('Press Ctrl+C to stop.')
})
