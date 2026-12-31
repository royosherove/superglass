import { describe, expect, it } from 'vitest'
import { carrier, carrying, FILE_VALUE, pictureOf, SIZE } from '../drawio/testing/carrier'
import { LISTS, type Lists } from '../drop/tell'
import { NAME } from '../name.mjs'
import { AS_ARRANGED } from './clearer'
import { endsAsListed, endsSaid, largestOf, namesSaid, notMadeSays, readByRow, readsSaid, roadOf, tooLargeSays } from './door'
import { drawio } from './drawio/format'
import { sample } from './drawio/testing/sample'
import { chart, CHART_BYTES, CHART_REFUSALS, chartImporter, chartOf, oldChart } from './testing/chart'
import { formatRow } from './testing/rows'

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const OWN: Lists = { formats: [drawio, chart], neverRead: [oldChart] }
const road = (text: string, name: string, lists: Lists = OWN) => roadOf(bytesOf(text), text.length, name, lists)

describe('the lists as a sentence says them', () => {
  it('says the formats with their endings, their names alone, and what a path may end in; the lists of the app where none is given', () => {
    const alone: Lists = { formats: [drawio], neverRead: [] }
    expect([readsSaid(alone), namesSaid(alone), endsSaid(alone)]).toEqual(['draw.io files (.drawio, .dio)', 'draw.io', '.drawio or .dio'])
    expect([readsSaid(), namesSaid(), endsSaid()]).toEqual([readsSaid(LISTS), namesSaid(LISTS), endsSaid(LISTS)])
    expect(readsSaid(OWN)).toBe('draw.io files (.drawio, .dio) and Chart files (.chart)')
    expect(endsSaid(OWN)).toBe('.drawio, .dio, .chart or .cht')
    const three: Lists = { formats: [drawio, chart, formatRow('plot', { name: 'Plot' })], neverRead: [] }
    expect(namesSaid(three)).toBe('draw.io, Chart and Plot')
  })

  it('a path ends as the lists say in any case and with a name before the ending; never in .xml or .json', () => {
    expect(['plan.drawio', 'Plan.DIO ', '/srv/plans/a.chart', 'old.cht'].map((path) => endsAsListed(path, OWN))).toEqual([true, true, true, true])
    expect(['.drawio', 'plan.xml', 'plan.json', 'plan.drawio.txt', 'chart'].map((path) => endsAsListed(path, OWN))).toEqual([false, false, false, false, false])
    expect(endsAsListed('a.chart')).toBe(false)
  })

  it('the row that reads the largest file is the bound before a byte is read', () => {
    expect(largestOf(OWN)).toBe(drawio)
    expect(largestOf({ formats: [chart], neverRead: [] })).toBe(chart)
  })
})

