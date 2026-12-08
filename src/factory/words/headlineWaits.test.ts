import { describe, expect, it } from 'vitest'
import type { FactoryRun, Scenario } from '../../model/types'
import { readFactory, simulate } from '../engine'
import type { FactoryGraph } from '../engine'
import { factoryDoc, scenario } from '../engine/testkit'
import { chipWords, runHeadline, SEND_STREAM_COMMAND, STREAM_COMMAND } from './index'
import type { ChipState } from './index'
import { PLAY_ALL_TITLE } from './loadTitles'

/**
 * The strip's lines of what the lead waited for, and their button (ai-factory-toc.md, T2.6 and T9.5): what
 * `chipWords` says after the lead's headline from the two fields the runtime hands in. On a record the engine
 * makes: one request, worked on for 2.1 days.
 */

const HOUR = 3600
const DAY = 86_400

const SHAPES = [
  { id: 'client', label: 'Client', role: 'source', by: 'system', every: 600, varies: 0 },
  { id: 'agent', label: 'Close the books', by: 'agent', workers: 1, takes: 2.1 * DAY, varies: 0, cost: 0.72 },
  { id: 'filed', label: 'Filed', by: 'system' },
] as const
const CONNECTORS = [
  { id: 'a', from: 'client', to: 'agent' },
  { id: 'b', from: 'agent', to: 'filed' },
] as const

function made(told: Scenario, part: 'lead' | 'load'): { graph: FactoryGraph; run: FactoryRun } {
  const graph = readFactory(factoryDoc([...SHAPES], [...CONNECTORS]))
  return { graph, run: simulate(graph, told, { part }) }
}

/** The chip of a whole run of the lead, of a scenario that sends a stream too unless said otherwise. */
function ofLead(change: Partial<ChipState> = {}, told: Scenario = scenario({ load: 'stream' })): ChipState {
  const { graph, run } = made(told, 'lead')
  return { run, status: 'ready', graph, scenario: told, part: 'lead', advice: [], whatIf: null, alone: false, lastChange: null, now: 0, ...change }
}

const HEADLINE = 'Done in 2.1 days, $0.72'
const PLAY = { label: PLAY_ALL_TITLE, command: 'factory.stream' }

