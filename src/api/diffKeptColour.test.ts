import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { AS_DRAWN, describeChanges } from './diff'
import { OBEYED } from './fields'
import { applyOps } from './ops'
import type { Op } from './ops'

const after = (doc: ArchDocument, ops: Op[]): ArchDocument => applyOps(doc, ops).doc
const said = (from: ArchDocument, ops: Op[]): string[] => describeChanges(from, after(from, ops))

/** Two plain boxes, one with an outline and a text colour of its own that read on no dark canvas, a zone and a connector. */
const POTTERY = after(createDocument('Pottery'), [
  { op: 'addShape', id: 'kiln', kind: 'box', label: 'Kiln' },
  { op: 'addShape', id: 'vat', kind: 'box', label: 'Vat', position: { x: 400, z: 0 }, style: { stroke: '#101418', textColor: '#18141c' } },
  { op: 'addShape', id: 'yard', kind: 'zone', label: 'Yard', position: { x: 200, z: 400 } },
  { op: 'connect', id: 'e1', from: 'kiln', to: 'vat' },
])
const DARK: Op = { op: 'setSettings', palette: 'dark' }
const NEON: Op = { op: 'setSettings', palette: 'neon' }
const IN_DARK = 'the drawing is now in the dark look'
const IN_NEON = 'the drawing is now in the neon look'

/** `doc` with the style of one shape or connector changed in memory, as a file that a hand edited brings it. */
function withStyle(doc: ArchDocument, id: string, patch: Record<string, unknown>): ArchDocument {
  const next = structuredClone(doc)
  const item: NodeItem | EdgeItem = next.nodes[id] ?? next.edges[id]
  Object.assign(item.style, patch)
  return next
}

