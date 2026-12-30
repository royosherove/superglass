import { toast } from '../../../commands/context'
import { goingSelected } from '../../../commands/selectedByGoing'
import { factoryGraph, formatCount, kindName, outcomeWords, pickScenario, playhead, stageScope, useRun } from '../../../factory'
import { fixesFor } from '../../../factory/advice'
import type { Fix } from '../../../factory/advice'
import { findRow, LOOK_ORDER, LOOKS, rowAt, traceText, workRowId } from '../../../factory/observe'
import type { FindingShow, LookCallout, Problem, ShapeVisit, Trace, TraceRow } from '../../../factory/observe'
import type { ArchDocument, ID, StationId } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { leanInUse } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import type { FactoryLens } from '../../../store/uiStore'
import { graphAsDrawn } from '../../lineCard/graphAsDrawn'
import { restoreFocus } from '../../kit/focus'
import {
  caseInHand,
  findings,
  followInRun,
  listedWork,
  listing,
  openKeyOf,
  pickAtPlace,
  pickedRow,
  placeOfPick,
  problems,
  problemsOfRun,
  reading,
  rowIsOpen,
  traceInHand,
  traceOfCase,
} from './reading'
import type { Listing, Reading, WorthALook } from './reading'
import { BARS, useObserve } from './store'
import type { BarsShow, Look, ObserveState, WorkOrder } from './store'

/**
 * What every command, key and click of the Observe view does (docs/design/ai-factory-spec.md, 11.3, 11.4, 11.6
 * to 11.8; the view's own design, section 5): the commands, the dock, the bars, the card and the tab call these
 * and nothing else.
 *
 * What they write: the view's own store; `useRun` (`follow`, `seek`, `pause`); `useUI` (what shapes show, the
 * dock, the side panel, a selection where the action says it selects); for "Show on the diagram", the diagram
 * that is open, a hidden layer and what show only shows; and, for a finding's fix alone, the document, in one
 * undo step.
 */

type Picked = NonNullable<ObserveState['picked']>

/** The bars as they are when something else is listed: everything fits. */
const FITTED = { zoom: 1, offset: 0 } as const

function change(patch: Partial<ObserveState>): void {
  useObserve.setState((state) => ({ ...patch, revision: state.revision + 1 }))
}

/** Says something to the person once: the same words are not stacked on a toast that is still up. */
function say(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  toast(message, tone)
}

/* ------------------------------------------------------------- what is in hand */

/**
 * What every action follows through. The one call of `useRun.follow` is the reading's `followInRun`, which
 * passes `{ camera: false }`: the camera is not asked to stay on the work, so nothing here moves it.
 */
function follow(caseId: number | null): void {
  followInRun(caseId)
}

/** The scope the run allows: a trace needs a piece of work in hand, and a run of one piece of work is always its trace. */
function scopeFor(wanted: 'all' | 'one'): 'all' | 'one' {
  const read = reading()
  if (!read) return 'all'
  if (read.cases.length === 1) return 'one'
  return wanted === 'one' && caseInHand() !== null ? 'one' : 'all'
}

/** The picked row as the list has it: the piece of work's own row. */
function ownRow(caseId: number): Picked {
  return { case: caseId, row: workRowId(caseId) }
}

/**
 * Follows a piece of work, or with null stops following. In the list the row that is picked goes with it; in a
 * trace the trace becomes that piece of work's, and with nothing followed the list comes back.
 */
export function followWork(caseId: number | null): void {
  if (caseId !== null && !traceOfCase(caseId)) return
  const before = caseInHand()
  follow(caseId)
  const state = useObserve.getState()
  const scope = scopeFor(state.scope)
  let picked = state.picked
  if (scope === 'all') picked = caseId !== null ? ownRow(caseId) : picked ? ownRow(picked.case) : before !== null ? ownRow(before) : null
  else if (picked && picked.case !== caseInHand()) picked = null
  change({ scope, picked: samePick(picked, state.picked) ? state.picked : picked, ...(caseInHand() !== before || scope !== state.scope ? FITTED : {}) })
}

function samePick(a: ObserveState['picked'], b: ObserveState['picked']): boolean {
  return a === b || (a !== null && b !== null && a.case === b.case && a.row === b.row)
}

/** The rows above a row, the nearest first. */
function above(trace: Trace, row: TraceRow): TraceRow[] {
  const up: TraceRow[] = []
  for (let parent = row.parent === null ? undefined : trace.rows.get(row.parent); parent; parent = parent.parent === null ? undefined : trace.rows.get(parent.parent)) {
    up.push(parent)
  }
  return up
}

/** `open` with every row above a row opened, so that the row is listed. */
function revealed(trace: Trace, row: TraceRow): ObserveState['open'] {
  let open = useObserve.getState().open
  let changed = false
  for (const parent of above(trace, row)) {
    if (rowIsOpen(parent)) continue
    const key = openKeyOf(parent.case, parent.id)
    if (key === null) continue
    if (!changed) open = { ...open }
    changed = true
    open[key] = true
  }
  return open
}

