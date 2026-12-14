import { nameInMarks } from '../../api/labelSaid'
import { shortcutLabel } from '../../commands/registry'
import { phasesOf } from '../../model/phases'
import type { ArchDocument, Phase } from '../../model/types'
import { startNewDocument } from '../../persistence'
import { bridge } from '../../scene/bridge'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI, withView } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { rememberLeftIn } from '../../ui/canvas/takesTheStage'
import { whenFramed } from '../../ui/canvas/whenFramed'
import { viewName } from '../../ui/factory/views'
import { goToView } from '../../ui/inspector/views'
import { inViewOfPhases, VIEW_OF_PHASES } from '../../ui/phases/hold'
import { showWindow } from '../../ui/phases/windowKept'
import { loadSample, SAMPLES } from '../index'

/**
 * Opening an example (or a blank diagram) from the examples browser: swap the document, show it the way the
 * example says it opens, close the dialog and say what happened.
 *
 * Two things are deliberately left to their owners:
 * - Nothing here asks "are you sure?". Persistence watches for the document being replaced and keeps the
 *   outgoing one, to be brought back with File, Reopen previous (persistence/replace.ts).
 * - Nothing here frames the diagram. The stage frames a replaced document by itself and keeps that framing
 *   automatic, so the first switch to 3D frames the layers as well; an explicit fit from here would end that.
 *   The one move made from here is the one an example asks for (`SampleInfo.opens`, `showOpeningView`): its
 *   view mode, and the camera of the saved view it names. A view mode changed that way is given back to the
 *   diagram it was changed over when that diagram comes back: the stage's one listener remembers it
 *   (`rememberLeftIn` of ui/canvas/takesTheStage.ts).
 *
 * An example that has phases opens on its first phase, in the view that shows a drawing phase by phase
 * (`showFirstPhase`). A person whom that moved gets the interface and the view they were in back with the next
 * drawing that has no phases (`giveBackLater`).
 */

/**
 * The "Opened …" messages said here that may still be up, by the id the store holds them under: the browser
 * takes them down when it is opened again (`takeDownOpenedMessages`).
 */
const said = new Set<number>()

/** Says that an example was opened, and remembers the message so it can be taken down. */
function say(message: string): void {
  useUI.getState().toast(message, 'success')
  const up = useUI.getState().toasts
  // The store never hands an id out twice, so one it no longer holds is not worth remembering.
  for (const id of said) if (!up.some((toast) => toast.id === id)) said.delete(id)
  const mine = up.find((toast) => toast.message === message && toast.tone === 'success')
  if (mine) said.add(mine.id)
}

/**
 * Takes down what was said about the example opened last. The browser calls this as it opens: by then the
 * message is about a diagram on its way out, and messages are drawn over a dialog, at the bottom of the window
 * where the last row of cards is, so one left up would take the click meant for the card under it.
 *
 * It reaches a message for as long as the store holds it (a little over three seconds). The chrome may show it
 * a second or two longer; keeping every message from taking a dialog's clicks is the chrome's to do.
 */
export function takeDownOpenedMessages(): void {
  const ui = useUI.getState()
  for (const toast of ui.toasts) if (said.has(toast.id)) ui.dismissToast(toast.id)
  said.clear()
}

/** Packets and counters belong to the diagram they ran on; returns whether the data flow was playing. */
function resetDataFlow(): boolean {
  const sim = useSim.getState()
  const wasPlaying = sim.playing
  sim.stop()
  return wasPlaying
}

/**
 * Shows the open diagram the way the example `id` says it opens (`SampleInfo.opens`; docs/design/
 * ai-factory-spec.md, 2.11): the view mode it names, and then the camera of the saved view it names, when the
 * open diagram has a view of that name. Called once the example is the open diagram: by `openSample`, and at a
 * first run by the app's start.
 *
 * An example that does not say how it opens keeps the view mode the stage is in, and an id that is no
 * example's does nothing.
 *
 * The stage frames a replaced diagram by itself, the moment it is replaced, and answers a change of view mode
 * with a move of its own; the saved view is asked for after both, so it is what stays. A stage that is still
 * starting is waited for, and given the frames it takes to frame the diagram first (`whenFramed`). The wait ends
 * with nothing done when another diagram has come onto the stage, when the view is gone, or when the person has
 * chosen the other view mode meanwhile.
 */
export function showOpeningView(id: string): void {
  const opens = SAMPLES.find((sample) => sample.id === id)?.opens
  if (!opens) return
  useUI.getState().setViewMode(opens.mode)
  const name = opens.view
  if (name === undefined) return
  const opening = useDoc.getState().doc.id
  /** The view by that name of the diagram that was opened, or nothing once another diagram is on the stage. */
  const view = () => {
    const { doc } = useDoc.getState()
    return doc.id === opening ? doc.views.find((saved) => saved.name === name) : undefined
  }
  const now = view()
  if (!now) return
  if (bridge.camera) {
    void goToView(now)
    return
  }
  // Another diagram has come onto the stage meanwhile, or the view was removed: there is nothing to show.
  // And a person who has picked the other view mode while waiting has said what they want to see.
  whenFramed(
    () => (useUI.getState().viewMode === opens.mode ? view() : undefined),
    (saved) => void goToView(saved),
  )
}

/** Where a person is: the interface, and the view of AI factory that is open in it. */
type Place = Pick<UIState, 'appMode' | 'factoryView'>

