import { describe, expect, it } from 'vitest'
import { adviseFactory } from '../../factory/advice'
import { checkScenario, readFactory, simulate } from '../../factory/engine'
import { spansOf, story } from '../../factory/engine/testkit'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import type { ArchDocument, FactoryRun, ID } from '../../model/types'
import { applyWrap, planWrap, wrapShape } from '../../model/wrap'
import type { WrapAs } from '../../model/wrap'
import { loadSample } from '../../samples'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { line, link, MIDDLE, scenario, shape, step, wrapped, wrappedBefore } from './fixtures'
import { equalWays, runLines, waysAboveLine, waysBelowLine } from './runLines'

/** The lines the dialog would say for a wrap of these shapes of the main diagram. */
function lines(doc: ArchDocument, ids: readonly ID[], as: WrapAs = { concept: 'step', label: 'Step' }, drawn = doc): string[] {
  const plan = planWrap(doc, ids, wrapShape(doc, as, 'w'), as.layerId ? { layerId: as.layerId } : {})
  if (!plan) throw new Error('no plan')
  return runLines(doc, plan, drawn)
}

const byLabel = (doc: ArchDocument, label: string): ID => {
  const found = Object.values(doc.nodes).find((node) => node.label.replace(/\s+/g, ' ').trim() === label)
  if (!found) throw new Error(`No shape "${label}"`)
  return found.id
}

/** Started, done, failed, open, and the hours the run took to one decimal. */
const figures = (run: FactoryRun): number[] => [run.totals.started, run.totals.done, run.totals.failed, run.totals.open, Math.round(run.ended / 360) / 10]
const outcomes = (run: FactoryRun, at: string): string[] => spansOf(run, { item: 0, kind: 'work', at }).map((span) => span.outcome ?? '')
const lead = (doc: ArchDocument, index: number): FactoryRun => simulate(readFactory(doc), doc.factory!.scenarios[index], { part: 'lead' })
const codes = (graph: ReturnType<typeof readFactory>): string[] => graph.problems.map((problem) => problem.code)
/** Build's list for a scenario, every row with its level, ideas included. */
const list = (doc: ArchDocument, index: number): string[] => adviseFactory(doc, readFactory(doc), doc.factory?.scenarios[index]).map((finding) => `${finding.level} ${finding.code}: ${finding.say}`)

