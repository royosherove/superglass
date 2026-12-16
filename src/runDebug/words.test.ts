import { describe, expect, it } from 'vitest'
import { BACK_HINT, BACK_KEYWORDS, BACK_TITLE, breakpointHint, breakpointTitle, cleared, clearedAll, flowStopSentence, flowWillNotPause, inBasicPlay, JUMP_SAYS, NEXT_HINT, NEXT_KEYWORDS, NEXT_TITLE, NO_WAY_BACK, PUT_BACK_KEYWORDS, PUT_BACK_TITLE, putBack, setOn, shapeInSentence, stopCount, stopSentence, tooMany, willNotStop, workInSentence } from './words'

/** The words of a breakpoint (the brief's rules 7 and 8), each sentence as the owner will read it. */

const KINDS = [{ name: 'pull request' }, { name: 'ticket' }, { name: 'request' }]

describe('the sentence of a run that stands at a breakpoint', () => {
  it('names the shape and the work', () => {
    expect(stopSentence({ does: 'stays', shape: 'Reviewer', work: 'pull request 12', call: false })).toBe('Paused at Reviewer: pull request 12.')
  })

  it('says a call is a call of its piece of work', () => {
    expect(stopSentence({ does: 'stays', shape: 'LLM gateway', work: 'pull request 12', call: true })).toBe('Paused at LLM gateway: a call of pull request 12.')
  })

  it('says a shape inside another with the shape it is inside of', () => {
    expect(stopSentence({ does: 'stays', shape: 'Planner, inside Chief of staff', work: 'request 1', call: false })).toBe('Paused at Planner, inside Chief of staff: request 1.')
  })

  it('says what the work does at a shape it does not stay at', () => {
    expect(stopSentence({ does: 'passes', shape: 'Pull request', work: 'pull request 12', call: false })).toBe('Passed Pull request: pull request 12.')
    expect(stopSentence({ does: 'ends', shape: 'Main branch', work: 'pull request 12', call: false })).toBe('Ended at Main branch: pull request 12.')
    expect(stopSentence({ does: 'enters', shape: 'New ticket', work: 'ticket 12', call: false })).toBe('Work begins at New ticket: ticket 12.')
  })

  it('keeps the mark a name ends with, and adds no second one', () => {
    expect(stopSentence({ does: 'stays', shape: 'Lead agent', work: 'Where are we on the Acme close?', call: false })).toBe('Paused at Lead agent: Where are we on the Acme close?')
    expect(stopSentence({ does: 'stays', shape: 'Coding agent', work: 'Fix the login timeout.', call: false })).toBe('Paused at Coding agent: Fix the login timeout.')
  })
})

describe('the count of a run that stands at a breakpoint', () => {
  it('says which stop it is and how many there are, and which stop alone where no total is known', () => {
    expect([stopCount(2, 18), stopCount(2, null)]).toEqual(['Breakpoint 2 of 18.', 'Breakpoint 2.'])
  })
})

describe('a breakpoint that a telling will not stop at', () => {
  it('is said with the shape that holds its diagram, where the story does not go in there', () => {
    expect(willNotStop('Planner', 'Chief of staff')).toBe('A breakpoint inside Chief of staff will not stop this story: it does not go in there.')
  })

  it('is said with its shape where the story brings no work there', () => {
    expect(willNotStop('New ticket', null)).toBe('A breakpoint on New ticket will not stop this story: no step of it brings work there.')
  })

  it('is said of a run in time in the same sentence with the run’s own words, also for a shape inside a diagram: a run goes into every one', () => {
    expect(willNotStop('Filter', null, 'run')).toBe('A breakpoint on Filter will not stop this run: no work arrives there.')
    expect(willNotStop('Lint', 'CI pipeline', 'run')).toBe('A breakpoint on Lint will not stop this run: no work arrives there.')
  })
})

