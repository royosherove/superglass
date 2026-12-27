import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FONT_NOT_ON_A_BAND, FONT_WENT_WITH_THE_BAND, fontNotOnBandsSays, fontOffBandsSays } from '../look/words'
import { createDocument, createNode } from '../model/defaults'
import { bandsOf, readSankeys } from '../model/sankey'
import type { ArchDocument, EdgeStyle } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { describeDocument } from './outline'
import { refusal } from './testing/refusal'

/**
 * An operation sets the font of the label of a connector by one word of its style, `font`: "mono" sets the
 * label in the monospace font, "none" gives the usual font back and leaves no key, and so does null on a
 * connector that stands. A band of a Sankey bears no label and takes no font: `connect` and `updateConnector`
 * are refused for one, a connector that becomes a band gives its font up, and "none" takes off a font that a
 * band bears; `updateWhere` leaves the font of each other band as it was and counts them in one line.
 */

vi.mock('../model/sankey', async (original) => {
  const actual = await original<typeof import('../model/sankey')>()
  return { ...actual, readSankeys: vi.fn(actual.readSankeys) }
})

const readings = vi.mocked(readSankeys)

beforeEach(() => {
  readings.mockClear()
})

type Op = Record<string, unknown>

const MONO = { font: 'mono' } as const
const USUAL = { font: 'none' } as const
const INK = '#335577'

/** A bakery of three boxes: `tray` from the oven to the rack says "Trays", `queue` from the rack to the till says nothing. */
function bakery(): ArchDocument {
  return applyOps(createDocument('Bakery'), [
    { op: 'addShape', id: 'oven', label: 'Oven' },
    { op: 'addShape', id: 'rack', label: 'Rack', position: { x: 400, z: 0 } },
    { op: 'addShape', id: 'till', label: 'Till', position: { x: 800, z: 0 } },
    { op: 'connect', id: 'tray', from: 'oven', to: 'rack', label: 'Trays' },
    { op: 'connect', id: 'queue', from: 'rack', to: 'till' },
  ]).doc
}

/** A drawing with a Sankey of three bands beside what it held: flour and water into dough, dough into bread. */
function withMill(doc: ArchDocument): ArchDocument {
  return applyOps(doc, [
    {
      op: 'setSankey',
      links: [
        { from: 'Flour', to: 'Dough', value: 8 },
        { from: 'Water', to: 'Dough', value: 3 },
        { from: 'Dough', to: 'Bread', value: 9 },
      ],
    },
  ]).doc
}

const bandIds = (doc: ArchDocument): string[] => bandsOf(doc, 'sk1').map((band) => band.id)
const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const styleOf = (doc: ArchDocument, connector: string): EdgeStyle => doc.edges[connector].style
const fontOf = (doc: ArchDocument, connector: string): string | undefined => styleOf(doc, connector).font
const saysAFont = (doc: ArchDocument, connector: string): boolean => 'font' in styleOf(doc, connector)
const restyle = (connector: string, style: object): Op => ({ op: 'updateConnector', connector, style })
const bytes = (doc: ArchDocument): string => serializeDocument(doc)
const throughAFile = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(bytes(doc))).doc

/** What stands between the brackets of the line of a connector in the outline, by its id. */
function looksOf(doc: ArchDocument, id: string): string {
  const line = describeDocument(doc).split('\n').find((candidate) => [' ', ',', ')'].some((next) => candidate.includes(`(${id}${next}`))) ?? ''
  return line.slice(line.lastIndexOf(`(${id}`))
}

