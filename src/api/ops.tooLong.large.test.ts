import { describe, expect, it } from 'vitest'
import type { ArchDocument, ScenarioStep } from '../model/types'
import { LIMITS, serializeDocument, writtenTooLong } from '../model/validate'
import { READ_AS_WRITTEN, readAgain } from '../testing/readAgain'
import { applyOps } from './ops'
import { addShapes, LONGEST_NAME, shapesNamed, shapesUnderTheBound } from './testing/large'

/*
 * A batch that would leave a drawing longer than a drawing file may be, on drawings near that length. Each drawing
 * is made in memory with one text that its shapes share, and a short batch is sent: no file is written.
 */

const BOUND = LIMITS.text.toLocaleString('en-US')
const TOO_LONG = /^ops\[0\] \(batch\): this batch would leave the drawing (more than )?([\d,]+) characters long as its file is written, and a drawing file holds ([\d,]+) at the most, so nothing was changed\. Use shorter texts, fewer shapes or story steps, or put part of it into another drawing\.$/

/** What a batch is answered: its document, or the sentence that refused it. */
function answered(doc: ArchDocument, ops: unknown[]): { doc?: ArchDocument; refused?: string } {
  try {
    return { doc: applyOps(doc, ops).doc }
  } catch (error) {
    return { refused: (error as Error).message }
  }
}

/** The figure of a refusal, whether it was said with "more than", and the bound it names. */
function figures(refused: string | undefined): { characters: number; moreThan: boolean; bound: string } {
  const [, more, characters, bound] = TOO_LONG.exec(refused ?? '') ?? []
  return { characters: Number((characters ?? '').replaceAll(',', '')), moreThan: more !== undefined, bound }
}

/** A drawing whose file has room for one more shape of the longest name and not for two; made once, changed by no row. */
let kept: ArchDocument | undefined
const nearTheBound = (): ArchDocument => (kept ??= shapesNamed(shapesUnderTheBound()))

/** Three names of one letter each and so many letters more, laid on the first names: none is longer than the name of a shape may be. */
const namesWith = (more: number): string[] => [0, 1, 2].map((at) => 'n'.repeat(1 + Math.max(0, Math.min(LIMITS.label - 1, more - at * (LIMITS.label - 1)))))

describe('a batch that would leave a drawing longer than a drawing file may be', () => {
  it('is refused where shapes with names of 10,000 letters pass the bound, the sentence names both lengths, and the drawing is what it was', () => {
    const doc = nearTheBound()
    const before = serializeDocument(doc)
    expect(before.length).toBeLessThanOrEqual(LIMITS.text)
    const { refused } = answered(doc, addShapes(3))
    expect(refused).toMatch(TOO_LONG)
    const { characters, bound } = figures(refused)
    expect(bound).toBe(BOUND)
    expect(characters).toBeGreaterThanOrEqual(LIMITS.text)
    expect(characters).toBeLessThan(before.length + 3 * (LIMITS.label + 2_000))
    expect(serializeDocument(doc) === before).toBe(true)
  })

  it('is refused whole where its first operations were good: nothing of it stands', () => {
    const doc = nearTheBound()
    const shapes = Object.keys(doc.nodes).length
    const { refused } = answered(doc, [{ op: 'addShape', id: 'good', label: 'Good' }, { op: 'rename', name: 'Renamed' }, ...addShapes(3)])
    expect(refused).toMatch(TOO_LONG)
    expect(Object.keys(doc.nodes)).toHaveLength(shapes)
    expect(doc.nodes.good).toBeUndefined()
    expect(doc.name).toBe('Large')
  })

  it('is taken once its texts are shorter, as the sentence advises', () => {
    const doc = nearTheBound()
    expect(answered(doc, addShapes(3)).refused).toMatch(TOO_LONG)
    const taken = answered(doc, addShapes(3, 'Short')).doc
    expect(Object.keys(taken?.nodes ?? {})).toHaveLength(Object.keys(doc.nodes).length + 3)
    expect(taken && writtenTooLong(taken)).toBeUndefined()
  })

  it('is taken where it leaves the drawing written with exactly as many characters as a file may hold, and refused with one letter more', () => {
    const doc = nearTheBound()
    const named = (names: string[]): Array<Record<string, unknown>> => names.map((label, at) => ({ op: 'addShape', id: `more${at}`, label }))
    const short = answered(doc, named(['n', 'n', 'n'])).doc
    const room = LIMITS.text - serializeDocument(short ?? doc).length
    expect(room).toBeGreaterThan(0)
    const names = namesWith(room)
    expect(names[2]).toHaveLength(1)

    const taken = answered(doc, named(names)).doc
    expect(taken && serializeDocument(taken).length).toBe(LIMITS.text)
    expect(taken && readAgain(taken)).toMatchObject(READ_AS_WRITTEN)

    const { refused } = answered(doc, named([names[0], names[1], 'nn']))
    // Names of plain letters: the count that the file is never shorter than is its length, so the count alone refuses.
    expect(figures(refused)).toEqual({ characters: LIMITS.text, moreThan: true, bound: BOUND })
  })

  it('is refused by a count alone, with "more than", on the most that a document holds: 20,000 shapes with names of 10,000 letters', () => {
    const { refused } = answered(shapesNamed(LIMITS.nodes), [{ op: 'rename', name: 'Renamed' }])
    const { characters, moreThan, bound } = figures(refused)
    expect(moreThan).toBe(true)
    expect(bound).toBe(BOUND)
    expect(characters).toBeGreaterThan(LIMITS.nodes * LIMITS.label)
    expect(characters).toBeLessThan(LIMITS.nodes * (LIMITS.label + 2_000))
  })

  it('is refused where the looks of 52 story steps fill the file and forty shapes are added, which bring no look', () => {
    const doc = applyOps(shapesNamed(0), [
      { op: 'addShape', id: 'a', label: 'A' },
      { op: 'addShape', id: 'b', label: 'B' },
      { op: 'connect', from: 'a', to: 'b' },
      { op: 'setScenario', scenario: 'Told', steps: [{ hop: 'A -> B', say: 'A hands it to B.' }] },
    ]).doc
    const steps = doc.factory?.scenarios[0].steps as ScenarioStep[]
    const looks = Array.from({ length: 200 }, () => ({ node: 'a', label: LONGEST_NAME }))
    const [first] = steps
    steps.length = 0
    for (let at = 1; at <= 52; at++) steps.push({ ...first, id: `st${at}`, looks })
    expect(writtenTooLong(doc)).toBeUndefined()
    expect(readAgain(doc)).toMatchObject(READ_AS_WRITTEN)

    const { refused } = answered(doc, addShapes(40))
    expect(figures(refused).bound).toBe(BOUND)
    expect(figures(refused).characters).toBeGreaterThanOrEqual(LIMITS.text)
  })

  it('says how long the drawing was written, in a sentence of 300 letters at the most that holds no text of the drawing, whatever its names are made of', () => {
    // A quote, a backslash, a line feed and a control character, by their numbers: a file writes them with three characters a letter.
    const marks = String.fromCharCode(34, 92, 10, 1)
    const { refused } = answered(shapesNamed(3_600, marks.repeat(LIMITS.label / marks.length)), addShapes(1, 'Short'))
    expect(refused).toMatch(TOO_LONG)
    expect(figures(refused).moreThan).toBe(false)
    expect((refused ?? '').length).toBeLessThanOrEqual(300)
    for (const mark of marks) expect(refused).not.toContain(mark)
  })
})
