import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { footprintBounds, footprintUnion } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { NodeItem } from '../model/types'
import { EXTENT } from '../model/validate'
import {
  alignPositions,
  clampHeight,
  distributePositions,
  matchFactors,
  matchFootprints,
  MAX_HEIGHT,
  MIN_HEIGHT,
  normalizeDegrees,
  stepHeight,
  stepLift,
  stepRotation,
} from './arrange'
import type { AlignEdge, Axis, Positions } from './arrange'

function box(id: string, x: number, z: number, width = 100, depth = 60, rotation = 0): NodeItem {
  return createNode({ id, layerId: 'l', kind: 'box', x, z, size: { width, depth }, rotation })
}

/** The nodes as they would be after applying the positions. */
function moved(nodes: NodeItem[], positions: Positions): NodeItem[] {
  return nodes.map((n) => (positions[n.id] ? { ...n, position: positions[n.id] } : n))
}

describe('alignPositions', () => {
  const nodes = [box('a', 0, 0, 100, 60), box('b', 200, 100, 60, 40), box('c', 500, -50, 200, 100)]

  it('brings the left edges onto the leftmost edge', () => {
    const after = moved(nodes, alignPositions(nodes, 'x', 'min'))
    expect(after.map((n) => footprintBounds(n).minX)).toEqual([-50, -50, -50])
    // Nothing moves across the other axis.
    expect(after.map((n) => n.position.z)).toEqual([0, 100, -50])
  })

  it('brings the right edges onto the rightmost edge', () => {
    const after = moved(nodes, alignPositions(nodes, 'x', 'max'))
    expect(after.map((n) => footprintBounds(n).maxX)).toEqual([600, 600, 600])
  })

  it('aligns tops and bottoms along z', () => {
    const top = moved(nodes, alignPositions(nodes, 'z', 'min'))
    expect(top.map((n) => footprintBounds(n).minZ)).toEqual([-100, -100, -100])
    const bottom = moved(nodes, alignPositions(nodes, 'z', 'max'))
    expect(bottom.map((n) => footprintBounds(n).maxZ)).toEqual([120, 120, 120])
  })

  it('centres on the middle of the whole group', () => {
    const after = moved(nodes, alignPositions(nodes, 'x', 'center'))
    // The group spans -50 … 600, so its middle is 275.
    expect(after.map((n) => n.position.x)).toEqual([275, 275, 275])
    const middle = moved(nodes, alignPositions(nodes, 'z', 'center'))
    expect(middle.map((n) => n.position.z)).toEqual([10, 10, 10])
  })

  it('leaves out shapes that are already in line', () => {
    expect(Object.keys(alignPositions(nodes, 'x', 'min'))).toEqual(['b', 'c'])
  })

  it('uses the bounds of a rotated footprint', () => {
    const turned = box('t', 300, 0, 100, 60, 90) // now 60 wide and 100 deep
    const after = moved([nodes[0], turned], alignPositions([nodes[0], turned], 'x', 'min'))
    expect(footprintBounds(after[1]).minX).toBeCloseTo(-50)
    expect(after[1].position.x).toBeCloseTo(-20)
  })

  it('lines everything up with the anchors when some are given', () => {
    const positions = alignPositions(nodes, 'x', 'min', [nodes[1]])
    const after = moved(nodes, positions)
    expect(after.map((n) => footprintBounds(n).minX)).toEqual([170, 170, 170])
    expect(positions.b).toBeUndefined()
  })

  it('has nothing to do for no shapes', () => {
    expect(alignPositions([], 'x', 'min')).toEqual({})
  })
})

describe('distributePositions', () => {
  it('needs at least three shapes', () => {
    expect(distributePositions([box('a', 0, 0), box('b', 300, 0)], 'x')).toEqual({})
  })

  it('makes the gaps between neighbours equal and keeps the outer two in place', () => {
    const nodes = [box('a', 0, 0, 100), box('b', 130, 0, 60), box('c', 250, 0, 40), box('d', 600, 0, 100)]
    const positions = distributePositions(nodes, 'x')
    expect(positions.a).toBeUndefined()
    expect(positions.d).toBeUndefined()
    const after = moved(nodes, positions).map(footprintBounds)
    const gaps = [after[1].minX - after[0].maxX, after[2].minX - after[1].maxX, after[3].minX - after[2].maxX]
    // 500 of free space between a and d, minus 100 of shapes, over three gaps.
    expect(gaps[0]).toBeCloseTo(400 / 3)
    expect(gaps[1]).toBeCloseTo(400 / 3)
    expect(gaps[2]).toBeCloseTo(400 / 3)
  })

  it('goes by where the shapes are, not by the order they were given in', () => {
    const nodes = [box('right', 400, 0), box('left', 0, 0), box('mid', 90, 0)]
    const after = moved(nodes, distributePositions(nodes, 'x'))
    expect(after.find((n) => n.id === 'mid')?.position.x).toBe(200)
  })

  it('works along z', () => {
    const nodes = [box('a', 0, 0, 100, 40), box('b', 0, 50, 100, 40), box('c', 0, 400, 100, 40)]
    const after = moved(nodes, distributePositions(nodes, 'z'))
    expect(after[1].position.z).toBe(200)
    expect(after[1].position.x).toBe(0)
  })

  it('overlaps evenly when the shapes do not fit', () => {
    const nodes = [box('a', 0, 0, 100), box('b', 10, 0, 100), box('c', 120, 0, 100)]
    const after = moved(nodes, distributePositions(nodes, 'x')).map(footprintBounds)
    expect(after[1].minX - after[0].maxX).toBeCloseTo(after[2].minX - after[1].maxX)
  })
})

