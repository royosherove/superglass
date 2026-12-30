import { describe, expect, it } from 'vitest'
import { createFromOps } from '../api/ops'
import { parseDocument, serializeDocument } from '../model/validate'
import { drawnIn } from './bevel'
import { bodyParts } from './body'
import { buildSolid } from './build'
import type { SolidArrays } from './build'
import { frontPicture } from './front'
import { readParts } from './parts'

const BOX = { is: 'box', at: [0, 10, 0], size: [40, 20, 30] } as const
const TIN = { is: 'cylinder', at: [0, 10, 0], size: [30, 20] } as const
const SIGN = { is: 'outline', at: [0, 0, 0], path: 'M0 0H40V40H0ZM10 10V30H30V10Z', height: 12 } as const
const figure = (...parts: unknown[]) => ({ superglass: 'shape/1', parts })

/** Outlines that are just under the bound of triangles together, and past it with a rounded edge. */
const WAVY = `M0 0 ${Array.from({ length: 480 }, (_, i) => `${i} ${40 + (i % 2)}`).join(' ')} 480 0Z`
const waves = Array.from({ length: 27 }, (_, i) => ({ is: 'outline', at: [0, 0, i * 50], path: WAVY, height: 9 }))

function built(...parts: unknown[]): SolidArrays {
  const read = readParts(figure(...parts))
  if (!read.ok) throw new Error(read.problems.join(' '))
  const solid = buildSolid(read.parts)
  if (!solid.ok) throw new Error(solid.problem)
  return solid.solid
}
const refusal = (part: object): string => {
  const read = readParts(figure(part))
  return read.ok ? '' : read.problems.join(' ')
}

/** The volume inside the triangles: the same number whatever the solid is cut into, where it is closed and every triangle faces out. */
function volume({ positions: p }: SolidArrays): number {
  let sum = 0
  for (let i = 0; i < p.length; i += 9) {
    sum += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6])
  }
  return sum / 6
}
/** The edges of the triangles that no other triangle has the other way round: none where the solid is closed. */
function open({ positions: p }: SolidArrays): number {
  const edges = new Map<string, number>()
  const at = (corner: number): string => [0, 1, 2].map((axis) => Math.round(p[corner * 3 + axis] * 100) / 100 || 0).join(' ')
  for (let corner = 0; corner < p.length / 3; corner += 3) {
    const names = [at(corner), at(corner + 1), at(corner + 2)]
    if (new Set(names).size < 3) continue
    names.forEach((name, i) => {
      const next = names[(i + 1) % 3]
      const [key, way] = name < next ? [`${name}|${next}`, 1] : [`${next}|${name}`, -1]
      edges.set(key, (edges.get(key) ?? 0) + way)
    })
  }
  return [...edges.values()].filter((sum) => sum !== 0).length
}

