import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { BICYCLE, LEGO_PERSON } from '../solid/testing/figures'
import { partsOf } from '../solid/testing/partsOf'
import { builtParts, sentParts, standOnBase, takeParts } from './sentParts'

const refusalOf = (value: unknown, beside = {}, shapes?: Parameters<typeof sentParts>[2]): string => {
  const sent = sentParts(value, beside, shapes)
  return sent.ok ? '' : sent.refusal
}

describe('parts sent with an operation', () => {
  it('takes the lego person and the bicycle as they were written, and answers them as the app keeps them', () => {
    for (const figure of [LEGO_PERSON, BICYCLE]) {
      const sent = sentParts(figure)
      expect(sent.ok && sent.parts).toEqual(partsOf(figure))
    }
  })

  it('refuses wrong parts in one answer that says every thing that is wrong and shows the form', () => {
    const wrong = { superglass: 'shape/1', parts: [{ is: 'cylinder', at: [0, 0, 0], size: [1, 2, 3] }, { is: 'box', at: [0, 0, 0], size: [4, 4, 4], colour: 'red' }] }
    expect(refusalOf(wrong)).toBe(
      '"parts" cannot be used: part 1: a cylinder\'s size is [across, height]. part 2: "colour" is "#rrggbb", as "#d01c1f". ' +
        'A part is { "is": "box" | "cylinder" | "cone" | "sphere" | "rod" | "outline", "at": [x, y, z], "size": [ … ], "colour": "#rrggbb" }; docs/api.md shows a whole figure.',
    )
  })

  it('refuses parts that make too many triangles with the builder\'s sentence', () => {
    const ball = { is: 'sphere', at: [0, 0, 0], size: [4] }
    expect(refusalOf({ superglass: 'shape/1', parts: Array.from({ length: 140 }, () => ball) })).toBe(
      '"parts" cannot be used: These parts make more than 100,000 triangles. Use fewer or simpler parts.',
    )
  })

  it.each([
    ['a kind', { kind: 'box' }, '"parts" makes a shape of your own that stands in 3D (kind "art"), so it cannot also be a box: leave "kind" out.'],
    ['a zone', { concept: 'boundary' }, '"boundary" is a zone, which holds shapes: a figure of parts is none. Leave "parts" or "concept" out.'],
    ['a drawing', { artSvg: '<svg/>' }, 'A shape has "parts" (it stands in 3D) or "artSvg" (a flat drawing), not both: leave one out.'],
    ['a picture', { image: 'data:image/png;base64,AAAA' }, 'A shape has "parts" or an "image", not both: leave one out.'],
  ])('refuses %s beside parts, by name', (_what, beside, sentence) => {
    expect(refusalOf(LEGO_PERSON, beside)).toBe(sentence)
  })

  it.each([
    ['several shapes', [{ id: 'n1', kind: 'art' }, { id: 'n2', kind: 'art' }], '"parts" belongs to one shape, and this operation names 2: change it one shape at a time.'],
    ['a shape of another kind', [{ id: 'n1', kind: 'box' }], '"parts" changes the figure of a shape of your own (kind "art"), and n1 is a box. For a new figure: addShape with "parts".'],
    ['a shape that is a concept', [{ id: 'n1', kind: 'art', concept: 'ci' }], '"parts" changes the figure of a shape of your own, and n1 is the concept "ci", which the shape theme draws. To give it a body of its own and keep what it is, send "parts" and "concept" together.'],
  ] as const)('refuses new parts for %s', (_what, shapes, sentence) => {
    expect(refusalOf(LEGO_PERSON, {}, shapes)).toBe(sentence)
  })

  it('takes new parts for one shape that is a picture or a figure of its own', () => {
    expect(sentParts(BICYCLE, {}, [{ id: 'n1', kind: 'art' }]).ok).toBe(true)
  })

  it('lets the kind "art" stand beside parts: it is what they make', () => {
    expect(sentParts(LEGO_PERSON, { kind: 'art' }).ok).toBe(true)
  })
})

describe('a shape that is given new parts', () => {
  const ARTWORK = '<svg viewBox="0 0 40 40"><rect x="4" y="4" width="32" height="32" fill="#336699"/></svg>'

  it('has them as its body: the picture it had is not kept beside them', () => {
    const node = createNode({ layerId: 'l', artSvg: ARTWORK })
    takeParts(node, partsOf(LEGO_PERSON))
    expect(node.parts).toEqual(partsOf(LEGO_PERSON))
    expect(node).not.toHaveProperty('artSvg')
  })

  it('stands on its base again: the new figure is fitted into the size the shape has, evenly', () => {
    const node = createNode({ layerId: 'l', parts: partsOf(LEGO_PERSON) })
    takeParts(node, partsOf(BICYCLE))
    standOnBase(node)
    expect(node.size).toEqual({ width: 120, depth: 66, height: 66 })
    node.size = { width: 300, depth: 300, height: 40 }
    standOnBase(node)
    expect(node.size).toEqual({ width: 73, depth: 40, height: 40 })
  })

  it('leaves the size of a shape that is no figure alone', () => {
    const box = createNode({ layerId: 'l', kind: 'box' })
    const size = { ...box.size }
    standOnBase(box)
    expect(box.size).toEqual(size)
  })
})

describe('what was built, said once', () => {
  const made = (figure: unknown, size?: { width: number; depth: number; height: number }) =>
    createNode({ layerId: 'l', parts: partsOf(figure), size })

  it('says the parts, the triangles, how large the figure stands, and how to look at it', () => {
    expect(builtParts(made(LEGO_PERSON))?.note).toBe(
      '"Lego person": 6 parts, 324 triangles, 120 wide, 147 tall and 44 deep. To see it standing: screenshot_diagram in "3d".',
    )
    expect(builtParts(made(BICYCLE))?.note).toBe(
      '"Bicycle": 14 parts, 1,244 triangles, 120 wide, 66 tall and 20 deep. To see it standing: screenshot_diagram in "3d".',
    )
  })

  it('measures the figure as it stands in the size that was asked for', () => {
    const small = builtParts(made(LEGO_PERSON, { width: 60, depth: 60, height: 60 }))
    expect(small?.note).toContain('49 wide, 60 tall and 18 deep')
    expect(small?.size).toEqual({ width: 49, depth: 60, height: 60 })
  })

  it('says nothing of a shape that has no parts', () => {
    expect(builtParts(createNode({ layerId: 'l', kind: 'box' }))).toBeNull()
  })
})
