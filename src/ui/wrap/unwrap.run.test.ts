import { describe, expect, it } from 'vitest'
import { adviseFactory } from '../../factory/advice'
import { checkScenario, readFactory, simulate } from '../../factory/engine'
import { spansOf, story } from '../../factory/engine/testkit'
import { createDocument } from '../../model/defaults'
import { footprintBounds, rectsIntersect } from '../../model/geometry'
import type { ArchDocument, FactoryRun, ID } from '../../model/types'
import { applyUnwrap, planUnwrap, unwrapRefusal, wayOutFor } from '../../model/unwrap'
import type { UnwrapPlan } from '../../model/unwrap'
import { loadSample } from '../../samples'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { unwrapHints } from './commands'
import { line, link, MIDDLE, scenario, shape, wrapped, wrappedBefore } from './fixtures'
import { asRead } from './words'

/** The document after the Unwrap of a shape of its main diagram, as the command plans it (the way in and the way out from the engine and the drawing). */
function unwrapped(doc: ArchDocument, id: ID = 'w'): { next: ArchDocument; plan: UnwrapPlan } {
  const at = doc.nodes[id]
  const inner = doc.diagrams?.[at.explodesTo as ID]
  if (!inner) throw new Error('no diagram inside')
  const plan = planUnwrap(doc, doc, id, { ...unwrapHints(doc, at, inner), exitFor: wayOutFor(doc, inner, asRead(inner, Object.keys(inner.nodes))), grid: doc.settings.snapToGrid ? doc.settings.gridSize : undefined })
  if (!plan) throw new Error(`no plan: ${unwrapRefusal(doc, doc, id)}`)
  const next: ArchDocument = structuredClone(doc)
  applyUnwrap(next, next, null, plan)
  return { next, plan }
}

const byLabel = (doc: ArchDocument, label: string): ID => {
  const found = Object.values(doc.nodes).find((node) => node.label.replace(/\s+/g, ' ').trim() === label)
  if (!found) throw new Error(`No shape "${label}"`)
  return found.id
}
/** Started, done, failed, open, and the hours the run took to one decimal. */
const figures = (run: FactoryRun): number[] => [run.totals.started, run.totals.done, run.totals.failed, run.totals.open, Math.round(run.ended / 360) / 10]
const one = scenario('one', 'One piece of work')