describe('a piece of work as a sentence calls it', () => {
  it('writes a name made of a kind and a number the way the kind is written', () => {
    expect(workInSentence('Pull request 12', 12, false, KINDS)).toBe('pull request 12')
    expect(workInSentence('Ticket 3', 3, false, KINDS)).toBe('ticket 3')
  })

  it('leaves a label as it was written, also one that ends like a number', () => {
    expect(workInSentence('Fix the login timeout', 1, true, KINDS)).toBe('Fix the login timeout')
    expect(workInSentence('Ticket 3', 3, true, KINDS)).toBe('Ticket 3')
  })

  it('leaves a name of no kind it knows as the list has it', () => {
    expect(workInSentence('Invoice 4', 4, false, KINDS)).toBe('Invoice 4')
    expect(workInSentence('A piece of work', 0, false, KINDS)).toBe('A piece of work')
  })
})

describe('the commands’ words', () => {
  it('“set or clear” is called by what a press does for the selected shapes', () => {
    expect(breakpointTitle(0, false)).toBe('Set a breakpoint')
    expect(breakpointTitle(1, false)).toBe('Set a breakpoint')
    expect(breakpointTitle(1, true)).toBe('Clear the breakpoint')
    expect(breakpointTitle(3, false)).toBe('Set a breakpoint on 3 shapes')
    expect(breakpointTitle(3, true)).toBe('Clear the breakpoints of 3 shapes')
  })

  it('says how many were cleared, and one as one', () => {
    expect(cleared(3)).toBe('Cleared 3 breakpoints.')
    expect(cleared(1)).toBe('Cleared the breakpoint.')
  })

  it('says how the cleared breakpoints come back: by the key of the command that cleared them, for one and for several, and with no key by the command’s name', () => {
    expect(clearedAll(3, '⌥⇧P')).toBe('Cleared 3 breakpoints. ⌥⇧P puts them back.')
    expect(clearedAll(1, '⌥⇧P')).toBe('Cleared the breakpoint. ⌥⇧P puts it back.')
    expect(clearedAll(2, 'Alt+Shift+P')).toBe('Cleared 2 breakpoints. Alt+Shift+P puts them back.')
    expect(clearedAll(3, undefined)).toBe(`Cleared 3 breakpoints. “${PUT_BACK_TITLE}” puts them back.`)
    expect(clearedAll(1, undefined)).toBe(`Cleared the breakpoint. “${PUT_BACK_TITLE}” puts it back.`)
  })

  it('says that they are back, and one as one', () => {
    expect(putBack(3)).toBe('3 breakpoints are back.')
    expect(putBack(1)).toBe('The breakpoint is back.')
  })

  it('calls the command that puts them back by what it does, finds it by words of bringing back and by none of taking away, and teaches no function key', () => {
    expect(PUT_BACK_TITLE).toBe('Put the cleared breakpoints back')
    const words = PUT_BACK_KEYWORDS.split(' ')
    expect(words).toEqual(expect.arrayContaining(['restore', 'undo', 'bring']))
    for (const taking of ['clear', 'remove', 'delete', 'reset', 'take', 'erase', 'discard', 'trash', 'forget', 'empty', 'unset', 'unlink', 'detach', 'unmark', 'every']) expect(words, taking).not.toContain(taking)
    for (const said of [PUT_BACK_TITLE, PUT_BACK_KEYWORDS, clearedAll(3, undefined), clearedAll(1, undefined), putBack(3), putBack(1)]) expect(said).not.toMatch(/\bF\d/)
  })

  it('calls the command that puts a run at the next breakpoint a jump, finds it by “leap” and by none of the three words its title says already, and teaches no function key', () => {
    expect(NEXT_TITLE).toBe('Jump to the next breakpoint')
    const words = NEXT_KEYWORDS.split(' ')
    expect(words).toContain('leap')
    for (const titled of ['jump', 'next', 'breakpoint']) expect(words, titled).not.toContain(titled)
    for (const said of [NEXT_TITLE, NEXT_KEYWORDS, NEXT_HINT]) expect(said).not.toMatch(/\bF\d/)
  })

  it('finds the command that puts them back by the thing’s own name too, as the clear was found: “all breakpoints”', () => {
    expect(PUT_BACK_KEYWORDS.split(' ')).toContain('all')
  })

  it('says of the one selected shape that a breakpoint is set, and of several on how many', () => {
    expect(setOn(1, 1)).toBe('breakpoint set')
    expect(setOn(3, 3)).toBe('3 breakpoints set')
    expect(setOn(1, 3)).toBe('1 breakpoint set')
  })

  it('refuses the one past the most by the number that is the most', () => {
    expect(tooMany(24)).toBe('24 breakpoints are the most. Clear one first.')
  })

  it('says what a breakpoint does in the words of the interface it is set in', () => {
    expect(breakpointHint(true)).toBe('The run pauses when work arrives here')
    expect(breakpointHint(false)).toBe('The data flow pauses when a packet arrives here')
  })

  it('says what a press will do where it will clear one, in both interfaces, and of this shape alone: both lines end with “here”', () => {
    expect(breakpointHint(true, true)).toBe('The run no longer pauses when work arrives here')
    expect(breakpointHint(false, true)).toBe('The data flow no longer pauses when a packet arrives here')
    for (const factory of [true, false]) for (const clears of [true, false]) expect(breakpointHint(factory, clears), `${factory} ${clears}`).toMatch(/ here$/)
  })

  it('says in Basic how the data flow gets to the next breakpoint: by the key that plays it, and with no key by what to do', () => {
    expect(inBasicPlay('P')).toBe('In Basic press P: the data flow pauses at the next breakpoint')
    expect(inBasicPlay(undefined)).toBe('In Basic play the data flow: it pauses at the next breakpoint')
  })
})

