import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {createMatchmakingApi} from './matchmaking-server.mjs'

function matchmaking(){
  const api=createMatchmakingApi()
  const attach=server=>server.middlewares.use((req,res,next)=>{
    api.handle(req,res).then(handled=>{if(!handled)next()}).catch(next)
  })
  return {name:'wildmark-matchmaking',configureServer:attach,configurePreviewServer:attach}
}

export default defineConfig({
  root: 'frontend',
  base: './',
  plugins: [react(),matchmaking()],
  server: {
    // Game logic, models and fonts live alongside the frontend directory.
    fs: {allow: [import.meta.dirname]},
  },
  build: {
    target: 'es2020',
    outDir: '../dist',
    emptyOutDir: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {output: {inlineDynamicImports: true}},
  },
})