describe('what the dialog says under "For a run"', () => {
  it('says nothing where a run goes through the new shape as it went through the shapes', () => {
    expect(lines(line(), MIDDLE)).toEqual([])
    // "Ticket to merged pull request": the lead of either scenario passes the three in a row.
    const ticket = ticketToPullRequest('classic')
    const three = ['Pull request', 'CI pipeline', 'Reviewer agent'].map((label) => byLabel(ticket, label))
    expect(lines(ticket, three)).toEqual([])
  })

  it('says nothing where a story sends work on from one of the shapes for an outcome: the shape inside shows that outcome, as it did', () => {
    const ticket = ticketToPullRequest('classic')
    const three = ['Pull request', 'CI pipeline', 'Reviewer agent'].map((label) => byLabel(ticket, label))
    const told = ticket.factory!.scenarios[1]
    expect(told.name).toContain('CI goes red once')
    expect(lines(ticket, three)).toEqual([])
    // Before, CI pipeline's first visit failed. After the wrap the step along the connector that comes out of
    // CI pipeline is found at it, inside, and gives it that outcome (where it showed "passed" twice before a
    // connector could say a shape inside).
    const ci = byLabel(ticket, 'CI pipeline')
    const before = simulate(readFactory(ticket), told)
    expect(outcomes(before, ci)).toEqual(['failed', 'passed'])
    const { next } = wrapped(ticket, three)
    const after = simulate(readFactory(next), next.factory!.scenarios[1])
    expect(outcomes(after, `w/${ci}`)).toEqual(['failed', 'passed'])
    expect(outcomes(after, 'w')[0]).toBe('failed')
    expect(outcomes(simulate(readFactory(wrappedBefore(ticket, three).next), told), `w/${ci}`)).toEqual(['passed', 'passed'])
    // The story is whole: the same steps, none that cannot happen, and it ends when it did.
    expect(checkScenario(readFactory(next), next.factory!.scenarios[1])).toEqual([])
    expect(after.ended).toBe(before.ended)
    // A hand-off that asks for no outcome, and a step that goes back along one, say nothing either.
    const plain = line()
    plain.factory!.scenarios[0].steps.push({ id: 's6', hops: [{ edge: 'back', back: true }], say: 'Back it goes.' })
    expect(lines(plain, MIDDLE)).toEqual([])
  })

  it('a told outcome is the one the shape inside shows, whatever it is, in every case that was said before', () => {
    const ticket = ticketToPullRequest('classic')
    const [first, second] = ticket.factory!.scenarios
    const ci = byLabel(ticket, 'CI pipeline')
    // Pull request and CI pipeline: the first story leaves CI pipeline as passed, the second as failed first.
    const pair = ['Pull request', 'CI pipeline'].map((label) => byLabel(ticket, label))
    expect(lines(ticket, pair)).toEqual([])
    const { next } = wrapped(ticket, pair)
    expect([outcomes(lead(ticket, 0), ci), outcomes(lead(next, 0), `w/${ci}`)]).toEqual([['passed'], ['passed']])
    expect([outcomes(lead(ticket, 1), ci), outcomes(lead(next, 1), `w/${ci}`)]).toEqual([['failed', 'passed'], ['failed', 'passed']])
    expect(first.name).toBe('A ticket becomes a merged pull request')
    expect(second.name).toContain('CI goes red once')

    // Reviewer agent and Reviewer: both stories leave Reviewer as approved.
    const reviewers = ['Reviewer agent', 'Reviewer'].map((label) => byLabel(ticket, label))
    const reviewer = byLabel(ticket, 'Reviewer')
    expect(lines(ticket, reviewers)).toEqual([])
    const after = wrapped(ticket, reviewers).next
    for (const index of [0, 1]) expect([outcomes(lead(ticket, index), reviewer), outcomes(lead(after, index), `w/${reviewer}`)]).toEqual([['approved'], ['approved']])

    // On the reference a story leaves Filter as kept.
    const reference = agentPlatform('classic')
    const five = ['Listener', 'Filter', 'Classify documents', 'Reconcile', 'Mail agent'].map((label) => byLabel(reference, label))
    expect(lines(reference, five)).toEqual([])

    // A shape that lists no outcome and a step that leaves it as failed: it shows "failed" inside, where it showed "done".
    const plain = line()
    shape(plain, 'bin', 'step', 'Bin', 600, 300)
    link(plain, 'drop', 'lint', 'bin')
    plain.factory!.scenarios[0].steps = [step('s1', 'e1', 'In.'), step('s2', 'e2', 'Built.'), step('s3', 'drop', 'Dropped.')]
    plain.edges.drop.factory = { on: 'failed' }
    expect(lines(plain, ['build', 'lint'])).toEqual([])
    expect([outcomes(lead(plain, 0), 'lint'), outcomes(lead(wrapped(plain, ['build', 'lint']).next, 0), 'w/lint')]).toEqual([['failed'], ['failed']])
    expect(outcomes(lead(wrappedBefore(plain, ['build', 'lint']).next, 0), 'w/lint')).toEqual(['done'])

    // A shape that holds a diagram a run goes into, left for an outcome: it shows that outcome too.
    plain.edges.drop.factory = { on: 'passed' }
    plain.nodes.lint.explodesTo = 'deep'
    plain.nodes.lint.factory = { outcomes: { passed: 0.9, failed: 0.1 } }
    const read = createNode({ id: 'read', concept: 'step', label: 'Read', layerId: 'dl', x: 0, z: 0, theme: 'classic' })
    plain.diagrams = { deep: { id: 'deep', name: 'Inside Lint', layers: [createLayer('Layer 1', 0, 'dl')], groundLayerId: 'dl', nodes: { read }, edges: {}, views: [] } }
    expect(readFactory(plain).stations.get('lint')?.inner).toEqual({ entries: ['lint/read'] })
    expect(lines(plain, ['build', 'lint'])).toEqual([])
    expect([outcomes(lead(plain, 0), 'lint'), outcomes(lead(wrapped(plain, ['build', 'lint']).next, 0), 'w/lint')]).toEqual([['passed'], ['passed']])
  })

  it('“To fix” gains nothing where a limit of laps inside the new shape ends a way back: the checks read through the way in', () => {
    const doc = createDocument('Laps')
    shape(doc, 'ticket', 'trigger', 'Ticket', 0)
    shape(doc, 'build', 'step', 'Build', 300)
    shape(doc, 'tidy', 'step', 'Tidy', 600)
    shape(doc, 'check', 'step', 'Check', 900)
    shape(doc, 'done', 'step', 'Done', 1200)
    shape(doc, 'gaveup', 'step', 'Gave up', 600, 300)
    doc.nodes.build.factory = { laps: 3 }
    doc.nodes.check.factory = { outcomes: { failed: 1 } }
    link(doc, 'e1', 'ticket', 'build')
    link(doc, 'e2', 'build', 'tidy')
    link(doc, 'e3', 'tidy', 'check')
    link(doc, 'e4', 'check', 'done')
    link(doc, 'back', 'check', 'build')
    link(doc, 'up', 'build', 'gaveup')
    doc.edges.back.factory = { on: 'failed' }
    doc.edges.up.factory = { on: 'gaveUp' }
    expect(lines(doc, ['build', 'tidy'])).toEqual([])
    const day = scenario('day', 'Day', { load: 'stream', clock: { day: 0, hour: 9, lasts: 4 * 3600, seed: 2 } })
    const { next } = wrapped(doc, ['build', 'tidy'])
    // The way back goes in at Build, which has the limit: nothing is new to fix (with nothing said, as a wrap
    // was written before, the warning that work can go round for ever was new).
    expect(codes(readFactory(doc))).toEqual([])
    expect(codes(readFactory(next))).toEqual([])
    expect(codes(readFactory(wrappedBefore(doc, ['build', 'tidy']).next))).toEqual(['loopWithoutLimit'])
    expect(adviseFactory(next, readFactory(next), day)).toEqual(adviseFactory(doc, readFactory(doc), day))
    // And every piece of work goes round as often and gives up as it did.
    const before = simulate(readFactory(doc), day)
    const after = simulate(readFactory(next), day)
    const rounds = (run: FactoryRun, at: string): number[] => run.items.filter((item) => item.parent === null).map((item) => spansOf(run, { item: item.id, kind: 'work', at }).length)
    expect(rounds(after, 'check')).toEqual(rounds(before, 'check'))
    expect(rounds(after, 'gaveup')).toEqual(rounds(before, 'gaveup'))
    expect(rounds(before, 'check').length).toBeGreaterThan(0)
    expect(figures(after)).toEqual(figures(before))
  })

  it('says of a kind that does no work that a run will not go inside it, and nothing else', () => {
    expect(lines(line(), MIDDLE, { concept: 'queue', label: 'Queue' })).toEqual(['As “Queue” it only holds work: a run will not go inside it.'])
    // A trigger that work is handed to does that work (the model's rule): at the head of the line it starts work.
    expect(lines(line(), MIDDLE, { concept: 'trigger', label: 'Trigger' })).toEqual([])
    const head = line()
    delete head.edges.back
    expect(lines(head, ['ticket', 'build'], { concept: 'trigger', label: 'Trigger' })).toEqual(['As “Trigger” it starts work and sends it on: a run will not go inside it.'])
    expect(lines(line(), MIDDLE, { kind: 'note', label: 'Note' })).toEqual(['As “Sticky note” it takes no part in a run: a run will not go inside it.'])
    // And so it is: work that comes to a queue with a diagram inside never visits the shapes inside.
    const { next } = wrapped(line(), MIDDLE, { concept: 'queue', label: 'Queue' })
    const run = simulate(readFactory(next), next.factory!.scenarios[0])
    expect(spansOf(run, { at: 'w/build' })).toEqual([])
  })

  it('says of a kind with a limit of its own that work waits for it', () => {
    expect(lines(line(), MIDDLE, { concept: 'ci-pipeline', label: 'CI pipeline' })).toEqual(['As “CI pipeline” it takes 4 at a time: work waits for it before it goes inside.'])
    expect(lines(line(), MIDDLE, { concept: 'reviewer', label: 'Reviewer' })).toEqual(['As “Reviewer” it takes 1 at a time and works in office hours: work waits for it before it goes inside.'])
  })

  it('“To fix” gains nothing where a shape inside waits for every part of a split outside', () => {
    const doc = createDocument('Join')
    shape(doc, 'ticket', 'trigger', 'Ticket', 0)
    shape(doc, 'plan', 'step', 'Plan', 300)
    shape(doc, 'lint', 'step', 'Lint', 600, -150)
    shape(doc, 'tests', 'step', 'Tests', 600, 150)
    shape(doc, 'gather', 'step', 'Gather', 900)
    shape(doc, 'report', 'step', 'Report', 1200)
    doc.nodes.plan.factory = { sends: 'all' }
    doc.nodes.gather.factory = { joins: true }
    link(doc, 'e1', 'ticket', 'plan')
    link(doc, 'e2', 'plan', 'lint')
    link(doc, 'e3', 'plan', 'tests')
    link(doc, 'e4', 'lint', 'gather')
    link(doc, 'e5', 'tests', 'gather')
    link(doc, 'e6', 'gather', 'report')
    expect(lines(doc, ['gather', 'report'])).toEqual([])
    const day = scenario('day', 'Day', { load: 'stream', clock: { day: 0, hour: 9, lasts: 4 * 3600, seed: 2 } })
    const { next } = wrapped(doc, ['gather', 'report'])
    // Both parts go in at Gather, and the checks see the split behind the ways in (with nothing said, as a wrap
    // was written before, "there is nothing to wait for" was new).
    expect(readFactory(doc).problems).toEqual([])
    expect(readFactory(next).problems).toEqual([])
    expect(codes(readFactory(wrappedBefore(doc, ['gather', 'report']).next))).toEqual(['joinWithoutSplit'])
    expect(adviseFactory(next, readFactory(next), day)).toEqual(adviseFactory(doc, readFactory(doc), day))
    const before = simulate(readFactory(doc), day)
    const after = simulate(readFactory(next), day)
    expect(figures(after)).toEqual(figures(before))
    expect(before.totals.done).toBeGreaterThan(0)
    // The split wrapped with the shape that waits: nothing to say either.
    expect(lines(doc, ['plan', 'lint', 'tests', 'gather'])).toEqual([])
  })

  it('work that comes in at another shape than the first goes in at that shape, and nothing is said', () => {
    const doc = line()
    link(doc, 'also', 'ticket', 'unit')
    expect(lines(doc, MIDDLE)).toEqual([])
    delete doc.edges.e1
    expect(lines(doc, MIDDLE)).toEqual([])
    // So it is: the work goes in at Unit tests, where its connector led, and not at Build (where all of it went
    // in before a connector could say a shape inside).
    const one = scenario('one', 'One piece of work')
    expect(story(simulate(readFactory(doc), one))).toBe('work ticket 0 > move also 0 > work unit 0-30 done > move e4 30 > work integration 30-60 done > move e5 60 > work review 60-1260 approved')
    expect(story(simulate(readFactory(wrapped(doc, MIDDLE).next), one))).toBe(
      'work ticket 0 > move also 0 > work w 0-60 done > work w/unit 0-30 done > move w/e4 30 > work w/integration 30-60 done > move e5 60 > work review 60-1260 approved',
    )
    expect(story(simulate(readFactory(wrappedBefore(doc, MIDDLE).next), one))).toContain('work w 0-120 done > work w/build 0-30 done')
  })

  it('the calls that leave the shapes are made after the wrap, by the shape that made them, and a story’s step along one happens', () => {
    const doc = createDocument('Calls')
    shape(doc, 'start', 'trigger', 'Start', 0)
    shape(doc, 'agent', 'ephemeral-agent', 'Agent', 300)
    shape(doc, 'pr', 'pull-request', 'Pull request', 600)
    shape(doc, 'model', 'bedrock', 'Model', 300, 300)
    shape(doc, 'tools', 'mcp-server', 'Tools', 600, 300)
    link(doc, 'a', 'start', 'agent')
    link(doc, 'b', 'agent', 'pr')
    link(doc, 'm', 'agent', 'model')
    link(doc, 't', 'agent', 'tools')
    doc.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [scenario('told', 'With a call', { starts: [{ at: { node: 'start' }, when: 0 }], steps: [step('s1', 'a', 'In.'), step('s2', 'm', 'It asks the model.'), step('s3', 'b', 'On.')] })] }
    expect(lines(doc, ['agent', 'pr'])).toEqual([])
    const told = doc.factory.scenarios[0]
    const before = simulate(readFactory(doc), told)
    expect(spansOf(before, { at: 'model' })).toHaveLength(1)
    const { next } = wrapped(doc, ['agent', 'pr'])
    expect([next.edges.m.source, next.edges.t.source]).toEqual([
      { nodeId: 'w', side: 'auto', inside: 'agent' },
      { nodeId: 'w', side: 'auto', inside: 'agent' },
    ])
    const graph = readFactory(next)
    const after = simulate(graph, next.factory!.scenarios[0])
    // The call is in the record, the Agent takes as long as it did, and no step "cannot happen".
    expect(spansOf(after, { at: 'model' })).toHaveLength(1)
    expect(story(before)).toBe('work start 0 > move a 0 > work agent 0-608 done > move b 608 > work pr 608 done')
    expect(story(after)).toBe('work start 0 > move a 0 > work w 0-608 done > work w/agent 0-608 done > move w/b 608 > work w/pr 608 done')
    expect(checkScenario(graph, next.factory!.scenarios[0])).toEqual([])
    expect(after.spans.find((span) => span.kind === 'move' && span.at === 'm')?.step).toBe('s2')
    // With nothing said, as a wrap was written before, the call was not made and its step could not happen.
    const old = wrappedBefore(doc, ['agent', 'pr']).next
    expect(spansOf(simulate(readFactory(old), old.factory!.scenarios[0]), { at: 'model' })).toEqual([])
    expect(checkScenario(readFactory(old), old.factory!.scenarios[0]).map((problem) => problem.code)).toContain('stepCannotHappen')
  })

  it('work leaves the new shape by the connector of the shape it ended at, and nothing is said of hand-offs that leave from several shapes', () => {
    const doc = line()
    link(doc, 'early', 'lint', 'review')
    expect(lines(doc, MIDDLE)).toEqual([])
    doc.edges.early.factory = { on: 'failed' }
    expect(lines(doc, MIDDLE)).toEqual([])
    // Lint's own way out for failed work is taken by work that failed at Lint, and by no other: in a day's
    // stream every piece that travels it was last worked on at Lint.
    doc.nodes.lint.factory = { outcomes: { done: 0.7, failed: 0.3 } }
    const day = scenario('day', 'A working day', { load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 3 } })
    const { next } = wrapped(doc, MIDDLE)
    const run = simulate(readFactory(next), day)
    const early = run.spans.filter((span) => span.kind === 'move' && span.at === 'early')
    expect(early.length).toBeGreaterThan(0)
    for (const move of early) {
      const last = run.spans.filter((span) => span.item === move.item && span.kind === 'work' && span.at !== 'w' && span.end <= move.start).pop()
      expect([last?.at, last?.outcome]).toEqual(['w/lint', 'failed'])
    }
  })

  it('calls each shape what it is called in the drawing of the stage, and reads the run from the file', () => {
    const doc = line()
    const drawn = structuredClone(doc)
    drawn.nodes.ticket = { ...drawn.nodes.ticket, label: 'Order' }
    const says = lines(doc, ['ticket', 'build'], undefined, drawn)
    expect(says).toEqual(lines(doc, ['ticket', 'build']).map((said) => said.replaceAll('Ticket', 'Order')))
    expect(says.join(' ')).toContain('Order starts work by itself.')
  })

  it('says of a trigger among the shapes that it will not start work inside, and that the new shape stands in as the start where no other shape starts work', () => {
    const standsIn = 'After the wrap nothing on this diagram starts work by itself, so the new shape stands in as the start: work keeps arriving at the app’s own pace, not as Ticket sent it.'
    // With the way back to Build, work comes in from outside too: it goes in at Build, where the way back led.
    expect(lines(line(), ['ticket', 'build'])).toEqual(['Ticket starts work by itself. Inside the new shape it will not.', standsIn])
    const doc = line()
    delete doc.edges.back
    expect(lines(doc, ['ticket', 'build'])).toEqual(['Ticket starts work by itself. Inside the new shape it will not.', standsIn])
    const stream = scenario('day', 'A day', { load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 3 } })
    const before = simulate(readFactory(doc), stream)
    const { next } = wrapped(doc, ['ticket', 'build'])
    const graph = readFactory(next)
    const after = simulate(graph, stream)
    // The trigger is the way in and sends nothing by itself; with no source left outside, the new shape stands
    // in as the start and sends every ten minutes (the engine's rule), where the trigger sent in office hours.
    // A way in or out does not cure this.
    expect(graph.stations.get('w')?.inner).toEqual({ entries: ['w/ticket'] })
    expect(story(after, 0)).toContain('work w 0-30 done > work w/ticket 0 > move w/e1 0 > work w/build 0-30 done > move e2 30 > work lint')
    expect([before.totals.started, after.totals.started]).toEqual([23, 50])
  })

  it('says that no work keeps arriving where no shape is left to stand in as the start: the shapes left on the diagram only answer each other', () => {
    // A planner takes the ticket and asks a coder, who asks it back. Wrapped with the trigger, the new shape and
    // the coder only answer each other's calls: the engine names no shape to start work in the trigger's place.
    const doc = createDocument('Callers')
    shape(doc, 'ticket', 'trigger', 'Ticket', 0)
    shape(doc, 'planner', 'step', 'Planner', 300)
    shape(doc, 'coder', 'step', 'Coder', 600)
    link(doc, 'e1', 'ticket', 'planner')
    link(doc, 'ask', 'planner', 'coder')
    link(doc, 'asked', 'coder', 'planner')
    doc.edges.ask.factory = { role: 'call' }
    doc.edges.asked.factory = { role: 'call' }
    doc.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [scenario('day', 'A day', { load: 'stream', clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 3 } })] }
    expect(lines(doc, ['ticket', 'planner'])).toEqual([
      'Ticket starts work by itself. Inside the new shape it will not.',
      'After the wrap nothing on this diagram starts work by itself, and no shape stands in as the start: no work keeps arriving, where Ticket sent it.',
    ])
    const graph = readFactory(wrapped(doc, ['ticket', 'planner']).next)
    expect(graph.entries).toEqual([])
    expect(graph.problems.filter((problem) => problem.code === 'noSource').map((problem) => problem.say)).toEqual(['Nothing starts work here: add a trigger, or make one shape a source.'])
  })

  it('on "Ticket to merged pull request", New ticket and Coding agent: the stream starts at the new shape at another pace, and the dialog says so before the wrap', () => {
    const ticket = ticketToPullRequest('classic')
    const two = ['New ticket', 'Coding agent'].map((label) => byLabel(ticket, label))
    expect(lines(ticket, two)).toEqual([
      'New ticket starts work by itself. Inside the new shape it will not.',
      'After the wrap nothing on this diagram starts work by itself, so the new shape stands in as the start: work keeps arriving at the app’s own pace, not as New ticket sent it.',
    ])
    // New ticket sent in office hours; the shape that stands in sends at all hours (the engine's rule for a
    // drawing with no source: a way in or out does not cure it). The scenario's own start stays at New ticket.
    const { next } = wrapped(ticket, two)
    const counts = (doc: ArchDocument): number[] => figures(simulate(readFactory(doc), doc.factory!.scenarios[0])).slice(0, 4)
    expect(next.factory!.scenarios[0].starts[0].at).toEqual({ node: byLabel(ticket, 'New ticket'), diagram: 'g1' })
    expect(readFactory(next).problems.filter((problem) => problem.code === 'noSource').map((problem) => problem.say)).toEqual(['Nothing starts work here, so Step stands in as the start. Add a trigger, or make one shape a source.'])
    expect([counts(ticket), counts(next)]).toEqual([[90, 83, 0, 7], [721, 129, 0, 592]])
  })

  it('on the reference, Mail stream and Listener: other shapes still start work, so the line about the trigger stands alone, and the stream sends one piece of work', () => {
    const doc = agentPlatform('classic')
    const two = ['Mail stream', 'Listener'].map((label) => byLabel(doc, label))
    expect(lines(doc, two)).toEqual(['Mail stream starts work by itself. Inside the new shape it will not.'])
    const { next } = wrapped(doc, two)
    const mail = doc.factory!.scenarios.findIndex((one) => one.name === 'Every email, then in batches')
    const counts = (of: ArchDocument): number[] => figures(simulate(readFactory(of), of.factory!.scenarios[mail])).slice(0, 4)
    expect([counts(doc), counts(next)]).toEqual([[41, 12, 0, 1], [1, 1, 0, 0]])
  })

  it('on "AI software factory", the three shapes that start work: one line for the three, and the line that names the shape that stands in as the start, all in the dialog’s three rows', () => {
    const doc = loadSample('ai-software-factory') as ArchDocument
    const three = ['Chat message', 'Webhook', 'Schedule'].map((label) => byLabel(doc, label))
    expect(lines(doc, three)).toEqual([
      'A run will not go inside the new shape: work that comes to it is done by the shape itself.',
      'Chat message, Webhook and Schedule start work by themselves. Inside the new shape they will not.',
      'After the wrap nothing on this diagram starts work by itself, so Kiro IDE stands in as the start: work keeps arriving at the app’s own pace, not as Chat message, Webhook and Schedule sent it.',
    ])
    const { next } = wrapped(doc, three)
    expect(readFactory(next).problems.filter((problem) => problem.code === 'noSource').map((problem) => problem.say)).toEqual(['Nothing starts work here, so Kiro IDE stands in as the start. Add a trigger, or make one shape a source.'])
    const counts = (of: ArchDocument): number[] => figures(simulate(readFactory(of), of.factory!.scenarios[0])).slice(0, 4)
    expect(doc.factory!.scenarios[0].name).toBe('A chat message becomes a release')
    expect([counts(doc), counts(next)]).toEqual([[13, 11, 0, 2], [44, 42, 0, 2]])
  })

  it('on the reference, all four shapes that start work: the line that says the new shape stands in is the third row, not behind "and 3 more"', () => {
    const doc = agentPlatform('classic')
    const four = ['Partner', 'Month-end', 'Mail stream', 'Monitor'].map((label) => byLabel(doc, label))
    const said = lines(doc, four)
    expect(said).toEqual([
      'A run will not go inside the new shape: work that comes to it is done by the shape itself.',
      'Partner, Month-end, Mail stream and 1 more start work by themselves. Inside the new shape they will not.',
      'After the wrap nothing on this diagram starts work by itself, so the new shape stands in as the start: work keeps arriving at the app’s own pace, not as Partner, Month-end, Mail stream and 1 more sent it.',
    ])
    const { next } = wrapped(doc, four)
    const mail = doc.factory!.scenarios.findIndex((one) => one.name === 'Every email, then in batches')
    const budget = doc.factory!.scenarios.findIndex((one) => one.name === 'A budget runs out')
    const counts = (of: ArchDocument, index: number): number[] => figures(simulate(readFactory(of), of.factory!.scenarios[index])).slice(0, 4)
    expect([counts(doc, mail), counts(next, mail)]).toEqual([[41, 12, 0, 1], [50, 50, 0, 0]])
    expect([counts(doc, budget), counts(next, budget)]).toEqual([[51, 6, 38, 1], [50, 50, 0, 0]])
  })

  it('a story that begins inside the shapes begins there after the wrap, with no start added, and plays to its last step', () => {
    const doc = line()
    doc.factory!.scenarios = [scenario('inside', 'Begins at Build', { steps: [step('i1', 'e2', 'Built.'), step('i2', 'e3', 'Lint passes.'), step('i3', 'e4', 'Tests pass.'), step('i4', 'e5', 'To review.')] })]
    expect(lines(doc, MIDDLE)).toEqual([])
    const { next } = wrapped(doc, MIDDLE)
    const told = next.factory!.scenarios[0]
    expect(told.starts).toEqual([])
    const graph = readFactory(next)
    expect(checkScenario(graph, told)).toEqual([])
    const run = simulate(graph, told)
    // The same visits at the same times as before the wrap; the new shape itself is not visited by work that begins inside it.
    expect(story(simulate(readFactory(doc), doc.factory!.scenarios[0]))).toBe(
      'work build 0-30 done > move e2 30 > work lint 30-60 done > move e3 60 > work unit 60-90 done > move e4 90 > work integration 90-120 done > move e5 120 > work review 120-1320 approved',
    )
    expect(story(run)).toBe(
      'work w/build 0-30 done > move w/e2 30 > work w/lint 30-60 done > move w/e3 60 > work w/unit 60-90 done > move w/e4 90 > work w/integration 90-120 done > move e5 120 > work review 120-1320 approved',
    )
    expect([...new Set(run.spans.filter((span) => span.step !== undefined).map((span) => span.step))]).toEqual(['i1', 'i2', 'i3', 'i4'])

    // One that begins at a shape that is not the first, and one that starts at one: nothing to say, and each begins where it began.
    doc.factory!.scenarios = [scenario('late', 'Begins at Lint', { steps: [step('i2', 'e3', 'Lint passes.'), step('i3', 'e4', 'Tests pass.')] }), scenario('later', 'Starts at Unit tests', { starts: [{ at: { node: 'unit' }, when: 0 }] })]
    expect(lines(doc, MIDDLE)).toEqual([])
    const late = wrapped(doc, MIDDLE).next
    expect(late.factory!.scenarios.map((one) => one.starts)).toEqual([[], [{ at: { node: 'unit', diagram: 'g1' }, when: 0 }]])
    expect(story(simulate(readFactory(late), late.factory!.scenarios[0]))).toBe('work w/lint 0-30 done > move w/e3 30 > work w/unit 30-60 done > move w/e4 60 > work w/integration 60-90 done')
    expect(story(simulate(readFactory(late), late.factory!.scenarios[1]))).toBe('work w/unit 0-30 done > move w/e4 30 > work w/integration 30-60 done > move e5 60 > work review 60-1260 approved')
    for (const index of [0, 1]) expect(checkScenario(readFactory(late), late.factory!.scenarios[index])).toEqual([])
  })

  it('on the reference says nothing when Lead agent, Task board and Swarm are wrapped: no line about where work comes in, the calls or the computers', () => {
    const doc = agentPlatform('classic')
    const three = ['Lead agent', 'Task board', 'Swarm'].map((label) => byLabel(doc, label))
    expect(lines(doc, three)).toEqual([])
  })

  it('on the reference both uses of the cloud computers stay, each saying its shape, the scenario starts at Task board inside, and a thousand are done as before the wrap', () => {
    const doc = agentPlatform('classic')
    const three = ['Lead agent', 'Task board', 'Swarm'].map((label) => byLabel(doc, label))
    const name = 'A thousand agents on a hundred computers'
    const of = (from: ArchDocument) => from.factory!.scenarios.find((one) => one.name === name)!
    expect(figures(simulate(readFactory(doc), of(doc)))).toEqual([1000, 1000, 0, 0, 2.4])
    const { next, plan } = wrapped(doc, three)
    // Nothing is folded into one: ten connectors cross, and each says the shape it led to.
    expect(plan.merged).toEqual([])
    expect(plan.crossing).toHaveLength(10)
    expect(next.edges.e_swarm_to_computers.source).toEqual({ nodeId: 'w', side: 'e', inside: 'n_swarm' })
    expect(next.edges.e_lead_to_computers.source).toEqual({ nodeId: 'w', side: 'w', inside: 'n_lead' })
    expect(plan.crossing.map((id) => (next.edges[id].source.nodeId === 'w' ? next.edges[id].source : next.edges[id].target).inside)).toEqual([
      'n_lead', 'n_lead', 'n_lead', 'n_lead', 'n_lead', 'n_lead', 'n_lead', 'n_swarm', 'n_swarm', 'n_swarm',
    ])
    // Rule 4 as it was amended by its look: an end keeps its side where the side faces where the connector goes
    // next. Lead agent's five left east for a bend point the wrap takes away; the bend point they keep lies beyond
    // the new shape's south-west corner and they go on along x from it, so they leave the new shape west.
    expect(plan.crossing.map((id) => (next.edges[id].source.nodeId === 'w' ? next.edges[id].source : next.edges[id].target).side)).toEqual(['n', 'w', 'w', 'w', 'w', 'w', 'w', 'e', 'e', 'e'])
    // The two connectors from an agent to a post and to a person keep their reading as calls.
    expect(plan.roles).toEqual({ edges: { e_lead_to_post: 'call', e_lead_to_ask: 'call' }, nodes: {} })
    // The start stays at Task board, inside.
    expect(of(next).starts.map((start) => start.at)).toEqual([{ node: 'n_task_board', diagram: 'g1' }])
    const graph = readFactory(next)
    expect(graph.problems).toEqual([])
    expect(lines(doc, three)).toEqual([])
    // 1,000 done as before the wrap, in the hours the engine's own test pins (chance is drawn under a shape's
    // id, and a shape inside has another: 2.7 h where it was 2.4), where this wrap got 210 and 790 in 42.1 h.
    expect(figures(simulate(graph, of(next)))).toEqual([1000, 1000, 0, 0, 2.7])
    expect(checkScenario(graph, of(next))).toEqual([])
    expect(of(next).steps).toHaveLength(3)
    // A shape wrapped before a connector could say a shape inside runs as it did.
    const old = wrappedBefore(doc, three).next
    expect(figures(simulate(readFactory(old), of(old)))).toEqual([1000, 210, 790, 0, 42.1])
  })

  it('on the reference every scenario ends with the same done, failed and open before and after the wrap of the three, and Build’s list gains nothing', () => {
    const doc = agentPlatform('classic')
    const three = ['Lead agent', 'Task board', 'Swarm'].map((label) => byLabel(doc, label))
    const { next } = wrapped(doc, three)
    const graph = readFactory(next)
    const rows = doc.factory!.scenarios.map((one, index) => {
      const before = figures(simulate(readFactory(doc), one))
      const after = figures(simulate(graph, next.factory!.scenarios[index]))
      expect(after.slice(0, 4), one.name).toEqual(before.slice(0, 4))
      expect(checkScenario(graph, next.factory!.scenarios[index]), one.name).toEqual([])
      expect(list(next, index), one.name).toEqual(list(doc, index))
      return `${one.name}: ${before.join(' ')} | ${after.join(' ')}`
    })
    // Started, done, failed, open and hours, before | wrapped. The hours differ in the two scenarios whose work
    // is worked on inside the new shape by chance (a time is drawn under a shape's id).
    expect(rows).toEqual([
      'Month-end close: 40 40 0 0 79.8 | 40 40 0 0 79.8',
      'The platform, part by part: 0 0 0 0 0 | 0 0 0 0 0',
      'What people see, what the agents did: 1 1 0 0 0.2 | 1 1 0 0 0.2',
      'An approval that waits over a weekend: 1 1 0 0 63.6 | 1 1 0 0 63.6',
      'Every email, then in batches: 41 12 0 1 8 | 41 12 0 1 8',
      'A thousand agents on a hundred computers: 1000 1000 0 0 2.4 | 1000 1000 0 0 2.7',
      'A durable workflow survives a crash: 1 1 0 0 24.4 | 1 1 0 0 24.4',
      'A budget runs out: 51 6 38 1 8 | 51 6 38 1 8',
      'A kill switch stops the swarm: 40 40 0 0 1.3 | 40 40 0 0 1',
    ])
  })

  it('says nothing, and the wrap still works, when the engine cannot read the document', () => {
    const doc = line()
    const plan = planWrap(doc, MIDDLE, wrapShape(doc, { concept: 'step', label: 'Step' }, 'w'))!
    const broken = { ...doc, nodes: null } as unknown as ArchDocument
    expect(runLines(broken, plan, broken)).toEqual([])
  })
})