describe('rotation, lift and height steps', () => {
  it('steps to the next multiple of 15 degrees', () => {
    expect(stepRotation(0, 1)).toBe(15)
    expect(stepRotation(15, 1)).toBe(30)
    expect(stepRotation(0, -1)).toBe(-15)
    expect(stepRotation(20, 1)).toBe(30)
    expect(stepRotation(20, -1)).toBe(15)
    expect(stepRotation(-20, 1)).toBe(-15)
    expect(stepRotation(-20, -1)).toBe(-30)
  })

  it('wraps round and stays within half a turn either way', () => {
    expect(stepRotation(165, 1)).toBe(180)
    expect(stepRotation(180, 1)).toBe(-165)
    expect(stepRotation(-165, -1)).toBe(180)
    expect(normalizeDegrees(345)).toBe(-15)
    expect(normalizeDegrees(-345)).toBe(15)
    expect(normalizeDegrees(720)).toBe(0)
  })

  it('takes a full turn in 24 steps', () => {
    let angle = 0
    for (let i = 0; i < 24; i++) angle = stepRotation(angle, 1)
    expect(angle).toBe(0)
  })

  it('never lifts below the layer', () => {
    expect(stepLift(0, 20)).toBe(20)
    expect(stepLift(20, -20)).toBe(0)
    expect(stepLift(10, -20)).toBe(0)
  })

  it('never makes a shape thinner than the minimum', () => {
    expect(stepHeight(28, 8)).toBe(36)
    expect(stepHeight(28, -8)).toBe(20)
    expect(stepHeight(6, -8)).toBe(2)
    expect(stepHeight(2, -8)).toBe(2)
  })

  it('never makes a shape taller than a file keeps', () => {
    expect(MAX_HEIGHT).toBe(EXTENT)
    expect(stepHeight(MAX_HEIGHT - 3, 8)).toBe(MAX_HEIGHT)
    expect(stepHeight(MAX_HEIGHT, 8)).toBe(MAX_HEIGHT)
  })

  it('never moves a height the wrong way: a shape a file gave less than the least is not raised by a step down', () => {
    expect(stepHeight(0, -8)).toBe(0)
    expect(stepHeight(1, -8)).toBe(1)
    expect(stepHeight(0, 0)).toBe(0)
    expect(stepHeight(0, 8)).toBe(8)
  })

  it('holds a height a hand gives between the least and the greatest', () => {
    expect(clampHeight(0)).toBe(MIN_HEIGHT)
    expect(clampHeight(-10)).toBe(MIN_HEIGHT)
    expect(clampHeight(64)).toBe(64)
    expect(clampHeight(2.5)).toBe(2.5)
    expect(clampHeight(250_000)).toBe(MAX_HEIGHT)
  })
})

describe('matchFootprints', () => {
  it('gives the others the footprint of the first, and skips those that already have it', () => {
    const nodes = [box('a', 0, 0, 120, 70), box('b', 0, 0, 100, 60), box('c', 0, 0, 120, 70)]
    expect(matchFootprints(nodes)).toEqual({ b: { width: 120, depth: 70 } })
    expect(matchFootprints([])).toEqual({})
  })
})

