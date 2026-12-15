import { toast } from '../../commands/context'
import { openScenario } from '../../factory/runStore'
import { newsOf, phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, ID, Phase, Selection } from '../../model/types'
import { sameIds } from '../../scene/interaction/marquee'
import { bringIntoView } from './arrive'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AnyView, FactoryView, PhaseHolds, UIState } from '../../store/uiStore'
import { phaseRemembered, rememberPhase } from './remembered'
import { storyMisfit } from './story'
import { connectorGone } from './there'
import { showWindow } from './windowKept'
import { allOfPhaseShows, comesInWith, everythingOf, goneFrom, showingWhereComes, showingWhereStill } from './words'

/**
 * WHAT HOLDS THE STAGE TO THE PHASE IN HAND. One subscriber, started once with the commands: it asks the model's
 * `thereIn` for the open diagram again whenever the document, the phase in hand, the open diagram, the view or
 * the interface changes, and hands the answer to the store (`useUI.holdPhase`, the only writer of the phase's
 * set). It writes no clause of what is there as of a phase: that is the model's one rule.
 *
 * WHERE A PHASE HOLDS: in Basic and in the views of AI factory that `HOLDS_IN` names, and nowhere else:
 * `phaseHoldsIn` is the ONE reader of that, and nothing else in the phases' and the roadmap's folders names a
 * view. Everywhere else `phaseHolds` is null and the stage shows every phase, whatever is in hand. The phase in
 * hand is one: chosen in one of those places it is in hand in the others, and back where a phase holds it is as
 * it was. While presenting in AI factory the phase holds the stage as it did; in Basic, whose saved views are of
 * every phase, none holds until presenting ends.
 * What is drawn while a phase holds comes in with it (`useDoc.phaseForNew`); what is drawn anywhere else is
 * there from the first phase.
 */

type Where = Pick<UIState, 'appMode' | 'factoryView' | 'phaseAt'> & Partial<Pick<UIState, 'presenting'>>

/** The views of AI factory in which the stage shows the drawing as of the phase in hand. */
const HOLDS_IN: readonly AnyView[] = ['phases', 'build', 'story', 'simulate', 'observe']
/** The view "show this phase" goes to from a view in which no phase holds. */
export const VIEW_OF_PHASES: FactoryView = 'phases'

/** Whether a phase holds the stage where the person is: the one reader of where that is. In Basic it does, whatever view AI factory was left in. */
export function phaseHoldsIn(ui: Pick<UIState, 'appMode' | 'factoryView'>): boolean {
  return ui.appMode === 'basic' || HOLDS_IN.includes(ui.factoryView)
}

/**
 * Whether a person who is here stays here for phases: in Basic, which has no view to go to. In AI factory the
 * first phases of a drawing are made in the view "Phases", whose card says what phases are, and an example with
 * phases opens there.
 */
export function staysHereForPhases(ui: Pick<UIState, 'appMode'>): boolean {
  return ui.appMode === 'basic'
}

/**
 * Whether the person is in the view "Phases" itself: the one reader of that. It is the view's own things that
 * ask it (presenting that walks the phases with its plate, a press on the view's open tab, an example that
 * opens on its first phase from another view of AI factory, the first two phases of a drawing); what follows the
 * phase on the stage asks `phaseHoldsIn`.
 */
export function inViewOfPhases(ui: Pick<UIState, 'appMode' | 'factoryView'>): boolean {
  return ui.appMode === 'factory' && ui.factoryView === VIEW_OF_PHASES
}

/**
 * A press on the tab of the view that is open already: in the view "Phases", on a drawing with phases, it shows
 * a window that was put away (the tab is the first place a person looks for the phases). The shell tells of
 * every such press and names no view.
 */
export function openTabPressed(): void {
  if (inViewOfPhases(useUI.getState()) && phasesOf(useDoc.getState().doc).length > 0) showWindow()
}

