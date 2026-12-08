import { describe, expect, it } from 'vitest'
import * as words from './shellSwitch'

/*
 * The words of the switch between the classic UI and the simple one (UI-v2), to the letter: the one place they
 * are written. What the list of commands finds the two commands by keeps clear of the words it already leads
 * other rows with.
 */

/** Typed words the list of commands is pinned on, or on the way to one (../../commands/palette/firstRows.ts). */
const KEPT_OUT = ['interface', 'full', 'screen', 'window', 'drawing', 'this', 'here', 'back', 'round', 'status', 'zen', 'focus', 'distraction', 'hidden', 'toggle', 'leave', 'close', 'exit', 'basic']

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
/** The sentence Observe hands in as its own (src/ui/factory/observe/index.ts). */
const OBSERVE_SAYS = 'Click a piece of work to follow it, a shape to see what happened there.'
/** Every form of the sentences that are made of a key as the page prints it; the keys here are a Mac's. */
const MADE = {
  nowSimple: [words.nowSimple('⌘K'), words.nowSimple(undefined)],
  observeSaysInSimple: [
    words.observeSaysInSimple(OBSERVE_SAYS, { shown: false, key: '⇧J' }, { shown: false, key: 'Y' }),
    words.observeSaysInSimple(OBSERVE_SAYS, { shown: true, key: '⇧J' }, { shown: false, key: 'Y' }),
    words.observeSaysInSimple(OBSERVE_SAYS, { shown: false, key: '⇧J' }, { shown: true, key: 'Y' }),
    words.observeSaysInSimple(OBSERVE_SAYS, { shown: true, key: '⇧J' }, { shown: true, key: 'Y' }),
    words.observeSaysInSimple(OBSERVE_SAYS, { shown: false }, { shown: false }),
  ],
}
const sentences = Object.entries({ ...words, ...MADE }).flatMap(([name, said]) => (typeof said === 'string' ? [[name, said] as const] : said.map((one) => [name, one] as const)))

describe('the words of the switch between the two interfaces', () => {
  it('says each to the letter', () => {
    expect({ ...words, ...MADE }).toEqual({
      TO_SIMPLE: 'Simple UI',
      TO_SIMPLE_SAYS: 'The simple interface. The same corner brings you back.',
      TO_CLASSIC: 'Classic UI',
      TO_CLASSIC_SAYS: 'This is the simple UI. A press goes back to the classic UI.',
      USE_SIMPLE: 'Use the simple UI',
      USE_SIMPLE_HINT: 'Still being built',
      USE_SIMPLE_NAMES: ['Simple'],
      USE_SIMPLE_KEYWORDS: 'switch streamlined ui-v2 v2 lean',
      USE_CLASSIC: 'Use the classic UI',
      USE_CLASSIC_HINT: 'Every bar and panel',
      USE_CLASSIC_NAMES: ['Classic'],
      USE_CLASSIC_KEYWORDS: 'switch',
      IS_SIMPLE: 'This is the simple UI',
      IS_CLASSIC: 'This is the classic UI',
      TUTORIAL_IS_CLASSIC: 'A tutorial runs in the classic UI',
      NOW_SIMPLE: 'This is the simple UI.',
      NOW_CLASSIC: 'Back in the classic UI. “Simple UI” in the status bar goes to the simple UI.',
      SIMPLE_DID_NOT_LOAD: 'The simple UI could not be loaded. The classic UI is still here. Reload the page to try again.',
      NOW_SIMPLE_AGAIN: 'This is the simple UI. “Classic UI” at the foot of the window goes back.',
      WINDOW_IS_AS_SIMPLE_OPENS: 'The window is as the simple UI opens it. Your drawing was not changed.',
      nowSimple: [
        'This is the simple UI. Everything is still here: More, Menu, or ⌘K. “Classic UI” at the foot of the window goes back.',
        'This is the simple UI. Everything is still here: More or Menu. “Classic UI” at the foot of the window goes back.',
      ],
      observeSaysInSimple: [
        'Click a piece of work to follow it. ⇧J shows what happened at a shape. Y shows the record.',
        'Click a piece of work to follow it, a shape to see what happened there. Y shows the record.',
        'Click a piece of work to follow it. ⇧J shows what happened at a shape.',
        'Click a piece of work to follow it, a shape to see what happened there.',
        'Click a piece of work to follow it.',
      ],
    })
  })

  it('begins what is said at the switch to the simple UI with its first sentence, whatever keys it names', () => {
    for (const said of MADE.nowSimple) expect(said.startsWith(`${words.NOW_SIMPLE} `), said).toBe(true)
    // What is said from the second switch of a page on is the first and the last sentence of every form of it.
    const [first, last] = [words.NOW_SIMPLE, words.NOW_SIMPLE_AGAIN.slice(words.NOW_SIMPLE.length)]
    for (const said of MADE.nowSimple) expect([said.startsWith(first), said.endsWith(last)], said).toEqual([true, true])
  })

  it('has no middle dot, no arrow, no “palette”, no “today” and no function key in any of them', () => {
    for (const [name, said] of sentences) {
      expect(said, name).not.toMatch(/[·→←↔⇒]|->|palette|today|\bF\d{1,2}\b/i)
    }
  })

  it('ends a reason why a command cannot run without a stop', () => {
    for (const reason of [words.IS_SIMPLE, words.IS_CLASSIC, words.TUTORIAL_IS_CLASSIC]) expect(reason).not.toMatch(/[.!]$/)
  })

  it('keeps the list’s pinned words out of the titles, the names, the keywords and the second lines', () => {
    const found = [words.USE_SIMPLE, words.USE_SIMPLE_HINT, ...words.USE_SIMPLE_NAMES, words.USE_SIMPLE_KEYWORDS, words.USE_CLASSIC, words.USE_CLASSIC_HINT, ...words.USE_CLASSIC_NAMES, words.USE_CLASSIC_KEYWORDS]
    for (const by of found) expect(wordsOf(by).filter((word) => KEPT_OUT.includes(word)), by).toEqual([])
  })

  it('keeps the other interface’s word out of each second line: “classic” never finds the command that leaves it', () => {
    expect(wordsOf(words.USE_SIMPLE_HINT)).not.toContain('classic')
    expect(wordsOf(words.USE_CLASSIC_HINT)).not.toContain('simple')
  })
})
