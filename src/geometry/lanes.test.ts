import { describe, expect, it } from 'vitest'
import type { Rect2 } from '../model/geometry'
import { Lanes, runOf } from './lanes'
import type { LaneAxis, Run } from './lanes'
import { box, stepsOf, strewn } from './testing/strewnFields'

const DISTANCES = { stub: 30, berth: 10 }
/** How far a wall reaches past its shape: the berth, less the slack that lets a path run exactly at the berth. */
const REACH = DISTANCES.berth - 1e-4
const ENDLESS: Run = { from: -Infinity, to: Infinity }
const AXES: readonly LaneAxis[] = ['x', 'z']

/**
 * Shapes of one size in even rows, `across` to a row: 100 by 60, 100 apart across and 90 apart down. With
 * `fatEvery`, every so-manyth shape is wide and deep enough to close the lanes beside it.
 */
function rowsOfShapes(count: number, across: number, fatEvery = 0): Rect2[] {
  return Array.from({ length: count }, (_, i) => {
    const x = (i % across) * 200
    const z = Math.floor(i / across) * 150
    return fatEvery > 0 && i % fatEvery === fatEvery - 1 ? box(x - 60, z - 40, 220, 140) : box(x, z, 100, 60)
  })
}

/** Asks every run of every line of both axes, in the order of the lines or against it: how many runs there are. */
function everyRun(lanes: Lanes, backwards = false): number {
  let runs = 0
  for (const axis of AXES) {
    const lines = backwards ? [...lanes.lines(axis)].reverse() : lanes.lines(axis)
    for (const at of lines) runs += lanes.runs(axis, at).length
  }
  return runs
}

/** Where the lines of an axis stand, reckoned the plain way: four for each shape, sorted, those at one place once. */
function reckonedLines(rooms: readonly Rect2[], axis: LaneAxis): number[] {
  const all = rooms
    .flatMap((room) => (axis === 'x' ? [room.minX, room.maxX] : [room.minZ, room.maxZ]))
    .flatMap((face, i) => (i % 2 === 0 ? [face - DISTANCES.stub, face - DISTANCES.berth] : [face + DISTANCES.berth, face + DISTANCES.stub]))
    .sort((p, q) => p - q)
  return all.filter((value, i) => i === 0 || value - all[i - 1] > 1e-6)
}

/**
 * The free runs of a line reckoned the plain way, with a look at every shape: of the stretches between the
 * faces of the walls that the line runs into, those whose middle stands in no wall.
 */
function reckonedRuns(rooms: readonly Rect2[], axis: LaneAxis, at: number): Run[] {
  const walls = rooms
    .map((room) =>
      axis === 'x'
        ? { lo: room.minX - REACH, hi: room.maxX + REACH, from: room.minZ - REACH, to: room.maxZ + REACH }
        : { lo: room.minZ - REACH, hi: room.maxZ + REACH, from: room.minX - REACH, to: room.maxX + REACH },
    )
    .filter((wall) => wall.lo < at && at < wall.hi)
  const faces = [...new Set(walls.flatMap((wall) => [wall.from, wall.to]))].sort((p, q) => p - q)
  const ends = [-Infinity, ...faces, Infinity]
  const runs: Run[] = []
  for (let i = 0; i + 1 < ends.length; i++) {
    const [from, to] = [ends[i], ends[i + 1]]
    const middle = from === -Infinity ? (to === Infinity ? 0 : to - 1) : to === Infinity ? from + 1 : (from + to) / 2
    if (!walls.some((wall) => wall.from < middle && middle < wall.to)) runs.push({ from, to })
  }
  return runs
}

function expectReckoned(rooms: readonly Rect2[], lanes: Lanes): void {
  for (const axis of AXES) {
    expect(lanes.lines(axis)).toEqual(reckonedLines(rooms, axis))
    for (const at of lanes.lines(axis)) expect(lanes.runs(axis, at), `${axis} = ${at}`).toEqual(reckonedRuns(rooms, axis, at))
  }
}

