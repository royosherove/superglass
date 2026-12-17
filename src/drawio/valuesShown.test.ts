import { describe, expect, it, vi } from 'vitest'
import { XML_MOST_VALUE_BYTES } from '../solid/model/xml'
import { itByTheClock, roomFor } from '../testing/time'
import { readDrawio } from './index'
import { labelOf } from './label'
import { DRAWIO_LIMITS } from './limits'
import { bytesOf, cell, file, geometry, holdsOfEveryFixture, opened, packed, refused, wrapped } from './testing/file'

vi.mock('./label', async (original) => {
  const label = await original<typeof import('./label')>()
  return { ...label, labelOf: vi.fn(label.labelOf) }
})

/** A shape on the layer whose label is written with placeholders. */
const named = (id: string, label: string, values = ''): string => wrapped('object', `label="${label}" placeholders="1" ${values} id="${id}"`, cell('style="html=1;" vertex="1" parent="1"', geometry(0, 0)))

/** The name of the layer, in a word that no sentence of the app holds. */
const LAYER = 'Depot'

/** A page whose layer holds one value `v`, with so many small shapes on it whose label is that value, and the cells after them. */
const underOneValue = (labels: number, value: string, ...after: string[]): string =>
  `<mxGraphModel><root><mxCell id="0"/>${wrapped('object', `label="${LAYER}" v="${value}" id="1"`, cell('parent="0"'))}${Array.from({ length: labels }, (_, at) => named(`s${at}`, '%v%')).join('')}${after.join('')}</root></mxGraphModel>`

/** A value of as many bytes as a value may have. */
const LARGE = 'v'.repeat(XML_MOST_VALUE_BYTES)

/** How many labels the room of a file fills with that value. */
const FILLED = DRAWIO_LIMITS.valueBytesShown / LARGE.length

const counted = (leftOut: readonly { kind: string; count: number }[]): Record<string, number> => Object.fromEntries(leftOut.map((one) => [one.kind, one.count]))

describe('the values that the labels of a draw.io file are filled with', () => {
  it('fills labels with as many bytes of values as the bound of a file says: a placeholder after them stays as written, and its shape is counted', async () => {
    const { labels, leftOut } = await opened(file(underOneValue(FILLED + 2, LARGE)))
    expect(labels.slice(0, FILLED).map((label) => label.length)).toEqual(Array.from({ length: FILLED }, () => DRAWIO_LIMITS.labelCharacters))
    expect([labels.slice(FILLED), counted(leftOut)]).toEqual([['%v%', '%v%'], { notRead: FILLED + 2, links: 1 }])
  })

  it('counts the details of a shape whose own value found no room in its label', async () => {
    const { labels, leftOut } = await opened(file(underOneValue(FILLED, LARGE, named('own', '%team%', 'team="Payments"'))))
    expect([labels[FILLED], counted(leftOut)]).toEqual(['%team%', { notRead: FILLED + 1, links: 2 }])
  })

  it('fills a label with a value of no bytes after the room is spent', async () => {
    const { labels } = await opened(file(underOneValue(FILLED, LARGE, named('own', 'Ledger%none%', 'none=""'))))
    expect(labels[FILLED]).toBe('Ledger')
  })

  it('cleans no more bytes of values than the bound says, however many labels name one large value', async () => {
    const cleaned = vi.mocked(labelOf)
    cleaned.mockClear()
    const labels = 2_000
    expect((await refused(file(underOneValue(labels, LARGE)))).kind).toBe('tooMany')
    const bytes = cleaned.mock.calls.reduce((sum, [text]) => sum + text.length, 0)
    expect(bytes).toBeLessThanOrEqual(DRAWIO_LIMITS.valueBytesShown + labels * '%v%'.length + LAYER.length)
  })

  itByTheClock('reads 100,000 small labels that each name one value of 64 KB in seconds, plain and as one compressed page', { timeout: 120_000 }, async () => {
    // The value is HTML, whose tags are dropped in each label that shows it.
    const tagged = '&lt;br&gt;a'
    const model = underOneValue(100_000, tagged.repeat(Math.floor(XML_MOST_VALUE_BYTES / tagged.length)))
    for (const fixture of [file(model), file(await packed(model))]) {
      const bytes = bytesOf(fixture)
      const began = performance.now()
      expect(await readDrawio(bytes, 'plan.drawio')).toMatchObject({ refused: { kind: 'tooMany' } })
      // Measured on a machine at work on all its cores: 0.98 s plain, 1.11 s compressed.
      expect(performance.now() - began).toBeLessThan(roomFor(1.11))
    }
  })

  holdsOfEveryFixture()
})
