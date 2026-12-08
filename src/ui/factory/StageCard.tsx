import { useDoc } from '../../store/docStore'
import { isBuiltInView, useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { cx } from '../kit'
import { useViewRests } from './picture/actions'
import { useFactoryViewParts } from './slots'
import { FACTORY_VIEW_INFO, viewName } from './views'
import './factory.css'

/**
 * The open view's card on the stage (docs/design/ai-factory-core.md, 1.6): a floating card at the top left, at
 * most 360 px wide, under the breadcrumb while the diagram inside a shape is open. Nothing at all while the
 * view has no card. It carries `data-stage-bar`, so the selection toolbar keeps off it.
 */
export function StageCard() {
  const view = useUI((s) => s.factoryView)
  const inner = useDoc((s) => (s.doc.openDiagramId ?? null) !== null)
  const { Card } = useFactoryViewParts(view)
  // A view that rests has no card on the stage: the one card in its panel says why (./picture).
  const rests = useViewRests(view)
  if (!Card || rests) return null
  const name = isBuiltInView(view) ? FACTORY_VIEW_INFO[view].name : viewName(view)

  return (
    <section
      className={cx('factory-card', inner && 'factory-card--under-crumbs')}
      aria-label={`${name} view`}
      data-stage-bar=""
      data-testid="stage-card"
      data-view={view}
    >
      <Boundary key={view} name={`${name} card`}>
        <Card />
      </Boundary>
    </section>
  )
}
