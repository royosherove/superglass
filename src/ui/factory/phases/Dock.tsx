import { X } from 'lucide-react'
import { phasesOf } from '../../../model/phases'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { useCommand } from '../../chrome/useCommand'
import { IconButton } from '../../kit'
import { showPhase } from '../../phases/actions'
import { keyboardOnBar } from '../../phases/store'
import { useRoadmapNumbers } from '../../roadmap/numbers'
import { PhaseLists } from '../../roadmap/PhaseLists'
import { RoadmapTable } from '../../roadmap/RoadmapTable'
import { HIDE_DOCK } from '../shellWords'
import { keyboardOnTableServed, usePhasesDock } from './store'
import { DOCK_BEFORE } from './words'
import './phasesView.css'

/**
 * The dock of the view "Phases": every phase side by side, one line a row, by the roadmap's own table
 * (src/ui/roadmap/RoadmapTable.tsx: the sheet "Roadmap" mounts the same one), and under it the lists of the
 * phase in hand. The row in hand is the phase on the bar; a press on a row, or Enter on it, shows that phase and
 * stays in the view; Escape gives the keyboard back to the bar. With no phase in hand no row is marked and no
 * lists stand. On a drawing with no phases it says in one line what will stand here.
 *
 * ITS x, at its head's right, where every dock of the app has it: it closes the dock (Y, the dock's edge and
 * "Roadmap" bring it back), on a drawing with phases and on one with none.
 */
export function Dock() {
  const hasPhases = useDoc((s) => phasesOf(s.doc).length > 0)
  const at = useUI((s) => s.phaseAt)
  const row = useRoadmapNumbers((s) => s.roadmap?.rows.find((one) => one.phase.id === at))
  const keyboard = usePhasesDock((s) => s.keyboard)
  if (!hasPhases)
    return (
      <div className="phv-dock phv-dock--before" data-testid="phases-dock">
        <p>{DOCK_BEFORE}</p>
        <HideDock />
      </div>
    )
  return (
    <div className="phv-dock" data-testid="phases-dock">
      <RoadmapTable inHand={at} form="line" keyboard={keyboard} onKeyboard={keyboardOnTableServed} onShow={showPhase} onLeave={keyboardOnBar} />
      {row && <PhaseLists row={row} />}
      {/* After the table on the page, at the head's right on the screen: the dock's first stop for Tab is its table. */}
      <HideDock />
    </div>
  )
}

/** The command that opens and closes the panel under the drawing: the x shows its key. */
const DOCK_COMMAND = 'factory.dock'

function HideDock() {
  const { chord } = useCommand(DOCK_COMMAND)
  return (
    <div className="phv-dock__tools">
      <IconButton size="sm" icon={<X />} label={HIDE_DOCK} shortcut={chord} onClick={() => useUI.getState().setDock({ open: false })} data-testid="phases-dock-hide" />
    </div>
  )
}
