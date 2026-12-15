import { useEffect, useState } from 'react'
import { useRun } from '../../factory/runStore'
import { phaseForNew } from '../../commands/context'
import { drawnBefore, isNoMoment, phasesOf, saysLaterPlace, shapeAsOf } from '../../model/phases'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { PhaseHolds, UIState } from '../../store/uiStore'
import { LIVE_NOTICE_MS } from '../chrome/liveNotice'
import { arrived, inViewOfPhases } from './hold'
import { changedInEveryPhaseSays, fromTheFirstSays, movedFromPhaseOnSays, movedInEveryPhaseSays, ownColoursSays, RUN_OF_ALL } from './words'

/**
 * WHAT THE STATUS LINE SAYS OF PHASES. Where no phase holds the stage nothing of phases stands over the drawing,
 * and where one does the phases' window keeps one height with a run on the stage as without. So the things a
 * person must still be told are one quiet sentence each in
 * the line at the window's foot: what a run is of, in every view of AI factory; which phase a shape is of that
 * is drawn where the stage shows every phase; that a move made with a later phase in hand counts from that phase
 * on, or is of every phase where it was written into the file itself; and that another name, size, look or pair
 * of ends made there is of every phase.
 */

type Where = Pick<UIState, 'appMode' | 'factoryView' | 'phaseHolds'>
type DocState = ReturnType<typeof useDoc.getState>

/** True where the stage shows every phase of a drawing: in AI factory while no phase holds it, outside the view "Phases" (its window says what is drawn). */
function showsEveryPhase(ui: Where): boolean {
  return ui.appMode === 'factory' && ui.phaseHolds === null && !inViewOfPhases(ui)
}

/** True while the phase on the stage leaves something of the open diagram out: a shape, or a connector between two shapes that are there. */
function leavesOut(doc: ArchDocument, holds: PhaseHolds | null): boolean {
  return holds !== null && (holds.gone.length > 0 || holds.shapes.length < Object.keys(doc.nodes).length)
}

/**
 * The voice `phases` of the status line (src/ui/chrome/hints.ts): that the run on the stage is of all phases at
 * once. Said in every view of AI factory while a run is there, on a drawing that is the factory of no single
 * phase, wherever no phase holds the stage; and in Build, Story, Simulate and Observe while the phase on the
 * stage leaves something out: the stage then shows less than the run is of. In the view "Phases" with a phase in
 * hand the run is of that phase, which the phases' window names. Null otherwise.
 */
