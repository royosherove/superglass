import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../api/ops'
import { describeChanges } from '../api/diff'
import { buildFragment, parseFragment, serializeFragment } from '../commands/fragment'
import { parseDocument, serializeDocument } from '../model/validate'
import type { ArchDocument } from '../model/types'
import { bodyParts } from './body'
import { frontPicture } from './front'
import { readParts } from './parts'
import { solidOf } from './solid'

const BACK = { is: 'box', at: [0, 20, -20], size: [40, 40, 4], colour: '#ff0000' } as const
const PANE = { is: 'box', at: [0, 20, 0], size: [40, 40, 4], colour: '#0000ff', opacity: 0.4 } as const
const figure = (...parts: unknown[]) => ({ superglass: 'shape/1', parts })
const drawn = (...parts: unknown[]): ArchDocument => createFromOps('Shop', [{ op: 'addShape', id: 'a', label: 'Window', parts } as never]).doc
const refusal = (part: object): string => {
  const read = readParts(figure(part))
  return read.ok ? '' : read.problems.join(' ')
}
/** Red, green, blue and alpha in the middle of the front picture. */
function middle(...parts: unknown[]): number[] {
  const read = readParts(figure(...parts))
  const built = read.ok ? solidOf(read.parts) : null
  if (!built?.ok) throw new Error('no solid')
  const { width, height, data } = frontPicture(built.solid, '#888888')
  const at = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4
  return [...data.slice(at, at + 4)]
}

describe('a part that is seen through', () => {
  it('is kept beside the parts, so that the parts read as they always did', () => {
    const node = drawn(BACK, PANE).nodes.a
    const { opacity, ...plain } = PANE
    expect(node.parts?.parts).toEqual([BACK, plain])
    expect(node.partsLook).toEqual([{ part: 2, opacity }])
    expect(bodyParts(node)?.parts[1]).toEqual(PANE)
  })

  it('leaves nothing on a shape whose parts are all solid', () => {
    expect('partsLook' in drawn(BACK, { ...PANE, opacity: 1 }).nodes.a).toBe(false)
  })

  it('comes back from a file as it went in', () => {
    const doc = drawn(BACK, PANE)
    const read = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(read.warnings).toEqual([])
    expect(read.doc.nodes.a).toEqual(doc.nodes.a)
  })

  it.each([
    ['a rod', { is: 'rod', from: [0, 0, 0], to: [0, 30, 0], width: 4 }],
    ['a ball', { is: 'sphere', at: [0, 20, 0], size: [30] }],
    ['an outline', { is: 'outline', at: [0, 0, 0], path: 'M0 0H20V20Z', height: 4 }],
  ])('may be %s', (_, part) => {
    const read = readParts(figure({ ...part, opacity: 0.25 }))
    expect(read.ok && read.parts.parts[0].opacity).toBe(0.25)
  })

  it.each([[0], [-0.5], [0.0001], [1.2], ['0.4'], [null], [Infinity]])('is refused with an opacity of %s', (opacity) => {
    expect(refusal({ ...PANE, opacity })).toBe('part 1: "opacity" is a number above 0 and at most 1, as 0.4.')
  })

  it('takes an opacity of its own from the figure that comes after it', () => {
    const { doc } = applyOps(drawn(BACK, PANE), [{ op: 'updateShape', shape: 'a', parts: [BACK] } as never])
    expect('partsLook' in doc.nodes.a).toBe(false)
  })
})

describe('a figure with a part that is seen through', () => {
  it('is copied and pasted with it', () => {
    const doc = drawn(BACK, PANE)
    const text = serializeFragment(buildFragment(doc, ['a'], doc.layers[0].id)!)
    expect(parseFragment(text)?.nodes[0]).toMatchObject({ parts: doc.nodes.a.parts, partsLook: [{ part: 2, opacity: 0.4 }] })
  })

  it('is another figure to the list of changes once one part is seen through', () => {
    const before = drawn(BACK, { ...PANE, opacity: 1 })
    const { doc } = applyOps(before, [{ op: 'updateShape', shape: 'a', parts: [BACK, PANE] } as never])
    expect(describeChanges(before, doc).join(' ')).toContain('changed the parts of')
  })

  it('leaves nothing behind where a picture takes its place', () => {
    const { doc } = applyOps(drawn(BACK, PANE), [{ op: 'updateShape', shape: 'a', artSvg: '<svg viewBox="0 0 20 20"><rect width="20" height="20" fill="#ff0000"/></svg>' } as never])
    expect(['parts' in doc.nodes.a, 'partsLook' in doc.nodes.a]).toEqual([false, false])
  })
})

