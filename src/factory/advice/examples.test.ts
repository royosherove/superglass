import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { contentOf, subDiagramsOf, trailOf } from '../../model/diagrams'
import { scenariosOf } from '../../model/factory'
import type { ArchDocument, DiagramFrame, ID } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { readFactory } from '../engine'
import type { FactoryGraph } from '../engine/types'
import { adviseFactory, countFindings, GROUP_WORDS } from './advice'
import { RULES } from './rules'
import type { Finding } from './types'

/** The document with the diagram a finding is in open on the stage, as going to the finding leaves it. */
function openedAt(doc: ArchDocument, graph: FactoryGraph, diagram: ID | undefined): ArchDocument | null {
  if (diagram === undefined) return doc
  let door: string | null = null
  for (const station of graph.stations.values()) {
    if (station.diagram === diagram) {
      door = station.parent
      break
    }
  }
  if (door === null) return null
  let open = doc
  for (const nodeId of door.split('/')) {
    const target = open.nodes[nodeId]?.explodesTo
    const sub = target ? subDiagramsOf(open)[target] : undefined
    if (!target || !sub) return null
    const frame: DiagramFrame = { ...contentOf(open), diagramId: open.openDiagramId ?? null, viaNodeId: nodeId }
    open = { ...open, ...contentOf(sub), openDiagramId: target, trail: [...trailOf(open), frame] }
  }
  return open
}

const printed: string[] = []

