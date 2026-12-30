import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { LAYER_TEXT_SIZE } from '../../../model/textSize'
import { viewOf } from '../../nodes/labelView'
import { viewBasis } from '../math'
import { nameColumns, namePlate, plateCorners, turnRound } from './namePlate'
import type { NamePlate } from './namePlate'
import { TAB } from './tabSlide'

const RECT = { minX: -200, minZ: -100, maxX: 400, maxZ: 300 }
const [SOUTH_WEST, SOUTH_EAST, NORTH_EAST, NORTH_WEST] = [
  [RECT.minX, RECT.maxZ],
  [RECT.maxX, RECT.maxZ],
  [RECT.maxX, RECT.minZ],
  [RECT.minX, RECT.minZ],
]
/** How wide the name is before it grows. */
const WIDE = 80
const DEG = Math.PI / 180
/** How far the camera looks down, a degree at a time: from straight down, through level, to as far under the sheets as it goes. */
const HEIGHTS = [...Array(121).keys()].map((step) => 90 - step)
const ROUND = [...Array(360).keys()]

/** The plate for a camera `side` degrees round from the south that looks down by `down` degrees, where a world unit covers `pixels`. */
const plateFrom = (side: number, down: number, pixels = 1): NamePlate => namePlate(viewBasis(side * DEG, (90 - down) * DEG), RECT, WIDE, () => pixels)

/** The same camera as three.js turns one: what `viewOf` reads. */
function cameraFrom(side: number, down: number): THREE.Camera {
  const { right, up, forward } = viewBasis(side * DEG, (90 - down) * DEG)
  const camera = new THREE.PerspectiveCamera()
  camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward.clone().negate()))
  return camera
}

const angleBetween = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number =>
  Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))) / DEG
/** The way the face of a plate looks: out of it, toward its reader. */
const faceOf = ({ right, up }: NamePlate) => new THREE.Vector3(right.x, right.y, right.z).cross(new THREE.Vector3(up.x, up.y, up.z))
const rounded = (values: number[]) => values.map((value) => Math.round(value * 1e6) / 1e6)
const placeOf = (plate: NamePlate) => rounded([plate.head.x, plate.head.z])

describe('how the plate of a name is turned', () => {
  it('tilts from the plane of its sheet by 90 degrees less the degrees the camera looks down, at every whole degree of height and round', () => {
    for (const down of HEIGHTS) {
      for (const side of ROUND) {
        const tilt = angleBetween(faceOf(plateFrom(side, down)), { x: 0, y: 1, z: 0 })
        expect(Math.abs(tilt - (90 - down)), `${down} degrees down from ${side} degrees round`).toBeLessThan(1e-5)
      }
    }
  })

  it.each([
    [90, 0],
    [60, 30],
    [35, 55],
    [20, 70],
    [0, 90],
    [-30, 120],
  ])('looked down on by %i degrees it is tilted %i degrees from the plane of its sheet', (down, tilt) => {
    expect(angleBetween(faceOf(plateFrom(0, down)), { x: 0, y: 1, z: 0 })).toBeCloseTo(tilt, 6)
  })

  it('turns about the upright with the camera, by the heading the names of shapes read, at every whole degree of height and round', () => {
    for (const down of HEIGHTS) {
      for (const side of ROUND) {
        const turn = turnRound(plateFrom(side, down).right)
        expect(Math.abs(((turn - side + 540) % 360) - 180), `${down} degrees down from ${side} degrees round`).toBeLessThan(1e-6)
        const view = viewOf(cameraFrom(side, down))!
        const heading = (Math.atan2(-view.x, -view.z) / DEG + 360) % 360
        expect(Math.abs(((turn - heading + 540) % 360) - 180), `the heading ${down} degrees down from ${side} degrees round`).toBeLessThan(1e-4)
        expect(Math.abs(view.elevation - down)).toBeLessThan(1e-4)
      }
    }
  })

  it('faces the camera squarely: its name runs along the right of the screen and its letters rise up it', () => {
    for (const [side, down] of [
      [0, 90],
      [35, 35],
      [200, 0],
      [300, -30],
    ]) {
      const camera = cameraFrom(side, down)
      const plate = plateFrom(side, down)
      expect(angleBetween(plate.right, new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion))).toBeLessThan(1e-4)
      expect(angleBetween(plate.up, new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion))).toBeLessThan(1e-4)
    }
  })
})

