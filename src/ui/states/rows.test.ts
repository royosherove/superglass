import { describe, expect, it } from 'vitest'
import { FORMS } from '../../cornerMark/forms'
import type { FormName } from '../../cornerMark/forms'
import { createDocument } from '../../model/defaults'
import { STATE_MAX_LENGTH } from '../../model/shapeState'
import type { ArchDocument } from '../../model/types'
import { formData, markOfRow, rowOn, sameKey, shapesOfRow, statesOnStage } from './rows'
import { drawing, handed, HOSTILE, idOf, oneLineOnly } from './testkit'
import { moreSaid, rowSaid, showingOnlySaid } from './words'

describe('the key of the states that the stage shows', () => {
  it('has no row for a drawing in which no shape has a state', () => {
    expect(statesOnStage(drawing([undefined, undefined]), null)).toEqual({ rows: [], more: 0 })
    expect(statesOnStage(createDocument(), null)).toEqual({ rows: [], more: 0 })
  })

  it('has a row for each state: the ready words first in their order, then the others from A to Z, each as its first shape writes it, with how many shapes have it', () => {
    const doc = drawing(['spike', 'Built', undefined, 'planned', 'built', 'Blocked', 'PLANNED', 'planned'])
    expect(statesOnStage(doc, null)).toEqual({
      rows: [
        { word: 'planned', count: 3 },
        { word: 'Built', count: 2 },
        { word: 'Blocked', count: 1 },
        { word: 'spike', count: 1 },
      ],
      more: 0,
    })
  })

  it('shows eight rows and says how many states more there are', () => {
    const key = statesOnStage(drawing(Array.from({ length: 11 }, (_, at) => `state ${String.fromCharCode(97 + at)}`)), null)
    expect(key.rows.map((row) => row.word)).toEqual(['state a', 'state b', 'state c', 'state d', 'state e', 'state f', 'state g', 'state h'])
    expect(key.more).toBe(3)
  })

  it('leaves out the shapes of a layer that is hidden: the last one that goes takes the key with it', () => {
    const doc = drawing(['planned', 'built'])
    const hidden: ArchDocument = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }
    expect(statesOnStage(hidden, null)).toEqual({ rows: [], more: 0 })
  })

  it('leaves out the shapes that "show only" took off the stage', () => {
    const doc = drawing(['planned', 'built', 'planned'])
    expect(statesOnStage(doc, [idOf(doc, 'Shape 1'), idOf(doc, 'Shape 3')])).toEqual({ rows: [{ word: 'planned', count: 2 }], more: 0 })
    expect(statesOnStage(doc, [])).toEqual({ rows: [], more: 0 })
  })

  it('says a word of a stranger as one line, cut at the bound of a state', () => {
    const long = 'w'.repeat(STATE_MAX_LENGTH + 30)
    const words = statesOnStage(handed(drawing(['a', 'b']), [HOSTILE, long]), null).rows.map((row) => row.word)
    expect(words).toHaveLength(2)
    for (const word of words) {
      expect(oneLineOnly(word), JSON.stringify(word)).toBe(true)
      expect([...word].length).toBeLessThanOrEqual(STATE_MAX_LENGTH)
    }
    expect(words).toContain('w'.repeat(STATE_MAX_LENGTH))
  })
})

describe('what a row says', () => {
  it('says the word and how many shapes to a screen reader, one shape as one', () => {
    expect(rowSaid({ word: 'planned', count: 12 })).toBe('planned, 12 shapes')
    expect(rowSaid({ word: 'in review', count: 1 })).toBe('in review, 1 shape')
  })

  it('says how many states have no row', () => {
    expect(moreSaid(4)).toBe('and 4 more')
  })

  it('wears the mark that a shape with its state wears: its own for a ready word in any case, and one for every other word', () => {
    const marks = ['planned', 'Built', 'TESTED', 'open', 'closed', 'in review', 'spike'].map((word) => markOfRow({ word, count: 1 }))
    expect(marks).toEqual<FormName[]>(['planned', 'built', 'tested', 'open', 'closed', 'other', 'other'])
  })

  it('is the same key while the same states are counted the same, and another one when a count or a word changes', () => {
    const key = statesOnStage(drawing(['planned', 'built']), null)
    expect(sameKey(key, statesOnStage(drawing(['built', undefined, 'planned']), null))).toBe(true)
    expect(sameKey(key, statesOnStage(drawing(['planned', 'built', 'built']), null))).toBe(false)
    expect(sameKey(key, statesOnStage(drawing(['planned', 'Built']), null))).toBe(false)
    expect(sameKey(key, statesOnStage(drawing(['planned']), null))).toBe(false)
    expect(sameKey({ rows: key.rows, more: 0 }, { rows: key.rows, more: 2 })).toBe(false)
  })
})

