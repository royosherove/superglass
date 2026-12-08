import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { adviseFactory, GROUP_WORDS } from '../factory/advice'
import { checkScenario, ENGINE_VERSION, readFactory, readRun, simulate } from '../factory/engine'
import type { FactoryGraph, Link } from '../factory/engine'
import { verdict, verdictText } from '../factory/simulate'
import { stepsFromRun } from '../factory/story'
import { runHeadline } from '../factory/words'
import { BUILT_IN_SCENARIOS } from '../model/factory'
import type { ArchDocument, EdgeItem, FactoryRun, RunSpan, Scenario, ScenarioChange } from '../model/types'
import { loadSample } from './index'

/**
 * The drawings that were there before the AI factory, played in it as they ship (docs/design/ai-factory-spec.md,
 * 4.8, tests 14 and 15; 16, check 8): "AI software factory" and the three delivery workflows play the built-in
 * "A working day" (the workflows have no scenario of their own; "AI software factory" has two, and the day is
 * asked of it all the same). Its lead reaches an end as done; a day of it keeps up, with no work that failed with
 * no way on; and nothing in any of their diagrams, the diagrams inside their shapes included, will not run or is
 * worth fixing.
 *
 * Then, that each cure the examples were given for this (7.4, F and G) is one a run really takes: what a check
 * sends back goes back, going round has an end, and what was given up on has somewhere to go.
 *
 * These two parts hold relations and sentences, no number of a run: the cure for a test that fails here is in
 * the example, never a special case in the engine (7.4, G).
 *
 * Last, the figures (14.2, item 4, the second pass): what the lead and the day come to on each of the four, pinned
 * once the engine's rules were settled, and the measure behind each of the three numbers the examples were given
 * for a run.
 */

const WORKFLOWS = ['workflow-3d', 'dev-workflow', 'whiteboard-workflow'] as const
const OLD = ['ai-software-factory', ...WORKFLOWS] as const
type OldId = (typeof OLD)[number]

const DAY = BUILT_IN_SCENARIOS[0]
/** Ten seeds of luck, not one: a day that only keeps up by the roll of one seed does not keep up. */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

const known = new Map<OldId, { doc: ArchDocument; graph: FactoryGraph }>()
function old(id: OldId): { doc: ArchDocument; graph: FactoryGraph } {
  let found = known.get(id)
  if (!found) {
    const doc = loadSample(id, CLASSIC_THEME)
    if (!doc) throw new Error(`The example "${id}" did not load`)
    found = { doc, graph: readFactory(doc) }
    known.set(id, found)
  }
  return found
}

/** Where the work that failed ended, and how: "CI pipeline, inside: All green? (failed) ×5". */
function failedAt(run: FactoryRun, graph: FactoryGraph): string[] {
  const counts = new Map<string, number>()
  for (const one of readRun(run, graph).cases()) {
    if (one.fate !== 'failed') continue
    const key = `${one.at} (${one.outcome})`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].map(([key, count]) => `${key} ×${count}`)
}

/** What will not run or is worth fixing, each with the diagram it is in: what Build's dock lists above its ideas. */
function toFix(doc: ArchDocument, graph: FactoryGraph): string[] {
  return adviseFactory(doc, graph)
    .filter((finding) => finding.level !== 'hint')
    .map((finding) => `${GROUP_WORDS[finding.level]}, ${'diagram' in finding.at && finding.at.diagram ? finding.at.diagram : 'the main diagram'}: ${finding.say}`)
}

