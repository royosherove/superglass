import { describe, expect, it } from 'vitest'
import { bandMiddle } from '../../geometry/sankeyBand'
import { settledInto } from '../../geometry/testing/sankeys'
import { createDocument } from '../../model/defaults'
import { budget, sankeyRecord, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import type { LineOfSight } from '../homeLoops/homeLoopAt'
import { bandAt, bandEdges, bandsStanding } from './bandAt'
import { bandsDrawn } from './bandArrays'
import { uneven } from './testing/thin'
import { thinBands } from './thinBands'

/** Which band the pointer's line of sight meets, asked of the numbers that draw the bands: no mesh, no camera. */

/** The pointer straight over this place, as the flat view looks. */
const over = (x: number, z: number, reach = 7): LineOfSight => ({ ray: { origin: { x, y: 10_000, z }, direction: { x: 0, y: -1, z: 0 } }, reach: () => reach })

const SLANT = { x: 0.48, y: -0.6, z: -0.64 }
/** A line of sight that runs aslant through a point, from 3,000 before it. */
const through = (point: Vec3, reach = 7): LineOfSight => ({ ray: { origin: { x: point.x - 3000 * SLANT.x, y: point.y - 3000 * SLANT.y, z: point.z - 3000 * SLANT.z }, direction: SLANT }, reach: () => reach })

const found = (doc: ArchDocument, sight: LineOfSight): ID | undefined => bandAt(bandsStanding(doc), sight)?.id

/** The middle of a band's way as it is drawn: between the middles of its two edges there. */
function middleOf(doc: ArchDocument, id: ID): Vec3 {
  const edges = bandEdges(bandsStanding(doc), id)
  if (!edges) throw new Error(`${id} is not drawn.`)
  const half = Math.floor(edges.minus.length / 2)
  const [a, b] = [edges.minus[half], edges.plus[half]]
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }
}

/** Two bars that feed two others crosswise: `a` over `b` on the left, `c` over `d` on the right, a band from `a` to `d` and one from `b` to `c`. */
function crossed(toD: number, toC: number): ArchDocument {
  const doc = withSankeyOf(createDocument('Crossed'), [
    ['a', 'd', toD],
    ['b', 'c', toC],
  ])
  doc.nodes.c.position.z = -100
  return settledInto(doc)
}

/** The budget on a staircase: each column 70 lower than the one before it. */
function steppedBudget(): ArchDocument {
  const doc = budget()
  doc.sankeys = { sk1: { ...sankeyRecord(), fall: 70 } }
  return settledInto(doc)
}

describe('the band under the pointer', () => {
  it('is the band that the sight meets anywhere on its face, with the place where it meets it', () => {
    const doc = settledInto(budget())
    const middle = middleOf(doc, 'e-Salary-Budget')
    const drawn = bandsDrawn(doc, 'sk1').find((band) => band.id === 'e-Salary-Budget')!
    // Near its edge too: a third of its width off its middle line.
    for (const aside of [0, drawn.width / 3, -drawn.width / 3]) {
      const met = bandAt(bandsStanding(doc), over(middle.x, middle.z + aside))
      expect(met?.id).toBe('e-Salary-Budget')
      expect(met?.at.x).toBeCloseTo(middle.x, 3)
      expect(met?.at.y).toBeCloseTo(middle.y, 3)
    }
  })

  it('is none beside the bands and none past the Sankey', () => {
    const doc = settledInto(budget())
    const { min, max } = { min: doc.sankeys!.sk1.at, max: { x: doc.sankeys!.sk1.at.x + doc.sankeys!.sk1.along, z: doc.sankeys!.sk1.at.z + doc.sankeys!.sk1.across } }
    expect(found(doc, over(min.x - 50, min.z - 50))).toBeUndefined()
    expect(found(doc, over(max.x + 500, max.z + 500))).toBeUndefined()
    // In the gap between the two bands that reach the middle bar, right at that bar, nothing is drawn.
    const [upper, lower] = ['e-Salary-Budget', 'e-Other-Budget'].map((id) => bandsDrawn(doc, 'sk1').find((band) => band.id === id)!)
    const between = (upper.ends!.from.z + upper.width / 2 + lower.ends!.from.z - lower.width / 2) / 2
    expect(found(doc, over(upper.ends!.from.x + 12, between))).toBeUndefined()
  })

  it('is the thinner band where two lie over each other, whichever was made first', () => {
    const wideFirst = crossed(30, 10)
    const crossing = middleOf(wideFirst, 'e-b-c')
    expect(found(wideFirst, over(crossing.x, crossing.z))).toBe('e-b-c')
    const thinFirst = crossed(10, 30)
    const other = middleOf(thinFirst, 'e-a-d')
    expect(found(thinFirst, over(other.x, other.z))).toBe('e-a-d')
  })

  it('is the band made last of two of one width that lie over each other: it is painted over the other', () => {
    const doc = crossed(20, 20)
    const crossing = middleOf(doc, 'e-b-c')
    expect(found(doc, over(crossing.x, crossing.z))).toBe('e-b-c')
  })

  it('is asked on the staircase where the band is drawn: on its slide, not on the floor under it', () => {
    const doc = steppedBudget()
    const onSlide = middleOf(doc, 'e-Budget-Food')
    const level = middleOf(settledInto(budget()), 'e-Budget-Food')
    // The slide hangs well over where the band of a level Sankey lies.
    expect(onSlide.y - level.y).toBeGreaterThan(30)
    expect(found(doc, through(onSlide))).toBe('e-Budget-Food')
    expect(found(doc, over(onSlide.x, onSlide.z))).toBe('e-Budget-Food')
    // A sight aslant through the place under the slide, at the height of a level band, meets the staircase elsewhere.
    expect(found(doc, through({ ...onSlide, y: level.y }))).not.toBe('e-Budget-Food')
  })

  it('meets a band that passes over a column in each gap that it crosses', () => {
    const doc = withSankeyOf(createDocument('Long'), [
      ['a', 'b', 10],
      ['b', 'c', 10],
      ['a', 'c', 5],
    ])
    doc.sankeys = { sk1: { ...sankeyRecord(), fall: 70 } }
    const settled = settledInto(doc)
    const edges = bandEdges(bandsStanding(settled), 'e-a-c')!
    for (const share of [0.2, 0.8]) {
      const at = Math.round((edges.minus.length - 1) * share)
      const [a, b] = [edges.minus[at], edges.plus[at]]
      expect(found(settled, through({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }))).toBe('e-a-c')
    }
  })

  it('is a band that is drawn as a line within the reach of the pointer, before the wide band beside it', () => {
    const doc = uneven()
    const line = thinBands(doc, 'sk1').find((thin) => thin.id === 'e-Small-Hub')!
    const on = bandMiddle(line.from, line.to).pointAt(0.5)
    expect(found(doc, over(on.x, on.z))).toBe('e-Small-Hub')
    expect(found(doc, over(on.x, on.z - 5))).toBe('e-Small-Hub')
    expect(found(doc, over(on.x, on.z - 40))).toBe('e-Big-Hub')
    // Past its reach the line does not answer.
    expect(found(doc, over(on.x, on.z - 5, 2))).not.toBe('e-Small-Hub')
  })

  it('is none for a band of a layer that is not shown', () => {
    const doc = settledInto(budget())
    const middle = middleOf(doc, 'e-Salary-Budget')
    const hidden = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }
    expect(found(hidden, over(middle.x, middle.z))).toBeUndefined()
  })
})