/** The phase in hand, where a phase holds the stage. None while presenting in Basic: that shows the saved views, on every phase. */
function phaseToHold(doc: ArchDocument, ui: Where): Phase | undefined {
  if (!phaseHoldsIn(ui) || ui.phaseAt === null || (ui.presenting && ui.appMode === 'basic')) return undefined
  return phasesOf(doc).find((phase) => phase.id === ui.phaseAt)
}

/** What the store is to hold: the phase on the stage with what of the open diagram is there as of it. Null where no phase holds. */
export function holdsFor(doc: ArchDocument, ui: Where): PhaseHolds | null {
  const phase = phaseToHold(doc, ui)
  if (!phase) return null
  const { shapes, gone } = thereIn(doc, phase.id, doc.openDiagramId ?? null)
  return { phase: phase.id, shapes, gone }
}

function sameHolds(a: PhaseHolds | null, b: PhaseHolds | null): boolean {
  if (a === null || b === null) return a === b
  return a.phase === b.phase && sameIds(a.shapes, b.shapes) && sameIds(a.gone, b.gone)
}

/** The phase on the stage, by the one reader of where a phase holds. */
export function phaseOnStage(): Phase | undefined {
  const held = useUI.getState().phaseHolds?.phase
  return held === undefined ? undefined : phasesOf(useDoc.getState().doc).find((phase) => phase.id === held)
}

/** Why "Show everything" has nothing to bring back while a phase holds the stage, in the phase's words; undefined where none holds. */
export function phaseShowsAll(): string | undefined {
  const phase = phaseOnStage()
  return phase && allOfPhaseShows(phase.name, useUI.getState().phaseHolds?.shapes.length === 0)
}

/* ------------------------------------------------------------------ a pick */

export interface Picked {
  kind: 'shape' | 'connector'
  id: ID
}

/** The first thing the selection names that is in the open diagram and not there as of the phase on the stage. */
export function firstNotThere(doc: ArchDocument, holds: PhaseHolds, selection: Selection): Picked | undefined {
  const there = new Set(holds.shapes)
  const shape = selection.nodeIds.find((id) => Object.hasOwn(doc.nodes, id) && !there.has(id))
  if (shape !== undefined) return { kind: 'shape', id: shape }
  const connector = selection.edgeIds.find((id) => Object.hasOwn(doc.edges, id) && connectorGone(doc, holds, there, id))
  return connector === undefined ? undefined : { kind: 'connector', id: connector }
}

export interface Nearest {
  phase: Phase
  /** True: the thing comes in with this phase, later than the one on the stage. False: it has left, and this is the last phase that had it. */
  comes: boolean
}

/**
 * The nearest phase in which a thing of the open diagram is there, seen from the phase on the stage: the one it
 * comes in with when it comes later, else the last before it was gone. Asked of `thereIn`, phase by phase.
 */
export function nearestWith(doc: ArchDocument, from: ID, pick: Picked): Nearest | undefined {
  const phases = phasesOf(doc)
  const at = phases.findIndex((phase) => phase.id === from)
  const has = (phase: Phase): boolean => {
    const there = thereIn(doc, phase.id, doc.openDiagramId ?? null)
    return (pick.kind === 'shape' ? there.shapes : there.connectors).includes(pick.id)
  }
  const later = phases.slice(at + 1).find(has)
  if (later) return { phase: later, comes: true }
  const before = phases.slice(0, Math.max(at, 0)).reverse().find(has)
  return before ? { phase: before, comes: false } : undefined
}

/**
 * Where a shape of the open diagram is that the phase on the stage leaves out, for a row of a list: "Comes in
 * with “Pilot”", or "Gone from “Scale”" for one that has left. Undefined where no phase holds the stage, and
 * for a shape that is in no phase at all.
 */
export function whereItIs(doc: ArchDocument, shape: ID): string | undefined {
  const from = useUI.getState().phaseHolds?.phase
  const found = from === undefined ? undefined : nearestWith(doc, from, { kind: 'shape', id: shape })
  if (!found) return undefined
  const phases = phasesOf(doc)
  return found.comes ? comesInWith(found.phase.name) : goneFrom(phases[phases.indexOf(found.phase) + 1].name)
}

