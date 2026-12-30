import { describe, expect, it } from 'vitest'
import { conceptById, createNode } from '../model/defaults'
import { defaultLinkRole, resolveNodeFactory } from '../model/factory'
import { applyShapeTheme } from '../model/themes'
import type { ArchDocument, NodeItem } from '../model/types'
import { READ_AS_WRITTEN, readAgain } from '../testing/readAgain'
import { describeFactory } from './factoryText'
import { OpError } from './fields'
import { applyOps } from './ops'
import { bakery, COUNTER, emptyBakery, OVEN, VAN } from './testing/bakeryOfParts'

/** A shape drawn by parts of its own that says with "concept" what it is: it is drawn as its parts, and read as its concept. */

const refusal = (doc: ArchDocument, ...ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}
const drawn = ({ kind, parts, size, style }: NodeItem) => ({ kind, parts, size, style })
const SAID = { oven: 'service', counter: 'service', van: 'service' }

describe('addShape with "parts" and "concept"', () => {
  it('draws the figure as it does without a concept, and the shape is that concept', () => {
    const plain = bakery().nodes.oven
    const said = bakery(SAID).nodes.oven
    expect(said.concept).toBe('service')
    expect(drawn(said)).toEqual(drawn(plain))
  })

  it('says what the figure is and whether it takes part in a run', () => {
    const say = (concept: string) => applyOps(emptyBakery(), [{ op: 'addShape', label: 'Oven', parts: OVEN, concept }]).results[0].say
    expect(say('service')).toMatch(/^"Oven": 2 parts, .* It is a "service": it takes part in a run as one\.$/)
    expect(say('agent')).toMatch(/ It is an "agent": it takes part in a run as one\.$/)
  })

  it('names the shape by its parts, and by its concept where they say no name', () => {
    const label = (parts: unknown) => applyOps(emptyBakery(), [{ op: 'addShape', id: 'oven', parts, concept: 'service' }]).doc.nodes.oven.label
    expect(label({ superglass: 'shape/1', name: 'Bread oven', parts: OVEN })).toBe('Bread oven')
    expect(label(OVEN)).toBe(conceptById('service')?.label)
  })

  it('reads back from its file as the same drawing', () => {
    expect(readAgain(bakery(SAID))).toMatchObject(READ_AS_WRITTEN)
  })

  it('takes no zone: a zone holds shapes and has no figure', () => {
    expect(refusal(emptyBakery(), { op: 'addShape', parts: OVEN, concept: 'boundary' })).toContain('"boundary" is a zone, which holds shapes: a figure of parts is none. Leave "parts" or "concept" out.')
  })

  it('takes a plain list as the parts, as a list and as text', () => {
    const whole = applyOps(emptyBakery(), [{ op: 'addShape', id: 'oven', parts: { superglass: 'shape/1', parts: OVEN } }]).doc.nodes.oven
    for (const parts of [OVEN, JSON.stringify(OVEN)]) expect(applyOps(emptyBakery(), [{ op: 'addShape', id: 'oven', parts }]).doc.nodes.oven).toEqual(whole)
    expect(refusal(emptyBakery(), { op: 'addShape', parts: [] })).toContain('"parts" is a list of at least one part.')
  })
})

describe('a figure that says what it is', () => {
  it('takes part in a run and its connectors carry work', () => {
    const doc = bakery(SAID)
    expect(resolveNodeFactory(doc, doc.nodes.oven).role).toBe('work')
    expect(Object.values(doc.edges).map((edge) => defaultLinkRole(doc, edge))).toEqual(['flow', 'flow', 'flow'])
    expect(describeFactory(doc)).toContain('Oven')
  })

  it('carries a story from the first shape to the last with nothing to say', () => {
    const { warnings } = applyOps(bakery(SAID), [{ op: 'setScenario', scenario: 'One loaf', steps: [{ hop: 'bake' }, { hop: 'serve' }, { hop: 'carry' }] }])
    expect(warnings).toEqual([])
  })

  it('is drawn as it was in every icon set', () => {
    const doc = bakery(SAID)
    for (const theme of ['slate', 'classic', 'schematic']) expect(drawn(applyShapeTheme(doc, theme).nodes.oven)).toEqual(drawn(doc.nodes.oven))
  })

  it('is turned to another notation by its word: it keeps its parts and its part in a run, and the way back is whole', () => {
    const doc = bakery(SAID)
    const c4 = applyOps(doc, [{ op: 'setNotation', to: 'c4' }]).doc
    expect(c4.nodes.oven.concept).not.toBe('service')
    expect(drawn(c4.nodes.oven)).toEqual(drawn(doc.nodes.oven))
    expect(resolveNodeFactory(c4, c4.nodes.oven).role).toBe('work')
    expect(readAgain(c4)).toMatchObject(READ_AS_WRITTEN)
    expect(applyOps(c4, [{ op: 'setNotation', to: 'none' }]).doc.nodes).toEqual(doc.nodes)
  })
})

