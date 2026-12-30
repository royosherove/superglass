import { describe, expect, it } from 'vitest'
import { runSentence } from '../../factory/build'
import { readRun, simulate } from '../../factory/engine'
import { doorway, lineWithReviewer, ticketToPr, toldTicketSteps } from '../../factory/engine/testcases'
import { DAY, factoryDoc, scenario } from '../../factory/engine/testkit'
import { traceOf, workOf } from '../../factory/observe'
import { setupLine } from '../../factory/words'
import { visitHere } from '../../factory/words/watch'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import { shapeIn } from '../../model/neighbours'
import { arrivalsAt, arrivalsOfBeat, spotAt } from '../../runDebug/arrivals'
import { loadSample } from '../../samples'
import { aheadInLine, cardForAll, cardForWork } from '../factory/observe/card'
import { nowWords } from '../factory/observe/panel/facts'
import { diagramInside } from '../inspector/diagramLinks'
import { frameAtStop, shortRows, watchRows } from './rows'
import type { RowId, WatchList } from './rows'
import { arrivalsThere, factsAt, madeRun, stopOf } from './testkit'
import type { MadeRun } from './testkit'

/*
 * The watch's rows on made runs (the specification's 15.3): the example a person tries first, at the stop the page
 * answers with ("AI software factory", a breakpoint on "Review agent", the second pause: pull request 10), and
 * the engine's fixtures for the forms that stop does not have.
 */

const wordsOf = (list: WatchList, id: RowId): string[] => list.rows.filter((row) => row.id === id).map((row) => row.words)
const aDay = scenario({ load: 'stream', clock: { lasts: DAY } })
const fixture = (spec: ReturnType<typeof doorway>, told = aDay): MadeRun => madeRun(factoryDoc(spec.shapes, spec.connectors, spec.inner), told)

