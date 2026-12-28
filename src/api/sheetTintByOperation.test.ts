import { describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import type { ArchDocument, Layer } from '../model/types'
import { serializeDocument } from '../model/validate'
import { READ_AS_WRITTEN, readAgain } from '../testing/readAgain'
import { applyOps } from './ops'

/*
 * `updateLayer` and `addLayer` with "sheetTint": how much more of its colour the solid sheet of a layer wears. The
 * drawing is a tannery of two floors: the yard is solid, the loft is see-through.
 */
function tannery(): ArchDocument {
  const doc = createDocument('Tannery')
  doc.layers = [{ ...createLayer('Yard', 0, 'yard'), solid: 1 }, createLayer('Loft', 1, 'loft')]
  doc.groundLayerId = 'yard'
  return doc
}

const send = (...ops: Record<string, unknown>[]) => applyOps(tannery(), ops)
const layerOf = (doc: ArchDocument, name: string): Layer => doc.layers.find((layer) => layer.name === name)!
const NOT_SHOWN = (name: string, is: string) => `"sheetTint" shows on a solid sheet alone, and the sheet of layer "${name}" is ${is}: updateLayer with "solid" makes it solid.`

describe('updateLayer with "sheetTint"', () => {
  it.each([0.004, 0.6, 1])('keeps %s to the digit, and the file gives it back', (tint) => {
    const { doc, warnings } = send({ op: 'updateLayer', layer: 'Yard', sheetTint: tint })
    expect(layerOf(doc, 'Yard').sheetTint).toBe(tint)
    expect(warnings).toEqual([])
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)
  })

  it.each([0, null])('%s gives the sheet the quiet wash again and leaves no key', (off) => {
    const { doc } = send({ op: 'updateLayer', layer: 'Yard', sheetTint: 0.6 }, { op: 'updateLayer', layer: 'Yard', sheetTint: off })
    expect(layerOf(doc, 'Yard')).toEqual(layerOf(tannery(), 'Yard'))
  })

  it('leaves the number of a layer that the operation says nothing of', () => {
    const { doc } = send({ op: 'updateLayer', layer: 'Yard', sheetTint: 0.6 }, { op: 'updateLayer', layer: 'Yard', color: 'teal', index: 1 })
    expect(layerOf(doc, 'Yard').sheetTint).toBe(0.6)
  })

  it('keeps the number of a sheet that cannot show it, and says so', () => {
    const { doc, warnings } = send({ op: 'updateLayer', layer: 'Loft', sheetTint: 0.6 })
    expect(layerOf(doc, 'Loft').sheetTint).toBe(0.6)
    expect(warnings).toEqual([expect.stringContaining(NOT_SHOWN('Loft', 'see-through'))])
    expect(send({ op: 'updateLayer', layer: 'Yard', outlineOnly: true, sheetTint: 0.6 }).warnings).toEqual([expect.stringContaining(NOT_SHOWN('Yard', 'outline only'))])
    expect(send({ op: 'updateLayer', layer: 'Loft', solid: 0.5, sheetTint: 0.6 }).warnings).toEqual([])
  })

  it.each([
    ['a number over 1', 1.2],
    ['a number under 0', -0.1],
    ['a text', 'strong'],
    ['a list', [0.4]],
  ])('refuses %s with nothing written', (_what, tint) => {
    const doc = tannery()
    const before = serializeDocument(doc)
    expect(() => applyOps(doc, [{ op: 'updateLayer', layer: 'Yard', sheetTint: tint }])).toThrow(/"sheetTint"/)
    expect(serializeDocument(doc)).toBe(before)
  })
})

describe('addLayer with "sheetTint"', () => {
  it('adds a layer that wears it once its sheet is solid, and says that it is not solid yet', () => {
    const { doc, warnings } = send({ op: 'addLayer', name: 'Attic', sheetTint: 0.4 })
    expect(layerOf(doc, 'Attic').sheetTint).toBe(0.4)
    expect(warnings).toEqual([expect.stringContaining(NOT_SHOWN('Attic', 'see-through'))])
  })

  it.each([undefined, 0, null])('%s adds a layer with no number', (none) => {
    const { doc, warnings } = send({ op: 'addLayer', name: 'Attic', ...(none === undefined ? {} : { sheetTint: none }) })
    expect('sheetTint' in layerOf(doc, 'Attic')).toBe(false)
    expect(warnings).toEqual([])
  })
})
