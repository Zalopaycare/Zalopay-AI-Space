import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// A tab left open over a deploy asks for page files of the old build, which are gone: load the new one.
// (Once per minute at most, so a real outage doesn't reload in a loop.)
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('zp-reloaded') || 0)
  if (Date.now() - last < 60_000) return
  e.preventDefault()
  sessionStorage.setItem('zp-reloaded', String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById('root')).render(<App />)
