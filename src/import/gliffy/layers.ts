import type { Placed } from '../placed/document'
import { isObject, listOf, numberOf, own, textOf } from './fields'
import { GLIFFY_LIMITS } from './limits'

/** An index that names no layer: what stands on it is laid on the first layer and counted. */
const NO_SUCH_LAYER = -1

/** The layers of a file, and the layer of an object by the id that it names. */
export interface Layers {
  /** The lowest first. Absent: the file names no layer. */
  layers: Placed['layers']
  /** The index of the layer that an object names. Absent: it names none, or the file has none. */
  layerOf: (layerId: unknown) => number | undefined
}

/** Where a layer lies among the others: a layer that says no number lies above those that say one. */
const orderOf = (layer: unknown): number => {
  const order = numberOf(own(layer, 'order'))
  return Number.isFinite(order) ? order : Number.POSITIVE_INFINITY
}

/**
 * The layers that a stage names, by their `order`, the lowest first; two of one order stay as the file writes
 * them. A layer is hidden where the file says that it is not visible, and locked where the file says so. Of two
 * layers with one id the first is the one that an object names.
 */
export function layersOf(named: unknown): Layers {
  const found = listOf(named).filter(isObject)
  if (found.length === 0) return { layers: undefined, layerOf: () => undefined }
  const ordered = found.map((layer, at) => ({ layer, order: orderOf(layer), at })).sort((a, b) => a.order - b.order || a.at - b.at)
  const byId = new Map<string, number>()
  ordered.forEach(({ layer }, index) => {
    const id = own(layer, 'guid')
    if (typeof id === 'string' && id.length <= GLIFFY_LIMITS.layerId && !byId.has(id)) byId.set(id, index)
  })
  return {
    layers: ordered.map(({ layer }) => ({ name: textOf(own(layer, 'name')), hidden: own(layer, 'visible') === false, locked: own(layer, 'locked') === true })),
    layerOf: (layerId) => {
      if (layerId === undefined || layerId === null) return undefined
      return (typeof layerId === 'string' ? byId.get(layerId) : undefined) ?? NO_SUCH_LAYER
    },
  }
}
