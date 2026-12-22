import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { describeView, HELD_WHILE_PRESENTING, readViewState, RECORD_NEEDS_A_TAB, RECORD_NOT_SAID, RECORD_STATES, RECORD_VERBS, recordAnswered, recordSaid, refusedSaid, resolveUiActions, TO_ONE_PAGE, UI_ACTION_TYPES, UiActionError } from './view'

/**
 * Record of Basic from outside the page: the form of the action that starts and stops a take, plays it and
 * discards it, and what a page says of the take in its hand.
 */

const doc = createDocument('Test')

/** The sentence that an action is refused with; empty where it is passed on. */
function refusal(action: unknown): string {
  try {
    resolveUiActions(doc, [action])
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  return ''
}

describe('the action that records', () => {
  it('is the last of the action types, and the page answers it itself while a person presents', () => {
    expect(UI_ACTION_TYPES.at(-1)).toBe('record')
    expect(HELD_WHILE_PRESENTING).not.toContain('record')
    expect(TO_ONE_PAGE).not.toContain('record')
  })

  it('is passed on with one of its four words', () => {
    expect(RECORD_VERBS).toEqual(['start', 'stop', 'play', 'discard'])
    for (const word of RECORD_VERBS) expect(resolveUiActions(doc, [{ type: 'record', do: word }])).toEqual([{ type: 'record', do: word }])
  })

  it('refuses a form that is none, with the words that it takes', () => {
    const takes = '"do" must be one of "start", "stop", "play", "discard", not '
    expect(refusal({ type: 'record' })).toBe(`actions[0] (record): ${takes}nothing.`)
    expect(refusal({ type: 'record', do: 'save' })).toBe(`actions[0] (record): ${takes}"save".`)
    expect(refusal({ type: 'record', do: 7 })).toBe(`actions[0] (record): ${takes}7.`)
    expect(refusal({ type: 'record', do: 'start', pointer: true })).toContain('"pointer"')
    expect(refusal({ type: 'record', do: 'play', evenPresenting: true })).toContain('"evenPresenting"')
  })
})

describe('what a page says of its take', () => {
  it('is read with its state and its length in seconds, and left out where it is none', () => {
    expect(RECORD_STATES).toEqual(['ready', 'recording', 'held', 'playing', 'saving'])
    for (const state of RECORD_STATES) expect(readViewState({ record: { state, seconds: 4.2 } }).record).toEqual({ state, seconds: 4.2 })
    expect(readViewState({ record: { state: 'held' } }).record).toEqual({ state: 'held', seconds: 0 })
    expect(readViewState({ record: { state: 'held', seconds: -3 } }).record).toEqual({ state: 'held', seconds: 0 })
    expect(readViewState({ record: { state: 'held', seconds: 1e9 } }).record).toEqual({ state: 'held', seconds: 600 })
    expect(readViewState({ record: { state: 'held', seconds: 2.26 } }).record).toEqual({ state: 'held', seconds: 2.3 })
    for (const odd of [undefined, 'held', { seconds: 4 }, { state: 'kept', seconds: 4 }, ['held']]) expect(readViewState({ record: odd })).not.toHaveProperty('record')
  })

  it('is one sentence for each state', () => {
    expect(RECORD_STATES.map((state) => recordSaid({ state, seconds: 4.2 }))).toEqual([
      'Record is on: nothing is recorded and no take is held',
      'Recording, 4.2 s so far',
      'A take of 4.2 s is held',
      'The take of 4.2 s is playing',
      'The take of 4.2 s is being saved as a film',
    ])
  })

  it('stands in what is said of a page in Basic, and not where the page says none', () => {
    expect(describeView(readViewState({ record: { state: 'held', seconds: 3 } }))).toContain('Record: A take of 3 s is held')
    expect(describeView(readViewState({}))).not.toContain('Record:')
    expect(describeView(readViewState({ appMode: 'factory', record: { state: 'held', seconds: 3 } }))).not.toContain('Record:')
  })
})

describe('what a door answers for a record action', () => {
  it('is the sentence of the page, then the take as the page holds it, as data on a line of its own', () => {
    const view = readViewState({ record: { state: 'recording', seconds: 0 } })
    expect(recordAnswered({ did: ['Recording.'], view })).toBe('Recording.\nRecord: {"state":"recording","seconds":0}')
    expect(recordAnswered({ did: ['Discarded.'], view: readViewState({}) })).toBe('Discarded.')
  })

  it('is what every view command says where no page said what it did in time', () => {
    const note = 'No page said what it did within 4 s.'
    expect(recordAnswered({ did: null, note })).toBe(note)
  })

  it('a page that said neither a sentence nor a state is answered for with one sentence, never with nothing', () => {
    expect(recordAnswered({})).toBe(RECORD_NOT_SAID)
    expect(recordAnswered({ did: [] })).toBe(RECORD_NOT_SAID)
  })

  it('a sentence that every action of a list was refused with is said once', () => {
    expect(refusedSaid({ did: ['refused: Not now.', 'refused: Not now.', 'refused: Nor that.'] })).toBe('Not now. Nor that.')
  })

  it('names where Record works, for a door that finds no tab', () => {
    expect(RECORD_NEEDS_A_TAB).toBe('Record needs a tab that a person has open in the Basic interface.')
  })
})
