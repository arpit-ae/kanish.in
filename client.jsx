import {createRoot} from 'react-dom/client'
import Home from './app/page'
import Demo from './app/demo/page'
import Drive from './app/drive/page'
const Page=location.pathname==='/rubaru/demo'?Demo:location.pathname==='/rubaru/drive'?Drive:Home
createRoot(document.getElementById('app')).render(<Page/>)