/**
 * Picks a row: pauses a run that plays, sends the playhead to where the row begins, follows its piece of work.
 * `trace`: its trace is opened and the row is brought into the list; otherwise what is listed stays, and in the
 * list of all work the picked row is the piece of work's own. Never changes the selection, never moves the camera.
 * False when the run has no such row.
 */
function pickRow(caseId: number, rowId: string, trace: boolean): boolean {
  const first = traceOfCase(caseId)
  const found = first ? findRow(first, rowId) : null
  if (!found) return false
  let target: Picked = { case: caseId, row: found.id }
  const run = useRun.getState()
  if (run.playing) run.pause()
  // A seek makes a run that is old be worked out again there and then: the row is found again by its place.
  const at = placeOfPick(target)
  const record = reading()?.run
  run.seek(found.start)
  if (reading()?.run !== record) {
    const again = at ? pickAtPlace(at) : null
    const moved = again ? traceOfCase(again.case) : null
    const row = again && moved ? findRow(moved, again.row) : null
    if (!again || !row) return false
    target = again
    useRun.getState().seek(row.start)
  }
  const before = caseInHand()
  const state = useObserve.getState()
  follow(target.case)
  const scope = scopeFor(trace ? 'one' : state.scope)
  const listed = scope !== state.scope || caseInHand() !== before ? FITTED : {}
  if (scope === 'all') {
    change({ scope, picked: ownRow(target.case), detail: 'row', ...listed })
    return true
  }
  const shown = traceOfCase(target.case)
  const row = shown ? findRow(shown, target.row) : null
  change({ scope, picked: target, detail: 'row', ...(shown && row ? { open: revealed(shown, row) } : {}), ...listed })
  return true
}

/**
 * Picks a row (a click on it, the arrow keys). With null, nothing is picked. `reveal`: the trace of its piece of
 * work is opened and every row above it too, so that it is listed (a row at the selected shape that is under a
 * closed row); without it what is listed stays as it is.
 */
export function pick(target: { case: number; row: string } | null, opts?: { reveal?: boolean }): void {
  if (target === null) {
    if (useObserve.getState().picked !== null) change({ picked: null })
    return
  }
  pickRow(target.case, target.row, opts?.reveal === true)
}

/** Opens the trace of a piece of work (a double-click or Enter on it in the list): its own row is picked there. */
export function openTrace(caseId: number): void {
  pickRow(caseId, workRowId(caseId), true)
}

/** From one piece of work back to the list. Stops following; the list keeps its place at that piece of work. */
export function allWork(): void {
  const was = caseInHand()
  const state = useObserve.getState()
  follow(null)
  const scope = scopeFor('all')
  const kept = scope === 'one' ? state.picked : was !== null ? ownRow(was) : state.picked ? ownRow(state.picked.case) : null
  change({ scope, picked: samePick(kept, state.picked) ? state.picked : kept, ...(scope !== state.scope ? FITTED : {}) })
}

/** A line of a shape's log: follows that piece of work, opens its trace and picks the row of the visit. */
export function followVisit(visit: ShapeVisit): void {
  pickRow(visit.case, visit.row, true)
}

/* ------------------------------------------------------------------ on the rows */

interface Entry {
  case: number
  row: string
}

function entriesOf(list: Listing): Entry[] {
  return list.scope === 'all' ? list.cases.map((work) => ownRow(work.case)) : list.rows.map((row) => ({ case: row.case, row: row.id }))
}

/** Where a row of a trace is in what is listed: itself, or the nearest row above it that is listed. -1 for none. */
function listedAt(list: Listing, trace: Trace | null, row: TraceRow | null): number {
  if (!trace || !row) return -1
  const places = new Map(list.rows.map((listed, index) => [listed.id, index]))
  for (const candidate of [row, ...above(trace, row)]) {
    const index = places.get(candidate.id)
    if (index !== undefined) return index
  }
  return -1
}

/** Where the picked row is in what is listed; -1 when nothing is picked or it is not listed. */
function pickedAt(list: Listing): number {
  const { picked } = useObserve.getState()
  if (!picked) return -1
  if (list.scope === 'all') return list.cases.findIndex((work) => work.case === picked.case)
  return listedAt(list, traceInHand(), picked.case === caseInHand() ? pickedRow() : null)
}

/**
 * Where the keyboard starts when nothing is picked: the row the playhead is in, else the first. In the list
 * that is the piece of work in hand. In a trace the playhead is in a row while it is inside the piece of work:
 * standing at its very beginning, or at its end or past it (where it is when the view opens on a run that has
 * not been watched), the row is the piece of work's own, the top one (Walk 1, step 2).
 */
function startsAt(list: Listing): number {
  if (list.scope === 'all') {
    const inHand = caseInHand()
    return Math.max(0, inHand === null ? 0 : list.cases.findIndex((work) => work.case === inHand))
  }
  const trace = traceInHand()
  const root = trace?.rows.get(trace.root)
  const { time } = playhead()
  if (!trace || !root || time <= root.start || time >= root.end) return 0
  return Math.max(0, listedAt(list, trace, rowAt(trace, time)))
}

