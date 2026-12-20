'use client'
import {useEffect,useState} from 'react'
import {CheckCircle2,CloudOff,RefreshCw,ShieldCheck} from 'lucide-react'
import {rpc,type Status} from '../../lib/rubaru/client'
import {DriveSetup} from '../pieces'
const issues:Record<string,string>={
 linked:'Drive connected. Chat storage is unchanged.',
 duplicate:'This Google account is already connected.',
 mismatch:'Choose the same Google account to reconnect.',
 cancelled:'आपने अनुमति रोक दी या समय पूरा हो गया। दोबारा कोशिश करें।',
 original:'पहले वाले OAuth client और Google खाते का इस्तेमाल करें। Rubaru का पुराना फ़ोल्डर निजी और उपलब्ध होना चाहिए।',
 permission:'Drive API, टेस्ट यूज़र और Google की अनुमति जाँचें। फिर से कोशिश करें।',
 failed:'Google की अनुमति पूरी नहीं हुई। वेब क्लाइंट और Redirect URI जाँचकर इसी ब्राउज़र में फिर से कोशिश करें।'
}
export default function DrivePanel(){
 const [status,S]=useState<Status>(),[err,E]=useState(''),[info,I]=useState(''),[loading,L]=useState(true),[folder,F]=useState('')
 async function check(){
  L(true);E('');F('')
  try{
   const status:Status=await rpc({op:'status'})
   S(status)
   if(!status.admin||!status.canSetup||status.demo)return
   const result=await rpc({op:'verifyDrive',account:status.me})
   if(result.verified) F(result.folder)
  }catch(x){E(x instanceof Error?x.message:'Connection could not be verified')}
  finally{L(false)}
 }
 async function reconnect(){
  L(true);E('')
  try{const t=await rpc({op:'reconnect'});location.assign(t.url)}
  catch(x){E(x instanceof Error?x.message:'Could not reconnect');L(false)}
 }
 useEffect(()=>{
  const result=new URLSearchParams(location.search).get('result')
  if(result){
   if(Object.hasOwn(issues,result))I(issues[result])
   history.replaceState(null,'','/rubaru/owner')
  }
  check()
 },[])
 if(loading)return <p role="status">Checking Drive…</p>
 if(status&&!status.admin)return <p lang="hi">सिर्फ़ Rubaru के मालिक अपना Google Drive जोड़ सकते हैं। चैट के लिए आपको अपनी Drive जोड़ने की ज़रूरत नहीं है।</p>
 if(status&&!status.canSetup)return <p role="alert">The site’s credential store is unavailable. No Drive permission has been requested.</p>
 return <div className="stack">
 <div className={'driveState'+(folder?' connected':'')}>{folder?<CheckCircle2/>:<CloudOff/>}<b>{folder?'Connected and verified':status?.demo?'Not connected':'Could not verify access'}</b></div>
 {info&&<p role="alert" lang="hi">{info}</p>}
 {err&&<p role="alert">{err}</p>}
 {folder&&<><p lang="hi">Google ने Rubaru को आपके निजी फ़ोल्डर में फ़ाइलें पढ़ने और जोड़ने की अनुमति दी है। डेमो चैट इसी ब्राउज़र में रहेंगी।</p>
 <a href={'https://drive.google.com/drive/folders/'+encodeURIComponent(folder)} target="_blank" rel="noreferrer">Open Rubaru · private chats</a>
 <a className="primary" href="/rubaru/">Open Rubaru</a></>}
 {!status?.demo&&<button className="pale" onClick={check}><RefreshCw size={17}/>Check connection</button>}
 {status&&!status.demo&&!folder&&<button className="primary" onClick={reconnect}>Reconnect with Google</button>}
 {status?.demo?<DriveSetup available/>:status&&<details><summary>Update OAuth client file</summary><DriveSetup available/></details>}
 <small className="driveNote"><ShieldCheck size={17}/> कभी भी पासवर्ड या JSON फ़ाइल चैट में न भेजें।</small>
 </div>
}
