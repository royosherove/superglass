import { createFirstLayer } from './defaults'
import { layerCalled } from './layerCalled'
import { takeLayerAt } from './layerList'
import type { ID, Layer, NodeItem } from './types'

/** What the rule reads and writes of a diagram: its stack of layers and what stands on them. */
export interface Stack {
  layers: Layer[]
  nodes: Record<ID, NodeItem>
  groundLayerId: ID
}

/**
 * How many things stand on each layer: the number the Layers pane shows beside a layer's name. Shapes, zones,
 * texts and notes are things; a connector is none. A layer with nothing on it is absent from the result.
 */
export function thingsOnLayers(nodes: Readonly<Record<ID, NodeItem>>): Record<ID, number> {
  const counts: Record<ID, number> = {}
  for (const node of Object.values(nodes)) {
    counts[node.layerId] = (counts[node.layerId] ?? 0) + 1
  }
  return counts
}

/** The layers an edit took the last thing off: the ones that go by themselves, and the locked ones, which stay. */
export interface LeftEmpty {
  gone: Layer[]
  locked: Layer[]
}

/**
 * Which layers of a diagram lost their last thing by an edit: `before` is `thingsOnLayers` of the diagram as
 * it was, `after` the diagram as the edit left it.
 *
 * It is the loss that counts, never emptiness: a layer that had nothing on it before is no answer, so a layer
 * just added, or one that Undo brought back empty, stays until something has stood on it and left again. A
 * locked layer stays. When every layer would go one stays (the ground layer when it is among them): a diagram
 * has one layer at the least.
 */
export function layersLeftEmpty(before: Readonly<Record<ID, number>>, after: Readonly<Stack>): LeftEmpty {
  const now = thingsOnLayers(after.nodes)
  const emptied = after.layers.filter((layer) => (before[layer.id] ?? 0) > 0 && !now[layer.id])
  const locked = emptied.filter((layer) => layer.locked)
  const free = emptied.filter((layer) => !layer.locked)
  if (free.length < after.layers.length) return { gone: free, locked }
  const stays = free.find((layer) => layer.id === after.groundLayerId) ?? free[0]
  return { gone: free.filter((layer) => layer !== stays), locked }
}

/** Takes layers that have nothing on them out of a stack. The ground follows as it does when a layer is deleted. */
export function dropEmptyLayers(diagram: Stack, ids: readonly ID[]): void {
  for (const id of ids) {
    const index = diagram.layers.findIndex((layer) => layer.id === id)
    if (index < 0 || diagram.layers.length <= 1) continue
    takeLayerAt(diagram.layers, index)
    if (diagram.groundLayerId === id) diagram.groundLayerId = diagram.layers[Math.min(index, diagram.layers.length - 1)].id
  }
}

/** Whether a layer has the name and the look that the first layer of every new diagram is made with. */
export function looksLikeFirstLayer(layer: Readonly<Layer>): boolean {
  const made = createFirstLayer(layer.id)
  return (Object.keys({ ...made, ...layer }) as Array<keyof Layer>).every((key) => layer[key] === made[key])
}

/**
 * The first layer of a diagram that a batch of operations gave layers of its own, where nothing came of it: it
 * looks as it was made and nothing stands on it. Undefined where it stays.
 *
 * `made` says that the batch made the diagram too: it then has exactly the layers that were asked for, also
 * before anything stands on them. A diagram that was there before keeps its first layer until another one holds
 * something: a layer added alone leaves a place to draw on as it was.
 */
export function firstLayerUnneeded(diagram: Readonly<Stack>, firstId: ID, made: boolean): Layer | undefined {
  const first = diagram.layers.find((layer) => layer.id === firstId)
  if (!first || diagram.layers.length < 2 || !looksLikeFirstLayer(first)) return undefined
  const things = thingsOnLayers(diagram.nodes)
  if (things[firstId]) return undefined
  return made || Object.keys(things).length > 0 ? first : undefined
}

/** Takes the empty first layer out of a diagram that has others. Where it was the ground, the lowest of them is. */
export function dropFirstLayer(diagram: Stack, first: Layer): void {
  takeLayerAt(diagram.layers, diagram.layers.indexOf(first))
  if (diagram.groundLayerId === first.id) diagram.groundLayerId = diagram.layers[0].id
}

/** The lowest layer of a diagram that something stands on. */
export function lowestLayerInUse(diagram: Readonly<Stack>): Layer | undefined {
  const things = thingsOnLayers(diagram.nodes)
  return diagram.layers.find((layer) => things[layer.id])
}

function named(layers: readonly Layer[]): string {
  const names = layers.map(layerCalled)
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** That the layers an edit emptied were removed, in one sentence; empty where none went. */
function goneSays(gone: readonly Layer[]): string {
  if (gone.length === 0) return ''
  return gone.length === 1 ? `The layer ${named(gone)} had nothing left on it and was removed.` : `The layers ${named(gone)} had nothing left on them and were removed.`
}

/** Why the locked layers an edit emptied stay, in one sentence; empty where there is none. */
function lockedSays(locked: readonly Layer[]): string {
  if (locked.length === 0) return ''
  return locked.length === 1 ? `The layer ${named(locked)} has nothing left on it; it is locked, so it stays.` : `The layers ${named(locked)} have nothing left on them; they are locked, so they stay.`
}

const sentences = (...said: string[]): string => said.filter((one) => one !== '').join(' ')

/**
 * What is said of it, once for all the layers of one edit, by the app and in the answer of the operation that
 * emptied them. Empty when no layer lost its last thing.
 */
export function leftEmptySentence({ gone, locked }: LeftEmpty): string {
  const back = gone.length === 0 ? '' : gone.length === 1 ? 'Undo brings it back.' : 'Undo brings them back.'
  return sentences(goneSays(gone), back, lockedSays(locked))
}

/**
 * The same without the way back: for a deed that says in its own sentence what it took, and names the way back
 * once, for that and for the layers that went with it.
 */
export function leftEmptyTold({ gone, locked }: LeftEmpty): string {
  return sentences(goneSays(gone), lockedSays(locked))
}
