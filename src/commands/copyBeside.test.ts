import { describe, expect, it } from 'vitest'
import { COPY_GAP, placeBeside, placeBeyond } from './copyBeside'
import type { Standing, ZoneThere } from './copyBeside'

/**
 * A shape 80 deep whose left edge is at `left`: 160 wide unless said, in the row whose top is at `top`. With
 * `name`, a name that wide is written under it, one line deep.
 */
function shape(left: number, { width = 160, top = -40, name = 0 } = {}): Standing {
  const foot = { minX: left, maxX: left + width, minZ: top, maxZ: top + 80 }
  if (name === 0) return { foot, room: foot }
  const middle = left + width / 2
  const half = Math.max(width, name) / 2
  return { foot, room: { minX: middle - half, maxX: middle + half, minZ: top, maxZ: top + 106 } }
}

/** A zone with no title from `minX` to `maxX` and from `minZ` to `maxZ`: `home` where what is copied stands in it. */
function zone(minX: number, maxX: number, minZ: number, maxZ: number, home = true): ZoneThere {
  return { edge: { minX, maxX, minZ, maxZ }, inside: { minX: minX + 8, maxX: maxX - 8, minZ: minZ + 8, maxZ: maxZ - 8 }, home }
}

/** The shape at 0 with a neighbour 40 from it on each side named: no side of it is free. */
const hemmedIn = { right: shape(200), under: shape(0, { top: 80 }), over: shape(0, { top: -160 }), left: shape(-200) }