describe('the font of the label of a connector, by an operation', () => {
  it('connect lays the word on a new connector, and none leaves no key on it', () => {
    const { doc } = run(
      bakery(),
      { op: 'connect', id: 'bell', from: 'till', to: 'oven', label: 'Rings', style: MONO },
      { op: 'connect', id: 'chute', from: 'oven', to: 'till', label: 'Falls', style: USUAL },
    )
    expect(fontOf(doc, 'bell')).toBe('mono')
    expect(saysAFont(doc, 'chute')).toBe(false)
  })

  it('updateConnector sets it on a connector that stands, and none takes the key away', () => {
    const set = run(bakery(), restyle('tray', MONO)).doc
    expect(fontOf(set, 'tray')).toBe('mono')
    expect(saysAFont(run(set, restyle('tray', USUAL)).doc, 'tray')).toBe(false)
  })

  it('updateWhere sets it on every connector of the drawing, and takes it back', () => {
    const set = run(bakery(), { op: 'updateWhere', connectors: {}, set: { style: MONO } })
    expect(['tray', 'queue'].map((connector) => fontOf(set.doc, connector))).toEqual(['mono', 'mono'])
    expect(set.warnings).toEqual([])
    const back = run(set.doc, { op: 'updateWhere', connectors: {}, set: { style: USUAL } }).doc
    expect(['tray', 'queue'].map((connector) => saysAFont(back, connector))).toEqual([false, false])
  })

  it.each(['serif', 'Mono', '', 7, true, 'w'.repeat(300)])('%j is no font: refused in words that say what can be written, within 160 letters', (wrong) => {
    const said = refusal(bakery(), restyle('tray', { font: wrong }))
    expect(said.startsWith('ops[0] (updateConnector): "style.font" must be one of "mono", "none", not '), said).toBe(true)
    expect(said.length).toBeLessThanOrEqual(160)
  })

  it('null takes the font off a connector that stands, as none does, and says nothing on a new one', () => {
    const mono = run(bakery(), restyle('tray', MONO)).doc
    const { doc, warnings } = run(mono, restyle('tray', { font: null }))
    expect([saysAFont(doc, 'tray'), looksOf(doc, 'tray').includes('font')]).toEqual([false, false])
    expect(styleOf(doc, 'tray')).toEqual(styleOf(run(mono, restyle('tray', USUAL)).doc, 'tray'))
    expect(warnings).toEqual([])
    expect(saysAFont(run(mono, restyle('queue', { font: null })).doc, 'queue')).toBe(false)
    expect(saysAFont(run(mono, { op: 'connect', id: 'bell', from: 'till', to: 'oven', style: { font: null } }).doc, 'bell')).toBe(false)
  })

  it('updateWhere with null takes it off every connector that it matches', () => {
    const mono = run(bakery(), { op: 'updateWhere', connectors: {}, set: { style: MONO } }).doc
    const { doc, results } = run(mono, { op: 'updateWhere', connectors: {}, set: { style: { font: null } } })
    expect(['tray', 'queue'].map((connector) => saysAFont(doc, connector))).toEqual([false, false])
    expect(results[0].matched).toBe(2)
  })

  it('a connector with no label takes the word', () => {
    const { doc } = run(bakery(), restyle('queue', MONO))
    expect([doc.edges.queue.label, fontOf(doc, 'queue')]).toEqual(['', 'mono'])
  })
})

