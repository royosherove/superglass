import { describe, expect, it } from 'vitest'
import { factoryOf, isTour } from '../../model/factory'
import type { ArchDocument, Scenario, ScenarioStep } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat, SimulateOptions } from '../engine'
import { doorway, ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import type { CaseSpec } from '../engine/testcases'
import { factoryDoc, scenario as scenarioOf } from '../engine/testkit'
import { BEAT_REST, BEAT_SECONDS, beatRest } from '../runStore'
import { doerWords, formatSpan, formatTokens } from '../words'
import { captionFor, firstWords, startCaption } from './captions'
import { dressFor } from './dress'
import { endLine, factsOf, journeyOf, tellsWait, waitWords } from './facts'
import { storyScript } from './script'
import { buildStoryboard, STORY_PACE } from './storyboard'
import type { Storyboard, StoryFrame, StoryPicture } from './storyboard'
import type { Storyboard as BoardOfTypes, StoryFrame as FrameOfTypes } from './types'

/**
 * The storyboard (docs/design/ai-factory-spec.md, 9.9), on runs the product's engine makes from its own
 * fixtures (15.3). No number of a run is written here: times and sums are read from the run, and what is held
 * is the words, their order, and which frame says what.
 */

/** A story on one of the engine's fixtures: the document holds the scenario, and the lead is run alone, as Story runs it. */
function tell(spec: CaseSpec, told: Scenario, opts: SimulateOptions = { part: 'lead' }) {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  doc.factory = { ...factoryOf(doc), scenarios: [told] }
  const graph = readFactory(doc)
  const run = simulate(graph, told, opts)
  const reader = readRun(run, graph)
  const beats = reader.beats()
  return { doc, graph, run, reader, beats, scenario: told, board: buildStoryboard(doc, graph, run, reader, beats) }
}

/** The document with another edition of its scenario: what a person typed since the run was made. */
function retyped(doc: ArchDocument, scenario: Scenario): ArchDocument {
  return { ...doc, factory: { ...factoryOf(doc), scenarios: [scenario] } }
}

/** The words the stage wears before step 1 while a capture is made (`dressFor` with no beat): what a clip of the story holds its title for. */
function atTheTitle(told: Pick<ReturnType<typeof tell>, 'doc' | 'graph' | 'run' | 'reader' | 'scenario' | 'beats'>): string {
  return dressFor(told.doc, told.graph, told.run, told.reader, told.scenario, null, { beats: told.beats, scope: '', nameTag: false, capture: true }).caption?.text ?? ''
}

const stepsOf = (board: Storyboard): StoryFrame[] => board.frames.filter((frame) => frame.kind === 'step')
const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0)
const lead = (reader: ReturnType<typeof readRun>): number => reader.cases().find((one) => one.lead)?.case ?? -1

/** The told ticket: CI goes red once, the agent fixes it, a person approves. The lead has a name, on its start. */
const ticket = (more: Partial<Scenario> = {}, clock: Partial<Scenario['clock']> = {}): Scenario =>
  scenarioOf({
    id: 'told',
    name: 'A ticket becomes a pull request',
    about: 'One ticket, and CI goes red once.',
    starts: [{ at: { node: 'ticket' }, when: 0, label: 'Fix the login page' }],
    steps: toldTicketSteps,
    clock,
    ...more,
  })

describe('one frame and one board', () => {
  const { board } = tell(ticketToPr(), ticket())

  it('are the two of types.ts: storyboard.ts exports them again and declares none of its own', () => {
    // Each is assignable to the other, both ways: one type under two file names.
    const ofTypes: BoardOfTypes = board
    const again: Storyboard = ofTypes
    const frame: FrameOfTypes = again.frames[0]
    const same: StoryFrame = frame
    expect(same).toBe(board.frames[0])
    const picture: StoryPicture = { frame: 0, dataUrl: 'data:image/jpeg;base64,', width: 2560, height: 1440 }
    expect(board.frames[picture.frame].kind).toBe('title')
  })

  it('hold what 9.9 lists and nothing else: a frame is the words of a page, with no camera, plate or light', () => {
    expect(Object.keys(board).sort()).toEqual(['about', 'endLine', 'frames', 'lead', 'name', 'scenarioId', 'seconds'])
    for (const frame of board.frames) {
      expect(Object.keys(frame).sort()).toEqual(['beat', 'facts', 'kind', 'moves', 'notes', 'number', 'say', 'title', 'tone'])
      for (const text of [frame.title, frame.say, frame.notes, frame.moves, frame.facts]) expect(text).toBeTypeOf('string')
    }
  })

  it('is built from five things: the document, the graph, the run, its reader and the beats', () => {
    expect(buildStoryboard).toHaveLength(5)
  })
})

