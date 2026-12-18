// Browser-side measurement of the actual built game. No test hooks in the shipped app.
import {chromium} from 'playwright'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const file=pathToFileURL(resolve(process.argv[2] || 'index.html')).href
const quality=process.argv[3]||'auto'
if(!['auto','smooth','high'].includes(quality))throw new Error('Choose auto, smooth or high')
const channel=process.env.BROWSER_CHANNEL || (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined)
const browser=await chromium.launch({channel,headless:true,args:['--enable-unsafe-swiftshader']})
const profiles=[
  ['desktop',{viewport:{width:1366,height:768}}],
  ['phone',{viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true}]
]

async function measure(name,profile){
  const page=await browser.newPage(profile)
  page.on('pageerror',err=>console.error(err))
  await page.addInitScript(mode=>{
    localStorage.wildmarkGraphics=mode
    const gl=WebGL2RenderingContext.prototype
    const counters=window.perfCounts={triangles:0,draws:0,uploads:0}
    for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
      const original=gl[method]
      gl[method]=function(...args){
        const count=method.includes('Arrays')?args[2]:args[1]
        if(args[0]===4)counters.triangles+=count/3*(method.includes('Instanced')?args.at(-1):1)
        counters.draws++
        return original.apply(this,args)
      }
    }
    for(const method of ['texImage2D','texSubImage2D']){
      const original=gl[method]
      gl[method]=function(...args){
        if(args.at(-1) instanceof HTMLCanvasElement)counters.uploads++
        return original.apply(this,args)
      }
    }
  },quality)
  try{
    await page.goto(file)
    await page.waitForSelector('#splash',{state:'hidden',timeout:45000})
    const info=await page.evaluate(()=>{
      const canvas=document.querySelector('#view')
      const gl=canvas.getContext('webgl2')
      const info=gl.getExtension('WEBGL_debug_renderer_info')
      return {startupMs:Math.round(performance.now()),gpu:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL)}
    })
    console.log(name,quality,info)
    await page.waitForTimeout(1500)
    for(const phase of ['stationary','chase']){
      if(phase==='chase'){
        await page.keyboard.press('c')
        await page.waitForSelector('#chase[aria-pressed=true]')
      }
      const result=await page.evaluate(async()=>{
        const canvas=document.querySelector('#view')
        const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        const first=await tick(),delta=[]
        let previous=first
        const start={...window.perfCounts}
        while(previous-first<3200){
          const now=await tick()
          delta.push(now-previous)
          previous=now
        }
        delta.sort((a,b)=>a-b)
        const perFrame=k=>Math.round(100*(window.perfCounts[k]-start[k])/delta.length)/100
        return {
          fps:+(1000*delta.length/(previous-first)).toFixed(1),
          p95Ms:+delta[Math.floor(.95*delta.length)].toFixed(1),
          triangles:Math.round(perFrame('triangles')),draws:perFrame('draws'),canvasUploads:perFrame('uploads'),
          pixels:canvas.width+'×'+canvas.height
        }
      })
      console.log(name,phase,JSON.stringify(result))
    }
  }finally{await page.close()}
}
try{for(const [name,profile] of profiles)await measure(name,profile)}finally{await browser.close()}

