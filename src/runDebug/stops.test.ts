import { describe, expect, it } from 'vitest'
import { doorway, heldByTimer, lineWithReviewer, neverComes, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps, waitForBatch, waitForParts, waitInLine } from '../factory/engine/testcases'
import { readRun, startSimulation } from '../factory/engine'
import { factory, scenario } from '../factory/engine/testkit'
import { listRows, traceOf } from '../factory/observe/trace'
import type { ScenarioStep } from '../model/types'
import { endsInside, splitIntoADiagram, stopsIn, traceFor, workedCase, workedExample } from './stepping.testkit'
import type { Worked } from './stepping.testkit'
import { scopeOf, steppingOf, stopsOfBeats, stopsOfTrace } from './stops'
import type { Stop } from './stops'

/** A stop in a line: "60 arrives second/build, through second/start". */
function said(stop: Stop): string {
  return `${stop.at} ${stop.what} ${stop.station}${stop.through.length > 0 ? `, through ${stop.through.join(' and ')}` : ''}`
}

/** The engine's "doorway": one piece of work through two shapes that hold the same diagram. */
const throughTwoDoors = (): Worked => workedCase(doorway(), { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })
/** The engine's told ticket: an agent that calls a thread, a model through a gateway and a tool, then a pull request that CI fails once. */
const toldTicket = (): Worked => workedCase(ticketToPr(), { steps: [...toldTicketSteps] })
/** "A chat message becomes a release", the scenario's own piece of work: the example the card is tried on. */
const release = (): Worked => workedExample('ai-software-factory', 'A chat message becomes a release', 'lead')

/** One order through "Gate", a shape whose diagram inside takes no time, to a desk. */
const throughAQuickGate = (): Worked =>
  workedCase(
    {
      shapes: [
        { id: 'src', label: 'Orders', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
        { id: 'gate', label: 'Gate', by: 'system', inside: 'quick' },
        { id: 'desk', label: 'Desk', by: 'code', workers: 1, takes: 20 },
        { id: 'out', label: 'Shipped', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'gate' },
        { id: 'b', from: 'gate', to: 'desk' },
        { id: 'c', from: 'desk', to: 'out' },
      ],
      inner: {
        quick: {
          shapes: [
            { id: 'door', label: 'Door', role: 'source', by: 'system', every: 5, makes: 'task' },
            { id: 'stamp', label: 'Stamp', by: 'system' },
          ],
          connectors: [{ id: 'q1', from: 'door', to: 'stamp' }],
        },
      },
    },
    { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] },
  )

/** One order that is shipped while a copy of it is audited (the audit asks a model at 50 s, for 6 s) and filed at 111 s: the two never meet again. */
const partsThatNeverMeet = (shippingTakes: number): Worked =>
  workedCase(
    {
      shapes: [
        { id: 'src', label: 'Orders', role: 'source', by: 'system', makes: 'task', sends: 'all' },
        { id: 'ship', label: 'Ship', by: 'code', workers: 1, takes: shippingTakes },
        { id: 'shipped', label: 'Shipped', by: 'system' },
        { id: 'audit', label: 'Audit', by: 'agent', takes: 100 },
        { id: 'model', label: 'Model', by: 'system', takes: 6 },
        { id: 'file', label: 'File', by: 'code', workers: 1, takes: 5 },
        { id: 'filed', label: 'Filed', by: 'system' },
      ],
      connectors: [
        { id: 'a', from: 'src', to: 'ship' },
        { id: 'b', from: 'src', to: 'audit' },
        { id: 'c', from: 'ship', to: 'shipped' },
        { id: 'd', from: 'audit', to: 'file' },
        { id: 'e', from: 'file', to: 'filed' },
        { id: 'f', from: 'audit', to: 'model', role: 'call' },
      ],
    },
    { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] },
  )

describe('the diagram a shape is in', () => {
  it('is its id without its last part, and the main one for a shape that is in no other', () => {
    expect(scopeOf('n_reviewer')).toBe('')
    expect(scopeOf('n_chief/n_planner')).toBe('n_chief')
    expect(scopeOf('n_plant/n_cell/n_drill')).toBe('n_plant/n_cell')
  })
})

