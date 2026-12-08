import { describe, expect, it } from 'vitest'
import { adviseFactory } from '../../factory/advice'
import { checkScenario, readFactory, simulate } from '../../factory/engine'
import { spansOf, story } from '../../factory/engine/testkit'
import { createDocument } from '../../model/defaults'
import { resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import type { ArchDocument, FactoryRun } from '../../model/types'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { line, link, MIDDLE, scenario, shape, wrapped, wrappedBefore } from './fixtures'

/** The shapes a piece of work was worked on at, in order, each with when: a shape inside "w" by its own id. */
function visits(run: FactoryRun, item = 0): string[] {
  return spansOf(run, { item, kind: 'work' })
    .filter((span) => span.at !== 'w')
    .map((span) => `${span.at.replace(/^w\//, '')} ${span.start}-${span.end} ${span.outcome ?? ''}`.trim())
}

const DAY_OF_WORK = scenario('stream', 'A working day', { load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 3 } })
const one = scenario('one', 'One piece of work')

describe('rule 6: what read one way still reads that way, tried with the engine', () => {
  it('the lead visits the four shapes inside the new shape in the order, and at the times, it did before', () => {
    const doc = line()
    const before = simulate(readFactory(doc), doc.factory!.scenarios[0])
    const { next } = wrapped(doc, MIDDLE)
    const graph = readFactory(next)
    expect(graph.stations.get('w')?.inner).toEqual({ entries: ['w/build'] })
    const after = simulate(graph, next.factory!.scenarios[0])
    expect(visits(before).map((visit) => visit.split(' ')[0])).toEqual(['ticket', 'build', 'lint', 'unit', 'integration', 'review'])
    expect(visits(after)).toEqual(visits(before))
    // The new shape's own visit spans the four, and the work leaves by its hand-off.
    expect(story(after)).toContain('work w 0-120 done > work w/build 0-30 done > move w/e2 30')
    expect(story(after)).toContain('work w/integration 90-120 done > move e5 120 > work review')
  })

  it('a stream ends with the same done and failed as a Step, and as a CI pipeline, which takes 4 at a time', () => {
    const totals = (doc: ArchDocument) => {
      const run = simulate(readFactory(doc), DAY_OF_WORK).totals
      return [run.started, run.done, run.failed, run.open]
    }
    // The line with its way back: failed work goes round inside, before the wrap and after it.
    const doc = line()
    const before = totals(doc)
    expect(before).toEqual([23, 18, 0, 5])
    expect(totals(wrapped(doc, MIDDLE).next)).toEqual(before)
    expect(totals(wrapped(doc, MIDDLE, { concept: 'ci-pipeline', label: 'CI pipeline' }).next)).toEqual(before)

    // No way back, and every piece of work fails at Integration tests: it has no way on and ends failed there;
    // inside the new shape it comes out as failed, and ends failed at the new shape, which has no way on either.
    const all = line()
    delete all.edges.back
    all.nodes.integration.factory = { outcomes: { failed: 1 } }
    const failing = totals(all)
    expect(failing[2]).toBe(failing[0])
    expect(totals(wrapped(all, MIDDLE).next)).toEqual(failing)
    expect(totals(wrapped(all, MIDDLE, { concept: 'ci-pipeline', label: 'CI pipeline' }).next)).toEqual(failing)

    // Where chance decides (one in five fails, no way back) the same number start and the draws fall otherwise:
    // another day of the same factory, not another factory. Pinned, so that it is said and not hoped.
    const chance = line()
    delete chance.edges.back
    const drawn = totals(chance)
    const drawnAfter = totals(wrapped(chance, MIDDLE).next)
    expect([drawn, drawnAfter]).toEqual([
      [23, 11, 7, 5],
      [23, 12, 9, 2],
    ])
  })

  it('a shape with no concept at the head of the wrapped shapes still works on what comes in', () => {
    const doc = createDocument('Head')
    shape(doc, 'start', 'trigger', 'Start', 0)
    shape(doc, 'plain', null, 'Sort', 300)
    shape(doc, 'next', 'step', 'Check', 600)
    shape(doc, 'end', 'step', 'File', 900)
    link(doc, 'a', 'start', 'plain')
    link(doc, 'b', 'plain', 'next')
    link(doc, 'c', 'next', 'end')
    doc.nodes.plain.factory = { takes: 45 }
    expect(resolveNodeFactory(doc, doc.nodes.plain).role).toBe('work')
    const { next, plan } = wrapped(doc, ['plain', 'next'])
    // Inside, nothing hands work to it any more: by the rules it would start work, and be passed at once.
    expect(plan.roles.nodes).toEqual({ plain: 'work' })
    expect(next.diagrams?.g1.nodes.plain.factory).toEqual({ takes: 45, role: 'work' })
    const bare = { ...next.diagrams!.g1, nodes: { ...next.diagrams!.g1.nodes, plain: { ...next.diagrams!.g1.nodes.plain, factory: { takes: 45 } } } }
    expect(resolveNodeFactory(bare, bare.nodes.plain).role).toBe('source')
    const before = simulate(readFactory(doc), one)
    const after = simulate(readFactory(next), one)
    expect(visits(before)).toEqual(['start 0-0', 'plain 0-45 done', 'next 45-75 done', 'end 75-105 done'])
    expect(visits(after)).toEqual(visits(before))
  })

  it('a rounded box as the new shape at the head of a line takes the work inside', () => {
    const doc = createDocument('No trigger')
    shape(doc, 'a', 'step', 'Draft', 0)
    shape(doc, 'b', 'step', 'Check', 300)
    shape(doc, 'c', 'step', 'File', 600)
    link(doc, 'ab', 'a', 'b')
    link(doc, 'bc', 'b', 'c')
    const before = simulate(readFactory(doc), one)
    const { next, plan } = wrapped(doc, ['a', 'b'], { kind: 'roundedBox', label: 'Writing' })
    // Nothing hands work to it and a hand-off leaves it: a basic shape there would start work, and send it on at once.
    expect(plan.shape.factory).toEqual({ role: 'work' })
    expect(next.nodes.w.factory).toEqual({ role: 'work' })
    const unstored: ArchDocument = { ...next, nodes: { ...next.nodes, w: { ...next.nodes.w, factory: undefined } } }
    expect(resolveNodeFactory(unstored, unstored.nodes.w).role).toBe('source')
    const graph = readFactory(next)
    expect(graph.stations.get('w')?.inner).toEqual({ entries: ['w/a'] })
    const after = simulate(graph, one)
    expect(story(after)).toBe('work w 0-60 done > work w/a 0-30 done > move w/ab 30 > work w/b 30-60 done > move bc 60 > work c 60-90 done')
    expect(visits(after)).toEqual(visits(before))
    expect(visits(after).map((visit) => visit.split(' ')[0])).toEqual(['a', 'b', 'c'])
    // A concept that does work needs nothing stored.
    expect(wrapped(doc, ['a', 'b']).plan.shape.factory).toBeUndefined()
  })

  it('on "Ticket to merged pull request" the lead passes Pull request, CI pipeline and Reviewer agent inside a Step as it did, and nothing new is to fix', () => {
    const doc = ticketToPullRequest('classic')
    const three = ['Pull request', 'CI pipeline', 'Reviewer agent'].map((label) => Object.values(doc.nodes).find((node) => node.label === label)!.id)
    const told = doc.factory!.scenarios[0]
    const graphBefore = readFactory(doc)
    const before = simulate(graphBefore, told)
    const { next, plan } = wrapped(doc, three)
    expect([plan.between.length, plan.crossing.length]).toEqual([2, 4])
    expect(plan.roles).toEqual({ edges: {}, nodes: {} })
    const graph = readFactory(next)
    const after = simulate(graph, next.factory!.scenarios[0])
    expect(visits(after)).toEqual(visits(before))
    expect(next.factory!.scenarios[0].steps).toHaveLength(told.steps.length)
    expect(checkScenario(graph, next.factory!.scenarios[0]).map((problem) => problem.code)).toEqual(checkScenario(graphBefore, told).map((problem) => problem.code))
    // The engine's own checks of the drawing: none is new.
    expect(graph.problems.map((problem) => problem.code).sort()).toEqual(graphBefore.problems.map((problem) => problem.code).sort())
  })

  it('on "Ticket to merged pull request" Build\'s list gains nothing after the three are wrapped, ideas included, in either scenario', () => {
    const doc = ticketToPullRequest('classic')
    const three = ['Pull request', 'CI pipeline', 'Reviewer agent'].map((label) => Object.values(doc.nodes).find((node) => node.label === label)!.id)
    const { next } = wrapped(doc, three)
    const rows = (of: ArchDocument, index?: number): string[] => adviseFactory(of, readFactory(of), index === undefined ? undefined : of.factory!.scenarios[index]).map((finding) => `${finding.level} ${finding.code}: ${finding.say}`)
    // With no scenario and with each: the list after the wrap is the list before it, "Show ideas" on.
    expect(rows(next)).toEqual(rows(doc))
    for (const index of [0, 1]) expect(rows(next, index)).toEqual(rows(doc, index))
    // With nothing said, as a wrap was written before, it gained one idea that was not so: "Sent back to nowhere"
    // of the Reviewer agent, whose changed work a connector of the diagram outside takes.
    const old = wrappedBefore(doc, three).next
    expect(rows(old).filter((row) => !rows(doc).includes(row))).toEqual([
      'hint softOutcomeLost: Reviewer agent can send work back as changed, but no connector takes changed work, so the work would end there as if it were done.',
    ])
    // In a day's stream every piece the Reviewer agent sends back as changed moves on along the connector that
    // comes out of it, to the Coding agent.
    const reviewer = three[2]
    const run = simulate(readFactory(next), next.factory!.scenarios[0])
    const changed = spansOf(run, { kind: 'work', at: `w/${reviewer}` }).filter((span) => span.outcome === 'changed')
    expect(changed.length).toBeGreaterThan(0)
    for (const span of changed) {
      const moves = run.spans.filter((one) => one.item === span.item && one.kind === 'move' && one.start >= span.end)
      expect(moves[0]?.at).toBe('e_reviewer_agent_to_agent')
    }
  })

  it('a connector two shapes away whose role turns on a wrapped shape reads as it did', () => {
    const doc = createDocument('Cascade')
    shape(doc, 'ticket', 'new-ticket', 'Ticket', 0)
    shape(doc, 'agent', 'ephemeral-agent', 'Agent', 300)
    shape(doc, 'gateway', 'llm-gateway', 'Gateway', 600)
    shape(doc, 'model', 'bedrock', 'Model', 900)
    shape(doc, 'pr', 'pull-request', 'Pull request', 1200)
    link(doc, 'a', 'ticket', 'agent')
    link(doc, 'b', 'agent', 'gateway')
    link(doc, 'c', 'gateway', 'model')
    link(doc, 'd', 'model', 'pr')
    const roles = (of: ArchDocument, ids: string[]) => ids.map((id) => resolveEdgeFactory(of, of.edges[id]).role)
    // The model is handed work because it hands work on to the pull request, and so is the gateway.
    expect(roles(doc, ['a', 'b', 'c', 'd'])).toEqual(['flow', 'flow', 'flow', 'flow'])
    const { next, plan } = wrapped(doc, ['model', 'pr'], { concept: 'bedrock', label: 'Model' })
    // A model that hands nothing on is called: by the rules the two connectors before it would be calls now.
    expect(plan.crossing).toEqual(['c'])
    expect(plan.roles.edges).toEqual({ b: 'flow', c: 'flow' })
    expect(next.edges.b.factory).toEqual({ role: 'flow' })
    expect(roles(next, ['a', 'b', 'c'])).toEqual(['flow', 'flow', 'flow'])
    const unstored: ArchDocument = { ...next, edges: { ...next.edges, b: { ...next.edges.b, factory: undefined }, c: { ...next.edges.c, factory: undefined } } }
    expect(roles(unstored, ['b', 'c'])).toEqual(['call', 'call'])
    // The connector that went inside reads as it did, with nothing stored.
    expect(next.diagrams?.g1.edges.d.factory).toBeUndefined()
    expect(resolveEdgeFactory(next.diagrams!.g1, next.diagrams!.g1.edges.d).role).toBe('flow')
  })
})
