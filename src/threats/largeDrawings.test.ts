import { describe, expect, it } from 'vitest'
import { footprintCorners, pointInFootprint } from '../model/geometry'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { countingItems } from '../testing/countingItems'
import { itByTheClock, quickestOf } from '../testing/time'
import { isBoundary } from './boundaries'
import { readingOf } from './crossings'
import { housed, nested, sideBySide } from './largeDrawings'
import { made, TRUST_BOUNDARY } from './testing'

const KINDS: readonly (readonly [string, (count: number) => ArchDocument])[] = [
  ['boundaries, each inside the one before', nested],
  ['boundaries, each inside the one before, the outermost touching a neighbour', (boundaries) => nested(boundaries, true)],
  ['boundaries side by side', sideBySide],
  ['shapes in a hundred boundaries', housed],
  ['lines in a hundred boundaries, half of them flows and half lines of attack trees', (lines) => housed(lines / 2, lines / 2)],
]

describe('the cost of the reading grows with the drawing and not with its square', () => {
  /** How often the reading reads a field of a shape of this drawing. */
  function readsOf(doc: ArchDocument): number {
    let reads = 0
    readingOf({ ...doc, nodes: countingItems(doc.nodes, () => (reads += 1)) })
    return reads
  }

  it.each(KINDS)('twice as many %s take under 2.5 times the reads', (_, drawing) => {
    expect(readsOf(drawing(2_000))).toBeLessThan(2.5 * readsOf(drawing(1_000)))
  })

  it('reads twenty thousand boundaries, each inside the one before: every flow enters one, and the innermost stands in all the others', () => {
    const { boundaries, flows } = readingOf(nested(20_000))
    expect(boundaries.all).toHaveLength(20_000)
    expect(flows).toHaveLength(19_999)
    expect(flows.filter((flow, at) => flow.crosses.length !== 1 || flow.crosses[0].boundary !== `z${at + 1}` || flow.crosses[0].way !== 'in')).toEqual([])
    expect(boundaries.around('z3')).toEqual(['z0', 'z1', 'z2'])
    expect(boundaries.around('z19999')).toHaveLength(19_999)
  })

  /**
   * Four times the 250 ms that the reading is given on a machine at rest: the quickest of five runs took 135 ms
   * at the most on a machine at half load and 283 ms on one with twice as much work as it has processors. The
   * counts above hold the growth; this holds that no run takes minutes.
   */
  const ROOM_MS = 1_000

  itByTheClock.each(KINDS)('20,000 %s are read within a second', (_, drawing) => {
    const doc = drawing(20_000)
    expect(quickestOf(5, () => readingOf(doc))).toBeLessThan(ROOM_MS)
  })
})

describe('the reading answers what the rule says, asked of every pair', () => {
  /** The rule itself, with no thought for its cost: what the reading must answer however it finds it. */
  function byTheRule(doc: ArchDocument): { around(id: ID): ID[]; crosses(from: ID, to: ID): string[] } {
    const area = (zone: NodeItem): number => zone.size.width * zone.size.depth
    const frames = Object.values(doc.nodes)
      .filter(isBoundary)
      .sort((a, b) => area(b) - area(a))
    const round = (frame: NodeItem): NodeItem[] => frames.filter((outer) => area(outer) > area(frame) && footprintCorners(frame).every((corner) => pointInFootprint(outer, corner)))
    const around = (id: ID): NodeItem[] => {
      const shape = doc.nodes[id]
      if (isBoundary(shape)) return round(shape)
      const holding = new Set(frames.filter((frame) => frame.layerId === shape.layerId && pointInFootprint(frame, shape.position)).flatMap((frame) => [frame, ...round(frame)]))
      return frames.filter((frame) => holding.has(frame))
    }
    const endsIn = (id: ID): NodeItem[] => (isBoundary(doc.nodes[id]) ? [...around(id), doc.nodes[id]] : around(id))
    return {
      around: (id) => around(id).map((frame) => frame.id),
      crosses(from, to) {
        const [began, ended] = [endsIn(from), endsIn(to)]
        const left = began.filter((frame) => !ended.includes(frame)).reverse()
        return [...left.map((frame) => `out ${frame.id}`), ...ended.filter((frame) => !began.includes(frame)).map((frame) => `in ${frame.id}`)]
      },
    }
  }

  const SIDES = [100, 200, 400, 800, 1600]
  const LAYERS = ['low', 'ground', 'high']

  /**
   * A drawing by a number: thirty zones and twenty shapes on three layers, sixty flows between any two. Loose:
   * the zones stand on a coarse grid of places in five sizes, so that they nest, touch, overlap and lie on one
   * another, and some are turned. Tidy: every other zone is half the size of an earlier one and stands in it.
   */
  function scattered(seed: number, tidy: boolean): ArchDocument {
    let state = seed
    const next = (below: number): number => {
      state = (state * 48271) % 2147483647
      return state % below
    }
    const d = made(LAYERS)
    const zones: [x: number, z: number, width: number, depth: number][] = []
    for (let at = 0; at < 30; at++) {
      const outer = tidy && at > 0 && next(2) === 0 ? zones[next(at)] : null
      const outline: (typeof zones)[number] = outer
        ? [outer[0] + ((next(3) - 1) * outer[2]) / 5, outer[1] + ((next(3) - 1) * outer[3]) / 5, outer[2] / 2, outer[3] / 2]
        : [next(tidy ? 40 : 12) * (tidy ? 2000 : 100), next(12) * (tidy ? 2000 : 100), SIDES[next(5)], SIDES[next(5)]]
      zones.push(outline)
      const id = d.zone(`z${at}`, LAYERS[next(3)], outline, [TRUST_BOUNDARY, 'boundary', TRUST_BOUNDARY, null][next(4)])
      if (!tidy && next(6) === 0) d.doc.nodes[id].rotation = [30, 45, 90][next(3)]
    }
    for (let at = 0; at < 20; at++) {
      const [x, z, width] = zones[next(30)]
      d.shape(`s${at}`, LAYERS[next(3)], x + ((next(5) - 2) * width) / 8, z)
    }
    const ids = Object.keys(d.doc.nodes)
    for (let at = 0; at < 60; at++) d.flow(ids[next(ids.length)], ids[next(ids.length)])
    return d.doc
  }

  it.each([
    ['loose', false],
    ['tidy', true],
  ] as const)('in three hundred %s drawings: the boundaries round every shape and what every flow crosses', (_, tidy) => {
    const differs: string[] = []
    for (let seed = 1; seed <= 300; seed++) {
      const doc = scattered(seed, tidy)
      const rule = byTheRule(doc)
      const { boundaries, flows } = readingOf(doc)
      for (const id of Object.keys(doc.nodes)) {
        if (boundaries.around(id).join() !== rule.around(id).join()) differs.push(`${seed}: round ${id}`)
        if (boundaries.innermost(id) !== rule.around(id).at(-1)) differs.push(`${seed}: next inside ${id}`)
      }
      for (const flow of flows) {
        const { source, target } = doc.edges[flow.connector]
        const said = flow.crosses.map((crossing) => `${crossing.way} ${crossing.boundary}`)
        if (said.join() !== rule.crosses(source.nodeId, target.nodeId).join()) differs.push(`${seed}: ${flow.connector}`)
      }
    }
    expect(differs).toEqual([])
  })
})
