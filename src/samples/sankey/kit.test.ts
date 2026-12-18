import { describe, expect, it } from 'vitest'
import { readSankeys } from '../../model/sankey'
import type { ArchDocument } from '../../model/types'
import { startDiagram } from '../builder'
import { layerTint } from '../palette'
import { barKey, withConnector, withSankeyOf } from './kit'

/** A small drawing of two layers with one shape, as the builder builds it. */
function drawing(): ArchDocument {
  const d = startDiagram('A drawing for a Sankey')
  d.layer('below', { name: 'Below', color: layerTint('green') })
  d.layer('above', { name: 'Above', color: layerTint('blue') })
  d.shape('above', 'desk', { concept: 'email', label: 'Desk', at: [-600, 0] })
  return d.build()
}

/** Three bars in three columns: 9 units come in and 6 go on. */
const TABLE = `From, To, Amount
Wide river, Lake, 9 kg
Lake, Sea, 6 kg`

describe('a Sankey laid on a built example', () => {
  it('writes the key of a bar from the words of its name', () => {
    expect([barKey('Lake'), barKey('Wide river'), barKey("  The plant's  2nd line ")]).toEqual(['lake', 'wide_river', 'the_plant_s_2nd_line'])
  })

  it('is made of the table: its bars and bands under the ids of their names, its unit, on the layer named, with its frame around the middle asked for', () => {
    const laid = withSankeyOf(drawing(), { table: TABLE, layer: 'above', middle: [10, 40] })
    const read = readSankeys(laid)
    const [sankey] = read.sankeys
    expect(read.barsOf(sankey.id).map((bar) => [bar.id, bar.label, bar.layerId])).toEqual([
      ['n_wide_river', 'Wide river', 'l_above'],
      ['n_lake', 'Lake', 'l_above'],
      ['n_sea', 'Sea', 'l_above'],
    ])
    expect(read.bandsOf(sankey.id).map((band) => [band.id, band.value])).toEqual([
      ['e_wide_river_to_lake', 9],
      ['e_lake_to_sea', 6],
    ])
    expect(sankey.unit).toBe('kg')
    expect([sankey.at.x + sankey.along / 2, sankey.at.z + sankey.across / 2]).toEqual([10, 40])
    // The shape that the builder laid is as it was.
    expect(laid.nodes.n_desk).toEqual(drawing().nodes.n_desk)
  })

  it('settles its bars as the store does: each bar is as deep as its amount asks, and two bars of a column stand clear of each other', () => {
    const laid = withSankeyOf(drawing(), { table: `${TABLE}\nLake, Pond, 3 kg`, layer: 'above', middle: [0, 0] })
    const { n_lake: lake, n_sea: sea, n_pond: pond } = laid.nodes
    expect(sea.position.x).toBe(pond.position.x)
    expect(lake.size.depth).toBeCloseTo(sea.size.depth + pond.size.depth, 1)
    expect(sea.size.depth).toBeCloseTo(2 * pond.size.depth, 1)
    const [upper, lower] = [sea, pond].toSorted((a, b) => a.position.z - b.position.z)
    expect(lower.position.z - lower.size.depth / 2 - (upper.position.z + upper.size.depth / 2)).toBeGreaterThanOrEqual(10)
  })

  it('takes the length of its frame, the layer of a bar and the column of a bar where they are said', () => {
    // A pond ends the flow: left alone it stands in the last column, with the ocean.
    const table = `${TABLE}\nSea, Ocean, 5 kg\nLake, Pond, 3 kg`
    const usual = withSankeyOf(drawing(), { table, layer: 'above', middle: [0, 0] })
    expect(usual.nodes.n_pond.position.x).toBe(usual.nodes.n_ocean.position.x)
    const laid = withSankeyOf(drawing(), { table, layer: 'above', middle: [0, 0], along: 500, onLayers: { sea: 'below' }, columns: { pond: 2 } })
    const [sankey] = readSankeys(laid).sankeys
    expect([sankey.along, sankey.columns]).toEqual([500, { n_pond: 2 }])
    expect([laid.nodes.n_sea.layerId, laid.nodes.n_lake.layerId]).toEqual(['l_below', 'l_above'])
    expect(laid.nodes.n_pond.position.x).toBe(laid.nodes.n_sea.position.x)
  })

  it.each([
    ['a table with a row that does not read', { table: `${TABLE}\nLake, Lake, 2 kg`, layer: 'above' }, 'does not read whole'],
    ['a text that is no table', { table: 'A river runs to the sea.', layer: 'above' }, 'does not read whole'],
    ['a layer that is not there', { table: TABLE, layer: 'cellar' }, 'unknown layer "cellar"'],
    ['a bar on a layer that is not there', { table: TABLE, layer: 'above', onLayers: { sea: 'cellar' } }, 'unknown layer "cellar"'],
    ['a column for a name that is no bar', { table: TABLE, layer: 'above', columns: { ocean: 2 } }, 'no bar of its Sankey'],
  ])('refuses %s, by the name of the example', (_what, ask, says) => {
    expect(() => withSankeyOf(drawing(), { ...ask, middle: [0, 0] })).toThrow(`Sample "A drawing for a Sankey": `)
    expect(() => withSankeyOf(drawing(), { ...ask, middle: [0, 0] })).toThrow(says)
  })

  it('lays a plain connector from a shape of the builder to a bar, under the id that the builder would write, and refuses a shape that is not there', () => {
    const laid = withSankeyOf(drawing(), { table: TABLE, layer: 'above', middle: [0, 0] })
    const joined = withConnector(laid, 'desk', 'wide_river', { sourceSide: 'e', targetSide: 'w' })
    const feed = joined.edges.e_desk_to_wide_river
    expect([feed.source, feed.target]).toEqual([
      { nodeId: 'n_desk', side: 'e' },
      { nodeId: 'n_wide_river', side: 'w' },
    ])
    expect(readSankeys(joined).isBand(feed)).toBe(false)
    expect(Object.keys(laid.edges)).not.toContain('e_desk_to_wide_river')
    expect(() => withConnector(laid, 'desk', 'ocean')).toThrow('unknown shape "ocean"')
  })
})
