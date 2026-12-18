import { describe, expect, it } from 'vitest'
import { STATE_MAX_LENGTH } from '../model/shapeState'
import { statesShown } from './key'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)
const shapes = (...states: Array<string | undefined>): Array<{ state?: string }> => states.map((state) => (state === undefined ? {} : { state }))
const words = (...states: Array<string | undefined>): string[] => statesShown(shapes(...states)).rows.map((row) => row.word)

describe('the key of the states in use', () => {
  it('has no row for shapes with no state', () => {
    expect(statesShown([])).toEqual({ rows: [], more: 0 })
    expect(statesShown(shapes(undefined, undefined))).toEqual({ rows: [], more: 0 })
  })

  it('counts the shapes of each state and says the word as the first shape writes it, case and white space ignored', () => {
    expect(statesShown(shapes('Planned', undefined, 'planned', 'in  review', 'In Review', 'PLANNED'))).toEqual({
      rows: [
        { word: 'Planned', count: 3 },
        { word: 'in  review', count: 2 },
      ],
      more: 0,
    })
  })

  it('lists the ready words first, in their order, then the words of somebody\'s own from A to Z', () => {
    expect(words('zeta', 'closed', 'Blocked', 'open', 'tested', 'alpha', 'built', 'planned')).toEqual(['planned', 'built', 'tested', 'open', 'closed', 'alpha', 'Blocked', 'zeta'])
  })

  it('has eight rows at the most and says how many states more are in use', () => {
    const many = Array.from({ length: 11 }, (_, at) => `w${String(at + 1).padStart(2, '0')}`)
    const key = statesShown(shapes('open', ...many, 'open'))
    expect(key.rows.map((row) => row.word)).toEqual(['open', ...many.slice(0, 7)])
    expect(key.rows[0].count).toBe(2)
    expect(key.more).toBe(4)
    expect(statesShown(shapes(...many.slice(0, 8))).more).toBe(0)
  })

  it('says a word as one line with no mark that turns the direction of a text, and counts it with the same word without the mark', () => {
    expect(statesShown(shapes(`${made(0x202e)}planned`, 'planned'))).toEqual({ rows: [{ word: 'planned', count: 2 }], more: 0 })
    expect(statesShown(shapes(made(0x202e))).rows).toEqual([])
  })

  it('cuts a word that is longer than a state may be, and never between the two halves of one letter', () => {
    expect(words(`${'x'.repeat(STATE_MAX_LENGTH - 1)}${made(0x1f600)}yz`)).toEqual(['x'.repeat(STATE_MAX_LENGTH - 1)])
    expect(words('y'.repeat(STATE_MAX_LENGTH + 6))[0]).toHaveLength(STATE_MAX_LENGTH)
  })
})
