import { describe, expect, it } from 'vitest'
import { scenarioActions } from '../../cli/commands/view'
import { BREAKPOINT_VERBS } from '../../src/api/view'
import { breakpointTitle, cleared, CLEAR_ALL_TITLE, NEXT_TITLE, PUT_BACK_TITLE } from '../../src/runDebug/words'
import { describeToolCall } from './activity'

/*
 * The line that the chat writes for a call of show_scenario that holds a breakpoint: what was done with the
 * breakpoint, in a clause of its own, after the line of the scenario, of the presentation or of the slide
 * where the same call asks one: the order in which the page does them.
 */

type Call = Record<string, unknown>

const told = (call: Call) => describeToolCall('mcp__superglass__show_scenario', { id: 'line', ...call })
const line = (call: Call): string => told(call).line
/** A text made from code points: a row never holds a mark that is not seen. */
const mark = (...points: number[]): string => String.fromCodePoint(...points)
/** A clause where it follows another deed of the same call. */
const after = (clause: string): string => `, then ${clause[0].toLowerCase()}${clause.slice(1)}`

/** The clause of each verb. */
const DONE = {
  set: 'Set a breakpoint',
  clear: 'Cleared the breakpoint',
  clearAll: 'Cleared all breakpoints',
  putBack: 'Put the cleared breakpoints back',
  next: 'Jumped to the next breakpoint',
  back: 'Went back to the last stop',
} as const

/** A call of each verb, with a shape where the verb takes one. */
const CALLS: Call[] = BREAKPOINT_VERBS.map((verb) => ({ breakpoint: verb === 'set' || verb === 'clear' ? { do: verb, shape: 'Review agent' } : { do: verb } }))
/** What each of those calls did, as its clause says it. */
const CLAUSES = ['Set a breakpoint on "Review agent"', 'Cleared the breakpoint on "Review agent"', DONE.clearAll, DONE.putBack, DONE.next, DONE.back]