describe('a colour that was set just before a drawing was turned to a look', () => {
  it('ends its line with words that say the drawing as drawn', () => {
    expect(AS_DRAWN).toBe(' in the drawing as drawn; the look shows its own')
  })

  it('is said beside the look line: an outline and a text colour of a shape that had colours of its own', () => {
    expect(said(POTTERY, [{ op: 'updateShape', shape: 'vat', style: { stroke: '#0a0c0e', textColor: '#1a1016' } }, DARK])).toEqual([
      IN_DARK,
      `changed the outline colour of vat "Vat" to #0a0c0e${AS_DRAWN}`,
      `changed the text colour of vat "Vat" to #1a1016${AS_DRAWN}`,
    ])
  })

  it('is said of a shape that had no outline of its own before', () => {
    expect(said(POTTERY, [{ op: 'updateShape', shape: 'kiln', style: { stroke: '#121212' } }, NEON])).toEqual([IN_NEON, `changed the outline colour of kiln "Kiln" to #121212${AS_DRAWN}`])
  })

  it.each([
    ['the outline of a zone', { op: 'updateShape', shape: 'yard', style: { stroke: '#121212' } }, `changed the outline colour of yard "Yard" to #121212${AS_DRAWN}`],
    ['the wash of a zone that is a wash of a look', { op: 'updateShape', shape: 'yard', style: { opacity: 0.22 } }, `changed the opacity of yard "Yard" to 0.22${AS_DRAWN}`],
    ['the colour of a connector', { op: 'updateConnector', connector: 'e1', style: { color: '#121212' } }, `changed the colour of connector e1 to #121212${AS_DRAWN}`],
  ] as const)('is said of %s', (_what, set, line) => {
    expect(said(POTTERY, [set, DARK])).toEqual([IN_DARK, line])
  })

  it('is said of the colour of a connector where the look writes a colour of its own on it', () => {
    expect(said(POTTERY, [{ op: 'updateConnector', connector: 'e1', style: { color: '#121212' } }, NEON])).toEqual([IN_NEON, `changed the colour of connector e1 to #121212${AS_DRAWN}`])
  })

  it('is said of a shape of a diagram inside after the words of that diagram', () => {
    const nested = after(POTTERY, [{ op: 'createSubDiagram', shape: 'kiln' }, { op: 'addShape', diagram: 'g1', id: 'rack', kind: 'box', label: 'Rack' }])
    const where = `in sub-diagram g1 ${JSON.stringify(nested.diagrams?.g1.name)}: `
    expect(said(nested, [{ op: 'updateShape', diagram: 'g1', shape: 'rack', style: { stroke: '#121212' } }, DARK])).toEqual([IN_DARK, `${where}changed the outline colour of rack "Rack" to #121212${AS_DRAWN}`])
  })

  it('counts forty shapes in one line', () => {
    const ids = Array.from({ length: 40 }, (_, at) => `pot${at + 1}`)
    const many = after(POTTERY, ids.map((id, at): Op => ({ op: 'addShape', id, kind: 'box', label: `Pot ${at + 1}`, position: { x: at * 200, z: 800 } })))
    const set = ids.map((id): Op => ({ op: 'updateShape', shape: id, style: { stroke: '#121212' } }))
    expect(said(many, [...set, DARK])).toEqual([IN_DARK, `changed the outline colour of 40 shapes to #121212${AS_DRAWN}`])
  })

  it('says a colour that is set after the turn once, by the line of its field alone', () => {
    expect(said(POTTERY, [DARK, { op: 'updateShape', shape: 'kiln', style: { stroke: '#121212' } }])).toEqual([IN_DARK, 'changed the outline colour of kiln "Kiln" to #121212'])
  })

  it('says a value that the look left as it was set by the line of its field alone', () => {
    expect(said(POTTERY, [{ op: 'updateShape', shape: 'kiln', style: { textColor: '#f4f4f4' } }, DARK])).toEqual([IN_DARK, 'changed the text colour of kiln "Kiln" to #f4f4f4'])
    expect(said(POTTERY, [{ op: 'updateShape', shape: 'yard', style: { opacity: 0.3 } }, DARK])).toEqual([IN_DARK, 'changed the opacity of yard "Yard" to 0.3'])
  })

  it('says a colour that a hand sets in the look by the line of its field alone: what the look kept beside it is gone and has no line', () => {
    const dark = after(POTTERY, [DARK])
    expect(dark.nodes.vat.style.strokeDrawn).toBe('#101418')
    const newer = after(dark, [{ op: 'updateShape', shape: 'vat', style: { stroke: '#fafafa' } }])
    expect(newer.nodes.vat.style.strokeDrawn).toBeUndefined()
    expect(describeChanges(dark, newer)).toEqual(['changed the outline colour of vat "Vat" to #fafafa'])
  })

  it('says nothing of a shape on the way back', () => {
    const dark = after(POTTERY, [{ op: 'updateShape', shape: 'vat', style: { stroke: '#0a0c0e' } }, DARK])
    expect(said(dark, [{ op: 'setSettings', palette: 'none' }])).toEqual(['the drawing is in no look now'])
  })

  it('refuses an operation that names a kept value', () => {
    expect(() => after(POTTERY, [DARK, { op: 'updateShape', shape: 'kiln', style: { strokeDrawn: '#121212' } } as unknown as Op])).toThrow(/unknown field "style.strokeDrawn"/)
  })
})