describe('the strip, after the lead’s headline (T2.6)', () => {
  it('says what it said before while the runtime hands nothing in', () => {
    const words = chipWords(ofLead())
    expect(words).toEqual({ before: '', text: HEADLINE, tone: 'plain', after: '', busy: false, toFix: false })
    expect('waits' in words).toBe(false)
    expect('button' in words).toBe(false)
  })

  it('says how much of the lead’s time was waiting, and for which shape longest', () => {
    const words = chipWords(ofLead({ waited: { time: 2.6 * DAY, of: 2.7 * DAY, longest: 'Reviewer' } }))
    expect(words.text).toBe(HEADLINE)
    expect(words.waits).toBe('It waited 2.6 days of its 2.7, longest for Reviewer.')
    expect(words.button).toBeUndefined()
  })

  it('keeps the unit of the whole time only where it is another one; a day and days are one unit', () => {
    const said = (time: number, of: number, longest = 'Reviewer'): string | undefined => chipWords(ofLead({ waited: { time, of, longest } })).waits
    expect(said(40 * 60, 2.1 * DAY)).toBe('It waited 40 min of its 2.1 days, longest for Reviewer.')
    expect(said(DAY, 2.7 * DAY, 'Wait for documents')).toBe('It waited 1 day of its 2.7, longest for Wait for documents.')
    expect(said(20 * HOUR, 22 * HOUR)).toBe('It waited 20 h of its 22, longest for Reviewer.')
    // No shape named: the sentence ends after the times. The whole is never said shorter than the wait.
    expect(said(20 * HOUR, 2.1 * DAY, '  ')).toBe('It waited 20 h of its 2.1 days.')
    expect(said(20 * HOUR, 2.1 * DAY, '  ')).not.toContain('longest')
  })

  it('says it in words where the wait and the whole time read alike: never "2.6 days of its 2.6"', () => {
    const said = (time: number, of: number, longest = 'Reviewer'): string | undefined => chipWords(ofLead({ waited: { time, of, longest } })).waits
    // The reference, "An approval that waits over a weekend", as the engine has it: 226,347 s of 228,808 s.
    expect(said(226_346.75, 228_808.05)).toBe('It waited almost all of its 2.6 days, longest for Reviewer.')
    expect(said(59 * 60 + 40, HOUR + 60, 'Inbox')).toBe('It waited almost all of its 1 h, longest for Inbox.')
    expect(said(41 * 60, 41.4 * 60, ' ')).toBe('It waited almost all of its 41 min.')
    // The wait is the whole time, or was counted longer than it: the whole is never said shorter than the wait.
    expect(said(2 * DAY, 2 * DAY)).toBe('It waited all of its 2 days, longest for Reviewer.')
    expect(said(3 * DAY, 2 * DAY)).toBe('It waited all of its 3 days, longest for Reviewer.')
    // One figure apart is a part of a whole again, as the chapter words it.
    expect(said(2.6 * DAY, 2.7 * DAY)).toBe('It waited 2.6 days of its 2.7, longest for Reviewer.')
    expect(said(23 * HOUR, DAY)).toBe('It waited 23 h of its 1 day, longest for Reviewer.')
  })

  it('where nothing held the lead and the load’s record is held: what the whole stream does, and the button', () => {
    const words = chipWords(ofLead({ stream: { waits: 403, at: 'Reviewers' } }))
    expect(words.text).toBe(HEADLINE)
    expect(words.waits).toBe('With all the work 403 wait at Reviewers.')
    expect(words.button).toEqual(PLAY)
    expect(STREAM_COMMAND).toBe('factory.stream')
    expect(chipWords(ofLead({ stream: { waits: 1250, at: ' Cloud computers ' } })).waits).toBe('With all the work 1,250 wait at Cloud computers.')
    expect(chipWords(ofLead({ stream: { waits: 1, at: 'Reviewer' } })).waits).toBe('With all the work 1 waits at Reviewer.')
  })

  it('where nothing held the lead and no record of the load is held: "Nothing held this piece of work up.", and the button', () => {
    expect(chipWords(ofLead({ stream: 'notRun' }))).toMatchObject({ text: HEADLINE, waits: 'Nothing held this piece of work up.', button: PLAY })
    // A stream in which nothing waits, or whose shape has no name, is said the same way: no count of nothing.
    expect(chipWords(ofLead({ stream: { waits: 0, at: 'Reviewers' } }))).toMatchObject({ waits: 'Nothing held this piece of work up.', button: PLAY })
    expect(chipWords(ofLead({ stream: { waits: 12, at: ' ' } }))).toMatchObject({ waits: 'Nothing held this piece of work up.', button: PLAY })
    // The lead waited no time at all and the scenario has a load: the same, also when the stream was not said.
    expect(chipWords(ofLead({ waited: { time: 0, of: 2.1 * DAY, longest: '' } }))).toMatchObject({ waits: 'Nothing held this piece of work up.', button: PLAY })
  })

  it('with no load in the scenario the button is Simulate’s keeping work arriving', () => {
    const one = scenario()
    const words = chipWords(ofLead({ waited: { time: 0, of: 2.1 * DAY, longest: '' } }, one))
    expect(words.waits).toBe('Nothing held this piece of work up.')
    expect(words.button).toEqual({ label: 'Keep work arriving for the whole run', command: 'simulate.load.stream' })
    expect(SEND_STREAM_COMMAND).toBe('simulate.load.stream')
    // Said of a stream it does not have, it still offers what gives it one.
    expect(chipWords(ofLead({ stream: 'notRun' }, one)).button).toEqual({ label: 'Keep work arriving for the whole run', command: 'simulate.load.stream' })
  })

  it('a wait the lead met is said first, whatever is said of the stream', () => {
    const words = chipWords(ofLead({ waited: { time: 2.6 * DAY, of: 2.7 * DAY, longest: 'Reviewer' }, stream: { waits: 403, at: 'Reviewers' } }))
    expect(words.waits).toBe('It waited 2.6 days of its 2.7, longest for Reviewer.')
    expect(words.button).toBeUndefined()
  })

  it('stands after the headline of a run of the lead and nowhere else', () => {
    const handed = { waited: { time: 2.6 * DAY, of: 2.7 * DAY, longest: 'Reviewer' } } as const
    const stream = { stream: { waits: 403, at: 'Reviewers' } } as const
    const none = (state: ChipState): void => {
      const words = chipWords(state)
      expect(words.waits, words.text).toBeUndefined()
      expect(words.button, words.text).toBeUndefined()
    }
    for (const fields of [handed, stream]) {
      // A run of the load: its headline counts the stream, and nothing here is about one piece of work.
      const told = scenario({ load: 'stream', clock: { lasts: 8 * HOUR } })
      const load = made(told, 'load')
      expect(runHeadline(load.run, load.graph)).toContain(' done')
      none({ ...ofLead(fields, told), run: load.run, part: 'load' })
      // Being worked out, no run, a run called none.
      none(ofLead({ ...fields, status: 'working' }))
      none(ofLead({ ...fields, run: null, status: 'none' }))
      none(ofLead({ ...fields, status: 'none' }))
      // For six seconds after an edit the chip says what the edit did, and nothing after it.
      none(ofLead({ ...fields, lastChange: { say: 'After your change: cost $2, was $1', at: 10_000 }, now: 12_000 }))
      expect(chipWords(ofLead({ ...fields, lastChange: { say: 'After your change: cost $2, was $1', at: 10_000 }, now: 16_000 })).waits).toBeDefined()
      // A tour: nothing travels.
      const tour = scenario({ steps: [{ id: 't1', hops: [], say: 'The platform.' }] })
      none(ofLead(fields, tour))
    }
    // An old run keeps its headline and what follows it; so does the open inner diagram run alone.
    expect(chipWords(ofLead({ ...handed, status: 'old' })).waits).toBe('It waited 2.6 days of its 2.7, longest for Reviewer.')
    expect(chipWords(ofLead({ ...handed, alone: true }))).toMatchObject({ text: `This diagram alone: ${HEADLINE}`, waits: 'It waited 2.6 days of its 2.7, longest for Reviewer.' })
  })

  it('leaves the rest of the chip as it is: the what-if before, what is worth fixing after', () => {
    const words = chipWords(ofLead({ stream: 'notRun', whatIf: 'A second reviewer', advice: [{ level: 'warning' }] }))
    expect(words).toEqual({
      before: 'What if: A second reviewer',
      text: HEADLINE,
      tone: 'plain',
      after: '1 worth fixing',
      busy: false,
      toFix: true,
      waits: 'Nothing held this piece of work up.',
      button: PLAY,
    })
  })
})

