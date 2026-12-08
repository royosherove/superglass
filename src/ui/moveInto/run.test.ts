import { describe, expect, it } from 'vitest'
import { adviseFactory } from '../../factory/advice'
import { checkScenario, readFactory, simulate } from '../../factory/engine'
import { applyMoveInto, readyMoveInto } from '../../model/moveInto'
import type { MoveIntoPlan } from '../../model/moveInto'
import type { ArchDocument, FactoryRun, ID, Scenario } from '../../model/types'
import { loadSample } from '../../samples'

/**
 * A run after shapes went into the diagram inside a shape: what the engine does on the documents a person
 * makes with the first moves they try. Where the engine does otherwise than a brief says, this file is the truth.
 */

function moved(doc: ArchDocument, going: readonly string[], into: string): { next: ArchDocument; plan: MoveIntoPlan } {
  const ready = readyMoveInto(doc, going.map((label) => named(doc, label)), named(doc, into))
  if (!ready) throw new Error('no plan')
  const next = structuredClone(doc)
  applyMoveInto(next, next, null, ready.plan, ready.ids)
  return { next, plan: ready.plan }
}

const named = (doc: ArchDocument, label: string): ID => Object.values(doc.nodes).find((node) => node.label.replace(/\s+/g, ' ') === label)?.id as ID
const sample = (id: string): ArchDocument => loadSample(id, 'classic') as ArchDocument
const scenario = (doc: ArchDocument, load: Scenario['load']): Scenario => doc.factory?.scenarios.find((one) => one.load === load) as Scenario
const run = (doc: ArchDocument, load: Scenario['load']): FactoryRun => simulate(readFactory(doc), scenario(doc, load))
/** How many times work moved along a connector in a run (one inside a shape as "shape/connector"). */
const carried = (of: FactoryRun, connector: string): number => of.spans.filter((span) => span.kind === 'move' && span.at === connector).length
const totals = (of: FactoryRun): number[] => [of.totals.started, of.totals.done, of.totals.failed, of.totals.open]
/** Build's list, "Show ideas" on, with no scenario chosen. */
const toFix = (doc: ArchDocument): string[] => adviseFactory(doc, readFactory(doc), undefined).map((finding) => `${finding.level} ${finding.code}: ${finding.say}`)
const goesInside = (doc: ArchDocument, label: string): boolean => readFactory(doc).stations.get(named(doc, label))?.inner !== undefined

describe('the owner\'s first try: "Evals" into "CI pipeline", which has a diagram ("AI software factory")', () => {
  const doc = sample('ai-software-factory')
  const { next, plan } = moved(doc, ['Evals'], 'CI pipeline')

  it('has three connectors, none to the target: all three end at "CI pipeline", nothing is removed and no story loses a hop', () => {
    expect(plan).toMatchObject({ makes: false, crossing: ['e_unit_tests_to_evals', 'e_evals_to_cd_pipeline', 'e_evals_to_coding_agent'], joined: [], gone: [], storySteps: 0, shared: 0, stalled: [] })
    expect(next.factory?.scenarios.map((one) => one.steps.length)).toEqual(doc.factory?.scenarios.map((one) => one.steps.length))
  })

  it('leaves the run whole: as many pieces are done, and work goes in at "Evals" and comes out by both of its ways', () => {
    const before = run(doc, 'stream')
    const after = run(next, 'stream')
    expect(totals(before)).toEqual([13, 11, 0, 2])
    expect(totals(after)).toEqual(totals(before))
    expect(carried(after, 'e_unit_tests_to_evals')).toBeGreaterThan(0)
    expect(after.spans.some((span) => span.kind === 'work' && span.at === 'n_ci_pipeline/n_evals')).toBe(true)
    // On to "Deploy pipeline", and back to "Coding agent" for what failed.
    expect(carried(after, 'e_evals_to_cd_pipeline')).toBeGreaterThan(0)
    expect(carried(after, 'e_evals_to_coding_agent')).toBeGreaterThan(0)
    // "CI pipeline" itself still passes work on and sends failed work back.
    expect(carried(after, 'e_ci_pipeline_to_unit_tests')).toBeGreaterThan(0)
    expect(carried(after, 'e_ci_pipeline_to_coding_agent')).toBeGreaterThan(0)
  })

  it('gives Build nothing new to fix and no story a step that cannot happen, and work went inside "CI pipeline" before', () => {
    expect(toFix(next)).toEqual(toFix(doc))
    for (const one of next.factory?.scenarios ?? []) expect(checkScenario(readFactory(next), one)).toEqual([])
    expect([goesInside(doc, 'CI pipeline'), goesInside(next, 'CI pipeline')]).toEqual([true, true])
  })
})

