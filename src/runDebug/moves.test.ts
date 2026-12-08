import { describe, expect, it } from 'vitest'
import { doorway, lineWithReviewer, waitForParts, waitInLine } from '../factory/engine/testcases'
import { listRows } from '../factory/observe/trace'
import { standsAt, stopFor } from './moves'
import type { Move, Place } from './moves'
import { endsInside, splitIntoADiagram, stopsIn, traceFor, workedCase, workedExample, workedScenariosOf } from './stepping.testkit'
import type { Worked } from './stepping.testkit'
import { stopsOfBeats } from './stops'
import type { Stop } from './stops'

/** The engine's "doorway" in time: Build (0, with Compile at 0 and Test at 40 inside), Build again (60, 60 and 100), Shipped (120). */
const DOORS = stopsIn(workedCase(doorway(), { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] }))
/** A piece of work that stands in a line: it arrives at the desk at 0, work on it begins at 100, it is done at 200. */
const IN_LINE = stopsIn(workedCase(waitInLine(), waitInLine().scenario), 1)
/** Three pull requests and one reviewer: the second calls the model three times, arrives at the reviewer and stands in line there before work on it begins. */
const WITH_A_REVIEWER = stopsIn(workedCase(lineWithReviewer(), { starts: [{ at: { node: 'tickets' }, when: 0, count: 3 }] }), 1)
/** "A chat message becomes a release", the scenario's own piece of work. */
const RELEASE = stopsIn(workedExample('ai-software-factory', 'A chat message becomes a release', 'lead'))
/** A pull request that arrives at Build (Cut at 0 and Pack at 30 inside) while a copy of it arrives at Lint; Join at 40, Merge at 100, done at 105. */
const SPLIT = stopsIn(splitIntoADiagram())
/** A task that arrives at Plant, the last shape, at 20 (Cut at 20 and Pack at 50 inside) and ends inside it at 60. */
const ENDS_INSIDE = stopsIn(endsInside())

const BEFORE: Place = { at: -1, scope: '' }

/** Where the run stands once it has gone to a stop: at its moment, with its diagram on the stage. */
function placeOf(stop: Stop): Place {
  return { at: stop.at, scope: stop.scope }
}

/** The same move pressed again and again from a place, each press from where the last one landed: the shapes it lands at, to the first press that does nothing. */
function pressed(move: Move, stops: readonly Stop[], from: Place, most = 100): string[] {
  const landed: string[] = []
  let place = from
  for (let press = 0; press < most; press++) {
    const stop = stopFor(move, stops, place)
    if (!stop) break
    landed.push(`${stop.what} ${stop.station}`)
    place = placeOf(stop)
  }
  return landed
}

const named = (stop: Stop | null): string | null => (stop ? `${stop.at} ${stop.what} ${stop.station}` : null)