/** The row above or below the picked one, the first or the last (↑ ↓ Home End in the dock). */
export function movePick(to: 1 | -1 | 'first' | 'last'): void {
  const list = listing()
  if (!list) return
  const entries = entriesOf(list)
  if (entries.length === 0) return
  const at = pickedAt(list)
  let next: number
  if (to === 'first') next = 0
  else if (to === 'last') next = entries.length - 1
  else if (at === -1) next = startsAt(list)
  else next = Math.max(0, Math.min(entries.length - 1, at + to))
  const entry = entries[next]
  if (samePick(entry, useObserve.getState().picked)) return
  pickRow(entry.case, entry.row, false)
}

function setOpen(row: TraceRow, open: boolean): void {
  const key = openKeyOf(row.case, row.id)
  if (key !== null) change({ open: { ...useObserve.getState().open, [key]: open } })
}

/** → in the dock: opens the picked row; when it is open, goes to the first row under it; in the list, opens the trace. */
export function openPicked(): void {
  const list = listing()
  const { picked } = useObserve.getState()
  if (!list || !picked) return
  if (list.scope === 'all') {
    openTrace(picked.case)
    return
  }
  const row = pickedRow()
  if (!row || row.case !== caseInHand() || row.children.length === 0) return
  if (!rowIsOpen(row)) {
    setOpen(row, true)
    return
  }
  const at = list.rows.findIndex((listed) => listed.id === row.id)
  const under = at === -1 ? undefined : list.rows[at + 1]
  if (under && under.parent === row.id) pickRow(under.case, under.id, false)
}

/** ← in the dock: closes the picked row; when it is closed, goes to the row it is under; on the top row of a trace, back to all work. */
export function closePicked(): void {
  const list = listing()
  if (!list || list.scope === 'all') return
  const row = pickedRow()
  if (!row || row.case !== caseInHand()) return
  if (row.parent === null) allWork()
  else if (row.children.length > 0 && rowIsOpen(row)) setOpen(row, false)
  else pickRow(row.case, row.parent, false)
}

/** Opens or closes a row of the trace in hand (a click on its triangle). */
export function toggleRow(row: string): void {
  const trace = traceInHand()
  const found = trace ? findRow(trace, row) : null
  if (found && found.children.length > 0) setOpen(found, !rowIsOpen(found))
}

/* ------------------------------------------------- previous and next: work, problems */

/** Follows the piece of work after or before the one in hand, in the list's order, also while a trace is open. */
export function stepWork(by: 1 | -1): void {
  const list = listedWork()
  if (list.length === 0) return
  const from = caseInHand() ?? useObserve.getState().picked?.case ?? null
  const at = from === null ? -1 : list.findIndex((work) => work.case === from)
  const next = at === -1 ? (by > 0 ? 0 : list.length - 1) : at + by
  if (next >= 0 && next < list.length) followWork(list[next].case)
}

/** The problem the last step went to: the next step goes on from it for as long as nothing else has been done since. */
let stepped: Problem | null = null

/** True when a problem's row is the one that is picked. */
function isPicked(problem: Problem, picked: TraceRow | null): boolean {
  if (!picked || problem.row === null || problem.case !== picked.case) return false
  const trace = traceOfCase(problem.case)
  return trace !== null && findRow(trace, problem.row)?.id === picked.id
}

/** The problem to go on from: the one the last step went to, when things are still as it left them, else the one whose row is picked. */
function problemInHand(list: readonly Problem[], by: 1 | -1): number {
  const picked = pickedRow()
  const last = stepped === null ? -1 : list.indexOf(stepped)
  if (stepped !== null && last !== -1 && (stepped.row === null ? playhead().time === stepped.time : isPicked(stepped, picked))) return last
  // Several problems may be on one row (a fold): going on, from the last of them; going back, from the first.
  if (by > 0) {
    for (let index = list.length - 1; index >= 0; index--) if (isPicked(list[index], picked)) return index
    return -1
  }
  return list.findIndex((problem) => isPicked(problem, picked))
}

/**
 * Picks the row of the next or the previous thing that went wrong: the one after the problem that is picked,
 * else the first after the playhead. A mark that has no row moves the playhead to the mark.
 *
 * With no problem in hand and none that way from the playhead, the step starts at the other end of the list:
 * the view opens on a run read from its end, where nothing comes after the playhead, and there the first press
 * of "Next problem" goes to the first thing that went wrong (Walk 2). "Nothing else went wrong" is said of a
 * problem in hand that is the last one, and of a list with nothing in it.
 */