describe('where the plate of a name hangs on the rim of its sheet', () => {
  it('seen square to a side it hangs at the corner to the left of the reader, its head along the edge from there', () => {
    for (const [side, corner, along] of [
      [0, SOUTH_WEST, { x: 1, z: 0 }],
      [90, SOUTH_EAST, { x: 0, z: -1 }],
      [180, NORTH_EAST, { x: -1, z: 0 }],
      [270, NORTH_WEST, { x: 0, z: 1 }],
    ] as const) {
      for (const down of [90, 35, 0, -30]) {
        const plate = plateFrom(side, down)
        expect(placeOf(plate), `from ${side} degrees round`).toEqual(corner)
        expect(plate.along, `from ${side} degrees round`).toEqual(along)
        expect([plate.back, plate.drop].map((value) => Math.abs(value) < 1e-6), `from ${side} degrees round`).toEqual([true, true])
      }
    }
  })

  it('keeps to that corner until the camera is half way to the next side, glides along the rim over the next ten degrees, and hangs at the next corner from there on', () => {
    for (const side of [325, 350, 0, 20, 35, 45]) expect(placeOf(plateFrom(side, 35)), `from ${side} degrees round`).toEqual(SOUTH_WEST)
    expect(placeOf(plateFrom(47.5, 35))).toEqual(rounded([RECT.minX + (RECT.maxX - RECT.minX) / 4, RECT.maxZ]))
    expect(placeOf(plateFrom(50, 35))).toEqual(rounded([(RECT.minX + RECT.maxX) / 2, RECT.maxZ]))
    expect(plateFrom(50, 35).left).toBeCloseTo((RECT.maxX - RECT.minX) / 2, 6)
    for (const side of [55, 70, 90, 135]) expect(placeOf(plateFrom(side, 35)), `from ${side} degrees round`).toEqual(SOUTH_EAST)
    expect(placeOf(plateFrom(140, 35))).toEqual(rounded([RECT.maxX, (RECT.maxZ + RECT.minZ) / 2]))
    expect(placeOf(plateFrom(180, 35))).toEqual(NORTH_EAST)
    expect(placeOf(plateFrom(270, 35))).toEqual(NORTH_WEST)
  })

  it('moves back along its own line as its edge falls to the right: from 15 degrees past square its end is at its place, and it comes forward again as it glides to the next corner', () => {
    const back = (side: number) => plateFrom(side, 35, 0.5).back / (WIDE * plateFrom(side, 35, 0.5).growth)
    expect([350, 0, 7.5, 15, 35, 45, 50, 55, 80, 90].map((side) => Math.round(back(side) * 1e6) / 1e6)).toEqual([0, 0, 0.5, 1, 1, 1, 0.5, 0, 0, 0])
  })

  it('hangs under its place by as much as the edge falls over the part of the name beyond it, and by nothing where no part is beyond it or the edge does not fall', () => {
    // Half of the name beyond its place, 7.5 degrees past square, looked down on by 35 degrees.
    expect(plateFrom(7.5, 35).drop).toBeCloseTo(Math.sin(35 * DEG) * (WIDE / 2) * Math.tan(7.5 * DEG), 6)
    // Straight down an edge falls by all of its run; level it does not fall at all, nor from below.
    expect(plateFrom(7.5, 90).drop).toBeCloseTo((WIDE / 2) * Math.tan(7.5 * DEG), 6)
    expect(plateFrom(7.5, 0).drop).toBeCloseTo(0, 6)
    expect(plateFrom(7.5, -30).drop).toBe(0)
    for (const side of [0, 15, 35, 45, 60, 90, 340]) expect(plateFrom(side, 35).drop, `from ${side} degrees round`).toBeCloseTo(0, 6)
  })

  it('is never over its own sheet: no corner of the plate is inside the outline of the sheet as the camera sees it, from every whole degree round at four heights', () => {
    for (const down of [90, 60, 35, 10]) {
      for (const side of ROUND) {
        const plate = plateFrom(side, down, 0.5)
        const onScreen = (x: number, y: number, z: number): [number, number] => [x * plate.right.x + y * plate.right.y + z * plate.right.z, x * plate.up.x + y * plate.up.y + z * plate.up.z]
        const outline = [SOUTH_WEST, SOUTH_EAST, NORTH_EAST, NORTH_WEST].map(([x, z]) => onScreen(x, 0, z))
        for (const corner of plateCorners(plate, 0, WIDE)) {
          const [px, py] = onScreen(corner.x, corner.y, corner.z)
          const turns = outline.map(([ax, ay], i) => {
            const [bx, by] = outline[(i + 1) % 4]
            return (bx - ax) * (py - ay) - (by - ay) * (px - ax)
          })
          const inside = turns.every((turn) => turn > 1e-3) || turns.every((turn) => turn < -1e-3)
          expect(inside, `${down} degrees down from ${side} degrees round`).toBe(false)
        }
      }
    }
  })

  it('is the same at every height but for how far it hangs under its place: its place on the rim and its move back do not change as the camera goes up or down', () => {
    for (const side of [0, 10, 35, 50, 123, 301]) {
      const first = plateFrom(side, 90)
      for (const down of HEIGHTS) {
        const now = plateFrom(side, down)
        expect(Math.hypot(now.head.x - first.head.x, now.head.z - first.head.z), `${down} degrees down from ${side} degrees round`).toBeLessThan(1e-6)
        expect(Math.abs(now.back - first.back), `${down} degrees down from ${side} degrees round`).toBeLessThan(1e-6)
      }
    }
  })

  it('never jumps: a degree round moves its place by a tenth of an edge at the most, the name along its line by a tenth of its width and under its place by no more than its place moved, through every corner', () => {
    const longer = Math.max(RECT.maxX - RECT.minX, RECT.maxZ - RECT.minZ)
    for (const side of [...ROUND, 360]) {
      const [was, now] = [plateFrom(side, 35), plateFrom(side + 1, 35)]
      const between = `from ${side} to ${side + 1} degrees round`
      expect(Math.hypot(now.head.x - was.head.x, now.head.z - was.head.z), between).toBeLessThanOrEqual(longer / 10 + 1e-6)
      expect(Math.abs(now.back - was.back), between).toBeLessThanOrEqual(WIDE / 10 + 1e-6)
      expect(Math.abs(now.drop - was.drop), between).toBeLessThanOrEqual(longer / 10)
    }
    expect(placeOf(plateFrom(359.999, 35))).toEqual(placeOf(plateFrom(0, 35)))
  })
})

