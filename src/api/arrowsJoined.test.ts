import { describe, expect, it } from 'vitest'
import type { ArchDocument, ArrowHead, EdgeItem, ID } from '../model/types'
import { createEdge } from '../model/defaults'
import { labelBox } from '../geometry/connectorText'
import { openLaidApart } from '../model/layersApart'
import { arrowOf, countJoins, isLedApart, joinsAmong, joinsBetween } from './arrowsJoined'
import type { DrawnArrow } from './arrowsJoined'
import { countCrossings } from './connectorCrossings'
import { planTidy, tidied } from './connectorTidy'
import { applyOps, createFromOps } from './ops'

/**
 * Two connectors that meet at a shape so that one is taken for the other: how they are found on lines drawn by
 * hand, and that a layout and a tidy lead them apart. The drawings are of a made-up bakery and bicycle shop.
 */

type At = [x: number, z: number]

/** A line from one shape to another, along these corners, with its words in the middle of a leg where it has some. */
function line(id: ID, source: ID, target: ID, corners: At[], { words, heads = ['none', 'arrow'] }: { words?: At; heads?: [ArrowHead, ArrowHead] } = {}): DrawnArrow {
  const edge: EdgeItem = createEdge({ id, source, target, label: words ? 'loaves' : '' })
  Object.assign(edge.style, { arrowStart: heads[0], arrowEnd: heads[1] })
  return arrowOf(edge, corners.map(([x, z]) => ({ x, y: 0, z })), words ? labelBox('loaves', { x: words[0], y: 0, z: words[1] }, 11) : null)
}

/** From the oven on the left straight to the counter, with words halfway. */
const straight = line('bread', 'oven', 'counter', [[0, 0], [200, 0]], { words: [100, 0] })
const found = (a: DrawnArrow, b: DrawnArrow): string[] => joinsBetween(a, b).map(({ way, arrives, other, shape }) => `${way} ${arrives.id} ${other.id} ${shape}`)

describe('a connector that comes onto the line of another', () => {
  it('under the words of that one is found, whichever of the two is asked first', () => {
    const down = line('till', 'desk', 'counter', [[100, -200], [100, 0], [200, 0]])
    expect(found(straight, down)).toEqual(['in-words till bread counter'])
    expect(found(down, straight)).toEqual(['in-words till bread counter'])
  })

  it.each([
    ['before the words', 40],
    ['after the words', 160],
  ])('%s shares the last stretch with it, and that is no such meeting', (_, x) => {
    expect(found(straight, line('till', 'desk', 'counter', [[x, -200], [x, 0], [200, 0]]))).toEqual([])
  })

  it('under words of its own is none: they stand on its line too', () => {
    const plain = line('bread', 'oven', 'counter', [[0, 0], [200, 0]])
    expect(found(plain, line('till', 'desk', 'counter', [[100, -200], [100, 0], [200, 0]], { words: [100, 0] }))).toEqual([])
  })

  it('is found where they turn a corner together before', () => {
    const round = line('bread', 'oven', 'counter', [[0, 0], [200, 0], [200, 200]], { words: [100, 0] })
    expect(found(round, line('till', 'desk', 'counter', [[100, -200], [100, 0], [200, 0], [200, 200]]))).toEqual(['in-words till bread counter'])
  })

  it('without an arrowhead there is none: nothing of it arrives', () => {
    expect(found(straight, line('till', 'desk', 'counter', [[100, -200], [100, 0], [200, 0]], { heads: ['none', 'none'] }))).toEqual([])
  })
})

describe('a connector that arrives beside one that leaves by the same side', () => {
  /** Down to the oven and in by its right side. */
  const flour = line('flour', 'mill', 'oven', [[50, -300], [50, -7], [0, -7]])
  /** Out of that side so far below, and on from there. */
  const out = (below: number, to: At): DrawnArrow => line('bread', 'oven', 'counter', [[0, below - 7], [50, below - 7], to])

  it.each([14, 28])('is found where the two run on along one line, %s apart at the shape', (below) => {
    expect(found(flour, out(below, [50, 300]))).toEqual(['one-behind-the-other flour bread oven'])
    expect(found(out(below, [50, 300]), flour)).toEqual(['one-behind-the-other flour bread oven'])
  })

  it('is none where they stand further apart, turn on lines of their own, or both turn up', () => {
    expect(found(flour, out(60, [50, 300]))).toEqual([])
    expect(found(flour, line('bread', 'oven', 'counter', [[0, 7], [80, 7], [80, 300]]))).toEqual([])
    expect(found(flour, line('bread', 'oven', 'counter', [[0, 7], [80, 7], [80, -300]]))).toEqual([])
  })

  it('is none where both arrive, or where both leave', () => {
    expect(found(flour, line('salt', 'cellar', 'oven', [[50, 300], [50, 7], [0, 7]]))).toEqual([])
    expect(found(line('ash', 'oven', 'bin', [[0, -7], [50, -7], [50, -300]]), out(14, [50, 300]))).toEqual([])
  })

  it('is found with a riser between two layers on the way: it has no length on the plan', () => {
    const risen = arrowOf(flour.edge, [{ x: 50, y: 240, z: -300 }, { x: 50, y: 240, z: -150 }, { x: 50, y: 0, z: -150 }, { x: 50, y: 0, z: -7 }, { x: 0, y: 0, z: -7 }], null)
    expect(risen.ends[0].corners).toHaveLength(3)
    expect(found(risen, out(14, [50, 300]))).toEqual(['one-behind-the-other flour bread oven'])
  })
})

