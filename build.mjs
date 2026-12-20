import {build} from 'esbuild'
import {readFileSync as read,writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
const {outputFiles:[js]}=await build({entryPoints:['client.jsx'],bundle:true,write:false,jsx:'automatic',minify:true,define:{'process.env.NODE_ENV':'"production"'}})
const assets={'app.js':js.contents,'app.css':read('app/globals.css')}
for(const file of ['pattern.svg','favicon.svg','valley.svg','manifest.webmanifest','icon192.png','icon512.png'])assets[file]=read('public/'+file)
mkdirSync('dist',{recursive:true})
writeFileSync('dist/assets.js','export default '+JSON.stringify(Object.fromEntries(Object.entries(assets).map(([k,v])=>[k,gzipSync(v,{level:9}).toString('base64')]))))
await build({external:['cloudflare:workers'],entryPoints:['edge.js'],bundle:true,format:'esm',minify:true,keepNames:true,outfile:'dist/worker.mjs'})