export function stepProblem(by: 1 | -1): void {
  const list = problems()
  const from = problemInHand(list, by)
  let next = -1
  if (from !== -1) {
    next = from + by
  } else {
    const { time } = playhead()
    if (by > 0) {
      next = list.findIndex((problem) => problem.time > time)
    } else {
      for (let index = list.length - 1; index >= 0 && next === -1; index--) {
        if (list[index].time < time) next = index
      }
    }
    if (next === -1) next = by > 0 ? 0 : list.length - 1
  }
  const problem = next >= 0 && next < list.length ? list[next] : undefined
  if (!problem) {
    const inHand = caseInHand()
    // A mark that names no piece of work (case -1) is in every piece of work's list: it is not somewhere else.
    const elsewhere = inHand !== null && problemsOfRun().some((other) => other.case !== inHand && other.case >= 0)
    say(elsewhere ? 'Nothing else went wrong for this piece of work.' : 'Nothing else went wrong in this run.')
    return
  }
  if (problem.row === null || !pickRow(problem.case, problem.row, true)) {
    const run = useRun.getState()
    if (run.playing) run.pause()
    run.seek(problem.time)
  }
  // The list is read again after the pick: the same problem, as the list in hand now has it.
  stepped = problems().find((other) => other.time === problem.time && other.case === problem.case && other.row === problem.row && other.say === problem.say) ?? null
}

/* --------------------------------------------------------------- ways of looking */

/** What the shapes show goes with what is looked at (3.8). Only this view's: nothing is set while another view is open. */
function showOnShapes(overlay: FactoryLens): void {
  const ui = useUI.getState()
  if (ui.factoryView === 'observe') ui.setLens(overlay)
}

/** Looks at the run in one of the ways that are offered, and has the shapes show what goes with it. */
export function setLook(look: Look): void {
  if (!LOOK_ORDER.includes(look)) return
  if (useObserve.getState().look !== look) change({ look })
  showOnShapes(LOOKS[look].overlay)
}

/** The next way of looking, and round again. */
export function nextLook(): void {
  const at = LOOK_ORDER.indexOf(useObserve.getState().look)
  setLook(LOOK_ORDER[(at + 1) % LOOK_ORDER.length])
}

/** What a bar's length means, and with it what the shapes show: time for time, cost for cost. */
export function setBars(bars: BarsShow): void {
  if (!BARS.includes(bars)) return
  // The bars are scrolled in their own unit: with another unit they start fitted.
  if (useObserve.getState().bars !== bars) change({ bars, ...FITTED })
  showOnShapes(bars === 'cost' ? 'cost' : 'time')
}

/** The other of time and cost. */
export function nextBars(): void {
  const at = BARS.indexOf(useObserve.getState().bars)
  setBars(BARS[(at + 1) % BARS.length])
}

/** The order of the list of all work, and so of previous and next. */
export function setOrder(order: WorkOrder): void {
  if (useObserve.getState().order !== order) change({ order })
}

/**
 * Fold repeated calls, on or off. The picked row stays picked by its place: a call that is folded away as the
 * fold that stands for it, a fold that is taken apart as the first of its calls.
 */
export function toggleFold(): void {
  const { fold, picked } = useObserve.getState()
  const at = picked ? placeOfPick(picked) : null
  change({ fold: !fold })
  if (!picked) return
  const again = at ? pickAtPlace(at) : null
  if (!samePick(again, picked)) change({ picked: again })
}

/** Show captions of what happens, on or off. */
export function toggleCaptions(): void {
  change({ captions: !useObserve.getState().captions })
}

/* ---------------------------------------------------------------- on the diagram */

/** The shapes that were opened to reach the diagram on the stage, the outermost first. */
function stagePath(): ID[] {
  const scope = stageScope()
  return scope === '' ? [] : scope.split('/')
}

/** Where a shape of the run is in the document: the shapes to open to reach its diagram, and its own id there. */
function whereIs(stationId: StationId): { path: ID[]; nodeId: ID } | null {
  const read = reading()
  const station = read?.graph.stations.get(stationId)
  if (!read || !station) return null
  const path: ID[] = []
  for (let up = station.parent; up !== null; ) {
    const parent = read.graph.stations.get(up)
    if (!parent) return null
    path.unshift(parent.nodeId)
    up = parent.parent
  }
  // A run of the open diagram alone (the core's I7) names its shapes from that diagram down.
  return { path: useRun.getState().alone ? [...stagePath(), ...path] : path, nodeId: station.nodeId }
}

function onStage(path: readonly ID[]): boolean {
  const have = stagePath()
  return have.length === path.length && have.every((nodeId, index) => nodeId === path[index])
}

/** Puts the diagram at a path on the stage, closing and opening what is in the way (§4.10). False when it could not. */
async function goTo(path: readonly ID[]): Promise<boolean> {
  if (onStage(path)) return true
  const { closeTo, openDiagramOf } = await import('../../../scene/diagramTransition')
  const have = stagePath()
  let shared = 0
  while (shared < path.length && shared < have.length && path[shared] === have[shared]) shared++
  if (shared < have.length && !(await closeTo(shared))) return false
  for (const nodeId of path.slice(shared)) {
    if (!(await openDiagramOf(nodeId, { create: false }))) return false
  }
  return onStage(path)
}

