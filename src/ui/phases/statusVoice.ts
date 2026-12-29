import { useEffect, useState } from 'react'
import { useRun } from '../../factory/runStore'
import { phaseForNew } from '../../commands/context'
import { anotherSort, drawnBefore, isNoMoment, phasesOf, saysLaterPlace, shapeAsOf } from '../../model/phases'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { LIVE_NOTICE_MS } from '../chrome/liveNotice'
import { arrived, inViewOfPhases } from './hold'
import { changedInEveryPhaseSays, fromTheFirstSays, movedFromPhaseOnSays, movedInEveryPhaseSays, ownColoursSays, renamedFromPhaseOnSays, resizedFromPhaseOnSays, resizedInEveryPhaseSays, RUN_OF_ALL, turnedInEveryPhaseSays } from './words'

/**
 * WHAT THE STATUS LINE SAYS OF PHASES. Where no phase holds the stage nothing of phases stands over the drawing,
 * and where one does the phases' window keeps one height with a run on the stage as without. So the things a
 * person must still be told are one quiet sentence each in
 * the line at the window's foot: that a run is of all phases at once, wherever no phase holds the stage; which phase a shape is of that
 * is drawn where the stage shows every phase; that a move or a size made with a later phase in hand counts from
 * that phase on, or is of every phase where it was written into the file itself; and that a turn and another
 * name, look or pair of ends made there are of every phase.
 */

type Where = Pick<UIState, 'appMode' | 'factoryView' | 'phaseHolds'>
type DocState = ReturnType<typeof useDoc.getState>

/** True where the stage shows every phase of a drawing: in AI factory while no phase holds it, outside the view "Phases" (its window says what is drawn). */
function showsEveryPhase(ui: Where): boolean {
  return ui.appMode === 'factory' && ui.phaseHolds === null && !inViewOfPhases(ui)
}

/**
 * The voice `phases` of the status line (src/ui/chrome/hints.ts): that the run on the stage is of all phases at
 * once. Said in every view of AI factory while a run is there, on a drawing that is the factory of no single
 * phase, wherever no phase holds the stage. Where a phase holds it the run is of that phase, which the phases'
 * window names, and nothing is said. Null otherwise.
 */
export function useRunOfAllVoice(): string | null {
  const ofEveryPhase = useUI((s) => s.appMode === 'factory' && s.phaseHolds === null)
  const running = useRun((s) => s.run !== null)
  const ofAll = useDoc((s) => ofEveryPhase && running && isNoMoment(s.doc))
  return ofAll ? RUN_OF_ALL : null
}

/**
 * How many shapes came into the open diagram that are there from the first phase, where the stage shows every
 * phase of a drawing with phases: what a person drew, dropped or inserted there. None for another drawing or
 * diagram, where a phase holds the stage (what is drawn there comes in with it, and the bar says so), and when
 * one of them names a phase of its own (a copy keeps its original's).
 */
export function cameFromTheFirst(before: ArchDocument, now: ArchDocument, ui: Where): number {
  if (now.nodes === before.nodes || now.id !== before.id || now.openDiagramId !== before.openDiagramId) return 0
  if (!showsEveryPhase(ui) || phasesOf(now).length === 0) return 0
  const came = arrived({ of: now.id, ids: new Set(Object.keys(before.nodes)) }, now.id, Object.keys(now.nodes))
  return came.every((id) => now.nodes[id].phase === undefined) ? came.length : 0
}

/** True where a step is of the same drawing and the same open diagram, with a later phase in hand: where what it did to an earlier thing is of every phase. */
function mayBeOfEveryPhase(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): inHand is ID {
  return inHand !== undefined && now.id === was.id && now.openDiagramId === was.openDiagramId
}

function sameSize(was: NodeItem, now: NodeItem): boolean {
  return was.size.width === now.size.width && was.size.depth === now.size.depth && was.size.height === now.size.height
}

/** A style is the same where every field of it reads the same. */
function sameStyle(was: NodeItem['style'] | EdgeItem['style'], now: NodeItem['style'] | EdgeItem['style']): boolean {
  return was === now || JSON.stringify(was) === JSON.stringify(now)
}

/**
 * The shapes of the open diagram that stand at another place in the file than they did and were there as of a
 * phase before the one in hand: such a move is of every phase and not of that phase alone. None
 * with no later phase in hand, for another drawing or diagram, for a shape that came in with the phase in
 * hand (its move changes no phase before) and for a shape that says where it stands from a later phase on (it
 * has more than one place). A shape that the step also made larger or smaller did not move: a
 * handle's drag sets its middle at another place, and its resize is said (`resizedInEveryPhase`).
 */
