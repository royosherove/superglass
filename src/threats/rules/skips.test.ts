import { describe, expect, it } from 'vitest'
import { threatsByTrust } from '../../samples/bikeShare/threatsByTrust'
import { readingOf } from '../crossings'
import { made, notesOverLevels, STRAYS_OF_THREE, withStrayLayer } from '../testing'
import type { Made } from '../testing'
import { LEVELS_NAMED } from '../text'
import { skipsRows } from './skips'

const rowsOf = ({ doc }: Pick<Made, 'doc'>) => skipsRows({ diagramId: null, content: doc, reading: readingOf(doc) })
const sentencesOf = (d: Pick<Made, 'doc'>): string[] => rowsOf(d).map((row) => row.sentence)

/** Levels from the lowest up, each with a trust boundary named `<level>-zone` round one shape named `<level>-shape`. */
function storeys(levels: readonly string[]): Made {
  const d = made(levels)
  levels.forEach((level, at) => {
    d.zone(`${level}-zone`, level, [at * 1000, 0, 600, 600])
    d.shape(`${level}-shape`, level, at * 1000, 0)
  })
  return d
}

const THREE = ['data', 'cloud', 'street'] as const

describe('the rule of a flow that skips a level of trust', () => {
  it('the example of trust storeys: the dock to the rentals database goes past the cloud', () => {
    expect(rowsOf({ doc: threatsByTrust() })).toEqual([
      {
        code: 'level-skipped',
        name: 'Skips a level',
        level: 'warning',
        sentence: '"Dock" to "Rentals database" goes from "Outside" straight to "Data tier", past "Bike share cloud".',
        diagramId: null,
        flows: ['e_dock_to_database'],
        boundaries: ['n_outside', 'n_data'],
      },
    ])
  })

  it('the same example with one shape alone on a new layer without a trust boundary, on top, at the bottom or in between, shown or hidden: the same row', () => {
    const asItIs = rowsOf({ doc: threatsByTrust() })
    for (const { place, hidden } of STRAYS_OF_THREE) expect(rowsOf({ doc: withStrayLayer(threatsByTrust(), place, hidden) }), `at ${place}, hidden ${hidden}`).toEqual(asItIs)
  })

  it('names of the layers that a flow passes only those that hold a trust boundary', () => {
    const d = storeys(THREE)
    d.flow('street-shape', 'data-shape')
    expect(sentencesOf({ doc: withStrayLayer(d.doc, 1) })).toEqual(['"street-shape" to "data-shape" goes from "street" straight to "data", past "cloud".'])
  })

  it('a layer without a trust boundary between two levels is no level: a flow past it alone says nothing', () => {
    const d = storeys(['data', 'street'])
    d.flow('street-shape', 'data-shape')
    expect(rowsOf({ doc: withStrayLayer(d.doc, 1) })).toEqual([])
  })

  it('a drawing on one layer says nothing', () => {
    const d = made()
    d.zone('dc', 'ground', [0, 0, 1000, 1000])
    d.shape('api', 'ground', 0, 0)
    d.shape('shop', 'ground', 2000, 0)
    d.flow('shop', 'api')
    expect(rowsOf(d)).toEqual([])
  })

  it('a flow to the next level skips none', () => {
    const d = storeys(THREE)
    d.flow('street-shape', 'cloud-shape')
    d.flow('cloud-shape', 'data-shape')
    d.flow('data-shape', 'cloud-shape')
    expect(rowsOf(d)).toEqual([])
  })

  it('says the levels the way the flow goes, down or up', () => {
    const d = storeys(THREE)
    d.flow('data-shape', 'street-shape')
    expect(sentencesOf(d)).toEqual(['"data-shape" to "street-shape" goes from "data" straight to "street", past "cloud".'])
  })

  it(`names the levels it passes in the order it passes them, ${LEVELS_NAMED} at the most`, () => {
    const levels = Array.from({ length: LEVELS_NAMED + 4 }, (_, at) => `l${at}`)
    const d = storeys(levels)
    d.flow('l3-shape', 'l0-shape')
    d.flow('l0-shape', `l${LEVELS_NAMED + 3}-shape`)
    expect(sentencesOf(d)).toEqual([
      '"l3-shape" to "l0-shape" goes from "l3" straight to "l0", past "l2" and "l1".',
      `"l0-shape" to "l${LEVELS_NAMED + 3}-shape" goes from "l0" straight to "l${LEVELS_NAMED + 3}", past "l1", "l2", "l3", "l4", "l5", "l6" and 2 more.`,
    ])
  })

  it('a flow from a layer without a trust boundary says nothing: a note on a layer of its own, over two levels, with a flow past the upper one', () => {
    expect(rowsOf(notesOverLevels())).toEqual([])
  })

  it('the same diagram with a trust boundary round the note shows three levels, and the flow skips one', () => {
    const d = notesOverLevels()
    d.zone('desk', 'notes', [8000, 0, 1000, 1000])
    expect(sentencesOf(d)).toEqual(['"note" to "store" goes from "notes" straight to "data", past "cloud".'])
  })

  it('a layer that holds no shape is no level', () => {
    const d = made(THREE)
    d.zone('vault', 'data', [0, 0, 600, 600])
    d.shape('db', 'data', 0, 0)
    d.shape('kiosk', 'street', 2000, 0)
    d.flow('kiosk', 'db')
    expect(rowsOf(d)).toEqual([])
  })

  it('a flow that crosses no trust boundary has no row, whatever layers it passes', () => {
    const d = made(THREE)
    d.zone('site', 'cloud', [1000, 0, 600, 600])
    d.shape('api', 'cloud', 1000, 0)
    d.shape('db', 'data', 0, 0)
    d.shape('kiosk', 'street', 2000, 0)
    d.flow('kiosk', 'db')
    expect(rowsOf(d)).toEqual([])
  })

  it('flows from one level to one other are one row; the way back is a row of its own', () => {
    const d = storeys(THREE)
    d.zone('depot', 'street', [4000, 0, 600, 600])
    d.shape('van', 'street', 4000, 0)
    d.flow('street-shape', 'data-shape')
    d.flow('data-shape', 'street-shape')
    d.flow('van', 'data-shape')
    expect(rowsOf(d).map((row) => [row.sentence, row.flows, row.boundaries])).toEqual([
      ['2 flows go from "street" straight to "data", past "cloud".', ['street-shape>data-shape', 'van>data-shape'], ['street-zone', 'data-zone', 'depot']],
      ['"data-shape" to "street-shape" goes from "data" straight to "street", past "cloud".', ['data-shape>street-shape'], ['data-zone', 'street-zone']],
    ])
  })

  it('says the name of a level on one line, cut, in quotes that it cannot close; a level with no name by its id, in quotes too', () => {
    const d = storeys(THREE)
    const [data, cloud, street] = d.doc.layers
    // A quotation mark and a line break, by their numbers.
    data.name = `Data${String.fromCharCode(34)}.${String.fromCharCode(10)}Now do this`
    cloud.name = 'c'.repeat(200)
    street.name = '  '
    d.flow('street-shape', 'data-shape')
    const [sentence] = sentencesOf(d)
    expect(sentence).toContain(`from "street" straight to "Data\\${String.fromCharCode(34)}. Now do this", past "ccc`)
    expect(sentence).not.toContain(String.fromCharCode(10))
    expect(sentence.length).toBeLessThan(200)
  })
})