describe('the old drawings in AI factory (4.8, tests 14 and 15; 16, check 8)', () => {
  it('has "A working day" as the one built-in scenario they play: a stream, with nothing listed and no steps', () => {
    expect(BUILT_IN_SCENARIOS).toHaveLength(1)
    expect(DAY).toMatchObject({ id: 'builtin:day', name: 'A working day', load: 'stream', starts: [], steps: [] })
    // The delivery workflows get no scenario of their own (7.4, G); "AI software factory" has two (7.4, F), and
    // the built-in day is asked of it all the same.
    for (const id of WORKFLOWS) expect(old(id).doc.factory, `${id} ships no scenario of its own`).toBeUndefined()
  })

  for (const id of OLD) {
    describe(id, () => {
      it('test 14: the lead of the built-in scenario reaches an end as done', () => {
        const { graph } = old(id)
        const run = simulate(graph, DAY, { part: 'lead' })
        const cases = readRun(run, graph).cases()
        const lead = cases.filter((one) => one.lead)
        expect(cases, 'the lead is the one piece of work of its run').toHaveLength(1)
        expect(lead).toHaveLength(1)
        expect(run.stopped).toBe('finished')
        expect({ fate: lead[0].fate, outcome: lead[0].outcome }, `the lead ended at ${lead[0].at}`).toEqual({ fate: 'done', outcome: 'done' })
        expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
        // In every agent on its way it goes the whole line, once: the tool call is a step of that line,
        // so the evaluator, the handoff and the artifact are on the work's way and not beside it.
        const through = (key: string) => visits(run, graph, `n_inside_agent_${key}`).filter((span) => span.case === lead[0].case).length
        expect(through('loop'), 'the agents on the lead\'s way').toBeGreaterThan(0)
        for (const key of ['planning', 'tool_call', 'evaluator', 'handoff', 'artifact']) expect(through(key), key).toBe(through('loop'))
        // It is not luck: the lead goes the main way, so another seed changes nothing about how it ends.
        for (const seed of SEEDS) {
          const again = simulate(graph, DAY, { part: 'lead', seed })
          expect(again.totals, `seed ${seed}`).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
        }
      })

      it.each(SEEDS)('test 15: under "A working day" no work failed with no way on, and the verdict begins "Keeps up" (seed %i)', (seed) => {
        const { graph } = old(id)
        const run = simulate(graph, DAY, { seed })
        expect(run.totals.started, 'work arrives').toBeGreaterThan(0)
        expect(failedAt(run, graph), 'work that failed with no way on').toEqual([])
        expect(run.totals.failed).toBe(0)
        // The verdict of 10.5, as the card of Simulate says it: "Keeps up", or "Keeps up, with little to spare: …".
        expect(verdict(run, graph, readRun(run, graph)).say).toMatch(/^Keeps up/)
      })

      it('check 8: nothing under "Will not run" or "Worth fixing" in any of its diagrams, the ones inside its shapes included', () => {
        const { doc, graph } = old(id)
        expect(toFix(doc, graph)).toEqual([])
        // The same with the scenario in hand: nothing is wrong with the day on this drawing either.
        expect(adviseFactory(doc, graph, DAY).filter((finding) => finding.level !== 'hint')).toEqual([])
      })
    })
  }
})

/* ----------------------------------------------------------------------------------------------------------- */

/** The connector a link of a run is, in the diagram it is drawn in. */
function drawn(doc: ArchDocument, link: Link): EdgeItem | undefined {
  return (link.diagram === null ? doc.edges : doc.diagrams?.[link.diagram]?.edges)?.[link.edgeId]
}

/**
 * The moves along one connector, by its id in the drawing. A connector inside a shape is travelled in every
 * shape that opens its diagram (each has a copy of its own, the core's I1): these are the moves in all of them.
 */
function moves(run: FactoryRun, graph: FactoryGraph, edgeId: string): RunSpan[] {
  return run.spans.filter((span) => span.kind === 'move' && graph.links.get(span.at)?.edgeId === edgeId)
}

/**
 * The times work was worked on at one shape, by its id in the drawing: in the main diagram, or in every copy of
 * a diagram inside a shape. At a shape with a diagram inside it is one for each stay, from going in to coming
 * out, with the outcome the work came out with (I2).
 */
function visits(run: FactoryRun, graph: FactoryGraph, nodeId: string): RunSpan[] {
  return run.spans.filter((span) => span.kind === 'work' && graph.stations.get(span.at)?.nodeId === nodeId)
}

/** A change for a run, as a what-if makes one: a shape of a diagram inside the shapes ends every visit one way. */
const always = (diagram: string, node: string, outcome: string): ScenarioChange => ({ target: { node, diagram }, set: { outcomes: { [outcome]: 1 } } })
/** No build is green. */
const EVERY_BUILD_FAILS = always('g_inside_ci', 'n_inside_ci_verdict', 'failed')
/** No agent's work is good enough for its evaluator. */
const NOTHING_PASSES = always('g_inside_agent', 'n_inside_agent_evaluator', 'failed')
/** Every agent's guardrail turns everything away. */
const EVERYTHING_DENIED = always('g_inside_agent', 'n_inside_agent_guardrail', 'denied')

