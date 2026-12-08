import { describe, expect, it } from 'vitest'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { applyOps } from './ops'

/**
 * A batch that sets no scenario and takes away what a step of one takes answers with that scenario's name:
 * whoever asked for the change (an agent that reads nothing back) learns of the story from the answer alone.
 */
const TICKET = 'A ticket becomes a merged pull request'
const RED_ONCE = '…and CI goes red once'
const UNPLUG = { op: 'removeConnector', connector: { from: 'Pull request', to: 'CI pipeline' } }
const BESIDE = { op: 'addShape', label: 'Security scan', layer: 'The line', position: { x: 0, z: -240 } }
const namesAScenarioLeft = (warning: string) => warning.endsWith('of its steps cannot happen now.')

describe('a batch that leaves a scenario with more steps that cannot happen than it had', () => {
  it('names each such scenario once, with how many of its steps cannot happen now', () => {
    expect(applyOps(ticketToPullRequest(), [UNPLUG]).warnings).toEqual([
      `Scenario "${TICKET}": 3 of its steps cannot happen now.`,
      `Scenario "${RED_ONCE}": 5 of its steps cannot happen now.`,
    ])
  })

  it('says nothing where the batch takes nothing that a step takes', () => {
    expect(applyOps(ticketToPullRequest(), [BESIDE]).warnings).toEqual([])
  })

  it('says nothing again of a scenario that stood so before the batch and is no worse after it', () => {
    const left = applyOps(ticketToPullRequest(), [UNPLUG]).doc
    expect(applyOps(left, [BESIDE]).warnings).toEqual([])
  })

  it('leaves a scenario that the batch itself set to its own sentences, step by step', () => {
    const jumps = { op: 'setScenario', scenario: RED_ONCE, steps: [{ hop: 'New ticket -> Coding agent', say: 'A ticket comes in.' }, { hop: 'CI pipeline -> Reviewer agent', say: 'It is reviewed.' }] }
    const { warnings } = applyOps(ticketToPullRequest(), [jumps])
    expect(warnings.some((warning) => warning.startsWith(`Scenario "${RED_ONCE}": `))).toBe(true)
    expect(warnings.filter(namesAScenarioLeft)).toEqual([])
  })
})