describe('the lanes of rows of shapes', () => {
  it('lays four lines an axis for a shape: a stub and the berth away from both faces', () => {
    const lanes = new Lanes([box(0, 0, 100, 60)], DISTANCES)
    expect(lanes.lines('x')).toEqual([-30, -10, 110, 130])
    expect(lanes.lines('z')).toEqual([-30, -10, 70, 90])
  })

  it('lays the lines of shapes that stand in line once, for a step a line of each shape', () => {
    const lanes = new Lanes(rowsOfShapes(6, 3), DISTANCES)
    const steps = stepsOf(() => {
      expect(lanes.lines('x')).toEqual([-30, -10, 110, 130, 170, 190, 310, 330, 370, 390, 510, 530])
      expect(lanes.lines('z')).toEqual([-30, -10, 70, 90, 120, 140, 220, 240])
    })
    expect(steps).toBe(6 * 4 * 2)
    expect(stepsOf(() => lanes.lines('x'))).toBe(0)
  })

  it('keeps every line of open rows as one run without an end', () => {
    const lanes = new Lanes(rowsOfShapes(6, 3), DISTANCES)
    for (const axis of AXES) for (const at of lanes.lines(axis)) expect(lanes.runs(axis, at)).toEqual([ENDLESS])
    expect(everyRun(lanes)).toBe(12 + 8)
  })

  it('cuts the lines that a fat shape stands on into runs from wall to wall', () => {
    // The fifth of six is fat: it stands from 140 to 360 across and from 110 to 250 down.
    const rooms = rowsOfShapes(6, 3, 5)
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.lines('x')).toEqual([-30, -10, 110, 130, 170, 190, 310, 330, 370, 390, 510, 530])
    expect(lanes.lines('z')).toEqual([-30, -10, 70, 80, 90, 100, 120, 140, 220, 240, 260, 280])
    const pastFatDown = [
      { from: -Infinity, to: 110 - REACH },
      { from: 250 + REACH, to: Infinity },
    ]
    for (const at of [170, 190, 310, 330]) expect(lanes.runs('x', at)).toEqual(pastFatDown)
    const pastFatAcross = [
      { from: -Infinity, to: 140 - REACH },
      { from: 360 + REACH, to: Infinity },
    ]
    for (const at of [120, 140, 220, 240]) expect(lanes.runs('z', at)).toEqual(pastFatAcross)
    // Its own lines at the berth run along its wall, and the lines of its neighbours beside it stay whole.
    for (const at of [130, 370]) expect(lanes.runs('x', at)).toEqual([ENDLESS])
    for (const at of [100, 260]) expect(lanes.runs('z', at)).toEqual([ENDLESS])
    expect(everyRun(lanes)).toBe(12 + 4 + 12 + 4)
    expectReckoned(rooms, lanes)
  })
})

describe('a run of a lane', () => {
  // Three boxes stand on the line x = -10 of the first shape: one behind it, and two ahead, one behind the other.
  const behind = box(-50, -300, 100, 60)
  const ahead = box(-50, 200, 100, 60)
  const further = box(-50, 400, 100, 60)
  const rooms = [box(0, 0, 100, 60), behind, ahead, further]

  it('ends at the first box each way, not at one behind it', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.runAt('x', -10, 30)).toEqual({ from: behind.maxZ + REACH, to: ahead.minZ - REACH })
    expect(lanes.runAt('x', -10, 300)).toEqual({ from: ahead.maxZ + REACH, to: further.minZ - REACH })
    expect(lanes.runAt('x', -10, 500)).toEqual({ from: further.maxZ + REACH, to: Infinity })
    expect(lanes.runs('x', -10)).toHaveLength(4)
  })

  it('is none where a wall stands', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.runAt('x', -10, 230)).toBeNull()
    expect(lanes.runAt('x', -10, ahead.minZ - REACH + 1e-3)).toBeNull()
  })

  it('goes along the face of a wall: a line at the berth from a shape is free there', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.runs('x', ahead.minX - DISTANCES.berth)).toEqual([ENDLESS])
    // On the very face of the three walls it is free of them still; a hair inside, it is not. On their
    // other face only the first shape stands on it.
    expect(lanes.runs('x', ahead.minX - REACH)).toEqual([ENDLESS])
    expect(lanes.runs('x', ahead.maxX + REACH)).toEqual([
      { from: -Infinity, to: -REACH },
      { from: 60 + REACH, to: Infinity },
    ])
    expect(lanes.runs('x', ahead.minX - REACH + 1e-3)).toHaveLength(4)
  })

  it('is kept: the same list at every asking, and only the first costs steps', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    let first: readonly Run[] = []
    // Four walls filed at five slabs apiece; all four looked at, for the wall of the first shape reaches into
    // the slab of the line without standing on it; four runs made.
    expect(stepsOf(() => (first = lanes.runs('x', -10)))).toBe(4 * 5 + 4 + 4)
    expect(stepsOf(() => expect(lanes.runs('x', -10)).toBe(first))).toBe(0)
    expect(stepsOf(() => expect(lanes.runAt('x', -10, 30)).toBe(first[1]))).toBe(0)
  })
})

