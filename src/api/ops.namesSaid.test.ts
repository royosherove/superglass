import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import { applyOps, createFromOps } from './ops'

/**
 * A what-if's name in three refusals of the operations and a scenario's name in two warnings are a stranger's
 * words in an answer that an agent and a terminal read: each is said as a message says any text, sixty units
 * of it at the most, with every mark that no person sees written out.
 */

/** A name with marks that a file keeps and no person sees: a turn of the line's direction and a mark of no width. */
const HIDDEN = 'Pay\u202ements\u200b'
const HIDDEN_SAID = '"Pay\\u202ements\\u200b"'

/**
 * A line from a ticket to a pull request and the scenario s1, which travels it in three steps, with one what-if
 * (w1): `scenario` and `whatIf` are the names as a file may hold them.
 */
function drawingWith(scenario: string, whatIf: string, more: readonly string[] = []): ArchDocument {
  const doc = createFromOps('Line', [
    { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
    { op: 'addShape', concept: 'claude-code', label: 'Coding agent' },
    { op: 'addShape', concept: 'ci-pipeline', label: 'CI' },
    { op: 'addShape', concept: 'pull-request', label: 'Pull request' },
    { op: 'connect', from: 'Ticket', to: 'Coding agent' },
    { op: 'connect', from: 'Coding agent', to: 'CI' },
    { op: 'connect', from: 'CI', to: 'Pull request' },
    { op: 'setScenario', scenario: 'Day', steps: ['Ticket -> Coding agent', 'Coding agent -> CI', 'CI -> Pull request'], whatIfs: ['First', ...more].map((name) => ({ name, changes: [] })) },
  ]).doc
  const [made] = doc.factory!.scenarios
  made.name = scenario
  made.whatIfs![0].name = whatIf
  return doc
}

function refusal(doc: ArchDocument, op: Record<string, unknown>): string {
  try {
    applyOps(doc, [op])
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

/** A second step that the drawing cannot take: the work is at the coding agent when the step starts at CI. */
const JUMP = { op: 'setScenario', scenario: 's1', steps: ['Ticket -> Coding agent', 'CI -> Pull request'] }
/** Takes away what the scenario's second step travels. */
const UNPLUG = { op: 'removeConnector', connector: { from: 'Coding agent', to: 'CI' } }

describe('a what-if’s name in a refusal of the operations', () => {
  it('has its unseen marks written out where a what-if to remove is not there', () => {
    expect(refusal(drawingWith('Day', HIDDEN), { op: 'setScenario', scenario: 's1', removeWhatIf: ['Nobody'] })).toContain(` Its what-ifs: ${HIDDEN_SAID} (w1). Nothing was removed.`)
  })

  it('has them written out where a what-if to adopt is not there', () => {
    expect(refusal(drawingWith('Day', HIDDEN), { op: 'adoptWhatIf', scenario: 's1', whatIf: 'Nobody' })).toContain(` Its what-ifs: ${HIDDEN_SAID} (w1).`)
  })

  it('has them written out where a scenario is full of what-ifs', () => {
    const others = Array.from({ length: FACTORY_LIMITS.whatIfs - 1 }, (_, index) => `Tried ${index + 2}`)
    const said = refusal(drawingWith('Day', HIDDEN, others), { op: 'setScenario', scenario: 's1', addWhatIf: { name: 'One more', changes: [] } })
    expect(said).toContain(` To change one it has, send "addWhatIf" with its name: ${HIDDEN_SAID}, "Tried 2", `)
  })
})

describe('a scenario’s name in a warning of the operations', () => {
  it('has its unseen marks written out where a step of the scenario that was set cannot happen', () => {
    const [warning] = applyOps(drawingWith(HIDDEN, 'First'), [JUMP]).warnings
    expect(warning.startsWith(`Scenario ${HIDDEN_SAID}: Step 2 `)).toBe(true)
  })

  it('has them written out where a batch leaves a scenario with a step that cannot happen', () => {
    expect(applyOps(drawingWith(HIDDEN, 'First'), [UNPLUG]).warnings).toEqual([`Scenario ${HIDDEN_SAID}: 1 of its steps cannot happen now.`])
  })

})

describe('an honest name in those five sentences', () => {
  it('reads to the letter', () => {
    const doc = drawingWith('A busy day', 'Two at B')
    expect(refusal(doc, { op: 'setScenario', scenario: 's1', removeWhatIf: ['Nobody'] })).toContain(' Its what-ifs: "Two at B" (w1). Nothing was removed.')
    expect(refusal(doc, { op: 'adoptWhatIf', scenario: 's1', whatIf: 'Nobody' })).toContain(' Its what-ifs: "Two at B" (w1).')
    expect(applyOps(doc, [JUMP]).warnings[0].startsWith('Scenario "A busy day": Step 2 ')).toBe(true)
    expect(applyOps(doc, [UNPLUG]).warnings).toEqual(['Scenario "A busy day": 1 of its steps cannot happen now.'])
  })
})