describe('wrap, then Unwrap: a run goes as it went before the wrap', () => {
  it('"Ticket, Build, Lint, Unit tests, Integration tests, Review": the document is back and its story plays to the last step', () => {
    const doc = line()
    const { next } = unwrapped(wrapped(doc, MIDDLE).next)
    expect(next).toEqual(doc)
    const told = next.factory!.scenarios[0]
    expect(checkScenario(readFactory(next), told)).toEqual([])
    const before = simulate(readFactory(doc), doc.factory!.scenarios[0])
    const after = simulate(readFactory(next), told)
    expect(story(after)).toBe(story(before))
    expect([...new Set(after.spans.filter((span) => span.step !== undefined).map((span) => span.step))]).toEqual(['s1', 's2', 's3', 's4', 's5'])
    // A day's stream too: the ids are back, so chance falls as it fell.
    const day = scenario('stream', 'A working day', { load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 3 } })
    expect(figures(simulate(readFactory(next), day))).toEqual(figures(simulate(readFactory(doc), day)))
    expect(figures(simulate(readFactory(doc), day))).toEqual([23, 18, 0, 5, 8])
  })

  it('on the reference, Lead agent, Task board and Swarm: the three are back where they stood and every scenario ends as before the wrap, to the hour', () => {
    const doc = agentPlatform('classic')
    const three = ['Lead agent', 'Task board', 'Swarm'].map((label) => byLabel(doc, label))
    const { next, plan } = unwrapped(wrapped(doc, three).next)
    expect(plan.moved).toBe(false)
    expect(plan.unsaid).toEqual({ arriving: 0, leaving: 0 })
    expect(plan.layersAdded).toEqual([])
    for (const id of three) expect(next.nodes[id]).toEqual(doc.nodes[id])
    // Every shape, layer and scenario is as it was. Of the connectors, all but Lead agent's five that left east
    // toward a bend point inside the box round the three: that bend point is not given back. Their side is: at
    // the new shape they left west (rule 4 as amended), and at Lead agent again the side that faces the bend
    // point they keep is the east side they had.
    // And the connector from Conversation, in one bend point too: its last one stood straight above Lead agent,
    // which is behind for the new shape (the connector would run out to it and straight back), so the wrap took
    // it. The model's Unwrap does not give bend points back (the command does, for a wrap of its session).
    const loose = ['e_lead_to_post', 'e_lead_to_ask', 'e_lead_to_llm_gateway', 'e_lead_to_tool_gateway', 'e_lead_to_computers']
    const differing = Object.keys(doc.edges).filter((id) => JSON.stringify(sorted(next.edges[id])) !== JSON.stringify(sorted(doc.edges[id])))
    expect(differing).toEqual(['e_conversation_to_lead', ...loose])
    expect(next.edges.e_conversation_to_lead).toEqual({ ...doc.edges.e_conversation_to_lead, waypoints: doc.edges.e_conversation_to_lead.waypoints?.slice(0, -1) })
    expect(doc.edges.e_conversation_to_lead.waypoints?.at(-1)).toEqual({ x: doc.nodes.n_lead.position.x, z: -290 })
    for (const id of loose) {
      expect(next.edges[id].source).toEqual({ nodeId: 'n_lead', side: 'e' })
      expect(next.edges[id].source).toEqual(doc.edges[id].source)
      expect(next.edges[id].waypoints).toEqual(doc.edges[id].waypoints?.slice(1))
      expect({ ...next.edges[id], waypoints: doc.edges[id].waypoints, factory: doc.edges[id].factory }).toEqual(doc.edges[id])
    }
    const but = structuredClone(doc)
    for (const id of ['e_conversation_to_lead', ...loose]) but.edges[id] = { ...next.edges[id] }
    // The two roles the wrap stored (an agent's connectors to a post and to a person, read as calls) stay stored.
    expect(next.edges.e_lead_to_post.factory).toMatchObject({ role: 'call' })
    expect(next).toEqual(but)
    expect(next.diagrams).toEqual(doc.diagrams)

    const graph = readFactory(next)
    expect(graph.problems).toEqual(readFactory(doc).problems)
    doc.factory!.scenarios.forEach((scenarioBefore, index) => {
      const now = next.factory!.scenarios[index]
      expect(now).toEqual(scenarioBefore)
      expect(figures(simulate(graph, now)), scenarioBefore.name).toEqual(figures(simulate(readFactory(doc), scenarioBefore)))
      expect(checkScenario(graph, now), scenarioBefore.name).toEqual([])
      expect(adviseFactory(next, graph, now).map((finding) => `${finding.code}: ${finding.say}`), scenarioBefore.name).toEqual(adviseFactory(doc, readFactory(doc), scenarioBefore).map((finding) => `${finding.code}: ${finding.say}`))
    })
    const swarm = next.factory!.scenarios.find((scenarioNow) => scenarioNow.name === 'A thousand agents on a hundred computers')!
    expect(figures(simulate(graph, swarm))).toEqual([1000, 1000, 0, 0, 2.4])
  })

  it('"Ticket to merged pull request": wrapped, "…and CI goes red once" shows CI pipeline failed inside; unwrapped, both stories play to their last step as before', () => {
    const doc = ticketToPullRequest('classic')
    const three = ['Pull request', 'CI pipeline', 'Reviewer agent'].map((label) => byLabel(doc, label))
    const ci = byLabel(doc, 'CI pipeline')
    const made = wrapped(doc, three).next
    const red = made.factory!.scenarios[1]
    const inside = simulate(readFactory(made), red, { part: 'lead' })
    expect(spansOf(inside, { item: 0, kind: 'work', at: `w/${ci}` }).map((span) => span.outcome)).toEqual(['failed', 'passed'])
    expect(checkScenario(readFactory(made), red)).toEqual([])
    const { next } = unwrapped(made)
    for (const index of [0, 1]) {
      const told = next.factory!.scenarios[index]
      expect(told).toEqual(doc.factory!.scenarios[index])
      expect(checkScenario(readFactory(next), told)).toEqual([])
      expect(story(simulate(readFactory(next), told, { part: 'lead' }))).toBe(story(simulate(readFactory(doc), doc.factory!.scenarios[index], { part: 'lead' })))
    }
  })
})