describe('what the lanes of a list cost', () => {
  it('makes no run of a far shape before its line is asked, and then once', () => {
    const near = rowsOfShapes(12, 4)
    const far = Array.from({ length: 100 }, (_, i) => box(50_000 + i * 200, 50_000, 100, 60))
    const alone = new Lanes(near, DISTANCES)
    const among = new Lanes([...near, ...far], DISTANCES)
    const nearLines = alone.lines('x')
    const made = (lanes: Lanes) => stepsOf(() => lanes.runs('x', nearLines[0]))
    // The far shapes cost their place among the walls when the first line is asked: five slabs apiece.
    expect(made(among) - made(alone)).toBe(100 * 5)
    const asked = (lanes: Lanes) => stepsOf(() => nearLines.forEach((at) => lanes.runs('x', at)))
    expect(asked(among)).toBe(asked(alone))
    // The line along the wall of a far shape: that wall looked at, one run made.
    const farLine = far[40].minX - DISTANCES.berth
    expect(stepsOf(() => among.runs('x', farLine))).toBe(1 + 1)
    expect(stepsOf(() => among.runs('x', farLine))).toBe(0)
  })

  it.each([
    ['open rows', 0],
    ['rows with every seventh shape fat', 7],
  ])('makes every run of ten times the shapes in %s for under twelve times the steps', (_, fatEvery) => {
    const all = (count: number, across: number) => {
      const lanes = new Lanes(rowsOfShapes(count, across, fatEvery), DISTANCES)
      return stepsOf(() => everyRun(lanes))
    }
    const few = all(75, 15)
    const many = all(750, 50)
    expect(many).toBeLessThan(few * 12)
    expect(all(750, 15)).toBeLessThan(few * 12)
  })
})

describe('the lanes of an uneven field', () => {
  it.each([11, 12, 13])('are the lines and the runs of the plain reckoning (seed %i)', (seed) => {
    const rooms = strewn(60, seed)
    expectReckoned(rooms, new Lanes(rooms, DISTANCES))
  })

  it('cost the same steps and give the same runs in whatever order the lines are asked', () => {
    const rooms = strewn(60, 11)
    const forwards = new Lanes(rooms, DISTANCES)
    const backwards = new Lanes(rooms, DISTANCES)
    expect(stepsOf(() => everyRun(forwards))).toBe(stepsOf(() => everyRun(backwards, true)))
    expectReckoned(rooms, backwards)
  })

  it('look at the walls of a line\'s own slab, not at every shape', () => {
    const rooms = strewn(600, 14)
    const lanes = new Lanes(rooms, DISTANCES)
    let runs = 0
    const steps = stepsOf(() => (runs = everyRun(lanes)))
    const lines = lanes.lines('x').length + lanes.lines('z').length
    expect(steps).toBeLessThan((lines * rooms.length) / 8)
    expect(steps).toBeLessThan(runs * 4)
  })
})

