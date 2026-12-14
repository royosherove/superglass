import { lazy, Suspense, useSyncExternalStore } from 'react'
import { known, onKnownChanged } from '../../extend/known'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { useExtendUi } from './open'

const Body = lazy(() => import('./OfferCardBody'))

/** Whether the corner has something to stand for: an offer that this page has not answered, or the word on what an agent did. */
export function useOfferStands(): boolean {
  const list = useSyncExternalStore(onKnownChanged, known)
  const notNow = useExtendUi((s) => s.notNow)
  const notice = useExtendUi((s) => s.notice)
  const asks = list.some((entry) => entry.extension !== null && !entry.extension.accepted && !notNow.includes(entry.id))
  return asks || notice !== null
}

/**
 * The card that asks, for what an agent offered, and the word on what an agent did to something that was added.
 * Nothing of them is in the first download but this: the card itself is loaded when there is an offer this page
 * has not answered, or something to say. Not drawn while presenting or with the interface hidden; a picture and
 * a clip are of the stage alone, so it is in neither.
 */
export function OfferCard() {
  const stands = useOfferStands()
  const showUI = useUI((s) => s.showUI)
  const presenting = useUI((s) => s.presenting)
  if (!stands || !showUI || presenting) return null
  return (
    <Boundary name="Extension offer">
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </Boundary>
  )
}
