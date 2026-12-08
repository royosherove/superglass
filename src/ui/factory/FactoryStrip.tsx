import { startViewLifecycle } from './lifecycle'
import { RestChip } from './picture/RestChip'
import { RunChip } from './RunChip'
import { ScenarioPicker } from './ScenarioPicker'
import { VisitedArrows } from '../visited/Arrows'
import { ViewTabs } from './ViewTabs'
import './factory.css'

// A view is entered and left whether or not the interface is on screen (a story is presented with the chrome
// put away), so that is followed from here on and not from a component (lifecycle.ts): the interface, the open
// view, and a view that registers its parts while it is the open one.
startViewLifecycle()

/**
 * The strip under the top bar, in the AI factory interface only (docs/design/ai-factory-core.md, 1.2 and 1.3):
 * the view tabs at the left, the scenario picker beside them, the run chip at the right. One row of 36 px; the
 * app shell gives it its place and its hairline.
 */
export function FactoryStrip() {
  return (
    <div className="factory-strip" data-testid="factory-strip">
      <ViewTabs />
      <VisitedArrows />
      <ScenarioPicker />
      <RestChip />
      <RunChip />
    </div>
  )
}