describe('every example through the advice', () => {
  for (const sample of SAMPLES) {
    it(`${sample.id}: nothing throws, every finding has a sentence and a fix, every first fix applies`, () => {
      const doc = loadSample(sample.id) as ArchDocument
      const graph = readFactory(doc)
      const list = adviseFactory(doc, graph)
      const counts = countFindings(list)
      printed.push(`${sample.id}${sample.factory ? ' (an AI factory example)' : sample.testing ? ' (for testing)' : ''}: ${counts.toFix} to fix, ${counts.ideas} ideas`)

      // With each of its scenarios in hand as well: what is wrong with a scenario joins the list.
      for (const scenario of scenariosOf(doc)) {
        const withScenario = adviseFactory(doc, graph, scenario)
        expect(withScenario.length).toBeGreaterThanOrEqual(list.length)
        for (const finding of withScenario) {
          if ('scenario' in finding.at) printed.push(`    scenario "${scenario.name}": ${GROUP_WORDS[finding.level]}: ${finding.say}`)
        }
      }

      const ids = new Set<string>()
      for (const finding of list) {
        const what = `${sample.id} ${finding.id}`
        expect(ids.has(finding.id), `${what} is listed once`).toBe(false)
        ids.add(finding.id)
        expect(finding.say, what).toMatch(/^\S.*[.]$/)
        expect(finding.say, what).not.toMatch(/\n|undefined|\[object/)
        expect(finding.title.length, what).toBeGreaterThan(0)
        expect(finding.fixes.length, `${what} has a fix`).toBeGreaterThan(0)
        for (const fix of finding.fixes) expect(`${fix.label} ${fix.say}`, what).not.toMatch(/\n|undefined|\[object/)

        const first = finding.fixes[0]
        const where = openedAt(doc, graph, 'scenario' in finding.at ? undefined : finding.at.diagram)
        expect(where, `${what} is in a diagram that can be opened`).not.toBeNull()
        let changed = { nodes: [] as ID[], edges: [] as ID[] }
        const next = produce(where as ArchDocument, (draft) => {
          changed = first.apply(draft)
        })
        let then = ''
        if (first.go) {
          expect(next, `${what}: a place to go changes nothing`).toBe(where)
          then = 'a place to go'
        } else {
          expect(next, `${what}: "${first.label}" changes the document`).not.toBe(where)
          for (const id of changed.nodes) expect(Object.hasOwn(next.nodes, id), `${what} returns shapes that are there`).toBe(true)
          for (const id of changed.edges) expect(Object.hasOwn(next.edges, id), `${what} returns connectors that are there`).toBe(true)
          const after: Finding[] = adviseFactory(next, readFactory(next))
          const errorsBefore = new Set(list.filter((other) => other.level === 'error').map((other) => other.id))
          const newErrors = after.filter((other) => other.level === 'error' && !errorsBefore.has(other.id)).map((other) => other.say)
          expect(newErrors, `${what}: "${first.label}" leaves nothing new that will not run`).toEqual([])
          const toFix = countFindings(after).toFix
          then = `gone after it, ${toFix} to fix then`
          // A fix removes its row (8.5), also the row about a way where the drawing has several such ways.
          expect(after.map((other) => other.id), `${what} is gone after "${first.label}"`).not.toContain(finding.id)
        }
        if (finding.level !== 'hint') printed.push(`    ${GROUP_WORDS[finding.level]}: ${finding.say}  [${first.label}: ${then}]`)
      }
    })
  }

  it('prints what each example has', () => {
    expect(printed.length).toBeGreaterThanOrEqual(SAMPLES.length)
    console.info(`What the advice says about each example:\n${printed.join('\n')}`)
  })
})

/**
 * The finished examples of AI factory are held to "nothing worth fixing" (the design's section 12, first row),
 * with no allowance: a row that comes back fails this test. They are the five of the design and what came since,
 * each named here with its reason: an example that is marked as a factory and is not named here fails this test.
 */
describe('the finished examples of AI factory', () => {
  const finished = SAMPLES.filter((sample) => sample.factory)
  /** The specification's 7.4, A to E. */
  const OF_THE_DESIGN = ['agent-platform-2027', 'alarm-at-night', 'emails-filtered', 'review-bottleneck', 'ticket-to-pull-request']
  /** What came since the design, each with why it is held as a finished example. */
  const SINCE: Record<string, string> = {
    'agentcore-on-aws': 'the drawing a recorded AWS request plays on before a room (docs/live-aws.md): it opens in AI factory with a scenario of its own',
    'ticket-in-three-phases': 'the drawing in three phases, Today, Pilot and Scale (docs/phases.md): it opens in AI factory with a scenario of its own',
    'built-the-old-way': 'how Superglass was built before the fast lane, on the grid the fast lane shares: it opens in AI factory on a told story of its own',
    'built-the-fast-lane': 'how Superglass is built now, on the grid of the old way: it opens in AI factory on a told story of its own',
  }

  it('are the five of the design and what came since, each named with its reason', () => {
    expect(finished.map((sample) => sample.id).sort()).toEqual([...OF_THE_DESIGN, ...Object.keys(SINCE)].sort())
    for (const why of Object.values(SINCE)) expect(why.length).toBeGreaterThan(20)
  })

  it('do not count "A line to finish", which is listed to be finished and is not marked as a factory', () => {
    const line = SAMPLES.find((sample) => sample.id === 'line-to-finish')
    expect(line?.toFinish).toBe(true)
    expect(Boolean(line?.factory)).toBe(false)
  })

  for (const sample of finished) {
    it(`${sample.id}: nothing will not run and nothing is worth fixing`, () => {
      const doc = loadSample(sample.id) as ArchDocument
      const toFix = adviseFactory(doc, readFactory(doc)).filter((finding) => finding.level !== 'hint')
      expect(toFix.map((finding) => `${finding.id}: ${finding.say}`)).toEqual([])
    })
  }
})

/**
 * Check 8 of the specification's section 16: the five factory examples (7.4, A to E), "AI software factory" and
 * the three delivery workflows say "Nothing to fix". Nothing stands under "Will not run" or "Worth fixing" in
 * any of their diagrams, and what stands under "Ideas" beside the engine's own is Build's rules, each with its
 * fixes.
 */
describe('check 8: the nine examples that are held to "Nothing to fix"', () => {
  const NINE = ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'ai-software-factory', 'workflow-3d', 'dev-workflow', 'whiteboard-workflow']
  const own = new Set<string>(RULES.map((rule) => rule.code))

  for (const id of NINE) {
    it(`${id}: nothing will not run, nothing is worth fixing, and every idea has its fixes`, () => {
      const doc = loadSample(id) as ArchDocument
      expect(doc, `${id} loads`).toBeTruthy()
      const graph = readFactory(doc)
      const list = adviseFactory(doc, graph)
      expect(list.filter((finding) => finding.level !== 'hint').map((finding) => `${finding.id}: ${finding.say}`)).toEqual([])
      // The engine itself says nothing above an idea of these drawings either.
      expect(graph.problems.filter((problem) => problem.level !== 'hint').map((problem) => `${problem.code}: ${problem.say}`)).toEqual([])
      for (const finding of list) {
        expect(finding.fixes.length, `${id} ${finding.id} has a fix`).toBeGreaterThan(0)
        expect(finding.fixes[finding.fixes.length - 1].id, `${id} ${finding.id} can be marked as intended`).toBe('intended')
        // An idea is the engine's (`unreached` at a shape with no connector that carries work, `sourceGoesNowhere`) or one of Build's own rules.
        expect(own.has(finding.code) || graph.problems.some((problem) => problem.code === finding.code), `${id} ${finding.id}`).toBe(true)
      }
    })
  }

  it('every fix of every row, the choices of a menu too: its row is gone after it and nothing new will not run (15.1, seat 13)', () => {
    const tried: Record<string, number> = {}
    for (const id of NINE) {
      const doc = loadSample(id) as ArchDocument
      const graph = readFactory(doc)
      const list = adviseFactory(doc, graph)
      const errorsBefore = new Set(list.filter((finding) => finding.level === 'error').map((finding) => finding.id))
      tried[id] = 0
      for (const finding of list) {
        const where = openedAt(doc, graph, 'scenario' in finding.at ? undefined : finding.at.diagram) as ArchDocument
        for (const fix of finding.fixes.flatMap((one) => one.choices ?? [one])) {
          const what = `${id} ${finding.id} / ${fix.label}`
          expect(fix.say, `${what} says it in one sentence`).not.toMatch(/[.!?]\s/)
          if (fix.go) continue
          const next = produce(where, (draft) => {
            fix.apply(draft)
          })
          expect(next, `${what} changes the document`).not.toBe(where)
          const after = adviseFactory(next, readFactory(next))
          expect(after.map((other) => other.id), `${what} takes its row away`).not.toContain(finding.id)
          expect(after.filter((other) => other.level === 'error' && !errorsBefore.has(other.id)).map((other) => other.say), `${what} leaves nothing new that will not run`).toEqual([])
          tried[id] += 1
        }
      }
    }
    // The reference has one idea with two fixes; "whiteboard-workflow" and its like have "Not connected" and a way with no review.
    expect(tried['agent-platform-2027']).toBe(2)
    expect(tried['whiteboard-workflow']).toBeGreaterThanOrEqual(6)
    expect(Object.values(tried).reduce((sum, count) => sum + count, 0)).toBeGreaterThanOrEqual(20)
  })

  it("Build's own rules are there, as ideas: a way to a release with no review, and work sent back to nowhere", () => {
    const seen = new Map<string, string[]>()
    for (const id of NINE) {
      const doc = loadSample(id) as ArchDocument
      for (const finding of adviseFactory(doc, readFactory(doc))) {
        if (!own.has(finding.code)) continue
        expect(finding.level, `${id} ${finding.id}`).toBe('hint')
        seen.set(finding.code, [...(seen.get(finding.code) ?? []), id])
      }
    }
    expect(seen.get('releaseWithoutReview')).toContain('ai-software-factory')
    expect(seen.get('softOutcomeLost')).toContain('agent-platform-2027')
  })

  it('no idea says that "All green?" can leave as mixed: it passes or fails by its own shares, in every run', () => {
    // "Inside CI" forks to three jobs and joins at "All green?", which has outcomes of its own.
    const ideas: Record<string, number> = {}
    for (const id of ['ai-software-factory', 'workflow-3d', 'dev-workflow', 'whiteboard-workflow']) {
      const doc = loadSample(id) as ArchDocument
      const graph = readFactory(doc)
      const verdict = [...graph.stations.values()].find((station) => station.nodeId === 'n_inside_ci_verdict')
      expect(verdict?.joins, id).toBe(true)
      expect(Object.keys(verdict?.outcomes ?? {}).length, id).toBeGreaterThan(0)
      const list = adviseFactory(doc, graph)
      expect(list.filter((finding) => finding.outcome === 'mixed').map((finding) => finding.id), id).toEqual([])
      ideas[id] = list.length
    }
    expect(ideas).toEqual({ 'ai-software-factory': 3, 'workflow-3d': 2, 'dev-workflow': 2, 'whiteboard-workflow': 2 })
  })
})

/**
 * A case met in use, on the example it was met on: a line of four steps
 * inside "CI pipeline" of "Ticket to merged pull request", two of them tests that can fail, made with the
 * operations the agent chat used. Build said that "failed at Unit tests has no way on", though CI
 * pipeline's own way back for failed is drawn.
 */
describe('a case met in use: a diagram inside CI pipeline of "Ticket to merged pull request"', () => {
  const withInside = (): ArchDocument => {
    const base = loadSample('ticket-to-pull-request') as ArchDocument
    return applyOps(base, [
      { op: 'createSubDiagram', shape: 'CI pipeline' },
      { op: 'addShape', label: 'Build', concept: 'code-step', diagram: 'g1' },
      { op: 'addShape', label: 'Lint', concept: 'code-step', diagram: 'g1' },
      { op: 'addShape', label: 'Unit tests', concept: 'unit-tests', diagram: 'g1' },
      { op: 'addShape', label: 'Integration tests', concept: 'unit-tests', diagram: 'g1' },
      { op: 'connect', from: 'Build', to: 'Lint', diagram: 'g1' },
      { op: 'connect', from: 'Lint', to: 'Unit tests', diagram: 'g1' },
      { op: 'connect', from: 'Unit tests', to: 'Integration tests', diagram: 'g1' },
    ]).doc
  }

  it('says nothing: what fails inside comes out of CI pipeline as failed and takes its way back', () => {
    const doc = withInside()
    const graph = readFactory(doc)
    // The two tests inside can fail, and nothing inside takes what failed.
    const inside = [...graph.stations.values()].filter((station) => station.diagram === 'g1')
    expect(inside.map((station) => station.label)).toEqual(['Build', 'Lint', 'Unit tests', 'Integration tests'])
    expect(inside.filter((station) => (station.outcomes.failed ?? 0) > 0).map((station) => station.label)).toEqual(['Unit tests', 'Integration tests'])
    expect(adviseFactory(doc, graph)).toEqual([])
    // The same with the diagram inside on the stage, as the owner had it.
    const opened = openedAt(doc, graph, 'g1') as ArchDocument
    expect(opened.openDiagramId).toBe('g1')
    expect(adviseFactory(opened, readFactory(opened))).toEqual([])
  })

  it('says it once, of CI pipeline, when its own way back for failed is not drawn', () => {
    const doc = produce(withInside(), (draft) => {
      for (const edge of Object.values(draft.edges)) {
        if (edge.source.nodeId === 'n_ci' && edge.factory?.on === 'failed') delete draft.edges[edge.id]
      }
    })
    const list = adviseFactory(doc, readFactory(doc))
    expect(list.map((finding) => [finding.id, finding.level, finding.at, finding.say, finding.fixes[0].label])).toEqual([
      ['badEndsHere:n_ci:failed', 'warning', { node: 'n_ci' }, 'CI pipeline can end as failed, and failed work has no way on: it would end there, failed.', 'Send failed work back to Coding agent'],
    ])
    // Its first fix draws the way back in the main diagram, and the list is empty again.
    const fixed = produce(doc, (draft) => {
      list[0].fixes[0].apply(draft)
    })
    expect(adviseFactory(fixed, readFactory(fixed))).toEqual([])
  })
})

/**
 * Walk 1 of the design is written for the example "AI software factory", today's drawing with nothing stored
 * about runs: steps 2 to 4 on the example itself. Its way to Production goes through CI pipeline and Deploy
 * pipeline, shapes with a diagram inside. The walk's "Coding agent" is "Review agent" on this drawing: that is
 * its upstream agent as 7.1 defines one (its Coding agent hands on to RAG DB only).
 */
describe('walk 1 on the example it is written for, "AI software factory"', () => {
  const named = (doc: ArchDocument, label: string): ID => {
    const found = Object.values(doc.nodes).find((node) => node.label.replace(/\s+/g, ' ') === label)
    if (!found) throw new Error(`no shape ${label}`)
    return found.id
  }

  it('steps 2 and 3: the way to Production with no review, from Chat message, is said as an idea', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    const list = adviseFactory(doc, readFactory(doc))
    const first = list.find((finding) => finding.code === 'releaseWithoutReview') as Finding
    expect(first.id).toBe('releaseWithoutReview:n_production')
    expect(first.level).toBe('hint')
    expect(first.say).toBe('Work can reach Production without a review: nobody, agent or person, judges it on the way from Chat message.')
    expect(first.fixes.map((fix) => fix.label)).toEqual(['Add a reviewer after Evals', 'Add a reviewer agent, then a person', 'Route by risk', 'That is intended'])
    // What is lit: the way, from Chat message to Production, in its order, with the connectors between.
    expect(first.involves.nodes[0]).toBe(named(doc, 'Chat message'))
    expect(first.involves.nodes[first.involves.nodes.length - 1]).toBe(named(doc, 'Production'))
    expect(first.involves.edges).toHaveLength(first.involves.nodes.length - 1)
    // Nothing but the engine's codes stands under "Will not run" or "Worth fixing" (check 8): Build's own rules are ideas.
    const own = new Set<string>(RULES.map((rule) => rule.code))
    expect(list.filter((finding) => finding.level !== 'hint' && own.has(finding.code))).toEqual([])
  })

  it('step 4: the Reviewer arrives between Evals and Deploy pipeline, the row is gone, and no new row comes', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    const before = adviseFactory(doc, readFactory(doc))
    const fix = (before.find((finding) => finding.code === 'releaseWithoutReview') as Finding).fixes[0]
    // Who did the work is the example's to say (its agent upstream on the way): the sentence names that agent and its laps.
    expect(fix.say).toMatch(/^Added Reviewer after Evals: changed work goes back to [^,]+, which gives up after \d+ laps( and hands it to Reviewer)?\.$/)
    let changed = { nodes: [] as ID[], edges: [] as ID[] }
    const next = produce(doc, (draft) => {
      changed = fix.apply(draft)
    })
    const [reviewer] = changed.nodes
    expect(next.nodes[reviewer].concept).toBe('reviewer')
    const evals = named(doc, 'Evals')
    const deploy = named(doc, 'Deploy pipeline')
    const back = Object.values(next.edges).find((edge) => edge.source.nodeId === reviewer && edge.factory?.on === 'changed')
    const agent = back?.target.nodeId ?? ''
    expect(fix.say).toContain(`goes back to ${next.nodes[agent].label.replace(/\s+/g, ' ')},`)
    const on = (from: ID, to: ID): Array<string | undefined> =>
      Object.values(next.edges)
        .filter((edge) => edge.source.nodeId === from && edge.target.nodeId === to)
        .map((edge) => edge.factory?.on)
    expect(on(evals, reviewer)).toEqual([''])
    expect(on(evals, deploy)).toEqual([])
    expect(on(reviewer, deploy)).toEqual(['approved'])
    expect(on(reviewer, agent)).toEqual(['changed'])
    // The agent has a number of laps afterwards, its own or the three the fix gives, and what it gives up on has a way on.
    const station = [...readFactory(next).stations.values()].find((one) => one.nodeId === agent && one.diagram === null)
    expect(station?.laps).toBeGreaterThan(0)
    expect(readFactory(next).problems.some((problem) => problem.code === 'badEndsHere' && 'node' in problem.at && problem.at.node === agent && problem.outcome === 'gaveUp')).toBe(false)
    // Between the two, on their layer.
    expect(next.nodes[reviewer].layerId).toBe(doc.nodes[evals].layerId)
    expect(next.nodes[reviewer].position.x).toBeGreaterThan(doc.nodes[evals].position.x)
    expect(next.nodes[reviewer].position.x).toBeLessThan(doc.nodes[deploy].position.x)
    const after = adviseFactory(next, readFactory(next))
    expect(after.some((finding) => finding.code === 'releaseWithoutReview')).toBe(false)
    expect(after.map((finding) => finding.id).filter((id) => !before.some((finding) => finding.id === id))).toEqual([])
    expect(countFindings(after).toFix).toBe(countFindings(before).toFix)
    expect(countFindings(after).ideas).toBe(countFindings(before).ideas - 1)
  })
})
