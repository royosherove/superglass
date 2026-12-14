import { useUI } from '../../store/uiStore'
import { phaseFactChanged, registerBarPart, registerClosingSlide, registerPhaseFact } from '../phases/barParts'
import { BarNumber, RoadmapButton } from './BarParts'
import { useRoadmapChoice } from './choice'
import { ClosingTable } from './ClosingTable'
import { phaseFactNow } from './fact'
import { roadmapAtWork, useRoadmapNumbers } from './numbers'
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
  registerPhaseFact((phase) => (roadmapAtWork(useUI.getState()) ? phaseFactNow(phase) : null))
  // The fact changes by itself, when the numbers stand, when another number is chosen and where the roadmap rests
  // or is at work again: whoever drew it hears of it.
  useRoadmapNumbers.subscribe(phaseFactChanged)
  useRoadmapChoice.subscribe(phaseFactChanged)
  useUI.subscribe((now, before) => {
    if (roadmapAtWork(now) !== roadmapAtWork(before)) phaseFactChanged()
  })
  registerClosingSlide(SHEET_TITLE, () => <ClosingTable />)
}
