import { createElement } from 'react'
import { phasesOf } from '../../../model/phases'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { registerBarPart, registerWindowSeat } from '../../phases/barParts'
import { roadmapShowsIn } from '../../roadmap/show'
import { registerFactoryView } from '../slots'
import { BarInRoom } from './BarInRoom'
import { Card } from './Card'
import { Chip } from './Chip'
import { Dock } from './Dock'
import { Present } from './Present'
import { keyboardOnTable } from './store'
import { beginHint } from './words'

/**
 * The view "Phases" of the AI factory interface: the stage as of the phase
 * in hand, the phases' window over it, every phase side by side. Loading this file registers the view's places;
 * the app loads it by itself (src/app/factoryViews.ts) and nothing else imports this folder.
 *
 * A view of its own and no second Build: it needs no run, has no side tab and no commands of its own (the
 * `phase.*` commands are the phases', src/ui/phases). `part: 'lead'` is said as Build says it: a run that is on
 * the stage when the view opens plays the lead here, so the run's chip says the lead's headline.
 *
 * THE DOCK starts open (240 px asked; the shell gives 200 in a low window) and holds the roadmap's table. While
 * the view is open "Show the roadmap" (the bar's button, the command) brings THAT table up and puts the keyboard
 * on its row in hand, in place of a sheet with the same table over it.
 */

/** "Show the roadmap" in this view: the dock is opened where it was closed, and the keyboard goes onto the table. */
function showInDock(): void {
  useUI.getState().setDock({ open: true })
  keyboardOnTable()
}

/** The status bar's sentence: on a drawing with no phases, where to begin. */
function hint(): string | null {
  return phasesOf(useDoc.getState().doc).length === 0 ? beginHint() : null
}

// "Present" stands in the phases' window after the roadmap's parts, through the window's slot.
registerBarPart({ id: 'phases.present', order: 30, render: () => createElement(Present) })

// Where a phase holds the stage in another view the window has the same seat: its word to the stage's room, with
// no fit of each phase (another phase there moves the drawing only as far as keeps its shapes clear of the window).
// And in every view, this one too, the chip that stands in a corner while a person has put the window away.
registerWindowSeat({ room: () => createElement(BarInRoom, { fitsEachPhase: false }), away: (phases) => createElement(Chip, { phases }) })

registerFactoryView('phases', {
  Card,
  Dock,
  dock: { open: true, height: 240 },
  hint,
  enter: () => roadmapShowsIn(showInDock),
  leave: () => roadmapShowsIn(null),
  part: 'lead',
})