describe('one level deep: what the diagram above says of the shapes', () => {
  /** The line as the diagram "gx", open, inside the shape "door" of a host whose connectors say shapes of it. */
  function open(ways: Array<[ID, 'source' | 'target', ID]>, doors: ID[] = ['door']): ArchDocument {
    const inner = line()
    const host = createDocument('Host')
    for (const id of [...doors, 'far']) host.nodes[id] = createNode({ id, concept: 'step', label: id === 'far' ? 'Far' : 'Step', layerId: host.groundLayerId })
    for (const id of doors) host.nodes[id].explodesTo = 'gx'
    ways.forEach(([door, end, inside], index) => {
      const edge = createEdge({ id: `way${index}`, source: end === 'source' ? door : 'far', target: end === 'source' ? 'far' : door })
      edge[end].inside = inside
      host.edges[edge.id] = edge
    })
    return {
      ...host,
      layers: inner.layers,
      groundLayerId: inner.groundLayerId,
      nodes: inner.nodes,
      edges: inner.edges,
      views: [],
      factory: inner.factory,
      diagrams: { gx: { id: 'gx', name: 'Inside Step', layers: [], groundLayerId: '', nodes: {}, edges: {}, views: [] } },
      openDiagramId: 'gx',
      trail: [{ layers: host.layers, groundLayerId: host.groundLayerId, nodes: host.nodes, edges: host.edges, views: [], diagramId: null, viaNodeId: 'door' }],
    }
  }
  const plan = (doc: ArchDocument) => planWrap(doc, MIDDLE, wrapShape(doc, { concept: 'step', label: 'Step' }, 'w'))!

  it('says first how many connectors of the shape above go in at or come out of the shapes, and that they will lead to the new shape', () => {
    const three = open([['door', 'target', 'build'], ['door', 'source', 'integration'], ['door', 'target', 'lint'], ['door', 'target', 'review']])
    expect(waysAboveLine(three, plan(three))).toBe('3 connectors of “Step” go in at or come out of these shapes. After the wrap they lead to the new shape, and inside it the app chooses.')
    expect(runLines(three, plan(three), three)[0]).toBe('3 connectors of “Step” go in at or come out of these shapes. After the wrap they lead to the new shape, and inside it the app chooses.')
    const one = open([['door', 'target', 'unit']])
    expect(runLines(one, plan(one), one)).toEqual(['1 connector of “Step” goes in at or comes out of these shapes. After the wrap it leads to the new shape, and inside it the app chooses.'])
    // Of several shapes that open the diagram: counted, and no shape named.
    const shared = open([['door', 'target', 'build'], ['second', 'source', 'unit']], ['door', 'second'])
    expect(waysAboveLine(shared, plan(shared))).toBe('2 connectors go in at or come out of these shapes. After the wrap they lead to the new shape, and inside it the app chooses.')
    // A kind that lets no run inside is said after it.
    const queue = planWrap(one, MIDDLE, wrapShape(one, { concept: 'queue', label: 'Queue' }, 'w'))!
    expect(runLines(one, queue, one)).toEqual([
      '1 connector of “Step” goes in at or comes out of these shapes. After the wrap it leads to the new shape, and inside it the app chooses.',
      'As “Queue” it only holds work: a run will not go inside it.',
    ])
  })

  it('says nothing where none of them names one of the shapes, and in the main diagram', () => {
    const none = open([['door', 'target', 'review'], ['door', 'source', 'ticket']])
    expect(waysAboveLine(none, plan(none))).toBeNull()
    expect(runLines(none, plan(none), none)).toEqual([])
    expect(waysAboveLine(line(), plan(line()))).toBeNull()
  })
})

