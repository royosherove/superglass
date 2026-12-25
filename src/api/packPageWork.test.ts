import { expect, it, vi } from 'vitest'
import { cardLines, packCard } from '../extend/packs/card'
import { PACK_LIMITS } from '../extend/packs/manifest'
import { copiedPackForTools, PACK_PAGE_MOST } from './copiedPackPage'
import type { PageShape } from './copiedPackPage'

/**
 * What the making of the largest page costs, by a count and no clock: the writer of marks (`showLines`) stands
 * here with a counter in front of it, and the real one behind.
 */

const handed = vi.hoisted(() => ({ calls: 0, letters: 0 }))

vi.mock('./fields', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./fields')>()
  return {
    ...actual,
    showLines: (text: string): string => {
      handed.calls += 1
      handed.letters += text.length
      return actual.showLines(text)
    },
  }
})

it('writes the page of 200 shapes of fillers by number in one walk: each line of its card and of a shape once and its foot, fewer letters than one page holds', () => {
  const filler = String.fromCodePoint(0x115f)
  const shapes: PageShape[] = Array.from({ length: PACK_LIMITS.shapes }, (_, at) => ({ id: `dial${at}`, name: `n${filler.repeat(39)}`, hint: `h${filler.repeat(119)}`, picture: false }))
  const row = { id: 'planetarium', name: 'The planetarium', about: 'A sky indoors.', release: '', icons: [], left: [], faults: [] }
  const card = packCard(row, {}, shapes)
  const page = copiedPackForTools({ card, shapes })
  expect(page.length).toBeLessThanOrEqual(PACK_PAGE_MOST)
  expect(handed.calls).toBe(cardLines(card).length + shapes.length + 1)
  expect(handed.letters).toBeLessThan(PACK_PAGE_MOST)
})

it('takes the last lines of what was left out of a card in one walk: as many lists are cut for 2,000 such lines as for 300', () => {
  const cuts = (many: number): number => {
    const row = { id: 'orrery', name: 'The orrery', about: 'Wheels for the planets.', release: '', icons: [], left: Array.from({ length: many }, (_, at) => `${at} ${'z'.repeat(990)}`), faults: [] }
    const card = packCard(row, {}, [])
    const cut = vi.spyOn(Array.prototype, 'slice')
    const page = copiedPackForTools({ card, shapes: [] })
    const count = cut.mock.calls.length
    cut.mockRestore()
    expect(page.length).toBeLessThanOrEqual(PACK_PAGE_MOST)
    expect(page.split('\n').at(-1)).toMatch(/^ {2}And \d+ more\.$/)
    return count
  }
  expect(cuts(2000)).toBe(cuts(300))
})
