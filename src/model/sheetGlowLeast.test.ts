import { describe, expect, it } from 'vitest'
import { HALO_GONE } from '../look/glow'
import { problems } from '../persistence/testing/documents'
import { createDocument, createLayer, createNode } from './defaults'
import { keepSheetGlow, sheetGlowOf } from './layerSheet'
import type { ArchDocument, Layer } from './types'
import { LIMITS, parseDocument, serializeDocument } from './validate'

/** The least glow that the edge of a layer's sheet keeps: a number that is too faint to be drawn is not kept. */

/** The next number above a positive one that a file can say. */
function stepOver(value: number): number {
  const bits = new BigUint64Array(new Float64Array([value]).buffer)
  bits[0] += 1n
  return new Float64Array(bits.buffer)[0]
}

const TOO_FAINT = [5e-324, 0.001, HALO_GONE] as const
const SHOWN = [stepOver(HALO_GONE), 0.0041, 0.005, 0.01, 0.35, 1] as const

/** A layer that the keeper was handed that number. */
function kept(glow: number): Layer {
  const layer = createLayer('Loft', 1, 'loft')
  keepSheetGlow(layer, glow)
  return layer
}

/** The file of a drawing of as many layers as there are numbers, a shape on each, each layer saying its number under the word. */
function fileOf(glows: readonly number[]): string {
  const doc = createDocument('yard')
  doc.layers = glows.map((_glow, index) => {
    const layer = createLayer(`Rack ${index + 1}`, index, `rack${index}`)
    doc.nodes[`bin${index}`] = createNode({ id: `bin${index}`, layerId: layer.id, x: index * 200, z: 0 })
    return layer
  })
  doc.groundLayerId = doc.layers[0].id
  const raw = JSON.parse(serializeDocument(doc)) as { layers: Record<string, unknown>[] }
  glows.forEach((glow, index) => (raw.layers[index].sheetGlow = glow))
  return JSON.stringify(raw)
}

describe('the least glow that the edge of a sheet keeps', () => {
  it.each(TOO_FAINT)('the keeper keeps nothing of %s, and takes off what the layer kept', (glow) => {
    expect('sheetGlow' in kept(glow)).toBe(false)
    const layer = kept(0.6)
    keepSheetGlow(layer, glow)
    expect('sheetGlow' in layer).toBe(false)
  })

  it.each(TOO_FAINT)('a layer that holds %s in memory has no glowing edge', (glow) => {
    expect(sheetGlowOf({ sheetGlow: glow })).toBe(0)
  })

  it.each(SHOWN)('%s is kept and answered to the digit', (glow) => {
    expect(kept(glow).sheetGlow).toBe(glow)
    expect(sheetGlowOf({ sheetGlow: glow })).toBe(glow)
  })

  it('one step over the least is another number than the least', () => {
    expect(SHOWN[0]).toBeGreaterThan(HALO_GONE)
    expect(SHOWN[0] - HALO_GONE).toBeLessThan(1e-17)
  })
})

describe('a file whose layer says a glow that is too faint to show', () => {
  it.each(TOO_FAINT)('%s: the file opens whole, the word is left out with one sentence, and it is written back without the word', (glow) => {
    const { doc, warnings } = parseDocument(fileOf([0.35, glow, 1]))
    expect(doc.layers.map((layer) => layer.id)).toEqual(['rack0', 'rack1', 'rack2'])
    expect(Object.keys(doc.nodes)).toEqual(['bin0', 'bin1', 'bin2'])
    expect(doc.layers.map((layer) => layer.sheetGlow)).toEqual([0.35, undefined, 1])
    expect(warnings).toEqual([`Layer "rack1": "sheetGlow" was ${glow}, too faint to show; ignored.`])
    const written = JSON.parse(serializeDocument(doc)) as { layers: object[] }
    expect(written.layers.map((layer) => 'sheetGlow' in layer)).toEqual([true, false, true])
    expect(parseDocument(serializeDocument(doc)).warnings).toEqual([])
  })

  it('every number that shows comes back to the digit and nothing is said', () => {
    const { doc, warnings } = parseDocument(fileOf(SHOWN))
    expect(doc.layers.map((layer) => layer.sheetGlow)).toEqual([...SHOWN])
    expect(warnings).toEqual([])
    expect((JSON.parse(serializeDocument(doc)) as { layers: Layer[] }).layers.map((layer) => layer.sheetGlow)).toEqual([...SHOWN])
  })

  it('a number under 0 and a number of no size say the sentence of every number of a file, not this one', () => {
    const { doc, warnings } = parseDocument(fileOf([0.35, -0.001, 1]))
    expect('sheetGlow' in doc.layers[1]).toBe(false)
    expect(warnings).toEqual([expect.stringContaining('"sheetGlow" was -0.001, raised to 0.')])
  })

  it('as many such layers as a drawing holds: each is left out, and the sentences stay within the most that a file is told', () => {
    const { doc, warnings } = parseDocument(fileOf(Array.from({ length: LIMITS.layers }, () => HALO_GONE)))
    expect(doc.layers).toHaveLength(LIMITS.layers)
    expect(doc.layers.filter((layer) => 'sheetGlow' in layer)).toEqual([])
    expect(warnings.length).toBeLessThanOrEqual(LIMITS.warnings)
    expect(warnings.filter((said) => said.includes('too faint to show')).length).toBe(Math.min(LIMITS.layers, warnings.length))
  })
})

describe('the judge of a kept document and the least', () => {
  it('takes what the keeper keeps and refuses what it does not', () => {
    const doc = parseDocument(fileOf([0.35, 0.5, 1])).doc
    expect(problems(doc)).toEqual([])
    for (const glow of SHOWN) {
      const other = structuredClone(doc)
      other.layers[1].sheetGlow = glow
      expect(problems(other as ArchDocument), String(glow)).toEqual([])
    }
    for (const glow of TOO_FAINT) {
      const other = structuredClone(doc)
      other.layers[1].sheetGlow = glow
      expect(problems(other as ArchDocument).length, String(glow)).toBeGreaterThan(0)
    }
  })
})