describe('buildStoryboard on a told story', () => {
  const { doc, graph, run, reader, beats, scenario, board } = tell(ticketToPr(), ticket())

  it('is the told ticket of the engine’s fixtures, with one piece of work', () => {
    expect(beats.length).toBeGreaterThan(3)
    expect(beats.length).toBeLessThanOrEqual(scenario.steps.length)
    expect(run.items.filter((item) => item.parent === null)).toHaveLength(1)
  })

  it('has the title, one frame for each beat, and how it went', () => {
    expect(board.frames).toHaveLength(beats.length + 2)
    expect(board.frames.map((frame) => frame.kind)).toEqual(['title', ...beats.map(() => 'step'), 'end'])
    expect(board.frames.map((frame) => frame.number)).toEqual([null, ...beats.map((_, i) => i + 1), null])
    expect(board.frames.map((frame) => frame.beat)).toEqual([-1, ...beats.map((beat) => beat.index), beats[beats.length - 1].index])
    // Every frame shows the start or a beat of the list it was given.
    for (const frame of board.frames) expect(frame.beat === -1 || beats[frame.beat]?.index === frame.beat).toBe(true)
  })

  it('carries the scenario: its id, its name, what it shows and what its lead is called', () => {
    expect(board).toMatchObject({ scenarioId: 'told', name: 'A ticket becomes a pull request', about: 'One ticket, and CI goes red once.', lead: 'Fix the login page' })
  })

  it('opens on the name, what the story shows, and where and when the lead starts', () => {
    expect(board.frames[0]).toEqual({
      kind: 'title',
      beat: -1,
      number: null,
      title: 'A ticket becomes a pull request',
      say: 'One ticket, and CI goes red once.',
      notes: '',
      moves: '',
      tone: 'plain',
      facts: 'Starts Monday 09:00 at ticket.',
    })
    // The weekday and the hour are the scenario's clock.
    const friday = tell(ticketToPr(), ticket({}, { day: 4, hour: 16.5 }))
    expect(friday.board.frames[0].facts).toBe('Starts Friday 16:30 at ticket.')
  })

  it('gives a stop its words as Story says them: the caption and its tone, and the first words where a step has no title', () => {
    stepsOf(board).forEach((frame, i) => {
      const words = captionFor(doc, graph, run, scenario, beats[i], { reader, beats })
      expect(frame.say).toBe(words.text)
      expect(frame.tone).toBe(words.tone)
      expect(frame.title).toBe(firstWords(words.text))
      expect(frame.notes).toBe('')
    })
    expect(stepsOf(board).map((frame) => frame.say)).toEqual(beats.map((beat) => scenario.steps.find((step) => step.id === beat.steps[0])?.say))
    // CI going red is a tone, not another kind of frame.
    const red = stepsOf(board).find((frame) => frame.say.startsWith('CI is red'))
    expect(red?.tone).toBe('bad')
    expect(stepsOf(board).find((frame) => frame.say === 'Approved: it merges.')?.tone).toBe('good')
  })

  it('takes a step’s own title, and a title or a caption being told is trimmed', () => {
    const titled = toldTicketSteps.map((step) => (step.id === 's7' ? { ...step, title: '  CI  ' } : step))
    const { board: withTitle } = tell(ticketToPr(), ticket({ steps: titled }))
    const frame = stepsOf(withTitle).find((one) => one.say === 'CI runs.')
    expect(frame?.title).toBe('CI')
  })

  it('says each hop in words, from the names on the shapes', () => {
    const moves = stepsOf(board).map((frame) => frame.moves)
    expect(moves[0]).toBe('ticket to agent')
    expect(moves[moves.length - 1]).toBe('merge to production')
    expect(moves).toContain('agent to gateway')
    expect(moves).toContain('ci to agent')
    expect(moves.every((said) => /^\S.* to \S.*$/.test(said))).toBe(true)
  })

  /** The stop whose caption is `say` (or begins with it): its frame, and what the run says of it. How long is the run’s to say. */
  const stopSaying = (told: { board: Storyboard; beats: readonly Beat[]; run: typeof run; reader: typeof reader; graph: typeof graph }, say: string) => {
    const at = stepsOf(told.board).findIndex((frame) => frame.say === say || frame.say.startsWith(say))
    expect(at).toBeGreaterThanOrEqual(0)
    return { frame: stepsOf(told.board)[at], facts: factsOf(told.run, told.reader, told.graph, told.beats[at]) }
  }
  const here = { board, beats, run, reader, graph }

  it('says one line of facts for a stop: the clock, how long it takes, who does it', () => {
    const person = stopSaying(here, 'A person reads it.')
    expect(person.facts.took).toBeGreaterThan(0)
    expect(tellsWait(person.facts)).toBe(false)
    expect(person.frame.facts).toBe(`${person.facts.clock}, takes ${formatSpan(person.facts.took)}, by a person`)
    expect(person.frame.facts).toMatch(/^Mon \d\d:\d\d, takes \d+ min, by a person$/)
    const first = stepsOf(board)[0]
    expect(first.facts).toMatch(/^Mon 09:00, takes [\d.]+ (s|min), by an agent$/)
    // A shape that takes no time: the clock and who, and nothing about how long.
    const instant = stopSaying(here, 'It opens a pull request.')
    expect(instant.facts.took).toBe(0)
    expect(instant.frame.facts).toBe(`${instant.facts.clock}, by a system`)
  })

  it('says the lap above the first', () => {
    const back = stopSaying(here, 'CI is red')
    expect(back.facts.lap).toBe(2)
    expect(back.frame.facts).toBe(`${back.facts.clock}, takes ${formatSpan(back.facts.took)}, by an agent, lap 2`)
    const again = stopSaying(here, 'CI runs again.')
    expect(again.frame.facts).toBe(`${again.facts.clock}, takes ${formatSpan(again.facts.took)}, by code, lap 2`)
    expect(again.frame.facts).toMatch(/^Mon \d\d:\d\d, takes [\d.]+ (s|min), by code, lap 2$/)
    expect(stepsOf(board)[0].facts).not.toContain('lap')
  })

  it('says a wait that is worth telling, before how long the visit takes', () => {
    // Told from a Friday evening: the reviewer keeps office hours, so the pull request waits for Monday.
    const friday = tell(ticketToPr(), ticket({}, { day: 4, hour: 18 }))
    const { frame, facts } = stopSaying(friday, 'A person reads it.')
    expect(tellsWait(facts)).toBe(true)
    expect(facts.waited).toBeGreaterThan(2 * 86_400)
    expect(frame.facts).toMatch(/^Fri \d\d:\d\d, waits \d(\.\d)? days (in line|for opening hours), takes \d+ min, by a person$/)
    // What it waits for is said in the words the plate on the stage has: one table of them (`waitWords`, facts.ts).
    expect(facts.waitedFor).not.toBeNull()
    const why = facts.waitedFor === null ? '' : waitWords(facts.waitedFor)
    expect(frame.facts).toBe(`${facts.clock}, waits ${formatSpan(facts.waited)} ${why}, takes ${formatSpan(facts.took)}, by a person`)
    // The same step on a Monday morning does not wait, and its line says nothing of waiting.
    expect(stopSaying(here, 'A person reads it.').frame.facts).not.toContain('waits')
  })

  it('says a wait as the plate on the stage says it: a waiting place is its own reason', () => {
    // The engine’s ticket with the pull request as a waiting place that holds work for an hour, on purpose.
    const spec = ticketToPr()
    const parked: CaseSpec = { ...spec, shapes: spec.shapes.map((shape) => (shape.id === 'pr' ? { ...shape, role: 'wait' as const, takes: 3600 } : shape)) }
    const held = tell(parked, ticket())
    const first = stopSaying(held, 'It opens a pull request.')
    expect(first.facts).toMatchObject({ waitedFor: 'timer', took: 0, lap: 1 })
    expect(tellsWait(first.facts)).toBe(true)
    // Not "for a timer": the place is why. Nothing is worked on there, so no "takes" and nobody it is done by.
    expect(first.frame.facts).toBe(`${first.facts.clock}, waits ${formatSpan(first.facts.waited)}`)
    expect(first.frame.facts).toMatch(/^Mon \d\d:\d\d, waits 1 h$/)
    expect(stopSaying(held, 'The agent pushes a fix.').frame.facts).toMatch(/^Mon \d\d:\d\d, waits 1 h, lap 2$/)

    // Stop for stop, in three stories: where the stage has a plate "Waits …", the line of facts has its words.
    const friday = tell(ticketToPr(), ticket({}, { day: 4, hour: 18 }))
    const asked = tell(toldSplit(), scenarioOf({ id: 'split', steps: toldSplitSteps, clock: { day: 4, hour: 17 } }))
    const plates: string[] = []
    for (const told of [held, friday, asked]) {
      told.beats.forEach((beat, i) => {
        const worn = dressFor(told.doc, told.graph, told.run, told.reader, told.scenario, beat, { beats: told.beats, scope: beat.scope, nameTag: false })
        const waits = worn.callouts.map((plate) => plate.text).find((text) => text.startsWith('Waits '))
        const line = stepsOf(told.board)[i].facts
        if (waits === undefined) {
          // The last stop wears the end plate in place of any other; everywhere else no plate, no wait in the line.
          if (i < told.beats.length - 1) expect(line).not.toContain('waits')
          return
        }
        plates.push(waits)
        expect(line.split(', ')).toContain(`w${waits.slice(1)}`)
      })
    }
    // Both ways of saying it were met: the place alone (the two visits to the pull request), and with what the work waits for.
    expect(plates.filter((text) => text === 'Waits 1 h')).toHaveLength(2)
    expect(plates.some((text) => /^Waits [\d.]+ days in line$/.test(text))).toBe(true)
    expect(plates.some((text) => / for (an answer|the other parts)$/.test(text))).toBe(true)
  })

  it('makes each line of facts from the facts of the step, part by part', () => {
    for (const told of [tell(ticketToPr(), ticket()), tell(ticketToPr(), ticket({}, { day: 4, hour: 18 })), tell(toldSplit(), scenarioOf({ id: 'split', steps: toldSplitSteps }))]) {
      stepsOf(told.board).forEach((frame, i) => {
        const facts = factsOf(told.run, told.reader, told.graph, told.beats[i])
        const parts = frame.facts.split(', ')
        expect(parts[0]).toBe(facts.clock)
        expect(parts.some((part) => part.startsWith('waits '))).toBe(tellsWait(facts))
        expect(parts.includes(`takes ${formatSpan(facts.took)}`)).toBe(facts.took > 0)
        expect(parts.some((part) => part.startsWith('takes '))).toBe(facts.took > 0)
        expect(parts.some((part) => part.startsWith('by '))).toBe(facts.by !== null)
        if (facts.by !== null) expect(parts).toContain(`by ${doerWords(facts.by)}`)
        expect(parts.includes(`lap ${facts.lap}`)).toBe(facts.lap > 1)
        // In this order, and nothing else: the outcome is the frame's tone, the money so far is not a fact of a page.
        const order = parts.slice(1).map((part) => part.split(' ')[0])
        expect(order).toEqual(['waits', 'takes', 'by', 'lap'].filter((word) => order.includes(word)))
      })
    }
  })

  it('ends on how it went: the end line as a sentence, and the totals of the lead in one line', () => {
    const journey = journeyOf(run, reader, lead(reader))
    expect(journey.fate).toBe('done')
    const line = endLine(journey.totals, 'done', journey.people)
    expect(board.endLine).toBe(`done in ${line}`)
    const end = board.frames[board.frames.length - 1]
    expect(end).toMatchObject({ kind: 'end', number: null, title: 'How it went', say: `Done in ${line}.`, notes: '', moves: '', tone: 'good' })
    // The totals: the time, the money, the tokens, then how often people were needed.
    expect(journey.totals.tokens).toBeGreaterThan(0)
    expect(journey.totals.cost).toBeGreaterThan(0)
    const tokens = formatTokens(journey.totals.tokens)
    expect(end.facts).toMatch(/^[\d.]+ (s|min|h|days?), \$[\d.,]+, [\d.,]+[MB]? tokens, one person, once$/)
    expect(end.facts).toContain(`, ${tokens}, `)
    expect(end.facts.replace(`${tokens}, `, '')).toBe(line)
  })

  it('plays for as long as the playback does: the title for its reading time, then a glide and a rest for each stop', () => {
    expect(STORY_PACE.glide).toBe(BEAT_SECONDS)
    expect(STORY_PACE.rest).toBe(BEAT_REST)
    // The rest is the runtime’s own, for the words on the stage: what the story shows at its title, then each caption.
    const title = beatRest({ text: board.frames[0].say })
    const stops = stepsOf(board).map((frame) => BEAT_SECONDS + beatRest({ text: frame.say }))
    expect(board.seconds).toBeCloseTo(title + sum(stops), 9)
    expect(title).toBeGreaterThan(BEAT_REST)
    expect(Math.min(...stops)).toBeGreaterThanOrEqual(BEAT_SECONDS + BEAT_REST)
    // What the story shows is what the stage wears before step 1, in a capture as while it is told.
    expect(atTheTitle({ doc, graph, run, reader, scenario, beats })).toBe(board.frames[0].say)
    expect(startCaption(scenario, beats.length).text).toBe(board.frames[0].say)
  })

  it('holds the title for the words the stage shows there where the story says nothing of what it shows', () => {
    // No `about`: the title frame says nothing, and the stage says how many steps there are. A clip holds its
    // title for as long as the words on the stage take to read, and so does the board: one length for a story.
    const bare = tell(ticketToPr(), ticket({ about: '   ' }))
    expect(bare.board).toMatchObject({ about: '' })
    expect(bare.board.frames[0]).toMatchObject({ kind: 'title', say: '' })
    // The words are the capture's: a clip is made where nobody can press a key, and its title does not name one.
    const stage = atTheTitle(bare)
    expect(stage).toBe(`${bare.beats.length} steps.`)
    expect(stage).toBe(startCaption(bare.scenario, bare.beats.length, true).text)
    const stops = sum(stepsOf(bare.board).map((frame) => BEAT_SECONDS + beatRest({ text: frame.say })))
    expect(bare.board.seconds).toBeCloseTo(beatRest({ text: stage }) + stops, 9)
    // The line is read: the title is held for longer than a stop with no words is rested on.
    expect(bare.board.seconds - stops).toBeGreaterThan(BEAT_REST)
    // The stops are the ones of the story with an `about`: only the hold on the title differs.
    expect(bare.board.seconds).toBeCloseTo(board.seconds - beatRest({ text: board.about }) + beatRest({ text: stage }), 9)
    // With no stops to tell the stage says so, and the board is that line's reading time long.
    const none = buildStoryboard(bare.doc, bare.graph, bare.run, bare.reader, [])
    expect(none.frames.map((frame) => frame.kind)).toEqual(['title'])
    expect(none.seconds).toBeCloseTo(beatRest({ text: atTheTitle({ ...bare, beats: [] }) }), 9)
  })

  it('rests longer on a longer caption, and as on a stop with no words where a caption is empty', () => {
    const longer = toldTicketSteps.map((step) => (step.id === 's7' ? { ...step, say: 'CI runs: it builds the change, runs every test there is, and says so in the pull request.' } : step))
    const { board: slow } = tell(ticketToPr(), ticket({ steps: longer }))
    const was = beatRest({ text: 'CI runs.' })
    const is = beatRest({ text: 'CI runs: it builds the change, runs every test there is, and says so in the pull request.' })
    expect(is).toBeGreaterThan(was)
    expect(slow.seconds).toBeCloseTo(board.seconds + is - was, 9)
    // A caption with nothing moving and nothing said (it never folds, 4.6) is a stop of a glide and the shortest rest.
    const quiet: ScenarioStep[] = [...toldTicketSteps, { id: 'quiet', hops: [], say: '', at: { node: 'production' } }]
    const { board: withQuiet, beats: more } = tell(ticketToPr(), ticket({ steps: quiet }))
    expect(more).toHaveLength(beats.length + 1)
    expect(stepsOf(withQuiet)[more.length - 1]).toMatchObject({ say: '', moves: '' })
    expect(withQuiet.seconds).toBeCloseTo(board.seconds + BEAT_SECONDS + BEAT_REST, 9)
  })

  it('tells a caption with nothing moving as a stop of its own: no hop, the clock alone, its notes as they were typed', () => {
    const note: ScenarioStep = { id: 'note', hops: [], say: 'Nothing moves: look at the pull request.', at: { node: 'pr' }, notes: 'Pause here.\nAsk who has seen one.' }
    const at = toldTicketSteps.findIndex((step) => step.id === 's6') + 1
    const told = tell(ticketToPr(), ticket({ steps: [...toldTicketSteps.slice(0, at), note, ...toldTicketSteps.slice(at)] }))
    expect(told.board.frames).toHaveLength(board.frames.length + 1)
    const frame = stepsOf(told.board)[told.beats.findIndex((beat) => beat.steps.includes('note'))]
    expect(frame).toMatchObject({ kind: 'step', say: 'Nothing moves: look at the pull request.', moves: '', notes: 'Pause here.\nAsk who has seen one.', tone: 'plain' })
    expect(frame.facts).toMatch(/^Mon \d\d:\d\d$/)
    // The stops after it count on, and the story ends as it did.
    expect(stepsOf(told.board).map((one) => one.number)).toEqual(told.beats.map((_, i) => i + 1))
    expect(told.board.endLine).toBe(board.endLine)
  })

  it('reads the words from the document, so that what was typed since the run was made is in the board', () => {
    const typed: Scenario = {
      ...scenario,
      name: '  One ticket, start to end ',
      about: 'Typed after the run.',
      starts: [{ ...scenario.starts[0], label: 'Acme, the login page' }],
      steps: scenario.steps.map((step) =>
        step.id === 's7' ? { ...step, title: 'The checks', say: 'Every check runs.', notes: 'Say how long CI takes here.\nThen wait.' } : step,
      ),
    }
    // The same run and the same beats: words make no run old (4.8).
    const now = buildStoryboard(retyped(doc, typed), graph, run, reader, beats)
    expect(now).toMatchObject({ scenarioId: 'told', name: 'One ticket, start to end', about: 'Typed after the run.', lead: 'Acme, the login page' })
    expect(now.frames[0]).toMatchObject({ title: 'One ticket, start to end', say: 'Typed after the run.' })
    const at = beats.findIndex((beat) => beat.steps.includes('s7'))
    expect(stepsOf(now)[at]).toMatchObject({ title: 'The checks', say: 'Every check runs.', notes: 'Say how long CI takes here.\nThen wait.' })
    // What the run says has not moved: the facts, the hops, how it went.
    expect(stepsOf(now).map((frame) => [frame.facts, frame.moves])).toEqual(stepsOf(board).map((frame) => [frame.facts, frame.moves]))
    expect(now.endLine).toBe(board.endLine)
    expect(now.seconds).not.toBe(board.seconds)
  })

  it('tells the scenario the run was made with when the document no longer has it', () => {
    const bare = factoryDoc(ticketToPr().shapes, ticketToPr().connectors)
    expect(factoryOf(bare).scenarios).toHaveLength(0)
    expect(buildStoryboard(bare, graph, run, reader, beats)).toEqual(board)
  })

  it('gives the same board for the same input', () => {
    expect(buildStoryboard(doc, graph, run, reader, beats)).toEqual(board)
  })

  it('is the title alone when there are no beats to tell', () => {
    const empty = buildStoryboard(doc, graph, run, reader, [])
    expect(empty.frames.map((frame) => frame.kind)).toEqual(['title'])
    expect(empty.frames[0]).toEqual(board.frames[0])
    expect(empty.seconds).toBeCloseTo(beatRest({ text: board.frames[0].say }), 9)
    expect(empty).toMatchObject({ name: board.name, lead: board.lead })
  })
})

