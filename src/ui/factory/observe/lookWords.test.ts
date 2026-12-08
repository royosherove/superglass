import { describe, expect, it } from 'vitest'
import { LOOK_ORDER } from '../../../factory/observe'
import { HIGHLIGHT_NEXT, highlighting, LOOK_NARROWS, LOOK_SHOWS_ALL, lookName, lookTitle, NOTHING_HIGHLIGHTED, STOP_HIGHLIGHTING } from './lookWords'

/*
 * The words of Observe's looks, to the letter: the one test that holds them. Every other test reads them from
 * the file (./commands.test.ts holds that each command says them), so a change of a word is a change of that
 * file and of this test alone; src/commands/oldTitles.test.ts turns red when a second test spells a title.
 */
describe('the words of Observe’s looks', () => {
  it('titles the five commands by what they do on the stage', () => {
    expect([HIGHLIGHT_NEXT, ...LOOK_ORDER.map(lookTitle)]).toEqual([
      'Highlight the next thing',
      'Stop highlighting',
      'Highlight memory and context',
      'Highlight people',
      'Highlight what leaves a record',
      'Highlight hand-offs between teams',
    ])
    expect(lookTitle('all')).toBe(STOP_HIGHLIGHTING)
  })

  it('names what is highlighted in the menu, “Nothing” with no look in force, and on the two buttons', () => {
    expect(LOOK_ORDER.map(lookName)).toEqual(['Nothing', 'Memory and context', 'People', 'What leaves a record', 'Hand-offs between teams'])
    expect(highlighting(lookName('all').toLowerCase())).toBe('Highlight: nothing')
    expect(highlighting(lookName('people'))).toBe('Highlight: People')
  })

  it('says in one sentence that a look also narrows the list under the drawing', () => {
    expect(LOOK_NARROWS).toBe('The list under the drawing then shows only those')
  })

  it('says why the way back is greyed', () => {
    expect(NOTHING_HIGHLIGHTED).toBe('Nothing is highlighted')
  })

  it('says of the way back that the list shows everything again', () => {
    expect(LOOK_SHOWS_ALL).toBe('The list under the drawing shows everything again')
  })
})