describe('how large the plate of a name is', () => {
  it('grows until its letters are 12 px tall where it hangs, by no more than 8 times, and for no slant', () => {
    expect(plateFrom(0, 35, 2).growth).toBe(1)
    expect(plateFrom(0, 35, 0.3).growth * TAB.fontSize * 0.3).toBeCloseTo(TAB.minTextPixels, 9)
    expect(plateFrom(0, 90, 0.3).growth).toBe(plateFrom(0, -30, 0.3).growth)
    expect(plateFrom(0, 35, 0.01).growth).toBe(TAB.maxGrowth)
  })

  it('is as large as its drawing says the names of its layers are, and larger still only where that is too small to read', () => {
    const sized = (size: number | undefined, pixels: number): number => namePlate(viewBasis(0, 55 * DEG), RECT, WIDE, () => pixels, WIDE, undefined, size).growth
    expect([sized(28, 1), sized(28, 2), sized(7, 2)]).toEqual([2, 2, 0.5])
    // At 0.3 px a unit the usual size grows until it is read: a size under that grows as far, one over it by the root of how many times the usual size it is.
    expect(sized(7, 0.3)).toBe(sized(undefined, 0.3))
    expect(sized(28, 0.3)).toBeCloseTo(sized(undefined, 0.3) * Math.SQRT2, 9)
    // The bound of the growth is no bound of the size that a drawing says.
    expect(sized(14 * 100, 0.01)).toBe(100)
    expect(TAB.fontSize).toBe(LAYER_TEXT_SIZE)
    for (const pixels of [0.01, 0.1, 0.3, 1, 2, 9]) expect(sized(TAB.fontSize, pixels)).toBe(sized(undefined, pixels))
  })

  it('takes the size from the column of its sheet, which says none where the drawing says none', () => {
    const names = [{ rect: RECT, elevation: 0, name: 'Workshop' }] as unknown as Parameters<typeof nameColumns>[0]
    expect([nameColumns(names)[0].size, 'size' in nameColumns(names)[0], nameColumns(names, 40)[0].size]).toEqual([undefined, false, 40])
  })

  it('is measured at its place on the rim', () => {
    const asked: { x: number; z: number }[] = []
    namePlate(viewBasis(90 * DEG, 55 * DEG), RECT, WIDE, (place) => {
      asked.push(place.head)
      return 1
    })
    expect(asked.map(({ x, z }) => rounded([x, z]))).toEqual([SOUTH_EAST])
  })
})

