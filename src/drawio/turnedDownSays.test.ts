import { describe, expect, it } from 'vitest'
import { sankeysOf } from '../model/sankey'
import { answerOf } from './answer'
import { SANKEY_PAGE_STYLE } from './draw'
import { leftOutInAll, openedSays, readDrawio, sankeysAmong } from './index'
import type { DrawioAsked, DrawioRead } from './index'
import { arrow, bar, box, bytesOf, drawn, file, line, page, point, ribbon, withoutIds } from './testing/file'
import { sankeysSay } from './words'

/*
 * A page whose wide connectors bear every mark of a Sankey but one opens as shapes and connectors, and opens as a
 * Sankey for whoever asks. Where it is nearly a Sankey it says which mark it lacks and how to ask; where it is far
 * from one it says nothing of a Sankey and keeps the reason as a fact. A page with no such marks is no Sankey,
 * asked or not.
 * Every drawing here is made up.
 */

/** A thick line with no head. */
const thick = (width: number): string => `strokeWidth=${width};endArrow=none`

/** The cells of shapes in a row, by their names, and of lines between them, each as "from to width". */
function cells(names: readonly string[], lines: readonly string[]): string[] {
  const shapes = names.map((name, at) => box(name, name, 160 * (at % 6), 120 * Math.floor(at / 6)))
  return [...shapes, ...lines.map((one, at) => arrow(`e${at}`, ...(one.split(' ') as [string, string, string]).map((part, of) => (of === 2 ? thick(Number(part)) : part)) as [string, string, string]))]
}

/** A trunk of routers with a switch hung on one: the router takes in 8 and gives out 13. */
const UNEVEN = cells(['Edge', 'Core', 'Hall', 'Annex', 'Switch'], ['Edge Core 8', 'Core Hall 8', 'Hall Annex 8', 'Core Switch 5'])
/** A mill whose yard is drawn a fifth short: the mill takes in 50 and gives out 40. */
const SHORT = cells(['Pit', 'Mill', 'Yard', 'Tip'], ['Pit Mill 50', 'Mill Yard 25', 'Mill Tip 15'])
/** A year of a farm, which ends where it began. */
const RING = cells(['Sow', 'Reap', 'Store'], ['Sow Reap 10', 'Reap Store 10', 'Store Sow 9'])
/** A quarry that fills three yards: nothing flows through a shape. */
const NO_THROUGH = cells(['Quarry', 'North', 'South', 'West'], ['Quarry North 30', 'Quarry South 20', 'Quarry West 10'])
/** A flowchart of thin arrows. */
const PLAIN = [box('a', 'Ask', 0, 0), box('b', 'Answer', 240, 0), arrow('e', 'a', 'b')]

type Read = Exclude<DrawioRead, { refused: unknown }>

async function read(fixture: string, asked?: DrawioAsked): Promise<Read> {
  const answer = await readDrawio(bytesOf(fixture), 'plan.drawio', { asked })
  if ('refused' in answer) throw new Error(`refused: ${answer.refused.kind}`)
  return answer
}

const says = (answer: Read): string => openedSays('plan.drawio', { inFile: answer.inFile, opened: answer.pages.length, notOpened: answer.notOpened, asSankey: sankeysAmong(answer.pages) }, leftOutInAll(answer.pages))

const BY = { shapes: 'add --as-shapes', sankey: 'add --as-sankey' }
const OFFERS_THE_SANKEY = 'To open pages drawn with wide connectors as Sankeys instead, add --as-sankey.'

