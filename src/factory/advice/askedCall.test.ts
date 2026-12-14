import { describe, expect, it } from 'vitest'
import { createFromOps } from '../../api/ops'
import type { ArchDocument } from '../../model/types'
import { readFactory } from '../engine/graph'
import type { Station } from '../engine/types'
import { askedCall, behindAskedCallSays } from './askedCall'

const DESK = { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' }
const OWNER = { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' }
const EACH_WAY = [
  { op: 'connect', id: 'e1', from: 'desk', to: 'owner' },
  { op: 'connect', id: 'e2', from: 'owner', to: 'desk' },
]

const drawn = (ops: readonly unknown[]): ArchDocument => createFromOps('Rows', ops).doc
const named = (shape: Station): string => `[${shape.label}]`

/** What is said of a step of the drawing's one scenario, by the step's number. */
function behind(doc: ArchDocument, step: number): string | null {
  const scenario = doc.factory!.scenarios![0]
  return behindAskedCallSays(doc, readFactory(doc), scenario.id, scenario.steps[step - 1].id, named)
}

describe('a connector that is a call because an agent asks a person or a channel', () => {
  it('is one that stores no role, from an agent to a person who hands work on to no other shape', () => {
    const doc = drawn([DESK, OWNER, ...EACH_WAY, { op: 'addShape', id: 'brain', concept: 'bedrock' }, { op: 'connect', id: 'e3', from: 'desk', to: 'brain' }, { op: 'connect', id: 'e4', from: 'desk', to: 'owner', factory: { role: 'call' } }])
    expect(['e1', 'e2', 'e3', 'e4'].filter((id) => askedCall(doc, doc.edges[id]))).toEqual(['e1'])
  })

  it('is none once the person hands work on', () => {
    const doc = drawn([DESK, OWNER, EACH_WAY[0], { op: 'addShape', id: 'next', concept: 'agent' }, { op: 'connect', id: 'e3', from: 'owner', to: 'next' }])
    expect(askedCall(doc, doc.edges.e1)).toBe(false)
  })
})

describe('what is said of a step of a story that waits behind such a connector', () => {
  it('names the connector with its two shapes as the caller names a shape, and the operation that makes it a hand-off', () => {
    const doc = drawn([DESK, OWNER, ...EACH_WAY, { op: 'setScenario', scenario: 'Each way', steps: [{ hop: 'e1' }, { hop: 'e2' }] }])
    expect(behind(doc, 2)).toBe('e1 ([Front desk] to [Owner]) is a call in a run, so the work stays at [Front desk]: { "op": "updateConnector", "connector": "e1", "factory": { "role": "flow" } } makes it a hand-off.')
  })

  it('names the diagram of a connector that stands in a diagram inside a shape', () => {
    const inside = [DESK, OWNER, ...EACH_WAY].map((op) => ({ ...op, diagram: 'g1' }))
    const doc = drawn([{ op: 'addShape', id: 'box', concept: 'agent', label: 'Box' }, { op: 'createSubDiagram', shape: 'box' }, ...inside, { op: 'setScenario', scenario: 'Inside', steps: [{ hop: { connector: 'e1', diagram: 'g1' } }, { hop: { connector: 'e2', diagram: 'g1' } }] }])
    expect(behind(doc, 2)).toBe('e1 ([Front desk] to [Owner]) is a call in a run, so the work stays at [Front desk]: { "op": "updateConnector", "connector": "e1", "diagram": "g1", "factory": { "role": "flow" } } makes it a hand-off.')
  })

  it('is nothing for a step that starts where the work stands, and for one whose start no such connector leads to', () => {
    const doc = drawn([DESK, OWNER, ...EACH_WAY, { op: 'addShape', id: 'far', concept: 'agent', label: 'Far desk' }, { op: 'connect', id: 'e3', from: 'far', to: 'owner' }, { op: 'setScenario', scenario: 'Jump', steps: [{ hop: 'e1' }, { hop: 'e3' }] }])
    expect([behind(doc, 1), behind(doc, 2)]).toEqual([null, null])
  })
})