/** A connector with its keys in one order, so that two can be compared as text. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, one]) => one !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, one]) => [key, sorted(one)]))
  return value
}

describe('ways of equal standing: the order of the record decides which is first (U10)', () => {
  /** Start, Sort, then two hand-offs of Sort for one outcome and one share: to Check, which is wrapped with Sort, and to File, which stays. */
  function fork(first: 'inside' | 'outside', sends?: 'all'): ArchDocument {
    const doc = createDocument('Fork')
    shape(doc, 'start', 'trigger', 'Start', 0)
    shape(doc, 'a', 'step', 'Sort', 300)
    shape(doc, 'b', 'step', 'Check', 600, -150)
    shape(doc, 'c', 'step', 'File', 600, 150)
    link(doc, 'in', 'start', 'a')
    if (first === 'inside') link(doc, 'ab', 'a', 'b')
    link(doc, 'ac', 'a', 'c')
    if (first === 'outside') link(doc, 'ab', 'a', 'b')
    if (sends) doc.nodes.a.factory = { sends }
    return doc
  }
  const toCheck = 'work start 0 > move in 0 > work a 0-30 done > move ab 30 > work b 30-60 done'
  const toFile = 'work start 0 > move in 0 > work a 0-30 done > move ac 30 > work c 30-60 done'
  const ran = (doc: ArchDocument): string => story(simulate(readFactory(doc), one)).replaceAll('w/', '').replace(' > work w 0-60 done', '')

  it('the way that stays inside listed first: the same before and wrapped; after Unwrap it stands last in the record, and the other is first', () => {
    const doc = fork('inside')
    const made = wrapped(doc, ['a', 'b']).next
    const { next } = unwrapped(made)
    expect(next).toEqual(doc)
    expect([ran(doc), ran(made), ran(next)]).toEqual([toCheck, toCheck, toFile])
    expect(Object.keys(next.edges)).toEqual(['in', 'ac', 'ab'])
  })

  it('the way that leaves listed first: wrapped, the one inside comes first (the dialog says so); after Unwrap it is as before the wrap', () => {
    const doc = fork('outside')
    const made = wrapped(doc, ['a', 'b']).next
    const { next } = unwrapped(made)
    expect(next).toEqual(doc)
    expect([ran(doc), ran(made), ran(next)]).toEqual([toFile, toCheck, toFile])
  })

  it('a shape that sends to all its ways: the same work at the same shapes before, wrapped and unwrapped, in either order', () => {
    const visits = (doc: ArchDocument): string[] =>
      simulate(readFactory(doc), one)
        .spans.filter((span) => span.kind === 'work' && span.at !== 'w')
        .map((span) => `${span.at.replace(/^w\//, '')} ${span.start}-${span.end}`)
        .sort()
    for (const first of ['inside', 'outside'] as const) {
      const doc = fork(first, 'all')
      const made = wrapped(doc, ['a', 'b']).next
      expect([visits(made), visits(unwrapped(made).next)]).toEqual([visits(doc), visits(doc)])
      expect(visits(doc)).toEqual(['a 0-30', 'b 30-60', 'c 30-60', 'start 0-0'])
    }
  })
})