describe('the watch at the real stop: "AI software factory", a working day, the second arrival at "Review agent"', () => {
  const made = madeRun(loadSample('ai-software-factory')!, BUILT_IN_SCENARIOS[0])
  const arrival = arrivalsThere(made, 'n_review_agent')[1]
  const stop = stopOf(made, arrival)
  const inside = diagramInside(made.doc, shapeIn(made.doc.nodes, stop.shape))?.name
  const facts = factsAt(made, stop, inside)
  const list = watchRows(facts)

  it('is headed by the shape and by the piece of work as the list of all work calls it', () => {
    expect(list.head).toEqual({ shape: 'Review agent', work: 'Pull request 10' })
  })

  it('says the rows of the owner’s page, each once and in the order a person asks', () => {
    expect(list.rows.map((row) => row.id)).toEqual(['now', 'visit', 'spent', 'next', 'then', 'run'])
    expect(wordsOf(list, 'now')).toEqual(['1 working, none in line, 1 inside. Last: done, 09:40.'])
    expect(list.rows[1]).toEqual({ id: 'visit', words: 'First visit here.', usual: true })
    expect(wordsOf(list, 'spent')).toEqual(['14 min so far, $1.14, 96k tokens'])
    expect(wordsOf(list, 'next')).toEqual([`Work goes inside: '${inside}' runs in its place.`])
    expect(wordsOf(list, 'then')).toEqual(['Then on to LLM gateway.'])
    expect(wordsOf(list, 'run')).toEqual(['10 started, 8 done, 0 failed, 2 inside. $12.54 so far.'])
  })

  it('says the shape now as Observe’s line "Now" says it at that moment, to the letter', () => {
    expect(wordsOf(list, 'now')).toEqual([nowWords(facts.frame!.stations.get(stop.shape)!, made.run, stop.time)])
  })

  it('says what the piece has spent as Observe’s card of that piece says it, made as Observe makes it', () => {
    const work = made.reader.cases().find((one) => one.case === stop.case)!
    const observes = cardForWork({
      work,
      segments: workOf(made.run, made.graph, made.doc).find((row) => row.case === work.case)!.segments,
      trace: traceOf(made.run, made.graph, made.reader, work.case),
      spans: made.reader.caseOf(work.case).spans,
      graph: made.graph,
      run: made.run,
      time: stop.time,
      count: made.reader.cases().length,
      aheadAt: (station) => aheadInLine(made.reader, made.graph, work.case, station, stop.time),
    })
    expect(wordsOf(list, 'spent')).toEqual([observes.sums])
  })

  it('says the run so far as Observe’s card of all work says it at that moment', () => {
    const all = cardForAll({ run: made.run, time: stop.time, counts: facts.frame!.counts, line: { name: 'Orchestrator', waiting: 3 }, look: null, compared: null })
    expect(wordsOf(list, 'run')).toEqual([`${all.counts}. ${all.money}.`])
  })

  it('never says the sentence of the stop: the message, or the stepping card, says it', () => {
    expect(list.rows.some((row) => row.words.includes('Paused'))).toBe(false)
  })

  it('at the desk the short form is four lines', () => {
    expect(shortRows(list.rows, { room: false })).toEqual([
      '1 working, none in line, 1 inside. Last: done, 09:40.',
      'First visit here. 14 min so far, $1.14, 96k tokens',
      `Work goes inside: '${inside}' runs in its place. Then on to LLM gateway.`,
      '10 started, 8 done, 0 failed, 2 inside. $12.54 so far.',
    ])
  })

  it('before a room it is three: no first visit, no way on, no run so far; what the piece spent in fifty letters or fewer', () => {
    const short = shortRows(list.rows, { room: true })
    expect(short).toEqual(['1 working, none in line, 1 inside. Last: done, 09:40.', '14 min so far, $1.14, 96k tokens', `Work goes inside: '${inside}' runs in its place.`])
    expect(short[1].length).toBeLessThanOrEqual(50)
    // What comes next is Build's own sentence: with this diagram's name it has 54 letters, four more than a line of the room's card is sure to hold.
    expect(short[2].length).toBe(54)
  })

  it('a hover with no free place takes a shorter form: without the run so far, then the shape now alone', () => {
    expect(shortRows(list.rows, { room: false, form: 'noRun' })).toEqual(shortRows(list.rows, { room: false }).slice(0, 3))
    expect(shortRows(list.rows, { room: false, form: 'nowOnly' })).toEqual(wordsOf(list, 'now'))
    expect(shortRows(list.rows, { room: true, form: 'nowOnly' })).toEqual(wordsOf(list, 'now'))
  })

  it('the short form says no word the whole list lacks', () => {
    const whole = list.rows.map((row) => row.words)
    for (const room of [false, true]) for (const line of shortRows(list.rows, { room })) expect(whole.some((words) => line.includes(words))).toBe(true)
  })

  it('from the second visit the visit is said, before a room too', () => {
    const again = made.reader.cases().flatMap((work) => arrivalsThere(made, 'n_review_agent').filter((one) => one.case === work.case && one.lap > 1))[0]
    // The example sends no piece of work to "Review agent" twice: the rule is held on the row itself.
    expect(again).toBeUndefined()
    const rows = list.rows.map((row) => (row.id === 'visit' ? { id: row.id, words: 'Visit 2 here: rework.' } : row))
    expect(shortRows(rows, { room: true })[1]).toBe('Visit 2 here: rework. 14 min so far, $1.14, 96k tokens')
  })

  it('the visit it says is the arrival’s own, at every arrival of the day at every shape, the second visits and later among them', () => {
    const everywhere = arrivalsAt(made.run, made.graph, new Set([...made.graph.stations.keys()].flatMap((station) => spotAt(made.graph, station) ?? [])))
    expect(everywhere.filter((one) => one.lap > 1).length).toBeGreaterThan(50)
    const wrong = everywhere.filter((one) => watchRows({ stop: stopOf(made, one), reader: made.reader, graph: made.graph, frame: null }).rows.find((row) => row.id === 'visit')?.words !== visitHere(one.lap))
    expect(wrong).toEqual([])
  })

  it('THE FUTURE IS NEVER SAID: a run that differs only after the stop gives the same rows', () => {
    const longer = madeRun(made.doc, { ...BUILT_IN_SCENARIOS[0], clock: { ...BUILT_IN_SCENARIOS[0].clock, lasts: BUILT_IN_SCENARIOS[0].clock.lasts * 2 } })
    const same = arrivalsThere(longer, 'n_review_agent')[1]
    expect([same.time, same.case]).toEqual([arrival.time, arrival.case])
    // The longer day knows more of what comes after: more work in all, and the piece's end.
    expect(longer.reader.cases().length).toBeGreaterThan(made.reader.cases().length)
    expect(watchRows(factsAt(longer, stopOf(longer, same), inside))).toEqual(list)
  })

  it('a step after the stop the piece’s end is in the record and no row of the stop has read it', () => {
    const work = made.reader.cases().find((one) => one.case === stop.case)!
    expect(work.ended).toBeGreaterThan(stop.time)
    expect(wordsOf(list, 'spent')[0]).toContain('so far')
    expect(list.rows.some((row) => row.words.includes('$1.41'))).toBe(false)
  })
})

