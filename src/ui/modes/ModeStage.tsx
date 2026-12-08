import { KeepingBadge } from '../chrome/KeepingBadge'
import { useFootLineStands } from '../chrome/leanStands'
import { ModeSwitch } from '../chrome/ModeSwitch'
import { useWhereKept } from '../chrome/useKeeping'
import { Toolbar, ToolbarGroup } from '../kit'
import { useTakenByMode } from './parts'
import { KEPT_FROM_TOP_BAR } from './words'
import './modes.css'

/**
 * What the top bar holds that stays on screen in the distraction-free build, which has the bar away: the 2D
 * and 3D switch, and, for as long as work would be lost, the warning that says so (a sentence that says work
 * will be lost is never taken off the screen). Both are the top bar's own controls, drawn a second time and
 * written once. They stand in a floating bar at the stage's bottom left: the legend's corner, which the mode
 * has emptied, on the row of the view bar. The row around the bar is as wide as the stage, so that the bar can
 * ask how much room the stage has beside the view bar (./modes.css).
 */
function TopBarKept() {
  const workWouldBeLost = useWhereKept().tone === 'risk'
  return (
    <div className="modes-stage-row">
      <Toolbar className="modes-stage" aria-label={KEPT_FROM_TOP_BAR}>
        <ToolbarGroup className="modes-stage__view">
          <ModeSwitch />
        </ToolbarGroup>
        {workWouldBeLost && (
          <ToolbarGroup>
            <KeepingBadge />
          </ToolbarGroup>
        )}
      </Toolbar>
    </div>
  )
}

/** The stage's corner in the distraction-free build. Nothing is drawn while the top bar is there, or while the whole interface is hidden; nor while the foot line of the simple UI stands, which holds "3D" and the warning itself. */
export function ModeStage() {
  const topBarTaken = useTakenByMode('topBar')
  const inFootLine = useFootLineStands()
  return topBarTaken && !inFootLine ? <TopBarKept /> : null
}
