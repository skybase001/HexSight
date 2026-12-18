import { Tournaments } from './pages/Tournaments'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Dashboard } from './pages/Dashboard'
import './styles.css'
import { Schedule } from './pages/Schedule'
import { Winrate } from './pages/Winrate'
const pages: Record<string, React.ComponentType> = {
  '/': Schedule,
  '/schedule': Schedule,
  '/dashboard': Dashboard,
  '/tournaments': Tournaments,
  '/winrate': Winrate,
}
const Page = pages[window.location.pathname] ?? Schedule
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Page /></React.StrictMode>)