describe('what happens next here, in its three forms', () => {
  it('a shape with a diagram inside: Build’s sentence less its last, and no time, doer or outcome of the outer shape is read', () => {
    const spec = doorway()
    const made = fixture(spec)
    const stop = stopOf(made, arrivalsThere(made, 'first')[0])
    const station = made.graph.stations.get('first')!
    const list = watchRows(factsAt(made, stop, 'Build v1. Final'))
    expect(wordsOf(list, 'next')).toEqual(["Work goes inside: 'Build v1. Final' runs in its place."])
    expect(runSentence(station, made.graph, 'Build v1. Final')!.startsWith(wordsOf(list, 'next')[0])).toBe(true)
    // The outer shape given a time, a doer and outcomes of its own: the engine uses none, and the row says none.
    const other = fixture({ ...spec, shapes: spec.shapes.map((shape) => (shape.id === 'first' ? { ...shape, takes: 999, varies: 1, by: 'person' as const } : shape)) })
    expect(wordsOf(watchRows(factsAt(other, stopOf(other, arrivalsThere(other, 'first')[0]), 'Build v1. Final')), 'next')).toEqual(wordsOf(list, 'next'))
    // Where the work goes when it comes out: the outer shape's ways on, each shape once, and never "ends as".
    expect(wordsOf(list, 'then')).toEqual(['Then on to Build again or Someone looks.'])
  })

  it('a shape that takes no time says so, and where the work ends nothing comes next', () => {
    const made = fixture(doorway())
    const passes = watchRows(factsAt(made, stopOf(made, arrivalsThere(made, 'ok')[0])))
    expect(arrivalsThere(made, 'ok')[0].does).toBe('ends')
    expect(passes.rows.some((row) => row.id === 'next' || row.id === 'then')).toBe(false)
    const through = { ...stopOf(made, arrivalsThere(made, 'ok')[0]), does: 'passes' as const }
    expect(wordsOf(watchRows(factsAt(made, through)), 'next')).toEqual(['Takes no time here.'])
  })

  it('a shape that works on what arrives: who, and for how long as the line under the shape says it', () => {
    const made = fixture(lineWithReviewer())
    const reviewer = made.graph.stations.get('reviewer')!
    const list = watchRows(factsAt(made, stopOf(made, arrivalsThere(made, 'reviewer')[0])))
    expect(wordsOf(list, 'next')).toEqual(['A person works on it, about 20 min.'])
    const [, span] = setupLine(reviewer, made.graph)!.text.split(', ')
    expect(wordsOf(list, 'next')[0]).toContain(span)
    // Its one named outcome and the way on that asks for it.
    expect(wordsOf(list, 'then')).toEqual(['approved 100%: on to Merged.'])
    const agent = watchRows(factsAt(made, stopOf(made, arrivalsThere(made, 'agent')[0])))
    expect(wordsOf(agent, 'next')).toEqual(['An agent works on it, about 10 min.'])
    expect(wordsOf(agent, 'then')).toEqual(['Always ends as done, then on to Reviewer.'])
  })
})

