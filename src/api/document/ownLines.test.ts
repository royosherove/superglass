import { describe, expect, it } from 'vitest'
import { ownLines } from './ownLines'

describe('the app\'s own lines as blocks of the document', () => {
  it('makes a paragraph of a line and passes over an empty one', () => {
    expect(ownLines(['Keeps up.', '', 'Done: 11 of 13'], 4)).toEqual([
      { block: 'words', words: 'Keeps up.' },
      { block: 'words', words: 'Done: 11 of 13' },
    ])
  })

  it('makes one list of the lines that begin with a dash', () => {
    expect(ownLines(['Worth a look:', '- one', '- two'], 4)).toEqual([
      { block: 'words', words: 'Worth a look:' },
      { block: 'list', items: ['one', 'two'] },
    ])
  })

  it('makes a numbered list of numbered lines, the opening words without their marks', () => {
    expect(ownLines(['1. **A ticket** goes to an agent.', '2. **CI.** It runs *twice*.'], 4)).toEqual([{ block: 'list', items: ['A ticket goes to an agent.', 'CI. It runs *twice*.'], ordered: true }])
  })

  it('keeps a dashed list and a numbered list apart', () => {
    expect(ownLines(['- one', '1. first'], 4)).toEqual([
      { block: 'list', items: ['one'] },
      { block: 'list', items: ['first'], ordered: true },
    ])
  })

  it('sets a heading at the level it was asked for', () => {
    expect(ownLines(['# One pull request'], 4)).toEqual([{ block: 'heading', level: 4, words: 'One pull request' }])
  })
})
