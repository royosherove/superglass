import { describe, expect, it } from 'vitest'
import { buildSolid, MAX_TRIANGLES } from './build'
import type { SolidArrays } from './build'
import { frontPicture, FRONT_PIXELS } from './front'
import { baseOf, fit, frontFit, paintedColours, sizedByHandles, solidOf } from './solid'
import { BICYCLE, LEGO_PERSON } from './testing/figures'
import { partsOf } from './testing/partsOf'

function solid(figure: unknown): SolidArrays {
  const built = solidOf(partsOf(figure))
  if (!built.ok) throw new Error(built.problem)
  return built.solid
}

const one = (part: object): SolidArrays => solid({ superglass: 'shape/1', parts: [part] })
const rounded = (n: number): number => Math.round(n * 10) / 10

describe('the front of an outline', () => {
  /** The area of the triangles that lie in the top plane of a figure. */
  const topOf = ({ positions, height }: SolidArrays): number => {
    let area = 0
    for (let at = 0; at < positions.length; at += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.slice(at, at + 9)
      if ([ay, by, cy].every((y) => Math.abs(y - height) < 1e-6)) area += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2
    }
    return area
  }

  it('is cut right where a corner lies on the line between two others', () => {
    const notched = 'M0 0H60V20H40V40H60V60H0Z'
    expect(topOf(one({ is: 'outline', at: [0, 0, 0], path: notched, height: 2 }))).toBeCloseTo(60 * 60 - 20 * 20, 6)
  })

  it.each(Array.from({ length: 30 }, (_, seed) => seed))('is as large as it is drawn, for a row of columns of many heights (%i)', (seed) => {
    const up = Array.from({ length: 12 }, (_, i) => 6 + ((i * i * 7 + seed * (i + 3) * 5) % 6))
    const down = up.map((_, i) => (i * 5 + seed * (i + 1) * 3) % 5)
    const path = `M0 ${down[0]}${up.map((y, i) => `L${i} ${y}L${i + 1} ${y}`).join('')}${down.map((y, i) => `L${i + 1} ${y}L${i} ${y}`).reverse().join('')}Z`
    const area = up.reduce((sum, y, i) => sum + y - down[i], 0)
    expect(topOf(one({ is: 'outline', at: [0, 0, 0], path, height: 2 }))).toBeCloseTo(area, 6)
  })
})

describe('an outline with a hole that touches its edge', () => {
  const outline = (path: string): SolidArrays => one({ is: 'outline', at: [0, 0, 0], path, height: 2 })

  it('is the shape with a dent: as many triangles, and no wall across the door', () => {
    const door = outline('M0 0H80V60H0ZM30 60V20H50V60Z')
    expect(door.triangles).toBe(outline('M0 0H80V60H50V20H30V60H0Z').triangles)
    expect(door.triangles).toBeLessThan(outline('M0 0H80V60H0ZM30 50V20H50V50Z').triangles)
  })
})

describe('the steps that building draws', () => {
  /** A plate with holes in rows. */
  const grille = (holes: number): string => `M0 0h99v99H0Z${Array.from({ length: holes }, (_, i) => `M${1 + (i % 22) * 4} ${1 + Math.floor(i / 22) * 4}h1v1z`).join('')}`
  const plate = (holes: number) => partsOf({ superglass: 'shape/1', parts: [{ is: 'outline', at: [0, 0, 0], path: grille(holes), height: 2 }] })

  it('are one for a triangle where nothing is cut, and more than the square of its points for an outline with holes', () => {
    expect(buildSolid(partsOf({ superglass: 'shape/1', parts: [{ is: 'sphere', at: [0, 0, 0], size: [4] }] })).steps).toBe(720)
    expect(buildSolid(plate(200)).steps).toBeGreaterThan(3.5 * buildSolid(plate(100)).steps)
  })

  it('end it where no more are left, and what was given up is built whole the next time', () => {
    const parts = plate(150)
    const { steps } = buildSolid(parts)
    expect(buildSolid(parts, steps)).toBeNull()
    expect(solidOf(parts, { left: steps })).toBeNull()
    const work = { left: steps + 1 }
    expect(solidOf(parts, work)?.ok).toBe(true)
    expect(work.left).toBe(1)
    // Remembered now, and judged alike.
    expect(solidOf(parts, { left: steps })).toBeNull()
  })
})

