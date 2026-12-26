import { describe, expect, it } from 'vitest'
import { describeChanges } from './diff'
import { describeDocument } from './outline'
import { cut, lineOf, styled, yard, yardOf, yardWithInside } from './testing/kilnYard'

/**
 * The corners of a shape that its file says are cut straight (`corner` of its style): what the list of what
 * changed says where the word came, went or changed, and what the line of the shape says in the outline.
 */

const plain = yard()
const FORTY = 'snip'.repeat(10)
const worded = (word: unknown) => styled(plain, 'kiln', 'corner', word)

describe('the corners of a shape in the list of what changed', () => {
  it.each([
    ['the word came', plain, cut(plain, 'kiln'), ['changed the corners of kiln "Kiln" to cut']],
    ['the word went', cut(plain, 'kiln'), plain, ['changed the corners of kiln "Kiln" to round']],
    ['the word in a capital', cut(plain, 'kiln'), worded('Cut'), ['changed the corners of kiln "Kiln" to "Cut"']],
    ['a word of 40 letters', cut(plain, 'kiln'), worded(FORTY), [`changed the corners of kiln "Kiln" to "${FORTY}"`]],
    ['the same word again', cut(plain, 'kiln'), cut(plain, 'kiln'), []],
    ['a radius beside it', plain, styled(cut(plain, 'kiln'), 'kiln', 'radius', 24), ['changed the corner radius of kiln "Kiln" to 24', 'changed the corners of kiln "Kiln" to cut']],
  ])('%s', (_what, before, now, lines) => {
    expect(describeChanges(before, now)).toEqual(lines)
  })

  it('twelve shapes whose corners are cut are one counted line', () => {
    const twelve = yardOf(12)
    const boxes = Array.from({ length: 12 }, (_, at) => `b${at + 1}`)
    expect(describeChanges(twelve, cut(twelve, ...boxes))).toEqual(['changed the corners of 12 shapes to cut'])
  })

  it('twelve shapes with unlike words are one counted line that says no word', () => {
    const twelve = yardOf(12)
    const boxes = Array.from({ length: 12 }, (_, at) => `b${at + 1}`)
    expect(describeChanges(twelve, styled(cut(twelve, ...boxes), 'b1', 'corner', 'Snip'))).toEqual(['changed the corners of 12 shapes'])
  })

  it('a shape of a diagram inside says its line under the name of that diagram', () => {
    const inside = yardWithInside()
    const [line, ...rest] = describeChanges(inside, cut(inside, 'brick'))
    expect(rest).toEqual([])
    expect(line).toMatch(/^in sub-diagram g1 "Inside the kiln": changed the corners of brick "Brick" to cut$/)
  })
})

describe('the corners of a shape in the outline', () => {
  const outlined = (doc: ReturnType<typeof yard>, shape = 'kiln'): string => lineOf(describeDocument(doc), shape)

  it('cut corners stand right behind the corner radius', () => {
    expect(outlined(styled(cut(plain, 'kiln'), 'kiln', 'radius', 24))).toBe(`${outlined(plain)}, corner radius 24, corners cut`)
  })

  it('cut corners stand without a radius', () => {
    expect(outlined(cut(plain, 'kiln'))).toBe(`${outlined(plain)}, corners cut`)
  })

  it('a kind that answers no word for its corners says the word that its file keeps', () => {
    expect(outlined(cut(plain, 'vat'), 'vat')).toBe(`${outlined(plain, 'vat')}, corners cut`)
  })

  it('another word stands between quotation marks', () => {
    expect(outlined(worded('Snip'))).toBe(`${outlined(plain)}, corners "Snip"`)
  })

  it('a drawing that says no word is outlined as before', () => {
    expect(describeDocument(plain)).not.toContain('corners')
    expect(describeDocument(worded(undefined))).toBe(describeDocument(plain))
  })
})
