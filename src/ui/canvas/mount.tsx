import { lazy, Suspense } from 'react'
import { CANVAS_COLOUR } from '../../scene/overlay/showProperties'
import { Boundary } from '../Boundary'
import { useCanvasColour, useGridColour } from './colourPanel'
import { GRID_COLOUR } from './gridStyleSaid'

/**
 * What the stage mounts of the canvas's two colour panels, and what the app loads of them at its start: nothing
 * but where each is open (./colourPanel.ts). A panel is seen only after it was asked for, so its code is a chunk
 * of its own that is loaded then.
 */
const Panel = lazy(() => import('./CanvasColourPanel'))
const GridPanel = lazy(() => import('./GridColourPanel'))

export function CanvasColourLayer() {
  const canvas = useCanvasColour((s) => s.at !== null)
  const grid = useGridColour((s) => s.at !== null)
  return (
    <>
      {canvas && (
        <Boundary name={CANVAS_COLOUR}>
          <Suspense fallback={null}>
            <Panel />
          </Suspense>
        </Boundary>
      )}
      {grid && (
        <Boundary name={GRID_COLOUR}>
          <Suspense fallback={null}>
            <GridPanel />
          </Suspense>
        </Boundary>
      )}
    </>
  )
}