export function movedInEveryPhase(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  if (!mayBeOfEveryPhase(was, now, inHand) || now.nodes === was.nodes) return []
  const moved = Object.keys(now.nodes).filter((id) => {
    const from = was.nodes[id]
    const to = now.nodes[id]
    return from !== undefined && (from.position.x !== to.position.x || from.position.z !== to.position.z) && sameSize(from, to)
  })
  if (moved.length === 0) return []
  const before = drawnBefore(now, inHand)
  return moved.filter((id) => !saysLaterPlace(now.nodes[id]) && before.some((there) => there.shapes.includes(id)))
}

/**
 * The shapes of the open diagram that the phase in hand draws otherwise than it did (`differs`, asked with the
 * shape as a phase drew it and as it draws it now), while every phase before it draws them as it did: what the
 * step did to them counts from the phase in hand on. Asked of the model for the drawing before the step and
 * after it. None with no later phase in hand, for another drawing or diagram, and for a shape that no phase
 * before draws: none of them keeps it as it was.
 */
function fromPhaseOn(was: ArchDocument, now: ArchDocument, inHand: ID | undefined, differs: (drew: NodeItem, draws: NodeItem) => boolean): ID[] {
  if (!mayBeOfEveryPhase(was, now, inHand) || now.nodes === was.nodes) return []
  const phases = phasesOf(now).map((phase) => phase.id)
  const earlier = phases.slice(0, Math.max(phases.indexOf(inHand), 0))
  if (earlier.length === 0) return []
  const otherwise = (id: ID, phase: ID): boolean => differs(shapeAsOf(was, was.nodes[id], phase), shapeAsOf(now, now.nodes[id], phase))
  const changed = Object.keys(now.nodes).filter((id) => was.nodes[id] !== undefined && was.nodes[id] !== now.nodes[id] && otherwise(id, inHand) && !earlier.some((phase) => otherwise(id, phase)))
  if (changed.length === 0) return changed
  const before = drawnBefore(now, inHand)
  return changed.filter((id) => before.some((there) => there.shapes.includes(id)))
}

/** True for the same sort of shape in another size: a step that made the shape another sort, which works out another size, did not resize it. */
const resized = (drew: NodeItem, draws: NodeItem): boolean => !anotherSort(drew, draws) && !sameSize(drew, draws)

/**
 * The shapes of the open diagram whose move counts from the phase in hand on (`fromPhaseOn`): the phase in hand
 * draws them at another place than it did. A shape that the step also made larger or smaller did not move: a
 * pull on a handle sets its middle at another place, and its resize is said (`resizedFromPhaseOn`).
 */
export function movedFromPhaseOn(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  return fromPhaseOn(was, now, inHand, (drew, draws) => (drew.position.x !== draws.position.x || drew.position.z !== draws.position.z) && !resized(drew, draws))
}

/** The shapes of the open diagram whose size counts from the phase in hand on (`fromPhaseOn`): the phase in hand draws them, the same sort of shape, in another size than it did. */
export function resizedFromPhaseOn(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  return fromPhaseOn(was, now, inHand, resized)
}

/**
 * The shapes of the open diagram whose name counts from the phase in hand on (`fromPhaseOn`): the phase in hand
 * draws them, the same sort of shape, with another name than it did. A step that made the shape another sort,
 * which may give it the name of that sort, did not rename it.
 */
export function renamedFromPhaseOn(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  return fromPhaseOn(was, now, inHand, (drew, draws) => !anotherSort(drew, draws) && drew.label !== draws.label)
}

const sameColours = (was: NodeItem['style'], now: NodeItem['style']): boolean => was.fill === now.fill && was.stroke === now.stroke && was.textColor === now.textColor

/**
 * The shapes of the open diagram that the phase in hand drew as a ready-made shape and now draws as a plain
 * outline in other colours, while the file has the look that it had: the outline took the colours of the shape
 * itself, because what a shape says of a later phase holds no colour. None with no later phase in hand and for
 * another drawing or diagram.
 */
export function tookOwnColours(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  if (!mayBeOfEveryPhase(was, now, inHand) || now.nodes === was.nodes) return []
  return Object.keys(now.nodes).filter((id) => {
    const [from, to] = [was.nodes[id], now.nodes[id]]
    if (from === undefined || from === to || !sameStyle(from.style, to.style)) return false
    const [drew, draws] = [shapeAsOf(was, from, inHand), shapeAsOf(now, to, inHand)]
    return drew.concept !== undefined && draws.concept === undefined && !sameColours(drew.style, draws.style)
  })
}

