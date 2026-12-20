import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../../model/defaults'
import type { Rect2 } from '../../../model/geometry'
import { sheetOutline } from '../../../model/sheetPlace'
import { viewBasis } from '../math'
import { nameColumns, namePlate, plateCorners } from './namePlate'
import type { NamePlate } from './namePlate'
import { layerRim, nameRim } from './sheetBox'
import { TAB } from './tabSlide'

/** Where the plate of a name hangs on a sheet whose rim it hangs from: on the rim, touching it, and never over the sheet. */

const RECT = { minX: -200, minZ: -100, maxX: 400, maxZ: 300 }
const WIDE = 80
const DEG = Math.PI / 180
const ROUND = [...Array(360).keys()]
/** The outlines that have a rim of their own. */
const SHAPED = ['rounded', 'circle', 'diamond', 'hexagon'] as const
/** Those of them with straight slanting sides, whose slant goes by the box: a deep narrow box and a long flat one try them too. */
const SLANTED = ['diamond', 'hexagon'] as const
const DEEP = { minX: -100, minZ: -300, maxX: 100, maxZ: 300 }
const FLAT = { minX: -600, minZ: -60, maxX: 600, maxZ: 60 }
/** How many screen pixels a world unit covers where a plate keeps its drawn size, and where it has grown to its most. */
const DRAWN = TAB.minTextPixels / TAB.fontSize
const GROWN = DRAWN / TAB.maxGrowth

interface Sheet {
  says: string
  shape: (typeof SHAPED)[number]
  rect: Rect2
  pixels: number
}

const SHEETS: Sheet[] = [
  ...SHAPED.map((shape) => ({ says: `a ${shape} sheet`, shape, rect: RECT, pixels: 0.5 })),
  ...SLANTED.flatMap((shape) =>
    [RECT, DEEP, FLAT].flatMap((rect) =>
      [
        { pixels: DRAWN, size: 'at its drawn size' },
        { pixels: GROWN, size: 'grown to its most' },
      ].map(({ pixels, size }) => ({ says: `a ${shape} sheet ${rect.maxX - rect.minX} wide and ${rect.maxZ - rect.minZ} deep, the plate ${size}`, shape, rect, pixels })),
    ),
  ),
]

type OnScreen = [number, number]

/** The plate on that sheet for a camera `side` degrees round from the south that looks down by `down` degrees. */
const plateOn = ({ shape, rect, pixels }: Sheet, side: number, down: number): NamePlate =>
  namePlate(viewBasis(side * DEG, (90 - down) * DEG), rect, WIDE, () => pixels, WIDE, sheetOutline(shape, rect)!)

/** A place of the stage as that plate's camera sees it: across the screen and up it. */
const seenBy =
  (plate: NamePlate) =>
  (x: number, y: number, z: number): OnScreen => [x * plate.right.x + y * plate.right.y + z * plate.right.z, x * plate.up.x + y * plate.up.y + z * plate.up.z]

/** How far a place is from the stretch between two others, all three on the screen. */
function fromStretch([px, py]: OnScreen, [ax, ay]: OnScreen, [bx, by]: OnScreen): number {
  const length = (bx - ax) ** 2 + (by - ay) ** 2
  const part = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length))
  return Math.hypot(px - ax - (bx - ax) * part, py - ay - (by - ay) * part)
}