describe('one level deep: what connectors say inside a shape that is wrapped again', () => {
  /** The line with its middle wrapped as "Step": the connector from Ticket goes in at Build, the one to Review comes out of Integration tests. */
  const once = (): ArchDocument => wrapped(line(), MIDDLE).next
  const again = (doc: ArchDocument, ids: readonly ID[]) => planWrap(doc, ids, wrapShape(doc, { concept: 'step', label: 'Outer' }, 'w2'))!

  it('says how many connectors go in at or come out of a shape inside one of the shapes, and that they will lead to that shape', () => {
    const doc = once()
    expect([doc.edges.e1.target, doc.edges.e5.source]).toEqual([{ nodeId: 'w', side: 'auto', inside: 'build' }, { nodeId: 'w', side: 'auto', inside: 'integration' }])
    // "Step" and Review: the connector from Ticket will end at the new shape; the one to Review goes inside with them.
    const withReview = again(doc, ['w', 'review'])
    expect(waysBelowLine(doc, withReview, doc)).toBe('1 connector goes in at or comes out of a shape inside “Step”. After the wrap it leads to “Step”, and inside it the app chooses.')
    expect(runLines(doc, withReview, doc)).toEqual(['1 connector goes in at or comes out of a shape inside “Step”. After the wrap it leads to “Step”, and inside it the app chooses.'])
    // A shape more beside the line, wrapped with "Step": both connectors will end at the new shape.
    shape(doc, 'note', null, 'Note', 600, 300)
    const withNote = again(doc, ['w', 'note'])
    expect(waysBelowLine(doc, withNote, doc)).toBe('2 connectors go in at or come out of a shape inside “Step”. After the wrap they lead to “Step”, and inside it the app chooses.')
    // Two shapes with a diagram inside, each with a connector that says a shape of it: counted, and no shape named.
    doc.diagrams!.gv = { id: 'gv', name: 'Inside Other', layers: [createLayer('Layer 1', 0, 'gvl')], groundLayerId: 'gvl', nodes: { x: createNode({ id: 'x', layerId: 'gvl', label: 'Part' }) }, edges: {}, views: [] }
    doc.nodes.note = { ...doc.nodes.note, explodesTo: 'gv' }
    link(doc, 'tn', 'ticket', 'note')
    doc.edges.tn.target.inside = 'x'
    expect(waysBelowLine(doc, again(doc, ['w', 'note']), doc)).toBe('3 connectors go in at or come out of a shape inside one of these shapes. After the wrap they lead to that shape, and inside it the app chooses.')
  })

  it('is what the wrap does: the end leads to that shape and says no more, and the connector that went inside with it says what it said', () => {
    const doc = once()
    const plan = again(doc, ['w', 'review'])
    const next: ArchDocument = structuredClone(doc)
    applyWrap(next, next, null, plan, { diagram: 'g2', layers: plan.layers.map((_, i) => `g2l${i}`) })
    expect(next.edges.e1.target).toEqual({ nodeId: 'w2', side: 'auto', inside: 'w' })
    expect(next.diagrams?.g2.edges.e5.source).toEqual({ nodeId: 'w', side: 'auto', inside: 'integration' })
  })

  it('says nothing where no connector that will end at the new shape says a shape inside one of the shapes', () => {
    // A shape wrapped before a connector could say a shape inside: nothing is said, so nothing is forgotten.
    const before = wrappedBefore(line(), MIDDLE).next
    expect(waysBelowLine(before, again(before, ['w', 'review']), before)).toBeNull()
    expect(waysBelowLine(line(), planWrap(line(), MIDDLE, wrapShape(line(), { concept: 'step', label: 'Step' }, 'w'))!, line())).toBeNull()
  })
})

