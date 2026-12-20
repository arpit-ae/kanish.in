const pub={"kty":"EC","x":"jxuaX8ILGxcuZRyvpvOmlRT63Z7W_OC5R07dszFiqzQ","y":"48FC8aKSneJCMb-iP-o9TX6OrUaDFEU3qiHO7kPvLyM","crv":"P-256"}
const site='https://kanish.in'
const reject=()=>new Response('Denied',{status:403})
export default {async fetch(req,env){
 if(req.headers.get('Origin')!==site||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return reject()
 try{
  const [proto,ticket,sig]=req.headers.get('Sec-WebSocket-Protocol').split(/, */)
  if(proto!=='rubaru'||ticket.length>512)return reject()
  const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  const key=await crypto.subtle.importKey('jwk',pub,{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,decode(sig),decode(ticket)))return reject()
  const {room,me,exp}=JSON.parse(new TextDecoder().decode(decode(ticket)))
  if(exp<Date.now())return reject()
  const headers=new Headers({Upgrade:'websocket','Sec-WebSocket-Protocol':'rubaru','X-User':me,'X-Expiry':String(exp)})
  return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch('https://room.local/',{headers})
 }catch{return reject()}
}}
export class RubaruRoom{
 constructor(ctx){this.ctx=ctx}
 fetch(req){
  const [client,server]=Object.values(new WebSocketPair())
  this.ctx.acceptWebSocket(server)
  server.serializeAttachment({me:req.headers.get('X-User'),exp:Number(req.headers.get('X-Expiry')),last:0})
  return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':'rubaru'}})
 }
 webSocketMessage(ws,str){
  const a=ws.deserializeAttachment(),now=Date.now()
  if(now>=a.exp)return ws.close(4001,'Renew')
  const credits=Math.min(30,(a.credits??30)+Math.max(0,now-a.last)/40)
  if(typeof str!=='string'||str.length>17000||credits<1)return
  let m;try{m=JSON.parse(str)}catch{return}
  if(!m||!['draft','sync','cancel'].includes(m.op)||typeof m.nonce!=='string'||!/^[a-f0-9-]{36}$/.test(m.nonce))return
  if(m.op==='draft'&&(typeof m.box!=='string'||!/^[a-zA-Z0-9+/]+=*$/.test(m.box)))return
  ws.serializeAttachment({...a,last:now,credits:credits-1})
  const out=JSON.stringify({op:m.op,nonce:m.nonce,author:a.me,box:m.op==='draft'?m.box:undefined})
  for(const peer of this.ctx.getWebSockets())if(peer!==ws){
   try{if(peer.deserializeAttachment().exp>now)peer.send(out);else peer.close(4001,'Renew')}catch{}
  }
 }
 webSocketClose(ws){try{ws.close()}catch{}}
}