describe('the lanes of two layers in one list', () => {
  const lower = rowsOfShapes(6, 3)

  it('are cut by the shapes of both: a line that is free on its own layer ends at a shape of the other', () => {
    const upper = box(120, 20, 60, 200)
    expect(new Lanes(lower, DISTANCES).runs('x', 130)).toEqual([ENDLESS])
    expect(new Lanes([...lower, upper], DISTANCES).runs('x', 130)).toEqual([
      { from: -Infinity, to: upper.minZ - REACH },
      { from: upper.maxZ + REACH, to: Infinity },
    ])
  })

  it('hold the lines of both layers, with shapes of one over shapes of the other', () => {
    const upper = lower.map((room) => box(room.minX + 70, room.minZ + 40, 100, 60))
    const rooms = [...lower, ...upper]
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.lines('x')).toHaveLength(24)
    expect(lanes.lines('z')).toHaveLength(16)
    expectReckoned(rooms, lanes)
  })
})

describe('the lanes with shapes set apart', () => {
  // Three boxes stand one behind the other on the line x = 50.
  const [first, second, third] = [box(0, 0, 100, 60), box(0, 200, 100, 60), box(0, 400, 100, 60)]
  const rooms = [first, second, third]

  it('give the runs of a line as if those shapes were not in the list', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.runsWithout('x', 50, new Set([second]))).toEqual([
      { from: -Infinity, to: 0 - REACH },
      { from: 60 + REACH, to: 400 - REACH },
      { from: 460 + REACH, to: Infinity },
    ])
    expect(lanes.runsWithout('x', 50, new Set(rooms))).toEqual([ENDLESS])
    expect(lanes.runsWithout('x', 50, new Set())).toEqual(lanes.runs('x', 50))
  })

  it('know a shape set apart by the very object of the list, not by its numbers', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.runsWithout('x', 50, new Set([{ ...second }]))).toEqual(lanes.runs('x', 50))
  })

  it('keep nothing of such an asking: the runs of the line stay those of the whole list, and every asking costs its steps', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    const kept = lanes.runs('x', 50)
    const apart = new Set([second])
    const steps = stepsOf(() => lanes.runsWithout('x', 50, apart))
    expect(steps).toBeGreaterThan(0)
    expect(stepsOf(() => lanes.runsWithout('x', 50, apart))).toBe(steps)
    expect(lanes.runs('x', 50)).toBe(kept)
    expect(lanes.runs('x', 50)).toHaveLength(4)
  })

  it('say which lines stand for those shapes alone: none that another shape lays too', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    expect([...lanes.linesOfAlone('z', new Set([second]))].sort((p, q) => p - q)).toEqual([170, 190, 270, 290])
    // All three lay the same four lines across x.
    expect(lanes.linesOfAlone('x', new Set([second])).size).toBe(0)
    expect(lanes.linesOfAlone('x', new Set([first, second])).size).toBe(0)
    expect([...lanes.linesOfAlone('x', new Set(rooms))].sort((p, q) => p - q)).toEqual([-30, -10, 110, 130])
    expect(lanes.linesOfAlone('z', new Set()).size).toBe(0)
    expect(lanes.lines('z')).toHaveLength(12)
  })

  it('say so for four steps a shape set apart, once the lines are laid', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    lanes.lines('z')
    expect(stepsOf(() => lanes.linesOfAlone('z', new Set([second])))).toBe(4)
    expect(stepsOf(() => lanes.linesOfAlone('z', new Set([first, third])))).toBe(8)
  })

  it('say the distances that they were made for, and the run of a list at a place', () => {
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.distances).toEqual(DISTANCES)
    const runs = lanes.runsWithout('x', 50, new Set([second]))
    expect(runOf(runs, 300)).toBe(runs[1])
    expect(runOf(runs, 30)).toBeNull()
    expect(runOf(runs, 60 + REACH)).toBe(runs[1])
  })
})

