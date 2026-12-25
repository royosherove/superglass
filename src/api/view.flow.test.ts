import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { describeView, DID, HELD_PRESENTING, HELD_WHILE_PRESENTING, LONGEST_DID, LONGEST_FLOW_NAME, MAX_FLOW_ONLY, MAX_UI_ACTIONS, readDid, readViewState, refusedBecause, refusedSaid, resolveUiActions, toldBack, UI_ACTION_TYPES, UiActionError } from './view'

/**
 * The data flow of Basic from outside the page: the form of the action that plays it and shows some of its
 * sources alone, the word by which a page's refusal is told from a thing done, and what a page says of its flow.
 */

/** The marks that nobody sees and a terminal may obey, as ranges of their numbers. */
const UNSEEN = [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069]]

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

describe('the action that plays the data flow and shows sources alone', () => {
  it('is one of the action types, and is obeyed while a person presents', () => {
    expect(UI_ACTION_TYPES).toContain('flow')
    expect(HELD_WHILE_PRESENTING).not.toContain('flow')
  })

  it('is passed on with its verb and its names as they were written, each alone too', () => {
    const whole = { type: 'flow', do: 'play', only: ['Rider [Person]', ' n2 '] }
    expect(resolveUiActions(doc, [whole])).toEqual([whole])
    expect(resolveUiActions(doc, [{ type: 'flow', do: 'pause' }])).toEqual([{ type: 'flow', do: 'pause' }])
    expect(resolveUiActions(doc, [{ type: 'flow', only: [] }])).toEqual([{ type: 'flow', only: [] }])
    expect(resolveUiActions(doc, [{ type: 'flow', do: 'stop', only: [] }])).toEqual([{ type: 'flow', do: 'stop', only: [] }])
  })

  it('refuses a form that is none, each with what would have been accepted', () => {
    expect(refusal({ type: 'flow', speed: 2 })).toBe('actions[0] (flow): unknown field "speed". Fields here: "do", "only".')
    expect(refusal({ type: 'flow' })).toBe('actions[0] (flow): give at least one of "do" ("play", "pause", "stop" or "burst") and "only" (the shapes whose data to show alone; an empty list shows every colour).')
    expect(refusal({ type: 'flow', do: 'restart' })).toBe('actions[0] (flow): "do" must be one of "play", "pause", "stop", "burst", not "restart".')
    expect(refusal({ type: 'flow', only: 'Rider' })).toBe(
      'actions[0] (flow): "only" must be a list of shapes, each named by its label in the colour legend of the data flow or by its id, not "Rider". An empty list shows every colour.',
    )
    expect(refusal({ type: 'flow', only: { 0: 'Rider' } })).toContain('not an object. An empty list')
    expect(refusal({ type: 'flow', only: ['Rider', 3] })).toBe('actions[0] (flow): "only[1]" must be the label of a shape in the colour legend of the data flow, or its id, not 3.')
    expect(refusal({ type: 'flow', only: ['  '] })).toContain('"only[0]" must be the label of a shape')
    expect(refusal({ type: 'flow', only: [['Rider']] })).toContain('not a list.')
    expect(refusal({ type: 'flow', only: Array.from({ length: MAX_FLOW_ONLY + 1 }, () => 'Rider') })).toBe('actions[0] (flow): "only" names 51 shapes: one action may name 50.')
    expect(refusal({ type: 'flow', do: 'stop', only: ['Rider'] })).toBe('actions[0] (flow): "stop" shows every colour again: send "only" empty or leave it out.')
  })

  it('takes a name as long as a name may be, and refuses a longer one with the bound and its place in the list', () => {
    const longest = 'x'.repeat(LONGEST_FLOW_NAME)
    expect(longest).toHaveLength(200)
    expect(resolveUiActions(doc, [{ type: 'flow', only: ['Rider', longest] }])).toEqual([{ type: 'flow', only: ['Rider', longest] }])
    expect(refusal({ type: 'flow', only: ['Rider', `${longest}x`] })).toBe('actions[0] (flow): "only[1]" is 201 characters long: a name may be 200 at the most.')
    expect(refusal({ type: 'flow', do: 'play', only: ['y'.repeat(1_000_000)] })).toBe('actions[0] (flow): "only[0]" is 1000000 characters long: a name may be 200 at the most.')
  })

  it('says a verb that is none short, on one line, with the marks that nobody sees written out', () => {
    // A turn of the line's direction (U+202E) and a mark that a terminal obeys (U+001B), each by its number.
    const said = refusal({ type: 'flow', do: `pl${String.fromCharCode(0x202e)}ay${String.fromCharCode(0x1b)}[2J${'y'.repeat(10_000)}` })
    expect(said).toContain('not "pl\\u202eay\\u001b[2Jyyy')
    expect([...said].filter((mark) => UNSEEN.some(([from, to]) => mark.charCodeAt(0) >= from && mark.charCodeAt(0) <= to))).toEqual([])
    expect(said.length).toBeLessThan(400)
  })
})

