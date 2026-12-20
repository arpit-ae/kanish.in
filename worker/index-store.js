// Only called over the private VAULT binding. Chat membership is checked by act().
export function indexOp(storage,op,v){
 const sql=storage.sql
 const run=(q,...args)=>sql.exec(q,...args).toArray()
 run('CREATE TABLE IF NOT EXISTS directory(uid TEXT PRIMARY KEY, email TEXT, display TEXT, joined INTEGER, login INTEGER)')
 run('CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, kind TEXT, room TEXT, uid TEXT, pair TEXT UNIQUE, nonce TEXT UNIQUE, at INTEGER, body TEXT)')
 run('CREATE INDEX IF NOT EXISTS chronology ON items(kind,room,at DESC)')
 run("CREATE UNIQUE INDEX IF NOT EXISTS profiles ON items(uid) WHERE kind='user'")
 run('CREATE TABLE IF NOT EXISTS member(uid TEXT, room TEXT, PRIMARY KEY(uid,room))')
 const get=(q,...args)=>run(q,...args).map(x=>JSON.parse(x.body))
 const read=id=>get('SELECT body FROM items WHERE id=?',id)[0]||null
 if(op==='login'){
  run('INSERT INTO directory VALUES(?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET email=excluded.email,display=excluded.display,login=excluded.login',v.uid,v.email,v.name,v.now,v.now)
  return true
 }
 if(op==='directory'){
  const rows=run('SELECT d.uid,d.email,d.display,d.joined,d.login,json_extract(json_extract(i.body,\'$.data\'),\'$.name\') AS name FROM directory d LEFT JOIN items i ON i.uid=d.uid AND i.kind=\'user\' WHERE d.uid>? ORDER BY d.uid LIMIT 51',v.after)
  return {rows:rows.slice(0,50),next:rows.length>50?rows[49].uid:null,total:run('SELECT COUNT(*) AS n FROM directory')[0].n}
 }
 if(op==='read')return read(v.id)
 if(op==='list'){
  const {tags:t,limit,users,offset}=v
  let rows=[]
  if(t.type==='user'){
   const ids=users||[t.uid]
   if(ids.length)rows=get("SELECT body FROM items WHERE kind='user' AND uid IN ("+ids.map(()=>'?').join(',')+")",...ids)
  }else if(t.type==='room'){
   if(t.pair)rows=get('SELECT body FROM items WHERE pair=?',t.pair)
   else rows=get('SELECT i.body FROM member m JOIN items i ON i.id=m.room WHERE m.uid=? ORDER BY i.at DESC LIMIT ? OFFSET ?',v.me,limit+1,offset)
  }else if(t.nonce)rows=get('SELECT body FROM items WHERE nonce=?',t.room+':'+t.author+':'+t.nonce)
  else rows=get("SELECT body FROM items WHERE kind='post' AND room=? ORDER BY at DESC,id DESC LIMIT ? OFFSET ?",t.room,limit+1,offset)
  return {rows:rows.slice(0,limit),next:rows.length>limit?String(offset+limit):undefined}
 }
 if(op==='patch'){
  const r=read(v.id)
  if(!r)return null
  const tags={...r.tags,...v.tags}
  for(const k of Object.keys(v.tags))if(k==='latest'||/^r[a-f0-9]{24}$/.test(k))tags[k]=String(Math.max(+r.tags[k]||0,+tags[k]))
  const updated={...r,tags,modified:Date.now(),data:v.data??r.data}
  run('UPDATE items SET body=? WHERE id=?',JSON.stringify(updated),r.id)
  return updated
 }
 if(op==='create'){
  const t=v.tags,nonce=t.nonce?t.room+':'+t.author+':'+t.nonce:null
  return storage.transactionSync(()=>{
   run('INSERT OR IGNORE INTO items VALUES(?,?,?,?,?,?,?,?)',v.id,t.type,t.room||null,t.uid||null,t.pair||null,nonce,v.at,JSON.stringify(v))
   const saved=read(v.id)||get('SELECT body FROM items WHERE pair=? OR nonce=? OR uid=?',t.pair||null,nonce,t.uid||null)[0]
   if(saved?.tags.type==='room')for(const id of JSON.parse(saved.data).people)run('INSERT OR IGNORE INTO member VALUES(?,?)',id,saved.id)
   return saved
  })
 }
 throw Error('Invalid operation')
}