describe('a row with nothing to say is not there', () => {
  const made = fixture(lineWithReviewer())
  const stop = stopOf(made, arrivalsThere(made, 'reviewer')[0])

  it('no picture: no shape now and no run so far', () => {
    const list = watchRows({ ...factsAt(made, stop), frame: null })
    expect(list.rows.map((row) => row.id)).toEqual(['visit', 'spent', 'next', 'then'])
  })

  it('a piece of work the run does not list: no visit, nothing spent, and the head names the shape alone', () => {
    const list = watchRows(factsAt(made, { ...stop, case: 999_999 }))
    expect(list.head).toEqual({ shape: 'Reviewer', work: '' })
    expect(list.rows.some((row) => row.id === 'visit' || row.id === 'spent')).toBe(false)
  })

  it('in a telling in steps the shape now is read at the stop’s own moment: the picture of the whole step would say how the visit that has just begun ends, and that row is never made from it', () => {
    const spec = ticketToPr()
    const telling = madeRun(factoryDoc(spec.shapes, spec.connectors, spec.inner), scenario({ steps: [...toldTicketSteps] }))
    const told = simulate(telling.graph, scenario({ steps: [...toldTicketSteps] }), { part: 'lead' })
    const reader = readRun(told, telling.graph)
    const everywhere = new Set(spec.shapes.map((shape) => shape.id))
    const stops = reader.beats().flatMap((beat) => arrivalsOfBeat(told, telling.graph, beat, everywhere).map((arrival) => ({ beat, stop: { ...stopOf({ ...telling, run: told, reader }, arrival), beat: beat.index } })))
    const endsLater = stops.filter(({ beat, stop }) => (reader.frameAt({ at: 'beat', beat, progress: 1 }, { scope: stop.scope }).stations.get(stop.shape)?.last?.time ?? -Infinity) > stop.time)
    expect(endsLater.length).toBeGreaterThan(0)
    for (const { beat, stop } of endsLater) {
      const ofTheStep = watchRows({ stop, reader, graph: telling.graph, frame: reader.frameAt({ at: 'beat', beat, progress: 1 }, { scope: stop.scope }) })
      expect(ofTheStep.rows.some((row) => row.id === 'now')).toBe(false)
    }
    for (const { stop } of stops) {
      const frame = frameAtStop(reader, stop)
      expect(frame.stations.get(stop.shape)?.last?.time ?? -Infinity).toBeLessThanOrEqual(stop.time)
    }
  })

  it('a telling in steps has no run so far, at any of its stops, and says the shape and the piece at each', () => {
    const spec = ticketToPr()
    const telling = madeRun(factoryDoc(spec.shapes, spec.connectors, spec.inner), scenario({ steps: [...toldTicketSteps] }))
    const told = simulate(telling.graph, scenario({ steps: [...toldTicketSteps] }), { part: 'lead' })
    const reader = readRun(told, telling.graph)
    const everywhere = new Set(spec.shapes.map((shape) => shape.id))
    const lists = reader.beats().flatMap((beat) =>
      arrivalsOfBeat(told, telling.graph, beat, everywhere).map((arrival) => {
        const stop = { ...stopOf({ ...telling, run: told, reader }, arrival), beat: beat.index }
        return watchRows({ stop, reader, graph: telling.graph, frame: frameAtStop(reader, stop) })
      }),
    )
    expect(lists.length).toBeGreaterThan(5)
    expect(lists.filter((list) => list.rows.some((row) => row.id === 'run'))).toEqual([])
    expect(lists.filter((list) => list.head.shape === '' || list.head.work === '' || !list.rows.some((row) => row.id === 'now') || !list.rows.some((row) => row.id === 'spent'))).toEqual([])
  })
})
