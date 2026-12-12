import { lazy, Suspense } from 'react'
import { Boundary } from '../Boundary'
import { useNewPacks } from './raised'

const Body = lazy(() => import('./PackCardBody'))

/**
 * The card "New pack installed": a pack came into the workspace while the app was open. Nothing of it is in the
 * first download but this door and the few lines that keep whether a card stands: the card is loaded when one
 * does.
 */
export function PackCard() {
  const stands = useNewPacks((s) => s.card !== null)
  if (!stands) return null
  return (
    <Boundary name="New pack">
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </Boundary>
  )
}