describe('the font and a band of a Sankey', () => {
  const mill = withMill(bakery())
  const [flour, water, dough] = bandIds(mill)

  it('stands on a drawing of two plain connectors and three bands', () => {
    expect(bandIds(mill)).toHaveLength(3)
    expect(Object.keys(mill.edges)).toHaveLength(5)
  })

  it.each([MONO, USUAL])('connect with a value and %j is refused by the fixed sentence, and leaves no connector', (style) => {
    expect(refusal(mill, { op: 'connect', id: 'more', from: 'Flour', to: 'Bread', value: 2, style })).toBe(`ops[0] (connect): ${FONT_NOT_ON_A_BAND}`)
    expect(Object.keys(mill.edges)).toHaveLength(5)
  })

  it.each([MONO, USUAL])('updateConnector with %j on a band is refused by the same sentence', (style) => {
    expect(refusal(mill, restyle(flour, style))).toBe(`ops[0] (updateConnector): ${FONT_NOT_ON_A_BAND}`)
  })

  it('the sentence holds nothing that was sent', () => {
    const named = run(mill, { op: 'updateConnector', connector: flour, label: 'Sacks of rye' }).doc
    const said = refusal(named, restyle(flour, MONO))
    for (const sent of [flour, 'Sacks', 'mono', 'sk1']) expect(said.replace('ops[0] (updateConnector): ', '')).not.toContain(sent)
  })

  it('an updateConnector that makes the band a plain connector and says the word is carried out', () => {
    const { doc } = run(mill, { op: 'updateConnector', connector: flour, value: null, style: MONO })
    expect(fontOf(doc, flour)).toBe('mono')
    expect(bandIds(doc)).not.toContain(flour)
  })

  it('an updateConnector that makes a plain connector between two bars a band and says the word is refused', () => {
    const spare = run(mill, { op: 'connect', id: 'spare', from: 'Flour', to: 'Bread' }).doc
    expect(refusal(spare, { op: 'updateConnector', connector: 'spare', value: 4, style: MONO })).toBe(`ops[0] (updateConnector): ${FONT_NOT_ON_A_BAND}`)
    expect(fontOf(run(spare, restyle('spare', MONO)).doc, 'spare')).toBe('mono')
  })

  it('updateWhere with the word and a colour writes the word on the plain connectors, the colour on all, and counts the bands in one line of the batch', () => {
    const read = structuredClone(mill)
    read.edges[water].style.font = 'mono'
    const { doc, warnings, results } = run(read, { op: 'updateWhere', connectors: {}, set: { style: { ...USUAL, color: INK } } }, { op: 'updateWhere', connectors: {}, set: { style: { ...MONO, color: INK } } })
    expect(['tray', 'queue'].map((connector) => fontOf(doc, connector))).toEqual(['mono', 'mono'])
    expect(Object.values(doc.edges).map((edge) => edge.style.color)).toEqual(Array.from({ length: 5 }, () => INK))
    expect([flour, water, dough].map((band) => saysAFont(doc, band))).toEqual([false, false, false])
    expect(results.map((result) => result.matched)).toEqual([5, 5])
    expect(warnings).toEqual([`ops[0] (updateWhere): ${fontNotOnBandsSays(3)}`, `ops[0] (updateWhere): ${fontOffBandsSays(1)}`])
  })

  it('updateWhere with the word alone whose matches are all bands is carried out, writes nothing and says the line', () => {
    const bandsAlone = withMill(createDocument('Mill'))
    const { doc, warnings, results } = run(bandsAlone, { op: 'updateWhere', connectors: {}, set: { style: MONO } })
    expect(results[0].matched).toBe(3)
    expect(doc.edges).toEqual(bandsAlone.edges)
    expect(warnings).toEqual([`ops[0] (updateWhere): ${fontNotOnBandsSays(3)}`])
  })

  it('a band whose file says a font is restyled by a colour as before, and the font stays', () => {
    const read = structuredClone(mill)
    read.edges[water].style.font = 'mono'
    const { doc, warnings } = run(read, restyle(water, { color: INK }))
    expect([styleOf(doc, water).color, fontOf(doc, water)]).toEqual([INK, 'mono'])
    expect(warnings).toEqual([])
  })
})

describe('a connector that an operation makes a band', () => {
  const made: Op = { op: 'connect', id: 'spare', from: 'Flour', to: 'Bread', style: MONO }
  const asBand: Op = { op: 'updateConnector', connector: 'spare', value: 4 }
  const IS_A_BAND = 'The connector spare is a band of the Sankey sk1 now and carries 4.'
  const mill = withMill(bakery())

  it('gives up its font with the change, and the answer says so after what it says of the band', () => {
    const spare = run(mill, made).doc
    expect(looksOf(spare, 'spare')).toContain('font mono')
    const { doc, results, warnings } = run(spare, asBand)
    expect(bandIds(doc)).toContain('spare')
    expect(saysAFont(doc, 'spare')).toBe(false)
    expect(looksOf(doc, 'spare')).not.toContain('font')
    expect(results[0].say).toBe(`${IS_A_BAND} ${FONT_WENT_WITH_THE_BAND}`)
    expect(warnings).toEqual([])
  })

  it('gives it up in the batch that made it with the font as well', () => {
    const { doc, results } = run(mill, made, asBand)
    expect([bandIds(doc).includes('spare'), saysAFont(doc, 'spare')]).toEqual([true, false])
    expect(results[1].say).toBe(`${IS_A_BAND} ${FONT_WENT_WITH_THE_BAND}`)
  })

  it('says nothing of a font where it had none', () => {
    const { doc, results } = run(mill, { ...made, style: {} }, asBand)
    expect(saysAFont(doc, 'spare')).toBe(false)
    expect(results[1].say).toBe(IS_A_BAND)
  })

  it('keeps the font where the amount of a band changes: that makes no band', () => {
    const read = structuredClone(mill)
    const [flour] = bandIds(read)
    read.edges[flour].style.font = 'mono'
    expect(fontOf(run(read, { op: 'updateConnector', connector: flour, value: 5 }).doc, flour)).toBe('mono')
  })
})

