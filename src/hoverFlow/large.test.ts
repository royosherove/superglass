import { describe, expect, it } from 'vitest'
import { drawing, wire } from '../model/testing/drawing'
import { DOTS_UP_TO, isLargeDrawing } from './large'

/** A drawing of two shapes with this many connectors between them. */
const withConnectors = (count: number) => drawing(['a', 'b'], Array.from({ length: count }, (_, at) => wire(`w${at}`, 'a', 'b')))

describe('a large drawing', () => {
  it('is not one that has as many connectors as the dots move on', () => {
    expect(isLargeDrawing(withConnectors(DOTS_UP_TO))).toBe(false)
  })

  it('is one that has a single connector more', () => {
    expect(isLargeDrawing(withConnectors(DOTS_UP_TO + 1))).toBe(true)
  })

  it('counts the connectors of a layer that is hidden', () => {
    const doc = withConnectors(DOTS_UP_TO + 1)
    doc.layers[0].visible = false

    expect(isLargeDrawing(doc)).toBe(true)
  })
})
