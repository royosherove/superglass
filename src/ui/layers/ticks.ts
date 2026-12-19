import { create } from 'zustand'
import { IS_MAC } from '../../commands/registry'
import type { ArchDocument, ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { panelOrder, rowRun, tickedLayers, validTicks } from './layerMath'

/**
 * The ticked layers: the ones a person picked with the boxes of the layers pane or on their names on the stage
 * (scene/stage/sheets/NameTab.tsx), to do one thing to several layers at once (show only those, merge them, hide, lock or delete them, focus on them).
 *
 * They are the pane's own: not saved in the file and not part of undo. Ticking never changes what is on the
 * stage by itself. The set is kept valid here: a layer that goes (deleted, merged away, taken back by undo)
 * leaves it; another document starts with nothing ticked; and each diagram of a document keeps its own ticks
 * while another one is on the stage, as it keeps its active layer and its focus (ARCHITECTURE §4.10).
 */
export interface TicksState {
  /** The ticked layers of the diagram on the stage, in the order they were ticked. */
  ids: readonly ID[]
  /** The row that was ticked last: a Shift-click ticks from it to the row clicked. */
  last: ID | null
  /**
   * The layers "Show only these" put on the stage alone, one or several: with it the pane can tell that picture
   * from any other in which some layers are hidden (`shownAloneIds` in ./layerMath), and from a layer that solo
   * left on its own (`aloneByAsking` there). Undo and redo leave that picture as it is, as they leave one
   * layer's: `settleSolo` in src/commands/solo.ts holds it. Null once the memory of "before" is gone.
   */
  alone: readonly ID[] | null
}

const NOTHING: TicksState = { ids: [], last: null, alone: null }

export const useTicks = create<TicksState>(() => NOTHING)

function layersNow(): readonly Layer[] {
  return useDoc.getState().doc.layers
}

/** The ids of the ticked layers that are layers of the open diagram, bottom → top like `doc.layers`. */
export function tickedIds(): ID[] {
  return tickedLayers(layersNow(), useTicks.getState().ids).map((l) => l.id)
}

export function isTicked(id: ID): boolean {
  return useTicks.getState().ids.includes(id)
}

/** Ticks a layer or unticks it. A layer that was just ticked is where the next Shift-click runs from. */
export function setTick(id: ID, on: boolean): void {
  const { ids } = useTicks.getState()
  if (!layersNow().some((l) => l.id === id)) return
  if (on === ids.includes(id)) {
    if (on) useTicks.setState({ last: id })
    return
  }
  const { last } = useTicks.getState()
  useTicks.setState(on ? { ids: [...ids, id], last: id } : { ids: ids.filter((other) => other !== id), last: last === id ? null : last })
}

/**
 * Whether a click ticks a layer rather than picks it, by the keys held: Cmd on a Mac, where Ctrl and a click ask
 * for the menu, and Ctrl elsewhere. On a row of the list and on a layer's name on the stage alike.
 */
export function ticksByClick(press: { metaKey: boolean; ctrlKey: boolean }): boolean {
  return IS_MAC ? press.metaKey && !press.ctrlKey : press.ctrlKey
}

/** The box of a row, a click that ticks (`ticksByClick`) on it or on its name on the stage, Space with the keyboard on it. */
export function toggleTick(id: ID): void {
  setTick(id, !isTicked(id))
}

/**
 * A Shift-click on a row: ticks every row from the one ticked last (else the active one) to this one. It only
 * ever adds, and the row clicked is where the next run starts.
 */
export function tickRunTo(id: ID): void {
  const layers = layersNow()
  if (!layers.some((l) => l.id === id)) return
  const { ids, last } = useTicks.getState()
  const order = panelOrder(layers).map((l) => l.id)
  const from = last !== null && ids.includes(last) && order.includes(last) ? last : useUI.getState().activeLayerId
  const run = rowRun(order, from, id)
  const added = run.filter((row) => !ids.includes(row))
  useTicks.setState({ ids: added.length > 0 ? [...ids, ...added] : ids, last: id })
}

/** The box above the list, and Mod+A with the keyboard in the list: every layer of the open diagram. */
export function tickAll(): void {
  const layers = layersNow()
  useTicks.setState({ ids: layers.map((l) => l.id), last: null })
}

/** Unticks every layer. What is on the stage stays as it is. */
export function tickNone(): void {
  if (useTicks.getState().ids.length > 0) useTicks.setState({ ids: [], last: null })
}

/**
 * Notes which layers "Show only these" is showing alone, one or several (null: none). A solo (the eye's
 * Alt-click, Shift+S) notes null: its layer is on its own without having been asked for through the ticks.
 */
export function noteShownAlone(ids: readonly ID[] | null): void {
  const alone = ids && ids.length > 0 ? [...ids] : null
  if (alone !== null || useTicks.getState().alone !== null) useTicks.setState({ alone })
}

/** The diagram the ticks held here belong to: the one on the stage, once this store has heard that it came. */
let onStage = stageKey(useDoc.getState().doc)

// The memory of what was visible before is gone (the layers are back, or one was shown or hidden by hand): what
// was asked for is over with it, whoever ended it. Not when it went because another diagram came onto the stage
// and this store has not heard of that yet: the note is then still the last diagram's, to be kept for it.
useUI.subscribe((state, prev) => {
  if (prev.soloRestore && !state.soloRestore && stageKey(useDoc.getState().doc) === onStage) noteShownAlone(null)
})

/* ------------------------------------------------------------ kept valid */

/** The key a diagram's ticks are remembered under: its id, or '' for the root diagram. */
function diagramKey(doc: ArchDocument): string {
  return doc.openDiagramId ?? ''
}

/** A diagram among all documents: what `onStage` holds. */
function stageKey(doc: ArchDocument): string {
  return `${doc.id}/${diagramKey(doc)}`
}

/** What each diagram of the open document had ticked when it last left the stage. */
const remembered = new Map<string, TicksState>()

useDoc.subscribe((state, prev) => {
  if (state.doc === prev.doc) return
  onStage = stageKey(state.doc)
  const ticks = useTicks.getState()
  if (state.doc.id !== prev.doc.id) {
    // Another document: nothing of the last one's is ticked in it.
    remembered.clear()
    if (ticks !== NOTHING) useTicks.setState(NOTHING)
    return
  }
  if (diagramKey(state.doc) !== diagramKey(prev.doc)) {
    // Another diagram of the same document came onto the stage: its own ticks, as far as they still hold.
    remembered.set(diagramKey(prev.doc), ticks)
    const back = remembered.get(diagramKey(state.doc))
    const ids = back ? validTicks(state.doc.layers, back.ids) : []
    const alone = back?.alone ? validTicks(state.doc.layers, back.alone) : null
    useTicks.setState({
      ids,
      last: back?.last != null && ids.includes(back.last) ? back.last : null,
      alone: alone && back?.alone && alone.length === back.alone.length ? alone : null,
    })
    return
  }
  if (state.doc.layers === prev.doc.layers) return
  // A layer went (deleted, merged away, taken back by undo): it is ticked no longer.
  const ids = validTicks(state.doc.layers, ticks.ids)
  const alone = ticks.alone ? validTicks(state.doc.layers, ticks.alone) : null
  if (ids === ticks.ids && alone === ticks.alone) return
  useTicks.setState({
    ids,
    last: ticks.last !== null && ids.includes(ticks.last) ? ticks.last : null,
    // The picture "these layers alone" is over once one of them is gone.
    alone: alone === ticks.alone ? alone : null,
  })
})
