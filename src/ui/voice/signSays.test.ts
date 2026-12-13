import { describe, expect, it } from 'vitest'
import { agentOf, headOf, heardOf, shortLineOf, underTrial } from './signSays'
import { voice } from './voice'
import { AGENT_WORKING, FAULT, GOES_ON_AFTER_LIST, heardSays, HOLDING, NO_PAUSE, PAUSED_BY_DIALOG, SAY_SEND_IT, SCRATCHED, SENT } from './words'

const OFF = voice.store.getState()
type Part = Partial<typeof OFF>
const on = (part: Part = {}): typeof OFF => ({ ...OFF, mic: 'on', ...part })
const heard = (words: string, struck = false): Part => ({ heard: { words, struck } })

describe('the head of the sign', () => {
  it.each<[string, Part, string, string]>([
    ['listens', {}, 'Listening', 'Listening'],
    ['writes the words down', { stretch: 'writing' }, 'Writing it down…', 'Listening'],
    ['listens while the agent works', { agentWorking: true }, 'Listening', 'Listening'],
    ['waits for the browser', { mic: 'opening' }, 'Waiting for your browser to allow the microphone', 'Waiting'],
    ['is paused', { mic: 'paused' }, 'Paused: press the microphone to go on', 'Paused'],
    ['is off after a fault', { mic: 'off', fault: 'failed', faultInSign: true }, 'The microphone is off', 'Mic off'],
  ])('says what the microphone does while it %s, whole and in the short sign’s one word', (_when, part, whole, brief) => {
    expect(headOf(on(part), false)).toEqual({ whole, brief })
  })

  it('says that the agent works, in the short sign’s one word, only where the sign of an agent at work is kept off the stage', () => {
    expect(headOf(on({ agentWorking: true }), true)).toEqual({ whole: 'Listening', brief: 'Working' })
    expect(headOf(on({ agentWorking: true }), false)).toEqual({ whole: 'Listening', brief: 'Listening' })
    expect(headOf(on(), true)).toEqual({ whole: 'Listening', brief: 'Listening' })
  })
})

describe('what the sign shows of what was heard', () => {
  it('shows the words that still come before those last heard, struck only when heard words were not taken', () => {
    expect(heardOf(on({ ...heard('add a gate', true), soFar: 'and a qu', holding: true }))).toEqual({ words: 'and a qu', struck: false, says: HOLDING })
    expect(heardOf(on(heard('add a gate', true)))).toEqual({ words: 'add a gate', struck: true, says: null })
    expect(heardOf(on())).toEqual({ words: undefined, struck: false, says: null })
  })

  it('speaks for the agent only where the chat is off the page: its one line once it has answered, and nothing while it works', () => {
    const answered = on({ spokenTurn: { working: false, line: 'Added Gate.' } })
    expect(agentOf(answered, true, false)).toBeNull()
    expect(agentOf(answered, false, false)).toBe('Added Gate.')
    expect(agentOf(on({ spokenTurn: { working: true, line: '' } }), false, false)).toBeNull()
  })

  it('says "Working" for the agent where the sign of an agent at work is kept off the stage, then its one line', () => {
    expect(agentOf(on({ spokenTurn: { working: true, line: '' } }), false, true)).toBe('Working')
    expect(agentOf(on({ spokenTurn: { working: true, line: '' } }), true, true)).toBeNull()
    expect(agentOf(on({ spokenTurn: { working: false, line: 'Added Gate.' } }), false, true)).toBe('Added Gate.')
  })
})

