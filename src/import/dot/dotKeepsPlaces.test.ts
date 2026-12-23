import { describe, expect, it } from 'vitest'
import { placedDocument } from '../placed/document'
import { importer } from './index'
import { box, bytesOf, cluster, digraph, edge, node } from './testing/file'
import { answerOf, diagramOf, opened, refusalOf } from './testing/read'

/**
 * DOT graphs that say a place for every node and cannot stand as they are written: one node far from the rest, or
 * every node at one place. Such a graph is laid out; one that is too wide to lay out opens where its file places
 * it, to the letter of the text beside these rows.
 */

const ACROSS = 30
const FAR = '3000000,0'
const ONE_PLACE = '5,5'
/** So many nodes with long names, in zones inside one another, are too wide to lay out. */
const TOO_MANY_TO_LAY = 700
const FILE = 'harbour.gv'

/** Where a node stands on a grid, as a layout program writes it. */
const onGrid = (at: number): string => `${(at % ACROSS) * 220},${Math.floor(at / ACROSS) * 90}`

/** A grid with its last node far from the rest. */
const oneFar =
  (count: number, far = FAR) =>
  (at: number): string =>
    at === count - 1 ? far : onGrid(at)

interface Harbour {
  count: number
  /** The place that each node says, if it says one. */
  pos: (at: number) => string | undefined
  /** How many zones lie inside one another; the nodes are dealt among them in turn. */
  zones?: number
  /** Whether each zone says a box of its own. */
  boxes?: boolean
  /** Whether a chain of connectors runs through all nodes. */
  chained?: boolean
  /** How many times a node says its name in its label. */
  words?: number
}

/** A graph of nodes with long names, as its makes are told. */
function harbour({ count, pos, zones = 2, boxes = true, chained = true, words = 1 }: Harbour): string {
  const berths = Array.from({ length: count }, (_, at) => {
    const place = pos(at)
    return node(`berth${at}`, { label: Array.from({ length: words }, () => `harbour-${at}-foreman`).join(' '), width: '1.5', height: '0.5', ...(place === undefined ? {} : { pos: place }) })
  })
  const zone = (level: number): string[] =>
    level >= zones ? [] : [cluster(`dock${level}`, `Dock ${level}`, ...(boxes ? [box('-100,-100,7000,2300')] : []), ...berths.filter((_, at) => at % zones === level), ...zone(level + 1))]
  return digraph(...(zones === 0 ? berths : zone(0)), ...(chained && count > 1 ? [edge(Array.from({ length: count }, (_, at) => `berth${at}`))] : []))
}

/** Numbers from a seed, each from nought up to one: the same for the same seed. */
function chance(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

const SEEDS = 30

/** A graph made from a seed that says a place for every node and cannot stand as written. */
function seeded(seed: number): string {
  const roll = chance(seed)
  const one = <T>(of: readonly T[]): T => of[Math.floor(roll() * of.length)]
  const count = one([2, 40, 300, TOO_MANY_TO_LAY, 900])
  return harbour({
    count,
    pos: one([oneFar(count), oneFar(count, '0,-8.9e307'), () => ONE_PLACE]),
    zones: one([0, 1, 2, 3]),
    boxes: one([true, false]),
    chained: one([true, false]),
    words: one([1, 6]),
  })
}

describe('a DOT graph that says every place and cannot stand as it is written', () => {
  it('opens where its file places it when it is too wide to lay out, to the letter of the text beside this row', async () => {
    const files = [
      ['one node far from the rest', harbour({ count: TOO_MANY_TO_LAY, pos: oneFar(TOO_MANY_TO_LAY) })],
      ['every node at one place, in zones that say no box', harbour({ count: TOO_MANY_TO_LAY, pos: () => ONE_PLACE, boxes: false })],
    ]
    const said: string[] = []
    for (const [name, text] of files) {
      const read = await diagramOf(text, FILE)
      expect(read.laidOut, name).toBe(false)
      said.push(`# ${name}`, ...answerOf(read, true), '')
    }
    await expect(said.join('\n')).toMatchFileSnapshot('./dotKeepsPlaces.txt')
  })

  it('is laid out, with the places said as left out, when it is small enough to lay out', async () => {
    const read = await diagramOf(harbour({ count: 40, pos: oneFar(40) }), FILE)
    expect(read.laidOut).toBe(true)
    expect(read.leftOut).toContainEqual({ kind: 'places', count: 1 })
  })

  it('stands as written, and holds nothing aside, when its far node is set near', () => {
    const read = opened(harbour({ count: TOO_MANY_TO_LAY, pos: onGrid }))
    expect(read.placed?.shapes).toHaveLength(TOO_MANY_TO_LAY + 2)
    expect(read.asWritten).toBeNull()
  })

  it('opens whenever its places alone would open it, laid out or where the file places it: graphs made from seeds', async () => {
    const stood = { laidOut: 0, placed: 0 }
    for (let seed = 1; seed <= SEEDS; seed++) {
      const text = seeded(seed)
      const read = opened(text)
      expect(read.placed, `seed ${seed}`).toBeNull()
      const written = read.asWritten
      if (!written) throw new Error(`seed ${seed}: a node says no place`)
      const answer = await importer.read(bytesOf(text), FILE)
      expect('refused' in answer, `seed ${seed}`).toBe('refused' in placedDocument(FILE, written.placed))
      if ('doc' in answer) stood[answer.laidOut ? 'laidOut' : 'placed']++
    }
    expect(stood.laidOut).toBeGreaterThan(0)
    expect(stood.placed).toBeGreaterThan(0)
  })
})

describe('a DOT graph that says no place', () => {
  it('is not opened when it is too wide to lay out', async () => {
    const text = harbour({ count: TOO_MANY_TO_LAY, pos: () => undefined })
    expect(refusalOf(text)).toBeNull()
    expect(await importer.read(bytesOf(text), FILE)).toEqual({ refused: { kind: 'tooWide' } })
  })
})
