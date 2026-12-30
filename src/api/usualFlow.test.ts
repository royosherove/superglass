import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * The field "flow" of a connector as an operation may say it: true for the usual flow, false for none, or an
 * object of its words. On a shape it is an object alone.
 */

type Face = 'factory' | 'basic'
const FACES: readonly Face[] = ['factory', 'basic']

const SHAPES = [
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
  { op: 'addShape', id: 'shelf', kind: 'box', label: 'Shelf' },
  { op: 'addShape', id: 'baker', concept: 'agent', label: 'Baker' },
  { op: 'addShape', id: 'taster', concept: 'agent', label: 'Taster' },
]
const bakery = (): ArchDocument => applyOps(createDocument('Bakery'), SHAPES).doc
const withLine = (flow?: unknown): ArchDocument => applyOps(bakery(), [{ op: 'connect', id: 'way', from: 'oven', to: 'shelf', ...(flow === undefined ? {} : { flow }) }]).doc

const NONE_THERE = '"flow": true is the usual flow, and the usual flow of a use and of a relation is none: '
const saidOfNone = (warnings: readonly string[]): string[] => warnings.filter((line) => line.startsWith(NONE_THERE))

describe('"flow": true on a new connector is the usual flow', () => {
  const lines = [
    { what: 'two plain shapes', op: { op: 'connect', id: 'way', from: 'oven', to: 'shelf' } },
    { what: 'two agents', op: { op: 'connect', id: 'way', from: 'baker', to: 'taster' } },
    { what: 'a use', op: { op: 'connect', id: 'way', from: 'baker', to: 'taster', factory: { role: 'uses' } } },
    { what: 'a relation', op: { op: 'connect', id: 'way', from: 'baker', to: 'taster', factory: { role: 'link' } } },
    { what: 'a shape and itself', op: { op: 'connect', id: 'way', from: 'baker', to: 'baker' } },
  ]
  for (const face of FACES) {
    it.each(lines)(`${face}: $what: the bytes of a connector of which no flow is said`, ({ op }) => {
      const start = bakery()
      const none = applyOps(start, [op], { interface: face })
      const usual = applyOps(start, [{ ...op, flow: true }], { interface: face })
      expect(serializeDocument(usual.doc)).toBe(serializeDocument(none.doc))
      expect(usual.results).toEqual(none.results)
      expect(usual.warnings.filter((line) => !line.startsWith(NONE_THERE))).toEqual(none.warnings)
    })
  }

  it('says once, for the whole batch, where the usual flow is none, and what to send for packets there', () => {
    const relation = (id: string) => ({ op: 'connect', id, from: 'baker', to: 'taster', factory: { role: 'link' }, flow: true })
    const { doc, warnings } = applyOps(bakery(), [relation('a1'), relation('a2'), { op: 'connect', id: 'a3', from: 'oven', to: 'shelf', flow: true }])
    expect(saidOfNone(warnings)).toEqual([`${NONE_THERE}a1, a2. For packets there in Basic: updateConnector with "flow": { "enabled": true }.`])
    const on = applyOps(doc, [{ op: 'updateConnector', connector: 'a1', flow: { enabled: true } }]).doc
    expect(on.edges.a1.flow?.enabled).toBe(true)
  })

  it('names twelve such connectors at the most and counts the rest', () => {
    const batch = Array.from({ length: 15 }, (_, i) => ({ op: 'connect', id: `a${i + 1}`, from: 'baker', to: 'taster', factory: { role: 'link' }, flow: true }))
    const [line] = saidOfNone(applyOps(bakery(), batch).warnings)
    expect(line).toContain('a11, a12 and 3 more. ')
  })

  it('says nothing of it where the connector is gone when the batch ends, and nothing in Basic', () => {
    const relation = { op: 'connect', id: 'a1', from: 'baker', to: 'taster', factory: { role: 'link' }, flow: true }
    expect(saidOfNone(applyOps(bakery(), [relation, { op: 'removeConnector', connector: 'a1' }]).warnings)).toEqual([])
    expect(saidOfNone(applyOps(bakery(), [relation], { interface: 'basic' }).warnings)).toEqual([])
  })
})

describe('true and false stand for "enabled" everywhere else', () => {
  it('false on a new connector', () => {
    expect(withLine(false).edges.way.flow).toEqual(withLine({ enabled: false }).edges.way.flow)
    expect(withLine(false).edges.way.flow?.enabled).toBe(false)
  })

  it.each([true, false])('%s in updateConnector and in "set" of updateWhere: the other words of the flow stay', (sent) => {
    const start = withLine({ enabled: !sent, speed: 90 })
    const one = applyOps(start, [{ op: 'updateConnector', connector: 'way', flow: sent }]).doc
    const many = applyOps(start, [{ op: 'updateWhere', connectors: {}, set: { flow: sent } }]).doc
    expect(one.edges.way.flow).toEqual({ enabled: sent, speed: 90 })
    expect(many.edges.way.flow).toEqual({ enabled: sent, speed: 90 })
  })
})

describe('any other value of "flow" is refused with the forms that it has', () => {
  const FORMS = 'of a connector is true, false or an object such as { "speed": 240 }'

  it.each([['on', '"on"'], [1, '1'], [['on'], 'a list']])('on a connector: %j', (sent, said) => {
    expect(refusal(bakery(), { op: 'connect', from: 'oven', to: 'shelf', flow: sent })).toBe(`ops[0] (connect): "flow" ${FORMS}, not ${said}.`)
    expect(refusal(withLine(), { op: 'updateWhere', connectors: {}, set: { flow: sent } })).toBe(`ops[0] (updateWhere): "set.flow" ${FORMS}, not ${said}.`)
  })

  it.each([true, false])('on a shape: %s', (sent) => {
    expect(refusal(bakery(), { op: 'addShape', kind: 'box', flow: sent })).toBe(`ops[0] (addShape): "flow" of a shape is an object such as { "role": "source" }, not ${sent}.`)
    expect(refusal(bakery(), { op: 'updateShape', shape: 'oven', flow: sent })).toBe(`ops[0] (updateShape): "flow" of a shape is an object such as { "role": "source" }, not ${sent}.`)
  })
})