export function useRunOfAllVoice(): string | null {
  const ofWhole = useUI((s) => s.appMode === 'factory' && (s.phaseHolds === null || !inViewOfPhases(s)))
  const running = useRun((s) => s.run !== null)
  const holds = useUI((s) => s.phaseHolds)
  const ofAll = useDoc((s) => ofWhole && running && (isNoMoment(s.doc) || leavesOut(s.doc, holds)))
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
 * handle's drag sets its middle at another place, and its resize is said (`changedInEveryPhase`).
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
 * The shapes of the open diagram that the phase in hand draws at another place than it did, while every phase
 * before it draws them where it did: their move counts from the phase in hand on. Asked of the model for the
 * drawing before the step and after it. None with no later phase in hand, for another drawing or diagram, and
 * for a shape that came in with the phase in hand (it moved in the file, as every new shape does).
 */
export function movedFromPhaseOn(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): ID[] {
  if (!mayBeOfEveryPhase(was, now, inHand) || now.nodes === was.nodes) return []
  const phases = phasesOf(now).map((phase) => phase.id)
  const earlier = phases.slice(0, Math.max(phases.indexOf(inHand), 0))
  if (earlier.length === 0) return []
  const elsewhere = (id: ID, phase: ID): boolean => {
    const [from, to] = [shapeAsOf(was, was.nodes[id], phase).position, shapeAsOf(now, now.nodes[id], phase).position]
    return from.x !== to.x || from.z !== to.z
  }
  return Object.keys(now.nodes).filter((id) => was.nodes[id] !== undefined && was.nodes[id] !== now.nodes[id] && elsewhere(id, inHand) && !earlier.some((phase) => elsewhere(id, phase)))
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
 * The shapes of the open diagram that have another name, size or look than they did, and its connectors that
 * have another name or look or join other shapes, each there as of a phase before the one in hand: a thing has
 * one of each, so such a change is of every phase and not of that phase alone. None with no later phase in hand,
 * for another drawing or diagram, and for a thing that came in with the phase in hand.
 */
export function changedInEveryPhase(was: ArchDocument, now: ArchDocument, inHand: ID | undefined): Changed {
  if (!mayBeOfEveryPhase(was, now, inHand)) return { shapes: [], connectors: [] }
  const shapes = now.nodes === was.nodes ? [] : Object.keys(now.nodes).filter((id) => shapeChanged(was.nodes[id], now.nodes[id]))
  const connectors = now.edges === was.edges ? [] : Object.keys(now.edges).filter((id) => connectorChanged(was.edges[id], now.edges[id]))
  if (shapes.length + connectors.length === 0) return { shapes, connectors }
  const before = drawnBefore(now, inHand)
  return {
    shapes: shapes.filter((id) => before.some((there) => there.shapes.includes(id))),
    connectors: connectors.filter((id) => before.some((there) => there.connectors.includes(id))),
  }
}

function shapeChanged(was: NodeItem | undefined, now: NodeItem): boolean {
  return was !== undefined && was !== now && (was.label !== now.label || !sameSize(was, now) || was.kind !== now.kind || !sameStyle(was.style, now.style))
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

const MOVED_IN_EVERY_PHASE: SaidOnce = {
  told: false,
  says: (now, before) => {
    const was = beforeTheStep(now, before)
    // The phase in hand where it is a later one, as the makers ask it: with the first in hand, with none, and where no phase holds the stage, a move is not said.
    const moved = was ? movedInEveryPhase(was, now.doc, phaseForNew()) : []
    return moved.length === 0 ? null : movedInEveryPhaseSays(now.doc.nodes[moved[0]].label, moved.length)
  },
}

const MOVED_FROM_PHASE_ON: SaidOnce = {
  told: false,
  says: (now, before) => {
    const was = beforeTheStep(now, before)
    const inHand = phaseForNew()
    const moved = was ? movedFromPhaseOn(was, now.doc, inHand) : []
    if (moved.length === 0) return null
    return movedFromPhaseOnSays(now.doc.nodes[moved[0]].label, moved.length, phasesOf(now.doc).find((phase) => phase.id === inHand)?.name ?? '')
  },
}

const CHANGED_IN_EVERY_PHASE: SaidOnce = {
  told: false,
  says: (now, before) => {
    const was = beforeTheStep(now, before)
    if (!was) return null
    const { shapes, connectors } = changedInEveryPhase(was, now.doc, phaseForNew())
    const things = shapes.length + connectors.length
    if (things === 0) return null
    const name = things > 1 ? undefined : shapes.length === 1 ? now.doc.nodes[shapes[0]].label : now.doc.edges[connectors[0]].label
    return changedInEveryPhaseSays(name, shapes.length, connectors.length)
  },
}

const OWN_COLOURS: SaidOnce = {
  told: false,
  says: (now, before) => {
    const was = beforeTheStep(now, before)
    const took = was ? tookOwnColours(was, now.doc, phaseForNew()) : []
    return took.length === 0 ? null : ownColoursSays(now.doc.nodes[took[0]].label, took.length)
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
 * move counts from that phase on (`movedFromPhaseOn`) or is of every phase (`movedInEveryPhase`), and that their
 * other name, size, look or pair of ends is of every phase (`changedInEveryPhase`); and that a plain outline
 * given where that phase made the shape a ready-made one keeps the shape's own colours (`tookOwnColours`). Four
 * sentences, each said once in a visit, on one road to the status line: the hook keeps the name it had when a
 * move of every phase was all it said.
 */
export function useMovedInEveryPhaseNotice(): string | null {
  const moved = useSaidOnce(MOVED_IN_EVERY_PHASE)
  const fromPhaseOn = useSaidOnce(MOVED_FROM_PHASE_ON)
  const changed = useSaidOnce(CHANGED_IN_EVERY_PHASE)
  const ownColours = useSaidOnce(OWN_COLOURS)
  return moved ?? fromPhaseOn ?? changed ?? ownColours
}