describe('step over', () => {
  it('goes to the next stop in the diagram on the stage: what happens inside a shape runs unseen', () => {
    expect(pressed('over', DOORS, BEFORE)).toEqual(['arrives first', 'arrives second', 'ends ok'])
  })

  it('inside a diagram steps along it, and goes on outside once the work has left it', () => {
    const compile = DOORS[1]
    expect(pressed('over', DOORS, placeOf(compile))).toEqual(['arrives first/test', 'arrives second', 'ends ok'])
  })

  it('stops where work on a waiting piece begins', () => {
    expect(pressed('over', IN_LINE, BEFORE)).toEqual(['arrives desk', 'begins desk', 'ends out'])
  })

  it('is no stop after the last', () => {
    expect(stopFor('over', DOORS, placeOf(DOORS[DOORS.length - 1]))).toBeNull()
  })

  it('comes to the end of a piece that ends inside a shape of the stage: done at that shape', () => {
    const plant = ENDS_INSIDE.find((stop) => stop.station === 'plant') as Stop
    expect(pressed('over', ENDS_INSIDE, placeOf(plant))).toEqual(['ends plant'])
  })

  it('inside the diagram a piece ends in comes to its end there, then to its end outside', () => {
    const pack = ENDS_INSIDE.find((stop) => stop.station === 'plant/pack') as Stop
    expect(pressed('over', ENDS_INSIDE, placeOf(pack))).toEqual(['ends plant/pack', 'ends plant'])
  })

  it('lands on ten shapes of the example in ten presses, and the eleventh does nothing', () => {
    expect(pressed('over', RELEASE, BEFORE)).toEqual([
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

describe('step into', () => {
  it('goes to the next stop in whichever diagram it is: into a shape, along inside, and out again', () => {
    expect(pressed('into', DOORS, BEFORE)).toEqual(['arrives first', 'arrives first/build', 'arrives first/test', 'arrives second', 'arrives second/build', 'arrives second/test', 'ends ok'])
  })

  it('goes in at the moment the work arrived at the shape: the same moment, the diagram inside', () => {
    const [build, compile] = DOORS
    expect(stopFor('into', DOORS, placeOf(build))).toBe(compile)
    expect([build.at, compile.at, compile.scope]).toEqual([0, 0, 'first'])
  })

  it('at Chief of staff of the example goes to the first shape the work stands at inside, with what it passed', () => {
    const chief = RELEASE.find((stop) => stop.station === 'n_chief_of_staff') as Stop
    expect(stopFor('into', RELEASE, placeOf(chief))).toMatchObject({
      at: chief.at,
      station: 'n_chief_of_staff/n_inside_agent_loop',
      scope: 'n_chief_of_staff',
      what: 'arrives',
      through: ['n_chief_of_staff/n_inside_agent_trigger', 'n_chief_of_staff/n_inside_agent_guardrail'],
    })
  })

  it('goes into a shape at whose arrival a copy of the piece arrives at another shape beside it', () => {
    const build = SPLIT[0]
    expect(named(build)).toBe('0 arrives build')
    expect(named(stopFor('into', SPLIT, placeOf(build)))).toBe('0 arrives build/cut')
  })

  it('is no stop after the last', () => {
    expect(stopFor('into', DOORS, placeOf(DOORS[DOORS.length - 1]))).toBeNull()
  })
})

describe('step out', () => {
  it('goes to where the work arrives after it has left the diagram on the stage', () => {
    const compile = DOORS[1]
    expect(named(stopFor('out', DOORS, placeOf(compile)))).toBe('60 arrives second')
  })

  it('is no stop on the main diagram: there is nothing to step out of', () => {
    expect(stopFor('out', DOORS, BEFORE)).toBeNull()
    expect(stopFor('out', DOORS, placeOf(DOORS[0]))).toBeNull()
  })

  it('from the diagram a piece ends in goes to its end outside', () => {
    const cut = ENDS_INSIDE.find((stop) => stop.station === 'plant/cut') as Stop
    expect(stopFor('out', ENDS_INSIDE, placeOf(cut))).toMatchObject({ at: 60, station: 'plant', scope: '', what: 'ends' })
  })

  it('from inside Chief of staff of the example lands at Orchestrator', () => {
    const loop = RELEASE.find((stop) => stop.scope === 'n_chief_of_staff') as Stop
    expect(stopFor('out', RELEASE, placeOf(loop))).toMatchObject({ station: 'n_orchestrator', scope: '' })
  })
})

describe('step back', () => {
  it('goes one shape back at each press, on arrivals alone', () => {
    const done = DOORS[DOORS.length - 1]
    expect(pressed('back', DOORS, placeOf(done))).toEqual(['arrives second', 'arrives first'])
  })

  it('passes a wait in one press: where work began is a stop going forward only', () => {
    const done = IN_LINE[IN_LINE.length - 1]
    expect(pressed('back', IN_LINE, placeOf(done))).toEqual(['arrives desk'])
  })

  it('from where work on a waiting piece began goes to the shape before, not to that shape again', () => {
    const begun = WITH_A_REVIEWER.findIndex((stop) => stop.what === 'begins')
    expect(WITH_A_REVIEWER.slice(begun - 2, begun + 1).map((stop) => `${stop.what} ${stop.station}`)).toEqual(['arrives model', 'arrives reviewer', 'begins reviewer'])
    expect(stopFor('back', WITH_A_REVIEWER, placeOf(WITH_A_REVIEWER[begun]))).toBe(WITH_A_REVIEWER[begun - 2])
  })

  it('in the middle of a stay goes to the shape before', () => {
    // At 80 the work has been at "Build again" since 60, and the stage is on the main diagram.
    expect(named(stopFor('back', DOORS, { at: 80, scope: '' }))).toBe('0 arrives first')
  })

  it('from the first shape inside comes out to the shape that holds the diagram', () => {
    const [build, compile] = DOORS
    expect(stopFor('back', DOORS, placeOf(compile))).toBe(build)
  })

  it('inside a diagram goes back along it', () => {
    const test = DOORS[2]
    expect(named(stopFor('back', DOORS, placeOf(test)))).toBe('0 arrives first/build')
  })

  it('from a piece whose call has come back goes to where that call arrived, then one stop back at each press', () => {
    // The second pull request's third call to the model has come back, and the agent works on: 5 s before it arrives at the reviewer.
    const reviewer = WITH_A_REVIEWER.findIndex((stop) => stop.station === 'reviewer')
    const calls = WITH_A_REVIEWER.slice(reviewer - 3, reviewer)
    expect(calls.map((stop) => stop.station)).toEqual(['model', 'model', 'model'])
    const afterTheCalls: Place = { at: WITH_A_REVIEWER[reviewer].at - 5, scope: '' }
    expect(calls[2].until).toBeLessThan(afterTheCalls.at)
    expect(stopFor('back', WITH_A_REVIEWER, afterTheCalls)).toBe(calls[2])
    expect(stopFor('back', WITH_A_REVIEWER, placeOf(calls[2]))).toBe(calls[1])
  })

  it('is no stop at the first, nor before it', () => {
    expect(stopFor('back', DOORS, placeOf(DOORS[0]))).toBeNull()
    expect(stopFor('back', DOORS, BEFORE)).toBeNull()
  })

  it('then step over again lands on the same shapes', () => {
    const fifth = pressed('over', RELEASE, BEFORE, 5)
    const coding = RELEASE.find((stop) => stop.station === 'n_coding_agent') as Stop
    const back = pressed('back', RELEASE, placeOf(coding), 4)
    expect(back).toEqual([...fifth.slice(0, 4)].reverse())
    const slack = RELEASE.find((stop) => stop.station === 'n_slack') as Stop
    expect(pressed('over', RELEASE, placeOf(slack), 4)).toEqual(fifth.slice(1))
  })
})

describe('where the run stands among the stops', () => {
  it('before the first stop, every move forward goes to the first', () => {
    expect(named(stopFor('over', DOORS, BEFORE))).toBe('0 arrives first')
    expect(named(stopFor('into', DOORS, BEFORE))).toBe('0 arrives first')
  })

  it('between two stops, a move forward goes to the next one', () => {
    expect(named(stopFor('over', DOORS, { at: 30, scope: 'first' }))).toBe('40 arrives first/test')
    expect(named(stopFor('over', DOORS, { at: 30, scope: '' }))).toBe('60 arrives second')
  })

  it('at a moment that holds a stop in the diagram inside too, the stage on the main diagram has not come to that one', () => {
    expect(named(stopFor('into', DOORS, { at: 60, scope: '' }))).toBe('60 arrives second/build')
    expect(named(stopFor('into', DOORS, { at: 60, scope: 'second' }))).toBe('100 arrives second/test')
  })

  it('with the stage in a diagram the work is not in, a step goes to where the work is', () => {
    // The stage is still inside "Build" at 60: the work has left it and stands at "Build again".
    expect(named(stopFor('over', DOORS, { at: 60, scope: 'first' }))).toBe('60 arrives second')
  })
})

describe('the stop a piece of work stands at', () => {
  it('is the last one the run has come to, in the diagram on the stage', () => {
    expect(named(standsAt(DOORS, { at: 50, scope: 'first' }))).toBe('40 arrives first/test')
  })

  it('is the shape that holds the diagram the work is in, seen from outside', () => {
    expect(named(standsAt(DOORS, { at: 50, scope: '' }))).toBe('0 arrives first')
  })

  it('is where work on it began, once it has', () => {
    expect(named(standsAt(IN_LINE, { at: 150, scope: '' }))).toBe('100 begins desk')
  })

  it('is where the piece made a call, once that call has come back', () => {
    const reviewer = WITH_A_REVIEWER.findIndex((stop) => stop.station === 'reviewer')
    const lastCall = WITH_A_REVIEWER[reviewer - 1]
    expect(named(standsAt(WITH_A_REVIEWER, { at: (lastCall.at + lastCall.until) / 2, scope: '' }))).toBe(named(lastCall))
    expect(standsAt(WITH_A_REVIEWER, { at: WITH_A_REVIEWER[reviewer].at - 5, scope: '' })).toMatchObject({ station: 'agent', what: 'arrives' })
  })

  it('is where it ended, from then on', () => {
    expect(named(standsAt(DOORS, { at: 500, scope: '' }))).toBe('120 ends ok')
  })

  it('is where it ended in each diagram, for a piece that ended inside a shape', () => {
    expect(named(standsAt(ENDS_INSIDE, { at: 1000, scope: '' }))).toBe('60 ends plant')
    expect(named(standsAt(ENDS_INSIDE, { at: 1000, scope: 'plant' }))).toBe('60 ends plant/pack')
  })

  it('is the stop it has just stepped to, where a copy of it arrives at another shape at that moment', () => {
    expect(standsAt(SPLIT, placeOf(SPLIT[0]))).toBe(SPLIT[0])
  })

  it('is where the piece itself is while a copy of it is worked on elsewhere', () => {
    // At 700 s the second pull request is held at Join for its other parts; work on a copy of it began at Security review at 600 s.
    const heldForParts = stopsIn(workedCase(waitForParts(), waitForParts().scenario), 3)
    expect(named(standsAt(heldForParts, { at: 700, scope: '' }))).toBe('90 arrives join')
  })

  it('inside CI pipeline of the example is Build while a copy of the piece arrives at "All green?"', () => {
    const worked: Worked = workedExample('ai-software-factory', 'A chat message becomes a release', 'load')
    const rows = listRows(traceFor(worked, 1), () => true)
    const build = rows.find((row) => row.station === 'n_ci_pipeline/n_inside_ci_build' && row.item === row.case)
    const copy = rows.find((row) => row.station === 'n_ci_pipeline/n_inside_ci_verdict' && row.item !== row.case)
    if (!build || !copy) throw new Error('the second pull request is built while its copies are checked')
    expect([copy.start > build.start, copy.start < build.end]).toEqual([true, true])
    expect(standsAt(stopsIn(worked, 1), { at: copy.start, scope: 'n_ci_pipeline' })).toMatchObject({ station: 'n_ci_pipeline/n_inside_ci_build' })
  })

  it('is where the work went, at the very moment it has left the diagram the stage is still in', () => {
    // At 60 s the work leaves "Build" for "Build again": a step has still to go there, the work stands there already.
    expect(named(standsAt(DOORS, { at: 60, scope: 'first' }))).toBe('60 arrives second')
    expect(named(stopFor('over', DOORS, { at: 60, scope: 'first' }))).toBe('60 arrives second')
  })

  it('is none before the first stop', () => {
    expect(standsAt(DOORS, BEFORE)).toBeNull()
  })
})

describe('the same four moves over a list of steps', () => {
  const worked = workedCase(doorway(), { starts: [{ at: { node: 'src' }, when: 0, count: 1 }] })
  /** One stop a step: Build, Compile and Test inside it, Build again, Compile and Test inside it, Shipped. */
  const STEPS = stopsOfBeats(worked.reader.beats(), worked.run, worked.graph)

  it('step over passes the steps inside a shape', () => {
    expect(pressed('over', STEPS, BEFORE)).toEqual(['arrives first', 'arrives second', 'arrives ok'])
  })

  it('step into takes every step', () => {
    expect(pressed('into', STEPS, BEFORE)).toHaveLength(7)
    expect(stopFor('into', STEPS, placeOf(STEPS[0]))).toBe(STEPS[1])
  })

  it('step out goes to the first step after the diagram on the stage, and is none on the main diagram', () => {
    expect(stopFor('out', STEPS, placeOf(STEPS[1]))).toBe(STEPS[3])
    expect(stopFor('out', STEPS, placeOf(STEPS[0]))).toBeNull()
  })

  it('step back goes one step back in the diagram on the stage or above it', () => {
    expect(stopFor('back', STEPS, placeOf(STEPS[3]))).toBe(STEPS[0])
    expect(stopFor('back', STEPS, placeOf(STEPS[2]))).toBe(STEPS[1])
    expect(stopFor('back', STEPS, placeOf(STEPS[1]))).toBe(STEPS[0])
    expect(stopFor('back', STEPS, placeOf(STEPS[0]))).toBeNull()
  })

  it('after the last step no move forward goes anywhere', () => {
    const last = placeOf(STEPS[STEPS.length - 1])
    expect([stopFor('over', STEPS, last), stopFor('into', STEPS, last), stopFor('out', STEPS, last)]).toEqual([null, null, null])
  })
})

describe('over every piece of work of every scenario of the examples that ship', () => {
  /** What does not hold for the stops of a piece of work and the moves over them; nothing when all holds. */
  function faultsOf(stops: readonly Stop[], shapes: ReadonlySet<string>): string[] {
    const faults: string[] = []
    stops.forEach((stop, i) => {
      const before = stops[i - 1]
      if (!shapes.has(stop.station)) faults.push(`${stop.station} is no shape of the factory`)
      if (before && before.at > stop.at) faults.push(`the stop at ${stop.at} comes after one at ${before.at}`)
      if (before && before.at === stop.at && before.scope === stop.scope) faults.push(`two stops at ${stop.at} in one diagram`)
      if (before?.what === 'ends' && stop.what !== 'ends') faults.push(`something happens at ${stop.at}, after the piece has ended`)
    })
    // Step into, from before the first stop, lands on every stop in turn, and the piece then stands at it.
    let place = BEFORE
    for (const stop of stops) {
      if (stopFor('into', stops, place) !== stop) faults.push(`step into does not land on the stop at ${stop.at}`)
      place = placeOf(stop)
      if (standsAt(stops, place) !== stop) faults.push(`the piece does not stand at the stop it stepped to at ${stop.at}`)
    }
    if (stopFor('into', stops, place) !== null) faults.push('step into goes on after the last stop')
    // Step back, from the last stop, lands on arrivals alone, each earlier than the one before, until there is none.
    for (let stop = stopFor('back', stops, place); stop; stop = stopFor('back', stops, place)) {
      if (stop.what !== 'arrives' || stop.at > place.at) faults.push(`step back lands on "${stop.what}" at ${stop.at} from ${place.at}`)
      if (stop.at === place.at && stop.scope === place.scope) {
        faults.push(`step back stays at ${stop.at}`)
        break
      }
      place = placeOf(stop)
    }
    return faults
  }

  it('the same holds where a piece is split into a diagram, and where it ends inside one', () => {
    for (const worked of [splitIntoADiagram(), endsInside()]) expect(faultsOf(stopsIn(worked), new Set(worked.graph.stations.keys()))).toEqual([])
  })

  for (const sample of ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'ai-software-factory']) {
    it(`${sample}: the stops are in order, one a moment in a diagram, and the moves walk them to the end and back`, () => {
      let pieces = 0
      for (const worked of workedScenariosOf(sample)) {
        const shapes = new Set(worked.graph.stations.keys())
        for (const one of worked.reader.cases()) {
          pieces++
          expect(faultsOf(stopsIn(worked, one.case), shapes), `${worked.run.scenario.name}: ${one.name}`).toEqual([])
        }
      }
      expect(pieces).toBeGreaterThan(0)
    })
  }
})
