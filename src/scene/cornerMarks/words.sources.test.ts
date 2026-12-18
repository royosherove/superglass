import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { READY_STATES } from '../../model/shapeState'
import { sourcesOf } from '../../testing/imports'

/*
 * Which mark a shape wears, with which form, is said in one place (src/cornerMark/worn.ts). Held by the
 * sources of the folders that draw a mark, this one for the stage and the card "States" of the interface: a
 * file there that read the state of a shape, named a ready word or compared a form with a text would answer
 * that question a second time.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const textOf = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

/** The folders that draw a mark, each with how many source files it has at the least and the file that asks the one place. */
const FOLDERS: [folder: string, files: number, asks: string][] = [
  ['src/scene/cornerMarks', 5, 'CornerMarks.tsx'],
  ['src/ui/states', 2, 'rows.ts'],
]
const THE_ONE_PLACE = '../../cornerMark/worn'

const TEXT = String.raw`['"\`]`
const IS = String.raw`\s*[!=]==?\s*`
const WORD = String.raw`\b\w*(?:state|form|word)\w*`
const READS_THE_STATE = /\.state\b/g
const NAMES_A_READY_WORD = new RegExp(`${TEXT}\\s*(?:${READY_STATES.join('|')})\\s*${TEXT}`, 'gi')
/** A state, a word or a form compared with a text, from either side, or a `switch` over one. */
const COMPARES_A_WORD = new RegExp(`${WORD}${IS}${TEXT}|${TEXT}${IS}[\\w.?!()]*${WORD}|\\bswitch\\s*\\([^)]*${WORD}`, 'gi')

/** The lines of a text at which it answers by itself which mark a shape wears. */
function answersAt(text: string): number[] {
  const lines = [READS_THE_STATE, NAMES_A_READY_WORD, COMPARES_A_WORD].flatMap((finder) => [...text.matchAll(finder)].map((found) => text.slice(0, found.index).split('\n').length))
  return [...new Set(lines)].sort((a, b) => a - b)
}

describe('the one place that says which mark a shape wears, held by the sources of the folders that draw a mark', () => {
  it.each(FOLDERS)('no file of %s reads a state, names a ready word or compares a form with a text', (folder, least) => {
    const files = sourcesOf(folder)
    expect(files.length).toBeGreaterThanOrEqual(least)
    expect(files.flatMap((file) => answersAt(textOf(file)).map((line) => `${file}:${line}`))).toEqual([])
  })

  it.each(FOLDERS)('%s is handed its marks by the one place', (folder, _least, asks) => {
    expect(sourcesOf(folder).filter((file) => textOf(file).includes(`from '${THE_ONE_PLACE}'`))).toContain(`${folder}/${asks}`)
  })

  it.each([
    ["if (node.state === 'planned') return RING", [1]],
    ['const full = shape.state !== undefined', [1]],
    ["const a = 1\nconst hollow = form === 'open'", [2]],
    ['const cell = CELLS["built"]', [1]],
    ['if (`tested` == mark.word) tick()', [1]],
    ['switch (mark.form) {', [1]],
    ["const spare = 'Closed '", [1]],
  ])('the finder finds %j', (text, lines) => {
    expect(answersAt(text)).toEqual(lines)
  })

  it.each([
    ['const cell = book.cellOf(form)'],
    ["const SPARE: FormName = 'other'"],
    ['slots.seat(slot, seat, book.cellOf(mark.form))'],
    ['if (form && corner) door.seat(slot.current, form, seat)'],
    ["geometry.setAttribute('stands', all)"],
    ['const worn = mark !== undefined'],
  ])('the finder lets %j be', (text) => {
    expect(answersAt(text)).toEqual([])
  })
})