describe('the stops of a piece of work in time', () => {
  it('are where it arrives at a shape, at each diagram it goes into, and where it ends', () => {
    expect(stopsIn(throughTwoDoors()).map(said)).toEqual([
      '0 arrives first, through src',
      '0 arrives first/build, through first/start',
      '40 arrives first/test',
      '60 arrives second',
      '60 arrives second/build, through second/start',
      '100 arrives second/test',
      '120 ends ok',
    ])
  })

  it('name the diagram each is seen in: the main one, or the shape whose diagram it is', () => {
    expect(stopsIn(throughTwoDoors()).map((stop) => stop.scope)).toEqual(['', 'first', 'first', '', 'second', 'second', ''])
  })

  it('stop where the work arrives and not where it leaves: an answer on its way back is no stop', () => {
    const worked = toldTicket()
    const stops = stopsIn(worked)
    const model = listRows(traceFor(worked), () => true).find((row) => row.station === 'model')
    if (!model) throw new Error('the told ticket asks the model')
    const at = stops.findIndex((stop) => stop.station === 'model')
    expect(stops[at]).toMatchObject({ at: model.start, what: 'arrives' })
    // The model's answer sets out when its work ends: nothing is a stop until the agent's next call arrives.
    expect(model.end).toBeGreaterThan(model.start)
    expect(stops[at + 1].station).toBe('tools')
    expect(stops[at + 1].at).toBeGreaterThan(model.end)
  })

  it('give a wait two stops: where the work arrives, and where work on it begins', () => {
    const second = stopsIn(workedCase(waitInLine(), waitInLine().scenario), 1)
    expect(second.map(said)).toEqual(['0 arrives desk, through src', '100 begins desk', '200 ends out'])
  })

  it('give work that was held before it was worked on the same two stops', () => {
    expect(stopsIn(workedCase(waitForBatch(), waitForBatch().scenario)).map(said)).toEqual(['0 arrives pack, through src', '600 begins pack', '610 ends out'])
  })

  it('give a shape that only holds work one stop: nothing begins there', () => {
    expect(stopsIn(workedCase(heldByTimer(), heldByTimer().scenario)).map(said)).toEqual(['0 arrives pause, through src', '600 arrives desk', '630 ends out'])
  })

  it('make every call a stop, where it arrives', () => {
    expect(stopsIn(toldTicket()).slice(0, 6).map((stop) => `${stop.what} ${stop.station}`)).toEqual(['arrives agent', 'begins agent', 'arrives conversation', 'arrives gateway', 'arrives model', 'arrives tools'])
  })

  it('make three calls to one shape three stops', () => {
    const worked = workedCase(lineWithReviewer(), { starts: [{ at: { node: 'tickets' }, when: 0, count: 3 }] })
    expect(stopsIn(worked).filter((stop) => stop.station === 'model')).toHaveLength(3)
  })

  it('make the stops of one moment in one diagram one stop, which names the shape the work stands at and lists what it passed', () => {
    const worked = toldTicket()
    const rows = listRows(traceFor(worked), () => true)
    const [pr, ci] = [rows.find((row) => row.station === 'pr'), rows.find((row) => row.station === 'ci')]
    // The pull request takes no time: the record has the work at CI the moment it arrives there.
    expect(pr?.start).toBe(ci?.start)
    const stops = stopsIn(worked)
    expect(stops.filter((stop) => stop.at === ci?.start)).toEqual([{ at: ci?.start, station: 'ci', scope: '', what: 'arrives', through: ['pr'], until: ci?.end }])
    expect(stops.some((stop) => stop.station === 'pr')).toBe(false)
  })

  it('make one stop of what one moment holds in one diagram, also where the rows of a diagram inside lie between', () => {
    // At 0 s the pull request arrives at Build and, inside it, at Cut; a copy of it arrives at Lint, which the trace lists after the rows inside Build.
    expect(stopsIn(splitIntoADiagram()).map(said)).toEqual(['0 arrives build, through pr', '0 arrives build/cut, through build/door', '30 arrives build/pack', '40 arrives join', '100 arrives merge', '105 ends merge'])
  })

  it('list what the work passed before a diagram that takes no time, and make no stop inside it', () => {
    expect(stopsIn(throughAQuickGate()).map(said)).toEqual(['0 arrives desk, through src and gate', '20 ends out'])
  })

  it('list the shape a call is made through with the shape it reaches in that moment', () => {
    // "Classify documents" reads "Client files" through "Access policy": the call is at both from one moment on.
    const stops = stopsIn(workedExample('agent-platform-2027', 'Month-end close', 'lead'))
    expect(stops.filter((stop) => stop.station === 'n_client_files' || stop.station === 'n_policy').map((stop) => `${stop.what} ${stop.station}, through ${stop.through.join(' and ')}`)).toEqual(['arrives n_client_files, through n_policy'])
  })

  it('say until when the work is at each: until it leaves the shape, until the answer of a call sets out, and to the end where it ended', () => {
    const worked = toldTicket()
    const stops = stopsIn(worked)
    const rows = listRows(traceFor(worked), () => true)
    const [agent, model] = [rows.find((row) => row.station === 'agent'), rows.find((row) => row.station === 'model')]
    // The agent's visit lasts through all its calls: where it arrives and where work on it begins both hold until it hands the work on.
    expect(stops.slice(0, 2).map((stop) => stop.until)).toEqual([agent?.end, agent?.end])
    expect(stops.find((stop) => stop.station === 'model')?.until).toBe(model?.end)
    expect(stops.at(-1)).toMatchObject({ what: 'ends', until: Infinity })
  })

  it('say that work which is still under way where the record stops is there to the end', () => {
    const worked = workedCase(neverComes(), neverComes().scenario)
    expect(stopsIn(worked).at(-1)).toMatchObject({ station: 'join', until: Infinity })
  })

  it('keep one moment in two diagrams two stops: the arrival at a shape that holds a diagram, then the first shape inside', () => {
    const [outside, inside] = stopsIn(throughTwoDoors())
    expect([outside.at, outside.scope, inside.at, inside.scope]).toEqual([0, '', 0, 'first'])
  })

  it('end with where the piece of work ended, with what it passed in that moment', () => {
    const last = stopsIn(release()).at(-1)
    expect(last).toMatchObject({ station: 'n_production', scope: '', what: 'ends', through: ['n_dev', 'n_staging'] })
  })

  it('end in every diagram the piece of work is in when it ends, the innermost first', () => {
    const ends = stopsIn(endsInside()).filter((stop) => stop.what === 'ends')
    expect(ends.map((stop) => [said(stop), stop.scope])).toEqual([
      ['60 ends plant/pack', 'plant'],
      ['60 ends plant', ''],
    ])
  })

  it('end where a piece of work became part of other work', () => {
    // The second order joins the batch of the first at the packer.
    expect(stopsIn(workedCase(waitForBatch(), waitForBatch().scenario), 1).map(said)).toEqual(['0 arrives pack, through src', '600 ends pack'])
  })

  it('have no end while the piece of work is still under way where the record stops', () => {
    // Audit is closed for the whole run: one part of each pull request stands in its line for ever, the other is held at the join.
    const worked = workedCase(neverComes(), neverComes().scenario)
    expect(worked.reader.cases()[0].fate).toBe('open')
    expect(stopsIn(worked).map(said)).toEqual(['0 arrives tests, through pr', '60 arrives join'])
  })

  it('name the piece itself where it and its copies arrive at one moment', () => {
    const stops = stopsIn(release())
    const ci = stops.filter((stop) => stop.scope === 'n_ci_pipeline').map((stop) => stop.station.slice('n_ci_pipeline/n_inside_ci_'.length))
    // Build, Lint and Security scan begin together; the copies then wait at "All green?" for the piece itself.
    expect(ci).toEqual(['build', 'unit_tests', 'integration_tests', 'verdict', 'ready'])
  })

  it('follow the piece itself: what a copy of it does meanwhile is no stop', () => {
    // The second pull request: a copy arrives at Join at 60 s and work on another begins at Security review at 600 s, while the piece itself is at Correctness and then held at Join.
    const worked = workedCase(waitForParts(), waitForParts().scenario)
    expect(stopsIn(worked, 3).map(said)).toEqual(['0 arrives correctness, through pr', '90 arrives join', '1200 arrives merge', '1205 ends merge'])
  })

  it('stop at the same shapes inside CI pipeline for a piece among all the work, whose copies arrive at other moments', () => {
    const stops = stopsIn(workedExample('ai-software-factory', 'A chat message becomes a release', 'load'), 1)
    const ci = stops.filter((stop) => stop.scope === 'n_ci_pipeline').map((stop) => stop.station.slice('n_ci_pipeline/n_inside_ci_'.length))
    const eachLap = ['build', 'unit_tests', 'integration_tests', 'verdict', 'ready']
    // The second pull request goes through CI twice.
    expect(ci).toEqual([...eachLap, ...eachLap])
  })

  it('make no stop of a call that a copy makes, nor of where the copy goes, while the piece itself is under way', () => {
    // The order itself is shipped for 200 s: longer than all its copy does.
    expect(stopsIn(partsThatNeverMeet(200)).map(said)).toEqual(['0 arrives ship, through src', '200 ends shipped'])
  })

  it('stop where each part that is left stands, at the moment the piece itself is under way no longer, and at what is left from then on', () => {
    // The order itself is shipped at 10 s, while its copy has been at Audit since 0 s: from that moment the copy's shape is a stop, then its call to the model and what follows.
    expect(stopsIn(partsThatNeverMeet(10)).map(said)).toEqual(['0 arrives ship, through src', '10 arrives audit, through shipped', '50 arrives model', '106 arrives file', '111 ends filed'])
  })

  it('a part that is left stands at its shape until it leaves it: the stop the run comes to there names it', () => {
    const stops = stopsIn(partsThatNeverMeet(10))
    expect(stops[1]).toMatchObject({ at: 10, station: 'audit', scope: '', what: 'arrives', until: 106 })
  })

  it('make no stop where the work only passed through a diagram on its way out', () => {
    const stops = stopsIn(release())
    // "Artifact", the last shape inside an agent, takes no time: the work is at the next shape outside at once.
    expect(stops.some((stop) => stop.station.endsWith('/n_inside_agent_artifact'))).toBe(false)
    expect(stops.some((stop) => stop.station === 'n_cd_pipeline/n_inside_pipeline_production')).toBe(false)
  })

  it('are in the order of time', () => {
    const stops = stopsIn(release())
    expect(stops.map((stop) => stop.at)).toEqual([...stops.map((stop) => stop.at)].sort((a, b) => a - b))
  })

  it('are none for a trace with no visit', () => {
    expect(stopsOfTrace({ root: 'c0', rows: new Map() })).toEqual([])
  })

  it('of the example: its piece of work has 186 spans, 157 of them inside a shape, and ten stops on the main diagram', () => {
    const worked = release()
    expect([worked.run.spans.length, worked.run.spans.filter((span) => span.at.includes('/')).length]).toEqual([186, 157])
    expect(stopsIn(worked).filter((stop) => stop.scope === '').map((stop) => `${stop.what} ${stop.station}`)).toEqual([
      'arrives n_slack',
      'arrives n_chief_of_staff',
      'arrives n_orchestrator',
      'arrives n_planning',
      'arrives n_coding_agent',
      'arrives n_ci_pipeline',
      'arrives n_unit_tests',
      'arrives n_evals',
      'arrives n_cd_pipeline',
      'ends n_production',
    ])
  })
})

