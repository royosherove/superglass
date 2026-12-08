import { describe, expect, it } from 'vitest'
import { agentOf, headOf, heardOf, shortLineOf } from './signSays'
import { voice } from './voice'
import { AGENT_WORKING, FAULT, heardSays, HOLDING, NO_PAUSE, SAY_SEND_IT, SCRATCHED, SENT } from './words'

const OFF = voice.store.getState()
type Part = Partial<typeof OFF>
const on = (part: Part = {}): typeof OFF => ({ ...OFF, mic: 'on', ...part })
const heard = (words: string, struck = false): Part => ({ heard: { words, struck } })

describe('the head of the sign', () => {
  it.each<[string, Part, string, string]>([
    ['listens', {}, 'Listening', 'Listening'],
    ['writes the words down', { stretch: 'writing' }, 'Writing it down…', 'Listening'],
    ['listens while the agent works', { agentWorking: true }, 'Listening', 'Working'],
    ['waits for the browser', { mic: 'opening' }, 'Waiting for your browser to allow the microphone', 'Waiting'],
    ['is paused', { mic: 'paused' }, 'Paused: press the microphone to go on', 'Paused'],
    ['is off after a fault', { mic: 'off', fault: 'failed', faultInSign: true }, 'The microphone is off', 'Mic off'],
  ])('says what the microphone does while it %s, whole and in the short sign’s one word', (_when, part, whole, brief) => {
    expect(headOf(on(part))).toEqual({ whole, brief })
  })
})

describe('what the sign shows of what was heard', () => {
  it('shows the words that still come before those last heard, struck only when heard words were not taken', () => {
    expect(heardOf(on({ ...heard('add a gate', true), soFar: 'and a qu', holding: true }))).toEqual({ words: 'and a qu', struck: false, says: HOLDING })
    expect(heardOf(on(heard('add a gate', true)))).toEqual({ words: 'add a gate', struck: true, says: null })
    expect(heardOf(on())).toEqual({ words: undefined, struck: false, says: null })
  })

  it('speaks for the agent only where the chat is off the page: "Working", then its one line', () => {
    const answered = on({ spokenTurn: { working: false, line: 'Added Gate.' } })
    expect(agentOf(answered, true)).toBeNull()
    expect(agentOf(answered, false)).toBe('Added Gate.')
    expect(agentOf(on({ spokenTurn: { working: true, line: '' } }), false)).toBe('Working')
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