describe('what the jump to the next breakpoint says, by what the clock answers', () => {
  it('nothing where it landed on a stop ahead; that it started over, where the run was at its end; that no work arrives after this moment', () => {
    expect(JUMP_SAYS).toEqual({
      landed: null,
      startedOver: 'The run was at its end: the jump started over from the beginning.',
      noneAhead: 'No work arrives at a breakpoint after this moment.',
    })
  })

  it('each sentence is 120 letters at the most, ends as a sentence and names no key, no shape and no number', () => {
    for (const said of Object.values(JUMP_SAYS)) {
      if (said === null) continue
      expect(said.length).toBeLessThanOrEqual(120)
      expect(said).toMatch(/^[A-Z][^0-9]*\.$/)
      expect(said).not.toMatch(/\bF\d|Alt|Option|Ctrl|Cmd|Enter|Return/)
    }
  })
})

describe('the way back to a breakpoint that a run left', () => {
  it('is called by what it does, says under its title which stop and that nothing plays, in words that do not begin as the reason of a run at its stop begins, and names no key', () => {
    expect(BACK_TITLE).toBe('Back to the breakpoint')
    expect(BACK_HINT).toBe('The run returns to where a breakpoint last paused it, without playing')
    for (const said of [BACK_TITLE, BACK_KEYWORDS, BACK_HINT, ...Object.values(NO_WAY_BACK)]) expect(said).not.toMatch(/\bF\d|Alt|Option|Ctrl|Cmd|Enter|Return/)
  })

  it('says why there is nothing to go back to in one short sentence each, with no full stop: none yet, at the stop, its breakpoint cleared, and in a story with other steps what to do', () => {
    expect(NO_WAY_BACK).toEqual({
      none: 'The run has not stopped at a breakpoint',
      cleared: 'The breakpoint that the run stopped at is cleared',
      otherSteps: 'The steps changed since the stop: follow the piece of work, or stop following, as it was then',
      atIt: 'The run stands at the breakpoint',
    })
    for (const said of Object.values(NO_WAY_BACK)) expect(said).not.toMatch(/[.!?]$/)
  })
})

describe('a breakpoint that Basic’s data flow will not pause at', () => {
  it('says that no packet arrives at a shape of the open diagram', () => {
    expect(flowWillNotPause('Checkout', true)).toBe('A breakpoint on Checkout will not pause the data flow: no packet arrives there.')
  })

  it('says of a shape of another diagram that its diagram is not open', () => {
    expect(flowWillNotPause('Planner', false)).toBe('A breakpoint on Planner will not pause the data flow: it is in a diagram that is not open.')
  })
})

describe('the sentence of Basic’s data flow that stands at a breakpoint', () => {
  it('names the shape, and no packet: the flow keeps no record of which it was', () => {
    expect(flowStopSentence('Analytics')).toBe('Paused at Analytics: a packet arrived.')
  })

  it('names a shape on one line, and a shape with no name as one', () => {
    expect(shapeInSentence('Orders\n  database ')).toBe('Orders database')
    expect(shapeInSentence('  ')).toBe('a shape with no name')
  })
})