/** Has a shape of the diagram on the stage be seen: shows its layer, and adds it to what show only shows (3.9). */
function bringOut(nodeId: ID): boolean {
  const docStore = useDoc.getState()
  const node = docStore.doc.nodes[nodeId]
  if (!node) return false
  const layer = docStore.doc.layers.find((candidate) => candidate.id === node.layerId)
  if (layer && !layer.visible) docStore.updateLayer(layer.id, { visible: true })
  const ui = useUI.getState()
  // Whoever holds the set goes on holding it: a shape that joins a story's set does not make it the person's.
  if (ui.shownNodeIds !== null && !ui.shownNodeIds.includes(nodeId)) ui.showOnly([...ui.shownNodeIds, nodeId], ui.shownBy ?? undefined)
  return true
}

const GONE = 'That shape is no longer in the drawing.'

/** The shapes of the diagram on the stage that a piece of work visited: a shape inside a closed shape counts as that shape. */
function pathOnStage(trace: Trace): ID[] {
  const scope = useRun.getState().alone ? '' : stageScope()
  const inside = scope === '' ? '' : `${scope}/`
  const { nodes } = useDoc.getState().doc
  const found = new Set<ID>()
  for (const row of trace.rows.values()) {
    if (row.station === null || !row.station.startsWith(inside)) continue
    const nodeId = row.station.slice(inside.length).split('/')[0]
    if (nodes[nodeId]) found.add(nodeId)
  }
  return [...found]
}

/**
 * Frames the picked row's shape, opening the diagram it is in when that is not the one on the stage, showing
 * its layer and adding it to what show only shows. For the piece of work's own row: everything it visited in
 * the diagram on the stage.
 */
export async function showOnDiagram(): Promise<void> {
  const row = pickedRow()
  if (!row) return
  if (row.station === null) {
    const trace = traceOfCase(row.case)
    const visited = trace ? pathOnStage(trace) : []
    if (visited.length > 0) bridge.camera?.fit(visited)
    return
  }
  const where = whereIs(row.station)
  if (!where) {
    say(GONE)
    return
  }
  const travelled = !onStage(where.path)
  if (!(await goTo(where.path)) || !bringOut(where.nodeId)) return
  if (travelled) {
    // Coming out of a diagram selects the shape it was inside (§4.10). Here the row is what is in hand, not that shape.
    useUI.getState().clearSelection()
    if (useObserve.getState().detail !== 'row') useObserve.setState({ detail: 'row' })
  }
  bridge.camera?.fit([where.nodeId])
}

/** Selects a shape of the run, going to its diagram first when that is not the one on the stage. */
function selectShape(stationId: StationId, then?: () => void): void {
  const where = whereIs(stationId)
  if (!where) {
    say(GONE)
    return
  }
  const select = (): void => {
    if (!useDoc.getState().doc.nodes[where.nodeId]) return
    useUI.getState().select({ nodeIds: [where.nodeId], edgeIds: [] })
    goingSelected(useUI.getState().selection)
    then?.()
  }
  if (onStage(where.path)) select()
  else void goTo(where.path).then((there) => (there ? select() : undefined))
}

/** Selects the picked row's shape and shows Design; in the simple UI, where its parts are closed until asked for, with the properties. */
export function showProperties(): void {
  const row = pickedRow()
  if (row && row.station !== null)
    selectShape(row.station, () => {
      const ui = useUI.getState()
      ui.setSidePanel('design')
      if (leanInUse() && !ui.panels.inspector) ui.togglePanel('inspector')
    })
}

/* -------------------------------------------------------------------- the dock */

/** For so long the keyboard is still sent to the rows of a dock that is being drawn, in milliseconds; and how often it is tried. */
const ROWS_WAIT = 3000
const ROWS_EVERY = 16

/**
 * Hands the rows of the dock, as a whole, to `act` as soon as they are in the page: a dock that was closed, or
 * whose run is not there yet, is drawn a moment later. It gives up when the time is over, when another view is
 * open, and when the keyboard has gone to another control since it was asked: that was the person, and it is theirs.
 */
function whenRowsAreThere(act: (rows: HTMLElement) => void): void {
  if (typeof document === 'undefined') return
  const from = document.activeElement
  const until = Date.now() + ROWS_WAIT
  const look = (): void => {
    if (typeof document === 'undefined') return
    const ui = useUI.getState()
    if (ui.appMode !== 'factory' || ui.factoryView !== 'observe') return
    const active = document.activeElement
    if (active !== null && active !== document.body && active !== from) return
    const rows = document.querySelector<HTMLElement>('[data-observe-rows]')
    if (rows) act(rows)
    else if (Date.now() < until) setTimeout(look, ROWS_EVERY)
  }
  look()
}

/**
 * Puts the keyboard on the rows of the dock as a whole (11.3: with the keyboard in the dock the arrows and Enter
 * are the list's). The view does so when it opens. Nothing is picked, nothing is followed and the playhead stays
 * where it is: the first key pressed there picks. A dock that is being drawn gets the keyboard as soon as its
 * rows are in the page; one that the person closed stays closed, and the keyboard stays where it is. The rows keep
 * the keyboard only where they then show their ring: after a press of the pointer the keys stay with the drawing.
 */