describe('a group among the shapes that are lined up', () => {
  /** Two shapes that are one block: its box runs from -50 to 190 across and from -30 to 120 down. */
  const pair = (): NodeItem[] => [box('a', 0, 0, 100, 60), box('b', 150, 100, 80, 40)]
  const boxOf = (nodes: NodeItem[]): Rect2 => footprintUnion(nodes)!
  /** Where the low edge, the middle or the high edge of a box is along an axis. */
  const at = (rect: Rect2, axis: Axis, edge: AlignEdge): number => {
    const [low, high] = axis === 'x' ? [rect.minX, rect.maxX] : [rect.minZ, rect.maxZ]
    return edge === 'min' ? low : edge === 'max' ? high : (low + high) / 2
  }
  /** How far the second shape of a pair stands from the first. */
  const apart = ([first, second]: NodeItem[]) => ({ x: second.position.x - first.position.x, z: second.position.z - first.position.z })

  it.each([
    ['x', 'min'],
    ['x', 'center'],
    ['x', 'max'],
    ['z', 'min'],
    ['z', 'center'],
    ['z', 'max'],
  ] as const)('along %s the %s of the box of a group comes onto the line of a loose shape, and its shapes keep their places in it', (axis, edge) => {
    const [group, loose] = [pair(), box('c', 400.25, 300.5, 60, 40)]
    const after = moved([...group, loose], alignPositions([group, loose], axis, edge))
    expect(apart(after)).toEqual(apart(group))
    expect(at(boxOf(after.slice(0, 2)), axis, edge)).toBeCloseTo(at(footprintBounds(after[2]), axis, edge), 9)
    // The line is where it is for two shapes of these two boxes: the outermost edge, or the middle of both.
    const outer = boxOf([...group, loose])
    expect(at(footprintBounds(after[2]), axis, edge)).toBeCloseTo(at(outer, axis, edge), 9)
  })

  it('two groups line up box to box', () => {
    const [one, two] = [pair(), [box('d', 600, 0), box('e', 700, 200)]]
    const after = moved([...one, ...two], alignPositions([one, two], 'x', 'min'))
    expect(boxOf(after.slice(2)).minX).toBe(boxOf(one).minX)
    expect(apart(after.slice(2))).toEqual(apart(two))
    expect(after.slice(0, 2)).toEqual(one)
  })

  it('a block that is the line stays, and the group comes to it', () => {
    const [group, loose] = [pair(), box('c', 400, 300, 60, 40)]
    expect(alignPositions([group, loose], 'x', 'max', [loose])).toEqual({ a: { x: 240, z: 0 }, b: { x: 390, z: 100 } })
  })

  it('the box of a group is that of the turned footprints of its shapes', () => {
    // A shape of 100 by 60 turned a quarter stands 60 wide: the box begins at -30.
    const [group, loose] = [[box('t', 0, 0, 100, 60, 90), box('u', 200, 0)], box('c', -100, 300, 60, 40)]
    expect(boxOf(group).minX).toBeCloseTo(-30, 9)
    const to = alignPositions([group, loose], 'x', 'min')
    expect(Object.keys(to)).toEqual(['t', 'u'])
    expect(to.t.x).toBeCloseTo(-100, 9)
    expect(to.u.x).toBeCloseTo(100, 9)
  })

  it('Space evenly moves a group between two shapes as one, to equal gaps', () => {
    const blocks = [box('l', -300, 0), pair(), box('r', 600, 0)]
    expect(distributePositions(blocks, 'x')).toEqual({ a: { x: 80, z: 0 }, b: { x: 230, z: 100 } })
  })

  it('Space evenly leaves a group that is an outer block where it is', () => {
    const blocks = [pair(), box('m', 300, 0), box('r', 600, 0)]
    expect(distributePositions(blocks, 'x')).toEqual({ m: { x: 370, z: 0 } })
  })

  it('Space evenly takes three blocks or more: a group and one shape are two', () => {
    expect(distributePositions([pair(), box('r', 600, 0)], 'x')).toEqual({})
  })
})

describe('Make the same size with a group among the blocks', () => {
  /** Two shapes that are one block: the box round them is 240 wide and 150 deep. */
  const pair = (): NodeItem[] => [box('a', 0, 0, 100, 60), box('b', 150, 100, 80, 40)]

  it('a shape after a group gets the width and depth of the box round the group, and no shape of the group a size', () => {
    expect(matchFootprints([pair(), box('c', 0, 0)])).toEqual({ c: { width: 240, depth: 150 } })
  })

  it('holds each side of that box at the longest side that a file keeps for a shape', () => {
    const wide = [box('a', 0, 0), box('b', 3 * EXTENT, 0)]
    expect(matchFootprints([wide, box('c', 0, 0)])).toEqual({ c: { width: EXTENT, depth: 60 } })
  })

  it('passes over a group that is not the first: it is resized whole, by one factor', () => {
    const blocks = [box('m', 0, 0, 120, 90), pair(), box('c', 0, 0)]
    expect(matchFootprints(blocks)).toEqual({ c: { width: 120, depth: 90 } })
    // The largest factor at which the box of 240 by 150 is no wider than 120 and no deeper than 90.
    expect(matchFactors(blocks)).toEqual([{ shapes: blocks[1], factor: 0.5 }])
    expect(matchFactors([box('m', 0, 0, 480, 180), pair()])).toEqual([{ shapes: pair(), factor: 1.2 }])
  })

  it('leaves out a group whose box is as large as fits within the first already, a hundredth more or less', () => {
    expect(matchFactors([box('m', 0, 0, 240, 200), pair()])).toEqual([])
    expect(matchFactors([box('m', 0, 0, 240.01, 200), pair()])).toEqual([])
    expect(matchFactors([box('m', 0, 0, 241, 200), pair()])).toHaveLength(1)
  })

  it('measures by the box of the first group for a second group, and answers nothing for shapes alone or one block', () => {
    const second = [box('d', 0, 0, 100, 60), box('e', 380, 0, 100, 60)]
    expect(matchFactors([pair(), second])).toEqual([{ shapes: second, factor: 0.5 }])
    expect(matchFactors([box('m', 0, 0), box('c', 0, 0, 10, 10)])).toEqual([])
    expect(matchFactors([pair()])).toEqual([])
    expect(matchFactors([])).toEqual([])
  })
})