describe('a draw.io page whose wide connectors are turned down as a Sankey, with nothing asked', () => {
  it.each([
    ['uneven', SHORT, 'its wide connectors do not balance at a shape, which gives out more or less than it takes in'],
    ['ring', RING, 'its wide connectors lead round in a circle'],
  ])('that is nearly a Sankey opens as shapes and connectors, is marked "%s" and says why in one sentence', async (reason, fixture, why) => {
    const answer = await read(drawn(...fixture))
    const [{ sankey, turnedDown, nearly, doc }] = answer.pages
    expect({ sankey, turnedDown, nearly, sankeys: sankeysOf(doc).length }).toEqual({ sankey: undefined, turnedDown: reason, nearly: true, sankeys: 0 })
    expect(says(answer)).toBe(`Opened “plan.drawio” as a new diagram. Page 1 opened as shapes and connectors, not as a Sankey: ${why}. The draw.io file stays as it is.`)
  })

  it.each([
    ['uneven', 'a network map of thick lines', UNEVEN],
    ['noThrough', 'a page that nothing flows through', NO_THROUGH],
  ])('that is far from a Sankey keeps "%s" as a fact and says nothing of a Sankey: %s', async (reason, _what, fixture) => {
    const answer = await read(drawn(...fixture))
    const [{ sankey, turnedDown, nearly, doc }] = answer.pages
    expect({ sankey, turnedDown, nearly, sankeys: sankeysOf(doc).length }).toEqual({ sankey: undefined, turnedDown: reason, nearly: undefined, sankeys: 0 })
    expect(says(answer)).toBe('Opened “plan.drawio” as a new diagram. The draw.io file stays as it is.')
    expect(answerOf(answer, 'plan.drawio', BY).after).toEqual([])
  })

  it('is the page that shapes asked for give, but for its marks', async () => {
    for (const fixture of [UNEVEN, SHORT, RING, NO_THROUGH]) {
      const { pages } = await read(drawn(...fixture))
      const asShapes = await read(drawn(...fixture), 'shapes')
      expect([asShapes.pages[0].turnedDown, asShapes.pages[0].nearly, asShapes.pages[0].asShapes]).toEqual([undefined, undefined, undefined])
      expect(withoutIds({ ...asShapes, pages: pages.map(({ turnedDown: _why, nearly: _near, ...made }) => made) })).toEqual(withoutIds(asShapes))
    }
  })

  it('ends the answer of a command with how to ask for the Sankey, after how to ask for the shapes where a page opened as one', async () => {
    const works = cells(['Pit', 'Mill', 'Yard', 'Tip'], ['Pit Mill 50', 'Mill Yard 30', 'Mill Tip 20'])
    expect(answerOf(await read(drawn(...RING)), 'plan.drawio', BY).after).toEqual([OFFERS_THE_SANKEY])
    expect(answerOf(await read(file(page(...UNEVEN), page(...SHORT))), 'plan.drawio', BY).after).toEqual([OFFERS_THE_SANKEY])
    const both = await read(file(page(...works), page(...RING), page(...PLAIN)))
    expect(answerOf(both, 'plan.drawio', BY).after).toEqual(['To open every page as shapes and connectors instead, add --as-shapes.', OFFERS_THE_SANKEY])
    expect(answerOf(await read(drawn(...PLAIN)), 'plan.drawio', BY).after).toEqual([])
  })

  it('says the pages of each reason in one sentence, in the order of the reasons', async () => {
    const { pages } = await read(file(page(...RING), page(...SHORT), page(...RING), page(...UNEVEN), page(...PLAIN)))
    expect(sankeysSay(sankeysAmong(pages))).toEqual([
      'Page 2 opened as shapes and connectors, not as a Sankey: its wide connectors do not balance at a shape, which gives out more or less than it takes in.',
      'Pages 1 and 3 opened as shapes and connectors, not as Sankeys: the wide connectors of each lead round in a circle.',
    ])
  })
})