describe('a kept colour that differs between two versions in one look', () => {
  const dark = after(POTTERY, [DARK])

  it.each([
    ['the outline', 'vat', { strokeDrawn: '#0a0c0e' }, `changed the outline colour of vat "Vat" to #0a0c0e${AS_DRAWN}`],
    ['the text colour', 'vat', { textColorDrawn: '#1a1016' }, `changed the text colour of vat "Vat" to #1a1016${AS_DRAWN}`],
    ['the fill', 'kiln', { fillDrawn: '#aa5500' }, `changed the fill of kiln "Kiln" to #aa5500${AS_DRAWN}`],
    ['the mark colour', 'kiln', { markColorDrawn: '#aa5500' }, `changed the mark colour of kiln "Kiln" to #aa5500${AS_DRAWN}`],
    ['a mark colour that comes back as none', 'kiln', { markColorDrawn: 'none' }, `changed the mark colour of kiln "Kiln" to none${AS_DRAWN}`],
    ['the wash of a zone', 'yard', { opacityDrawn: 0.95 }, `changed the opacity of yard "Yard" to 0.95${AS_DRAWN}`],
    ['the colour of a connector', 'e1', { colorDrawn: '#aa5500' }, `changed the colour of connector e1 to #aa5500${AS_DRAWN}`],
    ['an outline that is automatic as drawn', 'vat', { strokeDrawn: 'auto' }, `changed the outline colour of vat "Vat" to auto${AS_DRAWN}`],
  ] as const)('says %s in one line', (_what, id, patch, line) => {
    expect(describeChanges(dark, withStyle(dark, id, patch))).toEqual([line])
  })

  it('says no line for a kept value that the newer version no longer holds', () => {
    const newer = structuredClone(dark)
    delete newer.nodes.vat.style.strokeDrawn
    expect(describeChanges(dark, newer)).toEqual([])
  })

  it('says nothing of a wash kept on a shape that is no zone: nothing reads it', () => {
    expect(describeChanges(dark, withStyle(dark, 'kiln', { opacityDrawn: 0.5 }))).toEqual([])
  })

  it('says one line, of the field, where a hand wrote in the look a value that is kept beside itself', () => {
    const newer = withStyle(dark, 'vat', { stroke: '#b9c9e0', strokeDrawn: '#b9c9e0' })
    expect(describeChanges(dark, newer)).toEqual(['changed the outline colour of vat "Vat" to #b9c9e0'])
  })

  it('says one line, of the field, where the look took in the newer version the value that stood in the older one', () => {
    const older = withStyle(dark, 'kiln', { textColor: '#f4f4f4' })
    const newer = withStyle(dark, 'kiln', { textColor: 'auto', textColorDrawn: '#f4f4f4' })
    expect(describeChanges(older, newer)).toEqual(['changed the text colour of kiln "Kiln" to auto'])
  })

  it('says one line, of the kept colour, where the field moved and the colour kept is one that neither version shows', () => {
    const older = withStyle(dark, 'kiln', { textColor: '#f4f4f4' })
    const newer = withStyle(dark, 'kiln', { textColor: 'auto', textColorDrawn: '#1a1016' })
    expect(describeChanges(older, newer)).toEqual([`changed the text colour of kiln "Kiln" to #1a1016${AS_DRAWN}`])
  })

  const of = (point: number, count: number): string => String.fromCodePoint(point).repeat(count)
  it.each([
    ['a number', 7, 'to 7'],
    ['a number that is none', Number.NaN, 'to NaN'],
    ['a list', ['#aa5500'], 'to a list'],
    ['an object', { colour: '#aa5500' }, 'to an object'],
    ['null', null, 'to null'],
    ['a colour of eight digits', '#aa5500ff', 'to "#aa5500ff"'],
    ['a colour with blanks round it', ' #aa5500 ', 'to " #aa5500 "'],
    ['a word', 'none', 'to "none"'],
  ])('says a kept value that is %s short, as any value is shown', (_sort, value, words) => {
    expect(describeChanges(dark, withStyle(dark, 'vat', { strokeDrawn: value }))).toEqual([`changed the outline colour of vat "Vat" ${words}${AS_DRAWN}`])
  })

  it.each([
    ['100,000 letters', 'w'.repeat(100_000)],
    ['marks that turn the line', of(0x202e, 500)],
    ['line breaks before words of a head', `${of(0x0a, 3)}Shapes: 99`],
    ['marks of a tag', of(0xe0041, 500)],
  ])('says a kept value of %s on one line, in letters alone and short', (_what, text) => {
    for (const [id, patch] of [['vat', { strokeDrawn: text }], ['e1', { colorDrawn: text }]] as const) {
      const lines = describeChanges(dark, withStyle(dark, id, patch))
      expect(lines).toHaveLength(1)
      expect(lines[0].endsWith(AS_DRAWN)).toBe(true)
      expect(lines[0]).not.toMatch(/[\n\r]/)
      expect(lines[0].match(OBEYED) ?? []).toEqual([])
      expect(lines[0].length).toBeLessThanOrEqual(520)
    }
  })
})

