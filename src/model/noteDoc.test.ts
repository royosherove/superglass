import { describe, expect, it } from 'vitest'
import { loadedWith } from '../testing/imports'
import { isStickyNote, readsAsMarkdown } from './noteDoc'

describe('a sticky note', () => {
  it('is a note that is no shape of a pack: not a text, not a box, not a note that has a concept', () => {
    expect(isStickyNote({ kind: 'note' })).toBe(true)
    expect([isStickyNote({ kind: 'note', concept: 'pack-note' }), isStickyNote({ kind: 'text' }), isStickyNote({ kind: 'box' })]).toEqual([false, false, false])
  })
})

describe('a note that reads as Markdown', () => {
  it('is a sticky note that has the word', () => {
    expect(readsAsMarkdown({ kind: 'note', labelAs: 'markdown' })).toBe(true)
  })

  it('is not a sticky note without the word, whatever its text holds', () => {
    expect(readsAsMarkdown({ kind: 'note' })).toBe(false)
  })

  it('is no shape of a pack, no text and no box that has the word', () => {
    expect([
      readsAsMarkdown({ kind: 'note', concept: 'pack-note', labelAs: 'markdown' }),
      readsAsMarkdown({ kind: 'text', labelAs: 'markdown' }),
      readsAsMarkdown({ kind: 'box', labelAs: 'markdown' }),
    ]).toEqual([false, false, false])
  })
})

describe('the file that says what a note is', () => {
  it('brings no reader of marks along', () => {
    expect(loadedWith('src/model/noteDoc.ts').files).not.toContain('src/model/explanationMarks.ts')
  })
})
