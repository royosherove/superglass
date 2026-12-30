import { describe, expect, it } from 'vitest'
import { checkReport, describeCheck } from './check'
import { createFromOps } from './ops'
import { describeDocument } from './outline'

/** A part of a figure may be so see-through that nobody sees it: the check notes it, and the outline says which part is seen through. */

const LOAF = { is: 'box', at: [0, 10, 0], size: [40, 20, 30] }
const bakery = (...figures: Array<Array<number | undefined>>) =>
  createFromOps('Bakery', figures.map((opacities, at) => ({ op: 'addShape', id: `s${at}`, label: `Loaf ${at}`, position: { x: at * 400, z: 0 }, parts: opacities.map((opacity) => ({ ...LOAF, ...(opacity !== undefined && { opacity }) })) })) as never).doc
const notes = (doc: ReturnType<typeof bakery>) => (checkReport(doc).notes ?? []).filter((note) => note.kind === 'part-unseen')

describe('the note of a part that nobody sees', () => {
  it('names the part and the shape, and says what to send', () => {
    const doc = bakery([undefined, 0.02])
    expect(notes(doc)).toEqual([{ kind: 'part-unseen', shapes: ['s0'], message: 'Nobody sees part 2 of "Loaf 0" (s0): send the "parts" of the shape again with an "opacity" of 0.05 or more there, or without that part.' }])
    expect(describeCheck(checkReport(doc))).toContain('Nobody sees part 2')
  })

  it('is not there where every part can be seen', () => {
    expect(notes(bakery([undefined, 0.05], [0.4], [1]))).toEqual([])
  })

  it('is one note for all: three parts are named and the rest counted', () => {
    const [note, ...rest] = notes(bakery([0.01, 0.02], [0.03, undefined, 0.04]))
    expect(rest).toEqual([])
    expect(note.shapes).toEqual(['s0', 's1'])
    expect(note.message).toContain('Nobody sees part 1 of "Loaf 0" (s0), part 2 of "Loaf 0" (s0), part 1 of "Loaf 1" (s1) and 1 more:')
  })
})

describe('the outline of a figure', () => {
  it.each([
    [[undefined, 0.4], '[art, own parts, part 2 seen through]'],
    [[0.4, undefined, 0.3], '[art, own parts, 2 parts seen through]'],
    [[undefined], '[art, own parts]'],
  ])('of parts with the opacities %j says %s', (opacities, said) => {
    expect(describeDocument(bakery(opacities))).toContain(said)
  })
})
