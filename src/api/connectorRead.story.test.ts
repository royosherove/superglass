import { describe, expect, it } from 'vitest'
import { factoryReport } from './factory'
import { describeFactory, describeScenario } from './factoryText'
import { itByTheClock, quickestOf } from '../testing/time'
import { applyOps, createFromOps } from './ops'

/**
 * A step of a story that cannot happen because the told work stayed behind a connector from an agent to a
 * person or a channel that a run reads as a call: where an agent reads of the step, one line names that
 * connector and the operation that makes it a hand-off.
 */

const DRAWING = [
  { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
  { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' },
  { op: 'connect', id: 'e1', from: 'desk', to: 'owner' },
  { op: 'connect', id: 'e2', from: 'owner', to: 'desk' },
]

const STORY = { op: 'setScenario', scenario: 'Each way', steps: [{ hop: 'e1' }, { hop: 'e2' }] }

const BEHIND = 'e1 ("Front desk" to "Owner") is a call in a run, so the work stays at "Front desk": { "op": "updateConnector", "connector": "e1", "factory": { "role": "flow" } } makes it a hand-off.'

const STEP_CANNOT = 'Step 2 cannot happen: it starts at Owner, which the work has not reached at that point of the story. Move the step, add the step that brings the work there, or start the work again there.'

/** After the sentence of a step that it would cure: the operation that starts the work again at the shape the step leaves. */
const again = (step: string): string => `To start the work again there: { "op": "setScenario", "scenario": "s1", "setStep": { "step": "${step}", "startsAgain": true } }.`

describe('a step that starts behind a connector read as a call from an agent to a person', () => {
  const told = createFromOps('Rows', [...DRAWING, STORY])
  const scenario = told.doc.factory!.scenarios!.find((one) => one.name === 'Each way')!

  it('names the connector and the operation after the sentence of the step, in the warnings of the batch', () => {
    expect(told.warnings).toEqual([`Scenario "Each way": ${STEP_CANNOT} ${again('st2')} ${BEHIND}`])
  })

  it('says the same line under the finding of the step: in the text of the scenario, in the list of what is to fix and in "ops" of the problem', () => {
    const finding = [`    - Step 2 starts at Owner, but the work is at Front desk then.`, '      Fixes: "Open the step in Story" · "Start the work again at Owner" · "Remove the step"', `      ${again('st2')} ${BEHIND}`].join('\n')
    expect(describeScenario(told.doc, scenario)).toContain(finding)
    expect(describeFactory(told.doc)).toContain(BEHIND)
    const problem = factoryReport(told.doc).problems.find((one) => one.code === 'stepCannotHappen')
    expect(problem).toMatchObject({ say: 'Step 2 starts at Owner, but the work is at Front desk then.', fixes: ['Open the step in Story', 'Start the work again at Owner', 'Remove the step'], ops: `${again('st2')} ${BEHIND}` })
  })

  it('names an operation that does what it says: after it the step can happen', () => {
    const cured = applyOps(told.doc, [{ op: 'updateConnector', connector: 'e1', factory: { role: 'flow' } }, STORY])
    expect(cured.warnings).toEqual([])
    expect(factoryReport(cured.doc).problems.filter((one) => one.code === 'stepCannotHappen')).toEqual([])
  })
})

describe('a step that cannot happen for another reason reads as it did', () => {
  it('where no connector leads to its start from where the work stands', () => {
    const told = createFromOps('Rows', [...DRAWING, { op: 'addShape', id: 'far', concept: 'agent', label: 'Far desk' }, { op: 'connect', id: 'e3', from: 'far', to: 'owner' }, { op: 'removeConnector', connector: 'e1' }, { op: 'setScenario', scenario: 'Jump', steps: [{ hop: 'e3' }, { hop: 'e2' }, { hop: 'e3' }] }])
    expect(told.warnings).toEqual([`Scenario "Jump": Step 3 cannot happen: it starts at Far desk, which the work has not reached at that point of the story. Move the step, add the step that brings the work there, or start the work again there. ${again('st3')}`])
    expect(factoryReport(told.doc).problems.find((one) => one.code === 'stepCannotHappen')?.ops).toBe(again('st3'))
  })

  it('where the connector behind it stores its role', () => {
    const told = createFromOps('Rows', [...DRAWING.slice(0, 2), { ...DRAWING[2], factory: { role: 'call' } }, DRAWING[3], STORY])
    expect(told.warnings).toEqual([`Scenario "Each way": ${STEP_CANNOT} ${again('st2')}`])
  })

  it('where the connector behind it is a call into a model', () => {
    const model = [DRAWING[0], { op: 'addShape', id: 'brain', concept: 'bedrock', label: 'Brain' }, { op: 'addShape', id: 'next', concept: 'agent', label: 'Next desk' }, { op: 'connect', id: 'e1', from: 'desk', to: 'brain' }, { op: 'connect', id: 'e2', from: 'brain', to: 'desk' }]
    const told = createFromOps('Rows', [...model, { op: 'setScenario', scenario: 'To the model', steps: [{ hop: 'e1' }, { hop: 'e2' }] }])
    expect(told.warnings.join(' ')).not.toContain('updateConnector')
  })
})

describe('a long story of steps that cannot happen and wait behind no such connector', () => {
  const drawing = createFromOps('Rows', [...DRAWING, { op: 'addShape', id: 'far', concept: 'agent', label: 'Far desk' }, { op: 'connect', id: 'e3', from: 'far', to: 'desk' }]).doc
  const told = (steps: number) => () => applyOps(drawing, [{ op: 'setScenario', scenario: 'Again', steps: Array.from({ length: steps }, () => ({ hop: 'e3' })) }])

  it('says 200 warnings of a story of 400 such steps', () => {
    expect(told(400)().warnings).toHaveLength(200)
  })

  itByTheClock('is not asked where the told work stands for each step: eight times the steps take under 32 times the time', () => {
    expect(quickestOf(3, told(400))).toBeLessThan(quickestOf(3, told(50)) * 32)
  })
})
