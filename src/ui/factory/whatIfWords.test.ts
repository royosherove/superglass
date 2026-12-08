import { describe, expect, it } from 'vitest'
import { KEEP_WHAT_IF_ROW, WITHOUT_WHAT_IF_TITLE, WRITE_WHAT_IF_DOES, WRITE_WHAT_IF_FOUND_BY, WRITE_WHAT_IF_ROW, WRITE_WHAT_IF_TITLE } from './whatIfWords'

/*
 * The words for writing a what-if into the drawing, to the letter: the one test that holds them. Every other
 * test reads them from the file, so a change of the name is a change of that file and of this test alone.
 */
describe('the words for writing a what-if into the drawing', () => {
  it('names both commands by what they do, with the verb the command line and the chat say', () => {
    expect(WRITE_WHAT_IF_TITLE).toBe('Write the what-if into the drawing')
  })

  it('has a short form for the row of a what-if’s own menu, where the row names the what-if', () => {
    expect(WRITE_WHAT_IF_ROW).toBe('Write into the drawing')
  })

  it('says in one sentence what happens to the drawing and to the what-if, and that Undo takes it back', () => {
    expect(WRITE_WHAT_IF_DOES).toBe('The shapes and connectors take its changes, and the what-if is removed. Undo takes it back.')
  })

  it('leads the keywords with the other verbs for the act: the old title is a row of the table of old titles', () => {
    expect(WRITE_WHAT_IF_FOUND_BY).toBe('adopt apply')
  })
})

describe('the words for keeping a what-if’s changes in the scenario', () => {
  it('has a short form for the row of a what-if’s own menu in both views’ tabs, where the row names the what-if', () => {
    expect(KEEP_WHAT_IF_ROW).toBe('Keep its changes in this scenario')
  })
})

describe('the words for showing the scenario with no what-if', () => {
  it('names both views’ command by the act: the state it leaves is called “No what-if”, the command is not', () => {
    expect(WITHOUT_WHAT_IF_TITLE).toBe('Show the scenario without a what-if')
  })
})