/**
 * An example with phases moved the person to the view of phases. Gives them `before`, the interface and the view
 * they were in, back when a drawing with no phases next takes the stage (the next example, their own drawing
 * that returns): the view of phases would show it under an offer to add phases. A drawing with phases is shown
 * where they are, and the wait goes on. It ends with nothing done once the person goes to an interface or a
 * view themselves: they are where they chose to be.
 *
 * One wait at the most: a person can be moved again only from another place, and going there ended the wait.
 * The place is laid round the store's setters, as the move was: neither is the person's choice, so the browser
 * keeps neither for the next visit.
 */
function giveBackLater(before: Place): void {
  const end = () => {
    endAtAChoice()
    endAtADrawing()
  }
  const endAtAChoice = useUI.subscribe((now, was) => {
    if (now.appMode !== was.appMode || now.factoryView !== was.factoryView) end()
  })
  const endAtADrawing = useDoc.subscribe((now, was) => {
    if (now.doc.id === was.doc.id || phasesOf(now.doc).length > 0) return
    end()
    useUI.setState({ appMode: before.appMode, ...withView(before.factoryView) })
  })
}

/**
 * Shows the open drawing as of `first`, its first phase: in AI factory's view of phases, with the phases'
 * window in sight, since the message points at its arrows. Called once the example
 * is on the stage: the phase in hand is set back as a drawing takes the stage (ui/phases/hold.ts).
 *
 * @returns the place the person was moved from; null where they were in the view of phases already
 */
function showFirstPhase(first: Phase): Place | null {
  const ui = useUI.getState()
  const from = inViewOfPhases(ui) ? null : { appMode: ui.appMode, factoryView: ui.factoryView }
  if (from) {
    useUI.setState({ appMode: 'factory', ...withView(VIEW_OF_PHASES) })
    giveBackLater(from)
  }
  showWindow()
  useUI.getState().showPhase(first.id)
  return from
}

/** The interface's name, as the switch of the top bar says it. The simple UI's own words are fetched with that UI alone, so they are not read here: a row holds the two alike. */
const AI_FACTORY = 'AI factory'

/**
 * What is said of an example that opened on `first`, phase 1 of its `count` phases. A person who was moved
 * `from` another place also reads where they are, by the names on the screen: the view, and the interface where
 * that changed too. One who was there already reads nothing of a move.
 *
 * The form with the interface is the longest and the one a person of the simple UI meets first, coming from
 * Basic. It is worded short, so that it stands whole in the two lines that UI has for a message.
 */
export function openedOnFirstPhase(name: string, first: string, count: number, from: Place | null): string {
  const opened = `Opened ${name} on ${nameInMarks(first)}, phase 1 of ${count}`
  const arrows = 'The arrows beside the phase names show the next.'
  const view = `view “${viewName(VIEW_OF_PHASES)}”`
  if (!from) return `${opened}. ${arrows}`
  if (from.appMode === 'factory') return `${opened}. You are in the ${view}. ${arrows}`
  return `${opened}. You are in ${AI_FACTORY}, ${view}. ${arrows}`
}

function opened(doc: ArchDocument, name: string): string {
  // In the flat view a layered example looks like any other diagram: point at the key that lifts it apart.
  // An example that opens in 3D by itself is already there, so it is never said of that one.
  const key = shortcutLabel('view.3d')
  if (useUI.getState().viewMode === '2d' && doc.layers.length > 1 && key) {
    return `Opened ${name}. Press ${key} to see its ${doc.layers.length} layers in 3D.`
  }
  return `Opened ${name}`
}

/**
 * Puts `doc` on the stage in place of the open diagram, shows it by `show`, closes the dialog and says what
 * `says` answers then: the ONE opening of an example and of a drawing that was made for the person.
 */
function putOnStage(doc: ArchDocument, show: () => void, says: () => string): void {
  const ui = useUI.getState()
  const wasPlaying = resetDataFlow()
  const outgoing = useDoc.getState().doc.id
  const leftInMode = ui.viewMode
  useDoc.getState().setDocument(doc)
  // The stage has the new diagram and has framed it: now the view it asks for, which is what stays.
  show()
  // The diagram that was there is kept, and when it comes back it is shown in the view mode it was left in.
  if (useUI.getState().viewMode !== leftInMode) rememberLeftIn(outgoing, leftInMode)
  ui.openDialog(null)
  // Someone watching the data flow keeps watching it, on the new diagram.
  if (wasPlaying) useSim.getState().play()
  say(says())
}

/**
 * Replaces the current diagram with a fresh copy of an example, shown the way the example says it opens, and
 * on its first phase where it has phases. Returns false when there is no such example.
 */
export function openSample(id: string): boolean {
  const doc = loadSample(id)
  if (!doc) {
    useUI.getState().toast('That example could not be opened. Pick another one from the list.', 'error')
    return false
  }
  const name = SAMPLES.find((sample) => sample.id === id)?.name ?? doc.name
  const phases = phasesOf(doc)
  const first = phases.at(0)
  let from: Place | null = null
  putOnStage(
    doc,
    () => {
      showOpeningView(id)
      if (first) from = showFirstPhase(first)
    },
    () => (first ? openedOnFirstPhase(name, first.name, phases.length, from) : opened(doc, name)),
  )
  return true
}

/**
 * Replaces the current diagram with a drawing that was made for the person (from a pattern's answers, from an
 * import), in Build, and says `says` of it. It opens as an example opens and lands where one lands.
 */
export function openMade(doc: ArchDocument, says: string): void {
  putOnStage(
    doc,
    () => useUI.getState().setFactoryView('build'),
    () => says,
  )
}

/** Replaces the current diagram with an empty one. Persistence says so, and where the old one went. */
export function openBlank(): void {
  resetDataFlow()
  startNewDocument()
  useUI.getState().openDialog(null)
}
