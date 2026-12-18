import { describe, expect, it } from 'vitest'
import { FREEHAND_SETS, SHIPPED_SETS, freehandIds, type PackSays } from './shippedSets'

/*
 * Which shipped sets draw their lines by hand: read from each set's small file, at `brings.iconSet.lines`.
 */

const smallFileOf = (id: string): string => `../../builtin/${id}/superglass-pack.json`
const saying = (lines: unknown): PackSays => ({ name: 'A set', brings: { iconSet: { order: 8, lines } } })

describe('the sets whose small file says that their lines are drawn by hand', () => {
  it('a set that says exactly "freehand" is in, by the name of its folder', () => {
    expect([...freehandIds({ [smallFileOf('pen')]: saying('freehand'), [smallFileOf('quill-two')]: saying('freehand'), [smallFileOf('ruler')]: saying('exact') })]).toEqual(['pen', 'quill-two'])
  })

  it.each([['Freehand'], ['FREEHAND'], [' freehand'], ['freehand '], ['exact'], [''], [true], [1], [{ freehand: true }], [['freehand']], [null], [undefined]])('a set that says %j there is not in', (lines) => {
    expect(freehandIds({ [smallFileOf('pen')]: saying(lines) }).size).toBe(0)
  })

  it('a set from outside the build cannot say it', () => {
    expect(freehandIds({ [smallFileOf('x-pen')]: saying('freehand') }).size).toBe(0)
  })

  it('a pack that brings no icon set is not in, wherever it writes the word', () => {
    const elsewhere = { name: 'A pack', lines: 'freehand', brings: { lines: 'freehand', shapes: { lines: 'freehand' } } } as PackSays
    expect(freehandIds({ [smallFileOf('pen')]: elsewhere, [smallFileOf('quill')]: {}, [smallFileOf('nib')]: { brings: { iconSet: undefined } } }).size).toBe(0)
  })

  it('no small file at all gives no set', () => {
    expect(freehandIds({}).size).toBe(0)
  })

  it('every set of the build that says it is a set that the choosers list', () => {
    const listed = new Set(SHIPPED_SETS.map((set) => set.id))
    expect([...FREEHAND_SETS].filter((id) => !listed.has(id))).toEqual([])
  })
})
