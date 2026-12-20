import { createDocument, createLayer, createNode } from '../defaults'
import { keepBeside } from '../storey'
import type { ArchDocument, ID, Layer } from '../types'

/*
 * What the tests of storeys share: a list of layers written by their names, and a drawing that stands on one.
 */

/** Layers called by their ids, the lowest first. A name written with "+" behind it stands beside the layer before it. */
export function layersNamed(...written: string[]): Layer[] {
  return written.map((word, at) => {
    const name = word.replace(/\+$/, '')
    const layer = createLayer(name, at, name)
    keepBeside(layer, word.endsWith('+'))
    return layer
  })
}

/** A drawing of such layers, 240 apart, the lowest its ground layer, with a box of each height on the layer named beside it. */
export function stackOf(written: string[], boxes: ReadonlyArray<readonly [layer: ID, height: number]> = []): ArchDocument {
  const doc = createDocument('Wings')
  doc.layers = layersNamed(...written)
  doc.groundLayerId = doc.layers[0].id
  doc.settings.layerSpacing = 240
  doc.nodes = {}
  boxes.forEach(([layerId, height], at) => {
    const id = `box${at}`
    doc.nodes[id] = createNode({ id, layerId, kind: 'box', x: at * 200, z: 0, size: { height } })
  })
  return doc
}