describe('the corners of the plate of a name', () => {
  it('are the two of its lower edge and the two of its head above them, grown, the head on the rim seen square to a side', () => {
    const plate = plateFrom(0, 0, 0.5)
    const grown = plate.growth
    expect(plateCorners(plate, 120, WIDE).map(({ x, y, z }) => rounded([x, y, z]))).toEqual([
      rounded([RECT.minX, 120 - TAB.height * grown, RECT.maxZ]),
      rounded([RECT.minX + WIDE * grown, 120 - TAB.height * grown, RECT.maxZ]),
      rounded([RECT.minX, 120, RECT.maxZ]),
      rounded([RECT.minX + WIDE * grown, 120, RECT.maxZ]),
    ])
  })

  it('end at its place on the rim once the name has moved back: straight down from 35 degrees round the end of the name is at the south-west corner', () => {
    const corners = plateCorners(plateFrom(35, 90), 0, WIDE)
    expect(rounded([corners[3].x, corners[3].y, corners[3].z])).toEqual(rounded([RECT.minX, 0, RECT.maxZ]))
  })

  it('hang further down the line of its letters for a name that hangs under another', () => {
    const plate = plateFrom(90, 0)
    const [first, , head] = plateCorners(plate, 0, WIDE, 90)
    expect(rounded([first.x, first.y, first.z])).toEqual(rounded([RECT.maxX, -90 - TAB.height, RECT.maxZ]))
    expect(rounded([head.x, head.y, head.z])).toEqual(rounded([RECT.maxX, -90, RECT.maxZ]))
  })
})

