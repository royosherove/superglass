import { expect, it, vi } from 'vitest'
import { PACK_LIMITS, PACK_ROWS_MOST } from '../extend/packs/manifest'
import type { PackRow } from '../extend/packs/manifest'
import { cardOfRow, copiedPackForTools, PACK_LIST_MOST, yourPacksSaid } from './copiedPackPage'

/**
 * What the making of the longest list costs, by a count and no clock: the writer of marks (`showLines`) stands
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

it('writes the list of forty packs that are not read, with sentences of why of fillers, in one walk: the two ends of the block, and the head and the sentence of each row once', () => {
  const filler = String.fromCodePoint(0x115f)
  const rows: PackRow[] = Array.from({ length: PACK_ROWS_MOST }, (_, at) => ({ id: `sextant${at}`, name: `Sextant ${at}`, about: '', release: '', from: null, mark: 'm', icons: [], shapes: [], left: [], faults: [filler.repeat(PACK_LIMITS.sentence)] }))
  const listed = yourPacksSaid(rows, 'Ask again for one of them.', () => undefined)
  const [calls, letters] = [handed.calls, handed.letters]
  expect(listed.length).toBeLessThanOrEqual(PACK_LIST_MOST)
  expect(calls).toBe(2 + 2 * rows.length)
  const wholeRows = rows.map((pack) => copiedPackForTools({ card: cardOfRow(pack), shapes: [] }).split('\n').at(-1) ?? '')
  expect(letters).toBeLessThan(wholeRows.reduce((sum, line) => sum + line.length, 0) + 500)
})
