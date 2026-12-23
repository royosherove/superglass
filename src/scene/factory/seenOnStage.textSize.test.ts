import { Object3D, OrthographicCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { connectorTextSize } from '../../model/textSize'
import { MONO_ADVANCE } from '../../look/mono'
import type { ArchDocument } from '../../model/types'
import { EDGE_LABEL, estimateLabel } from '../edges/look'
import { createStageLook } from './seenOnStage'

const TEXT = 'reads'
const STAGE = { width: 800, height: 600 }

/** Two shapes and the connector `ab` between them, which says this size for its text, or none. */
function diagram(own?: number, ofDrawing?: number): ArchDocument {
  const made = createDocument('seen')
  made.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: made.layers[0].id })
  made.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: TEXT, style: own === undefined ? {} : { fontSize: own } })
  if (ofDrawing !== undefined) made.settings.connectorFontSize = ofDrawing
  return made
}

/** The box of the connector's text as the stage is seen from straight above, one pixel to a unit of the drawing. */
function textSeen(doc: ArchDocument): { width: number; height: number } | undefined {
  const camera = new OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 5000)
  camera.position.set(300, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(300, 0, 0)
  camera.updateMatrixWorld()
  const content = new Object3D()
  content.updateMatrixWorld()
  return createStageLook()(camera, content, doc, getRoutes(doc), STAGE.width, STAGE.height, true, true).texts.get('ab')?.box
}

describe('the text of a connector as it is said to be seen on the stage', () => {
  it.each([
    ['the usual size where neither the connector nor its drawing says one', undefined, undefined],
    ['the size its drawing says for every connector', undefined, 20],
    ['its own size where it says one', 26, 20],
  ])('takes the room of a block at %s, with the room of its plate', (_, own, ofDrawing) => {
    const doc = diagram(own, ofDrawing)
    const block = estimateLabel(TEXT, connectorTextSize(doc.edges.ab, doc.settings))
    const box = textSeen(doc)
    expect(box?.width).toBeCloseTo(block.width + EDGE_LABEL.padX * 2, 6)
    expect(box?.height).toBeCloseTo(block.height + EDGE_LABEL.padY * 2, 6)
  })

  it('takes the room of its letters in the monospace font where the connector says that font', () => {
    const usual = textSeen(diagram())
    const doc = diagram()
    doc.edges.ab.style.font = 'mono'
    const box = textSeen(doc)
    expect(box?.width).toBeCloseTo(TEXT.length * connectorTextSize(doc.edges.ab, doc.settings) * MONO_ADVANCE + EDGE_LABEL.padX * 2, 6)
    expect(box?.width).toBeGreaterThan(usual!.width + 4)
    expect(box?.height).toBeCloseTo(usual!.height, 6)
  })
})
