import { describe, expect, it } from 'vitest'
import { READY_STATES } from '../../model/shapeState'
import { stateMenuRows, statesOffered } from './stateMenuRows'
import type { StateMenuRow } from './stateMenuRows'

/** The rows of the menu "Set state…": which stand, which is ticked and which is lit, on drawings made up here. */

const shapes = (...states: (string | undefined)[]): { state?: string }[] => states.map((state) => (state === undefined ? {} : { state }))
const said = (row: StateMenuRow): string => (row.kind === 'none' ? 'None' : row.kind === 'typed' ? `+${row.word}` : row.word) + (row.kind !== 'typed' && row.ticked ? ' ✓' : '')
/** The menu for a drawing with these states, of which the first `selected` shapes are selected. */
const menu = (drawing: (string | undefined)[], selected: number, typed = '') => {
  const all = shapes(...drawing)
  const { rows, lit } = stateMenuRows(statesOffered(all), all.slice(0, selected), typed)
  return { rows: rows.map(said), lit: rows[lit] && said(rows[lit]) }
}
const READY = [...READY_STATES]

describe('the rows of the menu "Set state…" with nothing typed', () => {
  it('are "None", the five ready states, then the words of the drawing that are no ready word, each once', () => {
    expect(menu(['in review', undefined, 'built', 'on hold', 'In  Review'], 1).rows).toEqual(['None', ...READY, 'in review ✓', 'on hold'])
  })

  it('give no row to a state of the drawing that is a ready word in other capitals, nor to one that reads "None"', () => {
    expect(menu(['PLANNED', 'Tested', 'none'], 0).rows).toEqual(['None', ...READY])
  })

  it('tick a word only where every selected shape says it, capitals and spaces aside', () => {
    expect(menu(['Built', ' built', 'open'], 2).rows).toEqual(['None', 'planned', 'built ✓', 'tested', 'open', 'closed'])
    expect(menu(['built', 'open'], 2).rows).toEqual(['None', ...READY])
    expect(menu(['built', undefined], 2).rows).toEqual(['None', ...READY])
  })

  it('tick "None" only where no selected shape has a state', () => {
    expect(menu([undefined, undefined, 'open'], 2).rows[0]).toBe('None ✓')
    expect(menu([undefined, 'open'], 2).rows[0]).toBe('None')
    expect(menu(['open'], 0).rows[0]).toBe('None')
  })

  it('light the row that every selected shape says, else the first ready state, and never "None"', () => {
    expect(menu(['tested', 'tested'], 2).lit).toBe('tested ✓')
    expect(menu(['in review', 'in review'], 2).lit).toBe('in review ✓')
    expect(menu(['tested', 'open'], 2).lit).toBe('planned')
    expect(menu([undefined, undefined], 2).lit).toBe('planned')
  })
})

describe('the rows of the menu "Set state…" while a word is typed', () => {
  it('are the rows that hold what is typed, the first state among them lit', () => {
    expect(menu(['in review', 'on hold'], 1, 'OPE')).toEqual({ rows: ['open', '+OPE'], lit: 'open' })
    expect(menu(['in review', 'on hold'], 1, ' re ')).toEqual({ rows: ['in review ✓', '+re'], lit: 'in review ✓' })
  })

  it('offer a word that no row says as exactly one more row, as it is typed, and none for a word that a row says', () => {
    expect(menu(['in review'], 1, ' Shipped  to two ')).toEqual({ rows: ['+Shipped  to two'], lit: '+Shipped  to two' })
    expect(menu(['in review'], 1, 'BUILT').rows).toEqual(['built'])
    expect(menu(['in review'], 1, 'In Review').rows).toEqual(['in review ✓'])
  })

  it('take "none" in any capitals for the row "None" and never for a state of that name', () => {
    expect(menu(['open'], 1, 'NoNe')).toEqual({ rows: ['None'], lit: 'None' })
    expect(menu(['open'], 1, ' none ')).toEqual({ rows: ['None'], lit: 'None' })
  })

  it('light a half-typed "None" only where it is the only row: the typed word comes before it', () => {
    expect(menu(['open'], 1, 'non')).toEqual({ rows: ['None', '+non'], lit: '+non' })
    expect(menu(['open'], 1, 'n')).toEqual({ rows: ['None', 'planned', 'open ✓', '+n'], lit: 'planned' })
  })

  it('offer no row for a text that says nothing, which narrows nothing, nor for a text of 25 letters', () => {
    const nothing = String.fromCodePoint(0x20, 0x200b, 0x20)
    expect(menu(['open'], 1, nothing)).toEqual(menu(['open'], 1))
    expect(menu(['open'], 1, 'a'.repeat(24)).rows).toEqual([`+${'a'.repeat(24)}`])
    expect(menu(['open'], 1, 'a'.repeat(25)).rows).toEqual([])
  })
})

describe('the rows of the menu "Set state…" on a large drawing', () => {
  const large = Array.from({ length: 5000 }, (_, at) => ({ state: `Stage ${String(at % 300).padStart(3, '0')}` }))

  it('are sixteen at the most on 5,000 shapes with 300 states, the state of the selection among them', () => {
    const offered = statesOffered(large)
    const selected = large.filter((shape) => shape.state === 'Stage 250')
    const { rows } = stateMenuRows(offered, selected, '')
    expect(rows.length).toBe(15)
    expect(rows.map(said).at(-1)).toBe('Stage 250 ✓')
    expect(stateMenuRows(offered, selected, 'e').rows.length).toBeLessThanOrEqual(16)
    expect(stateMenuRows(offered, selected, 'stage 299').rows.map(said)).toEqual(['+stage 299'])
  })

  it('walk the shapes of the drawing once for one opening', () => {
    let walks = 0
    let read = 0
    const counted: Iterable<{ state?: string }> = {
      [Symbol.iterator]: () => {
        walks += 1
        const inner = large[Symbol.iterator]()
        return { next: () => ((read += 1), inner.next()) }
      },
    }
    statesOffered(counted)
    expect(walks).toBe(1)
    expect(read).toBe(large.length + 1)
  })
})
