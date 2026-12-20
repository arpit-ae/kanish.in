import {Exit} from '../login'
import DrivePanel from './panel'
export const dynamic='force-dynamic'
export const metadata={title:'Rubaru · Google Drive',robots:{index:false,follow:false}}
export default function Drive(){

 return <main className="drivePage">
 <div className="driveCard">
 <header><strong><img src="/rubaru/favicon.svg" width="34" height="34" alt=""/>Rubaru</strong><a href="/rubaru/">Chats</a></header>
 <h1>Owner dashboard</h1><h2>Google Drive</h2>
 <DrivePanel/><Exit/>
 </div></main>
}
