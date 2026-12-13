import { describe, expect, it } from 'vitest'
import * as words from './shellSwitch'
import { FULL, FULL_UI, SIMPLE_UI } from './uiNames'

/*
 * The words of the switch between the classic UI and the simple one (UI-v2), to the letter: the one place they
 * are written. What the list of commands finds the two commands by keeps clear of the words it already leads
 * other rows with.
 */

/** Typed words the list of commands is pinned on, or on the way to one (../../commands/palette/firstRows.ts). */
const KEPT_OUT = ['interface', 'full', 'screen', 'window', 'drawing', 'this', 'here', 'back', 'round', 'status', 'zen', 'focus', 'distraction', 'hidden', 'toggle', 'leave', 'close', 'exit', 'basic']

/** The two words files as they are written, without their comments. */
const WRITTEN = Object.entries(import.meta.glob<string>(['./shellSwitch.ts', './leanLines.ts'], { query: '?raw', import: 'default', eager: true })).map(([file, text]) => [file, text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')] as const)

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
      TO_SIMPLE: 'Change to simple UI',
      TO_SIMPLE_SHORT: 'Simple UI',
      TO_SIMPLE_SAYS: 'The simple interface. The same corner brings you back.',
      TO_CLASSIC: 'Change to advanced UI',
      TO_CLASSIC_SHORT: 'Advanced UI',
      TO_CLASSIC_SAYS: 'This is the simple UI. A press goes back to the advanced UI.',
      USE_SIMPLE: 'Change to simple UI',
      USE_SIMPLE_HINT: 'Still being built',
      USE_SIMPLE_NAMES: ['Simple'],
      USE_SIMPLE_KEYWORDS: 'switch streamlined ui-v2 v2 lean',
      USE_CLASSIC: 'Change to advanced UI',
      USE_CLASSIC_HINT: 'Every bar and panel',
      USE_CLASSIC_NAMES: ['Advanced', 'Classic'],
      USE_CLASSIC_KEYWORDS: 'switch',
      IS_SIMPLE: 'This is the simple UI',
      IS_CLASSIC: 'This is the advanced UI',
      TUTORIAL_IS_CLASSIC: 'A tutorial runs in the advanced UI',
      NOW_SIMPLE: 'This is the simple UI.',
      NOW_CLASSIC: 'Back in the advanced UI. “Change to simple UI” is in the status bar.',
      SIMPLE_DID_NOT_LOAD: 'The simple UI could not be loaded. The advanced UI is still here. Reload the page to try again.',
      NOW_SIMPLE_AGAIN: 'This is the simple UI. “Change to advanced UI” is at the window’s foot.',
      WINDOW_IS_AS_SIMPLE_OPENS: 'The window is as the simple UI opens it. Your drawing was not changed.',
      nowSimple: [
        'This is the simple UI. Everything is still here: More, Menu, or ⌘K. “Change to advanced UI” is at the window’s foot.',
        'This is the simple UI. Everything is still here: More or Menu. “Change to advanced UI” is at the window’s foot.',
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

  it('spells the name of an interface in neither words file: every sentence that names one is made of the names in their one place', () => {
    // Nor the name that the first interface had.
    const named = new RegExp([FULL_UI, SIMPLE_UI, `${FULL} bars`, 'classic (ui|interface|bars)'].join('|'), 'i')
    expect(WRITTEN.map(([file]) => file)).toEqual(['./leanLines.ts', './shellSwitch.ts'])
    expect(WRITTEN.flatMap(([file, text]) => text.split('\n').filter((line) => named.test(line)).map((line) => `${file}: ${line.trim()}`))).toEqual([])
  })

  it('calls the first interface the advanced UI: no sentence of the switch says classic, and the word stays only as a name that the list of commands still finds the way back by', () => {
    expect(sentences.filter(([name, said]) => name !== 'USE_CLASSIC_NAMES' && /classic/i.test(said)).map(([name]) => name)).toEqual([])
    expect(words.USE_CLASSIC_NAMES).toEqual(['Advanced', 'Classic'])
  })

  it('puts on the button the title of the command that it runs, and for a bar short of room the name of the interface a press goes to, which are the last words of that title', () => {
    expect([words.TO_SIMPLE, words.TO_CLASSIC]).toEqual([words.USE_SIMPLE, words.USE_CLASSIC])
    const endsIn = (title: string, short: string): boolean => title.toLowerCase().endsWith(` ${short.toLowerCase()}`)
    expect([endsIn(words.USE_SIMPLE, words.TO_SIMPLE_SHORT), endsIn(words.USE_CLASSIC, words.TO_CLASSIC_SHORT)]).toEqual([true, true])
  })

  it('says what is said at the first switch to the simple UI in 120 letters at the most, with the key of the list written out', () => {
    expect(words.nowSimple('Ctrl+K').length).toBeLessThanOrEqual(120)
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

  it('keeps the other interface’s word out of each second line: “advanced” and “classic” never find the command that leaves it', () => {
    for (const word of ['advanced', 'classic']) expect(wordsOf(words.USE_SIMPLE_HINT)).not.toContain(word)
    expect(wordsOf(words.USE_CLASSIC_HINT)).not.toContain('simple')
  })
})