describe('a form as the data of a path', () => {
  /** The closed lines of a path, each as its commands. */
  const lines = (data: string): string[][] => data.split('Z').filter(Boolean).map((line) => line.match(/[MLA][^MLA]*/g) ?? [])

  it.each(Object.entries(FORMS))('draws %s as one closed line for each line of the form, begun by a move, with numbers alone', (_name, form) => {
    const data = formData(form)
    expect(data.endsWith('Z')).toBe(true)
    expect(data).toMatch(/^[MLAZ\d\s.-]+$/)
    const drawn = lines(data)
    expect(drawn).toHaveLength(form.length)
    for (const line of drawn) {
      expect(line[0].startsWith('M')).toBe(true)
      expect(line.slice(1).some((command) => command.startsWith('M'))).toBe(false)
    }
  })

  it('draws a whole circle in two halves that end where they began, round the middle of the grid', () => {
    expect(formData([[{ radius: 8, from: 0, to: 360 }]])).toBe('M20 12A8 8 0 0 1 4 12A8 8 0 0 1 20 12Z')
  })

  it('turns an arc the way its angles run: clockwise on the page while they grow, the other way back', () => {
    expect(formData([[{ radius: 8, from: 0, to: 90 }, { radius: 4, from: 90, to: 0 }]])).toBe('M20 12A8 8 0 0 1 12 20L12 16A4 4 0 0 0 16 12Z')
  })

  it('draws a straight step to its point of the grid', () => {
    expect(formData([[{ x: 5.5, y: 10.2 }, { x: 18.5, y: 10.2 }, { x: 12, y: 13.804 }]])).toBe('M5.5 10.2L18.5 10.2L12 13.8Z')
  })
})

describe('the rows of the card that are pressed', () => {
  const doc = drawing(['planned', 'built', ' Planned', undefined, 'planned'])
  const [planned, built] = statesOnStage(doc, null).rows
  const ids = (...labels: string[]) => labels.map((label) => idOf(doc, label))

  it('a press on a row shows every shape of that state, however the shape writes the word', () => {
    expect(shapesOfRow(doc, planned, null)).toEqual(ids('Shape 1', 'Shape 3', 'Shape 5'))
    expect(shapesOfRow(doc, built, null)).toEqual(ids('Shape 2'))
  })

  it('shows as many shapes as the row counts, of a word of a stranger too', () => {
    const strange = handed(drawing(['a', 'b', 'a']), [HOSTILE, HOSTILE])
    for (const row of statesOnStage(strange, null).rows) expect(shapesOfRow(strange, row, null), row.word).toHaveLength(row.count)
  })

  it('shows no shape of a hidden layer and, while a phase holds the stage, none that is not there', () => {
    const hidden: ArchDocument = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }
    expect(shapesOfRow(hidden, planned, null)).toEqual([])
    expect(shapesOfRow(doc, planned, ids('Shape 2', 'Shape 5'))).toEqual(ids('Shape 5'))
  })

  it('a row is on while exactly the shapes of its state are shown alone', () => {
    expect(rowOn(doc, ids('Shape 5', 'Shape 1', 'Shape 3'), null)).toEqual({ word: 'planned', count: 3 })
    expect(rowOn(doc, ids('Shape 2'), null)).toEqual({ word: 'built', count: 1 })
  })

  it('no row is on while everything is shown, or a part of a state, or more than a state', () => {
    expect(rowOn(doc, null, null)).toBeUndefined()
    expect(rowOn(doc, ids('Shape 1', 'Shape 3'), null)).toBeUndefined()
    expect(rowOn(doc, ids('Shape 1', 'Shape 3', 'Shape 5', 'Shape 4'), null)).toBeUndefined()
    expect(rowOn(doc, ids('Shape 1', 'Shape 2', 'Shape 3', 'Shape 5'), null)).toBeUndefined()
    expect(rowOn(doc, ids('Shape 4'), null)).toBeUndefined()
  })

  it('while a phase holds the stage a row is on for the shapes of its state that are there', () => {
    const there = ids('Shape 1', 'Shape 2', 'Shape 4')
    expect(rowOn(doc, ids('Shape 1'), there)).toEqual({ word: 'planned', count: 1 })
    expect(rowOn(doc, there, there)).toBeUndefined()
  })

  it('says in one sentence of the status line how many shapes show, of which state, and the two ways back', () => {
    expect(showingOnlySaid('planned', { shown: 3, total: 12 })).toBe('Showing only 3 of 12 shapes: planned. Esc or the same row again shows everything.')
    expect(showingOnlySaid('built', { shown: 1, total: 1 })).toBe('Showing only 1 of 1 shape: built. Esc or the same row again shows everything.')
    expect(showingOnlySaid('w'.repeat(STATE_MAX_LENGTH), { shown: 99999, total: 99999 }).length).toBeLessThanOrEqual(120)
  })
})