/** The name a person reads for a thing that comes in with, or is gone after, a phase: the model's own, from `newsOf`. */
function nameOf(doc: ArchDocument, found: Nearest, pick: Picked): string {
  const phases = phasesOf(doc)
  const after = phases[phases.indexOf(found.phase) + 1]
  const news = found.comes ? newsOf(doc, found.phase.id).comes : newsOf(doc, after.id).leaves
  const diagram = doc.openDiagramId ?? null
  const item = (pick.kind === 'shape' ? news.shapes : news.connectors).find((listed) => listed.id === pick.id && listed.diagram === diagram)
  return item?.name ?? (pick.kind === 'shape' ? 'that shape' : 'that connector')
}

/**
 * A pick of a thing that is not there (from a list, from Observe, by an agent's `select`: the same for all):
 * the phase in hand moves to the nearest phase in which it is there, and a message says where it went.
 */
function followPick(): void {
  const ui = useUI.getState()
  const { doc } = useDoc.getState()
  if (!ui.phaseHolds) return
  const pick = firstNotThere(doc, ui.phaseHolds, ui.selection)
  const found = pick && nearestWith(doc, ui.phaseHolds.phase, pick)
  if (!pick || !found) return
  ui.showPhase(found.phase.id)
  toast((found.comes ? showingWhereComes : showingWhereStill)(found.phase.name, nameOf(doc, found, pick)))
}

/* ------------------------------------------------------------------ arriving */

/** What was on the stage, under the phases' rule, when it was last looked at: the open diagram of a drawing, and its shapes. */
let onStage: { of: string; nodes: object; holds: PhaseHolds | null; ids: ReadonlySet<ID> } | null = null

/** The shapes that are on the stage now and were not at the last look, where it is the same diagram of the same drawing. */
export function arrived(before: { of: string; ids: ReadonlySet<ID> } | null, of: string, now: Iterable<ID>): ID[] {
  return before?.of === of ? [...now].filter((id) => !before.ids.has(id)) : []
}

/**
 * WHAT COMES INTO THE DRAWING IS BROUGHT INTO VIEW, where the bar stands (where a phase holds, on a drawing with
 * phases): a block that came in, a paste, what an undo gave back, an agent's shapes. By the least move, into the
 * room that no bar or card covers (./arrive.ts: nothing moves where they are in view already), so that none
 * of them lies under the bar. NOT when another phase is pressed: that is asked by the window's seat, which knows
 * whether the stage is framed for each phase (src/ui/factory/phases/BarInRoom.tsx). A shape that is dragged
 * changes no set: nothing is asked.
 */
function revealArrived(doc: ArchDocument, ui: UIState): void {
  if (!phaseHoldsIn(ui) || phasesOf(doc).length === 0) {
    onStage = null
    return
  }
  const holds = ui.phaseHolds
  if (onStage && onStage.nodes === doc.nodes && onStage.holds === holds) return
  const of = `${doc.id}/${doc.openDiagramId ?? ''}`
  const ids = new Set(holds ? holds.shapes : Object.keys(doc.nodes))
  const came = onStage?.holds?.phase === holds?.phase ? arrived(onStage, of, ids) : []
  onStage = { of, nodes: doc.nodes, holds, ids }
  if (came.length > 0) bringIntoView(came)
}

/* ------------------------------------------------------------------ keeping */

/**
 * The shown set after another hand wrote it (the store's sync joins a new shape to it and gives an emptied set
 * up; a window that closes puts back the set it found): put back under the phase's rule, by the store's own
 * `showOnly`. Where no phase holds, a set that says a phase holds it is nobody's: everything shows.
 */