describe('the trace and the stops of the piece of work in hand', () => {
  const threePullRequests = (): Worked => workedCase(lineWithReviewer(), { starts: [{ at: { node: 'tickets' }, when: 0, count: 3 }] })

  it('are made once for a piece of work of a run, and handed out again', () => {
    const { run, graph, reader } = threePullRequests()
    expect(steppingOf(run, graph, reader, 1)).toBe(steppingOf(run, graph, reader, 1))
  })

  it('are made anew for another piece of work', () => {
    const { run, graph, reader } = threePullRequests()
    const second = steppingOf(run, graph, reader, 1)
    expect(steppingOf(run, graph, reader, 2)).not.toBe(second)
    expect(steppingOf(run, graph, reader, 2).trace.root).toBe('c2')
  })

  it('are made anew once the record has grown: a run that is still being worked out', () => {
    const spec = doorway()
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    const simulation = startSimulation(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 1 }] }))
    simulation.advance(50)
    const reader = readRun(simulation.run, graph)
    const early = steppingOf(simulation.run, graph, reader, 0)
    expect(early.stops.at(-1)).toMatchObject({ station: 'first/test', what: 'arrives' })
    simulation.advance(Infinity)
    const whole = steppingOf(simulation.run, graph, reader, 0)
    expect(whole).not.toBe(early)
    expect(whole.stops.at(-1)).toMatchObject({ station: 'ok', what: 'ends' })
  })

  it('have every call as a row of its own, where the trace Observe lists folds three calls to one shape into one row', () => {
    const { run, graph, reader } = threePullRequests()
    expect(listRows(traceOf(run, graph, reader, 1), () => true).some((row) => row.type === 'fold')).toBe(true)
    expect(listRows(steppingOf(run, graph, reader, 1).trace, () => true).some((row) => row.type === 'fold')).toBe(false)
  })

  it('are no stops for a piece of work the record does not have', () => {
    const { run, graph, reader } = threePullRequests()
    expect(steppingOf(run, graph, reader, 999_999).stops).toEqual([])
  })
})

