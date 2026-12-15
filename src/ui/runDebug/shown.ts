import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { onCommandRan } from '../../commands/registry'
import { factoryGraph, useRun } from '../../factory'
import { useDoc } from '../../store/docStore'
import { putCardAway, useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import { runOnStage } from '../factory/readout'
import { partShown } from '../modes/parts'

/**
 * Whether the card that steps a piece of work is on the stage: the ONE rule, read by the card, by its command
 * and by the playback bar's button.
 *
 * It comes as a run is played, with nothing to switch on: when a run plays, when it is
 * stepped by a key or a button of the bar, when it stops at a breakpoint or by a debugger's step, and when its
 * own command asks for it. It stays until the run is taken back to its start or leaves the stage, and until
 * it is put away, which the tab keeps (`useRunDebug.cardAway`). A view that puts the playhead somewhere by
 * itself as it opens (Observe reads a run from its end) brings no card: nobody pressed anything.
 *
 * It stands on the playback bar, so it is on the page only where that bar is: in the AI factory interface with
 * the interface shown, never while presenting or while a picture is made. And never while a tutorial's card is
 * on the stage: the lesson's own card leads there, with the room of the stage its tasks were written and filmed
 * with (with this card beside it the lesson's card lay over the selection's bar). Nor in the view Phases: the
 * drawing there is fitted to the stage with the phases' window on it, and the card's room at the foot would
 * push shapes of the floor under the window.
 */

/** True while a tutorial's card is on the stage: a task in hand, a lesson left or ended, its drawing on its way. */
export function lessonLeads(): boolean {
  return useTutorial.getState().phase !== 'none'
}

/** True from the moment the run was played, stepped or stopped, or the card was asked for; false again at the run's start and with no run. */
const useCame = create<{ came: boolean }>()(() => ({ came: false }))

function note(came: boolean): void {
  if (useCame.getState().came !== came) useCame.setState({ came })
}

/** The same fact for a component that says how the run stands: whether a person has the run in hand. */
export const useRunInHand = (): boolean => useCame((state) => state.came)

/** The commands of the playback bar that step a run by hand: each brings the card, as Play does. */
const STEPS_BY_HAND: ReadonlySet<string> = new Set(['run.stepForward', 'run.stepForward.page', 'run.stepBack', 'run.stepBack.page'])

useRun.subscribe((state, prev) => {
  if (state.run === null) note(false)
  else if (state.playing && !prev.playing) note(true)
})
useRunDebug.subscribe((state, prev) => {
  if (state.stopped !== null && state.stopped !== prev.stopped) note(true)
})
onCommandRan((id) => {
  if (STEPS_BY_HAND.has(id)) note(true)
  else if (id === 'run.restart') note(false)
})

/** True while the card is on the stage. */
export function cardOnStage(): boolean {
  const ui = useUI.getState()
  if (ui.appMode !== 'factory' || ui.factoryView === 'phases' || ui.presenting || ui.exporting || !partShown('playbackBar', ui) || lessonLeads()) return false
  return !useRunDebug.getState().cardAway && useCame.getState().came && runOnStage(useRun.getState().run, factoryGraph())
}

function onAnyChange(listener: () => void): () => void {
  const offs = [useUI.subscribe(listener), useRunDebug.subscribe(listener), useCame.subscribe(listener), useRun.subscribe(listener), useDoc.subscribe(listener), useTutorial.subscribe(listener)]
  return () => offs.forEach((off) => off())
}

/** `cardOnStage` for a component: asked again whenever a store it reads changes. */
export function useCardOnStage(): boolean {
  return useSyncExternalStore(onAnyChange, cardOnStage)
}

/** A debugger's step was made: the card comes with it, as with a press of Play (a step of a telling writes no stop). */
export function cardComesWithAStep(): void {
  note(true)
}

/** Brings the card onto the stage where it is not, and puts it away where it is: what its command does. */
export function toggleCard(): void {
  const on = cardOnStage()
  putCardAway(on)
  if (!on) note(true)
}
