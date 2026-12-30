import { Suspense } from 'react'
import { useUI } from '../../store/uiStore'
import { fetchedBody } from '../kit'

const { Body } = fetchedBody(() => import('./LegendColoursBody'))

/**
 * The window of "Add a legend of the colours…". Mounted only while it is open, so every opening reads the drawing
 * anew, and its body is a chunk of its own that comes at the command's first run.
 */
export function LegendColoursDialog() {
  const open = useUI((s) => s.dialog === 'legendColours')
  return open ? (
    <Suspense fallback={null}>
      <Body />
    </Suspense>
  ) : null
}