describe('a part with a rounded edge', () => {
  it.each([['a box', BOX], ['a cylinder', TIN], ['an outline with a hole', SIGN]])('is %s, as large as without, closed and a little lighter', (_, part) => {
    const [plain, round] = [built(part), built({ ...part, bevel: 3 })]
    expect([round.width, round.height, round.depth]).toEqual([plain.width, plain.height, plain.depth])
    expect(open(round)).toBe(0)
    expect(volume(round)).toBeGreaterThan(volume(plain) * 0.8)
    expect(volume(round)).toBeLessThan(volume(plain) * 0.99)
    expect(round.thinned).toBeUndefined()
  })

  it.each([['a box', { ...BOX, bevel: 10 }], ['a cylinder', { ...TIN, bevel: 10 }], ['a disc', { ...TIN, size: [20, 60], bevel: 10 }], ['an outline', { ...SIGN, path: 'M0 0H40V40H0Z', bevel: 6 }]])('takes half of the least side of %s', (_, part) => {
    expect(open(built(part))).toBe(0)
  })

  it.each([
    ['a box', BOX, 10],
    ['a cylinder', TIN, 10],
    ['an outline', SIGN, 6],
  ])('is refused past half of the least side of %s', (_, part, most) => {
    const said = `part 1: "bevel" is a number above 0 and at most half of the part's least side: here ${most}.`
    for (const bevel of [most + 0.01, 0, -1, 0.0001, '2', null, Infinity]) expect(refusal({ ...part, bevel })).toBe(said)
  })

  it('is refused on a part that has no such edge, with the parts that have one', () => {
    expect(refusal({ is: 'sphere', at: [0, 9, 0], size: [9], bevel: 1 })).toBe(
      'part 1: "bevel" is not part of a sphere. A sphere has "is", "at", "size", "turn", "colour" and "opacity". A box, a cylinder, an outline and an svg take "bevel".',
    )
  })

  it('closes up a corner that is smaller than the bevel', () => {
    const soft = built({ ...SIGN, path: 'M2 0H38A2 2 0 0 1 40 2V38A2 2 0 0 1 38 40H2A2 2 0 0 1 0 38V2A2 2 0 0 1 2 0Z', bevel: 5 })
    expect([soft.thinned, open(soft)]).toEqual([undefined, 0])
  })

  it('comes to the tips of a star, as long as the middle of it is wide enough', () => {
    const star = built({ ...SIGN, path: 'M0 -40L9 -12L38 -12L15 5L24 33L0 16L-24 33L-15 5L-38 -12L-9 -12Z', bevel: 5 })
    expect([star.thinned, open(star)]).toEqual([undefined, 0])
  })

  it.each([
    ['a comb', 'M0 0H60V40H54V10H48V40H42V10H36V40H30V10H24V40H18V10H12V40H6V10H0Z'],
    ['a ring that is thin on one side', 'M0 0H40V40H0ZM2 4V36H30V4Z'],
    ['a hairpin', 'M0 0L60 1L0 2L58 1Z'],
  ])('has less of a bevel, or none, where %s is too thin for it', (_, path) => {
    const solid = built({ ...SIGN, path, height: 24, bevel: 12 })
    expect(solid.thinned).toBe(1)
    expect([...solid.positions, ...solid.normals].every(Number.isFinite)).toBe(true)
  })

  it('is one shade along an edge in the picture of the front, and runs from the side to the face across it', () => {
    const { width, height, data } = frontPicture(built({ is: 'box', at: [0, 0, 0], size: [80, 80, 40], bevel: 20 }), '#ffffff')
    const at = (x: number, y: number): number => data[(Math.round(y * height) * width + Math.round(x * width)) * 4]
    for (const y of [0.05, 0.1, 0.2]) expect(new Set([0.3, 0.4, 0.5, 0.6, 0.7].map((x) => at(x, y))).size, `at ${y}`).toBe(1)
    expect(new Set([0.05, 0.1, 0.15, 0.2, 0.5].map((y) => at(0.5, y))).size).toBeGreaterThan(3)
  })

  it('is kept beside the parts with how solid the part is, and comes back from a file', () => {
    const { doc, results } = createFromOps('Shop', [{ op: 'addShape', id: 'a', label: 'Badge', parts: [{ ...TIN, opacity: 0.5, bevel: 2 }, { ...BOX, bevel: 4 }] } as never])
    expect(doc.nodes.a.parts?.parts).toEqual([TIN, BOX])
    expect(doc.nodes.a.partsLook).toEqual([{ part: 1, opacity: 0.5, bevel: 2 }, { part: 2, bevel: 4 }])
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect([read.warnings, read.doc.nodes.a]).toEqual([[], doc.nodes.a])
    expect(bodyParts(read.doc.nodes.a)).toEqual(bodyParts(doc.nodes.a))
    expect(results[0].say).not.toContain('bevel')
  })

  it('is kept no larger than half of the side, so that a file keeps the look of a part whose half is no whole thousandth', () => {
    const SHEET = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#224466"/><rect x="10" y="10" width="20" height="20" fill="#ffcc00"/></svg>'
    for (const part of [
      { is: 'box', at: [0, 10, 0], size: [10, 10, 3.333], bevel: 3.333 / 2, opacity: 0.4 },
      { is: 'box', at: [0, 10, 0], size: [10, 10, 1.125], bevel: 0.5625, opacity: 0.4 },
      { is: 'svg', svg: SHEET, at: [0, 20, 0], size: [40, 40, 7.77], bevel: 3.6 },
    ]) {
      const { doc } = createFromOps('Shop', [{ op: 'addShape', id: 'g', parts: [part] }] as never)
      const { partsLook } = doc.nodes.g
      expect(partsLook?.[0]?.bevel, JSON.stringify(part)).toBeGreaterThan(0)
      const read = parseDocument(JSON.parse(serializeDocument(doc)))
      expect([read.warnings, read.doc.nodes.g.partsLook]).toEqual([[], partsLook])
    }
  })

  it('says in the answer that an outline was too thin for its bevel', () => {
    const { results } = createFromOps('Shop', [{ op: 'addShape', id: 'a', label: 'Comb', parts: [{ ...SIGN, path: 'M0 0H60V3H0Z', height: 24, bevel: 12 }] } as never])
    expect(results[0].say).toContain('The rounded edge of 1 part is smaller than its "bevel", or left out: the outline is too thin for it.')
  })
})

