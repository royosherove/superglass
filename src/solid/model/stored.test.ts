import { describe, expect, it, vi } from 'vitest'
import { MODEL_LIMITS } from './limits'
import { standOf } from './stand'
import type { Triple } from './stand'
import { bodyOfStored, headOfStored, LATTICE, packedColour, trianglesOfStored, writeStored } from './stored'
import { lengthsMadeIn } from './testing/made'

/** Corners that fill a box 3 wide, 2 tall and 1 deep: the same numbers at every run. */
function cornersInABox(triangles: number): Float64Array {
  const corners = new Float64Array(9 * triangles)
  let seed = 7
  const next = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647
  for (let at = 0; at < corners.length; at += 3) corners.set([3 * next(), 2 * next(), next()], at)
  // Two corners that reach every side of the box.
  corners.set([0, 0, 0, 3, 2, 1], 0)
  return corners
}

const LOW: Triple = [0, 0, 0]
const HIGH: Triple = [3, 2, 1]

function written(corners: Float64Array, had = corners.length / 9, colours?: Uint16Array): Uint8Array {
  const stand = standOf(LOW, HIGH, 'y')!
  const laid = new Uint16Array(corners.length)
  for (let at = 0; at < corners.length; at += 3) stand.lay(corners[at], corners[at + 1], corners[at + 2], laid, at)
  return writeStored({ corners: laid, box: stand.box, had, ...(colours && { colours }) })
}

/** A good form of one triangle, to spoil. */
const oneTriangle = (): Uint8Array => written(Float64Array.of(0, 0, 0, 3, 0, 0, 0, 2, 1))

/** The same triangle painted: red at its most, no green, blue at its most, as 5, 6 and 5 bits. */
function paintedTriangle(): Uint8Array {
  const plain = oneTriangle()
  const painted = new Uint8Array(plain.byteLength + 2)
  painted.set(plain)
  painted[5] = 1
  new DataView(painted.buffer).setUint16(plain.byteLength, 0b11111_000000_11111, true)
  return painted
}

describe('the stored form of a model', () => {
  it('gives every corner back within one step of the lattice', () => {
    const corners = cornersInABox(200)
    const body = bodyOfStored(written(corners))!
    expect(body.triangles).toBe(200)
    expect([body.width, body.height, body.depth]).toEqual([1, Math.fround(2 / 3), Math.fround(1 / 3)])
    let worst = 0
    for (let at = 0; at < corners.length; at += 3) {
      worst = Math.max(worst, Math.abs(body.positions[at] - (corners[at] / 3 - 0.5)))
      worst = Math.max(worst, Math.abs(body.positions[at + 1] - corners[at + 1] / 3))
      worst = Math.max(worst, Math.abs(body.positions[at + 2] - (corners[at + 2] / 3 - 1 / 6)))
    }
    expect(worst).toBeLessThan(1 / LATTICE)
  })

  it('is exactly 32 bytes and 18 a triangle, and says what the file had', () => {
    const bytes = written(cornersInABox(200), 5000)
    expect(bytes.byteLength).toBe(32 + 18 * 200)
    expect(headOfStored(bytes)).toMatchObject({ triangles: 200, had: 5000, plain: true })
  })

  it('reads a plain model as corners that all take the fill of their shape', () => {
    const body = bodyOfStored(written(cornersInABox(4)))!
    expect(body.plain).toBe(true)
    expect(body.unpainted).toEqual([[0, 12]])
    expect(body.colours).toHaveLength(36)
  })

  it('gives each triangle one normal of length 1, the same at its three corners', () => {
    const body = bodyOfStored(oneTriangle())!
    const normal = Array.from(body.normals.subarray(0, 3))
    expect(Math.hypot(...normal)).toBeCloseTo(1, 6)
    expect(Array.from(body.normals.subarray(3, 6))).toEqual(normal)
    expect(Array.from(body.normals.subarray(6, 9))).toEqual(normal)
  })

  it('gives a triangle with no area a normal that is a number', () => {
    const body = bodyOfStored(written(Float64Array.of(0, 0, 0, 3, 2, 1, 3, 2, 1)))!
    expect(Array.from(body.normals.subarray(0, 3))).toEqual([0, 1, 0])
  })

  it('reads the colour of a painted triangle at its three corners', () => {
    const body = bodyOfStored(paintedTriangle())!
    expect(body.plain).toBe(false)
    expect(body.unpainted).toEqual([])
    expect(Array.from(body.colours)).toEqual([255, 0, 255, 255, 0, 255, 255, 0, 255])
  })

  it('lays the colours number by number: nothing is copied a triangle on the thread of the page', () => {
    const painted = paintedTriangle()
    const copies = vi.spyOn(Uint8Array.prototype, 'set')
    try {
      bodyOfStored(painted)
      expect(copies).not.toHaveBeenCalled()
    } finally {
      copies.mockRestore()
    }
  })

  it('lays a corner that a form puts outside its box on the side of the box', () => {
    const bytes = oneTriangle()
    // The box is a third deep: a corner at the far end of the lattice is brought back to its front.
    new DataView(bytes.buffer).setUint16(32 + 2 * 2, LATTICE, true)
    const body = bodyOfStored(bytes)!
    expect(body.positions[2]).toBeCloseTo(body.depth / 2, 6)
  })

  it('reads a count of the file that is under the count kept as the count kept', () => {
    const bytes = oneTriangle()
    new DataView(bytes.buffer).setUint32(24, 0, true)
    expect(bodyOfStored(bytes)!.had).toBe(1)
  })
})