describe('none on a band that bears a font from a file', () => {
  const read = withMill(bakery())
  const [flour, water, dough] = bandIds(read)
  read.edges[water].style.font = 'mono'

  it('updateConnector takes the font off, and one line says so', () => {
    expect(looksOf(read, water)).toContain('font mono')
    const { doc, warnings } = run(read, restyle(water, USUAL))
    expect(saysAFont(doc, water)).toBe(false)
    expect(looksOf(doc, water)).not.toContain('font')
    expect(bandIds(doc)).toContain(water)
    expect(warnings).toEqual([`ops[0] (updateConnector): ${fontOffBandsSays(1)}`])
  })

  it('updateConnector with mono on it stays refused, and so does none on a band that bears no font', () => {
    expect(refusal(read, restyle(water, MONO))).toBe(`ops[0] (updateConnector): ${FONT_NOT_ON_A_BAND}`)
    expect(refusal(read, restyle(flour, USUAL))).toBe(`ops[0] (updateConnector): ${FONT_NOT_ON_A_BAND}`)
  })

  it('updateWhere takes the font off it, leaves the bands that bear none and counts each kind', () => {
    const { doc, warnings } = run(read, { op: 'updateWhere', connectors: {}, set: { style: USUAL } })
    expect([flour, water, dough].map((band) => saysAFont(doc, band))).toEqual([false, false, false])
    expect(warnings).toEqual([`ops[0] (updateWhere): ${fontNotOnBandsSays(2)}`, `ops[0] (updateWhere): ${fontOffBandsSays(1)}`])
  })

  it('updateWhere with mono leaves the font that the band bears', () => {
    const { doc, warnings } = run(read, { op: 'updateWhere', connectors: {}, set: { style: MONO } })
    expect(fontOf(doc, water)).toBe('mono')
    expect(warnings).toEqual([`ops[0] (updateWhere): ${fontNotOnBandsSays(3)}`])
  })

  it('a connector with a font that one operation makes a band and gives none is a band with no font', () => {
    const spare = run(read, { op: 'connect', id: 'spare', from: 'Flour', to: 'Bread', style: MONO }).doc
    const { doc, warnings } = run(spare, { op: 'updateConnector', connector: 'spare', value: 4, style: USUAL })
    expect([bandIds(doc).includes('spare'), saysAFont(doc, 'spare')]).toEqual([true, false])
    expect(warnings).toEqual([`ops[0] (updateConnector): ${fontOffBandsSays(1)}`])
  })
})

describe('null for the font, beside a Sankey', () => {
  const read = withMill(bakery())
  const [flour, water] = bandIds(read)
  read.edges[water].style.font = 'mono'
  const NOTHING = { font: null }

  it('connect with a value and null makes the band: null says nothing on a new connector', () => {
    const { doc } = run(read, { op: 'connect', id: 'more', from: 'Flour', to: 'Bread', value: 2, style: NOTHING })
    expect([bandIds(doc).includes('more'), saysAFont(doc, 'more')]).toEqual([true, false])
  })

  it('on a band it does what none does: it takes off the font that the band bears, and is refused on a band with none', () => {
    const { doc, warnings } = run(read, restyle(water, NOTHING))
    expect(saysAFont(doc, water)).toBe(false)
    expect(warnings).toEqual([`ops[0] (updateConnector): ${fontOffBandsSays(1)}`])
    expect(refusal(read, restyle(flour, NOTHING))).toBe(`ops[0] (updateConnector): ${FONT_NOT_ON_A_BAND}`)
  })

  it('updateWhere with null answers as with none', () => {
    const where = (style: object): Op => ({ op: 'updateWhere', connectors: {}, set: { style } })
    const [withNull, withNone] = [run(read, where(NOTHING)), run(read, where(USUAL))]
    expect(withNull.warnings).toEqual(withNone.warnings)
    expect(withNull.warnings).toHaveLength(2)
    expect(Object.values(withNull.doc.edges).map((edge) => edge.style)).toEqual(Object.values(withNone.doc.edges).map((edge) => edge.style))
  })
})