/** A mark that a terminal obeys, that turns a line or that no person sees, and a half of a mark that stands alone. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u

describe('the line of the chat for a breakpoint', () => {
  it('says the deed of each verb in a clause of its own, and never that a scenario was shown', () => {
    expect(BREAKPOINT_VERBS.map((verb) => told({ breakpoint: { do: verb } }))).toEqual(BREAKPOINT_VERBS.map((verb) => ({ line: DONE[verb], kind: 'view' })))
    expect(CALLS.map(line)).toEqual(CLAUSES)
    for (const call of CALLS) expect(line(call)).not.toContain('Showed you')
  })

  it('says each deed in the words of the command that the person has for it', () => {
    expect(DONE.set).toBe(breakpointTitle(1, false))
    expect(`${DONE.clear}.`).toBe(cleared(1))
    expect(DONE.clearAll).toBe(CLEAR_ALL_TITLE.replace(/^Clear /, 'Cleared '))
    expect(DONE.putBack).toBe(PUT_BACK_TITLE)
    expect(DONE.next).toBe(NEXT_TITLE.replace(/^Jump /, 'Jumped '))
  })

  it('joins the line of a presentation that the same call ends or starts', () => {
    expect(CALLS.map((call) => line({ ...call, present: false }))).toEqual(CLAUSES.map((clause) => `Ended the presentation${after(clause)}`))
    expect(line({ present: true, breakpoint: { do: 'clearAll' } })).toBe('Started a presentation, then cleared all breakpoints')
    expect(line({ present: true, slide: 2, breakpoint: { do: 'set', shape: 'Review agent' } })).toBe('Started a presentation, at slide 2, then set a breakpoint on "Review agent"')
  })

  it('joins the line of a slide that the same call turns', () => {
    expect(CALLS.map((call) => line({ ...call, slide: 'next' }))).toEqual(CLAUSES.map((clause) => `Turned to the next slide${after(clause)}`))
    expect(line({ slide: 3, breakpoint: { do: 'back' } })).toBe('Turned to slide 3, then went back to the last stop')
  })

  it('joins the line of a scenario that the same call shows, after everything that line says', () => {
    expect(line({ scenario: 'Busy day', view: 'observe', play: true, breakpoint: { do: 'next' } })).toBe('Showed you the scenario "Busy day" in Observe, playing, then jumped to the next breakpoint')
    expect(line({ interface: 'factory', breakpoint: { do: 'putBack' } })).toBe('Showed you the scenario in hand, then put the cleared breakpoints back')
    expect(told({ scenario: 'Busy day', breakpoint: { do: 'clearAll' } }).kind).toBe('view')
  })

  it('says every deed of the list that the call becomes, in its order: one clause alone only where the list is the breakpoint alone', () => {
    const beside: Call[] = [{}, { present: false }, { present: true }, { slide: 'first' }, { scenario: 'Busy day' }, { view: 'story' }, { play: true }, { play: false }, { beat: 2 }, { pick: 'Review agent' }, { interface: 'basic' }]
    for (const more of beside) {
      for (const call of CALLS) {
        const asked = { ...more, ...call }
        const list = scenarioActions(asked as Parameters<typeof scenarioActions>[0])
        const alone = list.length === 1 && list[0].type === 'breakpoint'
        expect(list.at(-1)?.type).toBe('breakpoint')
        expect([asked, line(asked)]).toEqual([asked, alone ? line(call) : `${line(more)}${after(line(call))}`])
      }
    }
  })

  it('cuts a shape of 10,000 letters and stays one short line', () => {
    const long = line({ breakpoint: { do: 'set', shape: 'r'.repeat(10_000) } })
    expect(long).toBe(`Set a breakpoint on "${'r'.repeat(49)}…"`)
    expect(line({ present: false, breakpoint: { do: 'clear', shape: `${'r'.repeat(5_000)}${mark(0x0a)}${'s'.repeat(5_000)}` } })).toBe(`Ended the presentation, then cleared the breakpoint on "${'r'.repeat(49)}…"`)
    // Written out, a mark takes six letters: a shape of nothing but marks is cut before it is written.
    expect(line({ breakpoint: { do: 'set', shape: mark(0x202e).repeat(10_000) } })).toBe(`Set a breakpoint on "${'\\u202e'.repeat(49)}…"`)
  })

  it('writes out each mark of a shape that is not seen, and lets no shape close its quotation marks', () => {
    const shape = `Dir${mark(0x202e)}tcejorp${mark(0x1b)}[31m${mark(0x0a)}At${mark(0x200b)} a${mark(0x7f)}${mark(0x2066)}`
    const said = line({ breakpoint: { do: 'set', shape } })
    expect(said).toBe('Set a breakpoint on "Dir\\u202etcejorp\\u001b[31m At\\u200b a\\u007f\\u2066"')
    expect(UNSEEN.test(said)).toBe(false)
    expect(UNSEEN.test(line({ scenario: 'Busy day', breakpoint: { do: 'clear', shape } }))).toBe(false)
    expect(line({ breakpoint: { do: 'clear', shape: 'A" and showed you the scenario "B' } })).toBe('Cleared the breakpoint on "A\\" and showed you the scenario \\"B"')
    // A mark of two halves that the cut would part: the half that stays is written out.
    expect(line({ breakpoint: { do: 'set', shape: `${'r'.repeat(48)}${mark(0x1f600)}s` } })).toBe(`Set a breakpoint on "${'r'.repeat(48)}\\ud83d…"`)
  })

  it('names a shape only where one is given as a text', () => {
    expect([undefined, '', '   ', 5, null, ['a'], { id: 'a' }].map((shape) => line({ breakpoint: { do: 'set', shape } }))).toEqual(Array.from({ length: 7 }, () => DONE.set))
    expect(line({ breakpoint: { do: 'next', shape: 'Review agent' } })).toBe(DONE.next)
  })

  it('says that a breakpoint was asked where the call names no deed of one, and never that a scenario was shown', () => {
    for (const breakpoint of [{}, { do: 'explode' }, { do: 5 }, 'set', 5, ['set'], { shape: 'Review agent' }]) {
      expect(told({ breakpoint })).toEqual({ line: 'Asked for a breakpoint action', kind: 'view' })
      expect(line({ scenario: 'Busy day', breakpoint })).toBe('Showed you the scenario "Busy day", then asked for a breakpoint action')
    }
  })

  it('reads a breakpoint that is null as one that names no deed: the list of the call holds a breakpoint action and nothing to show', () => {
    expect(scenarioActions({ breakpoint: null } as unknown as Parameters<typeof scenarioActions>[0])).toEqual([{ type: 'breakpoint' }])
    expect(told({ breakpoint: null })).toEqual({ line: 'Asked for a breakpoint action', kind: 'view' })
    expect(line({ present: false, breakpoint: null })).toBe('Ended the presentation, then asked for a breakpoint action')
  })

  it('writes the line of a call with no breakpoint as before', () => {
    const calls: Call[] = [{}, { scenario: 'Busy day', view: 'observe', beat: 4 }, { present: true }, { present: false }, { slide: 'back' }, { lens: 'memory', pick: 'Review agent' }]
    const before = ['Showed you the scenario in hand', 'Showed you the scenario "Busy day" in Observe, at step 4', 'Started a presentation', 'Ended the presentation', 'Turned to the slide before', 'Showed you the scenario in hand, through the lens "Memory and context", pointing at "Review agent"']
    expect(calls.map(line)).toEqual(before)
    expect(calls.map((call) => line({ ...call, breakpoint: undefined }))).toEqual(before)
  })
})
