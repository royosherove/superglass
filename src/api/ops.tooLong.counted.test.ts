import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { LIMITS, serializeDocument, writtenCounts } from '../model/validate'
import { applyOps } from './ops'
import { addShapes, shapesNamed } from './testing/large'

/*
 * How often a batch writes its drawing out to learn how long its file would be. A file holds the name of its
 * drawing once, so each writing out hands that name to JSON.stringify once: those are counted.
 */

const NAME = 'A drawing whose writings out are counted'
let writings = 0

function drawing(shapes: number): ArchDocument {
  const doc = shapesNamed(shapes)
  doc.name = NAME
  return doc
}

describe('how often a batch writes its drawing out to learn how long its file would be', () => {
  beforeEach(() => {
    writings = 0
    const write = JSON.stringify
    vi.spyOn(JSON, 'stringify').mockImplementation(((value: unknown, ...rest: []) => {
      if (value === NAME) writings += 1
      return write(value, ...rest)
    }) as typeof JSON.stringify)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('counts one for each file that is written', () => {
    serializeDocument(drawing(2))
    expect(writings).toBe(1)
  })

  it('no time where the second count is within the bound', () => {
    const doc = drawing(50)
    expect(writtenCounts(doc).most).toBeLessThan(LIMITS.text)
    expect(Object.keys(applyOps(doc, addShapes(2, 'Short')).doc.nodes)).toHaveLength(52)
    expect(writings).toBe(0)
  })

  it('once where the bound lies between the two counts', () => {
    const doc = drawing(1_800)
    const { least, most } = writtenCounts(doc)
    expect(least).toBeLessThan(LIMITS.text)
    expect(most).toBeGreaterThan(LIMITS.text)
    expect(Object.keys(applyOps(doc, addShapes(2, 'Short')).doc.nodes)).toHaveLength(1_802)
    expect(writings).toBe(1)
  })

  it('no time where the first count is past the bound', () => {
    const doc = drawing(10_100)
    expect(writtenCounts(doc).least).toBeGreaterThan(LIMITS.text)
    expect(() => applyOps(doc, addShapes(2, 'Short'))).toThrow(/more than [\d,]+ characters long/)
    expect(writings).toBe(0)
  })
})
