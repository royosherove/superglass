import { describe, expect, it } from 'vitest'
import { GLOW_BOUNDS, glowOf } from '../look/glow'
import { createDocument } from '../model/defaults'
import type { ArchDocument, EdgeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeChanges } from './diff'
import { applyOps } from './ops'
import { describeDocument } from './outline'

/**
 * An operation lays a glow on a shape or on a connector and takes it off by one word of its style, `glow`: a
 * number over 0 up to 1; null or 0 takes it off. A file's reader repairs a number out of bounds; an operation
 * refuses it.
 */

type Op = Record<string, unknown>
type Interface = 'basic' | 'factory'

/** A quay: a box `crane`, an icon `hoist`, a zone `berth`, a sticky note `memo` and a text `sign`; a connector `rope` from the crane to the hoist. */
function quay(): ArchDocument {
  return applyOps(createDocument('Quay'), [
    { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' },
    { op: 'addShape', id: 'hoist', concept: 'queue', label: 'Hoist' },
    { op: 'addShape', id: 'berth', kind: 'zone', label: 'Berth' },
    { op: 'addShape', id: 'memo', kind: 'note', label: 'Memo' },
    { op: 'addShape', id: 'sign', kind: 'text', label: 'Sign' },
    { op: 'connect', id: 'rope', from: 'crane', to: 'hoist' },
  ]).doc
}

/** A quay of this many boxes more, `c0` and so on, and a connector `r0` and so on from the crane to each. */
function quayOf(boxes: number): ArchDocument {
  const more = Array.from({ length: boxes }, (_, at) => [
    { op: 'addShape', id: `c${at}`, kind: 'box', label: `Crate ${at}` },
    { op: 'connect', id: `r${at}`, from: 'crane', to: `c${at}`, label: 'Haul' },
  ])
  return applyOps(quay(), more.flat()).doc
}

/** The rules that find the crates of `quayOf` and the connectors to them. */
const CRATES = { kind: 'box', not: { among: ['crane'] } }
const TO_CRATES = { label: 'Haul' }

const run = (doc: ArchDocument, ...ops: Op[]) => applyOps(doc, ops)
const onShape = (doc: ArchDocument, glow: unknown, shape = 'crane') => run(doc, { op: 'updateShape', shape, style: { glow } })
const onRope = (doc: ArchDocument, glow: unknown) => run(doc, { op: 'updateConnector', connector: 'rope', style: { glow } })
const shapeGlow = (doc: ArchDocument, id = 'crane'): unknown => doc.nodes[id].style.glow
const edgeGlow = (doc: ArchDocument, id = 'rope'): unknown => doc.edges[id].style.glow
const holdsWord = (style: object): boolean => 'glow' in style
const bytes = (doc: ArchDocument): string => serializeDocument(doc)
const throughAFile = (doc: ArchDocument): ArchDocument => parseDocument(JSON.parse(bytes(doc))).doc

/** What a batch is refused with; nothing where it is taken. */
function refusal(doc: ArchDocument, ...ops: Op[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

/** The smallest number over 0, and the two that take a glow off. */
const LEAST_OVER_NOUGHT = Number.MIN_VALUE
const OFF = [null, 0, -0] as const

describe('updateShape on a plain box', () => {
  it('lays a glow that a file keeps, and the answer gains no line', () => {
    const { doc, warnings } = onShape(quay(), 0.4)
    expect(shapeGlow(doc)).toBe(0.4)
    expect(shapeGlow(throughAFile(doc))).toBe(0.4)
    expect(warnings).toEqual(run(quay(), { op: 'updateShape', shape: 'crane', style: {} }).warnings)
  })

  it('changes a glow that stands', () => {
    expect(shapeGlow(onShape(onShape(quay(), 0.4).doc, 0.7).doc)).toBe(0.7)
  })

  it.each([LEAST_OVER_NOUGHT, GLOW_BOUNDS.most])('keeps %s as it is', (glow) => {
    expect(shapeGlow(onShape(quay(), glow).doc)).toBe(glow)
  })
})

describe('null and 0 take a glow off', () => {
  it.each(OFF)('%s leaves no key on a shape and on a connector', (off) => {
    const plain = quay()
    const lit = onRope(onShape(plain, 0.4).doc, 0.6).doc
    const { doc } = run(lit, { op: 'updateShape', shape: 'crane', style: { glow: off } }, { op: 'updateConnector', connector: 'rope', style: { glow: off } })
    expect([holdsWord(doc.nodes.crane.style), holdsWord(doc.edges.rope.style)]).toEqual([false, false])
    expect(bytes(doc)).toBe(bytes(plain))
  })

  it.each(OFF)('set and %s in one batch leave the document as it was to the byte', (off) => {
    const style = (glow: unknown) => ({ style: { glow } })
    const plain = quay()
    const { doc } = run(
      plain,
      { op: 'updateShape', shape: 'crane', ...style(0.5) },
      { op: 'updateConnector', connector: 'rope', ...style(0.5) },
      { op: 'updateShape', shape: 'crane', ...style(off) },
      { op: 'updateConnector', connector: 'rope', ...style(off) },
    )
    expect(bytes(doc)).toBe(bytes(plain))
  })

  it.each(OFF)('%s where nothing glows changes nothing and is no refusal', (off) => {
    const plain = quay()
    const { doc, warnings } = run(plain, { op: 'updateShape', shape: 'crane', style: { glow: off } }, { op: 'updateConnector', connector: 'rope', style: { glow: off } })
    expect(bytes(doc)).toBe(bytes(plain))
    expect(warnings).toEqual([])
  })
})

describe('refused, and nothing is repaired', () => {
  const between = `between ${GLOW_BOUNDS.least} and ${GLOW_BOUNDS.most}`

  it.each([-0.01, 1.01, 1e308, -LEAST_OVER_NOUGHT])('%s is out of bounds: the sentence names the field and the two bounds', (glow) => {
    expect(refusal(quay(), { op: 'updateShape', shape: 'crane', style: { glow } })).toBe(`ops[0] (updateShape): "style.glow" must be ${between}, not ${glow}.`)
    expect(refusal(quay(), { op: 'updateConnector', connector: 'rope', style: { glow } })).toBe(`ops[0] (updateConnector): "style.glow" must be ${between}, not ${glow}.`)
  })

  it.each([
    [Number.NaN, 'NaN'],
    [Number.POSITIVE_INFINITY, 'Infinity'],
    ['0.4', '"0.4"'],
    ['bright', '"bright"'],
    [true, 'true'],
    [[0.4], 'a list'],
    [{ much: 0.4 }, 'an object'],
  ])('%s is no number', (glow, shown) => {
    expect(refusal(quay(), { op: 'updateShape', shape: 'crane', style: { glow } })).toBe(`ops[0] (updateShape): "style.glow" must be a number, not ${shown}.`)
    expect(refusal(quay(), { op: 'connect', from: 'hoist', to: 'crane', style: { glow } })).toBe(`ops[0] (connect): "style.glow" must be a number, not ${shown}.`)
  })

  it('a file with the same number is read and repaired, where an operation refuses', () => {
    const file = JSON.parse(bytes(onShape(quay(), 0.4).doc))
    file.nodes.crane.style.glow = 1.01
    expect(shapeGlow(parseDocument(file).doc)).toBe(GLOW_BOUNDS.most)
  })
})

describe('addShape', () => {
  const KINDS: Op[] = [{ kind: 'box' }, { concept: 'queue' }, { kind: 'zone' }, { kind: 'note' }, { kind: 'text' }]

  it.each(KINDS)('keeps a glow on %o and its answer gains no line', (what) => {
    const made = (style: Op) => run(quay(), { op: 'addShape', id: 'fresh', label: 'Fresh', ...what, style })
    expect(shapeGlow(made({ glow: 0.3 }).doc, 'fresh')).toBe(0.3)
    expect(made({ glow: 0.3 }).warnings).toEqual(made({}).warnings)
  })

  it.each(OFF)('with %s the new shape has no such key', (off) => {
    for (const what of KINDS) {
      const { doc } = run(quay(), { op: 'addShape', id: 'fresh', label: 'Fresh', ...what, style: { glow: off } })
      expect(holdsWord(doc.nodes.fresh.style)).toBe(false)
    }
  })
})

describe('connect', () => {
  const tied = (drawsFor: Interface, more: Op) => applyOps(quay(), [{ op: 'connect', id: 'chain', from: 'hoist', to: 'crane', ...more }], { interface: drawsFor }).doc.edges.chain
  const besideGlow = (edge: EdgeItem) => ({ ...edge.style, glow: undefined })

  it.each(['basic', 'factory'] as const)('in %s a glow is kept beside the look that a role lays', (drawsFor) => {
    const role = { factory: { role: 'call' } }
    const lit = tied(drawsFor, { ...role, style: { glow: 0.8 } })
    expect(lit.style.glow).toBe(0.8)
    expect(besideGlow(lit)).toEqual(besideGlow(tied(drawsFor, role)))
  })

  it.each(['basic', 'factory'] as const)('in %s null and 0 leave no key', (drawsFor) => {
    for (const off of OFF) expect(holdsWord(tied(drawsFor, { style: { glow: off } }).style)).toBe(false)
  })

  it('a connector with a glow keeps its glow and takes the look of its new role when a later connector of the batch turns it into another', () => {
    // An agent's connector to a person is a call while the person hands no work on, and a hand-off once they do.
    const ask = (style: Op, handsOn: boolean): EdgeItem => {
      const ops: Op[] = [
        { op: 'addShape', id: 'agent', concept: 'claude-code', label: 'Agent' },
        { op: 'addShape', id: 'person', concept: 'developer', label: 'Person' },
        { op: 'addShape', id: 'next', concept: 'claude-code', label: 'Next' },
        { op: 'connect', id: 'ask', from: 'agent', to: 'person', style },
        { op: 'connect', id: 'on', from: 'person', to: 'next' },
      ]
      return applyOps(createDocument('Line'), handsOn ? ops : ops.slice(0, 4)).doc.edges.ask
    }
    const [call, handOff] = [ask({}, false).style, ask({}, true).style]
    expect(handOff).not.toEqual(call)
    expect(ask({ glow: 0.5 }, false).style).toEqual({ ...call, glow: 0.5 })
    expect(ask({ glow: 0.5 }, true).style).toEqual({ ...handOff, glow: 0.5 })
  })
})

describe('updateConnector and updateWhere over connectors', () => {
  it('set, change and take off', () => {
    const set = onRope(quay(), 0.2).doc
    const changed = onRope(set, 0.9).doc
    expect([edgeGlow(set), edgeGlow(changed), holdsWord(onRope(changed, null).doc.edges.rope.style)]).toEqual([0.2, 0.9, false])
    const where = (doc: ArchDocument, glow: unknown) => run(doc, { op: 'updateWhere', connectors: {}, set: { style: { glow } } }).doc
    expect([edgeGlow(where(quay(), 0.2)), edgeGlow(where(set, 0.9)), holdsWord(where(changed, 0).edges.rope.style)]).toEqual([0.2, 0.9, false])
  })

  it('beside an arrowhead written as null both hold: the glow is laid and the arrowhead stays', () => {
    const { doc } = run(quay(), { op: 'updateConnector', connector: 'rope', style: { glow: 0.2, arrowEnd: null } })
    expect([edgeGlow(doc), doc.edges.rope.style.arrowEnd]).toEqual([0.2, quay().edges.rope.style.arrowEnd])
  })
})

describe('updateWhere by a rule over many', () => {
  const MANY = 2000
  const many = quayOf(MANY)

  it('lays one glow on 2,000 shapes and the answer gains no line', () => {
    const { doc, warnings } = run(many, { op: 'updateWhere', shapes: CRATES, set: { style: { glow: 0.4 } } })
    expect(Object.values(doc.nodes).filter((node) => glowOf(node.style) === 0.4)).toHaveLength(MANY)
    expect(warnings).toHaveLength(0)
  })

  it('lays one glow on 2,000 connectors and the answer gains no line', () => {
    const { doc, warnings } = run(many, { op: 'updateWhere', connectors: TO_CRATES, set: { style: { glow: 0.4 } } })
    expect(Object.values(doc.edges).filter((edge) => glowOf(edge.style) === 0.4)).toHaveLength(MANY)
    expect(warnings).toHaveLength(0)
  })
})

describe('a text shape', () => {
  it('keeps the word by addShape, updateShape and updateWhere, and no answer says anything of it', () => {
    const plain = (op: Op, style: Op) => run(quay(), { ...op, ...(op.op === 'updateWhere' ? { set: { style } } : { style }) })
    const DOORS: Op[] = [{ op: 'addShape', id: 'sign', kind: 'text', label: 'Second sign' }, { op: 'updateShape', shape: 'sign' }, { op: 'updateWhere', shapes: { kind: 'text' } }]
    for (const door of DOORS.slice(1)) {
      const lit = plain(door, { glow: 0.6 })
      expect(shapeGlow(lit.doc, 'sign')).toBe(0.6)
      expect(lit.warnings).toEqual(plain(door, { opacity: 1 }).warnings)
      const off = run(lit.doc, { ...door, ...(door.op === 'updateWhere' ? { set: { style: { glow: null } } } : { style: { glow: null } }) })
      expect(holdsWord(off.doc.nodes.sign.style)).toBe(false)
      expect(off.warnings).toEqual(plain(door, { opacity: 1 }).warnings)
    }
    const made = (style: Op) => run(quay(), { ...DOORS[0], id: 'plate', style })
    expect(shapeGlow(made({ glow: 0.6 }).doc, 'plate')).toBe(0.6)
    expect(made({ glow: 0.6 }).warnings).toEqual(made({}).warnings)
  })
})

describe('the looks', () => {
  it('a glow stands through the look Neon and back: a look lays no glow and takes none', () => {
    const lit = onRope(onShape(quay(), 0.4).doc, 0.6).doc
    const neon = run(lit, { op: 'setSettings', palette: 'neon' }).doc
    const back = run(neon, { op: 'setSettings', palette: 'none' }).doc
    for (const doc of [neon, back]) {
      expect([shapeGlow(doc), edgeGlow(doc)]).toEqual([0.4, 0.6])
      expect(Object.values(doc.nodes).filter((node) => holdsWord(node.style)).map((node) => node.id)).toEqual(['crane'])
      expect(Object.values(doc.edges).filter((edge) => holdsWord(edge.style)).map((edge) => edge.id)).toEqual(['rope'])
    }
  })
})

describe('the outline', () => {
  const linesOf = (doc: ArchDocument): string[] => describeDocument(doc).split('\n').map((line) => line.trim())
  const shapeLine = (doc: ArchDocument): string => linesOf(doc).find((line) => line.startsWith('crane ')) ?? ''
  const connectorLine = (doc: ArchDocument): string => linesOf(doc).find((line) => line.includes('-> hoist')) ?? ''

  it('says the word and the number of a shape and of a connector that glow, and nothing where none glows', () => {
    const plain = quay()
    const lit = onRope(onShape(plain, 0.4).doc, 0.6).doc
    expect(shapeLine(lit)).toBe(`${shapeLine(plain)}, glow 0.4`)
    expect([connectorLine(plain), connectorLine(lit)]).toEqual(['-> hoist "Hoist" (rope)', '-> hoist "Hoist" (rope, glow 0.6)'])
    expect(describeDocument(plain)).not.toMatch(/glow/)
    expect(describeDocument(plain)).not.toMatch(/glow/)
  })
})

describe('the comparison of two versions', () => {
  it('gives one line for a shape and one for a connector that differ in a glow alone, and says a glow that went', () => {
    const plain = quay()
    const lit = onRope(onShape(plain, 0.4).doc, 0.6).doc
    expect(describeChanges(plain, lit)).toEqual(['changed the glow of crane "Crane" to 0.4', 'changed the glow of connector rope to 0.6'])
    expect(describeChanges(lit, plain)).toEqual(['changed the glow of crane "Crane" to none', 'changed the glow of connector rope to none'])
  })

  it('counts many', () => {
    const few = quayOf(12)
    const lit = run(few, { op: 'updateWhere', shapes: CRATES, set: { style: { glow: 0.4 } } }, { op: 'updateWhere', connectors: TO_CRATES, set: { style: { glow: 0.4 } } }).doc
    expect(describeChanges(few, lit)).toEqual(['changed the glow of 12 shapes to 0.4', 'changed the glow of 12 connectors to 0.4'])
  })
})

describe('a word that is not the field', () => {
  /** The names of the prototype chain are made from code points: no row types them raw. */
  const chained = [String.fromCodePoint(95, 95, 112, 114, 111, 116, 111, 95, 95), String.fromCodePoint(99, 111, 110, 115, 116, 114, 117, 99, 116, 111, 114)]

  it.each([...chained, 'Glow', 'shimmer'])('%s under style is refused as any unknown field', (word) => {
    const style = Object.fromEntries([[word, 0.4]])
    for (const op of [{ op: 'updateShape', shape: 'crane', style }, { op: 'updateConnector', connector: 'rope', style }]) expect(refusal(quay(), op)).toMatch(/unknown field/)
  })

  it('Glow with a capital letter is told the word that the field has', () => {
    expect(refusal(quay(), { op: 'updateShape', shape: 'crane', style: { Glow: 0.4 } })).toMatch(/"glow"/)
  })
})