describe('a diagram that was drawn inside a shape comes out', () => {
  it('"AI software factory", CI pipeline: nine shapes beside where it stood, on a layer "Checks", and its three connectors at the way in and the way out', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    const ci = byLabel(doc, 'CI pipeline')
    const { next, plan } = unwrapped(doc, ci)
    const came = plan.shapes.map((entry) => entry.id)
    expect(came).toHaveLength(9)
    expect(next.nodes[ci]).toBeUndefined()
    expect(next.diagrams?.g_inside_ci).toBeUndefined()
    expect(Object.keys(next.diagrams ?? {}).sort()).toEqual(['g_inside_agent', 'g_inside_pipeline'])
    // U3: they reach 600 units to either side of their middle and CI pipeline stood between Source control and
    // Unit tests, 240 apart: moved as one block, and no footprint of the nine overlaps a footprint that stays.
    expect(plan.moved).toBe(true)
    const mine = new Set(came)
    const staying = Object.values(next.nodes).filter((node) => !mine.has(node.id) && node.kind !== 'zone')
    const overlaps = came.flatMap((id) => staying.filter((other) => rectsIntersect(footprintBounds(next.nodes[id]), footprintBounds(other))).map((other) => `${id} on ${other.id}`))
    expect(overlaps).toEqual([])
    expect(plan.move).toEqual({ x: -180, z: 980 })
    // On the grid still (the diagram snaps at 20).
    for (const id of came) expect([next.nodes[id].position.x % 20, next.nodes[id].position.z % 20].map(Math.abs)).toEqual([0, 0])
    // U2: a layer "Checks", right above Delivery, where CI pipeline stood.
    expect(next.layers.map((layer) => layer.name)).toEqual(['Delivery', 'Checks', 'Models and context', 'Agents', 'People and channels'])
    expect(new Set(came.map((id) => next.nodes[id].layerId))).toEqual(new Set([next.layers[1].id]))
    // U5: none of its connectors said a shape inside. The one from Source control ends where the app let work in;
    // the one to Unit tests starts at the last shape inside that no hand-off leaves; the one to Coding agent
    // waits for failed work, and starts where work ends as failed inside: "Failed build". On no side.
    expect(plan.unsaid).toEqual({ arriving: 1, leaving: 2 })
    expect([next.nodes[plan.entry].label, next.nodes[plan.exit].label].map((label) => label.replace(/\s+/g, ' '))).toEqual(['PR event', 'Ready for review'])
    expect(next.edges.e_source_control_to_ci_pipeline.target).toEqual({ nodeId: 'n_inside_ci_pr_event', side: 'auto' })
    expect(next.edges.e_ci_pipeline_to_unit_tests.source).toEqual({ nodeId: 'n_inside_ci_ready', side: 'auto' })
    expect(next.edges.e_ci_pipeline_to_coding_agent.source).toEqual({ nodeId: byLabel(next, 'Failed build'), side: 'auto' })
    // So a run goes as it went: every scenario ends with the same started, done, failed and open as before the
    // Unwrap (with both at "Ready for review" the first ended 13, 5, 8, 0, and Build said "Never ends that way").
    const counts = (of: ArchDocument): number[][] => of.factory!.scenarios.map((one) => figures(simulate(readFactory(of), one)).slice(0, 4))
    expect(counts(doc)).toEqual([[13, 11, 0, 2], [1, 1, 0, 0]])
    expect(counts(next)).toEqual(counts(doc))
    // The story is not as it was: it went through CI pipeline in one step, and the nine shapes have no steps.
    // Build's list says which steps cannot happen now, and nothing else that it did not say before.
    const list = (of: ArchDocument): string[] => adviseFactory(of, readFactory(of), of.factory!.scenarios[0]).map((finding) => `${finding.level} ${finding.code}`)
    expect(list(doc)).toEqual(['hint unreached', 'hint sourceGoesNowhere', 'hint releaseWithoutReview'])
    expect(list(next)).toEqual([...Array.from({ length: 6 }, () => 'warning stepCannotHappen'), 'hint unreached', 'hint sourceGoesNowhere'])
    expect(checkScenario(readFactory(next), next.factory!.scenarios[0]).map((problem) => problem.say.slice(0, 21))).toEqual([11, 12, 13, 14, 15, 16].map((n) => `Step ${n} cannot happen`))
    // The ten connectors of the diagram inside came with them.
    expect(plan.edges).toHaveLength(10)
    for (const entry of plan.edges) expect(next.edges[entry.id]).toBeDefined()
  })

  it('"AI software factory": each of the six agents that share "Inside an agent" is refused, with the count of the others', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    const agents = Object.values(doc.nodes).filter((node) => node.explodesTo === 'g_inside_agent')
    expect(agents).toHaveLength(6)
    for (const agent of agents) {
      expect(unwrapRefusal(doc, doc, agent.id)).toBe('5 other shapes open “Inside an agent” too, so it cannot come out of this one.')
      expect(planUnwrap(doc, doc, agent.id)).toBeNull()
    }
  })

  it('a shape wrapped before a connector could say a shape inside: every connector that arrives ends at one shape, every one that leaves starts at one shape', () => {
    const doc = agentPlatform('classic')
    const three = ['Lead agent', 'Task board', 'Swarm'].map((label) => byLabel(doc, label))
    const old = wrappedBefore(doc, three).next
    const { next, plan } = unwrapped(old)
    // Nine connectors (the tenth was folded away by that wrap): one arrives, eight leave.
    expect(plan.unsaid).toEqual({ arriving: 1, leaving: 8 })
    expect([next.nodes[plan.entry].label, next.nodes[plan.exit].label]).toEqual(['Lead agent', 'Swarm'])
    expect(next.edges.e_conversation_to_lead.target).toEqual({ nodeId: 'n_lead', side: 'auto' })
    for (const id of ['e_lead_to_session', 'e_lead_to_post', 'e_lead_to_computers', 'e_swarm_to_checkpoint']) expect(next.edges[id].source).toEqual({ nodeId: 'n_swarm', side: 'auto' })
    expect(next.edges.e_swarm_to_computers).toBeUndefined()
    // The start that wrap moved to the new shape is a start at the way in.
    const swarm = next.factory!.scenarios.find((scenarioNow) => scenarioNow.name === 'A thousand agents on a hundred computers')!
    expect(swarm.starts.map((start) => start.at)).toEqual([{ node: 'n_lead' }])
  })
})