/** The shapes and the connectors that a step changed. */
interface Changed {
  shapes: ID[]
  connectors: ID[]
}

/**
 * The shapes of the open diagram that have another name or look in the file than they did, and its connectors
 * that have another name or look or join other shapes, each there as of a phase before the one in hand: such a
 * change is of every phase and not of that phase alone. A shape renamed from the phase in hand on keeps the name
 * of the file and is not among them (`renamedFromPhaseOn`); a zone and a sticky note have one name. None with
 * no later phase in hand, for another drawing or diagram, and for a thing that came in with the phase in hand.
 */
export function changedInEveryPhase(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): Changed {
  if (!mayBeOfEveryPhase(was, now, inHand)) return { shapes: [], connectors: [] }
  const connectors = now.edges === was.edges ? [] : Object.keys(now.edges).filter((id) => connectorChanged(was.edges[id], now.edges[id]))
  const shapes = inFileBefore(was, now, inHand, shapeChanged)
  if (connectors.length === 0) return { shapes, connectors }
  const before = drawnBefore(now, inHand)
  return { shapes, connectors: connectors.filter((id) => before.some((there) => there.connectors.includes(id))) }
}

/**
 * The shapes of the open diagram that the file has otherwise than it did (`differs`) and that were there as of a
 * phase before the one in hand: what the step did to them is of every phase. None with no later phase in hand
 * and for another drawing or diagram.
 */
function inFileBefore(was: ArchDocument, now: ArchDocument, inHand: ID | undefined, differs: (was: NodeItem, now: NodeItem) => boolean): ID[] {
  if (!mayBeOfEveryPhase(was, now, inHand) || now.nodes === was.nodes) return []
  const shapes = Object.keys(now.nodes).filter((id) => was.nodes[id] !== undefined && was.nodes[id] !== now.nodes[id] && differs(was.nodes[id], now.nodes[id]))
  if (shapes.length === 0) return shapes
  const before = drawnBefore(now, inHand)
  return shapes.filter((id) => before.some((there) => there.shapes.includes(id)))
}

/**
 * The shapes of the open diagram that have another size in the file itself than they did, each there as of a
 * phase before the one in hand: a bar of a Sankey and a shape whose size follows what it holds are one in
 * every phase. A size that counts from the phase in hand on leaves the file's own as it was.
 */
export function resizedInEveryPhase(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  return inFileBefore(was, now, inHand, (from, to) => !sameSize(from, to))
}

/** The shapes of the open diagram that are turned otherwise than they were, each there as of a phase before the one in hand: a shape has one turn. */
export function turnedInEveryPhase(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  return inFileBefore(was, now, inHand, (from, to) => from.rotation !== to.rotation)
}

function shapeChanged(was: NodeItem, now: NodeItem): boolean {
  return was.label !== now.label || was.kind !== now.kind || !sameStyle(was.style, now.style)
}

function connectorChanged(was: EdgeItem | undefined, now: EdgeItem): boolean {
  return was !== undefined && was !== now && (was.label !== now.label || !sameStyle(was.style, now.style) || was.source.nodeId !== now.source.nodeId || was.target.nodeId !== now.target.nodeId)
}

/**
 * The drawing as it was before the undo step that a change of the store laid, where it laid one. A drag writes
 * many times and lays its one step when it ends, so what is said of a step is said once and after the drag;
 * Undo lays none.
 */
function beforeTheStep(now: DocState, before: DocState): ArchDocument | undefined {
  return now.past === before.past ? undefined : now.past.find((doc) => !before.past.includes(doc))
}

/** A sentence that is said once in a visit of the page: a person who was told is not told again. */
interface SaidOnce {
  told: boolean
  /** The sentence that a change of the store calls for, or null. */
  says: (now: DocState, before: DocState) => string | null
}

const FROM_THE_FIRST: SaidOnce = {
  told: false,
  says: (now, before) => {
    const count = cameFromTheFirst(before.doc, now.doc, useUI.getState())
    return count === 0 ? null : fromTheFirstSays(count)
  },
}

/** The name of a shape as the phase in hand draws it. */
const nameInHand = (doc: ArchDocument, id: ID, inHand: ID | undefined): string => shapeAsOf(doc, doc.nodes[id], inHand ?? null).label

/**
 * A sentence of the shapes that a step changed in one way with a later phase in hand: `which` answers them, and
 * `says` is handed the name of the first as the phase in hand now draws it, how many they are and the name of
 * the phase in hand. The phase in hand is asked as the makers ask it: with the first in hand, with none, and where no phase holds the stage, nothing is said.
 */