describe('the lanes of a list made from the lanes of the list before', () => {
  /** Every run of every line of both axes, as text. */
  const everyRunOf = (lanes: Lanes): string => JSON.stringify(AXES.map((axis) => lanes.lines(axis).map((at) => lanes.runs(axis, at))))

  /** A seeded change of a list of rooms: one room moves, goes or comes. Every room that stays is the same object. */
  function changedList(rooms: readonly Rect2[], random: () => number): Rect2[] {
    const at = Math.floor(random() * rooms.length)
    const room = rooms[at]
    const come = box(Math.round(random() * 2000), Math.round(random() * 1500), 60 + Math.round(random() * 120), 40 + Math.round(random() * 100))
    const pick = random()
    if (pick < 0.5) return rooms.map((other) => (other === room ? box(room.minX + 7, room.minZ + 5, room.maxX - room.minX, room.maxZ - room.minZ) : other))
    return pick < 0.75 ? rooms.filter((other) => other !== room) : [...rooms, come]
  }

  it('give the runs of lanes made anew on every line, after each of 60 seeded moves, goings and comings of a room', () => {
    let seed = 7
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    let rooms: readonly Rect2[] = strewn(60, 3)
    let lanes = new Lanes(rooms, DISTANCES)
    everyRunOf(lanes)
    for (let change = 1; change <= 60; change++) {
      rooms = changedList(rooms, random)
      const made = lanes.after(rooms)
      expect(made, `change ${change}`).not.toBeNull()
      lanes = made!
      expect(everyRunOf(lanes), `change ${change}`).toBe(everyRunOf(new Lanes(rooms, DISTANCES)))
    }
  })

  it('make anew only the runs of the lines that a room which came or went stands across', () => {
    const rooms = rowsOfShapes(200, 20)
    const lanes = new Lanes(rooms, DISTANCES)
    everyRun(lanes)
    const moved = rooms.map((room, i) => (i === 105 ? box(room.minX + 7, room.minZ + 5, 100, 60) : room))
    // The lines of an axis are laid again for every list: the runs are what is taken over.
    const laid = (made: Lanes): Lanes => (AXES.forEach((axis) => made.lines(axis)), made)
    const [after, anew] = [laid(lanes.after(moved)!), laid(new Lanes(moved, DISTANCES))]
    const made = stepsOf(() => everyRun(anew))
    expect(stepsOf(() => everyRun(after)) * 5).toBeLessThan(made)
    expect(everyRun(after)).toBe(everyRun(anew))
  })

  it('are not made where more than a few rooms differ, and know a room by its object', () => {
    const rooms = rowsOfShapes(40, 8)
    const lanes = new Lanes(rooms, DISTANCES)
    expect(lanes.after(rooms.map((room, i) => (i < 9 ? { ...room } : room)))).toBeNull()
    expect(lanes.after(rooms.slice(9))).toBeNull()
    expect(lanes.after(rooms.slice(1))).not.toBeNull()
  })
})

describe('a line among the lines of an axis', () => {
  const rooms = [box(0, 0, 100, 60), box(300, 0, 100, 60), box(300 + 5e-7, 200, 100, 60)]
  const lanes = new Lanes(rooms, DISTANCES)

  it('is laid by a room a stub away from both faces and as near to both as a path may pass, and its wall reaches as far as the lanes file it', () => {
    expect(lanes.linesOf(rooms[0], 'x')).toEqual([-DISTANCES.stub, 100 + DISTANCES.stub, -DISTANCES.berth, 100 + DISTANCES.berth])
    expect(lanes.wallOf(rooms[0], 'z')).toMatchObject({ lo: -REACH, hi: 60 + REACH, from: -REACH, to: 100 + REACH })
  })

  it('stands apart where it is a line and no other stands within two merges, is none where no line stands near, and is close where another does', () => {
    expect(lanes.lineAt('x', -DISTANCES.stub)).toBe('apart')
    expect(lanes.lineAt('x', 50)).toBe('none')
    // The second and the third room lay lines half a millionth apart: they are one line, where the first of them stands.
    expect(lanes.lineAt('x', 300 - DISTANCES.stub)).toBe('apart')
    expect(lanes.lineAt('x', 300 - DISTANCES.stub + 5e-7)).toBe('close')
    expect(lanes.lineAt('x', 300 - DISTANCES.stub - 1.5e-6)).toBe('close')
    expect(lanes.lineAt('x', 300 - DISTANCES.stub - 3e-6)).toBe('none')
  })
})
