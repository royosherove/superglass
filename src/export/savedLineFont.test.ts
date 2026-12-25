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
  it('differs from the SVG of the same drawing without the word in the group of that label and in the line of that connector alone', () => {
    const usual = yard()
    const inMono = structuredClone(usual)
    inMono.edges.hose.style.font = 'mono'
    const saved = renderSvg(inMono).svg.split('\n')
    const before = renderSvg(usual).svg.split('\n')
    expect(saved.filter((line) => line.includes('fills 12 l'))).toHaveLength(1)
    expect(saved).toHaveLength(before.length)
    const opens = (word: string): number => saved.findIndex((line) => line.includes(`${word}="hose"`))
    // The line is the first path of the group of the connector; the group of the label holds its rect and its words.
    const turned = [opens('data-id') + 1, opens('data-label-for') + 1, opens('data-label-for') + 2]
    expect(saved.flatMap((line, at) => (line === before[at] ? [] : [at]))).toEqual(turned)
    expect(turned.map((at) => saved[at].trimStart().split(' ')[0])).toEqual(['<path', '<rect', '<text'])
  })
})
