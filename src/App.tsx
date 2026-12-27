import { useEffect, useState } from 'react'
import { ChatList } from './components/ChatList'
import { ChatView } from './components/ChatView'
import { Toaster } from './components/ui'

const route = () => { const m = /^#\/c\/(.+)$/.exec(location.hash); return m ? decodeURIComponent(m[1]) : null }

export function App() {
  const [id, setId] = useState(route)
  useEffect(() => {
    const on = () => setId(route())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  useEffect(() => {
    // iOS overlays the keyboard instead of resizing the page; track the visible height ourselves.
    const v = window.visualViewport
    if (!v) return
    const fit = () => {
      const keyboard = innerHeight - v.height > 120 && v.scale === 1
      const s = document.documentElement.style
      if (keyboard) s.setProperty('--app-h', `${v.height}px`)
      else s.removeProperty('--app-h')
      s.setProperty('--safe-b', keyboard ? '0px' : 'env(safe-area-inset-bottom, 0px)')
      if (keyboard) scrollTo(0, 0)
    }
    v.addEventListener('resize', fit)
    return () => v.removeEventListener('resize', fit)
  }, [])
  return (
    <>
      {id ? <ChatView key={id} id={id} back={() => { location.hash = '#/' }} /> : <ChatList open={(c) => { location.hash = `#/c/${encodeURIComponent(c)}` }} />}
      <Toaster />
    </>
  )
}
