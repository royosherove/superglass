import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { LIMITS, serializeDocument, writtenCounts, writtenTooLong } from '../model/validate'
import { applyOps } from './ops'
import { addShapes, shapesNamed, shapesUnderTheBound } from './testing/large'

/*
 * How often a batch writes its drawing out to learn how long its file would be. A file holds the name of its
 * drawing once, so each writing out hands that name to JSON.stringify once: those are counted.
 */

const NAME = 'A drawing whose writings out are counted'
let writings = 0

function drawing(shapes: number, name?: string): ArchDocument {
  const doc = shapesNamed(shapes, name)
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

  it('no time where the bound lies between the two counts and the letters, counted as they are written, fit', () => {
    const doc = drawing(1_800)
    const { least, most } = writtenCounts(doc)
    expect(least).toBeLessThan(LIMITS.text)
    expect(most).toBeGreaterThan(LIMITS.text)
    expect(Object.keys(applyOps(doc, addShapes(2, 'Short')).doc.nodes)).toHaveLength(1_802)
    expect(writings).toBe(0)
  })

  it('no time for a drawing of names of control characters that fits, where the second count is past the bound', () => {
    const name = String.fromCharCode(1).repeat(LIMITS.label)
    const shapes = shapesUnderTheBound(name)
    const doc = drawing(shapes, name)
    expect(writtenCounts(doc).most).toBeGreaterThan(LIMITS.text)
    expect(Object.keys(applyOps(doc, addShapes(2, 'Short')).doc.nodes)).toHaveLength(shapes + 2)
    expect(writings).toBe(0)
  })

  it('once where the letters, counted as they are written, do not fit: the batch is refused by the length of the file', () => {
    // A quote, a backslash, a line feed and a control character, by their numbers: a file writes them with three characters a letter.
    const marks = String.fromCharCode(34, 92, 10, 1)
    const doc = drawing(3_600, marks.repeat(LIMITS.label / marks.length))
    const { least, most } = writtenCounts(doc)
    expect(least).toBeLessThan(LIMITS.text)
    expect(most).toBeGreaterThan(LIMITS.text)
    expect(() => applyOps(doc, addShapes(1, 'Short'))).toThrow(/leave the drawing [\d,]+ characters long/)
    expect(writings).toBe(1)
  })

  it('once where a drawing between the two counts holds a value that the writer refuses to write: the writer is asked, and refuses', () => {
    const doc = drawing(1_800)
    Object.assign(Object.values(doc.nodes)[0], { label: BigInt(1) })
    expect(() => writtenTooLong(doc)).toThrow(TypeError)
    expect(writings).toBe(1)
  })

  it('no time where the first count is past the bound', () => {
    const doc = drawing(10_100)
    expect(writtenCounts(doc).least).toBeGreaterThan(LIMITS.text)
    expect(() => applyOps(doc, addShapes(2, 'Short'))).toThrow(/more than [\d,]+ characters long/)
    expect(writings).toBe(0)
  })
})
