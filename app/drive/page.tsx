import Login from '../login'
import DrivePanel from './panel'
export const dynamic='force-dynamic'
export const metadata={title:'Rubaru · Google Drive',robots:{index:false,follow:false}}
export default function Drive(){

 return <Login><main className="drivePage">
 <div className="driveCard">
 <header><strong><img src="/rubaru/favicon.svg" width="34" height="34" alt=""/>Rubaru</strong><a href="/rubaru/">Chats</a></header>
 <h1>Google Drive</h1>
 <DrivePanel/>
 </div></main></Login>
}
