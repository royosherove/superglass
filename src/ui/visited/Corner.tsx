import { useUI } from '../../store/uiStore'
import { PAIR } from '../../visited/words'
import { Toolbar } from '../kit'
import { ArrowPair } from './Arrows'

/**
 * Basic's two arrows: the pair in a bar of its own at the stage's top left corner, with the breadcrumb directly
 * after it. Basic has no strip of views to hold them. It draws nothing in AI factory, whose pair stands in the
 * strip, and it goes with the rest of the interface and during a capture, as the breadcrumb does.
 */
export function VisitedCorner() {
  const shown = useUI((s) => s.appMode === 'basic' && s.showUI && !s.exporting)
  if (!shown) return null
  return (
    <Toolbar className="visited-arrows visited-corner" aria-label={PAIR}>
      <ArrowPair />
    </Toolbar>
  )
}