describe('"parts": "keep" beside a new "concept"', () => {
  it('says what a figure is and leaves it as it was drawn', () => {
    const doc = bakery()
    const { doc: said, results, warnings } = applyOps(doc, [{ op: 'updateShape', shape: 'oven', concept: 'service', parts: 'keep' }])
    expect(said.nodes.oven).toEqual({ ...doc.nodes.oven, concept: 'service' })
    expect(results[0].say).toContain('It is a "service": it takes part in a run as one.')
    expect(warnings).toEqual([])
    expect(readAgain(said)).toMatchObject(READ_AS_WRITTEN)
  })

  it('does it by a rule for every figure that matches', () => {
    const doc = bakery()
    const said = applyOps(doc, [{ op: 'updateWhere', shapes: { kind: 'art' }, set: { concept: 'service', parts: 'keep' } }]).doc
    for (const id of ['oven', 'counter', 'van']) expect(said.nodes[id]).toEqual({ ...doc.nodes[id], concept: 'service' })
  })

  it('keeps a picture of its own likewise with "artSvg": "keep"', () => {
    const doc = applyOps(emptyBakery(), [{ op: 'addShape', id: 'sign', label: 'Sign', artSvg: '<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="#334455"/></svg>' }]).doc
    const said = applyOps(doc, [{ op: 'updateShape', shape: 'sign', concept: 'service', artSvg: 'keep' }]).doc
    expect(said.nodes.sign).toEqual({ ...doc.nodes.sign, concept: 'service' })
  })

  it('goes with a concept that is no zone, and with no kind', () => {
    const doc = bakery()
    expect(refusal(doc, { op: 'updateShape', shape: 'oven', parts: 'keep' })).toContain('"parts": "keep" goes with a new "concept", which says what the shape is')
    expect(refusal(doc, { op: 'updateShape', shape: 'oven', parts: 'keep', concept: 'service', kind: 'box' })).toContain('leave one of the two out')
    expect(refusal(doc, { op: 'updateShape', shape: 'oven', parts: 'keep', concept: 'boundary' })).toContain('"boundary" is a zone')
    expect(refusal(doc, { op: 'updateWhere', shapes: { kind: 'art' }, set: { concept: 'service', parts: VAN } })).toContain('"set.parts"')
  })

  it('is named where the parts went', () => {
    const { warnings } = applyOps(bakery(), [{ op: 'updateShape', shape: 'oven', concept: 'service' }])
    expect(warnings).toEqual(['ops[0] (updateShape): "oven" is drawn as its concept now: its parts went with this operation. To keep them, send "parts": "keep" beside "concept".'])
  })
})

describe('updateShape with new "parts"', () => {
  it('changes the figure of a shape that says what it is', () => {
    const doc = applyOps(bakery(SAID), [{ op: 'updateShape', shape: 'oven', parts: COUNTER }]).doc
    expect(doc.nodes.oven).toMatchObject({ concept: 'service', label: 'Oven' })
    expect(doc.nodes.oven.parts?.parts).toEqual(bakery().nodes.counter.parts?.parts)
  })

  it('gives a shape that the icon set draws a body of its own where the concept is sent with it, and names that way where it is not', () => {
    const doc = applyOps(emptyBakery(), [{ op: 'addShape', id: 'oven', label: 'Oven', concept: 'service' }]).doc
    expect(refusal(doc, { op: 'updateShape', shape: 'oven', parts: OVEN })).toContain('To give it a body of its own and keep what it is, send "parts" and "concept" together.')
    const said = applyOps(doc, [{ op: 'updateShape', shape: 'oven', parts: OVEN, concept: 'service' }]).doc.nodes.oven
    expect(said).toMatchObject({ kind: 'art', concept: 'service', label: 'Oven', parts: { parts: [{ is: 'box' }, { is: 'cylinder' }] } })
    expect(said.art).toBeUndefined()
    expect(said.style).toEqual(createNode({ layerId: 'l1', parts: said.parts }).style)
  })
})