describe('case A: "Pull request" into "CI pipeline", which has no diagram ("Ticket to merged pull request")', () => {
  const doc = sample('ticket-to-pull-request')
  const { next, plan } = moved(doc, ['Pull request'], 'CI pipeline')

  it('sends work inside "CI pipeline" from now on: that is the sentence the message says', () => {
    expect([goesInside(doc, 'CI pipeline'), goesInside(next, 'CI pipeline')]).toEqual([false, true])
  })

  it('stops the run at "CI pipeline": it does no work of its own any more, so nothing ends "passed" or "failed" there', () => {
    const before = run(doc, 'stream')
    const after = run(next, 'stream')
    expect(totals(before)).toEqual([90, 83, 0, 7])
    expect([carried(before, 'e_ci_to_reviewer_agent'), carried(before, 'e_ci_to_agent')]).toEqual([113, 34])
    // Every piece ends at "CI pipeline" as done; only the story's own piece goes on to the review.
    expect(totals(after)).toEqual([90, 90, 0, 0])
    expect(carried(after, 'e_agent_to_pull_request')).toBe(90)
    expect([carried(after, 'e_ci_to_reviewer_agent'), carried(after, 'e_ci_to_agent')]).toEqual([1, 0])
    // The plan names those two before the letting go, so that the offer and the message can say it.
    expect(plan.stalled).toEqual([{ edge: 'e_ci_to_reviewer_agent', on: 'passed' }, { edge: 'e_ci_to_agent', on: 'failed' }])
  })

  it('and Build says nothing of it: the engine has no finding for a connector that leaves a shape with a diagram and waits for an outcome nothing inside gives', () => {
    expect(readFactory(next).problems).toEqual([])
    expect(toFix(next)).toEqual([])
  })

  it('the three steps that lost the connector keep their captions and are words alone, and each story still plays to its end', () => {
    const lost = (of: ArchDocument): string[] => (of.factory?.scenarios ?? []).flatMap((one) => one.steps).filter((step) => step.hops.length === 0).map((step) => step.title ?? '')
    expect(lost(doc)).toEqual([])
    expect(lost(next)).toEqual(['CI', 'CI', 'CI runs again'])
    for (const one of next.factory?.scenarios ?? []) expect(checkScenario(readFactory(next), one)).toEqual([])
    expect(totals(run(next, 'one'))).toEqual([1, 1, 0, 0])
  })

  it('case B, "Reviewer agent" into it as well: the same run, and Build then names the connector that waits in vain', () => {
    const second = moved(next, ['Reviewer agent'], 'CI pipeline').next
    expect(totals(run(second, 'stream'))).toEqual([90, 90, 0, 0])
    expect(toFix(second)).toEqual(['warning outcomeNeverGiven: The connector to Reviewer agent waits for passed, but Pull request never ends that way.'])
  })
})

describe('a drop that makes a diagram and leaves the run whole, and M9 with the engine: "Tools" into "Cloud computers" ("Ticket to merged pull request")', () => {
  const doc = sample('ticket-to-pull-request')
  const { next, plan } = moved(doc, ['Tools'], 'Cloud computers')

  it('makes the diagram, removes nothing and leaves no connector waiting in vain', () => {
    expect(plan).toMatchObject({ makes: true, crossing: ['e_agent_to_tools'], joined: [], gone: [], storySteps: 0, stalled: [] })
  })

  it('and "Checkpoint" into the diagram that is there then: the run is still the run it was', () => {
    const second = moved(next, ['Checkpoint'], 'Cloud computers')
    expect(second.plan).toMatchObject({ makes: false, crossing: ['e_agent_to_checkpoint'], gone: [], stalled: [] })
    for (const load of ['one', 'stream'] as const) expect(totals(run(second.next, load))).toEqual(totals(run(doc, load)))
    expect(carried(run(second.next, 'stream'), 'e_agent_to_checkpoint')).toBe(carried(run(doc, 'stream'), 'e_agent_to_checkpoint'))
    expect(toFix(second.next)).toEqual([])
  })

  it('the agent\'s call of its tools reads as a call still, so the run is the run it was and nothing is to fix', () => {
    expect(next.edges.e_agent_to_tools).toMatchObject({ target: { nodeId: 'n_computers', inside: 'n_tools' }, factory: { role: 'call' } })
    for (const load of ['one', 'stream'] as const) {
      expect(totals(run(next, load))).toEqual(totals(run(doc, load)))
      expect(carried(run(next, load), 'e_agent_to_tools')).toBe(carried(run(doc, load), 'e_agent_to_tools'))
    }
    expect(carried(run(doc, 'one'), 'e_agent_to_tools')).toBe(24)
    expect(toFix(next)).toEqual([])
    for (const one of next.factory?.scenarios ?? []) expect(checkScenario(readFactory(next), one)).toEqual([])
  })

  it('without the stored role the rules would read it as a use of "Cloud computers": no call is made and Build has a warning', () => {
    const bare = structuredClone(next)
    delete bare.edges.e_agent_to_tools.factory?.role
    expect(carried(run(bare, 'one'), 'e_agent_to_tools')).toBe(0)
    expect(toFix(bare)).toEqual(['warning usesWithoutUnits: Coding agent uses Cloud computers, which has no limit, so it is never short.'])
  })
})
