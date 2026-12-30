import { describe, expect, it } from 'vitest'
import { fontSaid, typeSaid } from '../../look/testing/fontsMadeUp'
import { brokenText, placeIn } from './brandLines'

/** Every letter half as wide as the text is high: at a size of one, ten letters are five wide. */
const HALF = typeSaid(fontSaid(500))
const broken = (text: string, most: number) => brokenText(text, 1, most, 'regular', HALF)

describe('words in the font of a brand, with their lines broken', () => {
  it('have a break in the place of the space at which the kept widths break them', () => {
    expect(broken('Bread oven', 3)).toEqual({ text: 'Bread\noven', moved: [] })
    expect(broken('Bread oven', 5)).toEqual({ text: 'Bread oven', moved: [] })
  })

  it('keep the breaks that they had, and the empty lines', () => {
    expect(broken('Bread\n\noven', 9).text).toBe('Bread\n\noven')
  })

  it('have as many letters as before where a space gave way, so that a word keeps its ink', () => {
    const { text } = broken('Bread  oven and tea', 3)
    expect(text).toHaveLength('Bread  oven and tea'.length)
  })

  it('leave a word whole that is wider than a line, and break one of more than a line of letters, and say where letters moved on', () => {
    expect(broken('Sourdough', 2.5).text).toBe('Sourdough')
    const long = 'ab'.repeat(40)
    const cut = broken(long, 30)
    expect(cut.text).toBe(`${long.slice(0, 60)}\n${long.slice(60)}`)
    expect([0, 59, 60, 79].map((at) => placeIn(cut, at))).toEqual([0, 59, 61, 80])
  })
})