export function focusRows(): void {
  whenRowsAreThere((rows) => {
    // A row that has the keyboard already keeps it.
    if (!rows.contains(document.activeElement)) restoreFocus(rows)
  })
}

/**
 * Opens the dock and puts the keyboard on one of its rows: the picked row, else the row the playhead is in, else
 * the first, which is picked. With the keyboard on a row already, gives it back to the stage; what is picked
 * stays picked. From anywhere else it goes to a row: from the rows as a whole too, where the keyboard is when
 * the view opens, and from the dock's toolbar and its ruler.
 */
export function goToTrace(): void {
  const inPage = typeof document !== 'undefined'
  if (inPage) {
    const active = document.activeElement
    if (active instanceof HTMLElement && active.closest('[data-observe-rows] [data-row]')) {
      active.blur()
      return
    }
  }
  const ui = useUI.getState()
  if (ui.factoryView === 'observe' && !ui.dock.observe.open) ui.setDock({ open: true })
  const list = listing()
  if (list && pickedAt(list) === -1) {
    const entry = entriesOf(list)[startsAt(list)]
    if (entry) pickRow(entry.case, entry.row, false)
  }
  if (!inPage) return
  // One tick later, when the pick has been drawn: the dock puts the keyboard on the row that is picked when its
  // rows are given it. Rows that have it already, as a whole, are given it again, so that the dock hears of it.
  setTimeout(
    () =>
      whenRowsAreThere((rows) => {
        if (document.activeElement === rows) rows.blur()
        rows.focus()
      }),
    0,
  )
}

/* ----------------------------------------------------------------- worth a look */

function narrowTo(narrow: NonNullable<FindingShow['narrow']>, callout: LookCallout | null): void {
  const inHand = caseInHand()
  if (inHand !== null && !narrow.cases.includes(inHand)) follow(null)
  const state = useObserve.getState()
  const scope = scopeFor('all')
  const kept = state.picked && narrow.cases.includes(state.picked.case) ? (scope === 'all' ? ownRow(state.picked.case) : state.picked) : null
  change({
    narrowed: { cases: [...narrow.cases], say: narrow.say, callout },
    scope,
    picked: samePick(kept, state.picked) ? state.picked : kept,
    ...FITTED,
  })
}

/** The finding whose "Show" was pressed last: "Fix it" goes by it (11.8). Known again by its id in the list as it is now. */
let shown: WorthALook | null = null

/** True when pieces of work are the one whose trace is listed, and no other: the list of all work is not what is read then. */
function onlyInHand(cases: readonly number[]): boolean {
  const inHand = caseInHand()
  return inHand !== null && listing()?.scope === 'one' && cases.every((caseId) => caseId === inHand)
}

/** True for a letter or a digit: what a name cannot run into when it stands in a sentence as itself. */
function inWord(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}]/u.test(char)
}

/**
 * The first sentence of a finding: what the list's header says a narrowing is about. A sum of money or a time
 * ends none, and neither does a mark that is part of a name the sentence says: "…went round again, from All
 * green? back to Coding agent." is one sentence, and so is "…ended at Dr. Review, failed." `names`: what the
 * shapes, the pieces of work and the kinds of work of the run are called (`namesSaid`).
 */
function firstSentence(text: string, names: Iterable<string>): string {
  const words = text.replace(/\s+/g, ' ').trim()
  // Where a name that carries such a mark stands in the sentence, as a whole: from, and up to.
  const named: Array<[number, number]> = []
  for (const name of new Set(names)) {
    const said = name.replace(/\s+/g, ' ').trim()
    if (!/[.!?](?=\s|$)/.test(said)) continue
    for (let at = words.indexOf(said); at !== -1; at = words.indexOf(said, at + 1)) {
      if (!inWord(words[at - 1]) && !inWord(words[at + said.length])) named.push([at, at + said.length])
    }
  }
  const ends = /[.!?](?=\s|$)/g
  for (let end = ends.exec(words); end !== null; end = ends.exec(words)) {
    const at = end.index
    if (!named.some(([from, to]) => at >= from && at < to)) return words.slice(0, at + 1)
  }
  return words
}

/**
 * Every name a finding about the run may say: the shapes as they are called now and as the run called them, the
 * pieces of work, the kinds of work for one and for many, the ways a visit can end.
 */
function namesSaid(read: Reading): Set<string> {
  const names = new Set<string>()
  for (const station of read.graph.stations.values()) {
    names.add(station.label)
    for (const outcome of Object.keys(station.outcomes ?? {})) names.add(outcomeWords(outcome))
  }
  for (const name of Object.values(read.run.names ?? {})) if (typeof name === 'string') names.add(name)
  for (const work of read.cases) names.add(work.name)
  for (const kind of read.graph.kinds.keys()) names.add(kindName(read.graph, kind, 1)).add(kindName(read.graph, kind, 2))
  return names
}

/** The tone of a plate that stands for a finding: as grave as the finding. */
const PLATE_TONE: Record<WorthALook['level'], LookCallout['tone']> = { bad: 'bad', warn: 'warn', hint: 'plain' }

