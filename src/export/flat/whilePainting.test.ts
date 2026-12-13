import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildSolid } from '../../solid/build'
import { buildPptx } from '../pptx'
import { shapesOfSvg } from '../svg'
import { encodePng } from './artRaster'
import { figure, figuresOnLayers, shapeOf } from './figures.testkit'
import { solidMark, solidPicture, solidPictures } from './solid'

vi.mock('./artRaster', async (original) => {
  const real = await original<typeof import('./artRaster')>()
  return { ...real, encodePng: vi.fn(real.encodePng) }
})
// The real builder, with its calls counted.
vi.mock('../../solid/build', { spy: true })

/** How many PNGs were written, and how many solids were built. */
const written = (): number => vi.mocked(encodePng).mock.calls.length
const built = (): number => vi.mocked(buildSolid).mock.calls.length

/** The key of the picture of a figure that no other row has painted. */
const keyOf = (at: number): string => (solidMark(shapeOf('one', 'l', figure(at))) as { href: string }).href

/** A figure with one part in the shape's own fill: its picture is painted anew for every fill, with as many askings. */
const IN_ITS_FILL = {
  superglass: 'shape/1',
  parts: [
    { is: 'box', at: [0, 10, 0], size: [20, 20, 20] },
    { is: 'cylinder', at: [0, 30, 0], size: [8, 20], colour: '#f5c518' },
  ],
}
const keyInFill = (fill: string): string => {
  const shape = shapeOf('one', 'l', IN_ITS_FILL)
  return (solidMark({ ...shape, style: { ...shape.style, fill } }) as { href: string }).href
}

const stop = new Error('stop')

describe('solidPicture, asked while it paints the picture of a shape made of parts', () => {
  beforeEach(() => {
    vi.mocked(encodePng).mockClear()
    vi.mocked(buildSolid).mockClear()
  })

  it('asks before the solid is built, while its front is painted, and for the last time before the PNG is written', async () => {
    // More figures than are remembered by their text have been built since this one: the painter builds it anew.
    const key = keyOf(600)
    for (let at = 601; at < 700; at++) keyOf(at)
    vi.mocked(buildSolid).mockClear()
    const seen: Array<{ built: number; written: number }> = []
    expect(await solidPicture(key, () => seen.push({ built: built(), written: written() }))).toContain('data:image/png;base64,')
    expect(seen.length).toBeGreaterThan(2)
    expect(seen[0]).toEqual({ built: 0, written: 0 })
    expect(seen.at(-1)).toEqual({ built: 1, written: 0 })
    expect(written()).toBe(1)
  })

  it('asks nothing for an address that is no key of a shape made of parts', async () => {
    const asked = vi.fn()
    expect(await solidPicture('data:image/png;base64,AAAA', asked)).toBeNull()
    expect(asked).not.toHaveBeenCalled()
  })

  it.each([
    ['first', '#222221'],
    ['middle', '#222222'],
    ['last', '#222223'],
  ] as const)('ends with what the function throws at its %s asking, and writes no PNG', async (when, fill) => {
    let all = 0
    await solidPicture(keyInFill(fill.replace('#2', '#3')), () => {
      all++
    })
    expect(all).toBeGreaterThan(2)
    vi.mocked(encodePng).mockClear()
    const stopsAt = { first: 1, middle: Math.ceil(all / 2), last: all }[when]
    let asked = 0
    await expect(
      solidPicture(keyInFill(fill), () => {
        if (++asked === stopsAt) throw stop
      }),
    ).rejects.toBe(stop)
    expect(asked).toBe(stopsAt)
    expect(written()).toBe(0)
  })
})

describe('the painter of an SVG and of a deck, asked while it paints', () => {
  it('asks for every picture of an SVG, and ends with what the function throws', async () => {
    const doc = figuresOnLayers()
    const shapes = shapesOfSvg(doc)
    const asked = vi.fn()
    expect((await solidPictures(doc, shapes, asked)).size).toBe(3)
    // Each picture asks at the least before it is painted and before its PNG is written.
    expect(asked.mock.calls.length).toBeGreaterThanOrEqual(3 * 2)
    await expect(
      solidPictures(doc, shapes, () => {
        throw stop
      }),
    ).rejects.toBe(stop)
  })

  it('asks for every picture of a deck, and ends with what the function throws', async () => {
    const doc = figuresOnLayers()
    const asked = vi.fn()
    await buildPptx(doc, { whilePainting: asked })
    expect(asked.mock.calls.length).toBeGreaterThanOrEqual(4 * 2)
    await expect(
      buildPptx(doc, {
        whilePainting: () => {
          throw stop
        },
      }),
    ).rejects.toBe(stop)
  })
})
