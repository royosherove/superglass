import { describe, expect, it } from 'vitest'
import { heldByTimer, lineWithReviewer, ticketToPr, toldTicketSteps, waitForBatch, waitInLine } from '../factory/engine/testcases'
import type { CaseSpec } from '../factory/engine/testcases'
import { sayRow } from '../factory/observe/say'
import { rowAt } from '../factory/observe/trace'
import { readRun } from '../factory/engine'
import { recorded, sample } from '../factory/traces/testkit'
import { standsAt } from './moves'
import type { Place } from './moves'
import { sayContext, stopsIn, traceFor, workedCase, workedExample } from './stepping.testkit'
import type { Worked } from './stepping.testkit'
import { stopsOfBeats } from './stops'
import { doingAtStep, doingSays, runCosts, whereSays, workSays } from './workWords'

/** A trace of the samples no span of which says a cost. */
const NO_COST_IN_THE_TRACE = 'agent-3-model-2-tool.otlp.json'

/** "A chat message becomes a release" with all its work, as Simulate has it on the stage: 511 items, 3,219 spans. */
const release = (): Worked => workedExample('ai-software-factory', 'A chat message becomes a release', 'load')
/** Three pull requests and one reviewer who keeps office hours: the second one stands in the reviewer's line. */
const withAReviewer = (): Worked => workedCase(lineWithReviewer(), { starts: [{ at: { node: 'tickets' }, when: 0, count: 3 }] })
/** Four orders that a packer takes as one batch: the first carries the batch on, the others join it at 600 s. */
const batched = (): Worked => workedCase(waitForBatch(), waitForBatch().scenario)

