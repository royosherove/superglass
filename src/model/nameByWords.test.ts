import { describe, expect, it } from 'vitest'
import { createNode } from './defaults'
import { nameByWords } from './nameByWords'
import { NOTE_TYPED_ON_ONE_LINE, NOTE_WORDS, stickyNote } from './testing/documentNote'
import { nameOf } from './unwrap'

describe('what a shape is called in a sentence, by its words', () => {
  it('is the words of a sticky note that is a small document, on one line, without its marks', () => {
    expect(nameByWords(stickyNote('l'))).toBe(NOTE_WORDS)
  })

  it('is the text as typed, on one line, of a plain note that holds the same marks', () => {
    expect(nameByWords(stickyNote('l', 'plain'))).toBe(NOTE_TYPED_ON_ONE_LINE)
  })

  it('is what every other shape is called: its text on one line, else the name of its kind', () => {
    const named = createNode({ layerId: 'l', concept: 'queue', label: 'Two\nlines' })
    const bare = createNode({ layerId: 'l', concept: 'queue', label: ' ' })
    expect([nameByWords(named), nameByWords(bare)]).toEqual([nameOf(named), nameOf(bare)])
    expect(nameByWords(named)).toBe('Two lines')
  })
})