describe('a stop that tells several steps (4.6)', () => {
  // The step along the gateway’s own call has its caption emptied: it is told with the step before it.
  const steps = toldTicketSteps.map((step) =>
    step.id === 's3' ? { ...step, title: 'Asks a model', notes: 'The agent asks.' } : step.id === 's4' ? { ...step, say: '', notes: '  Every call goes through the gateway.  ' } : step,
  )
  const told = tell(ticketToPr(), ticket({ steps }))
  const { beats, board } = told

  it('is one stop as the reader gives the beats: the reader folds the step itself', () => {
    expect(beats).toHaveLength(steps.length - 1)
    expect(beats[2].steps).toEqual(['s3', 's4'])
  })

  it('has one frame for both, with the notes of both, a line each', () => {
    expect(board.frames).toHaveLength(steps.length - 1 + 2)
    const frame = stepsOf(board)[2]
    expect(frame).toMatchObject({ kind: 'step', beat: 2, number: 3, title: 'Asks a model', notes: 'The agent asks.\nEvery call goes through the gateway.' })
    // One caption, the first step’s: as `captionFor` gives a folded beat.
    expect(frame.say).toBe(captionFor(told.doc, told.graph, told.run, told.scenario, beats[2], { reader: told.reader, beats }).text)
    expect(frame.say.startsWith('It asks the model')).toBe(true)
    // The hops of both steps, in the order they are told; the facts are of the visit the last of them leads to.
    expect(frame.moves).toBe('agent to gateway; gateway to model')
    const alone = stepsOf(tell(ticketToPr(), ticket()).board)[3]
    expect(alone.moves).toBe('gateway to model')
    expect(frame.facts.split(', ').slice(1)).toEqual(alone.facts.split(', ').slice(1))
    // The stops after it are numbered on, and no words are lost: every other caption is still a frame.
    expect(stepsOf(board).map((one) => one.number)).toEqual(beats.map((_, i) => i + 1))
    const said = stepsOf(board).map((one) => one.say)
    for (const step of steps) if (step.id !== 's4') expect(said).toContain(step.say)
    expect(board.frames[board.frames.length - 1].beat).toBe(beats.length - 1)
  })

  it('is one frame fewer than the same story with every caption written, and plays one stop shorter', () => {
    const whole = tell(ticketToPr(), ticket())
    expect(board.frames).toHaveLength(whole.board.frames.length - 1)
    expect(board.seconds).toBeCloseTo(whole.board.seconds - BEAT_SECONDS - beatRest({ text: 'The gateway passes the call to the model.' }), 9)
    // How it went is the same: telling two steps together changes no time and no sum.
    expect(board.endLine).toBe(whole.board.endLine)
    expect(board.frames[board.frames.length - 1].facts).toBe(whole.board.frames[whole.board.frames.length - 1].facts)
  })
})

