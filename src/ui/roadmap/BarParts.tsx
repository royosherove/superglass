import { useSyncExternalStore } from 'react'
import { ROADMAP_NUMBERS } from '../../api/roadmapText'
import { useUI } from '../../store/uiStore'
import { Button, Select, Tooltip } from '../kit'
import { useFactDrawn } from '../phases/factDrawn'
import { useRoadmapChoice } from './choice'
import { phaseFactNow } from './fact'
import { roadmapAtWork, roadmapStanding, useRoadmapNumbers } from './numbers'
import './roadmap.css'
import { showRoadmap } from './show'
import { NUMBER_LABEL, ROADMAP_BUTTON, ROADMAP_BUTTON_TIP } from './words'

/**
 * The one number of the phase ON THE STAGE: "Done 42 a day, was 16 a day (better)". A press lists the three
 * numbers of the phase and chooses which one stands here. Under it, in words a room reads without a pointer,
 * which scenario it is from. Nothing while every phase is drawn at once, where the window draws no fact
 * (../phases/factDrawn.ts) and where the roadmap rests (./numbers.ts); while the numbers are worked out, and for a
 * phase that has none, a sentence that says so.
 */
export function BarNumber() {
  const phase = useUI((s) => s.phaseHolds?.phase ?? null)
  const standing = useSyncExternalStore(useRoadmapNumbers.subscribe, roadmapStanding)
  const which = useRoadmapChoice((s) => s.which)
  const factDrawn = useFactDrawn()
  const atWork = useUI(roadmapAtWork)
  if (phase === null || !factDrawn || !atWork) return null
  const fact = phaseFactNow(phase, which)
  const numbers = standing?.rows.find((row) => row.phase.id === phase)?.ran
  return (
    <span className="roadmap-fact">
      <span className="roadmap-number" role="status" data-roadmap="number">
        {numbers ? (
          <Select size="sm" aria-label={NUMBER_LABEL} value={which} options={ROADMAP_NUMBERS.map(({ id }) => ({ value: id, label: phaseFactNow(phase, id).say }))} onChange={useRoadmapChoice.getState().choose} />
        ) : (
          fact.say
        )}
      </span>
      {fact.from && (
        <span className="roadmap-fact__from" data-roadmap="from">
          {fact.from}
        </span>
      )}
    </span>
  )
}

/** The button "Roadmap": it shows the roadmap (./show.ts: the sheet, or the place that holds the table in its stead). Not drawn where the roadmap rests. */
export function RoadmapButton() {
  const atWork = useUI(roadmapAtWork)
  if (!atWork) return null
  return (
    <Tooltip content={ROADMAP_BUTTON_TIP}>
      <Button size="sm" onClick={showRoadmap} data-roadmap="open">
        {ROADMAP_BUTTON}
      </Button>
    </Tooltip>
  )
}