describe('the strip of a recorded run (the feature "traces")', () => {
  const RECORDED = { before: 'Recorded 21 Nov, 14:02 UTC', text: 'Done in 42.5 s, 7,040 tokens' }

  it('says where the record comes from and its own figures, as the reader of traces hands them in', () => {
    const words = chipWords(ofLead({ recorded: RECORDED }))
    expect(words).toEqual({ before: RECORDED.before, text: RECORDED.text, tone: 'plain', after: '', busy: false, toFix: false })
  })

  it('has no line of what the lead waited for and no button beside a record, and never "What if"', () => {
    const words = chipWords(ofLead({ recorded: RECORDED, whatIf: 'Six reviewers', waited: { time: HOUR, of: DAY, longest: 'Reviewer' }, stream: { waits: 403, at: 'Reviewers' } }))
    expect(words.before).toBe(RECORDED.before)
    expect(words.text).toBe(RECORDED.text)
    expect('waits' in words).toBe(false)
    expect('button' in words).toBe(false)
  })

  it('is the chip as it was while nothing or null is handed in', () => {
    expect(chipWords(ofLead({ recorded: null }))).toEqual(chipWords(ofLead()))
    expect(chipWords(ofLead({ recorded: null, waited: { time: 0, of: DAY, longest: '' }, stream: 'notRun' }))).toEqual(chipWords(ofLead({ waited: { time: 0, of: DAY, longest: '' }, stream: 'notRun' })))
  })

  it('gives way to what comes before a headline: working, no run yet, what a change just did', () => {
    expect(chipWords(ofLead({ recorded: RECORDED, status: 'working' })).text).toBe('Working it out…')
    expect(chipWords(ofLead({ recorded: RECORDED, run: null, status: 'none' })).text).toBe('')
  })
})