describe('a path the work finds by itself', () => {
  const free = scenarioOf({ id: 'free', name: 'A ticket, by itself', about: '' })
  const { doc, graph, run, reader, beats, scenario, board } = tell(ticketToPr(), free)

  it('has one frame for each hop of the lead, between the title and how it went', () => {
    expect(scenario.steps).toHaveLength(0)
    expect(beats.length).toBeGreaterThan(3)
    expect(board.frames.map((frame) => frame.kind)).toEqual(['title', ...beats.map(() => 'step'), 'end'])
    expect(stepsOf(board).map((frame) => frame.beat)).toEqual(beats.map((beat) => beat.index))
    expect(stepsOf(board).every((frame) => /^\S.* to \S.*$/.test(frame.moves))).toBe(true)
  })

  it('says each in the sentence Story writes, with its first words as the title', () => {
    stepsOf(board).forEach((frame, i) => {
      expect(frame.say).toBe(captionFor(doc, graph, run, scenario, beats[i], { reader, beats }).text)
      expect(frame.say).toMatch(/^[A-Za-z].*\.$/)
      expect(frame.title).toBe(firstWords(frame.say))
      expect(frame.notes).toBe('')
    })
    expect(stepsOf(board)[0].say).toBe('A task comes in at ticket and goes to agent.')
    expect(stepsOf(board)[0].moves).toBe('ticket to agent')
  })

  it('has no name for a lead nobody named, and says where it starts', () => {
    expect(board.lead).toBe('')
    expect(board.frames[0]).toMatchObject({ title: 'A ticket, by itself', say: '', facts: 'Starts Monday 09:00 at ticket.' })
    expect(board.endLine).toMatch(/^done in /)
  })
})

