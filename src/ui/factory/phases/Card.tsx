import { useEffect, useRef } from 'react'
import { phasesOf } from '../../../model/phases'
import { useDoc } from '../../../store/docStore'
import { CommandButton } from '../../chrome/CommandButton'
import { useCommand } from '../../chrome/useCommand'
import { usePhasesWindow } from '../../phases/windowKept'
import { HINTS } from '../../phases/words'
import { viewName } from '../views'
import { BarInRoom } from './BarInRoom'
import { Chip } from './Chip'
import { START, startSays, WHAT_PHASES_ARE } from './words'
import './phasesView.css'

/**
 * The card on a drawing with no phases: what phases are, and the ONE press that makes the first two (the command
 * `phase.start`, whose title and greyed state the button reads).
 *
 * The button takes the keyboard when the card comes up while the keyboard is on the page (the view opened from
 * the list of commands or the menu, a drawing opened in the view, an undo of the first press): Enter then makes
 * the phases, and no key had to find the button. Where a person put the keyboard it stays; a pointer's press on
 * the tab leaves it to the page, as the kit does everywhere.
 */
function Before() {
  const hasShapes = useDoc((s) => Object.keys(s.doc.nodes).length > 0)
  const start = useCommand(START)
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) row.current?.querySelector('button')?.focus()
  }, [])
  return (
    <div className="phv-card" data-state="none" data-testid="phases-card">
      <h2 className="phv-card__head">{viewName('phases')}</h2>
      <p className="phv-card__line">{WHAT_PHASES_ARE}</p>
      <div className="phv-card__row" ref={row}>
        <CommandButton command={START} label={HINTS.start} variant="primary">
          {start.title}
        </CommandButton>
      </div>
      <p className="phv-card__note">{startSays(hasShapes)}</p>
    </div>
  )
}

/**
 * What the view "Phases" stands in its card's place, at the top left of the stage.
 *
 * ON A DRAWING WITH NO PHASES it is `Before`.
 *
 * ON A DRAWING WITH PHASES everything of phases is in ONE window, drawn by the phases' own host over the stage
 * (src/ui/phases/PhaseBar.tsx): the card draws NOTHING a person sees while the window is in sight, and takes no
 * room (./phasesView.css). While a person has put the window away it is the chip that brings it back (./Chip.tsx).
 *
 * In every state on a drawing with phases it stays mounted with the two things the stage needs of the view
 * (./BarInRoom.tsx, which asks ./useFitOfPhase.ts): each phase is framed by its
 * own fit, in what the stage's room leaves of it: clear of the window and of a selection's pin
 * while the window is in sight, and of the band of a selection's tools always.
 */
export function Card() {
  const phases = useDoc((s) => phasesOf(s.doc))
  const away = usePhasesWindow((s) => s.away)

  if (phases.length === 0) return <Before />
  return (
    <>
      {away && <Chip phases={phases} />}
      <BarInRoom fitsEachPhase />
    </>
  )
}
