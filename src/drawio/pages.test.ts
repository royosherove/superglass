import { describe, expect, it } from 'vitest'
import { leftOutInAll } from './index'
import { DRAWIO_LIMITS } from './limits'
import { arrow, base64Of, box, bytesOf, deflated, holdsOfEveryFixture, opened, packed, page, refused } from './testing/file'

/** A page under a name, as draw.io writes one: plain cells or the words of the compressed form. */
const named = (name: string, body: string): string => `<diagram id="p" name="${name}">${body}</diagram>`

const fileOf = (...pages: string[]): string => `<mxfile>${pages.join('')}</mxfile>`

const ALPHA = page(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0), arrow('c', 'a', 'b'))
const OMEGA = page(box('z', 'Omega', 0, 0))

/** A page of so many shapes. */
const pageOf = (shapes: number): string => page(...Array.from({ length: shapes }, (_, at) => box(`s${at}`, `S${at}`, at, 0)))

/** What each diagram of an answer is: the number of its page, its name and the labels of its shapes. */
const drawings = (answer: Awaited<ReturnType<typeof opened>>): unknown[] => answer.pages.map(({ number, doc }) => [number, doc.name, Object.values(doc.nodes).map((node) => node.label)])

describe('the pages of a draw.io file', () => {
  it('makes of a file of one page one diagram named as the file, whatever the page is named', async () => {
    const answer = await opened(fileOf(named('Billing', ALPHA)), 'plan.drawio')
    expect([answer.inFile, answer.notOpened, drawings(answer)]).toEqual([1, [], [[1, 'plan', ['Alpha', 'Beta']]]])
  })

  it('makes a diagram of each of two pages, in the order of the file, each named as its page', async () => {
    const answer = await opened(fileOf(named('Billing', ALPHA), named('Ledger', OMEGA)), 'plan.drawio')
    expect([answer.inFile, answer.notOpened]).toEqual([2, []])
    expect(drawings(answer)).toEqual([
      [1, 'Billing', ['Alpha', 'Beta']],
      [2, 'Ledger', ['Omega']],
    ])
    expect(answer.pages.map((one) => one.counts)).toEqual([
      { shapes: 2, connectors: 1 },
      { shapes: 1, connectors: 0 },
    ])
    expect(new Set(answer.pages.map((one) => one.doc.id)).size).toBe(2)
  })

  it('names a page that has no name, or the one that draw.io gave it by its place, as the file with the number of the page', async () => {
    const answer = await opened(fileOf(named('', ALPHA), named('Page-2', OMEGA), named('page-3', OMEGA), `<diagram>${OMEGA}</diagram>`, named('Page-5 of the plan', OMEGA)), 'plan.v2.drawio')
    expect(answer.pages.map((one) => one.doc.name)).toEqual(['plan.v2 1', 'plan.v2 2', 'plan.v2 3', 'plan.v2 4', 'Page-5 of the plan'])
    const long = await opened(fileOf(named('', ALPHA), named('', OMEGA)), `${'n'.repeat(DRAWIO_LIMITS.name + 20)}.drawio`)
    expect(long.pages.map((one) => [one.doc.name.length, one.doc.name.slice(-2)])).toEqual([
      [DRAWIO_LIMITS.name, ' 1'],
      [DRAWIO_LIMITS.name, ' 2'],
    ])
  })

  it('keeps of the name of a page what the name of a layer keeps: one line, no hidden mark, so many characters at the most', async () => {
    const hostile = `Bill&#10;ing${String.fromCodePoint(0x202e)}&#9;desk&#0;`
    const answer = await opened(fileOf(named(hostile, ALPHA), named('x'.repeat(DRAWIO_LIMITS.name + 50), OMEGA)), 'plan.drawio')
    const [first, second] = answer.pages.map((one) => one.doc.name)
    expect(first).toMatch(/^Bill ?ing ?desk$/)
    expect(second).toBe('x'.repeat(DRAWIO_LIMITS.name))
  })

  it('reads the first twelve of thirteen pages and counts the thirteenth', async () => {
    const answer = await opened(fileOf(...Array.from({ length: 13 }, (_, at) => named(`P${at + 1}`, page(box('a', `Shape ${at + 1}`, 0, 0))))))
    expect([answer.inFile, answer.notOpened, DRAWIO_LIMITS.pages]).toEqual([13, [], 12])
    expect(drawings(answer)).toEqual(Array.from({ length: 12 }, (_, at) => [at + 1, `P${at + 1}`, [`Shape ${at + 1}`]]))
  })

  it('opens the good pages of a file, packed and plain, and says the damaged one and the one with nothing drawn by their numbers', async () => {
    const notDeflate = base64Of(bytesOf('these words are no stream'))
    const answer = await opened(fileOf(named('One', await packed(ALPHA)), named('Two', notDeflate), named('Three', OMEGA), named('Four', page()), named('Five', await packed(OMEGA))))
    expect(drawings(answer)).toEqual([
      [1, 'One', ['Alpha', 'Beta']],
      [3, 'Three', ['Omega']],
      [5, 'Five', ['Omega']],
    ])
    expect([answer.inFile, answer.notOpened]).toEqual([
      5,
      [
        { number: 2, refused: { kind: 'damaged' } },
        { number: 4, refused: { kind: 'nothingDrawn' } },
      ],
    ])
  })

  it('opens the good packed pages after a packed page that ends in its middle, and no label of that page reaches them', async () => {
    const cut = await packed(ALPHA.slice(0, ALPHA.lastIndexOf('<mxCell')))
    const answer = await opened(fileOf(named('One', cut), named('Two', await packed(OMEGA)), named('Three', await packed(ALPHA))))
    expect(drawings(answer)).toEqual([
      [2, 'Two', ['Omega']],
      [3, 'Three', ['Alpha', 'Beta']],
    ])
    expect(answer.notOpened).toEqual([{ number: 1, refused: { kind: 'damaged' } }])
  })

  it('refuses a file of which no page is a diagram by its first page', async () => {
    expect(await refused(fileOf(named('One', page()), named('Two', base64Of(bytesOf('no stream')))))).toEqual({ kind: 'nothingDrawn' })
    expect(await refused(fileOf(named('One', base64Of(bytesOf('no stream'))), named('Two', page())))).toEqual({ kind: 'damaged' })
    expect(await refused('<mxfile></mxfile>')).toEqual({ kind: 'nothingDrawn' })
  })

  it('holds the most of shapes over the pages together: the page that would pass it is said, and a later page that fits opens', { timeout: 120_000 }, async () => {
    const most = DRAWIO_LIMITS.ofEach
    const answer = await opened(fileOf(named('One', pageOf(most - 400)), named('Two', pageOf(600)), named('Three', pageOf(400)), named('Four', OMEGA)))
    expect(answer.pages.map((one) => [one.number, one.counts.shapes])).toEqual([
      [1, most - 400],
      [3, 400],
    ])
    expect(answer.notOpened).toEqual([
      { number: 2, refused: { kind: 'tooMany', shapes: most + 200, connectors: 0 } },
      { number: 4, refused: { kind: 'tooMany', shapes: most + 1, connectors: 0 } },
    ])
  })

  it('refuses a file of one page that holds too many with the counts of that page, as before', async () => {
    const most = DRAWIO_LIMITS.ofEach
    expect(await refused(fileOf(named('One', pageOf(most + 5))))).toEqual({ kind: 'tooMany', shapes: most + 5, connectors: 0 })
  })

  it('holds what the pages unpack to over the pages together', { timeout: 120_000 }, async () => {
    const padded = async (text: string, bytes: number): Promise<string> => base64Of(await deflated(bytesOf(`${' '.repeat(bytes - text.length)}${encodeURIComponent(text)}`)))
    const half = DRAWIO_LIMITS.unpackedBytes / 2
    const answer = await opened(fileOf(named('One', await padded(ALPHA, half + 4096)), named('Two', await padded(OMEGA, half)), named('Three', await packed(OMEGA)), named('Four', OMEGA)))
    expect(drawings(answer)).toEqual([
      [1, 'One', ['Alpha', 'Beta']],
      [4, 'Four', ['Omega']],
    ])
    expect(answer.notOpened).toEqual([
      { number: 2, refused: { kind: 'unpacksTooLarge' } },
      { number: 3, refused: { kind: 'unpacksTooLarge' } },
    ])
  })

  it('adds up what was left out of several pages, the larger count first', async () => {
    const icon = (id: string): string => box(id, 'Zed', 0, 0, 'shape=mxgraph.aws4.resourceIcon;')
    const answer = await opened(fileOf(named('One', page(icon('a'), box('b', 'Dashed', 0, 0, 'dashed=1;'))), named('Two', page(icon('a'), icon('b')))))
    const all = leftOutInAll(answer.pages)
    expect(all.reduce((sum, one) => sum + one.count, 0)).toBe(answer.pages.flatMap((one) => one.leftOut).reduce((sum, one) => sum + one.count, 0))
    expect(all.map((one) => one.count)).toEqual([...all.map((one) => one.count)].sort((a, b) => b - a))
    expect(all.length).toBeGreaterThan(0)
    expect(leftOutInAll(answer.pages.slice(0, 1))).toEqual(answer.pages[0].leftOut)
  })

  holdsOfEveryFixture()
})
