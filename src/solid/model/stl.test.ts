import { describe, expect, it } from 'vitest'
import { MODEL_LIMITS } from './limits'
import { readStl } from './stl'
import { LATTICE } from './stored'
import { ball, binaryStl, cube, watched } from './testing/figures'
import { lengthsMadeIn } from './testing/made'

/** The 84 bytes of a file that says it has this many triangles, and what follows them. */
function saying(count: number, then = 0): Blob {
  const bytes = new Uint8Array(84 + then)
  new DataView(bytes.buffer).setUint32(80, count, true)
  return new Blob([bytes])
}

const bytesOf = async (file: Blob): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await file.arrayBuffer())

describe('a binary STL is read', () => {
  it('a cube of twelve triangles stands with its longest side 1', async () => {
    const read = await readStl(binaryStl(cube(40)))
    expect(read).toMatchObject({ ok: true, model: { box: [1, 1, 1], had: 12 } })
    if (!read.ok) return
    expect(read.model.corners).toHaveLength(108)
    expect(new Set(read.model.corners)).toEqual(new Set([0, LATTICE]))
  })

  it('with Z up: its top is up, and the front of the bed faces the reader', async () => {
    // 4 wide, 2 from the front of the bed to its back, 1 tall. The corner named last is at the back, on top.
    const read = await readStl(binaryStl([0, 0, 0, 4, 0, 0, 0, 2, 1]))
    if (!read.ok) throw new Error(read.why)
    expect(read.model.box).toEqual([1, 0.5, 0.25])
    const quarter = Math.round(LATTICE / 4)
    expect(Array.from(read.model.corners)).toEqual([0, 0, 2 * quarter, LATTICE, 0, 2 * quarter, 0, quarter, 0])
  })

  it('by slices, twice: never more than 819,200 bytes are asked at once, and one array is made', async () => {
    const stl = binaryStl(ball(100, 201))
    const { file, asked } = watched(stl)
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readStl(file)
    })
    expect(read).toMatchObject({ ok: true, model: { had: 40_000 } })
    expect(asked[0]).toEqual([0, 84])
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBe(819_200)
    expect(asked.reduce((sum, [from, to]) => sum + to - from, 0)).toBe(84 + 2 * (stl.size - 84))
    expect(made).toEqual([9 * 40_000])
  })
})

describe('a file that is no model is refused', () => {
  it('134 bytes that say 30,000,000 triangles: cut short, with 84 bytes read and nothing made', async () => {
    const { file, asked } = watched(saying(30_000_000, 50))
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readStl(file)
    })
    expect(read).toEqual({ ok: false, why: 'cut-short' })
    expect(asked).toEqual([[0, 84]])
    expect(made).toEqual([])
  })

  it('more triangles than are read, in a file as long as they need: too many, with 84 bytes read and nothing made', async () => {
    const count = MODEL_LIMITS.trianglesRead + 1
    const { file, asked } = watched(saying(count), 84 + 50 * count)
    let read: unknown
    const made = await lengthsMadeIn(async () => {
      read = await readStl(file)
    })
    expect(read).toEqual({ ok: false, why: 'too-many', had: count })
    expect(asked).toEqual([[0, 84]])
    expect(made).toEqual([])
  })

  it('the bound of bytes is a binary STL of the bound of triangles', () => {
    expect(MODEL_LIMITS.bytesRead).toBe(84 + 50 * MODEL_LIMITS.trianglesRead)
  })

  it('a file cut short', async () => {
    const whole = await bytesOf(binaryStl(cube()))
    expect(await readStl(new Blob([whole.subarray(0, whole.length - 50)]))).toEqual({ ok: false, why: 'cut-short' })
  })

  it('no triangle', async () => {
    expect(await readStl(saying(0))).toEqual({ ok: false, why: 'empty' })
  })

  it('every corner in one point', async () => {
    expect(await readStl(binaryStl(new Array(900).fill(2.5)))).toEqual({ ok: false, why: 'empty' })
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('a corner at %d', async (corner) => {
    const corners = cube()
    corners[50] = corner
    expect(await readStl(binaryStl(corners))).toEqual({ ok: false, why: 'not-finite' })
  })

  it('fewer bytes than a binary STL begins with, which are no text either: no STL at all, by one look at them', async () => {
    const { file, asked } = watched(new Blob([new Uint8Array(83)]))
    expect(await readStl(file)).toEqual({ ok: false, why: 'not-binary-stl' })
    expect(asked).toEqual([[0, 84]])
  })
})
