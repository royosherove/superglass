import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { layerElevation } from '../model/layers'
import { useDoc } from '../store/docStore'
import { exportDiagram } from './index'

/*
 * Room under a layer on the stage is a way of looking: the 3D model is built from the drawing as it is, so a
 * model made while a layer stands higher is the model made with every layer down.
 */

const realFileReader = (globalThis as { FileReader?: unknown }).FileReader

beforeAll(() => {
  // three's exporter assembles the file with FileReader, which Node does not have.
  class NodeFileReader {
    result: ArrayBuffer | null = null
    onloadend: (() => void) | null = null
    readAsArrayBuffer(blob: Blob): void {
      void blob.arrayBuffer().then((buffer) => {
        this.result = buffer
        this.onloadend?.()
      })
    }
  }
  ;(globalThis as { FileReader?: unknown }).FileReader = NodeFileReader
})

afterAll(() => {
  ;(globalThis as { FileReader?: unknown }).FileReader = realFileReader
})

/** Three layers with a shape on each and a connector from the lowest to the middle one. */
function threeLayers(): void {
  const doc = createDocument('Three layers')
  doc.layers[0].id = 'lower'
  doc.groundLayerId = 'lower'
  doc.layers.push(createLayer('Middle', 1, 'middle'), createLayer('Upper', 2, 'upper'))
  for (const [id, layerId] of [['a', 'lower'], ['b', 'middle'], ['c', 'upper']] as const) doc.nodes[id] = createNode({ id, layerId, x: 0, z: 0 })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  useDoc.getState().setDocument(doc)
}

const modelBytes = async (): Promise<number[]> => [...new Uint8Array(await (await exportDiagram('glb')).blob.arrayBuffer())]

describe('the 3D model of a drawing with room under a layer on the stage', () => {
  it('is byte for byte the model of the drawing with no room: a layer that stands higher on the stage is not higher in the file', async () => {
    threeLayers()
    const drawn = await modelBytes()
    const { doc } = useDoc.getState()
    const [middle, upper] = [layerElevation(doc, 'middle'), layerElevation(doc, 'upper')]

    useDoc.getState().setLayerGap('middle', 400)
    const onStage = useDoc.getState().doc
    expect([layerElevation(onStage, 'middle'), layerElevation(onStage, 'upper')]).toEqual([middle + 400, upper + 400])
    expect(await modelBytes()).toEqual(drawn)
  })
})