describe('a model with colours of its own is written painted', () => {
  /** Red, green and blue of 500 triangles, each from 0 to 255: every step of each among them. */
  const shades = Array.from({ length: 500 }, (_, triangle) => [(37 * triangle) % 256, (91 * triangle) % 256, (13 * triangle) % 256])
  const painted = (): Uint8Array => written(cornersInABox(500), 500, Uint16Array.from(shades, ([red, green, blue]) => packedColour(red, green, blue)))

  it('two bytes more a triangle, after the corners, and the same corners as the plain form', () => {
    const [stored, plain] = [painted(), written(cornersInABox(500))]
    expect(stored.byteLength).toBe(32 + 20 * 500)
    expect(stored[5]).toBe(1)
    expect(stored.subarray(6, plain.byteLength)).toEqual(plain.subarray(6))
  })

  it('and read back every triangle has its colour within 5, 6 and 5 bits, at each of its corners', () => {
    const body = bodyOfStored(painted())!
    expect(body).toMatchObject({ triangles: 500, plain: false, unpainted: [] })
    const worst = [0, 0, 0]
    shades.forEach((shade, triangle) => {
      for (let corner = 0; corner < 3; corner++) shade.forEach((wanted, part) => (worst[part] = Math.max(worst[part], Math.abs(body.colours[9 * triangle + 3 * corner + part] - wanted))))
    })
    // Half a step of the 31 of red and of blue is 4.1 of 255; half a step of the 63 of green is 2.
    expect(worst).toEqual([4, 2, 4])
  })

  it('white, black and the three colours at their most come back as they were', () => {
    const kept = [
      [255, 255, 255],
      [0, 0, 0],
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
    ]
    const body = bodyOfStored(written(cornersInABox(5), 5, Uint16Array.from(kept, ([red, green, blue]) => packedColour(red, green, blue))))!
    expect(kept.map((_, triangle) => Array.from(body.colours.subarray(9 * triangle, 9 * triangle + 3)))).toEqual(kept)
  })
})

describe('bytes that are no form are refused before anything is made of them', () => {
  const spoiled = (spoil: (view: DataView, bytes: Uint8Array) => Uint8Array | void): Uint8Array => {
    const bytes = oneTriangle()
    return spoil(new DataView(bytes.buffer), bytes) ?? bytes
  }
  const cases: Array<[string, Uint8Array]> = [
    ['fewer than 32 bytes', oneTriangle().subarray(0, 31)],
    ['another mark', spoiled((view) => view.setUint8(0, 0x42))],
    ['another version', spoiled((view) => view.setUint8(4, 2))],
    ['a count of 0', spoiled((view) => view.setUint32(8, 0, true))],
    [
      'a count over the bound, with the length it asks for',
      spoiled((_, good) => {
        const bytes = new Uint8Array(32 + 18 * (MODEL_LIMITS.trianglesKept + 1))
        bytes.set(good.subarray(0, 32))
        new DataView(bytes.buffer).setUint32(8, MODEL_LIMITS.trianglesKept + 1, true)
        return bytes
      }),
    ],
    ['a count that its length does not bear out', spoiled((view) => view.setUint32(8, 30_000_000, true))],
    ['one byte too few', oneTriangle().subarray(0, 49)],
    ['one byte too many', spoiled((_, bytes) => Uint8Array.of(...bytes, 0))],
    ['the length of a plain form under the flag of a painted one', spoiled((view) => view.setUint8(5, 1))],
    ['a side that is not a number', spoiled((view) => view.setFloat32(12, Number.NaN, true))],
    ['a side without end', spoiled((view) => view.setFloat32(16, Number.POSITIVE_INFINITY, true))],
    ['a side of 0', spoiled((view) => view.setFloat32(20, 0, true))],
    ['a side under 0', spoiled((view) => view.setFloat32(20, -0.5, true))],
    ['a side over 1', spoiled((view) => view.setFloat32(12, 1.5, true))],
    ['a side under a thousandth of the longest', spoiled((view) => view.setFloat32(20, 0.0005, true))],
    ['no side that is 1', spoiled((view) => view.setFloat32(12, 0.75, true))],
    [
      'sides of 1, 1e-38 and 1e-38',
      spoiled((view) => {
        view.setFloat32(16, 1e-38, true)
        view.setFloat32(20, 1e-38, true)
      }),
    ],
  ]

  it.each(cases)('%s', async (_, bytes) => {
    let body: unknown
    const made = await lengthsMadeIn(() => {
      body = bodyOfStored(bytes)
    })
    expect(body).toBeNull()
    expect(made).toEqual([])
  })

  it('and a good form makes its three arrays', async () => {
    const bytes = oneTriangle()
    expect(await lengthsMadeIn(() => bodyOfStored(bytes))).toEqual([9, 9, 9])
  })
})

describe('the most triangles a form of a length can hold', () => {
  it.each([
    [32 + 18, 1],
    [32 + 20, 1],
    [32 + 40, 2],
    [32 + 180, 10],
    [32 + 18 * MODEL_LIMITS.trianglesKept, MODEL_LIMITS.trianglesKept],
    [MODEL_LIMITS.bytesStored, MODEL_LIMITS.trianglesKept],
  ])('%i bytes hold %i', (bytes, triangles) => {
    expect(trianglesOfStored(bytes)).toBe(triangles)
  })

  it.each([0, 31, 32, 33, 32 + 19, 32 + 18 * (MODEL_LIMITS.trianglesKept + 1), MODEL_LIMITS.bytesStored + 20, Number.NaN])('no form is %d bytes long', (bytes) => {
    expect(trianglesOfStored(bytes)).toBeNull()
  })
})