describe('a path that goes inside a shape', () => {
  // "A doorway": two shapes in a line share one diagram inside, and the lead walks it in each.
  const { beats, board } = tell(doorway(), scenarioOf({ id: 'door', name: 'Through a doorway', about: '' }))

  it('has a frame for each hop, inside the shapes too, each with its sentence and its hop in words', () => {
    expect(beats.some((beat) => beat.scope !== '')).toBe(true)
    expect(board.frames).toHaveLength(beats.length + 2)
    expect(stepsOf(board).map((frame) => frame.beat)).toEqual(beats.map((beat) => beat.index))
    expect(stepsOf(board).every((frame) => frame.say !== '' && / to /.test(frame.moves) && frame.facts !== '')).toBe(true)
    // A hop inside is said by the names of the shapes inside.
    const inside = stepsOf(board)[beats.findIndex((beat) => beat.scope !== '')]
    expect(inside.moves).toBe('Start to Compile')
    expect(board.frames[0].facts).toBe('Starts Monday 09:00 at Changes.')
  })
})

describe('a split, a join and an ask', () => {
  const { beats, board } = tell(toldSplit(), scenarioOf({ id: 'split', name: 'Three lanes', about: '', steps: toldSplitSteps }))

  it('says a split as one hop to several shapes, and a join as several to one', () => {
    expect(board.frames).toHaveLength(beats.length + 2)
    const moves = stepsOf(board).map((frame) => frame.moves)
    const split = moves[beats.findIndex((beat) => beat.steps.includes('t3'))]
    expect(split).toMatch(/^pr to \w+, \w+ and \w+$/)
    expect(split.replace(/^pr to /, '').split(/, | and /).sort()).toEqual(['correctness', 'security', 'tests'])
    const join = moves[beats.findIndex((beat) => beat.steps.includes('t4'))]
    expect(join).toMatch(/^\w+, \w+ and \w+ to router$/)
    expect(moves[beats.findIndex((beat) => beat.steps.includes('t6'))]).toBe('release to inbox')
  })

  it('says what the first part to arrive waits for', () => {
    const join = stepsOf(board)[beats.findIndex((beat) => beat.steps.includes('t4'))]
    expect(join.facts).toMatch(/^Mon \d\d:\d\d, waits [\d.]+ (s|min) for the other parts$/)
  })
})