describe('the line that counts the bands whose font was left, in one batch', () => {
  const mill = withMill(bakery())
  const inMono: Op = { op: 'updateWhere', connectors: {}, set: { style: MONO } }

  it('is one line for forty operations over the same three bands, at the first of them, and counts three', () => {
    const { warnings } = run(mill, { op: 'updateConnector', connector: 'tray', label: 'Loaves' }, ...Array.from({ length: 40 }, () => inMono))
    expect(warnings).toEqual([`ops[1] (updateWhere): ${fontNotOnBandsSays(3)}`])
  })

  it('counts the bands of every operation of the batch together, each band once', () => {
    const [flour, water] = bandIds(mill)
    const from = (bar: string): Op => ({ op: 'updateWhere', connectors: { from: bar }, set: { style: MONO } })
    const twice = run(mill, from('Flour'), from('Water'), from('Flour'))
    expect(twice.results.map((result) => result.ids)).toEqual([[flour], [water], [flour]])
    expect(twice.warnings).toEqual([`ops[0] (updateWhere): ${fontNotOnBandsSays(2)}`])
    expect(run(mill, from('Flour'), inMono).warnings).toEqual([`ops[0] (updateWhere): ${fontNotOnBandsSays(3)}`])
  })

  it('counts the bands of two diagrams apart, also where both name a band alike', () => {
    const opened = run(mill, { op: 'createSubDiagram', shape: 'oven' })
    const g1 = String(opened.results[0].id)
    const two = run(opened.doc, { op: 'setSankey', diagram: g1, links: [{ from: 'Rye', to: 'Loaf', value: 2 }] }).doc
    const [inner] = Object.values(two.diagrams?.[g1].edges ?? {})
    // The band inside is named as a band of the diagram above is: a file may say so.
    const alike = structuredClone(two)
    const within = alike.diagrams?.[g1]
    if (!within) throw new Error('no diagram inside')
    within.edges = { [bandIds(mill)[0]]: { ...inner, id: bandIds(mill)[0] } }
    const everywhere: Op = { op: 'updateWhere', everywhere: true, connectors: {}, set: { style: MONO } }
    for (const doc of [two, alike]) expect(run(doc, everywhere, everywhere).warnings).toEqual([`ops[0] (updateWhere): ${fontNotOnBandsSays(4)}`])
  })
})

describe('what the font reads of the Sankeys, counted', () => {
  const plain = bakery()
  const mill = withMill(bakery())
  const forty = (style: object): Op[] => Array.from({ length: 40 }, (_, at) => restyle(at % 2 === 0 ? 'tray' : 'queue', style))
  const read = (doc: ArchDocument, ops: Op[]): number => {
    readings.mockClear()
    applyOps(doc, ops)
    return readings.mock.calls.length
  }

  /** What a batch reads of the Sankeys whatever its operations say: the same for one operation and for forty. */
  const ofTheBatch = (doc: ArchDocument): number => read(doc, [restyle('tray', { color: INK })])

  it('beside a Sankey forty restyles that write no font read no Sankey for it, and forty that write it read the Sankeys once each', () => {
    const batch = ofTheBatch(mill)
    expect(read(mill, forty({ color: INK }))).toBe(batch)
    expect(read(mill, forty(MONO))).toBe(batch + 40)
    expect(read(mill, forty(USUAL))).toBe(batch + 40)
  })

  it('in a drawing with no Sankey forty restyles that write it read none for it', () => {
    expect(read(plain, forty(MONO))).toBe(ofTheBatch(plain))
  })

  it('updateWhere reads the Sankeys once for the font, and not at all for a colour', () => {
    const where = (style: object): Op[] => [{ op: 'updateWhere', connectors: {}, set: { style } }]
    expect(read(mill, where({ color: INK }))).toBe(ofTheBatch(mill))
    expect(read(mill, where(MONO))).toBe(ofTheBatch(mill) + 1)
    expect(read(plain, where(MONO))).toBe(ofTheBatch(plain))
  })
})