describe('a turn alone, over made drawings', () => {
  /** A generator of numbers from a seed (mulberry32): the same drawings at every run. */
  function seeded(seed: number): () => number {
    let state = seed >>> 0
    return () => {
      state = (state + 0x6d2b79f5) >>> 0
      let mixed = Math.imul(state ^ (state >>> 15), state | 1)
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }
  }
  const COLOURS = ['#101418', '#f4f4f4', '#aa5500', '#3366cc', '#0b0e14', '#ffffff', '#b9c9e0', '#252d3b', 'auto'] as const
  const SORTS = [{ kind: 'box' }, { kind: 'note' }, { kind: 'zone' }, { kind: 'text' }, { concept: 'service' }, { concept: 'database' }, { kind: 'cylinder' }] as const

  function madeDrawing(next: () => number, at: number): ArchDocument {
    const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
    const ops: Op[] = []
    const shapes = 2 + Math.floor(next() * 7)
    for (let n = 0; n < shapes; n += 1) {
      const style: Record<string, unknown> = {}
      if (next() < 0.5) style.stroke = pick(COLOURS)
      if (next() < 0.5) style.textColor = pick(COLOURS)
      if (next() < 0.4) style.fill = pick(COLOURS.filter((colour) => colour !== 'auto'))
      if (next() < 0.3) style.opacity = pick([0.16, 0.22, 0.3, 0.6, 1])
      ops.push({ op: 'addShape', id: `s${n}`, label: `Shape ${n}`, position: { x: n * 220, z: (n % 3) * 220 }, ...pick(SORTS), style } as Op)
    }
    for (let n = 1; n < shapes; n += 1) {
      if (next() < 0.6) ops.push({ op: 'connect', from: `s${n - 1}`, to: `s${n}`, ...(next() < 0.5 ? { style: { color: pick(COLOURS) } } : {}) } as Op)
    }
    if (next() < 0.3) ops.push({ op: 'createSubDiagram', shape: 's0' }, { op: 'addShape', diagram: 'g1', id: 'inner', kind: 'box', label: 'Inner', style: { stroke: pick(COLOURS) } } as Op)
    if (next() < 0.3) ops.push({ op: 'setSettings', background: pick(['#ffffff', '#0b0e14', '#05060a', '#c0ffee']) })
    return after(createDocument(`Made ${at}`), ops)
  }

  it('says one line for each turn of two hundred drawings, and none of a shape or a connector', () => {
    const next = seeded(20261221)
    let turns = 0
    for (let at = 0; at < 200; at += 1) {
      const drawn = madeDrawing(next, at)
      const dark = after(drawn, [DARK])
      const neon = after(drawn, [NEON])
      const walks: Array<[ArchDocument, Op, string]> = [
        [drawn, DARK, IN_DARK],
        [drawn, NEON, IN_NEON],
        [dark, NEON, IN_NEON],
        [neon, DARK, IN_DARK],
        [dark, { op: 'setSettings', palette: 'none' }, 'the drawing is in no look now'],
        [neon, { op: 'setSettings', palette: 'none' }, 'the drawing is in no look now'],
      ]
      for (const [from, turn, line] of walks) {
        expect(said(from, [turn])).toEqual([line])
        turns += 1
      }
    }
    expect(turns).toBe(1200)
  })
})