describe('where a copy stands', () => {
  describe('to the right, level, at the gap of its row', () => {
    it('stands 40 units from a shape that has no neighbour in its row', () => {
      expect(COPY_GAP).toBe(40)
      expect(placeBeside([shape(0)], [])).toEqual({ x: 200, z: 0 })
      // A shape of another row gives no spacing and is not in the way.
      expect(placeBeside([shape(0)], [shape(240, { top: 200 })])).toEqual({ x: 200, z: 0 })
    })

    it('takes the gap the shape has to its nearest neighbour in its row', () => {
      // The neighbour stands 80 to the left: the copy stands 80 to the right.
      expect(placeBeside([shape(0)], [shape(-240)])).toEqual({ x: 240, z: 0 })
      // 240 units are still the spacing of a row.
      expect(placeBeside([shape(0)], [shape(-400)])).toEqual({ x: 400, z: 0 })
    })

    it('reads no spacing from a neighbour that touches the shape, nor from one far along the row', () => {
      expect(placeBeside([shape(0)], [shape(-164)])).toEqual({ x: 200, z: 0 })
      expect(placeBeside([shape(0)], [shape(-460)])).toEqual({ x: 200, z: 0 })
    })

    it('takes a hole of its row that has room for it with the gap on both sides', () => {
      // 320 free at its right: the copy, and 80 on either side of it.
      expect(placeBeside([shape(0)], [shape(-240), shape(480)])).toEqual({ x: 240, z: 0 })
    })

    it('keeps a copy clear of a name that is wider than its shape, and the next copy at that spacing', () => {
      // 40 units would lay the copy's name on its original's: the names stand 8 apart instead.
      const named = shape(0, { width: 80, name: 200 })
      expect(placeBeside([named], [])).toEqual({ x: 208, z: 0 })
      const copy = shape(208, { width: 80, name: 200 })
      expect(placeBeside([copy], [named])).toEqual({ x: 208, z: 0 })
    })

    it('grows an even row when the last shape of a row is copied again and again, of shapes of any width', () => {
      // 104 wide, 53 from a neighbour 110 wide: no grid has a line for each of these.
      const row = [shape(0, { width: 110 }), shape(163, { width: 104 })]
      for (let copies = 0; copies < 3; copies++) {
        const last = row[row.length - 1]
        const place = placeBeside([last], row.slice(0, -1))
        expect(place?.z).toBe(0)
        row.push(shape(last.foot.minX + place!.x, { width: 104 }))
      }
      expect(row.slice(1).map((standing, at) => standing.foot.minX - row[at].foot.maxX)).toEqual([53, 53, 53, 53])
    })
  })

  describe('next to its original where the place to its right is taken', () => {
    it('stands under it, its left edge level, and never walks along the row', () => {
      // Beside the first of three stands the second, and beside that the third: the copy stands under the first.
      expect(placeBeside([shape(0)], [shape(240), shape(480)])).toEqual({ x: 0, z: 120 })
      // A hole of the row without the gap on both sides is no place: 70 would be left at its right, for a row 80 apart.
      expect(placeBeside([shape(0)], [shape(-240), shape(470)])).toEqual({ x: 0, z: 120 })
    })

    it('stands clear of the name under its original, and lays its own name on nothing', () => {
      expect(placeBeside([shape(0, { name: 100 })], [shape(240)])).toEqual({ x: 0, z: 146 })
      // At the right of the named shape the copy's name would lie on a shape of the row below.
      expect(placeBeside([shape(0, { name: 100 })], [shape(200, { top: 60 })])).toEqual({ x: 0, z: 146 })
    })

    it('takes the gap its column has from a near neighbour, and 40 units where that one is further than 120', () => {
      // A shape 60 over it: the copy stands 60 under it.
      expect(placeBeside([shape(0)], [shape(240), shape(0, { top: -180 })])).toEqual({ x: 0, z: 140 })
      // One 160 over it is a shape of another row.
      expect(placeBeside([shape(0)], [shape(240), shape(0, { top: -280 })])).toEqual({ x: 0, z: 120 })
    })

    it('stands over it where the place under it is taken too, its own name clear of its original', () => {
      // The shape under it stands 60 off: that is the gap of its column, and 60 over it is free.
      expect(placeBeside([shape(0)], [shape(240), shape(0, { top: 100 })])).toEqual({ x: 0, z: -140 })
      expect(placeBeside([shape(0, { name: 100 })], [shape(240), shape(0, { top: 126 })])).toEqual({ x: 0, z: -166 })
    })

    it('stands at its left, level, where neither is free', () => {
      expect(placeBeside([shape(0)], [shape(240), shape(0, { top: 100 }), shape(0, { top: -180 })])).toEqual({ x: -240, z: 0 })
    })
  })

  describe('in the free space of a side, where no side is free at its gap', () => {
    // Its row is 240 apart and its column 60: at those gaps a copy would lie on a neighbour, at every side.
    const column = [shape(0, { top: 100 }), shape(0, { top: -180 })]

    it('stands 40 units from its original where the space has room for that', () => {
      expect(placeBeside([shape(0)], [shape(400), shape(-400), ...column])).toEqual({ x: 200, z: 0 })
    })

    it('stands in the middle of a space that is shorter', () => {
      // 200 free at its right for a copy 160 wide: 20 on either side.
      expect(placeBeside([shape(0)], [shape(360), shape(-400), ...column])).toEqual({ x: 180, z: 0 })
    })

    it('never stands nearer than 8 units to a shape or a name: such a space is passed for the next side', () => {
      // 175 at its right, one less than the copy and 8 on either side; 200 at its left.
      expect(placeBeside([shape(0)], [shape(335), shape(-360), ...column])).toEqual({ x: -180, z: 0 })
    })
  })

  describe('at a corner, where no side has a place', () => {
    const sides = Object.values(hemmedIn)

    it('takes the lower right first, then the upper right, the lower left and the upper left', () => {
      const lowerRight = shape(200, { top: 80 })
      const upperRight = shape(200, { top: -160 })
      const lowerLeft = shape(-200, { top: 80 })
      expect(placeBeside([shape(0)], sides)).toEqual({ x: 200, z: 120 })
      expect(placeBeside([shape(0)], [...sides, lowerRight])).toEqual({ x: 200, z: -120 })
      expect(placeBeside([shape(0)], [...sides, lowerRight, upperRight])).toEqual({ x: -200, z: 120 })
      expect(placeBeside([shape(0)], [...sides, lowerRight, upperRight, lowerLeft])).toEqual({ x: -200, z: -120 })
    })

    it('has no place in a drawing packed all round', () => {
      const corners = [shape(200, { top: 80 }), shape(200, { top: -160 }), shape(-200, { top: 80 }), shape(-200, { top: -160 })]
      expect(placeBeside([shape(0)], [...sides, ...corners])).toBeNull()
    })
  })

  describe('past a neighbour, where no side and no corner has a place', () => {
    const { right, under, over, left } = hemmedIn
    /** With these the shape at 0 has a shape 40 from it at every side and at every corner. */
    const corners = [shape(200, { top: 80 }), shape(200, { top: -160 }), shape(-200, { top: 80 }), shape(-200, { top: -160 })]
    const packed = [right, under, over, left, ...corners]
    /** A second shape past the one at each side, 40 from it. */
    const further = { right: shape(400), under: shape(0, { top: 200 }), over: shape(0, { top: -280 }), left: shape(-400) }

    it('stands just past the nearest thing in its way, level with its original or in line with it', () => {
      expect(placeBeside([shape(0)], packed)).toBeNull()
      // 8 units past the shape under it. The place past the one over it is as near: under comes first.
      expect(placeBeyond([shape(0)], packed)).toEqual({ x: 0, z: 208 })
      // With the place under it taken, the one over it.
      expect(placeBeyond([shape(0)], [...packed, further.under])).toEqual({ x: 0, z: -208 })
    })

    it('takes the nearest of the four sides, not the first in their order', () => {
      // The shape at its left is 60 wide: the place past it is 108 units off, nearer than the place past any other.
      const narrow = shape(-100, { width: 60 })
      expect(placeBeyond([shape(0)], [right, under, over, narrow, ...corners])).toEqual({ x: -268, z: 0 })
    })

    it('goes past one shape and no further than its reach: a drawing packed two deep has no place', () => {
      const twoDeep = [...packed, ...Object.values(further)]
      expect(placeBeyond([shape(0)], twoDeep)).toBeNull()
      // Past one shape 272 wide the copy stands 320 units from its original: that far, and not a unit further.
      const butAtItsRight = twoDeep.filter((there) => there !== right && there !== further.right)
      expect(placeBeyond([shape(0)], [...butAtItsRight, shape(200, { width: 272 })])).toEqual({ x: 480, z: 0 })
      expect(placeBeyond([shape(0)], [...butAtItsRight, shape(200, { width: 273 })])).toBeNull()
    })

    it('lies on no name past the neighbour', () => {
      // The shape under it has a name 26 deep written under it: the copy stands 8 units under the name.
      const named = shape(0, { top: 80, name: 100 })
      expect(placeBeyond([shape(0)], [right, named, over, left, ...corners, further.over])).toEqual({ x: 0, z: 234 })
    })

    it('lies across no zone’s edge past the neighbour, and stays in its own zone where that has a place', () => {
      // The zone ends 20 units under the shape under it: the copy stands past that edge, 8 units clear of it.
      expect(placeBeyond([shape(0)], packed, [zone(-240, 400, -200, 180)])).toEqual({ x: 0, z: 228 })
      // A zone with room past the shape at its right: the copy stands there, though the place under it, out of the zone, is nearer.
      expect(placeBeyond([shape(0)], packed, [zone(-240, 700, -200, 164)])).toEqual({ x: 368, z: 0 })
    })

    it('takes several shapes past it as one block, by their own box', () => {
      // Two shapes 8 apart, and a third 8 past them: their copies stand 8 past the third, as far apart as they were.
      expect(placeBeyond([shape(0), shape(168)], [shape(336)])).toEqual({ x: 504, z: 0 })
    })

    it('the copy’s own copy: a copy that stands 8 units from both its neighbours, copied again, stands past one of them', () => {
      // A row with long shapes two deep over it and under it; the shape has a neighbour 8 units at its left and 176 free at its right.
      const rows = [-216, -128, 48, 136].map((top) => shape(-400, { width: 1100, top }))
      const others = [shape(-168), shape(336), ...rows]
      expect(placeBeside([shape(0)], others)).toEqual({ x: 168, z: 0 })
      const copy = shape(168)
      expect(placeBeside([copy], [shape(0), ...others])).toBeNull()
      // Past the shape at its right, 8 units clear of it. Past its original stands that one's own neighbour.
      expect(placeBeyond([copy], [shape(0), ...others])).toEqual({ x: 336, z: 0 })
    })
  })

  describe('at the nearest free place of its row or column, where none just past one neighbour is free', () => {
    const { right, under, over, left } = hemmedIn
    const corners = [shape(200, { top: 80 }), shape(200, { top: -160 }), shape(-200, { top: 80 }), shape(-200, { top: -160 })]
    /** A second shape past the one at each side, 40 from it. */
    const further = { right: shape(400), under: shape(0, { top: 200 }), over: shape(0, { top: -280 }), left: shape(-400) }
    const twoDeep = [right, under, over, left, ...corners, ...Object.values(further)]
    /** The place past as many shapes as it takes, wherever a position may be. */
    const inLine = (copied: Standing[], others: Standing[], zones: ZoneThere[] = []) => placeBeyond(copied, others, zones, () => true)

    it('stands past the second shape under it in a drawing packed two deep: in line with its original, 8 units clear', () => {
      expect(placeBeyond([shape(0)], twoDeep)).toBeNull()
      // Under it and over it the way is as short: under comes first.
      expect(inLine([shape(0)], twoDeep)).toEqual({ x: 0, z: 328 })
    })

    it('goes past as many shapes as it takes: in a drawing packed five deep it stands past the fifth', () => {
      const steps = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]
      const fiveDeep = steps.flatMap((column) => steps.filter((row) => column !== 0 || row !== 0).map((row) => shape(200 * column, { top: -40 + 120 * row })))
      expect(fiveDeep).toHaveLength(120)
      expect(inLine([shape(0)], fiveDeep)).toEqual({ x: 0, z: 688 })
    })

    it('takes the nearest of the four ways, and the first in their order where two are as near', () => {
      // Four deep under it and over it: the end of its row, two deep, is nearer. At its right first.
      const fourDeep = [...twoDeep, ...[320, 440, -400, -520].map((top) => shape(0, { top }))]
      expect(inLine([shape(0)], fourDeep)).toEqual({ x: 568, z: 0 })
      // One shape more at its right: the end at its left is nearer now.
      expect(inLine([shape(0)], [...fourDeep, shape(600)])).toEqual({ x: -568, z: 0 })
    })

    it('takes several shapes as one block, by their own box', () => {
      // Two shapes 8 apart with two more 8 apart at each end of their row, and long shapes four deep over and under them.
      const rows = [-392, -304, -216, -128, 48, 136, 224, 312].map((top) => shape(-800, { width: 2000, top }))
      expect(inLine([shape(0), shape(168)], [shape(336), shape(504), shape(-168), shape(-336), ...rows])).toEqual({ x: 672, z: 0 })
    })

    it('lies across the edge of no zone: past the edge of a zone that is full, and inside one that has a place however far', () => {
      // The zone ends 20 units under the second shape under it: the copy stands 8 units clear of that edge.
      expect(inLine([shape(0)], twoDeep, [zone(-460, 620, -300, 300)])).toEqual({ x: 0, z: 348 })
      // A zone with room at the end of the row: the copy stays in it, though the place under the zone is nearer.
      expect(inLine([shape(0)], twoDeep, [zone(-460, 800, -300, 300)])).toEqual({ x: 568, z: 0 })
    })

    it('lies on no name: it stands 8 units under the name of the last shape under it', () => {
      const named = shape(0, { top: 200, name: 100 })
      const others = [...twoDeep.filter((there) => there !== further.under), named, shape(0, { top: -400 })]
      expect(inLine([shape(0)], others)).toEqual({ x: 0, z: 354 })
    })

    it('passes a place that it is not let stand at for the next nearest', () => {
      expect(placeBeyond([shape(0)], twoDeep, [], (by) => by.z <= 0)).toEqual({ x: 0, z: -328 })
    })
  })

  describe('several shapes', () => {
    // 80 apart, the second lower: their box is 400 wide and 180 deep.
    const block = [shape(0), shape(240, { top: 60 })]

    it('go as one block, by their own box', () => {
      expect(placeBeside(block, [])).toEqual({ x: 440, z: 0 })
      // The box reads its gap from the nearest shape outside it, in any of its rows.
      expect(placeBeside(block, [shape(-220)])).toEqual({ x: 460, z: 0 })
    })

    it('go under themselves as one block where the place at their right is taken', () => {
      expect(placeBeside(block, [shape(480)])).toEqual({ x: 0, z: 220 })
    })
  })

  describe('a zone', () => {
    it('is a backdrop: the copy of a shape that stands in one with room stands in it, as if it were not there', () => {
      expect(placeBeside([shape(0)], [], [zone(-40, 500, -80, 80)])).toEqual({ x: 200, z: 0 })
    })

    it('keeps the copy: a free place inside it comes before one outside it', () => {
      // At its right the copy would stand outside the zone, clear of its edge: under it, it stands inside.
      expect(placeBeside([shape(0)], [], [zone(-40, 190, -80, 300)])).toEqual({ x: 0, z: 120 })
    })

    it('is never lain across: where it has no room the copy stands past its edge, 40 units clear of it', () => {
      // 40 units round the shape: at 40 from its original a copy would lie across the edge, at every side.
      expect(placeBeside([shape(0)], [], [zone(-40, 200, -80, 80)])).toEqual({ x: 240, z: 0 })
      // A shape stands past the edge at its right and one at its left: the copy stands past the edge under it.
      expect(placeBeside([shape(0)], [shape(260), shape(-260)], [zone(-40, 200, -80, 80)])).toEqual({ x: 0, z: 160 })
    })

    it('is not entered by the copy of a shape that stands outside it, nor lain across', () => {
      // The zone begins 60 from the shape: the place at its right lies across the edge.
      expect(placeBeside([shape(0)], [], [zone(220, 600, -200, 200, false)])).toEqual({ x: 0, z: 120 })
      // And 20 from it: the place at its right lies wholly inside, and is left for one in no zone.
      expect(placeBeside([shape(0)], [], [zone(180, 700, -300, 300, false)])).toEqual({ x: 0, z: 120 })
    })

    it('is entered where nothing else is free: wholly, and clear of its edge', () => {
      const others = [hemmedIn.under, hemmedIn.over, hemmedIn.left, shape(-200, { top: 80 }), shape(-200, { top: -160 })]
      expect(placeBeside([shape(0)], others, [zone(180, 700, -300, 300, false)])).toEqual({ x: 200, z: 0 })
    })
  })

  describe('a connector', () => {
    const toTheRight = { from: { x: 80, z: 0 }, to: { x: 600, z: 0 } }
    const down = { from: { x: 80, z: 0 }, to: { x: 80, z: 400 } }
    const up = { from: { x: 80, z: 0 }, to: { x: 80, z: -400 } }
    const toTheLeft = { from: { x: 80, z: 0 }, to: { x: -600, z: 0 } }

    it('is kept off: of the sides that are free at their gap, one on no line comes first', () => {
      expect(placeBeside([shape(0)], [], [], [toTheRight])).toEqual({ x: 0, z: 120 })
      expect(placeBeside([shape(0)], [], [], [toTheRight, down])).toEqual({ x: 0, z: -120 })
    })

    it('makes no place taken: where every side lies on a line the copy stands at its right', () => {
      expect(placeBeside([shape(0)], [], [], [toTheRight, down, up, toTheLeft])).toEqual({ x: 200, z: 0 })
    })
  })
})
