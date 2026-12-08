import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTypeahead, isTypingKey, typeaheadMatch } from './typeahead'

const labels = ['New diagram', 'Open…', 'Open an example…', null, 'Save', 'Rename…', null, 'Export…', 'Export as', 'Copy as image']

describe('typeaheadMatch', () => {
  it('jumps to the first entry starting with the letter', () => {
    expect(typeaheadMatch(labels, 's', -1)).toBe(4)
    expect(typeaheadMatch(labels, 'S', 0)).toBe(4)
    expect(typeaheadMatch(labels, 'c', 4)).toBe(9)
  })

  it('cycles through the matches when the same letter is typed again', () => {
    expect(typeaheadMatch(labels, 'e', 4)).toBe(7)
    expect(typeaheadMatch(labels, 'ee', 7)).toBe(8)
    expect(typeaheadMatch(labels, 'eee', 8)).toBe(7)
    expect(typeaheadMatch(labels, 'o', 1)).toBe(2)
    expect(typeaheadMatch(labels, 'oo', 2)).toBe(1)
  })

  it('narrows down with several different letters, keeping the current entry when it still matches', () => {
    expect(typeaheadMatch(labels, 'op', 1)).toBe(1)
    expect(typeaheadMatch(labels, 'open ', 1)).toBe(2)
    expect(typeaheadMatch(labels, 'export a', 7)).toBe(8)
  })

  it('skips separators and disabled entries, and reports no match', () => {
    expect(typeaheadMatch(['Alpha', null, 'Beta'], 'b', 0)).toBe(2)
    expect(typeaheadMatch(labels, 'z', 0)).toBe(-1)
    expect(typeaheadMatch(labels, '', 0)).toBe(-1)
    expect(typeaheadMatch([], 'a', -1)).toBe(-1)
    expect(typeaheadMatch([null, null], 'a', -1)).toBe(-1)
  })
})

describe('createTypeahead', () => {
  afterEach(() => vi.useRealTimers())

  it('collects letters and starts over after a pause', () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    const t = createTypeahead(600)
    expect(t.pending()).toBe(false)
    expect(t.push('e')).toBe('e')
    expect(t.pending()).toBe(true)
    vi.setSystemTime(10_300)
    expect(t.push('x')).toBe('ex')
    vi.setSystemTime(11_000)
    expect(t.pending()).toBe(false)
    expect(t.push('s')).toBe('s')
    t.reset()
    expect(t.pending()).toBe(false)
    expect(t.push('a')).toBe('a')
  })
})

describe('isTypingKey', () => {
  const key = (k: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) => ({
    key: k,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    ...mods,
  })

  it('is true for single characters only', () => {
    expect(isTypingKey(key('a'))).toBe(true)
    expect(isTypingKey(key('7'))).toBe(true)
    expect(isTypingKey(key('…'))).toBe(true)
    expect(isTypingKey(key(' '))).toBe(false)
    expect(isTypingKey(key('Enter'))).toBe(false)
    expect(isTypingKey(key('ArrowDown'))).toBe(false)
  })

  it('is false for chords', () => {
    expect(isTypingKey(key('z', { metaKey: true }))).toBe(false)
    expect(isTypingKey(key('z', { ctrlKey: true }))).toBe(false)
    expect(isTypingKey(key('z', { altKey: true }))).toBe(false)
  })
})