describe('the names of layers whose sheets lie on one plane', () => {
  /** Eight layers, the lowest first: sheets of several sizes about one middle, names of several lengths. */
  const WIDTHS = [139, 83, 139, 132, 62, 83, 90, 153]
  const sheets = (heights: number[]) =>
    WIDTHS.map((width, index) => ({ rect: { minX: -200 - 60 * (index % 3), minZ: -100 - 40 * (index % 2), maxX: 400 + 30 * (index % 4), maxZ: 300 + 50 * (index % 3) }, y: heights[index], width }))
  const ON_ONE_PLANE = sheets(Array(8).fill(0))
  const APART = sheets([0, 240, 480, 720, 960, 1200, 1440, 1680])

  /** The four corners of each plate on the screen of a camera that looks down by 35 degrees, a world unit covering `pixels`: across it and up it. */
  const onScreen = (names: typeof ON_ONE_PLANE, side: number, pixels = 0.3) => {
    const axes = viewBasis(side * DEG, 55 * DEG)
    return nameColumns(names).map((column, index) => {
      const { y, width } = names[index]
      const plate = namePlate(axes, column.rect, width, () => pixels, column.widest)
      return plateCorners(plate, y, width, column.down).map((corner) => ({
        x: (corner.x * axes.right.x + corner.y * axes.right.y + corner.z * axes.right.z) * pixels,
        y: (corner.x * axes.up.x + corner.y * axes.up.y + corner.z * axes.up.z) * pixels,
      }))
    })
  }
  const boxOf = (corners: { x: number; y: number }[]) => ({
    left: Math.min(...corners.map((corner) => corner.x)),
    right: Math.max(...corners.map((corner) => corner.x)),
    foot: Math.min(...corners.map((corner) => corner.y)),
    top: Math.max(...corners.map((corner) => corner.y)),
  })

  it('stand as a column as a drawing opens: eight plates meet no other plate, each under the one before from the top layer down, and the box around them all is no wider than the widest plate and a gap', () => {
    const plates = onScreen(ON_ONE_PLANE, 35).map(boxOf)
    const grown = namePlate(viewBasis(35 * DEG, 55 * DEG), ON_ONE_PLANE[0].rect, WIDE, () => 0.3).growth * 0.3
    plates.forEach((one, index) => {
      for (const other of plates.slice(index + 1)) {
        const between = Math.max(other.left - one.right, one.left - other.right, other.foot - one.top, one.foot - other.top)
        expect(between, `pixels between the plates of layers ${index} and ${plates.indexOf(other)}`).toBeGreaterThanOrEqual(TAB.gap * grown - 1e-6)
      }
    })
    // the top layer first, then each a plate's height and a gap under the one before
    const fromTheTop = plates.toReversed()
    fromTheTop.slice(1).forEach((plate, index) => expect(fromTheTop[index].top - plate.top).toBeCloseTo((TAB.height + TAB.gap) * grown, 6))
    const around = { left: Math.min(...plates.map((plate) => plate.left)), right: Math.max(...plates.map((plate) => plate.right)) }
    expect(around.right - around.left).toBeLessThanOrEqual((Math.max(...WIDTHS) + TAB.gap) * grown + 1e-6)
    // about eight plates tall
    expect(Math.max(...plates.map((plate) => plate.top)) - Math.min(...plates.map((plate) => plate.foot))).toBeCloseTo((8 * TAB.height + 7 * TAB.gap) * grown, 6)
  })

  it('meet no other plate of their column from any side round the drawing, a degree at a time', () => {
    for (const side of ROUND) {
      const plates = onScreen(ON_ONE_PLANE, side).map(boxOf)
      plates.forEach((one, index) => {
        for (const other of plates.slice(index + 1)) {
          const between = Math.max(other.left - one.right, one.left - other.right, other.foot - one.top, one.foot - other.top)
          expect(between, `pixels between the plates of layers ${index} and ${plates.indexOf(other)} from ${side} degrees round`).toBeGreaterThan(0)
        }
      })
    }
  })

  it('hang from one place: the corner of the box around the sheets of the plane, so that the column is left of every one of them', () => {
    const columns = nameColumns(ON_ONE_PLANE)
    const around = { minX: -320, minZ: -140, maxX: 490, maxZ: 400 }
    for (const column of columns) {
      expect(column.rect).toEqual(around)
      expect(column.widest).toBe(153)
      expect(column.tall).toBe(7 * (TAB.height + TAB.gap))
    }
    expect(columns.map((column) => column.down)).toEqual([7, 6, 5, 4, 3, 2, 1, 0].map((under) => under * (TAB.height + TAB.gap)))
  })

  it('do not queue where the layers stand apart: each name hangs from its own sheet, where a name that hangs alone does, to the unit', () => {
    const columns = nameColumns(APART)
    columns.forEach((column, index) => {
      expect(column.rect).toBe(APART[index].rect)
      expect([column.down, column.tall, column.widest]).toEqual([0, 0, APART[index].width])
    })
    for (const side of [35, 0, 90, 200, 325]) {
      const axes = viewBasis(side * DEG, 55 * DEG)
      const alone = APART.map(({ rect, y, width }) => plateCorners(namePlate(axes, rect, width, () => 0.3), y, width).map(({ x, y: up, z }) => rounded([x, up, z])))
      const queued = columns.map((column, index) => plateCorners(namePlate(axes, column.rect, APART[index].width, () => 0.3, column.widest), APART[index].y, APART[index].width, column.down).map(({ x, y: up, z }) => rounded([x, up, z])))
      expect(queued).toEqual(alone)
    }
  })
})