describe('parts built into one solid', () => {
  it.each([
    ['a box', { is: 'box', at: [0, 0, 0], size: [4, 6, 8] }, 12],
    ['a cylinder of 24 sides', { is: 'cylinder', at: [0, 0, 0], size: [4, 6] }, 96],
    ['a cone', { is: 'cone', at: [0, 0, 0], size: [4, 6] }, 48],
    ['a sphere', { is: 'sphere', at: [0, 0, 0], size: [4] }, 720],
    ['a rod of 12 sides', { is: 'rod', from: [0, 0, 0], to: [3, 4, 0], width: 2 }, 48],
    ['a square outline', { is: 'outline', at: [0, 0, 0], path: 'M 0 0 L 4 0 L 4 4 L 0 4 Z', height: 2 }, 12],
    ['a square outline with a square hole', { is: 'outline', at: [0, 0, 0], path: 'M 0 0 L 9 0 L 9 9 L 0 9 Z M 3 3 L 3 6 L 6 6 L 6 3 Z', height: 2 }, 32],
  ])('makes %s of its triangles', (_name, part, triangles) => {
    expect(one(part).triangles).toBe(triangles)
  })

  it('builds the lego person: 324 triangles, standing 82.7 wide, 101 tall and 30 deep', () => {
    const lego = solid(LEGO_PERSON)
    expect(lego.triangles).toBe(324)
    expect([lego.width, lego.height, lego.depth].map(rounded)).toEqual([82.7, 101, 30])
  })

  it('builds the bicycle: 1,244 triangles (a wheel is a ring of 38 sides), 164 wide, 89.9 tall and 28 deep', () => {
    const bicycle = solid(BICYCLE)
    expect(bicycle.triangles).toBe(1244)
    expect([bicycle.width, bicycle.height, bicycle.depth].map(rounded)).toEqual([164, 89.9, 28])
  })

  it('stands the solid in the middle of its box, its lowest point at 0', () => {
    const { positions, width, height, depth } = one({ is: 'box', at: [50, 70, -20], size: [4, 6, 8] })
    const along = (axis: number) => Array.from(positions).filter((_, i) => i % 3 === axis)
    expect([Math.min(...along(0)), Math.max(...along(0))]).toEqual([-width / 2, width / 2])
    expect([Math.min(...along(1)), Math.max(...along(1))]).toEqual([0, height])
    expect([Math.min(...along(2)), Math.max(...along(2))]).toEqual([-depth / 2, depth / 2])
  })

  it('turns every triangle to face out of the solid: a one-sided material shows no hole', () => {
    for (const figure of [LEGO_PERSON, BICYCLE]) {
      const { positions, normals } = solid(figure)
      for (let at = 0; at < positions.length; at += 9) {
        const [a, b, c] = [0, 3, 6].map((corner) => [positions[at + corner], positions[at + corner + 1], positions[at + corner + 2]])
        const face = [
          (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
          (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
          (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
        ]
        expect(face[0] * normals[at] + face[1] * normals[at + 1] + face[2] * normals[at + 2]).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('stands an outline turned a quarter about x upright, facing the reader: a wheel is as tall as it is wide', () => {
    const wheel = one(BICYCLE.parts[0])
    expect([wheel.width, wheel.height, wheel.depth].map(rounded)).toEqual([64, 63.8, 5])
  })

  it('cuts a hole where a sub-path lies inside another: nothing of a wheel is at its middle', () => {
    const { positions, height } = one(BICYCLE.parts[0])
    const fromMiddle = Array.from({ length: positions.length / 3 }, (_, i) => Math.hypot(positions[i * 3], positions[i * 3 + 1] - height / 2))
    expect(Math.min(...fromMiddle)).toBeGreaterThan(25.9)
  })

  it('stops at 100,000 triangles with a sentence, whatever the parts', () => {
    const ball = { is: 'sphere', at: [0, 0, 0], size: [4] }
    const built = buildSolid(partsOf({ superglass: 'shape/1', parts: Array.from({ length: 140 }, () => ball) }))
    expect(MAX_TRIANGLES).toBe(100_000)
    expect(built).toMatchObject({ ok: false, problem: 'These parts make more than 100,000 triangles. Use fewer or simpler parts.' })
  })

  it('builds the same parts once, however often they are read', () => {
    expect(solidOf(partsOf(LEGO_PERSON))).toBe(solidOf(partsOf(LEGO_PERSON)))
  })
})

describe('the fit and the base', () => {
  it('makes a figure nobody gave a size the size of a shape, by one number of scale', () => {
    expect(rounded(fit(solid(LEGO_PERSON)) * 100)).toBe(145.2)
    expect(rounded(fit(solid(BICYCLE)) * 100)).toBe(73.2)
  })

  it('gives the lego person a base of 120 by 147 that is 147 tall: as deep as the figure is tall', () => {
    expect(baseOf(solid(LEGO_PERSON))).toEqual({ width: 120, depth: 147, height: 147 })
  })

  it('gives the bicycle a base of 120 by 66', () => {
    expect(baseOf(solid(BICYCLE))).toEqual({ width: 120, depth: 66, height: 66 })
  })

  it('keeps a deep solid as deep as it is', () => {
    expect(baseOf(one({ is: 'box', at: [0, 0, 0], size: [100, 10, 50] }))).toEqual({ width: 120, depth: 60, height: 12 })
  })

  it('fits a solid inside a box that was sent, evenly, and answers the base of that', () => {
    const lego = solid(LEGO_PERSON)
    expect(baseOf(lego, { width: 60, depth: 60, height: 60 })).toEqual({ width: 49, depth: 60, height: 60 })
    expect(baseOf(lego, { width: 60 })).toEqual({ width: 60, depth: 73, height: 73 })
  })

  it('draws a solid on its own base at the scale the base was made for', () => {
    for (const figure of [LEGO_PERSON, BICYCLE]) {
      const built = solid(figure)
      expect(fit(built, baseOf(built)) / fit(built)).toBeCloseTo(1, 2)
    }
  })

  it('lays the front picture on its own base at the solid\'s scale', () => {
    const lego = solid(LEGO_PERSON)
    expect(frontFit(lego, baseOf(lego))).toBe(fit(lego, baseOf(lego)))
  })

  it('lays the front picture whole on a base that is shallower than the figure is tall', () => {
    const lego = solid(LEGO_PERSON)
    const shallow = { width: 120, depth: 73.5, height: 147 }
    expect(lego.height * fit(lego, shallow)).toBeGreaterThan(shallow.depth)
    expect(lego.height * frontFit(lego, shallow)).toBeCloseTo(shallow.depth, 6)
    expect(lego.width * frontFit(lego, shallow)).toBeLessThan(shallow.width)
  })
})

describe('sized by its handles', () => {
  const lego = { kind: 'art' as const, parts: partsOf(LEGO_PERSON), size: { width: 120, depth: 147, height: 147 } }

  it('keeps the proportions of a figure: the height follows the footprint', () => {
    expect(sizedByHandles(lego, { width: 240, depth: 294 }, false, undefined)).toEqual({ width: 240, depth: 293, height: 293 })
    expect(sizedByHandles(lego, { width: 60, depth: 73.5 }, false, undefined)).toEqual({ width: 60, depth: 73, height: 73 })
  })

  it('takes the footprint as it is when the box is freed, and for every other shape', () => {
    expect(sizedByHandles(lego, { width: 240, depth: 147 }, true, undefined)).toEqual({ width: 240, depth: 147, height: 147 })
    expect(sizedByHandles({ kind: 'box', size: lego.size }, { width: 240, depth: 100 }, false, undefined)).toEqual({ width: 240, depth: 100 })
    expect(sizedByHandles({ kind: 'box', size: lego.size }, { width: 240, depth: 100 }, true, undefined)).toEqual({ width: 240, depth: 100 })
  })

  it('makes a figure whose freed base is shallower than it is tall as tall as the base is deep', () => {
    expect(sizedByHandles(lego, { width: 120, depth: 73.5 }, true, undefined)).toEqual({ width: 120, depth: 73.5, height: 73.5 })
  })
})

describe('colours', () => {
  const grey = { is: 'box', at: [0, 5, 0], size: [10, 10, 10] }
  const red = { is: 'box', at: [20, 5, 0], size: [10, 10, 10], colour: '#ff0000' }

  it('paints a part with no colour in the fill of its shape, and leaves the others their own', () => {
    const colours = paintedColours(solid({ superglass: 'shape/1', parts: [grey, red] }), '#102030')
    expect(Array.from(colours.slice(0, 3))).toEqual([0x10, 0x20, 0x30])
    expect(Array.from(colours.slice(-3))).toEqual([255, 0, 0])
  })

  it('needs no copy where every part has its colour', () => {
    const lego = solid(LEGO_PERSON)
    expect(paintedColours(lego, '#102030')).toBe(lego.colours)
  })
})

describe('the front picture', () => {
  const pixel = (picture: { width: number; data: Uint8ClampedArray }, x: number, y: number) =>
    Array.from(picture.data.slice((y * picture.width + x) * 4, (y * picture.width + x) * 4 + 4))

  it('is as the solid is seen from its front: 256 on its longer side, the other by its proportions', () => {
    const lego = frontPicture(solid(LEGO_PERSON), '#ffffff')
    expect([lego.width, lego.height]).toEqual([210, FRONT_PIXELS])
    const bicycle = frontPicture(solid(BICYCLE), '#ffffff')
    expect([bicycle.width, bicycle.height]).toEqual([FRONT_PIXELS, 140])
  })

  it('shows the head in its yellow at the top, the body in its red, the legs in their blue, and nothing beside the head', () => {
    const picture = frontPicture(solid(LEGO_PERSON), '#ffffff')
    const middle = Math.round(picture.width / 2)
    const [head, body, leg] = [pixel(picture, middle, 30), pixel(picture, middle, 125), pixel(picture, middle - 30, 225)]
    expect(head[0]).toBeGreaterThan(200)
    expect(head[2]).toBeLessThan(80)
    expect(body[0]).toBeGreaterThan(150)
    expect(body[1]).toBeLessThan(80)
    expect(leg[2]).toBeGreaterThan(leg[0] + 80)
    expect([head[3], body[3], leg[3]]).toEqual([255, 255, 255])
    expect(pixel(picture, 3, 3)[3]).toBe(0)
  })

  it('is see-through inside a wheel', () => {
    const picture = frontPicture(solid(BICYCLE), '#ffffff')
    // The back wheel's middle is 32 above the ground and 50 left of the middle; its hub is 8 across.
    const perUnit = FRONT_PIXELS / 164
    expect(pixel(picture, Math.round((82 - 50) * perUnit), Math.round((90 - 32 - 15) * perUnit))[3]).toBe(0)
  })

  it('is painted once for a solid whose parts all have their colour, whatever the fill', () => {
    const lego = solid(LEGO_PERSON)
    expect(frontPicture(lego, '#111111')).toBe(frontPicture(lego, '#eeeeee'))
  })

  it('follows the fill where a part has no colour', () => {
    const plain = one({ is: 'box', at: [0, 5, 0], size: [10, 10, 10] })
    const [dark, light] = [frontPicture(plain, '#202020'), frontPicture(plain, '#e0e0e0')]
    expect(pixel(light, 128, 128)[0]).toBeGreaterThan(pixel(dark, 128, 128)[0] + 100)
  })
})