describe.each(SHEETS)('the plate of a name on $says', (sheet) => {
  const rim = sheetOutline(sheet.shape, sheet.rect)!
  const longer = Math.max(sheet.rect.maxX - sheet.rect.minX, sheet.rect.maxZ - sheet.rect.minZ)

  it('hangs from a place on the rim itself, from every whole degree round', () => {
    for (const side of ROUND) {
      const { head } = plateOn(sheet, side, 35)
      const off = Math.min(...rim.map((from, i) => fromStretch([head.x, head.z], [from.x, from.z], [rim[(i + 1) % rim.length].x, rim[(i + 1) % rim.length].z])))
      expect(off, `from ${side} degrees round`).toBeLessThan(1e-6)
    }
  })

  it('touches the rim with its head, or with the room of the button at its end, and is never over its sheet, as the camera sees both, from every whole degree round at four heights', () => {
    for (const down of [90, 60, 35, 10]) {
      for (const side of ROUND) {
        const plate = plateOn(sheet, side, down)
        const onScreen = seenBy(plate)
        const outline = rim.map(({ x, z }) => onScreen(x, 0, z))
        const corners = plateCorners(plate, 0, WIDE).map((corner) => onScreen(corner.x, corner.y, corner.z))
        const where = `${down} degrees down from ${side} degrees round`
        for (const [px, py] of corners) {
          const turns = outline.map(([ax, ay], i) => {
            const [bx, by] = outline[(i + 1) % outline.length]
            return (bx - ax) * (py - ay) - (by - ay) * (px - ax)
          })
          expect(turns.every((turn) => turn > 1e-3) || turns.every((turn) => turn < -1e-3), where).toBe(false)
        }
        // The head is the upper edge of the plate, and the room of the button goes on from its end: some corner of
        // the rim, or the place that the plate hangs from, lies on that line.
        const room = (TAB.height * 1.25 * plate.growth) / WIDE / plate.growth
        const [headFrom, headTo] = [corners[2], [corners[3][0] + (corners[3][0] - corners[2][0]) * room, corners[3][1] + (corners[3][1] - corners[2][1]) * room] as OnScreen]
        const gap = Math.min(...outline.map((from, i) => Math.min(fromStretch(from, headFrom, headTo), fromStretch(headFrom, from, outline[(i + 1) % outline.length]), fromStretch(headTo, from, outline[(i + 1) % outline.length]))))
        expect(gap, where).toBeLessThan(1e-3)
      }
    }
  })

  it('never jumps: a degree round moves its place and how far it hangs under it by an eighth of the longer side at the most, where a glide takes it a tenth of a side of the box', () => {
    for (const side of [...ROUND, 360]) {
      const [was, now] = [plateOn(sheet, side, 35), plateOn(sheet, side + 1, 35)]
      const between = `from ${side} to ${side + 1} degrees round`
      expect(Math.hypot(now.head.x - was.head.x, now.head.z - was.head.z), between).toBeLessThanOrEqual(longer / 8)
      expect(Math.abs(now.drop - was.drop), between).toBeLessThanOrEqual(longer / 8)
    }
  })

  // A thirtieth: three times what a degree moves the plate of a circle on these boxes, and a quarter of what a glide may.
  it('outside the ten degrees of a glide its place stands still, and a degree round moves how far it hangs under it by a thirtieth of the longer side at the most, at four heights', () => {
    for (const down of [90, 60, 35, 10]) {
      for (const side of ROUND.filter((degrees) => degrees % 90 < 45 || degrees % 90 >= 55)) {
        const [was, now] = [plateOn(sheet, side, down), plateOn(sheet, side + 1, down)]
        const between = `${down} degrees down from ${side} to ${side + 1} degrees round`
        expect(Math.hypot(now.head.x - was.head.x, now.head.z - was.head.z), between).toBeLessThan(1e-9)
        expect(Math.abs(now.drop - was.drop), between).toBeLessThanOrEqual(longer / 30)
      }
    }
  })
})

describe('the rim that a name hangs from', () => {
  const rim = sheetOutline('circle', RECT)!

  it('is that of its own sheet for a name alone on its plane, and is not said for a square sheet', () => {
    const [round, square] = nameColumns([
      { rect: RECT, y: 0, width: WIDE, rim },
      { rect: RECT, y: 200, width: WIDE, rim: null },
    ])
    expect(round.rim).toBe(rim)
    expect('rim' in square).toBe(false)
  })

  it('is none for the names of one plane: their column hangs from the box around their sheets', () => {
    for (const column of nameColumns([
      { rect: RECT, y: 0, width: WIDE, rim },
      { rect: RECT, y: 0, width: WIDE, rim },
    ]))
      expect('rim' in column).toBe(false)
  })
})

describe('which sheets a name hangs from the rim of', () => {
  const drawing = (shape?: string) => {
    const doc = createDocument('Test')
    doc.layers = [{ ...createLayer('Base', 0, 'base'), ...(shape ? { sheetShape: shape } : {}) }]
    doc.groundLayerId = 'base'
    doc.nodes.a = createNode({ id: 'a', layerId: 'base' })
    return doc
  }

  it.each(SHAPED)('a %s sheet: its own rim', (shape) => {
    const doc = drawing(shape)
    expect(nameRim(doc, 'base')).toBe(layerRim(doc, 'base'))
    expect(nameRim(doc, 'base')).not.toBeNull()
  })

  it.each([undefined, 'square', 'a word of a later build'])('a sheet that says %s: none, its name hangs from the corner of its box', (shape) => {
    expect(nameRim(drawing(shape), 'base')).toBeNull()
  })
})