describe('a draw.io file of which a Sankey is asked', () => {
  it.each([
    ['a shape that gives out more than it takes in', UNEVEN, 4, 5],
    ['no shape that something flows through', NO_THROUGH, 3, 4],
  ])('opens a page with %s as a Sankey of its bands', async (_what, fixture, bands, bars) => {
    const [{ sankey, turnedDown, noSankey, counts, doc }] = (await read(drawn(...fixture), 'sankey')).pages
    expect({ sankey, turnedDown, noSankey, counts, sankeys: sankeysOf(doc).length }).toEqual({ sankey: { bands, barsMade: 0 }, turnedDown: undefined, noSankey: undefined, counts: { shapes: bars, connectors: bands }, sankeys: 1 })
  })

  it('makes the Sankey that is asked in the style of every page of wide connectors', async () => {
    const [{ doc }] = (await read(drawn(...NO_THROUGH), 'sankey')).pages
    expect(sankeysOf(doc).map(({ style }) => style)).toEqual([SANKEY_PAGE_STYLE])
  })

  it('lays a ring as the maker of a Sankey of rows lays one: a band of it goes back', async () => {
    const answer = await read(drawn(...RING), 'sankey')
    const [{ sankey, doc }] = answer.pages
    expect(sankey).toEqual({ bands: 3, barsMade: 0 })
    expect(Object.values(doc.edges).filter((band) => band.back).length).toBe(1)
    expect(says(answer)).toBe('Opened “plan.drawio” as a new diagram. Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table. The draw.io file stays as it is.')
    expect(answerOf(answer, 'plan.drawio', BY).after).toEqual(['To open every page as shapes and connectors instead, add --as-shapes.'])
  })

  it('opens a page with no marks of bands as it opens with nothing asked, and says that it is no Sankey', async () => {
    const answer = await read(file(page(...PLAIN), page(...RING), page(...PLAIN)), 'sankey')
    const plain = await read(file(page(...PLAIN), page(...RING), page(...PLAIN)))
    expect(answer.pages.map(({ sankey, noSankey }) => [sankey !== undefined, noSankey])).toEqual([[false, 'noBands'], [true, undefined], [false, 'noBands']])
    expect(withoutIds({ ...answer, pages: [answer.pages[0]].map(({ noSankey: _why, ...made }) => made) })).toEqual(withoutIds({ ...plain, pages: [plain.pages[0]] }))
    expect(sankeysSay(sankeysAmong(answer.pages)).at(-1)).toBe('Pages 1 and 3 have no wide connectors that make a Sankey: they were opened as shapes and connectors.')
  })

  it('says of a page whose bands the maker lays no Sankey of that it could not be laid, and opens its shapes', async () => {
    // Two bands that join the same two shapes the same way are one to the maker.
    const twice = cells(['Pit', 'Mill', 'Yard'], ['Pit Mill 20', 'Pit Mill 30', 'Mill Yard 50'])
    const answer = await read(drawn(...twice), 'sankey')
    expect(answer.pages.map(({ sankey, noSankey, counts }) => ({ sankey, noSankey, counts }))).toEqual([{ sankey: undefined, noSankey: 'notLaid', counts: { shapes: 3, connectors: 3 } }])
    expect(sankeysSay(sankeysAmong(answer.pages))).toEqual([
      'Page 1 could not be laid as a Sankey (two of its wide connectors join the same two shapes the same way, or it makes too many bars or bands): it was opened as shapes and connectors.',
    ])
    expect((await read(drawn(...twice))).pages[0].turnedDown).toBeUndefined()
  })
})

describe('a draw.io page that is drawn as a Sankey whose bands end on no shape, opened as shapes', () => {
  /** A till with one band in from a free end and two out to free ends. */
  const till = [
    bar('till', 'Till', 300, 100, 20, 200),
    line('in', 'target="till"', point('sourcePoint', 100, 200), ribbon(50)),
    line('out1', 'source="till"', point('targetPoint', 520, 150), ribbon(30)),
    line('out2', 'source="till"', point('targetPoint', 520, 260), ribbon(20)),
  ]

  it('says how many of its wide connectors were left out because they end on no shape', async () => {
    expect((await read(drawn(...till))).pages[0].sankey).toEqual({ bands: 3, barsMade: 3 })
    const answer = await read(drawn(...till), 'shapes')
    expect(answer.pages[0].counts).toEqual({ shapes: 1, connectors: 0 })
    expect(sankeysSay(sankeysAmong(answer.pages))).toEqual(['Page 1 is drawn as a Sankey: it was opened as shapes and connectors, as asked. 3 of its wide connectors end on no shape and were left out.'])
  })
})
