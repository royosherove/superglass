import { describe, expect, it } from 'vitest'
import { parseArtwork } from './parse'
import type { Artwork } from './parse'
import { buildRelief } from './relief'
import type { ReliefLayer } from './relief'
import { middleOf, runAcross } from './run'
import type { Run } from './run'

/** A badge 80 by 50: a body that runs along a slanted line through three colours, and a dot that runs through two. */
const BADGE = [
  '<svg viewBox="0 0 80 50"><defs>',
  '<linearGradient id="a" gradientUnits="userSpaceOnUse" x1="12" y1="6" x2="68" y2="44">',
  '<stop offset="0" stop-color="#1f3a5f"/><stop offset="0.35" stop-color="#d98e04"/><stop offset="1" stop-color="#3fae7a"/>',
  '</linearGradient>',
  '<linearGradient id="b" gradientUnits="userSpaceOnUse" x1="30" y1="25" x2="50" y2="25">',
  '<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#7a1fa2"/>',
  '</linearGradient></defs>',
  '<rect x="4" y="3" width="72" height="44" data-role="body" fill="url(#a)"/><circle cx="40" cy="25" r="10" fill="url(#b)"/></svg>',
].join('')
/** The same badge in the middle colours of its two runs, with no gradient. */
const PLAIN = '<svg viewBox="0 0 80 50"><rect x="4" y="3" width="72" height="44" data-role="body" fill="#a79a45"/><circle cx="40" cy="25" r="10" fill="#bd8fd1"/></svg>'

function art(svg: string): Artwork {
  const { artwork } = parseArtwork(svg)
  if (!artwork) throw new Error('not artwork')
  return artwork
}

/** The run of an element of the badge as the reader kept it. */
function kept(picture: Artwork, at: number): Run {
  const run = picture.elements[at].run
  if (!run) throw new Error('the reader kept no run')
  return run
}

function ends(layer: ReliefLayer): number[] {
  if (layer.run?.kind !== 'linear') throw new Error('the layer has no run along a line')
  return [layer.run.x1, layer.run.y1, layer.run.x2, layer.run.y2]
}

describe('the run of a layer of the relief', () => {
  const badge = art(BADGE)

  it('stands at the size of the shape: scaled with the picture and centred as its points are', () => {
    const [body, dot] = buildRelief(badge, { width: 160, depth: 100, height: 20 }).layers
    // Twice the picture: each end is twice as far from the middle of the picture (40, 25).
    expect(ends(body)).toEqual([-56, -38, 56, 38])
    expect(ends(dot)).toEqual([-20, 0, 20, 0])
    expect(body.run?.stops).toEqual(kept(badge, 0).stops)
  })

  it('keeps the scale of the picture in a shape that leaves room at two sides', () => {
    // 240 wide would be three times the picture; 50 deep lets it be once: room is left to the left and right.
    const [body] = buildRelief(badge, { width: 240, depth: 50, height: 20 }).layers
    expect(ends(body)).toEqual([-28, -19, 28, 19])
  })

  it('is not rounded a second time', () => {
    const [body] = buildRelief(badge, { width: 83, depth: 83, height: 20 }).layers
    // 83 / 80 of the picture: an end falls on -19.7125, which a kept run would hold as -19.713.
    const scale = 83 / 80
    expect(ends(body)).toEqual([-28 * scale, -19 * scale, 28 * scale, 19 * scale])
    expect(ends(body)[1]).toBeCloseTo(-19.7125, 10)
  })

  it('is on no layer of a picture with no gradient: the layer has no such key', () => {
    for (const layer of buildRelief(art(PLAIN), { width: 160, depth: 100, height: 20 }).layers) expect('run' in layer).toBe(false)
  })

  it('goes from a body that another colour is painted on, and stands again in the middle colour of the run', () => {
    const size = { width: 80, depth: 50, height: 20 }
    const middle = middleOf(kept(badge, 0))
    expect(badge.bodyFill).toBe(middle)
    const [recoloured, dot] = buildRelief(badge, size, '#c2185b').layers
    expect('run' in recoloured).toBe(false)
    expect(recoloured.color).toBe('#c2185b')
    // The dot is no body: it keeps its own colour and its run.
    expect(ends(dot)).toEqual([-10, 0, 10, 0])
    const [again] = buildRelief(badge, size, middle.toUpperCase()).layers
    expect(ends(again)).toEqual([-28, -19, 28, 19])
  })

  it('is on no layer whose element says another colour than the middle of its run', () => {
    const inked: Artwork = { ...badge, elements: badge.elements.map((e) => (e.role === 'body' ? e : { ...e, fill: '#101010' })) }
    const [body, dot] = buildRelief(inked, { width: 80, depth: 50, height: 20 }).layers
    expect(body.run).toBeDefined()
    expect('run' in dot).toBe(false)
  })

  it('is on no layer for a run outward from a circle', () => {
    const round: Artwork = {
      ...badge,
      elements: badge.elements.map((e) => ({ ...e, run: { kind: 'radial' as const, cx: 40, cy: 25, r: 30, stops: kept(badge, 0).stops } })),
    }
    for (const layer of buildRelief(round, { width: 80, depth: 50, height: 20 }).layers) expect('run' in layer).toBe(false)
  })
})

describe('a run along a line, as a painter of triangles cuts it', () => {
  const slanted: Run = { kind: 'linear', x1: 2, y1: 1, x2: 10, y2: 7, stops: [{ offset: 0.2504, color: '#102030' }, { offset: 0.1, color: '#405060' }, { offset: 0.9, color: '#708090' }] }

  it('says how far along the run a point lies, before its start and past its end too', () => {
    const across = runAcross(slanted)
    expect(across?.along(2, 1)).toBe(0)
    expect(across?.along(10, 7)).toBe(1)
    expect(across?.along(6, 4)).toBe(0.5)
    expect(across?.along(-6, -5)).toBe(-1)
    expect(across?.along(18, 13)).toBe(2)
    // A point beside the line lies as far along as the point of the line that is nearest to it.
    expect(across?.along(6 - 3, 4 + 4)).toBeCloseTo(0.5, 12)
  })

  it('gives the places of the stops as they are kept: to three decimals, none before the one in front of it', () => {
    expect(runAcross(slanted)?.stops).toEqual([0.25, 0.25, 0.9])
  })

  it('is nothing for a line of no length, for numbers that are none and for a run outward from a circle', () => {
    expect(runAcross({ ...slanted, x2: 2, y2: 1 })).toBeNull()
    expect(runAcross({ ...slanted, x2: Number.NaN })).toBeNull()
    expect(runAcross({ ...slanted, x1: Number.POSITIVE_INFINITY })).toBeNull()
    expect(runAcross({ kind: 'radial', cx: 0, cy: 0, r: 5, stops: slanted.stops })).toBeNull()
  })
})
