import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { bridge } from '../../../scene/bridge'
import { Frame } from './Frame'

/**
 * Where the film's frame stands: in an element of its own over the stage's canvas, with a root of its own, so
 * that it is there with the interface hidden as well (the card and the bars are not). `showFrame` when the Movie
 * view opens, `hideFrame` when it is left: nothing of the view stays on the stage.
 */

let shown: { host: HTMLElement; root: Root } | null = null
let waits: number | null = null

/** Puts the frame over the stage; where the stage is not drawn yet, as soon as it is. */
export function showFrame(): void {
  if (shown || typeof document === 'undefined') return
  const stage = bridge.root?.gl.domElement.parentElement
  if (!stage) {
    waits ??= requestAnimationFrame(() => {
      waits = null
      showFrame()
    })
    return
  }
  const host = document.createElement('div')
  host.className = 'movie-frame'
  host.setAttribute('aria-hidden', 'true')
  stage.appendChild(host)
  const root = createRoot(host)
  root.render(createElement(Frame, { stage }))
  shown = { host, root }
}

/** Takes the frame off the stage: nothing of the view is left on it. */
export function hideFrame(): void {
  if (waits !== null) cancelAnimationFrame(waits)
  waits = null
  if (!shown) return
  shown.root.unmount()
  shown.host.remove()
  shown = null
}