describe('the one line of the short sign', () => {
  const line = (part: Part, chatSeen = false) => shortLineOf(on(part), chatSeen)

  it('is empty before a word is said', () => {
    expect(line({})).toEqual({ words: null, struck: false, then: null })
  })

  it.each<[string, Part, string | null]>([
    ['is held for a breath', { ...heard('add a gate'), holding: true }, HOLDING],
    ['waits for "send it"', { ...heard('add a gate'), says: SAY_SEND_IT }, SAY_SEND_IT],
    ['waits for the agent', { ...heard('add a gate'), says: AGENT_WORKING }, AGENT_WORKING],
    ['was sent', { ...heard('add a gate'), sent: true }, SENT],
    ['was sent and the agent works', { ...heard('add a gate'), sent: true, agentWorking: true, spokenTurn: { working: true, line: '' } }, SENT],
    ['is heard in a room too loud for a pause', { ...heard('add a gate'), noPause: 'too-loud' }, NO_PAUSE['too-loud']],
    ['has just been heard', heard('add a gate'), null],
  ])('shows the last words heard and what becomes of them: a message that %s', (_when, part, then) => {
    expect(line(part)).toEqual({ words: 'add a gate', struck: false, then })
  })

  it('shows the words as they come, alone', () => {
    expect(line({ ...heard('add a gate'), sent: true, soFar: 'and a qu' })).toEqual({ words: 'and a qu', struck: false, then: null })
  })

  it('strikes words that were not taken', () => {
    expect(line({ ...heard('add a gate', true), says: 'A dialog is open: not sent.' })).toEqual({ words: 'add a gate', struck: true, then: 'A dialog is open: not sent.' })
  })

  it('says of one of the app’s own words what it did, in the sentence that names the word', () => {
    const says = heardSays('scratch that', SCRATCHED)
    expect(line({ ...heard('Scratch that.'), says })).toEqual({ words: null, struck: false, then: says })
  })

  it('gives the row to the agent’s one line once it has answered, where the chat is off the page', () => {
    const answered: Part = { ...heard('add a gate'), sent: true, spokenTurn: { working: false, line: 'Added Gate after Builder.' } }
    expect(line(answered)).toEqual({ words: null, struck: false, then: 'Added Gate after Builder.' })
    expect(line(answered, true)).toEqual({ words: 'add a gate', struck: false, then: SENT })
  })

  it('says why the microphone is off after a fault, and nothing while paused', () => {
    expect(shortLineOf({ ...OFF, fault: 'nothing-answers', faultInSign: true }, false).then).toBe(FAULT['nothing-answers'])
    expect(shortLineOf({ ...OFF, mic: 'paused' }, false).then).toBeNull()
  })
})

describe('the sign of a pause that a dialog began', () => {
  it('says why once: under the head of a pause in the whole sign, and on the short sign’s one line', () => {
    const paused = { ...OFF, mic: 'paused', says: PAUSED_BY_DIALOG } as const
    expect(PAUSED_BY_DIALOG).toBe('It paused: a dialog opened.')
    expect(headOf(paused, false)).toEqual({ whole: 'Paused: press the microphone to go on', brief: 'Paused' })
    expect(heardOf(paused)).toEqual({ words: undefined, struck: false, says: PAUSED_BY_DIALOG })
    expect(shortLineOf(paused, false)).toEqual({ words: null, struck: false, then: PAUSED_BY_DIALOG })
  })
})

describe('the sign while the list of commands holds a listening', () => {
  it('says a state that is true: "Paused" in the whole sign and the short one, with nothing that asks for a press, and once under it that it goes on', () => {
    const held = { ...OFF, mic: 'paused', says: GOES_ON_AFTER_LIST } as const
    expect(headOf(held, false)).toEqual({ whole: 'Paused', brief: 'Paused' })
    expect(heardOf(held)).toEqual({ words: undefined, struck: false, says: 'It goes on when the list closes.' })
    expect(shortLineOf(held, false)).toEqual({ words: null, struck: false, then: 'It goes on when the list closes.' })
  })
})

describe('the sign while "Try it" holds a track', () => {
  const PAUSED_SIGN = { ...OFF, mic: 'paused', says: PAUSED_BY_DIALOG } as const
  const FAULT_SIGN = { ...OFF, mic: 'off', fault: 'nothing-answers', faultInSign: true } as const

  it.each([
    ['a pause', PAUSED_SIGN],
    ['a fault', FAULT_SIGN],
  ])('says so in the head of the sign of %s, with the short sign’s word of listening, and nothing under the head says paused or off', (_of, state) => {
    expect(headOf(state, false, true)).toEqual({ whole: '“Try it” is listening', brief: 'Listening' })
    expect(heardOf(underTrial(state))).toEqual({ words: undefined, struck: false, says: null })
    expect(shortLineOf(underTrial(state), false)).toEqual({ words: null, struck: false, then: null })
    expect(underTrial(state).fault).toBeNull()
  })

  it('says again what it said once the trial’s track has closed', () => {
    expect(headOf(PAUSED_SIGN, false, false)).toEqual(headOf(PAUSED_SIGN, false))
    expect(headOf(PAUSED_SIGN, false)).toEqual({ whole: 'Paused: press the microphone to go on', brief: 'Paused' })
    expect(headOf(FAULT_SIGN, false, false)).toEqual({ whole: 'The microphone is off', brief: 'Mic off' })
  })
})