/** A plant whose hall holds a cell, whose bench holds a drill: work that goes two diagrams deep. */
const twoDeep = (): CaseSpec => ({
  shapes: [
    { id: 'src', label: 'Orders', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
    { id: 'plant', label: 'Plant', by: 'code', workers: 1, inside: 'hall' },
    { id: 'out', label: 'Shipped', by: 'system' },
  ],
  connectors: [
    { id: 'a', from: 'src', to: 'plant' },
    { id: 'b', from: 'plant', to: 'out' },
  ],
  inner: {
    hall: {
      shapes: [
        { id: 'door', label: 'Door', role: 'source', by: 'system', every: 5, makes: 'task' },
        { id: 'cell', label: 'Cell', by: 'code', workers: 1, inside: 'bench' },
        { id: 'pack', label: 'Pack', by: 'code', workers: 1, takes: 10 },
      ],
      connectors: [
        { id: 'h1', from: 'door', to: 'cell' },
        { id: 'h2', from: 'cell', to: 'pack' },
      ],
    },
    bench: {
      shapes: [
        { id: 'in', label: 'In tray', role: 'source', by: 'system', every: 5, makes: 'task' },
        { id: 'drill', label: 'Drill', by: 'code', workers: 1, takes: 30 },
        { id: 'check', label: 'Check', by: 'person', workers: 1, takes: 20, hours: 'always' },
      ],
      connectors: [
        { id: 'b1', from: 'in', to: 'drill' },
        { id: 'b2', from: 'drill', to: 'check' },
      ],
    },
  },
})

/** "Ticket to PR" on its told path, where CI is taken twice, with no cost named on any shape. */
const ticketThatCostsNothing = (): Worked => {
  const spec = ticketToPr()
  return workedCase({ ...spec, shapes: spec.shapes.map(({ cost: _cost, costPerHour: _anHour, ...shape }) => shape) }, { steps: [...toldTicketSteps] })
}

/** What the record says of an item of a piece of work at a moment, on the card of a run that costs what this one does in all. */
function saidOf(worked: Worked, caseId: number, item: number, time: number): ReturnType<typeof workSays> {
  return workSays(worked.reader.caseOf(caseId), item, time, worked.graph.stations, worked.doc, worked.run.totals.cost)
}

/** The three lines of the card for a piece of work: where it stands, what is being done to it, what it has waited and cost. */
function threeLines(worked: Worked, caseId: number, place: Place): [string, string, string] {
  const stop = standsAt(stopsIn(worked, caseId), place)
  return [stop ? whereSays(stop, worked.graph) : '', doingSays(traceFor(worked, caseId), place.at, sayContext(worked)), saidOf(worked, caseId, caseId, place.at)?.sums ?? '']
}

describe("what the record says of a piece of work: the words of its tile's card", () => {
  // The five cards below were read in the running app (Simulate, a real pointer resting on the tile) before these
  // words moved here from the scene: the title as the card painted it, and its text, "<been>. <sums>".
  it('is the run the app had on the stage when the cards were read', () => {
    const { run } = release()
    expect([run.items.length, run.spans.length]).toEqual([511, 3219])
  })

  it("the scenario's own piece at Planning, at 270 s", () => {
    expect(saidOf(release(), 0, 0, 270)).toEqual({ title: 'Request: Dark mode for the dashboard', been: '… Handoff → Artifact → Planning', sums: 'Waited 0 s, cost $0.48 so far.' })
  })

  it('the same piece at Evals, at 1,300 s: it is a pull request by then, and its copies have waited', () => {
    expect(saidOf(release(), 0, 0, 1300)).toEqual({ title: 'Pull request: Dark mode for the dashboard', been: '… Ready for review → Unit tests → Evals', sums: 'Waited 12 min, cost $0.78 so far.' })
  })

  it('the same piece at Agent loop, inside Chief of staff, at 10 s, while its call is out', () => {
    expect(saidOf(release(), 0, 0, 10)).toEqual({ title: 'Request: Dark mode for the dashboard', been: '… Agent loop → LLM gateway → AWS Bedrock', sums: 'Waited 0 s, cost $0 so far.' })
  })

  it('a call of that piece at AWS Bedrock, inside Chief of staff, at 10 s', () => {
    expect(saidOf(release(), 0, 5, 10)).toEqual({ title: 'Model call, a call', been: '… Agent loop → LLM gateway → AWS Bedrock', sums: 'Waited 0 s, cost $0 so far.' })
  })

  it('a pull request of "Ticket to merged pull request" in line on its second lap, at 7,381 s', () => {
    const worked = workedExample('ticket-to-pull-request', 'A ticket becomes a merged pull request', 'load')
    expect([worked.run.items.length, worked.run.spans.length]).toEqual([3765, 13070])
    expect(saidOf(worked, 103, 103, 7381)).toEqual({ title: 'Pull request', been: '… Reviewer agent → Reviewer → Coding agent', sums: 'Waited 7.3 min, cost $1.44 so far, lap 2.' })
  })

  it('names a batch by how many it stands for', () => {
    expect(saidOf(batched(), 0, 0, 300)).toEqual({ title: '4 tasks', been: 'Orders → Packer', sums: 'Waited 5 min.' })
  })

  it('lists up to four shapes whole, and the last three of more', () => {
    const worked = withAReviewer()
    expect(saidOf(worked, 1, 1, 1000)?.been).toBe('Tickets → Coding agent → Model → Reviewer')
    expect(saidOf(worked, 1, 1, 4000)?.been).toBe('… Model → Reviewer → Merged')
  })

  it('says nothing of where it has been before it has entered', () => {
    expect(saidOf(release(), 0, 0, -1)).toEqual({ title: 'Request: Dark mode for the dashboard', been: '', sums: 'Waited 0 s, cost $0 so far.' })
  })

  it('is nothing for an item the record of the piece does not have', () => {
    expect(saidOf(release(), 0, 999_999, 270)).toBeNull()
  })
})

describe('the money on the card of a piece of work is said where the run costs anything: a rule of the run, not of the piece', () => {
  it('a run whose drawing names no cost says the wait alone', () => {
    const worked = batched()
    expect(worked.run.totals.cost).toBe(0)
    expect(saidOf(worked, 0, 0, 300)?.sums).toBe('Waited 5 min.')
  })

  it('such a run says the lap after the wait', () => {
    const worked = ticketThatCostsNothing()
    const ci = stopsIn(worked).filter((stop) => stop.station === 'ci')[1]
    expect(worked.run.totals.cost).toBe(0)
    expect(saidOf(worked, 0, 0, ci.at)?.sums).toBe('Waited 20 s, lap 2.')
  })

  it('a recorded run whose trace says no cost says the wait alone', () => {
    const { reading, graph, doc } = recorded(sample(NO_COST_IN_THE_TRACE), NO_COST_IN_THE_TRACE)
    const { run } = reading
    expect(run.recorded?.unknown).toContain('cost')
    expect(workSays(readRun(run, graph).caseOf(0), 0, run.ended, graph.stations, doc, run.totals.cost)?.sums).toBe('Waited 0 s.')
  })

  it('a piece that has cost nothing yet says its $0 where the run costs', () => {
    const worked = release()
    expect(worked.run.totals.cost).toBeGreaterThan(0)
    expect(saidOf(worked, 0, 0, 10)?.sums).toBe('Waited 0 s, cost $0 so far.')
  })

  it('a run whose whole cost reads as nothing says no money: no card says "$0" from its first moment to its last', () => {
    expect(runCosts(0)).toBe(false)
    expect(runCosts(0.00001)).toBe(false)
    expect(runCosts(0.004)).toBe(true)
    expect(runCosts(2.46)).toBe(true)
  })
})

describe('where a piece of work stands at a stop', () => {
  it('is the shape it is at', () => {
    const worked = withAReviewer()
    const stop = stopsIn(worked, 1).find((one) => one.station === 'reviewer')
    expect(stop && whereSays(stop, worked.graph)).toBe('at Reviewer')
  })

  it('lists what the work passed on the way', () => {
    const worked = release()
    const stop = stopsIn(worked).find((one) => one.station === 'n_ci_pipeline')
    expect(stop && whereSays(stop, worked.graph)).toBe('at CI pipeline, through Pull request and Source control')
  })

  it('inside a shape names the way in', () => {
    const worked = release()
    const stop = stopsIn(worked).find((one) => one.scope === 'n_chief_of_staff')
    expect(stop && whereSays(stop, worked.graph)).toBe('inside Chief of staff, at Agent loop, through Trigger and Guardrail')
  })

  it('two shapes deep names the whole way in, the outermost first', () => {
    const worked = workedCase(twoDeep(), { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })
    const stop = stopsIn(worked).find((one) => one.scope === 'plant/cell')
    expect(stop && whereSays(stop, worked.graph)).toBe('inside Plant, inside Cell, at Drill, through In tray')
  })

  it('says "done" where the piece of work ended', () => {
    const worked = release()
    const stop = stopsIn(worked).at(-1)
    expect(stop && whereSays(stop, worked.graph)).toBe('done at Production, through Dev and Staging')
  })

  it('calls a shape the drawing no longer has "a shape"', () => {
    expect(whereSays({ at: 0, station: 'gone', scope: '', what: 'arrives', through: [], until: Infinity }, release().graph)).toBe('at a shape')
  })
})

describe('what is being done to a piece of work at a moment', () => {
  it("is Observe's own sentence for the row of its trace that the piece itself is in at the moment", () => {
    const worked = release()
    const trace = traceFor(worked)
    const context = sayContext(worked)
    for (const time of [0.5, 10, 60, 270, 600, 1300]) {
      const row = rowAt(trace, time, { itself: true })
      expect(row).not.toBeNull()
      if (row) expect(doingSays(trace, time, context)).toBe(sayRow(row, { ...context, trace }, time))
    }
  })

  it('speaks of the piece itself while a copy of it that began later is held elsewhere (inside CI pipeline at 600 s)', () => {
    const worked = workedExample('ai-software-factory', 'A chat message becomes a release', 'lead')
    const trace = traceFor(worked)
    // Observe's own reading takes the row that began last, a copy's: its call and its answer are as they were.
    expect(sayRow(rowAt(trace, 600)!, { ...sayContext(worked), trace }, 600)).toBe('Dark mode for the dashboard is held at All green? for the other parts: 1.1 min so far.')
    expect(doingSays(trace, 600, sayContext(worked))).toBe('Unit tests is working on Dark mode for the dashboard: 1.1 min so far.')
  })

  it('says a call that is out', () => {
    const worked = release()
    expect(doingSays(traceFor(worked), 10, sayContext(worked))).toBe('Agent loop is calling AWS Bedrock through LLM gateway: 3 s so far.')
  })

  it('says that the piece has not entered before it has', () => {
    const worked = release()
    expect(doingSays(traceFor(worked), -1, sayContext(worked))).toBe('Dark mode for the dashboard has not entered yet.')
  })
})

describe('what is being done to a piece of work at the shape a step of a telling shows it at', () => {
  /** "A chat message becomes a release", one piece of work: its twelve steps as the telling has them, or its own 52 hops. */
  function steps(followed: boolean): (index: number) => { was: string; is: string | null } {
    const worked = workedExample('ai-software-factory', 'A chat message becomes a release', 'lead')
    const beats = worked.reader.beats(followed ? { case: 0 } : undefined)
    const stops = stopsOfBeats(beats, worked.run, worked.graph)
    const trace = traceFor(worked)
    const context = sayContext(worked)
    return (index) => ({ was: doingSays(trace, beats[index].start, context), is: doingAtStep(trace, stops[index].station, beats[index], context) })
  }

  it('a step told at a shape after the work arrived there speaks of that shape, not of where the record has the work at the step’s moment', () => {
    const told = steps(false)
    // The two steps that point at the knowledge and the model are told at Coding agent, at the moment the work leaves it.
    for (const index of [5, 6]) {
      expect(told(index).was).toBe('Build is working on Dark mode for the dashboard: 0 s so far.')
      expect(told(index).is).toBe('Coding agent had Dark mode for the dashboard for 2.1 min, in 16 rows: done.')
    }
  })

  it('a step that shows the work at a shape that takes no time says that it passed', () => {
    expect(steps(false)(7).is).toBe('Dark mode for the dashboard passed Pull request at once: done.')
  })

  it('a step whose last hop arrives later than its first says the arrival at the shape it ends on', () => {
    const told = steps(false)
    expect(told(9).was).toBe('Unit tests is working on Dark mode for the dashboard: 0 s so far.')
    expect(told(9).is).toBe('Evals is working on Dark mode for the dashboard: 0 s so far.')
  })

  it('a step that arrives at a shape with a diagram inside speaks of that shape, as the first line does', () => {
    expect(steps(false)(1).is).toBe('Chief of staff has Dark mode for the dashboard: 0 s so far.')
  })

  it('a step that only a copy makes speaks of the shape the copy comes to', () => {
    const hops = steps(true)
    expect(hops(30).was).toBe('Unit tests is working on Dark mode for the dashboard: 0 s so far.')
    expect(hops(30).is).toBe('Dark mode for the dashboard is held at All green? for the other parts: 0 s so far.')
  })

  it('is null once the piece of work has ended: the sentence is the piece’s own', () => {
    const told = steps(false)
    expect(told(11).is).toBeNull()
    expect(told(11).was).toBe('Dark mode for the dashboard: done after 52 min, $0.78, 64k tokens.')
  })
})

describe('the three lines of the card', () => {
  it('while the work is worked on', () => {
    expect(threeLines(withAReviewer(), 1, { at: 3000, scope: '' })).toEqual(['at Reviewer', 'Reviewer is working on pull request 2: 9.6 min so far.', 'Waited 27 min, cost $0.99 so far.'])
  })

  it('while it stands in a line', () => {
    expect(threeLines(withAReviewer(), 1, { at: 1000, scope: '' })).toEqual(['at Reviewer', 'Pull request 2 is in line at Reviewer: 2.8 min so far.', 'Waited 2.8 min, cost $0.99 so far.'])
  })

  it('while it is held, with what for', () => {
    const worked = workedCase(heldByTimer(), heldByTimer().scenario)
    expect(threeLines(worked, 0, { at: 300, scope: '' })).toEqual(['at Wait for documents, through Files', 'Task 1 is held at Wait for documents for a timer: 5 min so far.', 'Waited 5 min.'])
  })

  it('while it is on its way as part of other work: no shape has it, and the piece itself is said', () => {
    // The second order joined the first one's batch at 600 s; the batch is packed until 610 s.
    expect(threeLines(batched(), 1, { at: 605, scope: '' })).toEqual(['done at Packer', 'Task 2 is in the factory: 10 min so far.', 'Waited 10 min.'])
  })

  it('at the moment it enters: no visit has begun, and the piece itself is said', () => {
    const worked = workedCase(waitInLine(), waitInLine().scenario)
    expect(threeLines(worked, 1, { at: 0, scope: '' })).toEqual(['at Desk, through Tickets', 'Task 2 is in the factory: 0 s so far.', 'Waited 0 s.'])
  })

  it('once it is done', () => {
    expect(threeLines(withAReviewer(), 1, { at: 4000, scope: '' })).toEqual(['done at Merged', 'Pull request 2: done after 1 h, $0.99, 72k tokens.', 'Waited 27 min, cost $0.99 so far.'])
  })

  it('where it passed a shape that takes no time, on a later lap', () => {
    const worked = workedCase(ticketToPr(), { steps: [...toldTicketSteps] })
    const ci = stopsIn(worked).filter((stop) => stop.station === 'ci')[1]
    expect(threeLines(worked, 0, { at: ci.at, scope: '' })).toEqual(['at ci, through pr', 'Ci is working on pull request 1: 0 s so far.', 'Waited 20 s, cost $2.46 so far, lap 2.'])
  })

  it('inside two shapes, with the stage in the innermost diagram', () => {
    const worked = workedCase(twoDeep(), { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })
    expect(threeLines(worked, 0, { at: 10, scope: 'plant/cell' })).toEqual(['inside Plant, inside Cell, at Drill, through In tray', 'Drill is working on task 1: 10 s so far.', 'Waited 0 s.'])
  })

  it('at the very moment the work has left the innermost diagram, with the stage still in it: where it went, one diagram up', () => {
    // At 50 s the work leaves Cell for Pack, in Plant's own diagram.
    const worked = workedCase(twoDeep(), { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })
    expect(threeLines(worked, 0, { at: 50, scope: 'plant/cell' })[0]).toBe('inside Plant, at Pack')
  })

  it('of the same moment seen from the main diagram: the work stands at the shape that holds it', () => {
    const worked = workedCase(twoDeep(), { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })
    expect(threeLines(worked, 0, { at: 10, scope: '' })).toEqual(['at Plant, through Orders', 'Drill is working on task 1: 10 s so far.', 'Waited 0 s.'])
  })

  it('while the piece is split: both lines speak of the piece itself (inside CI pipeline at 600 s)', () => {
    const worked = workedExample('ai-software-factory', 'A chat message becomes a release', 'lead')
    expect(threeLines(worked, 0, { at: 600, scope: 'n_ci_pipeline' }).slice(0, 2)).toEqual(['inside CI pipeline, at Unit tests', 'Unit tests is working on Dark mode for the dashboard: 1.1 min so far.'])
  })

  it('before the piece has entered: nothing of where, and that it has not entered', () => {
    expect(threeLines(release(), 0, { at: -1, scope: '' })).toEqual(['', 'Dark mode for the dashboard has not entered yet.', 'Waited 0 s, cost $0 so far.'])
  })
})
