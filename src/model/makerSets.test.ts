import { describe, expect, it } from 'vitest'
import { SHIPPED_PACKS } from './defaults'
import { MAKER_SETS, MAKER_SHAPES, makerSetOf, setsOfMakers } from './productShapes'

type Sets = typeof MAKER_SETS
type Shapes = typeof MAKER_SHAPES

const SHAPES = MAKER_SHAPES.map(([shape]) => shape)

/** The shapes of one pack by a table of sets, set by set in the order of the sets. */
function setsOf(pack: string, sets: Sets, shapes: Shapes): string[][] {
  const bySet: string[][] = []
  for (const [shape, of] of setsOfMakers(sets, shapes)) if (of.pack === pack) (bySet[of.set - 1] ??= []).push(shape)
  return bySet
}

describe('the sets in which the shapes of the makers’ packs came', () => {
  it('put each of the 108 shapes in one set of its pack: 12, 12, 8, 3 and 4 of Cloudflare, 12, 11, 11 and 7 of Azure, 12, 10, 4 and 2 of Google Cloud', () => {
    expect(SHAPES).toHaveLength(108)
    expect(SHAPES.filter((shape) => makerSetOf(shape) === undefined)).toEqual([])
    const sizes = MAKER_SETS.map(([pack, firsts]) => [pack, ...firsts.map((_first, at) => SHAPES.filter((shape) => makerSetOf(shape)?.pack === pack && makerSetOf(shape)?.set === at + 1).length)])
    expect(sizes).toEqual([
      ['cloudflare', 12, 12, 8, 3, 4],
      ['azure', 12, 11, 11, 7],
      ['gcp', 12, 10, 4, 2],
    ])
  })

  it.each(MAKER_SETS)('name for the pack %s shapes of that pack, each once, in the order of the table, its first shape first', (pack, firsts) => {
    const ofPack = SHAPES.filter((shape) => shape.startsWith(`${pack}-`))
    const places = firsts.map((first) => ofPack.indexOf(first))
    expect(places[0]).toBe(0)
    expect(places.filter((place) => place < 0)).toEqual([])
    expect(places).toEqual([...new Set(places)].sort((one, other) => one - other))
  })

  it.each(MAKER_SETS)('begin each set of the pack %s at its word and end it at the shape before the next word', (pack, firsts) => {
    expect(firsts.map((first) => makerSetOf(first))).toEqual(firsts.map((_first, at) => ({ pack, set: at + 1 })))
    const before = firsts.slice(1).map((first) => makerSetOf(SHAPES[SHAPES.indexOf(first) - 1]))
    expect(before).toEqual(firsts.slice(1).map((_first, at) => ({ pack, set: at + 1 })))
  })

  it('hold in each set shapes that the pack of that folder brings', () => {
    const brings = (pack: string | undefined, shape: string): boolean => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.some((said) => said.id === shape) ?? false
    expect(SHAPES.filter((shape) => !brings(makerSetOf(shape)?.pack, shape))).toEqual([])
  })

  it('answer nothing for the four shapes of other packs whose ids begin with the folder of a maker', () => {
    expect(['azure-devops', 'azure-pipelines', 'azure-data-explorer', 'azure-data-explorer-table'].map((shape) => makerSetOf(shape))).toEqual([undefined, undefined, undefined, undefined])
  })

  it('answer nothing for an id that the table of shapes does not hold', () => {
    const outside = ['azure-virtual-machines-2', 'gcp-app-engine-flex', 'x-azure.azure-virtual-machines', 'x-gcp.cloud-run', 'azure', '', '__proto__', 'constructor', 'toString', 'database', 'aws-lambda']
    expect(outside.filter((shape) => makerSetOf(shape) !== undefined)).toEqual([])
  })
})

describe('the sets of two made packs, side by side', () => {
  const shapesOf = (pack: string, names: string): Shapes => [...names].map((name) => [`${pack}-${name}`, []] as const)
  const NORTH: Sets[number] = ['north', ['north-a', 'north-c']]
  const SOUTH: Sets[number] = ['south', ['south-a', 'south-c']]
  const SHAPES_OF_BOTH = [...shapesOf('north', 'abcde'), ...shapesOf('south', 'abcd')]
  const SOUTH_STANDS = [
    ['south-a', 'south-b'],
    ['south-c', 'south-d'],
  ]

  it('cut each pack at its own words', () => {
    expect(setsOf('north', [NORTH, SOUTH], SHAPES_OF_BOTH)).toEqual([
      ['north-a', 'north-b'],
      ['north-c', 'north-d', 'north-e'],
    ])
    expect(setsOf('south', [NORTH, SOUTH], SHAPES_OF_BOTH)).toEqual(SOUTH_STANDS)
  })

  it('leave every set of one pack as it was where the other gains shapes at its end and one word', () => {
    const grown = [...shapesOf('north', 'abcdefg'), ...shapesOf('south', 'abcd')]
    const sets: Sets = [['north', ['north-a', 'north-c', 'north-f']], SOUTH]
    expect(setsOf('north', sets, grown)).toEqual([
      ['north-a', 'north-b'],
      ['north-c', 'north-d', 'north-e'],
      ['north-f', 'north-g'],
    ])
    expect(setsOf('south', sets, grown)).toEqual(SOUTH_STANDS)
  })

  it('cut the same sets where both packs gain a set, whichever of the two rows stands first', () => {
    const grown = [...shapesOf('north', 'abcdefg'), ...shapesOf('south', 'abcdef')]
    const north: Sets[number] = ['north', ['north-a', 'north-c', 'north-f']]
    const south: Sets[number] = ['south', ['south-a', 'south-c', 'south-e']]
    for (const pack of ['north', 'south']) expect(setsOf(pack, [south, north], grown)).toEqual(setsOf(pack, [north, south], grown))
    expect(setsOf('south', [south, north], grown)).toEqual([...SOUTH_STANDS, ['south-e', 'south-f']])
    expect(setsOf('north', [south, north], grown)[2]).toEqual(['north-f', 'north-g'])
  })

  it('put shapes that join a pack with no word into its last set, and into no set of the other pack', () => {
    const grown = [...shapesOf('north', 'abcde'), ...shapesOf('south', 'abcdef')]
    expect(setsOf('south', [NORTH, SOUTH], grown)).toEqual([SOUTH_STANDS[0], ['south-c', 'south-d', 'south-e', 'south-f']])
    expect(setsOf('north', [NORTH, SOUTH], grown)).toEqual(setsOf('north', [NORTH, SOUTH], SHAPES_OF_BOTH))
  })

  it.each([
    ['a word that is a shape of the other pack', ['north-a', 'south-c'], 'south-c'],
    ['a word that is no shape', ['north-a', 'north-z'], 'north-z'],
    ['a word twice', ['north-a', 'north-c', 'north-c'], 'north-c'],
    ['words out of the order of the shapes', ['north-a', 'north-d', 'north-b'], 'north-b'],
    ['a first word that is not the first shape of the pack', ['north-b', 'north-d'], 'north-b'],
    ['no word for a pack that has shapes', [], 'north'],
  ])('refuse a row with %s, and name it', (_which, firsts, named) => {
    expect(() => setsOfMakers([['north', firsts], SOUTH], SHAPES_OF_BOTH)).toThrow(`cannot be read at "${named}"`)
  })
})