describe('a connector that arrives at a shape where another leaves it', () => {
  it('is found at the one point, and not where the two ends stand apart', () => {
    expect(found(straight, line('out', 'counter', 'van', [[200, 0], [150, 0], [150, 300]]))).toEqual(['at-one-point bread out counter'])
    expect(found(straight, line('out', 'counter', 'van', [[200, 3], [150, 3], [150, 300]]))).toEqual(['at-one-point bread out counter'])
    expect(found(straight, line('out', 'counter', 'van', [[200, 10], [150, 10], [150, 300]]))).toEqual([])
  })

  it('is none where the other has an arrowhead there, or goes back to the same shape', () => {
    expect(found(straight, line('out', 'counter', 'van', [[200, 0], [150, 0], [150, 300]], { heads: ['arrow', 'arrow'] }))).toEqual([])
    expect(found(straight, line('back', 'counter', 'oven', [[200, 0], [0, 0]]))).toEqual([])
  })

  it('a loop from a shape to itself meets nobody', () => {
    expect(found(straight, line('again', 'counter', 'counter', [[200, 0], [150, 0], [150, 80], [200, 80]]))).toEqual([])
  })
})

describe('two connectors with no shape in common that turn away from each other on one line', () => {
  /** From the right to x 0, and up to the shop. */
  const up = line('cakes', 'oven', 'shop', [[120, 0], [0, 0], [0, -200]])
  /** From one side to a line so far beside, turning so far below the first, and down to the cellar. */
  const down = (below: number, { from = 120, beside = 0 } = {}): DrawnArrow => line('flour', 'mill', 'cellar', [[from, below], [beside, below], [beside, 200]])

  it.each([-23, -8, 0, 14])('are found with the second corner %s below the first, whichever of the two is asked first', (below) => {
    expect(found(up, down(below))).toEqual(['two-heads cakes flour shop'])
    expect(found(down(below), up)).toEqual(['two-heads flour cakes cellar'])
    expect(joinsBetween(up, down(below))[0].otherShape).toBe('cellar')
  })

  it('are found where they come from opposite sides', () => {
    expect(found(up, down(0, { from: -120 }))).toEqual(['two-heads cakes flour shop'])
  })

  it('are none with a gap between them, on two lines, or where they share so much of the line that the check finds that', () => {
    expect(found(up, down(15))).toEqual([])
    expect(found(up, down(0, { beside: 4 }))).toEqual([])
    expect(found(up, down(-24))).toEqual([])
  })

  it('are none where one has no head there, both go the same way, or one never turns', () => {
    expect(found(up, line('flour', 'mill', 'cellar', [[120, 0], [0, 0], [0, 200]], { heads: ['none', 'none'] }))).toEqual([])
    expect(found(up, line('flour', 'mill', 'cellar', [[120, 8], [0, 8], [0, -180]]))).toEqual([])
    expect(found(up, line('flour', 'mill', 'cellar', [[0, 0], [0, 200]]))).toEqual([])
  })

  it('are none where both leave one shape: those read as a fork', () => {
    expect(found(up, line('ash', 'oven', 'cellar', [[120, 0], [0, 0], [0, 200]]))).toEqual([])
  })

  it('are found among many, and each pair with a head past a corner is told', () => {
    let pairs = 0
    expect(joinsAmong([up, down(0), line('salt', 'barn', 'yard', [[0, 900], [200, 900]])], (more) => void (pairs += more)).map(({ way }) => way)).toEqual(['two-heads'])
    expect(pairs).toBe(1)
  })
})

describe('a connector that comes to a shape along the line on which another leaves it', () => {
  /** From the oven to the left side of the counter, and from under the counter back along the last stretch of it. */
  const back = (until: number, more = {}): DrawnArrow => line('crumbs', 'counter', 'bin', [[240, 40], [240, 90], [200 - 20, 90], [200 - 20, 0], [until, 0], [until, 300]], more)

  it('is found where they go so for a long stretch, with how far, whichever of the two is asked first', () => {
    expect(found(straight, back(60))).toEqual(['along bread crumbs counter'])
    expect(found(back(60), straight)).toEqual(['along bread crumbs counter'])
    expect(joinsBetween(straight, back(60))[0].length).toBe(120)
    expect(isLedApart(joinsBetween(straight, back(60))[0])).toBe(false)
  })

  it('is none for a short stretch, and where the other has an arrowhead at the shape', () => {
    expect(found(straight, back(81))).toEqual([])
    expect(found(straight, back(60, { heads: ['arrow', 'none'] }))).toEqual([])
  })
})

