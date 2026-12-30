import { describe, expect, it } from 'vitest'
import { namesTaken, stemOf } from './namesOfMany'

/** What the files of several diagrams are called, before their extension. The marks that a reader does not see are made from their numbers. */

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

  it('is given once: a name that differs by its capitals alone is taken', () => {
    const names = namesTaken()
    expect(names.take('bakery.png', 'first')).toBeUndefined()
    expect(names.take('Bakery.png', 'second')).toBe('first')
  })
})
