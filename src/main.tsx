import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow-semi-condensed/500.css'
import '@fontsource/barlow-semi-condensed/600.css'
import '@fontsource/barlow-semi-condensed/700.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/shell.css'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { setConsoleFunction } from 'three'
import { boot } from './app/boot'
import { leanAsked } from './app/leanFolder'
import App from './App'
import { drawApart } from './art/drawn'
import { workspaceAwaited } from './remote'

// react-three-fiber 9 still builds a THREE.Clock, which three r187 announces as deprecated on every start. That
// line is about their code, not ours: leave it out so a real warning stands out, and print everything else the way
// three.js does itself. To be removed when react-three-fiber has moved to THREE.Timer.
setConsoleFunction((type, message, ...params) => {
  if (type === 'warn' && message.startsWith('THREE.Clock:')) return
  const trace = params[0] as { isStackTrace?: boolean; getError?: (message: string) => Error } | undefined
  if (type !== 'log' && trace?.isStackTrace && trace.getError) console[type](trace.getError(message))
  else console[type](message, ...params)
})

// From here on an SVG picture of a drawing is drawn in a hidden frame apart from this page, where the browser gives one.
drawApart()

// `?kit=1` opens the UI kit gallery instead of the app (for working on the components in isolation).
const showKit = new URLSearchParams(window.location.search).has('kit')
// oxlint-disable-next-line react/only-export-components -- the entry file exports nothing: there is no module here for fast refresh to keep
const Gallery = lazy(() => import('./ui/kit/Gallery'))

if (showKit) {
  const theme = new URLSearchParams(window.location.search).get('theme')
  if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme
} else {
  boot()
}

function draw(): void {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {showKit ? (
        <Suspense fallback={null}>
          <Gallery />
        </Suspense>
      ) : (
        <App />
      )}
    </StrictMode>,
  )
}

// A page that starts in the simple UI (UI-v2) is drawn when its two lines have come, or have not: `boot()` asked
// for them, so its first frame holds them and never the classic top. A page that asked for the newest diagram of
// its workspace is drawn when that diagram stands on the stage, or will not: its first frame is never the empty
// diagram that the workspace's one then replaces. Every other page is drawn at once.
const awaited = [leanAsked(), workspaceAwaited()].filter((ask) => ask !== null)
if (awaited.length > 0) void Promise.all(awaited).then(draw)
else draw()
