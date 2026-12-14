import { registerSlides, slideInHandChanged } from '../../commands/slides'
import type { Maker } from '../../commands/slides'
import { phasesOf } from '../../model/phases'
import type { Phase } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { closingSlideName, phaseFact } from './barParts'
import { phaseHoldsIn } from './hold'
import { showClosing, usePhaseBar } from './store'
import { afterLastPhase } from './words'

/**
 * WALKING THE PHASES BEFORE A ROOM. Presenting that begins where a phase holds the stage (./hold.ts: the view
 * Phases of AI factory) on a drawing with two phases or more shows the factory grow: a slide is a phase. It begins on the phase in hand, and on the first when none
 * is; "next" shows the phase after; after the last phase one more "next" shows the closing slide where one is
 * registered (./barParts.ts: the roadmap's table), and that holds; "back" leaves the closing slide, then goes a
 * phase back. Leaving presenting leaves the phase in hand. The keys are presenting's own (src/commands/present.ts):
 * this is the maker of its slides (src/commands/slides.ts), and the plate on the stage says the slide (./Plate.tsx).
 */

function phasesNow(): readonly Phase[] {
  return phasesOf(useDoc.getState().doc)
}

/** Where presenting walks the phases: where a phase holds the stage, with two phases or more. */
export function walksPhases(): boolean {
  return phaseHoldsIn(useUI.getState()) && phasesNow().length >= 2
}

/** Puts the closing slide up or takes it down, and tells whoever shows the slides: the bar's store is not among what they hear. */
function setClosing(up: boolean): void {
  if (usePhaseBar.getState().closing === up) return
  showClosing(up)
  slideInHandChanged()
}

/** What the line says of the phase on the stage: its one fact; none before a phase is in hand. */
function factOf(phase: Phase | undefined): string | undefined {
  return phase && phaseFact(phase.id)?.say
}

const walk: Maker = {
  begin: () => {
    setClosing(false)
    if (useUI.getState().phaseAt === null) useUI.getState().showPhase(phasesNow()[0].id)
  },
  end: () => setClosing(false),
  now: () => {
    const phases = phasesNow()
    const { phaseAt, showPhase } = useUI.getState()
    const at = phases.findIndex((phase) => phase.id === phaseAt)
    const slide = closingSlideName()
    const closing = usePhaseBar.getState().closing && slide !== null
    const last = at === phases.length - 1
    const goesOn = !closing && (!last || slide !== null)
    return {
      word: 'phase',
      count: phases.length,
      // The closing slide is no phase: it stands past the count, so the line says its own sentence and no "phase 3 of 3".
      at: closing ? phases.length + 1 : at + 1,
      name: closing ? undefined : phases[at]?.name,
      fact: closing ? afterLastPhase(slide) : factOf(phases[at]),
      canGoBack: closing || at > 0,
      empty: false,
      canGoOn: goesOn,
      next: () => {
        if (!goesOn) return false
        if (last) setClosing(true)
        else showPhase(phases[at + 1].id)
        return true
      },
      back: () => {
        if (closing) setClosing(false)
        else if (at > 0) showPhase(phases[at - 1].id)
      },
      first: () => {
        setClosing(false)
        showPhase(phases[0].id)
      },
      to: (place) => {
        const phase: Phase | undefined = phases[place - 1]
        if (!phase) return false
        setClosing(false)
        showPhase(phase.id)
        return true
      },
    }
  },
}

/** Registers the walk with presenting's slides. Called with the commands as the app starts. */
export function startWalking(): void {
  registerSlides(walksPhases, walk)
}
