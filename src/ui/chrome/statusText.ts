import { nameOnOneLine } from '../../api/labelSaid'
import type { ID, Layer } from '../../model/types'
import { shortName } from '../phases/words'

/** The short facts at the right of the status bar, as plain phrases. Pure, so the wording can be tested. */

/** What two of them say at a rest of the pointer: how far the run has played, and the dimmed layers. The status bar says them as they are; the foot line of the simple UI through its table of rewordings (src/factory/words/reworded.ts). */
export const PLAYHEAD_SAYS = 'How far the run on the stage has played. Play or pause it from the Factory menu.'
export const DIMMED_SAYS = 'Shapes on the other layers are dimmed and cannot be selected. Turn dimming off from the Layers menu.'

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export interface Counts {
  nodes: number
  edges: number
  selectedNodes: number
  selectedEdges: number
  /** While "show only" is on (section 4.17): how many of the shapes are on the stage. Null or absent otherwise. */
  shownNodes?: number | null
}

/**
 * "12 shapes, 9 connectors" when nothing is selected; otherwise what is selected, named when it is all one sort
 * of thing ("3 shapes selected") and plainly counted when it is a mix ("5 selected"). While only some shapes
 * are shown, and nothing is selected, it says how many: "12 of 41 shapes shown".
 */
export function countsLabel({ nodes, edges, selectedNodes, selectedEdges, shownNodes }: Counts): string {
  const selected = selectedNodes + selectedEdges
  if (selected === 0 && shownNodes !== null && shownNodes !== undefined) {
    return `${shownNodes} of ${plural(nodes, 'shape')} shown`
  }
  if (selected === 0) return `${plural(nodes, 'shape')}, ${plural(edges, 'connector')}`
  if (selectedEdges === 0) return `${plural(selectedNodes, 'shape')} selected`
  if (selectedNodes === 0) return `${plural(selectedEdges, 'connector')} selected`
  return `${selected} selected`
}

/** How many layers stay bright while the rest are dimmed and out of the pointer's reach: "Dimmed: all but 2 layers". */
export function focusLabel(layersInFocus: number): string {
  return `Dimmed: all but ${plural(layersInFocus, 'layer')}`
}

/** How many layers an agent took off this window with nothing saved: "1 layer hidden here". It stays whatever is selected. */
export function asideLabel(layersAside: number): string {
  return `${plural(layersAside, 'layer')} hidden here`
}

/** What a layer is called in a fact: its name, or the words for one that has none. */
function nameOf(layer: Pick<Layer, 'name'>): string {
  return layer.name.trim() || 'Unnamed layer'
}

/** The most letters of a layer's name in the sentence of the layers that stay hidden, which may say two. */
const STAYS_NAME_ROOM = 24

/**
 * Said where something came back to the stage and layers that the person hid in this window themselves stay
 * hidden: which they are, one and two by their names and more by their number, and the way back. A name is
 * said on one line, cut to its room, a mark that is not seen written out. `key`: the key of "Show everything"
 * as a hint says one (" (Alt+Shift+Q)"); nothing where it has none.
 */
export function staysHiddenSays(layers: readonly Pick<Layer, 'name'>[], key = ''): string {
  const one = layers.length === 1
  const said = (layer: Pick<Layer, 'name'>): string => nameOnOneLine(shortName(nameOf(layer), STAYS_NAME_ROOM))
  const which = one ? `The layer ${said(layers[0])}` : layers.length === 2 ? `The layers ${said(layers[0])} and ${said(layers[1])}` : `${layers.length} layers`
  return `${which}, which you hid here, ${one ? 'stays' : 'stay'} hidden: Show everything${key} brings ${one ? 'it' : 'them'} back.`
}

/** A layer that stands higher in the 3D view by room of its own under it: its name and that room, in units of the drawing. */
export interface Raised {
  name: string
  room: number
}

/** The most letters of a layer's name that the fact of a raised layer shows. */
const RAISED_NAME_ROOM = 24

/**
 * The layers that are raised, bottom to top: those with room of their own under them. A layer that only rides
 * on a raised one is none of them. `room`: the room under layers, by the layer's id.
 */
export function raisedOf(layers: readonly Pick<Layer, 'id' | 'name'>[], room: Readonly<Record<ID, number>>): Raised[] {
  return layers.flatMap((layer) => (room[layer.id] > 0 ? [{ name: nameOf(layer), room: room[layer.id] }] : []))
}

/** The layers that are raised, for as long as one is: "Services raised 240" for one, "3 layers raised" for more. */
export function raisedLabel(raised: readonly Raised[]): string {
  if (raised.length !== 1) return `${plural(raised.length, 'layer')} raised`
  return `${shortName(raised[0].name, RAISED_NAME_ROOM)} raised ${Math.round(raised[0].room)}`
}

/** Which layers are raised and the way to end it. The keys of "Let layer down" follow the sentence where it is shown. */
export function raisedSays(raised: readonly Raised[]): string {
  return `Raised: ${raised.map((layer) => layer.name).join(', ')}. To let a layer down, make it the active layer and press`
}

/** Said once when a raised layer is all the way down again. */
export function downAgainSays(layer: Pick<Layer, 'name'>): string {
  return `${shortName(nameOf(layer), RAISED_NAME_ROOM)} is down again`
}

/**
 * The active layer's name, with the reason new shapes might not behave as expected on it
 * (drawing on a hidden or locked layer is a classic source of "nothing happens").
 */
export function layerLabel(layer: Pick<Layer, 'name' | 'visible' | 'locked'>): string {
  const name = nameOf(layer)
  if (!layer.visible) return `${name} (hidden)`
  if (layer.locked) return `${name} (locked)`
  return name
}
