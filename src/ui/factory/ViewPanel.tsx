import { isBuiltInView, useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { useViewRests } from './picture/actions'
import { RestCard } from './picture/RestCard'
import { useFactoryViewParts } from './slots'
import { FACTORY_VIEW_INFO, viewName } from './views'
import './factory.css'

/**
 * The open view's own panel, for the side panel's third tab (docs/design/ai-factory-core.md, 1.2 and 1.6). It
 * fills the space it is given. A view with no panel (Build, whose panel is Design) has no such tab: the side
 * panel shows the tab only for a view that has registered a `Panel`, and this is nothing at all without one.
 */
export function ViewPanel() {
  const view = useUI((s) => s.factoryView)
  const { Panel } = useFactoryViewParts(view)
  // A view that runs the drawing rests while it is marked as not meant to run: one card says why (./picture).
  const rests = useViewRests(view)
  if (!Panel) return null
  const name = isBuiltInView(view) ? FACTORY_VIEW_INFO[view].name : viewName(view)

  return (
    <div className="factory-viewpanel" data-view={view} data-testid="view-panel">
      <Boundary key={view} name={`${name} panel`}>
        {rests ? <RestCard /> : <Panel />}
      </Boundary>
    </div>
  )
}