/**
 * The plate on the shape where work ended badly, for as long as the list is narrowed to that work (the first
 * wave's, which stays). It says the finding in the finding's own words, its first
 * sentence under the shape's name, so the fact has one wording on the screen (15.3). Null for any other
 * finding, for one that names no shape, and for a shape the drawing has lost: there is nothing to stand it on.
 */
function plateOf(finding: WorthALook, read: Reading, sentence: string): LookCallout | null {
  if (finding.code !== 'endedBadly' || finding.at === undefined) return null
  const station = read.graph.stations.get(finding.at)
  if (!station) return null
  return { station: finding.at, title: station.label.trim() || station.concept || station.nodeId, lines: [sentence], tone: PLATE_TONE[finding.level] }
}

/**
 * A finding's "Show" (11.4).
 *
 * One of the view's own says what its "Show" does, and that is carried out field by field: a way of looking,
 * what the shapes show, the list narrowed (the callout that says why goes with the narrowing), a shape selected,
 * a piece of work followed, a row picked, a scenario taken in hand with everything it sends on the stage.
 *
 * One the shared module says names what it is about: the list is narrowed to its pieces of work, and its
 * header says so ("7 of 40: 7 pull requests ended at CI pipeline, failed.", with a cross to undo it); its shape
 * is selected; both when it names both. Where work ended badly the shape carries a plate with that sentence for
 * as long as the list is narrowed. One that is about the piece of work whose trace is listed, and no other,
 * narrows nothing: that trace is what is read, and it stays. Its shape is selected, and the rows at it are marked.
 */
export function showFinding(finding: WorthALook): void {
  shown = finding
  const show = finding.show
  if (show) {
    if (show.look !== undefined) setLook(show.look)
    // After the look, which sets its own: what the finding asks the shapes to show is what stays.
    if (show.overlay !== undefined) showOnShapes(show.overlay)
    if (show.narrow) narrowTo(show.narrow, show.callout ?? null)
    if (show.select !== undefined) selectShape(show.select)
    if (show.follow !== undefined && traceOfCase(show.follow)) {
      // Its trace opens, as when it is followed from the stage.
      const state = useObserve.getState()
      follow(show.follow)
      change({ scope: scopeFor('one'), picked: state.picked?.case === show.follow ? state.picked : null, ...FITTED })
    }
    if (show.pick) pickRow(show.pick.case, show.pick.row, true)
    if (show.scenario !== undefined) {
      pickScenario(show.scenario)
      // What the sentence points at is all that scenario sends ("run a working day to see them"): its load is
      // read, where it has one. The view itself keeps the part that was on the stage, which may be the lead.
      useRun.getState().setPart('load')
    }
    return
  }
  const read = reading()
  if (read && finding.cases && finding.cases.length > 0 && !onlyInHand(finding.cases)) {
    const about = new Set(finding.cases)
    const here = read.cases.filter((one) => about.has(one.case)).length
    const sentence = firstSentence(finding.say, namesSaid(read))
    narrowTo({ cases: [...finding.cases], say: `${formatCount(here)} of ${formatCount(read.cases.length)}: ${sentence}` }, plateOf(finding, read, sentence))
  }
  if (finding.at !== undefined) selectShape(finding.at)
}

/**
 * True when a finding's "Show" has something to do as things stand (11.4): a "Show" of its own, a shape to
 * select, or pieces of work to narrow the list to. A finding about the piece of work whose trace is listed, and
 * no other, has no list to narrow: without a shape there is nothing to show of it.
 */
export function canShow(finding: WorthALook): boolean {
  if (finding.show !== undefined || finding.at !== undefined) return true
  return finding.cases !== undefined && finding.cases.length > 0 && !onlyInHand(finding.cases)
}

/** Takes the narrowing of the list off. */
export function clearNarrowing(): void {
  if (useObserve.getState().narrowed !== null) change({ narrowed: null })
}

/* --------------------------------------------------------------------- the fix */

/** The fix each finding about the drawing brings, read once for a document: the tab asks for every row each time it draws. */
const fixesOf = new WeakMap<ArchDocument, Map<string, Fix | null>>()

/**
 * The fix a finding brings (10.5, 11.4): the first fix advice has for the finding about the drawing that says
 * why (8.5), as Build offers it, its first choice when it is a menu. Null when the finding names no such finding,
 * when the drawing no longer has it (it was fixed), and when that first fix is a place to go and not a change:
 * such a one is not offered here.
 */
export function fixOf(finding: WorthALook): Fix | null {
  const advice = finding.advice
  if (!advice) return null
  const { doc } = useDoc.getState()
  let known = fixesOf.get(doc)
  if (!known) {
    known = new Map()
    fixesOf.set(doc, known)
  }
  const at = 'node' in advice.at ? `node:${advice.at.node}` : `edge:${advice.at.edge}`
  // The finding's own outcome goes with it: of two bad ends at one shape each row offers the fix of its own.
  const key = `${advice.code}\u0001${at}\u0001${advice.at.diagram ?? ''}\u0001${advice.outcome ?? ''}`
  let fix = known.get(key)
  if (fix === undefined) {
    const first = fixesFor(advice.code, advice.at, doc, graphAsDrawn(factoryGraph()), advice.outcome)[0]
    const chosen = first?.choices?.[0] ?? first
    fix = chosen && !chosen.go ? chosen : null
    known.set(key, fix)
  }
  return fix
}