describe('a tour (2.3)', () => {
  const tour = scenarioOf({
    id: 'tour',
    name: 'The line, part by part',
    about: 'Three parts of one line.',
    steps: [
      { id: 'c1', hops: [], say: 'Tickets come in here.', at: { node: 'ticket' } },
      { id: 'c2', hops: [], title: 'The agent', say: 'The agent does the work.', at: { node: 'agent' }, notes: 'Point at the agent.' },
      { id: 'c3', hops: [], say: 'A person has the last word.' },
    ],
  })
  const { run, beats, board } = tell(ticketToPr(), tour)

  it('is a scenario of captions that lists nothing: nothing travels', () => {
    expect(isTour(tour)).toBe(true)
    expect(run.items).toHaveLength(0)
    expect(beats).toHaveLength(3)
  })

  it('has the title and a frame for each caption, and no last frame', () => {
    expect(board.frames.map((frame) => frame.kind)).toEqual(['title', 'step', 'step', 'step'])
    expect(board.frames.map((frame) => frame.number)).toEqual([null, 1, 2, 3])
    expect(stepsOf(board).map((frame) => frame.say)).toEqual(['Tickets come in here.', 'The agent does the work.', 'A person has the last word.'])
    expect(stepsOf(board).map((frame) => frame.title)).toEqual(['Tickets come in here.', 'The agent', 'A person has the last word.'])
    expect(stepsOf(board)[1].notes).toBe('Point at the agent.')
  })

  it('has no lead and nothing to sum', () => {
    expect(board).toMatchObject({ lead: '', endLine: '' })
    expect(board.frames[0]).toMatchObject({ title: 'The line, part by part', say: 'Three parts of one line.', facts: '' })
  })

  it('says of each caption the shape it points at, and no hop', () => {
    expect(stepsOf(board).map((frame) => frame.facts)).toEqual(['ticket', 'agent', ''])
    expect(stepsOf(board).every((frame) => frame.moves === '' && frame.tone === 'plain')).toBe(true)
  })

  it('plays for the title and a glide and a rest for each caption', () => {
    expect(board.seconds).toBeCloseTo(beatRest({ text: 'Three parts of one line.' }) + sum(stepsOf(board).map((frame) => BEAT_SECONDS + beatRest({ text: frame.say }))), 9)
    // A tour that says nothing of what it shows is held at its title for the stage’s line there, as a told story is.
    const bare = tell(ticketToPr(), { ...tour, about: '' })
    expect(atTheTitle(bare)).toBe('3 steps.')
    expect(bare.board.seconds).toBeCloseTo(beatRest({ text: atTheTitle(bare) }) + sum(stepsOf(bare.board).map((frame) => BEAT_SECONDS + beatRest({ text: frame.say }))), 9)
  })

  it('stays a tour when it is given a stream: the work that then travels is nobody’s lead', () => {
    const streamed = tell(ticketToPr(), { ...tour, load: 'stream', clock: { ...tour.clock, lasts: 3600 } }, { part: 'load' })
    expect(streamed.run.items.length).toBeGreaterThan(0)
    expect(streamed.board.frames.map((frame) => frame.kind)).toEqual(['title', 'step', 'step', 'step'])
    expect(streamed.board).toMatchObject({ lead: '', endLine: '' })
    expect(streamed.board.frames[0].facts).toBe('')
  })
})

