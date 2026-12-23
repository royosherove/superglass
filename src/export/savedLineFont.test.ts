import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { renderSvg } from './svg'

/** Two shapes and the connector between them, with words. */
function yard(): ArchDocument {
  const doc = createDocument('Yard')
  const layerId = doc.layers[0].id
  doc.nodes.pump = createNode({ id: 'pump', layerId, label: 'Pump' })
  doc.nodes.tank = createNode({ id: 'tank', layerId, label: 'Tank', x: 400 })
  doc.edges.hose = createEdge({ id: 'hose', source: 'pump', target: 'tank', label: 'fills 12 l' })
  return doc
}

describe('a saved SVG of a drawing whose connector says the monospace font for its label', () => {
  it('is the SVG of the same drawing without the word: the saved file shows the label in the usual font', () => {
    const usual = yard()
    const inMono = structuredClone(usual)
    inMono.edges.hose.style.font = 'mono'
    const saved = renderSvg(inMono).svg
    expect(saved).toContain('fills 12 l')
    expect(saved).toBe(renderSvg(usual).svg)
  })
})
