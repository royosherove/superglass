import { describe, expect, it } from 'vitest'
import { LONGEST_FILE_NAME, namesTaken, stemOf } from './namesOfMany'

/** What the files of several diagrams are called, before their extension. The marks that a reader does not see are made from their numbers. */

/** A letter of four bytes. */
const FOUR = String.fromCodePoint(0x20000)

describe('the name of a file of several', () => {
  it.each([
    ['bakery', null, 'bakery'],
    ['bakery', { id: 'g1', name: 'Inside the oven' }, 'bakery--g1-inside-the-oven'],
    ['Bäckerei am Markt', null, 'Bäckerei am Markt'],
    ['../bakery', { id: '../g1', name: '/srv/x' }, 'bakery--g1-srv-x'],
    [`bak${String.fromCodePoint(0x202e)}ery`, null, 'bakery'],
    ['con', null, 'con-shape'],
    ['', null, 'diagram'],
  ])('of %j and %j is %j', (drawing, inside, name) => {
    expect(stemOf(drawing, inside)).toBe(name)
  })

  it.each([
    ['letters of four bytes in every part', (end: string) => stemOf(FOUR.repeat(60), { id: `${FOUR.repeat(39)}`, name: `${FOUR.repeat(30)}${end}` })],
    ['a long id of a drawing', (end: string) => stemOf(`${'bakery-'.repeat(27)}${end}`, null)],
    ['a long id of a drawing that no disk takes', (end: string) => stemOf(`${'bakery/'.repeat(27)}${end}`, null)],
    ['a long id of a drawing with a diagram inside', (end: string) => stemOf(`${'bakery-'.repeat(27)}${end}`, { id: 'g1', name: 'Inside the oven' })],
  ])('has %s, is held to its bytes and stays apart from one that begins alike', (_, named) => {
    const [first, again, second] = [named('one'), named('one'), named('two')]
    for (const name of [first, second]) expect(new TextEncoder().encode(`${name}-diagram-500.superglass.json`).length).toBeLessThanOrEqual(LONGEST_FILE_NAME)
    expect([first === again, first === second]).toEqual([true, false])
    expect(first).toMatch(/[^-]-[0-9a-f]{8}$/)
  })

  it('is given once: a name that differs by its capitals alone is taken', () => {
    const names = namesTaken()
    expect(names.take('bakery.png', 'first')).toBeUndefined()
    expect(names.take('Bakery.png', 'second')).toBe('first')
  })
})