describe('a refusal of a page', () => {
  it('is told from a thing done by one word, and its sentences are read back from what the page did', () => {
    expect(DID.refused).toBe('refused')
    expect(refusedBecause('"Rider" is no line.')).toBe('refused: "Rider" is no line.')
    expect(refusedSaid({ did: ['done', 'refused: A is no line.', 'refused: B is no line.'] })).toBe('A is no line. B is no line.')
    expect(refusedSaid({ did: ['done', 'nothing to do', 'held back'] })).toBeNull()
    expect(refusedSaid({ did: null })).toBeNull()
    expect(toldBack({ did: ['refused: A is no line.'] })).toBe('What became of it: refused: A is no line.')
    // A sentence that ends in a question is left as it ends; one that has no end is given one.
    expect(toldBack({ did: ['done', 'refused: A is no line. Did you mean "B"?'] })).toBe('What became of it: done; refused: A is no line. Did you mean "B"?')
    expect(toldBack({ did: ['done', 'held back'] })).toBe('What became of it: done; held back.')
  })
})

describe('the word of a page for each action, as it is passed on', () => {
  /** The marks, each by its number: what a terminal obeys, what breaks a line, what turns it and what nobody sees. */
  const mark = (...numbers: number[]): string => String.fromCharCode(...numbers)

  it('keeps the words of the app as they are', () => {
    const honest = [
      DID.done,
      DID.nothing,
      DID.waited,
      HELD_PRESENTING,
      `${DID.busy}. The person's hand was busy (dragging): nothing was changed. Try again.`,
      'dropped: that diagram cannot be shown here',
      'done; left out: "Archive" has no shapes',
      'refused: "Rider" is not there. Did you mean "Rider [Person]" or "Pay\\u202ements…"?',
      'done (waited behind an earlier request)',
    ]
    expect(readDid(honest)).toEqual(honest)
  })

  it('keeps the texts alone, fifty at the most, and none that is empty', () => {
    expect(readDid(['done', 3, null, '', ' \n ', { did: 'done' }, ['done'], 'nothing to do'])).toEqual(['done', 'nothing to do'])
    expect(readDid(Array.from({ length: 5000 }, () => 'done'))).toHaveLength(MAX_UI_ACTIONS)
    for (const none of [undefined, null, 'done', { 0: 'done' }, 7]) expect(readDid(none)).toEqual([])
  })

  it('makes each word one line and writes out every mark that a terminal or a reader obeys or that nobody sees', () => {
    const word = `refused: one${mark(0x0d, 0x0a)}two${mark(0x0a, 0x0a)}three${mark(0x2028)}four${mark(0x2029)}five${mark(0x85)}six${mark(0x09)}seven${mark(0x0b, 0x0c)}eight`
    expect(readDid([word])).toEqual(['refused: one two three four five six seven eight'])
    const marks = `a${mark(0x1b)}[2Jb${mark(0x07)}c${mark(0x9b)}31md${mark(0x00)}e${mark(0x202e)}f${mark(0x2066)}g${mark(0x200b)}h${mark(0xfeff)}i${mark(0xad)}j${mark(0x7f)}k${mark(0xd83d)}l`
    expect(readDid([`dropped: the hand was busy. ${marks}`, `done; left out: ${marks}`, marks])).toEqual([
      'dropped: the hand was busy. a\\u001b[2Jb\\u0007c\\u009b31md\\u0000e\\u202ef\\u2066g\\u200bh\\ufeffi\\u00adj\\u007fk\\ud83dl',
      'done; left out: a\\u001b[2Jb\\u0007c\\u009b31md\\u0000e\\u202ef\\u2066g\\u200bh\\ufeffi\\u00adj\\u007fk\\ud83dl',
      'a\\u001b[2Jb\\u0007c\\u009b31md\\u0000e\\u202ef\\u2066g\\u200bh\\ufeffi\\u00adj\\u007fk\\ud83dl',
    ])
  })

  it('cuts a word at 8,000 units with the mark of a cut, and leaves a shorter one whole', () => {
    expect(LONGEST_DID).toBe(8000)
    const whole = `refused: ${'x'.repeat(LONGEST_DID - 9)}`
    expect(readDid([whole])).toEqual([whole])
    const [cut] = readDid([`refused: ${'x'.repeat(1_000_000)}`])
    expect(cut).toBe(`refused: ${'x'.repeat(LONGEST_DID - 9)}…`)
    // Marks written out count as they are said: six units each.
    const [marks] = readDid([mark(0x1b).repeat(5000)])
    expect(marks).toBe(`${'\\u001b'.repeat(1333)}…`)
    expect(marks.length).toBeLessThanOrEqual(LONGEST_DID + 1)
    // A mark of two halves that stands at the cut is not said by its first half.
    const [halved] = readDid([`${'x'.repeat(LONGEST_DID - 1)}${String.fromCodePoint(0x1f600)}more`])
    expect(halved).toBe(`${'x'.repeat(LONGEST_DID - 1)}…`)
    // A flag written in several signs that stands at the cut is not said by a part of it.
    const [flagged] = readDid([`${'x'.repeat(LONGEST_DID - 3)}${String.fromCodePoint(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)}more`])
    expect(flagged).toBe(`${'x'.repeat(LONGEST_DID - 3)}…`)
  })

  it('gives a refusal and a drop that say nothing more one sentence of the app', () => {
    expect(readDid(['refused', 'refused:', 'refused: ', `refused:${mark(0x0a)}`, 'done'])).toEqual([...Array.from({ length: 4 }, () => 'refused: The page gave no reason.'), 'done'])
    expect(refusedSaid({ did: readDid(['refused: ']) })).toBe('The page gave no reason.')
    expect(readDid(['dropped: the hand was busy', 'dropped: the hand was busy. '])).toEqual(Array.from({ length: 2 }, () => "dropped: the hand was busy. The person's hand was busy: nothing was changed. Try again."))
  })
})