describe('what a file says of the parts of a figure', () => {
  const read = (partsLook: unknown) => {
    const file = JSON.parse(serializeDocument(drawn(BACK, PANE)))
    file.nodes.a.partsLook = partsLook
    const { doc, warnings } = parseDocument(file)
    return { node: doc.nodes.a, warnings }
  }

  it.each([
    ['no list', { part: 2, opacity: 0.4 }],
    ['a part that is not there', [{ part: 3, opacity: 0.4 }]],
    ['a part by no number', [{ part: '2', opacity: 0.4 }]],
    ['an opacity past its bound', [{ part: 2, opacity: 7 }]],
    ['an opacity of nothing', [{ part: 2, opacity: 0 }]],
    ['no entry', [null]],
  ])('leaves the figure whole where it is %s', (_, partsLook) => {
    const { node, warnings } = read(partsLook)
    expect(node.parts?.parts).toHaveLength(2)
    expect('partsLook' in node).toBe(false)
    expect(warnings.join(' ')).toContain('"partsLook"')
  })

  it('lays two entries for one part together, the later word over the earlier', () => {
    const { node, warnings } = read([{ part: 1, opacity: 0.4 }, { part: 1, bevel: 2 }, { part: 2, bevel: 1, opacity: 0.3 }, { part: 2, opacity: 0.6 }])
    expect(node.partsLook).toEqual([{ part: 1, opacity: 0.4, bevel: 2 }, { part: 2, opacity: 0.6, bevel: 1 }])
    expect(warnings).toEqual([])
  })

  it('takes the opacity off again where a later entry says 1', () => {
    expect(read([{ part: 2, opacity: 0.4, bevel: 1 }, { part: 2, opacity: 1 }]).node.partsLook).toEqual([{ part: 2, bevel: 1 }])
  })

  it('leaves out the word that is wrong alone, and names it with its part', () => {
    const { node, warnings } = read([{ part: 1, opacity: 0.4, bevel: 900 }, { part: 2, opacity: 7, bevel: 1 }])
    expect(node.partsLook).toEqual([{ part: 1, opacity: 0.4 }, { part: 2, bevel: 1 }])
    expect(warnings.join(' ')).toContain('"partsLook": the "bevel" of part 1 and 1 more cannot be used; left out.')
  })

  it('goes through two entries for each part of the figure and counts the rest', () => {
    const { node, warnings } = read(Array.from({ length: 50 }, (_, at) => ({ part: 2, opacity: (at + 1) / 100 })))
    expect(node.partsLook).toEqual([{ part: 2, opacity: 0.04 }])
    expect(warnings.join(' ')).toContain('"partsLook": 46 entries do not say')
  })

  it('keeps the good entries beside a bad one', () => {
    expect(read([{ part: 9, opacity: 0.4 }, { part: 1, opacity: 0.5 }]).node.partsLook).toEqual([{ part: 1, opacity: 0.5 }])
  })
})

describe('the picture of the front', () => {
  it('shows what stands behind a part that is seen through', () => {
    const [r, g, b, a] = middle(BACK, PANE)
    expect(r).toBeGreaterThan(130)
    expect(r).toBeLessThan(165)
    expect(b).toBeGreaterThan(90)
    expect(b).toBeLessThan(115)
    expect([g, a]).toEqual([0, 255])
  })

  it('is the same whichever part is written first', () => {
    expect(middle(PANE, BACK)).toEqual(middle(BACK, PANE))
    const [near, far] = [PANE, { ...PANE, at: [0, 20, -30], colour: '#00ff00' }]
    expect(middle(near, far)).toEqual(middle(far, near))
  })

  it('is see-through itself where nothing stands behind', () => {
    expect(middle(PANE)[3]).toBe(102)
  })

  it('has no line where the triangles of a side meet', () => {
    const read = readParts(figure(PANE))
    const built = read.ok ? solidOf(read.parts) : null
    const { width, height, data } = frontPicture(built?.ok ? built.solid : (null as never), '#888888')
    const seen = new Set<number>()
    for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) seen.add(data[(y * width + x) * 4 + 3])
    expect([...seen]).toEqual([102])
  })

  it('hides a part that is seen through behind a solid one', () => {
    expect(middle(BACK, { ...PANE, at: [0, 20, -40] })).toEqual(middle(BACK))
  })
})