function ofShapes(which: (was: ArchDocument, now: ArchDocument, inHand: ID | undefined) => ID[], says: (name: string, shapes: number, phase: string) => string): SaidOnce {
  return {
    told: false,
    says: (now, before) => {
      const was = beforeTheStep(now, before)
      const inHand = phaseForNew()
      const shapes = was ? which(was, now.doc, inHand) : []
      return shapes.length === 0 ? null : says(nameInHand(now.doc, shapes[0], inHand), shapes.length, phasesOf(now.doc).find((phase) => phase.id === inHand)?.name ?? '')
    },
  }
}

const MOVED_IN_EVERY_PHASE = ofShapes(movedInEveryPhase, movedInEveryPhaseSays)
const MOVED_FROM_PHASE_ON = ofShapes(movedFromPhaseOn, movedFromPhaseOnSays)
const RESIZED_FROM_PHASE_ON = ofShapes(resizedFromPhaseOn, resizedFromPhaseOnSays)
const RESIZED_IN_EVERY_PHASE = ofShapes(resizedInEveryPhase, resizedInEveryPhaseSays)
const RENAMED_FROM_PHASE_ON = ofShapes(renamedFromPhaseOn, renamedFromPhaseOnSays)
const TURNED_IN_EVERY_PHASE = ofShapes(turnedInEveryPhase, turnedInEveryPhaseSays)
const OWN_COLOURS = ofShapes(tookOwnColours, ownColoursSays)

const CHANGED_IN_EVERY_PHASE: SaidOnce = {
  told: false,
  says: (now, before) => {
    const was = beforeTheStep(now, before)
    if (!was) return null
    const inHand = phaseForNew()
    const { shapes, connectors } = changedInEveryPhase(was, now.doc, inHand)
    const things = shapes.length + connectors.length
    if (things === 0) return null
    const name = things > 1 ? undefined : shapes.length === 1 ? nameInHand(now.doc, shapes[0], inHand) : now.doc.edges[connectors[0]].label
    return changedInEveryPhaseSays(name, shapes.length, connectors.length)
  },
}

/**
 * A notice of the status line that is said once in a visit of the page, for as long as its notices stand. Its
 * time counts from the end of the typing of a shape's name: while that is typed the line says the keys of typing.
 */
function useSaidOnce(once: SaidOnce): string | null {
  const [says, setSays] = useState<string | null>(null)
  const typing = useUI((s) => s.editing !== null)
  useEffect(
    () =>
      useDoc.subscribe((now, before) => {
        const sentence = once.told ? null : once.says(now, before)
        if (sentence === null) return
        once.told = true
        setSays(sentence)
      }),
    [once],
  )
  useEffect(() => {
    if (says === null || typing) return
    const timer = window.setTimeout(() => setSays(null), LIVE_NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [says, typing])
  return says
}

/** Said when shapes that are there from the first phase are drawn where the stage shows every phase (`cameFromTheFirst`). */
export function useFromTheFirstNotice(): string | null {
  return useSaidOnce(FROM_THE_FIRST)
}

/**
 * Said after a step, made with a later phase in hand, on things that were there in a phase before it: that their
 * move, their size or their name counts from that phase on (`movedFromPhaseOn`, `resizedFromPhaseOn`,
 * `renamedFromPhaseOn`) or is of every phase (`movedInEveryPhase`, `resizedInEveryPhase`), that their turn
 * (`turnedInEveryPhase`) and what else is the same in every phase (`changedInEveryPhase`) are of every phase;
 * and that a plain outline given where that phase made the shape a ready-made one keeps the shape's own
 * colours (`tookOwnColours`). Eight sentences, each
 * said once in a visit, on one road to the status line: the hook keeps the name it had when a move of every
 * phase was all it said.
 */
export function useMovedInEveryPhaseNotice(): string | null {
  const moved = useSaidOnce(MOVED_IN_EVERY_PHASE)
  const movedFrom = useSaidOnce(MOVED_FROM_PHASE_ON)
  const resizedFrom = useSaidOnce(RESIZED_FROM_PHASE_ON)
  const renamedFrom = useSaidOnce(RENAMED_FROM_PHASE_ON)
  const changed = useSaidOnce(CHANGED_IN_EVERY_PHASE)
  const resized = useSaidOnce(RESIZED_IN_EVERY_PHASE)
  const turned = useSaidOnce(TURNED_IN_EVERY_PHASE)
  const ownColours = useSaidOnce(OWN_COLOURS)
  return moved ?? movedFrom ?? resizedFrom ?? renamedFrom ?? changed ?? resized ?? turned ?? ownColours
}
