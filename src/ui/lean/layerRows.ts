import { LAYER_NOT_SHOWN, LAYER_SHOWN_ALONE, shapesOn } from '../../factory/words/leanLines'
import type { ID, Layer, NodeItem } from '../../model/types'
import { layerLabel } from '../chrome/statusText'
import { onSameFloorAs, rowFloors, rowHiddenHere } from '../layers/layerMath'

/*
 * THE ROWS OF THE LIST OF LAYERS that the layer's button of the simple UI's (UI-v2's) foot line opens
 * (./LayerList.tsx), the button's own label in the parts that the line's forms draw, and what the place line's
 * chip counts of the layers whose eye is closed (./Chips.tsx). Pure: the document's layers and what the window
 * knows of them are handed in. A layer is named, and its closed eye and its lock are said, by the house's one
 * label of a layer (../chrome/statusText.ts); that it stands beside another is said in the layers pane's words.
 */

export interface LayerRow {
  id: ID
  /** The layer's name as the house says a layer: "Unnamed layer" where it has none. */
  name: string
  color: Layer['color']
  /** The one being worked on: it wears the tick, and the keyboard begins on it. */
  inHand: boolean
  /** After the name, in the quiet ink: how many shapes the layer holds and what is so of it: "9 shapes (hidden)". */
  says: string
  /** Only on the row of a layer that stands beside another: that it is on the same floor as that layer, by its name. */
  floor?: string
  /** Its eye is closed, and it is locked: what the row's two buttons would undo. */
  hidden: boolean
  /** Its eye is open and it is hidden in this window: the row's first button brings it back, and leaves the eye as it is. */
  hiddenHere: boolean
  locked: boolean
  /** It is the one layer that is shown alone: its eye is then the way back to the others. */
  alone: boolean
}

export interface LayersNow {
  /** The document's layers, the lowest first, as the document keeps them. */
  layers: readonly Layer[]
  nodes: Readonly<Record<ID, Pick<NodeItem, 'layerId'>>>
  inHand: ID
  /** The layers that are on no stage though their eye is open: set aside by an agent, or above a pinned cut. */
  notShown: ReadonlySet<ID>
  /** Of those, the layers that are hidden in this window: each can be brought back alone. */
  hiddenHere: readonly ID[]
  /** The layer that is shown alone, where one is. */
  alone: ID | null
}

/** The house's label of a layer in its two parts: the name, and what the label says after it (" (hidden)", " (locked)"; nothing of a layer that is neither). */
function nameAndState(layer: Pick<Layer, 'name' | 'visible' | 'locked'>): { name: string; state: string } {
  const name = layerLabel({ name: layer.name, visible: true, locked: false })
  return { name, state: layerLabel(layer).slice(name.length) }
}

/** What a row says after the count: that the layer is shown alone, before anything else; then a closed eye; then that a layer whose eye is open is on no stage, whatever its lock. */
function saidOf(layer: Layer, state: string, { notShown, alone }: Pick<LayersNow, 'notShown' | 'alone'>): string {
  if (layer.id === alone) return ` ${LAYER_SHOWN_ALONE}`
  return layer.visible && notShown.has(layer.id) ? ` ${LAYER_NOT_SHOWN}` : state
}

/** Every layer as a row, the top one first, as the layers' pane has them. */
export function layerRows({ layers, nodes, inHand, notShown, hiddenHere, alone }: LayersNow): LayerRow[] {
  const held = new Map<ID, number>()
  for (const node of Object.values(nodes)) held.set(node.layerId, (held.get(node.layerId) ?? 0) + 1)
  const floors = rowFloors(layers)
  return [...layers].reverse().map((layer) => {
    const { name, state } = nameAndState(layer)
    const says = `${shapesOn(held.get(layer.id) ?? 0)}${saidOf(layer, state, { notShown, alone })}`
    const back = rowHiddenHere(layer, alone, hiddenHere)
    const beside = floors.get(layer.id)?.beside
    const row: LayerRow = { id: layer.id, name, color: layer.color, inHand: layer.id === inHand, says, hidden: !layer.visible, hiddenHere: back, locked: layer.locked, alone: layer.id === alone }
    return beside ? { ...row, floor: onSameFloorAs(nameAndState(beside).name) } : row
  })
}

export interface NotShownNow {
  layers: readonly Layer[]
  nodes: Readonly<Record<ID, Pick<NodeItem, 'layerId'>>>
  /** The shapes a person shows only, null while they show all. */
  shownIds: readonly ID[] | null
  /** The layers an agent set aside on this page. */
  aside: readonly ID[]
  /** Whether closed eyes are counted: not while a phase holds the stage, whose own count is of what is there as of it. */
  eyes: boolean
}

/**
 * What the place line's chip of shapes that are not shown counts: how many shapes are on the stage where a
 * person shows only some or a layer's eye is closed, each shape once (null while all are); the names of the
 * layers whose closed eye takes a shape off, the lowest first; and how many layers an agent set aside beside
 * those. A closed eye over no shape counts for nothing: the layer's row of the list says it.
 */
export function notShownNow({ layers, nodes, shownIds, aside, eyes }: NotShownNow): { shown: number | null; hidden: string[]; aside: number } {
  const closed = new Set(eyes ? layers.filter((layer) => !layer.visible).map((layer) => layer.id) : [])
  const behind = new Set(Object.values(nodes).map((node) => node.layerId).filter((id) => closed.has(id)))
  const named = layers.filter((layer) => behind.has(layer.id))
  const beside = layers.filter((layer) => aside.includes(layer.id) && !behind.has(layer.id)).length
  const hidden = named.map((layer) => nameAndState(layer).name)
  if (shownIds === null && hidden.length === 0) return { shown: null, hidden, aside: beside }
  const shown = (shownIds ?? Object.keys(nodes)).filter((id) => nodes[id] !== undefined && !closed.has(nodes[id].layerId)).length
  return { shown, hidden, aside: beside }
}

/** How many letters of a layer's name stand before "…" where the foot line has cut it. */
const LEAST = 6

/**
 * A layer's label for the foot line's button, in the three parts that the line's forms draw (./lean.css): the
 * head, always; the rest of the name, for which "…" stands where the line is short of room; and what the house
 * says after a name, which is never cut. A name that the cut would not shorten (seven letters or fewer) is all
 * head, and no space is left before the "…".
 */
export function labelInParts(layer: Pick<Layer, 'name' | 'visible' | 'locked'>): { head: string; rest: string; state: string } {
  const { name, state } = nameAndState(layer)
  const letters = [...name]
  if (letters.length <= LEAST + 1) return { head: name, rest: '', state }
  const head = letters.slice(0, LEAST).join('').trimEnd()
  return { head, rest: name.slice(head.length), state }
}
