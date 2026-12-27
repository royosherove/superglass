// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE } from '../look/mono'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, ShapeKind } from '../model/types'
import { buildFlatDiagram } from './flat/build'
import type { FlatLabel } from './flat/types'
import { buildModel } from './glb'
import type { LabelSpec } from './glb'

/*
 * What a saved file lays for the name of a shape that says the monospace font: the flat diagram that the SVG,
 * the PDF and the slides are written from, and the labels that a 3D model asks its painter for. A box (the name
 * on its face), a zone (the title in its corner) and a person (the name under the shape).
 */

/** A drawing of one shape, "berth", with a name of two words. */
function oneShape(kind: ShapeKind, font?: 'mono'): ArchDocument {
  const doc = createDocument('Quay')
  doc.nodes.berth = createNode({ id: 'berth', layerId: doc.layers[0].id, kind, label: 'Berth nine', size: { width: 400, depth: 200, height: kind === 'zone' ? 0 : 40 }, style: font ? { font } : {} })
  return doc
}

const flatLabel = (doc: ArchDocument): FlatLabel => buildFlatDiagram(doc).layers[0].shapes[0].label as FlatLabel

function modelLabels(doc: ArchDocument): LabelSpec[] {
  const specs: LabelSpec[] = []
  buildModel(doc, {}, (spec) => (specs.push(spec), null)).dispose()
  return specs
}

describe('the name of a shape that says the monospace font, in a saved file', () => {
  it.each(['box', 'zone', 'person'] as const)('a %s: the flat diagram lays its name in the font, as wide as its letters, and the 3D model asks its painter for the font', (kind) => {
    const inFont = flatLabel(oneShape(kind, 'mono'))
    const usual = flatLabel(oneShape(kind))
    expect(inFont.font).toBe('mono')
    expect(usual.font).toBeUndefined()
    expect(inFont.lines).toEqual(['Berth nine'])
    expect(inFont.width).toBeCloseTo(10 * MONO_ADVANCE * inFont.fontSize, 6)
    expect(usual.width).not.toBeCloseTo(10 * MONO_ADVANCE * usual.fontSize, 2)
    expect(modelLabels(oneShape(kind, 'mono')).map((spec) => [spec.text, spec.font])).toEqual([['Berth nine', 'mono']])
    expect(modelLabels(oneShape(kind)).map((spec) => [spec.text, spec.font])).toEqual([['Berth nine', undefined]])
  })
})
