import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../../api/ops'
import { describeFactory, describeScenario } from '../../api/factoryText'
import type { ArchDocument, Scenario } from '../../model/types'
import { readFactory } from '../engine'
import { toldAt } from '../engine/ways'
import { adviseFactory } from './advice'
import { callAlone } from './callAlone'

/**
 * A step that is a call and nothing else: the sentence "Step 6 starts at
 * Controller, but the work is at Controller then." is never said, for it names no fault. The drawings are
 * the small ones on which that sentence was met, written out here.
 */

const call = { role: 'call' }

/** The readers' drawing 1c: "Wrapped" has a diagram inside and a call of its own (e6) to "Inner target". */
const WRAPPED = [
  { op: 'addShape', kind: 'roundedBox', label: 'User', position: { x: 0, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Gateway', position: { x: 300, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Controller (switches payer)', position: { x: 600, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Account A', position: { x: 900, z: -150 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Account B', position: { x: 900, z: 150 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Audit', position: { x: 600, z: 300 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Wrapped', position: { x: 300, z: 300 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Inner target', position: { x: 0, z: 300 } },
  { op: 'connect', from: 'User', to: 'Gateway' },
  { op: 'connect', from: 'Gateway', to: 'Controller (switches payer)', label: 'asks', factory: call },
  { op: 'connect', from: 'Controller (switches payer)', to: 'Account A', label: 'closes', factory: call },
  { op: 'connect', from: 'Controller (switches payer)', to: 'Account B', label: 'opens', factory: call },
  { op: 'connect', from: 'Gateway', to: 'Wrapped' },
  { op: 'connect', from: 'Wrapped', to: 'Inner target', label: 'wcall', factory: call },
  { op: 'connect', from: 'Wrapped', to: 'Audit' },
  { op: 'connect', from: 'Audit', to: 'Account B', label: 'audits', factory: call },
  { op: 'createSubDiagram', shape: 'Wrapped', name: 'Inside Wrapped' },
  { op: 'addShape', diagram: 'Inside Wrapped', kind: 'roundedBox', label: 'In one', position: { x: 0, z: 0 } },
  { op: 'addShape', diagram: 'Inside Wrapped', kind: 'roundedBox', label: 'In two', position: { x: 300, z: 0 } },
  { op: 'connect', diagram: 'Inside Wrapped', from: 'In one', to: 'In two' },
]

/** The readers' drawing 1b: "User" starts work and has a call of its own (e6) to the controller. */
const SOURCE = [
  { op: 'addShape', kind: 'roundedBox', label: 'User', position: { x: 0, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Gateway', position: { x: 300, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Controller (switches payer)', position: { x: 600, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Account A', position: { x: 900, z: -150 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Account B', position: { x: 900, z: 150 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Bill', position: { x: 600, z: 300 } },
  { op: 'connect', from: 'User', to: 'Gateway' },
  { op: 'connect', from: 'Gateway', to: 'Controller (switches payer)' },
  { op: 'connect', from: 'Controller (switches payer)', to: 'Account A', label: 'closes', factory: call },
  { op: 'connect', from: 'Controller (switches payer)', to: 'Account B', label: 'opens', factory: call },
  { op: 'connect', from: 'Gateway', to: 'Bill', label: 'asks', factory: call },
  { op: 'connect', from: 'User', to: 'Controller (switches payer)', label: 'calls', factory: call },
]

const back = (connector: string): unknown => ({ connector, back: true })
const story = (scenario: string, steps: unknown[]): unknown => ({ op: 'setScenario', scenario, steps })
const told = (hops: unknown[]): unknown[] => hops.map((hop, index) => (Array.isArray(hop) ? { hops: hop, say: `step ${index + 1}` } : { hop, say: `step ${index + 1}` }))

/** Every scenario the readers and the critics sent, on its drawing. */
const READERS: Array<{ drawing: unknown[]; scenarios: Array<[name: string, hops: unknown[]]> }> = [
  {
    drawing: WRAPPED,
    scenarios: [
      ['N1 call inside a call, each a step', ['e1', 'e2', 'e3']],
      ['N2 call, then call inside it, back hops', ['e1', 'e2', 'e3', back('e3'), 'e4', back('e4'), back('e2')]],
      ['N3 shape with a diagram inside calls', ['e1', 'e5', 'e6']],
      ['N5 last shape calls', ['e1', 'e5', 'e7', 'e8']],
      ['N7 back hop and call in one step from a source', [['e1', back('e1')]]],
      ['The call as the last step', ['e1', 'e5', 'e7', back('e7'), 'e6']],
    ],
  },
  {
    drawing: SOURCE,
    scenarios: [
      ['V1 end shape then call', ['e1', 'e2', 'e3']],
      ['V2 call, back, call', ['e1', 'e2', 'e3', back('e3'), 'e4']],
      ['V3 call and back in one, then call alone', ['e1', 'e2', ['e3', back('e3')], 'e4']],
      ['V4 back then call in one step', ['e1', 'e2', 'e3', [back('e3'), 'e4']]],
      ['V5 back along hand-off then call', ['e1', 'e2', back('e2'), 'e5']],
      ['V6 arrives by a call, then calls', ['e6', 'e3']],
      ['V7 mid shape call then on', ['e1', 'e5', 'e2']],
      ['V8 same call twice', ['e1', 'e2', 'e3', 'e3']],
      ['V9 six steps', ['e1', 'e5', back('e5'), 'e2', 'e3', 'e4']],
    ],
  },
]

const drawing = (ops: unknown[], scenarios: Array<[string, unknown[]]>): { doc: ArchDocument; warnings: string[] } => {
  const made = createFromOps('Calls', ops)
  const set = applyOps(made.doc, scenarios.map(([name, hops]) => story(name, told(hops))))
  return { doc: set.doc, warnings: set.warnings }
}
const scenarioOf = (doc: ArchDocument, name: string): Scenario => doc.factory?.scenarios.find((one) => one.name === name) as Scenario
const N3 = 'N3 shape with a diagram inside calls'

describe('the sentence that contradicts itself is never said', () => {
  it('no answer for any scenario of the readers\' and the critics\' drawings says "starts at X, but the work is at X then"', () => {
    const contradicts = /starts at (.+), but the work is at \1 then/
    for (const { drawing: ops, scenarios } of READERS) {
      const { doc, warnings } = drawing(ops, scenarios)
      expect(describeFactory(doc)).not.toMatch(contradicts)
      for (const warning of warnings) expect(warning).not.toMatch(contradicts)
      for (const scenario of doc.factory?.scenarios ?? []) expect(describeScenario(doc, scenario), scenario.name).not.toMatch(contradicts)
      for (const scenario of doc.factory?.scenarios ?? []) for (const finding of adviseFactory(doc, readFactory(doc), scenario)) expect(finding.say).not.toMatch(contradicts)
    }
  })

  it('a call out of a shape with a diagram inside says the cause, in the same words in the factory\'s text, the scenario\'s and the operation\'s warning', () => {
    const { doc, warnings } = drawing(WRAPPED, [[N3, ['e1', 'e5', 'e6']]])
    const says = 'Step 3 is a call from Wrapped and nothing else, and Wrapped makes no call of its own in a run: it has a diagram inside, and the shapes inside do its work.'
    expect(describeFactory(doc)).toContain(says)
    expect(describeScenario(doc, scenarioOf(doc, N3))).toContain(`    - ${says}`)
    expect(warnings).toContain(`Scenario "${N3}": ${says}`)
  })

  it('a call out of the shape that starts work says that cause; the step after it keeps main\'s sentence, which is true there', () => {
    const { doc } = drawing(SOURCE, [['V6 arrives by a call, then calls', ['e6', 'e3']]])
    const text = describeFactory(doc)
    expect(text).toContain('Step 1 is a call from User and nothing else, and User makes no call of its own in a run: it starts work and hands it on at once.')
    expect(text).toContain('Step 2 starts at Controller (switches payer), but the work is at User then.')
  })

  it('a call alone out of an ordinary shape is a lawful step: no finding', () => {
    const { doc, warnings } = drawing(SOURCE, [['V1 end shape then call', ['e1', 'e2', 'e3']]])
    expect(warnings).toEqual([])
    expect(describeFactory(doc)).not.toContain('Step 3')
  })

  it('callAlone answers only where the told work stands at the start of the step and every hop from there is a call', () => {
    const { doc } = drawing(WRAPPED, [[N3, ['e1', 'e5', 'e6']]])
    const graph = readFactory(doc)
    const scenario = scenarioOf(doc, N3)
    const at = (place: number) => callAlone(graph, scenario.steps[place], toldAt(graph, scenario, place))
    expect(at(2)?.why).toBe('inside')
    expect(at(2)?.from.label).toBe('Wrapped')
    // A hand-off is no call, and a call from where the work does not stand is main's other case.
    expect(at(1)).toBeNull()
    expect(callAlone(graph, scenario.steps[2], toldAt(graph, scenario, 0))).toBeNull()
  })
})

describe('the fixes of a call alone are named only where they clear the finding', () => {
  /** The findings of one scenario on its drawing, as Build's "To fix" lists them. */
  const ofScenario = (doc: ArchDocument, scenario: string) => adviseFactory(doc, readFactory(doc), scenarioOf(doc, scenario)).filter((one) => 'scenario' in one.at)
  const fixesOf = (doc: ArchDocument, scenario: string) => ofScenario(doc, scenario).find((one) => one.code === 'stepCannotHappen')?.fixes ?? []
  const left = (doc: ArchDocument, scenario: string): number => ofScenario(doc, scenario).length

  it('the call in the middle: a caption at the shape, joined to the next step, or removed', () => {
    const { doc } = drawing(WRAPPED, [['Call then on', ['e1', 'e5', 'e6', 'e7']]])
    expect(fixesOf(doc, 'Call then on').map((fix) => fix.label)).toEqual(['Make it a caption at Wrapped', 'Join it to the next step', 'Remove the step'])
  })

  it('the call as the last step from that shape offers "Join it to the step before"', () => {
    const { doc } = drawing(WRAPPED, [[N3, ['e1', 'e5', 'e6']]])
    expect(fixesOf(doc, N3).map((fix) => fix.label)).toEqual(['Make it a caption at Wrapped', 'Join it to the step before', 'Remove the step'])
  })

  it('each fix, pressed, clears the finding and keeps the story\'s other steps', () => {
    for (const hops of [['e1', 'e5', 'e6', 'e7'], ['e1', 'e5', 'e6']]) {
      const { doc } = drawing(WRAPPED, [['Pressed', hops]])
      expect(left(doc, 'Pressed')).toBe(1)
      for (const fix of fixesOf(doc, 'Pressed')) {
        const draft = structuredClone(doc)
        fix.apply(draft)
        expect(left(draft, 'Pressed'), `${fix.label} on ${hops.join(' ')}`).toBe(0)
        const steps = scenarioOf(draft, 'Pressed').steps
        expect(steps.length, fix.label).toBe(fix.id === 'captionStep' ? hops.length : hops.length - 1)
        if (fix.id === 'captionStep') expect(steps[2]).toMatchObject({ hops: [], say: 'step 3', at: { node: doc.edges.e6.source.nodeId } })
        if (fix.id === 'joinNextStep') expect(steps[2]).toMatchObject({ hops: [{ edge: 'e6' }, { edge: 'e7' }], say: 'step 3 step 4' })
        if (fix.id === 'joinStepBefore') expect(steps[1]).toMatchObject({ hops: [{ edge: 'e5' }, { edge: 'e6' }], say: 'step 2 step 3' })
      }
    }
  })

  it('a call joined to a step that says the work starts again makes a step of two hops that does not say so, pressed and as operations', () => {
    const cases: Array<[hops: string[], beside: number, fix: string]> = [
      [['e1', 'e5', 'e6', 'e7'], 4, 'joinNextStep'],
      [['e1', 'e5', 'e6'], 2, 'joinStepBefore'],
    ]
    for (const [hops, beside, id] of cases) {
      const plain = drawing(WRAPPED, [['Joined', hops]]).doc
      // The told work stands at the shape that step leaves, so the field starts nothing and the call alone is found as before.
      const doc = applyOps(plain, [{ op: 'setScenario', scenario: 'Joined', setStep: { step: beside, startsAgain: true } }]).doc
      expect(scenarioOf(doc, 'Joined').steps[beside - 1].startsAgain).toBe(true)
      const fix = fixesOf(doc, 'Joined').find((one) => one.id === id)
      expect(fix, id).toBeDefined()
      const draft = structuredClone(doc)
      fix!.apply(draft)
      const joined = scenarioOf(draft, 'Joined').steps.filter((step) => step.hops.length === 2)
      expect(joined).toHaveLength(1)
      expect('startsAgain' in joined[0]).toBe(false)
      expect(left(draft, 'Joined')).toBe(0)
      // The line an agent reads takes the field off in the same "setStep", so the operation takes the second hop.
      expect(fix!.ops).toContain('"startsAgain": null')
      const ops = fix!.ops!.split(' then ').map((fields) => JSON.parse(`{ "op": "setScenario", "scenario": "Joined", ${fields} }`) as unknown)
      const sent = applyOps(doc, ops).doc
      const travelled = (told: ArchDocument) => scenarioOf(told, 'Joined').steps.map((step) => [step.id, step.hops, 'startsAgain' in step])
      expect(travelled(sent)).toEqual(travelled(draft))
    }
  })

  it('a call made a caption no longer says that the work starts again, pressed and as operations', () => {
    const plain = drawing(WRAPPED, [['Caption', ['e1', 'e5', 'e6', 'e7']]]).doc
    // The told work stands at the shape the call leaves, so the field starts nothing and the call alone is found as before.
    const doc = applyOps(plain, [{ op: 'setScenario', scenario: 'Caption', setStep: { step: 3, startsAgain: true } }]).doc
    const fix = fixesOf(doc, 'Caption').find((one) => one.id === 'captionStep')
    expect(fix).toBeDefined()
    const draft = structuredClone(doc)
    fix!.apply(draft)
    const sent = applyOps(doc, [JSON.parse(`{ "op": "setScenario", "scenario": "Caption", ${fix!.ops} }`) as unknown]).doc
    for (const made of [draft, sent]) {
      expect(scenarioOf(made, 'Caption').steps[2]).toMatchObject({ hops: [], say: 'step 3' })
      expect('startsAgain' in scenarioOf(made, 'Caption').steps[2]).toBe(false)
      expect(left(made, 'Caption')).toBe(0)
    }
    expect(fix!.ops).toContain('"startsAgain": null')
  })

  it('an agent makes the same three fixes with "setStep" and "removeSteps", as docs/api.md writes them', () => {
    const { doc } = drawing(WRAPPED, [['By an agent', ['e1', 'e5', 'e6', 'e7']]])
    const sent = (...ops: Array<Record<string, unknown>>): ArchDocument => applyOps(doc, ops.map((fields) => ({ op: 'setScenario', scenario: 'By an agent', ...fields }))).doc
    // A caption at the shape; the call joined to the next step; the call joined to the step before; the step removed.
    expect(left(sent({ setStep: { step: 3, hops: [], at: 'Wrapped' } }), 'By an agent')).toBe(0)
    expect(left(sent({ setStep: { step: 4, hops: ['e6', 'e7'] } }, { removeSteps: [3] }), 'By an agent')).toBe(0)
    expect(left(sent({ setStep: { step: 2, hops: ['e5', 'e6'] } }, { removeSteps: [3] }), 'By an agent')).toBe(0)
    expect(left(sent({ removeSteps: [3] }), 'By an agent')).toBe(0)
  })

  it('a step that cannot happen because the work is elsewhere keeps "Open the step in Story" and "Remove the step"', () => {
    const { doc } = drawing(SOURCE, [['Elsewhere', ['e1', 'e3']]])
    expect(describeFactory(doc)).toContain('Step 2 starts at Controller (switches payer), but the work is at Gateway then.')
    expect(fixesOf(doc, 'Elsewhere').map((fix) => fix.label)).toEqual(['Open the step in Story', 'Remove the step'])
  })
})
