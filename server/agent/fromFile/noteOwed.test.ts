import { describe, expect, it } from 'vitest'
import { applyOps } from '../../../src/api/ops'
import { NOT_KEPT, noteOp, USUAL_FIGURES } from '../../../src/fromFile/note'
import { createDocument } from '../../../src/model/defaults'
import type { ArchDocument } from '../../../src/model/types'
import { MOST_READ, noteOwed } from './noteOwed'

/** Whether a turn that was told to draw a file owes the line that says no note stands on the new drawing. */

const FILE = 'kiln.yml'
const withNotes = (...notes: string[][]): ArchDocument => applyOps(createDocument('Kiln'), [{ op: 'addShape', concept: 'build', label: 'fire' }, ...notes.map((lines) => noteOp(lines))]).doc
const WHOLE = withNotes(['A firing schedule.', `Drawn from ${FILE}.`, 'Left out: the glaze table', 'Could not tell: nothing', USUAL_FIGURES, NOT_KEPT])
const BARE = withNotes()
const ONE_LETTER_OFF = withNotes([`${FILE} is a firing schedule.`, `Drawn from ${FILE}`, 'Left out: nothing'])
const OF_ANOTHER_FILE = withNotes(['A list of clays.', 'Drawn from clays.yml.', 'Left out: nothing'])

/** A reader over made-up diagrams that counts how often it is asked; an id that it does not hold is a diagram that is gone. */
function shelf(held: Record<string, ArchDocument>) {
  const asked: string[] = []
  const read = async (id: string): Promise<ArchDocument> => {
    asked.push(id)
    if (!(id in held)) throw new Error('No such diagram.')
    return held[id]
  }
  return { asked, read }
}

describe('whether a turn owes the line that no note stands on the new drawing', () => {
  it.each([
    ['a note with the line of the app to the letter', WHOLE, false],
    ['no note at all', BARE, true],
    ['a note whose own sentence names the file while the line of the app differs by one letter', ONE_LETTER_OFF, true],
    ['a note of another file alone', OF_ANOTHER_FILE, true],
  ])('%s: owed %s', async (_, doc, owed) => {
    const { asked, read } = shelf({ kiln: doc })
    expect(await noteOwed(FILE, ['kiln'], read)).toBe(owed)
    expect(asked).toEqual(['kiln'])
  })

  it('owes nothing where one of two made diagrams holds the note, and reads the last made first', async () => {
    const early = shelf({ first: WHOLE, second: BARE })
    expect(await noteOwed(FILE, ['first', 'second'], early.read)).toBe(false)
    expect(early.asked).toEqual(['second', 'first'])
    const late = shelf({ first: BARE, second: WHOLE })
    expect(await noteOwed(FILE, ['first', 'second'], late.read)).toBe(false)
    expect(late.asked).toEqual(['second'])
  })

  it('counts no made diagram that is gone: nothing is owed where none stands, and the one that stands decides', async () => {
    const none = shelf({})
    expect(await noteOwed(FILE, ['gone'], none.read)).toBe(false)
    expect(none.asked).toEqual(['gone'])
    expect(await noteOwed(FILE, ['kiln', 'gone'], shelf({ kiln: BARE }).read)).toBe(true)
  })

  it('answers at once and reads nothing where no block was told or no diagram was made', () => {
    const { asked, read } = shelf({ kiln: BARE })
    expect(noteOwed(null, ['kiln'], read)).toBe(false)
    expect(noteOwed(FILE, [], read)).toBe(false)
    expect(asked).toEqual([])
  })

  it('reads no more made diagrams than the bound, the last made, each once', async () => {
    const ids = Array.from({ length: MOST_READ + 3 }, (_, at) => `kiln-${at}`)
    const { asked, read } = shelf(Object.fromEntries(ids.map((id) => [id, BARE])))
    expect(await noteOwed(FILE, [...ids, ...ids], read)).toBe(true)
    expect(asked).toEqual(ids.slice(-MOST_READ).reverse())
    expect(MOST_READ).toBe(4)
  })

  it('answers and does not throw where the reader throws, at once or later', async () => {
    const atOnce = (): never => {
      throw new Error('The disk is gone.')
    }
    expect(await noteOwed(FILE, ['kiln'], atOnce)).toBe(false)
    expect(await noteOwed(FILE, ['kiln'], () => Promise.reject(new Error('The disk is gone.')))).toBe(false)
  })
})
