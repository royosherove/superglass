import { beforeAll, describe, expect, it } from 'vitest'
import { PACK_PREFIX, PART, loadMap } from '../definition/map'
import type { MapEntry, Part } from '../definition/map'
import { asKey } from '../definition/words'
import { PALETTE, SHIPPED_PACKS, swatch } from './defaults'

/*
 * The look of a shape of the pack "Abstract bindings" follows from the part that the map gives it: its outline,
 * its colour and how many words it is found by. One table says these for each kind of part, and one judge holds a
 * shape to its line of the table and to what is the same for every part: the group, the id, the first words and
 * the length of the hint. The last rows walk every shape that the map names, so a new shape of the pack is held
 * the day its entry names it.
 */
const PACK = 'abstract'
const GROUP = 'Architecture'
const FIRST_WORDS = ['abstract', 'bindings']
/** The most letters of a hint alone; the room of a whole row of the Library, name and blank with it, is held by the rows of the Library. */
const HINT_MOST = 97
/** The stations and the gates: the walk of the pack holds at least so many entries. */
const LEAST_NAMED = 12

interface Look {
  readonly kind: string
  /** The id of a colour of the palette. */
  readonly colour: string
  /** The fewest and the most words that a shape is found by, the two of the pack's name counted. */
  readonly least: number
  readonly most: number
}

const BY_PART: Record<Part, Look> = {
  [PART.station]: { kind: 'roundedBox', colour: 'orange', least: 6, most: 12 },
  [PART.gate]: { kind: 'diamond', colour: 'orange', least: 6, most: 12 },
  [PART.form]: { kind: 'ellipse', colour: 'orange', least: 6, most: 9 },
  [PART.platformPart]: { kind: 'box', colour: 'orange', least: 6, most: 9 },
  [PART.furtherPart]: { kind: 'box', colour: 'orange', least: 6, most: 9 },
  [PART.capability]: { kind: 'hexagon', colour: 'sky', least: 6, most: 9 },
  [PART.abstraction]: { kind: 'roundedBox', colour: 'violet', least: 6, most: 9 },
}

/** What a shape says of itself, as far as its part rules it. */
interface Said {
  readonly id: string
  readonly name: string
  readonly group: string
  readonly kind: string
  readonly style?: { readonly fill?: string }
  readonly words?: string
  readonly hint: string
}

/** The clauses that a shape does not keep for the entry that names it, each by its word; none where it keeps them all. */
function unkept(is: string, entry: Pick<MapEntry, 'part'>, said: Said): string[] {
  const look = BY_PART[entry.part]
  const words = (said.words ?? '').split(' ').filter((word) => word !== '')
  const clauses: [string, boolean][] = [
    ['outline', said.kind === look.kind],
    ['colour', said.style?.fill === swatch(look.colour)],
    ['group', said.group === GROUP],
    ['id', [is, asKey(said.name)].some((rest) => said.id === PACK_PREFIX + rest)],
    ['begins', FIRST_WORDS.every((word, at) => words[at] === word)],
    ['count', words.length >= look.least && words.length <= look.most],
    ['hint', said.hint.length <= HINT_MOST],
  ]
  return clauses.filter(([, kept]) => !kept).map(([clause]) => clause)
}

const PARTS = Object.values(PART)
const IS = 'tide-desk'
const NAME = 'Morning ferry'
const FILLER = ['kettle', 'harbour', 'lantern', 'meadow', 'thimble', 'orchard', 'pebble', 'willow', 'anchor', 'marble', 'saddle']
const wordsOf = (count: number): string => [...FIRST_WORDS, ...FILLER].slice(0, count).join(' ')
const hintOf = (letters: number): string => 'Keeps the kettle warm'.padEnd(letters, 'm')

/** What the judge answers for a made-up shape that keeps every clause of a part, but for what a row changes. */
function judged(part: Part, change: Partial<Said> = {}): string[] {
  const look = BY_PART[part]
  return unkept(IS, { part }, { id: PACK_PREFIX + IS, name: NAME, group: GROUP, kind: look.kind, style: { fill: swatch(look.colour) }, words: wordsOf(look.least), hint: hintOf(40), ...change })
}

describe('the table of the look by part', () => {
  it('has a line for each kind of part and for no other word', () => {
    expect(Object.keys(BY_PART).sort()).toEqual([...PARTS].sort())
  })

  it('names each colour by an id of the palette', () => {
    const colours = Object.values(BY_PART).map((look) => look.colour)
    expect(colours.filter((id) => !PALETTE.some((each) => each.id === id))).toEqual([])
  })
})

describe.each(PARTS)('a made-up shape of the part %s', (part) => {
  it('keeps every clause under the id of its entry, and under its name as an id', () => {
    expect(judged(part)).toEqual([])
    expect(judged(part, { id: `${PACK_PREFIX}morning-ferry` })).toEqual([])
  })

  it.each<[string, Partial<Said>, string]>([
    ['another outline', { kind: 'cylinder' }, 'outline'],
    ['another colour', { style: { fill: swatch('green') } }, 'colour'],
    ['another group', { group: 'Flow' }, 'group'],
    ['an id that is neither the id of its entry nor its name', { id: `${PACK_PREFIX}saddle-room` }, 'id'],
    ['an id without the beginning of the pack', { id: IS }, 'id'],
    ['words that begin otherwise', { words: ['bindings', 'abstract', ...FILLER.slice(0, 4)].join(' ') }, 'begins'],
    ['five words', { words: wordsOf(5) }, 'count'],
    ['a hint of 98 letters', { hint: hintOf(98) }, 'hint'],
  ])('with %s is answered with that clause alone', (_change, change, clause) => {
    expect(judged(part, change)).toEqual([clause])
  })
})

describe('the edges of the counts', () => {
  it.each<[Part, number, string[]]>([
    [PART.form, 6, []],
    [PART.form, 9, []],
    [PART.form, 10, ['count']],
    [PART.gate, 12, []],
    [PART.gate, 13, ['count']],
  ])('a made-up %s found by %i words is answered with %j', (part, count, answer) => {
    expect(judged(part, { words: wordsOf(count) })).toEqual(answer)
  })

  it('a hint of 97 letters is kept', () => {
    expect(judged(PART.form, { hint: hintOf(97) })).toEqual([])
  })
})

describe('the pack as it ships', () => {
  let named: [string, MapEntry][]

  beforeAll(async () => {
    named = Object.entries((await loadMap()).is).filter(([, entry]) => entry.shape !== undefined)
  })

  it('no shape is named by two entries of the map', () => {
    const shapes = named.map(([, entry]) => entry.shape)
    expect(shapes.filter((shape, at) => shapes.indexOf(shape) !== at)).toEqual([])
  })

  it('every shape that an entry of the map names is a shape of the pack and keeps the clauses of its part', () => {
    const shapes: readonly Said[] = SHIPPED_PACKS.find((pack) => pack.id === PACK)?.shapes ?? []
    expect(named.length).toBeGreaterThanOrEqual(LEAST_NAMED)
    const lines = named.flatMap(([is, entry]) => {
      const shape = shapes.find((each) => each.id === entry.shape)
      return (shape ? unkept(is, entry, shape) : ['missing']).map((clause) => `${is}: ${clause}`)
    })
    expect(lines).toEqual([])
  })
})
