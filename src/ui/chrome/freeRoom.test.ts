// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { fitFreeRoom, FORM } from './freeRoom'

/**
 * What stands in the room the top bar leaves free is laid in the roomiest of its forms that the room holds. A
 * test's page lays nothing out, so the widths are said here: the room's, and the thing's in each form.
 */
const FORMS = ['long', 'short', 'picture']

function roomOf(width: number, widths: Record<string, number>): HTMLElement {
  const room = document.createElement('span')
  const thing = document.createElement('button')
  room.append(thing)
  room.getBoundingClientRect = () => ({ width }) as DOMRect
  thing.getBoundingClientRect = () => ({ width: widths[room.getAttribute(FORM) ?? ''] }) as DOMRect
  return room
}

const STATUS = { long: 160, short: 96, picture: 28 }

describe('what stands in the room the top bar leaves free', () => {
  it.each([
    [400, 'long'],
    [160, 'long'],
    [159.9, 'short'],
    [96, 'short'],
    [95, 'picture'],
    [28, 'picture'],
  ])('in a room of %d px it is laid in its roomiest form that the room holds whole: %s', (width, form) => {
    const room = roomOf(width, STATUS)
    fitFreeRoom(room, FORMS)
    expect(room.getAttribute(FORM)).toBe(form)
  })

  it('is never left out: where the room holds none of its forms it is laid in the last', () => {
    const room = roomOf(0, STATUS)
    fitFreeRoom(room, FORMS)
    expect(room.getAttribute(FORM)).toBe('picture')
  })

  it('gives the roomier form back as soon as the room holds it again', () => {
    let width = 40
    const room = roomOf(0, STATUS)
    room.getBoundingClientRect = () => ({ width }) as DOMRect
    fitFreeRoom(room, FORMS)
    expect(room.getAttribute(FORM)).toBe('picture')
    width = 200
    fitFreeRoom(room, FORMS)
    expect(room.getAttribute(FORM)).toBe('long')
  })

  it('an empty room is marked with the first form and nothing is measured', () => {
    const room = document.createElement('span')
    fitFreeRoom(room, FORMS)
    expect(room.getAttribute(FORM)).toBe('long')
  })
})