describe('a rounded edge that a file asks for', () => {
  const read = (parts: unknown[], partsLook: unknown) => {
    const file = JSON.parse(serializeDocument(createFromOps('Shop', [{ op: 'addShape', id: 'a', label: 'Badge', parts } as never]).doc))
    file.nodes.a.partsLook = partsLook
    const { doc, warnings } = parseDocument(file)
    return { node: doc.nodes.a, warnings: warnings.join(' ') }
  }

  it.each([[11], [0], [-2], ['2'], [Infinity]])('goes with a warning where it is %s, and the figure stays', (bevel) => {
    const { node, warnings } = read([BOX], [{ part: 1, bevel }])
    expect(node.parts?.parts).toEqual([BOX])
    expect('partsLook' in node).toBe(false)
    expect(warnings).toContain('"partsLook"')
  })

  it('goes with a warning where it takes the figure past its triangles, and the figure stays', () => {
    const { node, warnings } = read(waves, waves.map((_, i) => ({ part: i + 1, bevel: 0.05 })))
    expect(node.parts?.parts).toHaveLength(waves.length)
    expect('partsLook' in node).toBe(false)
    expect(warnings).toContain('"partsLook" cannot be used: These parts make more than 100,000 triangles.')
  })
})

describe('the work that rounded edges take', () => {
  const steps = (part: object): number => {
    const read = readParts(figure(part))
    return read.ok ? buildSolid(read.parts).steps : 0
  }

  it('is paid for by the batch that sends them', () => {
    expect(steps({ ...SIGN, bevel: 2 })).toBeGreaterThan(steps(SIGN) * 1.5)
  })

  it('is little beside the outline itself, for one with many holes as well', () => {
    const holes = Array.from({ length: 150 }, (_, i) => `M${2 + (i % 15) * 6} ${2 + Math.floor(i / 15) * 6}h3v3h-3z`).join('')
    const plate = { ...SIGN, path: `M0 0H92V62H0Z${holes}` }
    expect(steps({ ...plate, bevel: 0.5 })).toBeLessThan(steps(plate) * 1.25)
  })

  it('counts the faces that are cut in vain, and tries no more once it is spent', () => {
    const square = { outer: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }], holes: [] }
    let left = 2500
    let faces = 0
    const drawn = drawnIn(square, 2, (points) => (left -= points) > 0, () => {
      faces++
      return { triangles: [], took: 1000 }
    })
    expect([drawn, faces]).toEqual([null, 3])
  })

  it('says to leave some out where they make too many triangles', () => {
    const read = readParts(figure(...waves.map((part) => ({ ...part, bevel: 0.05 }))))
    expect(read.ok && buildSolid(read.parts)).toMatchObject({ ok: false, problem: 'These parts make more than 100,000 triangles. Leave "bevel" out of some, or use fewer or simpler parts.' })
  })
})