describe('what the font tells the budget of arranging of its batch', () => {
  /** So many plain boxes beside two that a connector joins. */
  const PLAIN = 19_000
  function crowded(): ArchDocument {
    const doc = createDocument('Crowded')
    for (let at = 0; at < PLAIN; at++) doc.nodes[`p${at}`] = createNode({ id: `p${at}`, layerId: doc.layers[0].id, kind: 'box', x: (at % 200) * 200, z: 2000 + Math.floor(at / 200) * 200, label: `P${at}` })
    return applyOps(doc, [{ op: 'connect', id: 'lane', from: 'p0', to: 'p1', label: 'Lane' }]).doc
  }
  /** So many restyles of the one connector, the font set and taken back in turn: the last sets it. */
  const fonts = (count: number): Op[] => Array.from({ length: count }, (_, at) => restyle('lane', (count - at) % 2 === 1 ? MONO : USUAL))

  it('beside a Sankey each restyle with the word tells the diagram once: so many are carried out and the next is refused', () => {
    const doc = withMill(crowded())
    const most = Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (10 * (Object.keys(doc.nodes).length + Object.keys(doc.edges).length)))
    expect(most).toBeGreaterThan(40)
    expect(fontOf(run(doc, ...fonts(most)).doc, 'lane')).toBe('mono')
    expect(refusedWith(doc, fonts(most + 1))).toBe(`ops[${most}] (updateConnector): ${TOO_MUCH_ARRANGING}`)
  }, 240_000)

  it('in a drawing with no Sankey a batch of the same length and half as many again is carried out', () => {
    const doc = crowded()
    const most = Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (10 * (Object.keys(doc.nodes).length + Object.keys(doc.edges).length)))
    const count = most + Math.floor(most / 2) + 1
    expect(fontOf(run(doc, ...fonts(count)).doc, 'lane')).toBe('mono')
  }, 240_000)
})

/** What a batch is refused with, or 'carried out'. */
function refusedWith(doc: ArchDocument, ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return 'carried out'
}

describe('what is said of the font of a connector', () => {
  const plain = bakery()
  const mono = run(plain, restyle('tray', MONO)).doc

  it('the line of the connector in the outline says font mono after the word, and no font after none', () => {
    expect(looksOf(mono, 'tray')).toContain('font mono')
    expect(looksOf(run(mono, restyle('tray', USUAL)).doc, 'tray')).not.toContain('font')
    expect(looksOf(mono, 'queue')).not.toContain('font')
  })

  it('the outline says the font of a band that a file gave it', () => {
    const read = withMill(bakery())
    const [band] = bandIds(read)
    read.edges[band].style.font = 'mono'
    expect(looksOf(read, band)).toContain('font mono')
  })

  it('the list of changes names it, set and taken back', () => {
    expect(describeChanges(plain, mono)).toContain('changed the font of connector tray to mono')
    expect(describeChanges(mono, plain)).toContain('changed the font of connector tray to none')
  })

  it('the drawing after the operation is, saved and read, the file that says the font on that connector, and saves letter for letter a second time', () => {
    const own = structuredClone(plain)
    own.edges.tray.style.font = 'mono'
    expect(JSON.parse(bytes(mono)).edges).toEqual(JSON.parse(bytes(own)).edges)
    expect(throughAFile(mono).edges).toEqual(throughAFile(own).edges)
    expect(bytes(throughAFile(mono))).toBe(bytes(mono))
  })

  it.each([
    ['300 letters', 'w'.repeat(300)],
    ['a line break', `mo${String.fromCodePoint(10)}no`],
    ['the name of the prototype', ['__', 'proto', '__'].join('')],
  ])('a file whose connector says a font of %s opens as before, and the outline holds no letter of it', (_, font) => {
    const file = JSON.parse(bytes(plain))
    const edges: Array<{ id: string; style: Record<string, unknown> }> = Array.isArray(file.edges) ? file.edges : Object.values(file.edges)
    edges.find((edge) => edge.id === 'tray')!.style.font = font
    const { doc } = parseDocument(file)
    expect(saysAFont(doc, 'tray')).toBe(false)
    expect(describeDocument(doc)).toBe(describeDocument(plain))
  })
})
