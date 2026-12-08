import { phaseFactChanged, registerBarPart, registerClosingSlide, registerPhaseFact } from '../phases/barParts'
import { BarNumber, RoadmapButton } from './BarParts'
import { useRoadmapChoice } from './choice'
import { ClosingTable } from './ClosingTable'
import { phaseFactNow } from './fact'
import { useRoadmapNumbers } from './numbers'
import { SHEET_TITLE } from './words'

/**
 * What the roadmap mounts on the phases' bar, through the bar's slot: the one number of the phase on the stage,
 * the button "Roadmap", the fact a plate says before a room and
 * the table that closes a walk through the phases.
 */

/** Mounts the roadmap's parts through the slot. Once, with the commands. */
export function mountOnBar(): void {
  registerBarPart({ id: 'roadmap.number', order: 10, render: () => <BarNumber /> })
  registerBarPart({ id: 'roadmap.open', order: 20, render: () => <RoadmapButton /> })
  registerPhaseFact(phaseFactNow)
  // The fact changes by itself, when the numbers stand and when another number is chosen: whoever drew it hears of it.
  useRoadmapNumbers.subscribe(phaseFactChanged)
  useRoadmapChoice.subscribe(phaseFactChanged)
  registerClosingSlide(SHEET_TITLE, () => <ClosingTable />)
}