describe('ways of equal standing, inside and outside the new shape', () => {
  /** Start, A, then two hand-offs of A for one outcome and one share: to B, which is wrapped with A, and to C, which stays. */
  function fork(first: 'inside' | 'outside'): ArchDocument {
    const doc = createDocument('Fork')
    shape(doc, 'start', 'trigger', 'Start', 0)
    shape(doc, 'a', 'step', 'Sort', 300)
    shape(doc, 'b', 'step', 'Check', 600, -150)
    shape(doc, 'c', 'step', 'File', 600, 150)
    link(doc, 'in', 'start', 'a')
    if (first === 'inside') link(doc, 'ab', 'a', 'b')
    link(doc, 'ac', 'a', 'c')
    if (first === 'outside') link(doc, 'ab', 'a', 'b')
    return doc
  }
  const said = 'Sort hands work on by 2 ways of equal standing, inside and outside the new shape: after the wrap the ones inside come first.'
  const one = scenario('one', 'One piece of work')

  it('says so where the diagram lists a way that leaves the new shape before one that stays inside: after the wrap the one inside is first', () => {
    const doc = fork('outside')
    expect(lines(doc, ['a', 'b'])).toEqual([said])
    expect(equalWays(doc, planWrap(doc, ['a', 'b'], wrapShape(doc, { concept: 'step', label: 'Step' }, 'w'))!)).toEqual([{ from: 'a', ways: 2 }])
    // So the engine has it: a single piece of work took the first listed, to File; inside the new shape Sort's own way comes first.
    expect(story(simulate(readFactory(doc), one))).toBe('work start 0 > move in 0 > work a 0-30 done > move ac 30 > work c 30-60 done')
    expect(story(simulate(readFactory(wrapped(doc, ['a', 'b']).next), one))).toBe('work start 0 > move in 0 > work w 0-60 done > work w/a 0-30 done > move w/ab 30 > work w/b 30-60 done')
  })

  it('says nothing where the one inside is listed first, where the shares differ, where the outcomes differ and where the shape sends to all', () => {
    const doc = fork('inside')
    expect(lines(doc, ['a', 'b'])).toEqual([])
    expect(story(simulate(readFactory(doc), one))).toBe('work start 0 > move in 0 > work a 0-30 done > move ab 30 > work b 30-60 done')
    expect(story(simulate(readFactory(wrapped(doc, ['a', 'b']).next), one))).toBe('work start 0 > move in 0 > work w 0-60 done > work w/a 0-30 done > move w/ab 30 > work w/b 30-60 done')
    const shares = fork('outside')
    shares.edges.ac.factory = { share: 3 }
    expect(lines(shares, ['a', 'b'])).toEqual([])
    const other = fork('outside')
    other.edges.ac.factory = { on: 'failed' }
    expect(lines(other, ['a', 'b'])).toEqual([])
    // A shape that sends to all its ways sends to all of them still: the same work at the same shapes.
    const all = fork('outside')
    all.nodes.a.factory = { sends: 'all' }
    expect(lines(all, ['a', 'b'])).toEqual([])
    const visits = (run: FactoryRun): string[] => run.spans.filter((span) => span.kind === 'work' && span.at !== 'w').map((span) => `${span.at.replace(/^w\//, '')} ${span.start}-${span.end}`).sort()
    expect(visits(simulate(readFactory(wrapped(all, ['a', 'b']).next), one))).toEqual(visits(simulate(readFactory(all), one)))
    expect(visits(simulate(readFactory(all), one))).toEqual(['a 0-30', 'b 30-60', 'c 30-60', 'start 0-0'])
  })
})