describe('the two edges of a band as it is drawn', () => {
  it('run from the bar it leaves to the bar it reaches, the band wide between them', () => {
    const doc = settledInto(budget())
    const drawn = bandsDrawn(doc, 'sk1').find((band) => band.id === 'e-Salary-Budget')!
    const { minus, plus } = bandEdges(bandsStanding(doc), 'e-Salary-Budget')!
    expect(minus).toHaveLength(plus.length)
    expect(minus[0].x).toBeCloseTo(drawn.ends!.from.x, 3)
    expect(minus.at(-1)!.x).toBeCloseTo(drawn.ends!.to.x, 3)
    expect(plus[0].z - minus[0].z).toBeCloseTo(drawn.width, 2)
  })

  it('follow the staircase through every gap that the band crosses, with no point twice', () => {
    const doc = withSankeyOf(createDocument('Long'), [
      ['a', 'b', 10],
      ['b', 'c', 10],
      ['a', 'c', 5],
    ])
    doc.sankeys = { sk1: { ...sankeyRecord(), fall: 70 } }
    const settled = settledInto(doc)
    const drawn = bandsDrawn(settled, 'sk1').find((band) => band.id === 'e-a-c')!
    const { minus } = bandEdges(bandsStanding(settled), 'e-a-c')!
    expect(minus[0].y).toBeCloseTo(drawn.ends!.from.y, 3)
    expect(minus.at(-1)!.y).toBeCloseTo(drawn.ends!.to.y, 3)
    minus.slice(1).forEach((point, at) => expect(point.x).toBeGreaterThan(minus[at].x))
  })

  it('are none for a band that is not seen, for a thin one and for a connector that is no band', () => {
    const doc = uneven()
    expect(bandEdges(bandsStanding(doc), 'e-Small-Hub')).toBeNull()
    expect(bandEdges(bandsStanding(doc), 'nothing')).toBeNull()
    const hidden = { ...doc, layers: doc.layers.map((layer) => ({ ...layer, visible: false })) }
    expect(bandEdges(bandsStanding(hidden), 'e-Big-Hub')).toBeNull()
  })
})

describe('the band under the pointer while a view says that some bands are not on the stage', () => {
  it('is the band that is drawn where one that is not drawn crosses it, and none where only that one lies', () => {
    const doc = crossed(30, 10)
    const crossing = middleOf(doc, 'e-b-c')
    const sight = over(crossing.x, crossing.z)
    expect(found(doc, sight)).toBe('e-b-c')
    const off = new Set(['e-b-c'])
    expect(bandAt(bandsStanding(doc, off), sight)?.id).toBe('e-a-d')
    expect(bandEdges(bandsStanding(doc, off), 'e-b-c')).toBeNull()
    expect(bandAt(bandsStanding(doc, new Set(['e-b-c', 'e-a-d'])), sight)).toBeNull()
    expect(found(doc, sight)).toBe('e-b-c')
  })

  it('is no thin band that is not drawn', () => {
    const doc = uneven()
    const line = thinBands(doc, 'sk1').find((one) => one.id === 'e-Small-Hub')!
    const sight = over((line.from.x + line.to.x) / 2, (line.from.z + line.to.z) / 2)
    const drawn = bandAt(bandsStanding(doc), sight)?.id
    expect(drawn).toBeDefined()
    expect(bandAt(bandsStanding(doc, new Set([drawn!])), sight)?.id).not.toBe(drawn)
  })
})