describe('the cures of the old drawings are what a run takes (7.4, F and G)', () => {
  for (const id of OLD) {
    describe(id, () => {
      it('a hand-off has the share its connector has as a weight in Basic (3.2, correction c; 3.4)', () => {
        const { doc, graph } = old(id)
        const weighted = [...graph.links.values()].flatMap((link) => {
          const weight = drawn(doc, link)?.flow?.weight
          return weight !== undefined && graph.stations.get(link.from)?.flows.includes(link.id) ? [{ link, weight }] : []
        })
        // Every decision of the drawing and both ways out of each evaluator: a drawing with no weight would hold nothing.
        expect(weighted.length).toBeGreaterThan(0)
        for (const { link, weight } of weighted) expect(link.share, link.id).toBe(weight)
        // And in every shape that opens "Inside an agent", "try again" beside "handed off" is three in ten.
        const retries = weighted.filter(({ link }) => link.edgeId === 'e_inside_agent_evaluator_to_loop')
        expect(retries.length).toBeGreaterThan(0)
        for (const { link } of retries) expect([link.on, link.share]).toEqual(['failed', 0.3])
      })

      it('inside every agent: when nothing passes its evaluator, the loop gives up after three laps and hands the work on, and nothing ends there failed', () => {
        const { graph } = old(id)
        const extra = { changes: [NOTHING_PASSES] }
        const run = simulate(graph, DAY, { seed: 1, extra })
        // Three times round, and no more: the evaluator cannot send the same work back for ever.
        const laps = visits(run, graph, 'n_inside_agent_loop').map((span) => span.lap ?? 1)
        expect(laps.length).toBeGreaterThan(0)
        expect(Math.max(...laps)).toBe(3)
        // What the loop gave up on leaves by the way out, to the handoff: so the agent hands it on, as done.
        const out = moves(run, graph, 'e_inside_agent_loop_to_handoff')
        expect(out.length).toBeGreaterThan(0)
        for (const move of out) expect(graph.stations.get(graph.links.get(move.at)?.to ?? '')?.nodeId, move.at).toBe('n_inside_agent_handoff')
        expect(failedAt(run, graph), 'work that failed with no way on').toEqual([])
        // And the lead, which goes through an agent or two on its way, still reaches its end.
        const lead = simulate(graph, DAY, { part: 'lead', extra })
        expect(moves(lead, graph, 'e_inside_agent_loop_to_handoff').length).toBeGreaterThan(0)
        expect(lead.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
      })

      it('inside every agent: what the guardrail denies leaves by its way out, and nothing ends there failed', () => {
        const { graph } = old(id)
        const extra = { changes: [EVERYTHING_DENIED] }
        const run = simulate(graph, DAY, { seed: 1, extra })
        expect(moves(run, graph, 'e_inside_agent_guardrail_to_handoff').length).toBeGreaterThan(0)
        // Denied work never reaches the loop: the way on from the guardrail is for what it allowed.
        expect(moves(run, graph, 'e_inside_agent_guardrail_to_loop')).toEqual([])
        expect(failedAt(run, graph), 'work that failed with no way on').toEqual([])
        expect(simulate(graph, DAY, { part: 'lead', extra }).totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
      })

      it('inside the CI step every pull request starts all three jobs, and "All green?" gives one verdict for the three', () => {
        const { graph } = old(id)
        const jobs = ['lint', 'build', 'unit_tests', 'integration_tests', 'security_scan']
        const at = (run: FactoryRun, key: string) => visits(run, graph, `n_inside_ci_${key}`).length
        // The lead: for each time it comes to the CI step, each job once and one verdict.
        const lead = simulate(graph, DAY, { part: 'lead' })
        const stays = at(lead, 'pr_event')
        expect(stays).toBeGreaterThan(0)
        for (const job of jobs) expect(at(lead, job), job).toBe(stays)
        expect(at(lead, 'verdict')).toBe(stays)
        expect(lead.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
        // A day: no verdict is given before every job has reported, so no job has run less often than verdicts were given.
        for (const seed of SEEDS) {
          const run = simulate(graph, DAY, { seed })
          const verdicts = at(run, 'verdict')
          expect(verdicts, `seed ${seed}`).toBeGreaterThan(0)
          for (const job of jobs) expect(at(run, job), `seed ${seed}: ${job}`).toBeGreaterThanOrEqual(verdicts)
          for (const job of jobs) expect(at(run, job), `seed ${seed}: ${job}`).toBeLessThanOrEqual(at(run, 'pr_event'))
        }
      })

      it('"All green?" ends as it says itself, passed or failed, and no idea says it could leave as mixed (4.3, R10; 8.5)', () => {
        // A shape that waits for every part leaves as mixed when its parts disagree only where it has no outcomes
        // of its own. "All green?" has its own: it passes or fails the three jobs together. So no visit there ends
        // another way, and the advice, which says what a run can do, says nothing of mixed work on this drawing.
        const { doc, graph } = old(id)
        const own = Object.keys(doc.diagrams?.g_inside_ci?.nodes.n_inside_ci_verdict?.factory?.outcomes ?? {}).sort()
        expect(own).toEqual(['failed', 'passed'])
        for (const seed of SEEDS) {
          const ended = visits(simulate(graph, DAY, { seed }), graph, 'n_inside_ci_verdict').flatMap((span) => (span.outcome === undefined ? [] : [span.outcome]))
          expect(ended.length, `seed ${seed}`).toBeGreaterThan(0)
          expect([...new Set(ended)].filter((outcome) => !own.includes(outcome)), `seed ${seed}`).toEqual([])
        }
        const said = adviseFactory(doc, graph)
        expect(said.filter((finding) => finding.outcome === 'mixed' || /\bmixed\b/.test(finding.say)).map((finding) => finding.say)).toEqual([])
        // And of every idea that names an outcome at a shape: it is one that shape can end with.
        for (const finding of said) {
          if (finding.outcome === undefined || !('node' in finding.at)) continue
          const { node } = finding.at
          const can = [...graph.stations.values()].some((station) => station.nodeId === node && (station.outcomes[finding.outcome ?? ''] ?? 0) > 0)
          expect(can, finding.say).toBe(true)
        }
      })

      it('check 8 is not blind inside a shape: with a cure taken out of "Inside an agent" again, the list says so', () => {
        const { doc } = old(id)
        const listed = (change: (draft: ArchDocument) => void) => {
          const changed = produce(doc, change)
          return toFix(changed, readFactory(changed))
        }
        // Without its three laps the loop goes round for ever, and the finding names the diagram it is in.
        const endless = listed((draft) => {
          delete draft.diagrams?.g_inside_agent.nodes.n_inside_agent_loop.factory
        })
        expect(endless.some((line) => line.startsWith('Worth fixing, g_inside_agent: Work can go round Agent loop'))).toBe(true)
        // Without the way out for what the guardrail denied, the work would come out of every agent as denied:
        // it is said of the shapes that open the diagram (a, iii), not of the guardrail.
        const denied = listed((draft) => {
          delete draft.diagrams?.g_inside_agent.edges.e_inside_agent_guardrail_to_handoff
        })
        expect(denied.length).toBeGreaterThan(0)
        for (const line of denied) expect(line).toMatch(/^Worth fixing, the main diagram: .* can end as denied, and denied work has no way on/)
      })
    })
  }

  for (const id of WORKFLOWS) {
    describe(`${id}, its main diagram`, () => {
      it('a build that failed comes out of the CI step as failed, and that step hands it back to the agent that writes code (I3)', () => {
        const { graph } = old(id)
        let red = 0
        for (const seed of SEEDS) {
          const run = simulate(graph, DAY, { seed })
          const back = moves(run, graph, 'e_ci_to_agent_coding')
          const failed = visits(run, graph, 'n_ci').filter((stay) => stay.outcome === 'failed')
          red += failed.length
          for (const stay of failed) {
            // It ended inside, at "Failed build", at that moment…
            expect(
              visits(run, graph, 'n_inside_ci_failed_build').some((end) => end.case === stay.case && end.end === stay.end && end.outcome === 'failed'),
              `seed ${seed}: the stay of piece of work ${stay.case} that ended at ${stay.end} ended at Failed build`,
            ).toBe(true)
            // …and goes back at once (a hop takes no time, R1).
            expect(back.some((move) => move.case === stay.case && move.start === stay.end), `seed ${seed}: piece of work ${stay.case} goes back at ${stay.end}`).toBe(true)
          }
          // The way back is for what failed, and for nothing else.
          expect(back, `seed ${seed}`).toHaveLength(failed.length)
        }
        expect(red, 'builds that failed in ten days').toBeGreaterThan(0)
      })

      it('when every build fails, the agent that writes code gives up after three laps and hands the work to the person who writes code (I2)', () => {
        const { graph } = old(id)
        const run = simulate(graph, DAY, { seed: 1, extra: { changes: [EVERY_BUILD_FAILS] } })
        // The agent is a shape with a diagram inside, and keeps its laps all the same.
        const laps = visits(run, graph, 'n_agent_coding').map((span) => span.lap ?? 1)
        expect(Math.max(...laps)).toBe(3)
        const out = moves(run, graph, 'e_agent_coding_to_person_writing_code')
        expect(out.length).toBeGreaterThan(0)
        // Each piece of work that goes out that way had been through the agent three times before.
        for (const move of out) {
          const before = visits(run, graph, 'n_agent_coding').filter((span) => span.case === move.case && span.end <= move.start)
          expect(before.length, `piece of work ${move.case}`).toBeGreaterThanOrEqual(3)
        }
        // What it gave up on has a way on: nothing ends at the agent, or inside it, failed.
        const ended = readRun(run, graph)
          .cases()
          .filter((one) => one.fate === 'failed')
          .map((one) => one.at)
        expect(ended.filter((at) => at === 'n_agent_coding' || at.startsWith('n_agent_coding/'))).toEqual([])
      })

      it('check 8 is not blind in the main diagram either: each of its three cures, taken out again, is listed', () => {
        const { doc } = old(id)
        const listed = (change: (draft: ArchDocument) => void) => {
          const changed = produce(doc, change)
          return toFix(changed, readFactory(changed))
        }
        expect(
          listed((draft) => {
            delete draft.edges.e_ci_to_agent_coding
          }),
        ).toEqual(['Worth fixing, the main diagram: LINT/CI BUILD/TEST can end as failed, and failed work has no way on: it would end there, failed.'])
        expect(
          listed((draft) => {
            delete draft.edges.e_agent_coding_to_person_writing_code
          }),
        ).toEqual(['Worth fixing, the main diagram: AGENT can give up, and what it gave up on has no way on.'])
        const endless = listed((draft) => {
          delete draft.nodes.n_agent_coding.factory
        })
        expect(endless.some((line) => /^Worth fixing, the main diagram: Work can go round .* for ever\.$/.test(line))).toBe(true)
      })
    })
  }
})

/* ----------------------------------------------------------------------------------------------------------- */

/**
 * THE SECOND PASS (14.2, item 4): the figures. While the engine's rules were being settled this file held
 * relations and sentences only. The engine's last change of what a run comes to went in on 23 November at 16:34
 * and `ENGINE_VERSION` stays 2, so what tests 14 and 15 come to on the four old
 * drawings is pinned here: every figure read from the engine as it stood at 16:45, from no note and no table, and
 * the workflows' seen in the real app as well (the strip after P, the card and the strip of Simulate).
 *
 * A figure below moves only when a rule of the engine does or when a drawing is changed. Either is a thing to
 * see: read the new figure from the engine, pin it, and say the old and the new one to whoever keeps the tables.
 */
interface Figures {
  /**
   * Test 14, the lead: what the strip says at its end, its seconds, dollars and tokens, the shapes of the main
   * diagram it is worked on at, in order, and how many steps its path makes when it is kept as a story.
   */
  lead: { says: string; seconds: number; dollars: number; tokens: number; way: string; steps: number }
  /**
   * Test 15, the day as it ships (the scenario's own luck): what started, what was done and what was still open
   * at five; what the strip of Simulate says; the typical time in seconds and the day's cost in dollars.
   */
  day: { started: number; done: number; open: number; says: string; typical: number; dollars: number }
  /** The same day on each of the ten seeds: started/done/failed/open. */
  seeds: string[]
}

const WORKFLOW_WAY = 'PRODUCTION ISSUE > DECISION MODEL > AGENT > NEW PR > LINT/CI BUILD/TEST > DECISION MODEL > AGENT > PROD PIPELINE > PROD FEATURE DEPLOYED'
/** The drawing made of pictures, in layers and flat: one builder, one run. */
const PICTURES: Figures = {
  lead: { says: 'Done in 41 min, $0.48', seconds: 2466.1, dollars: 0.482, tokens: 40_600, way: WORKFLOW_WAY, steps: 8 },
  day: { started: 11, done: 10, open: 1, says: '10 of 11 done, 56 min typical, $0.57 each', typical: 3353, dollars: 5.73 },
  seeds: ['11/10/0/1', '11/9/0/2', '11/11/0/0', '11/10/0/1', '11/11/0/0', '11/10/0/1', '11/9/0/2', '11/10/0/1', '11/10/0/1', '11/10/0/1'],
}
const FIGURES: Record<OldId, Figures> = {
  'ai-software-factory': {
    lead: {
      says: 'Done in 52 min, $0.78',
      seconds: 3102.15,
      dollars: 0.78,
      tokens: 64_000,
      // The line 7.4 F gives its first story, stop by stop.
      way: 'Chat message > Slack > Chief of staff > Orchestrator > Planning > Coding agent > Pull request > Source control > CI pipeline > Unit tests > Evals > Deploy pipeline > Dev > Staging > Production',
      steps: 14,
    },
    day: { started: 13, done: 11, open: 2, says: '11 of 13 done, 1 h typical, $1.52 each', typical: 3742, dollars: 16.71 },
    seeds: ['13/11/0/2', '13/11/0/2', '26/23/0/3', '21/16/0/5', '8/8/0/0', '17/17/0/0', '20/19/0/1', '14/13/0/1', '10/9/0/1', '20/20/0/0'],
  },
  'workflow-3d': PICTURES,
  'dev-workflow': PICTURES,
  'whiteboard-workflow': {
    // Two plain boxes on the lead's way (the pull request, the deployed feature) take half a minute each where the
    // pictures take none, and the two decisions take no second and no model where the pictures' take one: 58
    // seconds more, 600 tokens and a fifth of a cent less.
    lead: { says: 'Done in 42 min, $0.48', seconds: 2524.1, dollars: 0.48, tokens: 40_000, way: WORKFLOW_WAY, steps: 8 },
    day: { started: 11, done: 10, open: 1, says: '10 of 11 done, 51 min typical, $0.57 each', typical: 3078, dollars: 5.7 },
    seeds: ['11/10/0/1', '9/8/0/1', '9/7/0/2', '9/9/0/0', '11/8/0/3', '10/10/0/0', '10/9/0/1', '8/7/0/1', '10/9/0/1', '10/10/0/0'],
  },
}

/** What started, was done, failed and was still open: "11/10/0/1". */
const tally = (run: FactoryRun): string => `${run.totals.started}/${run.totals.done}/${run.totals.failed}/${run.totals.open}`
/** A day of the built-in scenario with changes, as a what-if makes them. */
const dayWith = (graph: FactoryGraph, changes: ScenarioChange[], seed?: number) => {
  const run = simulate(graph, DAY, { ...(seed === undefined ? {} : { seed }), extra: { changes } })
  return { run, said: verdict(run, graph, readRun(run, graph)) }
}

describe('the figures of the old drawings, pinned in the second pass (14.2, item 4; 4.8, tests 14, 15 and 20)', () => {
  it('is pinned for the rules of engine version 2', () => {
    expect(ENGINE_VERSION).toBe(2)
  })

  for (const id of OLD) {
    describe(id, () => {
      const pinned = FIGURES[id]

      it(`test 14, to the second and the cent: the lead is "${pinned.lead.says}"`, () => {
        const { graph } = old(id)
        const run = simulate(graph, DAY, { part: 'lead' })
        expect(runHeadline(run, graph)).toBe(pinned.lead.says)
        expect(run.ended).toBeCloseTo(pinned.lead.seconds, 3)
        expect(run.totals.cost).toBeCloseTo(pinned.lead.dollars, 6)
        expect(run.totals.tokens).toBe(pinned.lead.tokens)
        // All of it is work: the lead waits for nobody and nothing. Three minutes of it are a person's: the approval.
        const lead = readRun(run, graph).cases()[0]
        expect(lead.time.working + lead.time.withPeople).toBeCloseTo(pinned.lead.seconds, 3)
        expect(lead.time.withPeople).toBeCloseTo(180, 3)
        expect([run.totals.touches, run.totals.laps]).toEqual([1, 0])
        // The shapes of the main diagram it is worked on at, in order: the main way, with no way back taken.
        const way = run.spans
          .filter((span) => span.kind === 'work' && span.case === lead.case && graph.stations.get(span.at)?.parent === null)
          .map((span) => graph.stations.get(span.at)?.label.replace(/\n/g, ' '))
        expect(way.join(' > ')).toBe(pinned.lead.way)
        // A single piece of work takes typical times (4.3): no seed makes it another run.
        for (const seed of SEEDS) expect(simulate(graph, DAY, { part: 'lead', seed }).totals, `seed ${seed}`).toEqual(run.totals)
      })

      it(`test 15, as it ships: ${pinned.day.done} of ${pinned.day.started} done by five, none failed, "Keeps up."`, () => {
        const { graph } = old(id)
        // The scenario's own luck is the first of the ten seeds.
        const { run, said } = dayWith(graph, [])
        expect(run.stopped).toBe('timeUp')
        expect(run.totals).toMatchObject({ started: pinned.day.started, done: pinned.day.done, failed: 0, dropped: 0, open: pinned.day.open, escaped: 0 })
        expect(runHeadline(run, graph)).toBe(pinned.day.says)
        expect(Math.round(run.totals.leadTime?.typical ?? NaN)).toBe(pinned.day.typical)
        expect(run.totals.cost).toBeCloseTo(pinned.day.dollars, 2)
        // Plainly, with nothing after it: no shape is near its limit.
        expect([said.kind, verdictText(said)]).toEqual(['keepsUp', 'Keeps up.'])
        expect(tally(run)).toBe(pinned.seeds[0])
      })

      it('test 15, on the ten seeds: what started, was done, failed and was still open at five, and each day keeps up plainly', () => {
        const { graph } = old(id)
        const days = SEEDS.map((seed) => dayWith(graph, [], seed))
        expect(days.map(({ run }) => tally(run))).toEqual(pinned.seeds)
        expect(days.map(({ said }) => said.kind)).toEqual(SEEDS.map(() => 'keepsUp'))
      })

      it('T7 (4.6): the lead kept as a story stays outside every shape, and takes to the second and costs to the cent what it does untold', () => {
        const { doc, graph } = old(id)
        const untold = simulate(graph, DAY, { part: 'lead' })
        // The product's one way from a path to steps (9.6), as Shift+7 takes it.
        const steps = stepsFromRun(doc, graph, untold, readRun(untold, graph))
        expect(steps).toHaveLength(pinned.lead.steps)
        // One connector a step, each of the main diagram: the story does not go inside an agent or a pipeline.
        expect(steps.map((step) => step.hops.length)).toEqual(steps.map(() => 1))
        expect(steps.flatMap((step) => step.hops).filter((hop) => hop.diagram !== undefined)).toEqual([])
        const kept: Scenario = { ...DAY, id: 'kept', name: 'The lead, kept', steps }
        expect(checkScenario(graph, kept)).toEqual([])
        const told = simulate(graph, kept, { part: 'lead' })
        // It is told: its stops are the story's steps, where the untold lead stops at every hop, the ones inside too.
        expect(readRun(told, graph).beats()).toHaveLength(steps.length)
        expect(readRun(untold, graph).beats().length).toBeGreaterThan(steps.length)
        expect(told.totals).toMatchObject({ started: 1, done: 1, failed: 0, open: 0 })
        // The relation itself, whatever the figures are…
        expect(told.ended).toBeCloseTo(untold.ended, 3)
        expect(told.totals.cost).toBeCloseTo(untold.totals.cost, 6)
        expect(told.spans).toHaveLength(untold.spans.length)
        // …and the figures: the lead's, as pinned.
        expect(runHeadline(told, graph)).toBe(pinned.lead.says)
        expect(told.ended).toBeCloseTo(pinned.lead.seconds, 3)
        expect(told.totals.cost).toBeCloseTo(pinned.lead.dollars, 6)
        expect(told.totals.tokens).toBe(pinned.lead.tokens)
        // The work ran each inside by itself: every shape inside was worked at as often as untold.
        const inside = (run: FactoryRun) => {
          const counts: Record<string, number> = {}
          for (const span of run.spans) {
            const station = graph.stations.get(span.at)
            if (span.kind === 'work' && station && station.parent !== null) counts[station.id] = (counts[station.id] ?? 0) + 1
          }
          return counts
        }
        expect(Object.keys(inside(untold)).length).toBeGreaterThan(20)
        expect(inside(told)).toEqual(inside(untold))
      })
    })
  }
})

/** The gate inside the production pipeline, in a what-if: every approval takes this long. */
const approvalTakes = (seconds: number): ScenarioChange => ({ target: { node: 'n_inside_pipeline_approval', diagram: 'g_inside_pipeline' }, set: { takes: seconds } })
/** "All green?" inside the CI step, in a what-if: this share of the builds fails. */
const buildsFail = (share: number): ScenarioChange => ({ target: { node: 'n_inside_ci_verdict', diagram: 'g_inside_ci' }, set: { outcomes: { passed: 1 - share, failed: share } } })

describe("the numbers the old drawings were given for a run, each with its measure (7.4, the fifth rule)", () => {
  it('the approval inside the production pipeline takes three minutes: at the ten a gate usually takes, a day of "AI software factory" falls behind there on the fourth of the ten seeds', () => {
    const { doc, graph } = old('ai-software-factory')
    const gate = 'n_cd_pipeline/n_inside_pipeline_approval'
    expect(graph.stations.get(gate)).toMatchObject({ takes: 180, workers: 1, by: 'person', hours: 'office' })
    // Ten minutes is what the gate takes when the example stores nothing: its concept's.
    const usual = produce(doc, (draft) => {
      delete draft.diagrams?.g_inside_pipeline.nodes.n_inside_pipeline_approval.factory?.takes
    })
    expect(readFactory(usual).stations.get(gate)?.takes).toBe(600)
    const atTen = SEEDS.map((seed) => dayWith(graph, [approvalTakes(600)], seed))
    expect(SEEDS.filter((_, at) => atTen[at].said.kind !== 'keepsUp')).toEqual([4])
    // That day: 21 started as with three minutes, 14 done where three minutes get 16 done, 7 still open at five.
    expect(tally(atTen[3].run)).toBe('21/14/0/7')
    expect(atTen[3].said).toMatchObject({ kind: 'fallsBehind', at: gate })
    expect(atTen[3].said.say).toBe('Falls behind at Deploy pipeline, inside: Approval')
    // On the luck it ships with, a day keeps up at ten minutes too; the gate is then busy a third of its hours, not a tenth.
    const shipped = dayWith(graph, [approvalTakes(600)])
    expect([tally(shipped.run), shipped.said.kind]).toEqual(['13/11/0/2', 'keepsUp'])
    expect(shipped.run.stations[gate].busy).toBeCloseTo(0.352, 3)
    expect(dayWith(graph, []).run.stations[gate].busy).toBeCloseTo(0.106, 3)
  })

  it.each(WORKFLOWS)('the three minutes are for "AI software factory": %s keeps up at ten minutes on all ten seeds, with the same work arriving', (id) => {
    const { graph } = old(id)
    const atTen = SEEDS.map((seed) => dayWith(graph, [approvalTakes(600)], seed))
    expect(atTen.map(({ said }) => said.kind)).toEqual(SEEDS.map(() => 'keepsUp'))
    expect(atTen.map(({ run }) => run.totals.started)).toEqual(FIGURES[id].seeds.map((row) => Number(row.split('/')[0])))
  })

  it.each(OLD)('"All green?" fails 15% of the builds, the weight of the drawing\'s own red connector, where its concept says 25%: no rate tuned for the verdict, %s keeps up at 25% as well', (id) => {
    const { doc, graph } = old(id)
    const ci = doc.diagrams?.g_inside_ci
    expect(ci?.nodes.n_inside_ci_verdict.factory?.outcomes).toEqual({ passed: 0.85, failed: 0.15 })
    expect(ci?.edges.e_inside_ci_verdict_to_failed_build.flow?.weight).toBe(0.15)
    const atQuarter = SEEDS.map((seed) => dayWith(graph, [buildsFail(0.25)], seed))
    expect(atQuarter.map(({ said }) => said.kind)).toEqual(SEEDS.map(() => 'keepsUp'))
    expect(atQuarter.map(({ run }) => run.totals.failed)).toEqual(SEEDS.map(() => 0))
  })

  it("the whiteboard's two inputs send what the drawing made of pictures sends: at a plain box's own pace a day is a hundred pieces of work and falls behind at the gate", () => {
    const { doc, graph } = old('whiteboard-workflow')
    const inputs = ['n_production_issue', 'n_customer_need']
    const every = (of: FactoryGraph) => inputs.map((input) => of.stations.get(input)?.every)
    // A production issue every four hours, a customer need every hour, as in the drawing made of pictures.
    expect(every(graph)).toEqual([4 * 3600, 3600])
    expect(every(old('workflow-3d').graph)).toEqual(every(graph))
    // With nothing stored, a plain box that starts work sends every ten minutes.
    const bare = produce(doc, (draft) => {
      for (const input of inputs) delete draft.nodes[input].factory?.every
    })
    const pace = readFactory(bare)
    expect(every(pace)).toEqual([600, 600])
    // Then a day is a hundred pieces of work, and on the luck it ships with it falls behind at the one person of the gate.
    const days = SEEDS.map((seed) => simulate(pace, DAY, { seed }))
    expect(days.map((run) => run.totals.started)).toEqual([102, 93, 93, 95, 91, 97, 96, 96, 98, 97])
    const shipped = simulate(pace, DAY)
    expect(tally(shipped)).toBe('102/81/0/21')
    const said = verdict(shipped, pace, readRun(shipped, pace))
    expect(said).toMatchObject({ kind: 'fallsBehind', at: 'n_prod_pipeline/n_inside_pipeline_approval' })
    expect(said.say).toBe('Falls behind at PROD PIPELINE, inside: Approval')
    expect(shipped.stations['n_prod_pipeline/n_inside_pipeline_approval']).toMatchObject({ longestLine: 11 })
    // As drawn the same day is eleven pieces of work.
    expect(tally(simulate(graph, DAY))).toBe('11/10/0/1')
  })
})
