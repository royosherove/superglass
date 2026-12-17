import { flushSync } from 'react-dom'
import { currentDoc, toast } from '../../commands/context'
import { runCommand, shortcutLabel } from '../../commands/registry'
import { changesFrom, sameInEveryPhase, takenBackFrom } from '../../model/laterSaid'
import { phasesOf, planRemovePhase, planSetPhaseOf } from '../../model/phases'
import type { MergeInto, PhaseInput } from '../../model/phases'
import type { ArchDocument, ID, Phase } from '../../model/types'
import { showPropertiesRow } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { isEdgeShown, isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { ABOUT_FOLD } from '../aws/standsFor/open'
import { unfold } from '../factory/build/panel/fieldParts'
import { FACTORY_VIEW_INFO } from '../factory/views'
import { shapeName } from '../wrap/words'
import { chipCornerNow, nextRound } from './chipCorner'
import { staysHereForPhases, inViewOfPhases, phaseHoldsIn, phaseOnStage, VIEW_OF_PHASES } from './hold'
import { askRemoval, freshSettled, keyboardOnBar, MARK_ROW, nameFresh, rename, showFirstCard } from './store'
import type { Mark } from './store'
import { placeWindow, seatChip, showWindow, usePhasesWindow } from './windowKept'
import { AS_IT_WAS, atTheEnd, FIRST_NAMES, leftAsItWas, nextName, nowAlways, nowComeInWith, nowGoneFrom, refusalSays, removedSays, sameInEverySays, takenBackSays } from './words'
import type { MarksSaid } from './words'

/**
 * What the bar's controls and the commands DO: each one press, one undo step, and a message that says what
 * happened (a new phase and its typed name are one step together: `addPhase`). A change the model refuses says
 * the model's own sentence (`why`) and changes nothing.
 */

export function phaseInHand(): Phase | undefined {
  const at = useUI.getState().phaseAt
  return phasesOf(currentDoc()).find((phase) => phase.id === at)
}

/** Lays inputs on the list of phases as ONE undo step. Answers the ids, or undefined after saying why not. */
function setPhases(inputs: PhaseInput[]): ID[] | undefined {
  const planned = useDoc.getState().setPhases(inputs)
  if (planned.ok) return planned.ids
  toast(refusalSays(planned.why), 'error')
  return undefined
}

/**
 * WHERE "SHOW THIS PHASE" GOES, the one rule: it stays where a phase holds the stage (./hold.ts) and from every
 * other view goes to the view Phases, through the view's own command.
 */
export function toWhereAPhaseHolds(): void {
  if (!phaseHoldsIn(useUI.getState())) void runCommand(FACTORY_VIEW_INFO[VIEW_OF_PHASES].command)
}

/** To the view "Phases", through the view's own command, from everywhere else. */
function toViewOfPhases(): void {
  if (!inViewOfPhases(useUI.getState())) void runCommand(FACTORY_VIEW_INFO[VIEW_OF_PHASES].command)
}

/**
 * `phase.start`: on a drawing with no phases, in the view "Phases" (its card says what phases are) or, in Basic,
 * where the person is, makes the first two as one undo step and puts the first card up: the second is in hand,
 * so that what is drawn next comes in with it; on a drawing with no shape the FIRST is, so that today's factory
 * is drawn into it. On a drawing that has phases it puts the keyboard on the bar, where a phase holds the stage.
 */
export function startPhases(): void {
  if (phasesOf(currentDoc()).length > 0) {
    toWhereAPhaseHolds()
    keyboardOnBar()
    return
  }
  if (!staysHereForPhases(useUI.getState())) toViewOfPhases()
  const nothingDrawn = Object.keys(currentDoc().nodes).length === 0
  const ids = setPhases(FIRST_NAMES.map((name) => ({ name })))
  if (!ids) return
  useUI.getState().showPhase(ids[nothingDrawn ? 0 : 1])
  showFirstCard(currentDoc().id)
  keyboardOnBar()
}

export function showPhase(id: ID | null): void {
  useUI.getState().showPhase(id)
}

/** Whether the phases' window stands over the stage: where a phase holds it, unless a person put the window away. */
export function windowInSight(): boolean {
  return phaseHoldsIn(useUI.getState()) && !usePhasesWindow.getState().away
}

/** `phase.window`: shows the window, in the view Phases: from another view it opens the view first. */
export function showWindowInView(): void {
  toWhereAPhaseHolds()
  showWindow()
}

/** `phase.windowMove`: the window in sight, and the keyboard on its grip: the arrow keys move it from there, and the window says so. */
export function moveWindowByKeys(): void {
  showWindowInView()
  keyboardOnBar('grip')
}

/** `phase.chipCorner`: what stays of a window put away goes one corner on from where it stands, clockwise; the keyboard stays where it was. */
export function chipToNextCorner(): void {
  seatChip(nextRound(chipCornerNow() ?? usePhasesWindow.getState().corner))
}

/** `phase.windowHome`: the window in sight, at its first place again. */
export function putWindowHome(): void {
  showWindowInView()
  placeWindow(null)
}

/**
 * Puts the keyboard on "Comes in with" or "Gone from" of what is selected: on the window's field where the
 * window is in sight, and everywhere else on the field's row in the options, by the app's one road to a field of them.
 */
export function keyboardOnMark(mark: Mark): void {
  if (windowInSight()) {
    keyboardOnBar(mark)
    return
  }
  // A shape's two rows stand in the fold "About it", which draws them only while it is open: opened now, so that the road finds the row.
  flushSync(() => unfold(ABOUT_FOLD))
  showPropertiesRow(MARK_ROW[mark])
}

/**
 * The next phase (1) or the one before (-1); from "all phases at once" the first or the last. AT AN END IT STAYS
 * AND SAYS SO (the last phase names what makes the next one): it never goes round and never makes a phase. One
 * rule for the two commands, the picker's arrows and its arrow keys where one name stands. The keyboard goes onto
 * the bar.
 */
export function stepPhase(by: 1 | -1): void {
  toWhereAPhaseHolds()
  const phases = phasesOf(currentDoc())
  const at = phases.findIndex((phase) => phase.id === useUI.getState().phaseAt)
  const to = at < 0 ? (by === 1 ? 0 : phases.length - 1) : at + by
  if (phases[to]) showPhase(phases[to].id)
  else if (phases[at]) toast(atTheEnd(phases[at].name, by))
  keyboardOnBar()
}

/**
 * A new phase after the last, taken in hand, with its name ready to be typed. THE PRESS OPENS ONE STEP of the
 * drawing's history, and the name's field closes it: with the name (`keepFresh`: the phase and its name are one
 * Undo) or by taking the phase back (`takeBackFresh`: Escape). Where a step is open already (a shape in hand) it
 * is its holder's to close: the phase joins it and stands from the press.
 */
export function addPhase(): void {
  toWhereAPhaseHolds()
  keepFresh()
  const store = useDoc.getState()
  const own = !store.inGesture()
  const before = useUI.getState().phaseAt
  if (own) store.begin()
  const ids = setPhases([{ name: nextName(phasesOf(currentDoc()).map((phase) => phase.name)) }])
  if (!ids) {
    if (own) store.cancel()
    return
  }
  showPhase(ids[0])
  if (own) nameFresh({ phase: ids[0], before })
  else rename(ids[0])
}

/**
 * The phase that "+" made stands from here: the step of its press closes, so the phase and the name it has are
 * ONE Undo. Where its name's field is left (Return on a name the model took, a press or a key elsewhere), where
 * that field is not drawn or its page is left (./PhaseBar.tsx) and before another "+".
 */
export function keepFresh(): void {
  if (freshSettled()) useDoc.getState().commit()
}

/**
 * Escape in the name's field of the phase that "+" made: the phase is taken back, whatever was typed. The step of
 * its press is cancelled: the drawing is as it was before the press, with nothing of the phase to undo or to redo,
 * and what was in hand before is in hand again. Where no phase is fresh from "+" (a phase that stood is renamed)
 * it does nothing.
 */
export function takeBackFresh(): void {
  const fresh = freshSettled()
  if (!fresh) return
  showPhase(fresh.before)
  useDoc.getState().cancel()
}

/** Gives a phase its typed name. False when the model refuses it (the field stays open on the name). */
export function nameIt(id: ID, name: string): boolean {
  const phase = phasesOf(currentDoc()).find((other) => other.id === id)
  if (!phase || phase.name === name.trim()) return true
  return setPhases([{ id, name }]) !== undefined
}

/** Moves the phase in hand one place earlier (-1) or later (1). */
export function movePhase(by: 1 | -1): void {
  const phases = phasesOf(currentDoc())
  const at = phases.findIndex((phase) => phase.id === useUI.getState().phaseAt)
  if (at >= 0) setPhases([{ id: phases[at].id, index: at + by }])
}

/**
 * Removes a phase after its question was answered, its changes merged into the phase before it or the phase
 * after it (no way: the only phase), and says what was deleted with it: Undo gives the phase and all of that back.
 * The phase that took the changes is then the one in hand: its drawing is what the removal was about.
 */
export function removePhase(id: ID, into?: MergeInto): void {
  const phases = phasesOf(currentDoc())
  const at = phases.findIndex((phase) => phase.id === id)
  const heir = into === undefined ? undefined : phases[at + (into === 'before' ? -1 : 1)]
  askRemoval(null)
  const removed = useDoc.getState().removePhase(id, into)
  if (removed.ok && heir) showPhase(heir.id)
  toast(removed.ok ? removedSays(phases[at]?.name ?? '', heir?.name, removed.deleted) : refusalSays(removed.why), removed.ok ? 'info' : 'error')
}

/** The question before the phase in hand is removed, or the model's sentence when it cannot be. */
export function askRemoveInHand(): void {
  const phase = phaseInHand()
  if (!phase) return
  const plan = planRemovePhase(currentDoc(), phase.id)
  if (plan.ok) askRemoval(phase.id)
  else toast(refusalSays(plan.why), 'error')
}

export function hasSelection(): boolean {
  const { selection } = useUI.getState()
  return selection.nodeIds.length + selection.edgeIds.length > 0
}

type Marks = { phase?: ID | null; until?: ID | null }
type Items = { nodes: readonly ID[]; edges: readonly ID[] }

function selected(): Items {
  const { selection } = useUI.getState()
  return { nodes: selection.nodeIds, edges: selection.edgeIds }
}

/** Whether any of these has left the stage: the store has held the stage to the phase again by the time this is asked. */
function someLeft(items: Items): boolean {
  const { edges } = currentDoc()
  return items.nodes.some((id) => !isNodeShown(id)) || items.edges.some((id) => !isEdgeShown(edges[id]))
}

/** Of the things chosen, those that can take the marks and those the model refuses them for: each is asked of the model's own plan. */
function sortedByPlan(items: Items, marks: Marks): { take: Items; refuse: Items } {
  const doc = currentDoc()
  const takes = (nodes: readonly ID[], edges: readonly ID[]): boolean => planSetPhaseOf(doc, { nodes, edges }, marks).ok
  const [nodes, edges] = [items.nodes.filter((id) => takes([id], [])), items.edges.filter((id) => takes([], [id]))]
  return { take: { nodes, edges }, refuse: { nodes: items.nodes.filter((id) => !nodes.includes(id)), edges: items.edges.filter((id) => !edges.includes(id)) } }
}

/**
 * Gives shapes and connectors of the open diagram a phase to come in with, or one to be gone from, as one undo
 * step for all of them, and says where they went when they left the stage with it. A thing that cannot take the
 * choice does not hold the others back (one press for a whole selection): they take it, and what was left as it
 * was is said and selected, so that it is found. Where nothing can take it, the model's own sentence says why.
 */
function setMarks(items: Items, marks: Marks, say: (said: MarksSaid) => string, press: (phases: readonly Phase[]) => Phase | undefined): void {
  const { setPhaseOf } = useDoc.getState()
  const whole = setPhaseOf(items, marks)
  const { take, refuse } = whole.ok ? { take: items, refuse: { nodes: [], edges: [] } } : sortedByPlan(items, marks)
  const result = whole.ok || take.nodes.length + take.edges.length === 0 ? whole : setPhaseOf(take, marks)
  if (!result.ok) {
    toast(refusalSays(result.why), 'error')
    return
  }
  const left = whole.ok ? '' : ` ${leftAsItWas(refuse.nodes.length, refuse.edges.length)}`
  if (!whole.ok) useUI.getState().select({ nodeIds: [...refuse.nodes], edgeIds: [...refuse.edges] })
  if (result.changed === 0) {
    toast(AS_IT_WAS + left)
    return
  }
  const phases = phasesOf(currentDoc())
  const chosen = marks.phase ?? marks.until ?? null
  toast(
    say({
      shapes: take.nodes.length,
      connectors: take.edges.length,
      phase: phases.find((phase) => phase.id === chosen && phase !== phases[0])?.name ?? null,
      press: someLeft(take) ? press(phases)?.name : undefined,
    }) + left,
  )
}

/** The selection, or the shapes given, come in with a phase. */
export function comeInWith(phase: ID, items: Items = selected()): void {
  setMarks(
    items,
    { phase },
    (said) => nowComeInWith(said, phasesOf(currentDoc())[0]?.name ?? ''),
    (phases) => phases.find((other) => other.id === phase),
  )
}

/** Gone from a phase (null: it stays). What left the stage is seen again in the phase before the one it is gone from. */
export function goneFrom(until: ID | null): void {
  setMarks(selected(), { until }, nowGoneFrom, (phases) => phases[phases.findIndex((other) => other.id === until) - 1])
}

export function thereAlways(): void {
  setMarks(selected(), { phase: null, until: null }, nowAlways, () => undefined)
}

/** True while a shape or a zone is selected: a command of shapes passes over the connectors. */
export function hasShapesSelected(): boolean {
  return selected().nodes.length > 0
}

/** The later phase that the stage draws: none with the first phase shown, with all phases at once and in a view that draws every phase. */
export function laterPhaseOnStage(): Phase | undefined {
  const phase = phaseOnStage()
  return phase !== undefined && phase.id !== phasesOf(currentDoc())[0]?.id ? phase : undefined
}

/** True where a selected shape changes from this phase on or, with no phase named, from any later phase on. */
export function selectionChanges(phase?: Phase): boolean {
  const doc = currentDoc()
  return selected().nodes.some((id) => changesFrom(doc, id).some((change) => phase === undefined || change.phase.id === phase.id))
}

/**
 * THE ONE ROAD of an act that writes what shapes say of later phases: one `apply`, so one undo step, which
 * writes the file itself whichever phase is shown, and one message about the shapes that it changed (`say`:
 * handed their names). Nothing is said where nothing changed.
 */
function writeLater(ids: readonly ID[], recipe: (draft: ArchDocument) => void, say: (names: string[], changed: ID[]) => string): void {
  const before = currentDoc()
  useDoc.getState().apply(recipe)
  const after = currentDoc()
  const changed = ids.filter((id) => after.nodes[id] !== before.nodes[id])
  if (changed.length > 0) toast(say(changed.map((id) => shapeName(after.nodes[id])), changed))
}

/**
 * Takes back what these shapes say from a phase on: from that phase on each is drawn as the phase before draws
 * it. The message names the phase while a later phase still says something of one of them.
 */
function takeBackFrom(ids: readonly ID[], phase: Phase): void {
  writeLater(ids, takenBackFrom(ids, phase.id), (names, changed) => {
    const still = changed.some((id) => changesFrom(currentDoc(), id).length > 0)
    return takenBackSays(names, still ? phase.name : undefined, shortcutLabel('edit.undo'))
  })
}

/** The press of "Take it back" in the options of one shape. */
export function takeBack(shapeId: ID, phaseId: ID): void {
  const phase = phasesOf(currentDoc()).find((one) => one.id === phaseId)
  if (phase) takeBackFrom([shapeId], phase)
}

/** That press for every selected shape and the later phase on the stage. */
export function takeBackShown(): void {
  const phase = laterPhaseOnStage()
  if (phase) takeBackFrom(selected().nodes, phase)
}

/** Every phase then draws the selected shapes as the later phase on the stage shows them; with none on the stage, as the file has them. */
export function sameInEvery(): void {
  const phase = laterPhaseOnStage()
  const ids = selected().nodes
  writeLater(ids, sameInEveryPhase(ids, phase?.id ?? null), (names) => sameInEverySays(names, phase?.name, shortcutLabel('edit.undo')))
}
