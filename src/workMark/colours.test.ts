import { describe, expect, it } from 'vitest'
import { contrast, isHexColor } from '../model/colors'
import { MARK_FORMS } from '../model/choices'
import { BACKGROUNDS } from '../model/defaults'
import { FORMS_APART, MARK_COLOURS, nextColour, nextLook, sameLook } from './colours'
import type { Look } from './colours'

/** The looks "Give every source its own colour" hands to this many sources, one after the other. */
function handedOut(count: number, travels: 'work' | 'data'): Look[] {
  const used: Look[] = []
  for (let i = 0; i < count; i++) used.push(nextLook(used, travels))
  return used
}

/** How many of these looks are the same as another of them. */
const alike = (looks: readonly Look[], travels: 'work' | 'data'): number => looks.filter((one) => looks.some((other) => other !== one && sameLook(one, other, travels))).length

describe('the colours a mark is offered', () => {
  it('are six colours that differ, each with a name and an id of its own', () => {
    expect(MARK_COLOURS).toHaveLength(6)
    for (const key of ['id', 'name', 'color'] as const) expect(new Set(MARK_COLOURS.map((swatch) => swatch[key])).size, key).toBe(6)
    for (const swatch of MARK_COLOURS) expect(isHexColor(swatch.color) && swatch.color === swatch.color.toLowerCase(), swatch.name).toBe(true)
  })

  it('are told from every canvas colour the app offers, dark and light: a contrast of 2 to 1 at the least', () => {
    for (const background of BACKGROUNDS) {
      for (const swatch of MARK_COLOURS) expect(contrast(swatch.color, background.color), `${swatch.name} on ${background.name}`).toBeGreaterThanOrEqual(2)
    }
  })

  it('hands out each colour once before any a second time, in the order of the list', () => {
    const used: string[] = []
    for (let i = 0; i < MARK_COLOURS.length * 2; i++) used.push(nextColour(used))
    const list = MARK_COLOURS.map((swatch) => swatch.color)
    expect(used).toEqual([...list, ...list])
  })

  it('keeps the neighbours of the app’s accents for last: amber shows the selection and the step in hand on a dark diagram, blue on a light one', () => {
    expect(MARK_COLOURS.slice(-2).map((swatch) => swatch.id)).toEqual(['blue', 'orange'])
  })

  it('passes over a colour a mark has already, however it is written', () => {
    expect(nextColour([MARK_COLOURS[0].color.toUpperCase()])).toBe(MARK_COLOURS[1].color)
    expect(nextColour(['#123456'])).toBe(MARK_COLOURS[0].color)
  })
})

describe('the looks handed out to every source', () => {
  const colours = MARK_COLOURS.map((swatch) => swatch.color)

  it('are the six colours on the usual tile for six sources, in the order of the list, in both interfaces', () => {
    for (const travels of ['work', 'data'] as const) expect(handedOut(6, travels), travels).toEqual(colours.map((color) => ({ color })))
  })

  it('give the seventh tile the first colour again in a form of its own: seven sources, no two the same', () => {
    const seven = handedOut(7, 'work')
    expect(seven[6]).toEqual({ color: colours[0], form: FORMS_APART[0] })
    expect(alike(seven, 'work')).toBe(0)
  })

  it('tell twenty-four tiles apart, each colour in each form, and have nothing left for the twenty-fifth but a look taken again', () => {
    const all = handedOut(25, 'work')
    expect(alike(all.slice(0, 24), 'work')).toBe(0)
    expect(all.slice(6, 12)).toEqual(colours.map((color) => ({ color, form: FORMS_APART[0] })))
    expect(all[24]).toEqual({ color: colours[0] })
    expect(alike(all, 'work')).toBe(2)
  })

  it('have a colour alone for a dot, which has no form: the seventh dot shares the first one’s, and of twenty-five every one shares', () => {
    const seven = handedOut(7, 'data')
    expect(seven[6]).toEqual({ color: colours[0] })
    expect(alike(seven, 'data')).toBe(2)
    const all = handedOut(25, 'data')
    expect(all.every((look) => look.form === undefined)).toBe(true)
    expect(alike(all, 'data')).toBe(25)
    // Evenly: no colour is handed out a sixth time while another has been handed out four times.
    expect(colours.map((color) => all.filter((look) => look.color === color).length)).toEqual([5, 4, 4, 4, 4, 4])
  })

  it('hand out every form the model has, the one that differs most from the usual tile first', () => {
    expect([...FORMS_APART].sort()).toEqual([...MARK_FORMS].sort())
    expect(FORMS_APART[0]).toBe('diamond')
    expect(FORMS_APART.at(-1)).toBe('dot')
  })

  it('pass over a look a mark of the drawing has already: a colour set by hand, a form set by hand', () => {
    expect(nextLook([{ color: colours[0].toUpperCase() }], 'work')).toEqual({ color: colours[1] })
    // The first colour is free on the usual tile while its one mark is a diamond; a dot has no form to tell by.
    expect(nextLook([{ color: colours[0], form: 'diamond' }], 'work')).toEqual({ color: colours[0] })
    expect(nextLook([{ color: colours[0], form: 'diamond' }], 'data')).toEqual({ color: colours[1] })
  })
})