function keepSetUnderPhase(): void {
  const ui = useUI.getState()
  const holds = ui.phaseHolds
  if (!holds) {
    if (ui.shownBy === 'phase') ui.showOnly(null)
    return
  }
  const set = ui.shownNodeIds
  const phaseAlone = ui.shownBy === 'phase' || ui.shownBy === null
  if (phaseAlone ? set !== holds.shapes : set === null || set.some((id) => !holds.shapes.includes(id))) ui.showOnly(set, ui.shownBy ?? 'phase')
}

/** A connector that the phase took away between two shapes that stay cannot stay selected: the store's sync knows the ends only. */
function leaveGone(): void {
  const ui = useUI.getState()
  const gone = ui.phaseHolds?.gone
  if (!gone || gone.length === 0) return
  const edgeIds = ui.selection.edgeIds.filter((id) => !gone.includes(id))
  if (edgeIds.length !== ui.selection.edgeIds.length) ui.select({ nodeIds: ui.selection.nodeIds, edgeIds })
}

function keep(): void {
  const ui = useUI.getState()
  const { doc } = useDoc.getState()
  if (ui.phaseAt !== null && !phasesOf(doc).some((phase) => phase.id === ui.phaseAt)) {
    // Its phase was removed (or the removal undone past it): all phases at once. The store's change calls this again.
    ui.showPhase(null)
    return
  }
  const holds = holdsFor(doc, ui)
  if (sameHolds(ui.phaseHolds, holds)) keepSetUnderPhase()
  else {
    const givesUp = holds !== null && ui.shownBy === 'person' && ui.phaseHolds?.phase !== holds.phase
    ui.holdPhase(holds)
    if (givesUp) toast(everythingOf(phaseOnStage()?.name ?? ''))
  }
  leaveGone()
  revealArrived(doc, useUI.getState())
  const forNew = holds?.phase ?? null
  if (useDoc.getState().phaseForNew !== forNew) useDoc.getState().setPhaseForNew(forNew)
}

/**
 * The phase in hand moved: where the story in hand cannot be told as of the phase now on the stage and the
 * drawing has the one story that can (./story.ts), that story is taken in hand with the same press, so that
 * pressing through the phases never reads as a factory that will not run. A story a person chooses while the
 * phase stays is theirs: the bar says its line and offers the button.
 */
function takeStoryThatFits(): void {
  const phase = phaseOnStage()
  const misfit = phase && storyMisfit(useDoc.getState().doc, phase, openScenario().id)
  if (misfit?.meant && misfit.fits !== undefined) useUI.getState().setScenario(misfit.fits)
}

/**
 * The phase a drawing opens on: the one this tab had in hand for it (./remembered.ts: a reload, a diagram's tab
 * come back to) where it is still one of its phases, else none: all its phases at once.
 */
function phaseKeptFor(doc: ArchDocument): ID | null {
  const kept = phaseRemembered(doc.id)
  return kept !== null && phasesOf(doc).some((phase) => phase.id === kept) ? kept : null
}

let holding = false

/** Starts the one subscriber. Called with the commands as the app starts; a second call does nothing. */
export function startHolding(): void {
  if (holding) return
  holding = true
  useDoc.subscribe((state, prev) => {
    if (state.doc === prev.doc) return
    // The phase in hand was the other drawing's.
    if (state.doc.id !== prev.doc.id) useUI.getState().showPhase(phaseKeptFor(state.doc))
    keep()
  })
  // The drawing may be on the stage already as the app starts (a reload brings it back before the commands are made).
  if (useUI.getState().phaseAt === null) useUI.getState().showPhase(phaseKeptFor(useDoc.getState().doc))
  useUI.subscribe((state, prev) => {
    if (state.phaseAt !== prev.phaseAt) rememberPhase(useDoc.getState().doc.id, state.phaseAt)
    const moved = state.phaseAt !== prev.phaseAt || state.appMode !== prev.appMode || state.factoryView !== prev.factoryView || state.presenting !== prev.presenting
    if (moved || state.shownNodeIds !== prev.shownNodeIds) keep()
    if (state.phaseAt !== prev.phaseAt) takeStoryThatFits()
    if (state.selection !== prev.selection) followPick()
  })
  keep()
}