describe('the road of a file, by the one teller', () => {
  it('goes to the reader of the row that its head tells, whatever its name ends in: the head wins', () => {
    expect(road(chartOf('box A'), 'plan.drawio')).toEqual({ to: 'reader', format: chart })
    expect(roadOf(sample.bytes, sample.bytes.length, 'plan.chart', OWN)).toEqual({ to: 'reader', format: drawio })
    expect(roadOf(sample.bytes, sample.bytes.length, 'plan.xml', OWN)).toEqual({ to: 'reader', format: drawio })
  })

  it('goes by the ending where the head tells nothing and the row says that its name tells', () => {
    expect(road('boxes of a kind', 'plan.chart')).toEqual({ to: 'reader', format: chart })
  })

  it('a file that is told and never read goes to its sentence', () => {
    expect(road('anything', 'plan.cht')).toEqual({ to: 'neverRead', row: oldChart })
  })

  it('sends an SVG picture that carries a draw.io drawing where it sends any SVG, under every name: nowhere', () => {
    const picture = carrying(new TextDecoder().decode(sample.bytes))
    for (const name of ['budget.svg', 'plan.drawio', 'plan.dio', 'plan.xml', 'plan.chart', 'budget']) expect(road(picture, name), name).toEqual(road(pictureOf(SIZE), name))
    expect(road(carrier(FILE_VALUE), 'plan.drawio')).toEqual({ to: 'nowhere', named: drawio })
    expect(road(carrier(FILE_VALUE), 'budget.svg')).toEqual({ to: 'nowhere', named: undefined })
  })

  it('goes nowhere where the bytes tell another kind of file or the name ends as no row: with the row whose ending the name has, or with none', () => {
    expect(road('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'plan.drawio')).toEqual({ to: 'nowhere', named: drawio })
    expect(road('some words', 'notes.txt')).toEqual({ to: 'nowhere', named: undefined })
    expect(road('', 'plan.chart')).toEqual({ to: 'nowhere', named: chart })
  })
})

describe('what is said of a file of which nothing is made', () => {
  const file = { name: 'plan.chart', bytes: 40 }

  it('each sentence ends "so nothing was made", with what to do instead after a colon where there is something', () => {
    expect(notMadeSays({ to: 'neverRead', row: oldChart }, { name: 'plan.cht', bytes: 9 }, OWN)).toBe('“plan.cht” is a chart of the old kind, which is not read, so nothing was made: save it as a .chart file and open that.')
    expect(notMadeSays({ to: 'nowhere', named: drawio }, { name: 'plan.drawio', bytes: 9 }, OWN)).toBe('“plan.drawio” is not a draw.io diagram, so nothing was made.')
    expect(notMadeSays({ to: 'nowhere' }, { name: 'notes.txt', bytes: 9 }, OWN)).toBe(
      `“notes.txt” is not a file that ${NAME.display} makes a diagram from, so nothing was made: ${NAME.display} reads draw.io files (.drawio, .dio) and Chart files (.chart).`,
    )
    expect(tooLargeSays(chart, { name: 'plan.chart', bytes: CHART_BYTES + 1 })).toBe('“plan.chart” is too large to open as a diagram (over 0.002 MB), so nothing was made.')
    expect(tooLargeSays(drawio, { name: 'plan.drawio', bytes: drawio.fileBytes + 1 })).toBe('“plan.drawio” is too large to open as a diagram (over 32 MB), so nothing was made.')
  })

  it.each(Object.keys(CHART_REFUSALS))('a file that its reader refuses (%s) is said in one sentence that ends so, in the words of the reader where it has some', async (word) => {
    const read = await readByRow(chart, async () => ({ importer: chartImporter }), bytesOf(chartOf(`refuse ${word}`)), file.name, file.name)
    const refused = 'refused' in read ? read.refused : ''
    expect(refused).toMatch(/^“plan\.chart” .+, so nothing was made(: .+)?\.$/)
    expect(refused).not.toContain('\n')
    if (word === 'own') expect(refused).toBe('“plan.chart” is a Chart sequence, which is not opened, so nothing was made: save it as a plain chart.')
    if (word === 'ownWithNoWords') expect(refused).toBe('“plan.chart” is not a Chart diagram, so nothing was made.')
  })
})

describe('the answer about a file that a reader of the list read', () => {
  it('hands the reader what lays a drawing out as "Arrange the shapes" does', async () => {
    const handed: unknown[] = []
    await readByRow(chart, async () => ({ importer: { ...chartImporter, read: async (bytes, name, options) => (handed.push(options), chartImporter.read(bytes, name)) } }), bytesOf(chartOf('box Alpha')), 'plan.chart', 'plan.chart')
    expect(handed).toEqual([AS_ARRANGED])
  })

  it('says what was read, each kind that was left out in the reader\'s words, and that the file was not changed; the keys say the same', async () => {
    const read = await readByRow(chart, async () => ({ importer: chartImporter }), bytesOf(chartOf('box Alpha', 'box Beta', 'three pages', 'leaves out')), 'plan.chart', 'plan.chart')
    expect(read).toMatchObject({
      lines: ['Read page 1 of 3 of “plan.chart”: 2 shapes, 0 connectors. The other 2 pages were not read.', 'Left out: 2 pictures, now plain boxes.', 'Left out: 1 row of a table.'],
      notChanged: '“plan.chart” was not changed.',
      json: {
        format: 'chart',
        parts: [{ number: 1, shapes: 2, connectors: 0 }],
        partsNotRead: 2,
        leftOut: [
          { kind: 'pictures', count: 2, says: '2 pictures, now plain boxes' },
          { kind: 'rows', count: 1, says: '1 row of a table' },
        ],
      },
    })
    expect('doc' in read && Object.values(read.doc.nodes).map((node) => node.label)).toEqual(['Alpha', 'Beta'])
  })

  it('says the story that came with the file in a line after the first, and its steps under the key story', async () => {
    const read = await readByRow(chart, async () => ({ importer: chartImporter }), bytesOf(chartOf('box Alpha', 'box Beta', 'story 3', 'leaves out')), 'plan.chart', 'plan.chart')
    expect(read).toMatchObject({
      lines: ['Read “plan.chart”: 1 page, 2 shapes, 0 connectors.', 'Its 3 steps are a story.', 'Left out: 2 pictures, now plain boxes.', 'Left out: 1 row of a table.'],
      json: { story: { steps: 3 } },
    })
  })

  it.each([[], ['story 0'], ['story many'], ['story 2.5']])('answers a file with no story in the lines and the keys of a file that says nothing of one (%j)', async (...story) => {
    const read = await readByRow(chart, async () => ({ importer: chartImporter }), bytesOf(chartOf('box Alpha', ...story)), 'plan.chart', 'plan.chart')
    expect('json' in read && JSON.stringify([read.lines, read.json])).toBe(
      '[["Read “plan.chart”: 1 page, 1 shape, 0 connectors."],{"format":"chart","parts":[{"number":1,"shapes":1,"connectors":0}],"partsNotRead":0,"leftOut":[]}]',
    )
  })
})
