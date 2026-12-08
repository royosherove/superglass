import { lazy, Suspense } from 'react'
import { CANVAS_COLOUR } from '../../scene/overlay/showProperties'
import { Boundary } from '../Boundary'
import { useCanvasColour } from './colourPanel'

/**
 * What the stage mounts of the canvas's colour panel, and what the app loads of it at its start: nothing but
 * where it is open (./colourPanel.ts). The panel is seen only after it was asked for, so its code is a chunk of
 * its own that is loaded then.
 */
const Panel = lazy(() => import('./CanvasColourPanel'))

export function CanvasColourLayer() {
  const open = useCanvasColour((s) => s.at !== null)
  if (!open) return null
  return (
    <Boundary name={CANVAS_COLOUR}>
      <Suspense fallback={null}>
        <Panel />
      </Suspense>
    </Boundary>
  )
}