/**
 * The finding "Fix it" is about (11.8): the one whose "Show" was pressed last, when it brings a fix; else the
 * first that does; null when nothing offers a fix. The tab prints the command's chord on that row's button.
 */
export function findingToFix(): WorthALook | null {
  const list = findings()
  const last = shown === null ? undefined : list.find((one) => one.id === shown?.id)
  if (last && fixOf(last)) return last
  return list.find((one) => fixOf(one) !== null) ?? null
}

/**
 * The shapes to open, from the main diagram down, to have a diagram of the document on the stage (null: the main
 * one). Null when nothing of the factory is in that diagram.
 */
function doorsTo(diagram: ID | null): ID[] | null {
  if (diagram === null) return []
  const { stations } = factoryGraph()
  for (const station of stations.values()) {
    if (station.diagram !== diagram) continue
    const doors: ID[] = []
    for (let up = station.parent; up !== null; ) {
      const door = stations.get(up)
      if (!door) return null
      doors.unshift(door.nodeId)
      up = door.parent
    }
    return doors
  }
  return null
}

/** True when a shape is on a layer that is shown, and a connector when both its ends are. */
function canBeSeen(doc: ArchDocument, ref: { node: ID } | { edge: ID }): boolean {
  const seen = (nodeId: ID): boolean => {
    const node = doc.nodes[nodeId]
    return !!node && doc.layers.find((layer) => layer.id === node.layerId)?.visible !== false
  }
  if ('node' in ref) return seen(ref.node)
  const edge = doc.edges[ref.edge]
  return !!edge && seen(edge.source.nodeId) && seen(edge.target.nodeId)
}

/**
 * Applies a finding's fix (11.4, 11.7: "Fix it where it is"). With no finding given: the fix of the one whose
 * "Show" was pressed last, else of the first finding that brings one. The finding's diagram comes onto the stage
 * when it is not there, the fix changes the drawing in one undo step, what it made is selected (its shapes,
 * else its connectors) and what it did is said. The run follows by itself. With no fix there is nothing to do.
 */
export async function fixFinding(finding?: WorthALook): Promise<void> {
  const target = finding ?? findingToFix()
  const fix = target ? fixOf(target) : null
  if (!target?.advice || !fix) return
  const diagram = target.advice.at.diagram ?? null
  if ((useDoc.getState().doc.openDiagramId ?? null) !== diagram) {
    const doors = doorsTo(diagram)
    if (!doors || !(await goTo(doors))) {
      say('Its diagram could not be opened, so nothing was changed.', 'error')
      return
    }
  }
  let made: { nodes: ID[]; edges: ID[] } = { nodes: [], edges: [] }
  const before = useDoc.getState().doc
  try {
    useDoc.getState().apply((draft) => {
      made = fix.apply(draft)
    }, { placesOfFile: true })
  } catch {
    // The document takes all of a change or none of it.
    say('That fix did not work: nothing was changed.', 'error')
    return
  }
  const { doc } = useDoc.getState()
  // Only what can be seen: a fix works on a hidden layer too, and what nobody sees is not selected for them.
  const nodeIds = made.nodes.filter((id) => canBeSeen(doc, { node: id }))
  const edgeIds = made.edges.filter((id) => canBeSeen(doc, { edge: id }))
  // A fix that changed nothing and has nothing to show did nothing: it is not said to have.
  if (doc === before && nodeIds.length === 0 && edgeIds.length === 0) return
  if (nodeIds.length > 0) useUI.getState().select({ nodeIds, edgeIds: [] })
  else if (edgeIds.length > 0) useUI.getState().select({ nodeIds: [], edgeIds })
  if (fix.say) say(fix.say)
}

/* ---------------------------------------------------------------------- as text */

/**
 * Copies the trace as text (11.9): the run in a sentence, what is worth a look, then one line a row; for the
 * list of all work, one line a piece of work. The text is `traceText`'s, the same the agent reads: the trace of
 * the piece of work in hand while its trace is listed, else all work.
 */
export async function copyTrace(): Promise<void> {
  const read = reading()
  const list = listing()
  if (!read || !list) return
  // The bottleneck the runtime holds goes with a record of the load (ai-factory-toc.md, T6.2); with none, asked as it always was.
  const held = read.run.part === 'load' ? useRun.getState().constraint : null
  const inHand = list.scope === 'one' ? caseInHand() : null
  const text = held ? traceText(read.run, read.graph, read.reader, inHand, { constraint: held }) : traceText(read.run, read.graph, read.reader, inHand)
  if (text === '') {
    say('There is nothing to copy: this run has no trace.')
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    say('Copied the trace as text.', 'success')
  } catch {
    say('The trace could not be copied: this browser does not let a page write to the clipboard.', 'error')
  }
}