/** A step of a story that only says something of a shape: nothing moves in it. */
const POINTS_AT_THE_AGENT: ScenarioStep = { id: 'c0', hops: [], say: 'This is the agent.', at: { node: 'agent' } }

describe('the stops of a list of steps', () => {
  it('are one a step, in the diagram the step is shown in, at the shape its hops reach; the first step inside a shape lists the shape the work enters at as passed', () => {
    const { reader, run, graph } = throughTwoDoors()
    expect(stopsOfBeats(reader.beats(), run, graph).map(({ until, ...stop }) => [stop, until])).toEqual([
      [{ at: 0, station: 'first', scope: '', what: 'arrives', through: [] }, Infinity],
      [{ at: 1, station: 'first/build', scope: 'first', what: 'arrives', through: ['first/start'] }, Infinity],
      [{ at: 2, station: 'first/test', scope: 'first', what: 'arrives', through: [] }, Infinity],
      [{ at: 3, station: 'second', scope: '', what: 'arrives', through: [] }, Infinity],
      [{ at: 4, station: 'second/build', scope: 'second', what: 'arrives', through: ['second/start'] }, Infinity],
      [{ at: 5, station: 'second/test', scope: 'second', what: 'arrives', through: [] }, Infinity],
      [{ at: 6, station: 'ok', scope: '', what: 'arrives', through: [] }, Infinity],
    ])
  })

  it('stop at a shape that takes no time, and at the shape a call reaches', () => {
    const { reader, run, graph } = toldTicket()
    expect(stopsOfBeats(reader.beats(), run, graph).map((stop) => stop.station)).toEqual(['agent', 'conversation', 'gateway', 'model', 'tools', 'pr', 'ci', 'agent', 'pr', 'ci', 'reviewerAgent', 'reviewer', 'merge', 'production'])
  })

  it('name the shape the piece itself reaches where a step sends copies as well', () => {
    const { reader, run, graph } = workedCase(toldSplit(), { steps: [...toldSplitSteps] })
    expect(stopsOfBeats(reader.beats(), run, graph)[2].station).toBe('correctness')
  })

  it('keep a step that moves nothing at the shape the step before left the work at', () => {
    const { reader, run, graph } = release()
    const stations = stopsOfBeats(reader.beats(), run, graph).map((stop) => stop.station)
    // Steps 6 and 7 of the story point at a store and at the gateway, and move nothing.
    expect(stations.slice(4, 8)).toEqual(['n_coding_agent', 'n_coding_agent', 'n_coding_agent', 'n_pull_request'])
  })

  it('begin, before anything has moved, at the shape the first hop leaves', () => {
    const { reader, run, graph } = workedCase(ticketToPr(), { steps: [POINTS_AT_THE_AGENT, ...toldTicketSteps] })
    expect(stopsOfBeats(reader.beats(), run, graph).slice(0, 2).map((stop) => stop.station)).toEqual(['ticket', 'agent'])
  })

  it('are none where nothing travels: there is no piece of work to step', () => {
    const { reader, run, graph } = workedCase(ticketToPr(), { steps: [POINTS_AT_THE_AGENT] })
    expect(reader.beats()).toHaveLength(1)
    expect(stopsOfBeats(reader.beats(), run, graph)).toEqual([])
  })
})
