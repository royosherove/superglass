import type { Layer } from '../../model/types'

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

/**
 * The active layer's name, with the reason new shapes might not behave as expected on it
 * (drawing on a hidden or locked layer is a classic source of "nothing happens").
 */
export function layerLabel(layer: Pick<Layer, 'name' | 'visible' | 'locked'>): string {
  const name = layer.name.trim() || 'Unnamed layer'
  if (!layer.visible) return `${name} (hidden)`
  if (layer.locked) return `${name} (locked)`
  return name
}
