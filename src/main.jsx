import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import './board.css'
import './tv.css'
import './finance.css'
import './bots.css'
import './calendar.css'
import './plan.css'

// /tv is the bedroom wall board and stays dark. Set that before the first
// paint so the light app theme never flashes on the television.
const tv = window.location.pathname.startsWith('/tv')
if (tv) document.documentElement.classList.add('tv-mode')
document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tv ? '#070D1A' : '#f4f6f8')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
