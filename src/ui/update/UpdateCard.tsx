import { lazy, Suspense, useEffect } from 'react'
import { useUI } from '../../store/uiStore'
import { useRunning } from '../../tutorials/running'
import { Boundary } from '../Boundary'
import { useOfferStands } from '../extend/OfferCard'
import { atRest } from './atRest'
import { updateNews, useUpdateNews } from './own'

const Body = lazy(() => import('./UpdateCardBody'))

/**
 * The card that says a newer version is out, with the command that updates this copy. Nothing of it is in the
 * first download but this door and the few lines that ask the page's own server once, when the page is at rest:
 * the card is loaded when there is news. It stands back while a dialog is open, someone presents, the interface is hidden or a tutorial
 * runs, and while an offer of an extension or its notice stands in the same corner.
 */
export function UpdateCard() {
  useEffect(() => atRest(updateNews.watch), [])
  const news = useUpdateNews((s) => s.card !== null)
  const away = useUI((s) => !s.showUI || s.presenting || s.dialog !== null)
  const tutorial = useRunning()
  const offer = useOfferStands()
  if (!news || away || tutorial || offer) return null
  return (
    <Boundary name="Newer version">
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </Boundary>
  )
}