describe('what a page in Basic says of its data flow', () => {
  it('is read as the page said it, and left out where the page says none or a state that is none', () => {
    expect(readViewState({ flow: { state: 'paused', only: ['Rider [Person]'] } }).flow).toEqual({ state: 'paused', only: ['Rider [Person]'] })
    expect(readViewState({ flow: { state: 'stopped' } }).flow).toEqual({ state: 'stopped', only: [] })
    for (const odd of [undefined, 'playing', { state: 'fast', only: [] }, { only: ['Rider'] }, ['playing']]) expect(readViewState({ flow: odd })).not.toHaveProperty('flow')
  })

  it('keeps of the names the texts alone, each on one line and cut to a length, and the list cut to its bound', () => {
    const only = ['Rider\n [Person]', 3, null, '', 'x'.repeat(500), ...Array.from({ length: 5000 }, (_, i) => `n${i}`)]
    const read = readViewState({ flow: { state: 'playing', only } }).flow
    expect(read?.only.slice(0, 3)).toEqual(['Rider [Person]', 'x'.repeat(120), 'n0'])
    expect(read?.only).toHaveLength(MAX_FLOW_ONLY)
    expect(readViewState({ flow: { state: 'playing', only: 'Rider' } }).flow).toEqual({ state: 'playing', only: [] })
  })

  it('is said in one line in Basic: playing, paused or stopped, and the shapes whose data is shown alone', () => {
    const said = (flow: unknown): string | undefined =>
      describeView(readViewState({ flow }))
        .split('\n')
        .find((one) => one.startsWith('Data flow'))
    expect(said({ state: 'playing', only: [] })).toBe('Data flow: playing')
    expect(said({ state: 'paused', only: [] })).toBe('Data flow: paused')
    expect(said({ state: 'stopped', only: [] })).toBe('Data flow: stopped')
    expect(said({ state: 'paused', only: ['Rider [Person]', 'Mechanic [Person]'] })).toBe('Data flow: paused, showing only the data from "Rider [Person]", "Mechanic [Person]"')
    expect(said({ state: 'playing', only: Array.from({ length: 14 }, (_, i) => `S${i}`) })).toMatch(/"S11" and 2 more$/)
    // A name of a tab with marks that nobody sees, by their numbers: written out.
    expect(said({ state: 'playing', only: [`Pay${String.fromCharCode(0x202e)}ments${String.fromCharCode(0x9b)}2J`] })).toBe('Data flow: playing, showing only the data from "Pay\\u202ements\\u009b2J"')
  })

  it('is said in no line where the page says nothing of it, and in AI factory', () => {
    expect(describeView(readViewState({}))).not.toContain('Data flow')
    expect(describeView(readViewState({ appMode: 'factory', flow: { state: 'playing', only: [] } }))).not.toContain('Data flow')
  })
})