describe('a drawing in which nothing travels', () => {
  it('is its title alone, with nothing said of a start or of how it went', () => {
    const { run, beats, board } = tell({ shapes: [], connectors: [] }, scenarioOf({ id: 'empty', name: 'Nothing yet', about: 'A drawing with no shapes.' }))
    expect(run.items).toHaveLength(0)
    expect(beats).toHaveLength(0)
    expect(board.frames).toEqual([{ kind: 'title', beat: -1, number: null, title: 'Nothing yet', say: 'A drawing with no shapes.', notes: '', moves: '', tone: 'plain', facts: '' }])
    expect(board).toMatchObject({ lead: '', endLine: '' })
  })
})

describe('the lead among other work', () => {
  // The same told ticket with the sources sending for four hours: Simulate’s run, read as a story.
  const alone = tell(ticketToPr(), ticket())
  const busy = tell(ticketToPr(), ticket({ load: 'stream' }, { lasts: 8 * 3600 }), { part: 'load' })

  it('tells the piece of work the reader marks as the lead, and sums that piece alone', () => {
    const cases = busy.reader.cases()
    expect(cases.length).toBeGreaterThan(1)
    expect(cases.filter((one) => one.lead)).toHaveLength(1)
    const journey = journeyOf(busy.run, busy.reader, lead(busy.reader))
    expect(busy.board.endLine.endsWith(endLine(journey.totals, journey.fate, journey.people))).toBe(true)
    // Its money is its own, not the day’s.
    expect(busy.run.totals.cost).toBeGreaterThan(journey.totals.cost)
    expect(busy.board.frames[busy.board.frames.length - 1].facts).toContain(formatTokens(journey.totals.tokens))
    expect(busy.board.frames[busy.board.frames.length - 1].facts).not.toContain(formatTokens(busy.run.totals.tokens))
  })

  it('is the same story, stop for stop: only what the run says of each may differ', () => {
    // The words of a frame, but for how it went: in line with other work the lead waits where alone it did not (4.6).
    const words = (board: Storyboard) => board.frames.map((frame) => [frame.kind, frame.number, frame.title, frame.kind === 'end' ? '' : frame.say, frame.moves])
    expect(words(busy.board)).toEqual(words(alone.board))
    expect(busy.board.seconds).toBe(alone.board.seconds)
    expect(busy.board.lead).toBe('Fix the login page')
  })
})

describe('a story written without the numbers of its run', () => {
  it('has the same captions and hops, no time, no wait, no cost and no last frame', () => {
    const told = tell(ticketToPr(), ticket({}, { day: 4, hour: 18 }))
    const plain = buildStoryboard(told.doc, told.graph, told.run, told.reader, told.beats, false)
    expect(stepsOf(plain).map(({ say, moves, tone }) => ({ say, moves, tone }))).toEqual(stepsOf(told.board).map(({ say, moves, tone }) => ({ say, moves, tone })))
    expect(plain.frames.map(({ facts }) => facts).join('')).toBe('')
    expect(plain.frames.some(({ kind }) => kind === 'end')).toBe(false)
    expect(told.board.frames.some(({ kind }) => kind === 'end')).toBe(true)
    const script = storyScript(plain)
    expect(storyScript(told.board)).toMatch(/How it went: done in .*\$/)
    expect(script).not.toMatch(/How it went|takes \d|waits \d|\$|\d\d:\d\d/)
  })
})
