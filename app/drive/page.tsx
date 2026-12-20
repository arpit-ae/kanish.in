import Storage from './storage'
import {Exit} from '../login'
import DrivePanel from './panel'
export const dynamic='force-dynamic'
export const metadata={title:'Rubaru · Google Drive',robots:{index:false,follow:false}}
export default function Drive(){

 return <main className="drivePage">
 <div className="driveCard">
 <header><strong><img src="/rubaru/favicon.svg" width="34" height="34" alt=""/>Rubaru</strong><a href="/rubaru/">Chats</a></header>
 <h1>Owner dashboard</h1><Storage/><h2>Primary Drive connection</h2>
 <DrivePanel/><Exit/>
 </div></main>
}