it('among many connectors the same meetings are found as two by two, and each pair of ends is told', () => {
  const lines = [straight, line('till', 'desk', 'counter', [[100, -200], [100, 0], [200, 0]]), line('out', 'counter', 'van', [[200, 0], [150, 0], [150, 300]]), line('far', 'mill', 'barn', [[0, 900], [200, 900]])]
  let pairs = 0
  const all = joinsAmong(lines, (more) => void (pairs += more))
  expect(all).toEqual(lines.flatMap((a, at) => lines.slice(at + 1).flatMap((b) => joinsBetween(a, b))))
  expect(all.map(({ way }) => way)).toEqual(['in-words', 'at-one-point', 'at-one-point'])
  // Three ends at the counter, and one at every other shape; two connectors have a head past a corner.
  expect(pairs).toBe(4)
})

const layers = (...names: string[]) => names.map((name) => ({ op: 'addLayer', name, where: 'below' }))
const shapes = (layer: string, concept: string, ...labels: string[]) => labels.map((label) => ({ op: 'addShape', concept, label, layer }))
const joined = (...pairs: Array<[from: string, to: string, label?: string]>) => pairs.map(([from, to, label]) => ({ op: 'connect', from, to, ...(label && { label }) }))

const made = (ops: object[]): ArchDocument => createFromOps('Shop', ops as never).doc
const laid = (doc: ArchDocument, how: object = {}): ArchDocument => applyOps(doc, [{ op: 'layout', ...how }]).doc
const met = (doc: ArchDocument): number => countJoins(openLaidApart(doc))

/** A bakery: the baker and two orders come to one oven, and four connectors go to one ledger. */
const bakery = (): ArchDocument =>
  made([
    ...layers('People', 'Rooms', 'Books'),
    ...shapes('People', 'user', 'Bake team'),
    ...shapes('Rooms', 'external', 'Main ovens', 'Orders', 'Front desk', 'Old oven'),
    ...shapes('Books', 'data-warehouse', 'Day ledger'),
    ...shapes('Books', 'metric', 'Totals'),
    ...joined(['Bake team', 'Main ovens', 'dough'], ['Orders', 'Main ovens', 'new cakes'], ['Main ovens', 'Day ledger', 'loaves made'], ['Orders', 'Day ledger'], ['Front desk', 'Day ledger', 'returns'], ['Old oven', 'Day ledger'], ['Day ledger', 'Totals']),
  ])

/** A bicycle shop of nine shapes and eight connectors. */
const bicycles = (): ArchDocument =>
  made([
    ...layers('People', 'Rooms', 'Books'),
    ...shapes('People', 'user', 'Buyer 0', 'Buyer 1'),
    ...shapes('Rooms', 'external', 'Room 0', 'Room 1', 'Room 2', 'Room 3', 'Room 4'),
    ...shapes('Books', 'database', 'Book 0', 'Book 1'),
    ...joined(['Room 0', 'Book 1', 'wheel 0'], ['Room 1', 'Room 4', 'wheel 1'], ['Room 1', 'Book 0', 'wheel 2'], ['Room 2', 'Book 0', 'wheel 3'], ['Room 3', 'Book 1', 'wheel 4'], ['Room 4', 'Book 1', 'wheel 5'], ['Buyer 0', 'Room 0', 'wheel 6'], ['Buyer 1', 'Room 3', 'wheel 7']),
  ])

describe('a layout of some shapes', () => {
  it('ends each connector at its own shape: none comes onto the line of another under its words', () => {
    const doc = laid(laid(bakery()), { layer: 'Rooms', force: true })
    expect(met(laid(doc, { shapes: ['Main ovens', 'Orders', 'Old oven'] }))).toBe(0)
  })

  it('of any two or more rooms leads nearly all such meetings apart, and crosses no more than three', () => {
    const whole = laid(bicycles())
    const rooms = ['Room 0', 'Room 1', 'Room 2', 'Room 3', 'Room 4']
    const some = Array.from({ length: 2 ** rooms.length }, (_, of) => rooms.filter((_room, at) => of & (1 << at))).filter(({ length }) => length > 1)
    const after = some.map((moved) => laid(whole, { shapes: moved }))
    // One that is left would cost two crossings: 13 stood without this.
    expect(after.reduce((sum, doc) => sum + met(doc), 0)).toBeLessThanOrEqual(3)
    expect(Math.max(...after.map(countCrossings))).toBeLessThanOrEqual(3)
  })
})

describe('a tidy', () => {
  it('leads such meetings apart, a second one finds nothing to do, and it tells how many are left', () => {
    const doc = laid(bicycles(), { direction: 'down' })
    for (const edge of Object.values(doc.edges)) {
      edge.source.side = 'auto'
      edge.target.side = 'auto'
    }
    const plan = planTidy(doc, Object.keys(doc.edges), false)
    const once = tidied(doc, plan)
    expect([plan.joined, met(once)]).toEqual([0, 0])
    expect(plan.after.crossings).toBeLessThanOrEqual(plan.before.crossings)
    expect(planTidy(once, Object.keys(doc.edges), false).edges).toEqual({})
  })
})
