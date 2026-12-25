import { describe, expect, it } from 'vitest'
import { askedByPerson } from './turnOfPerson'

describe('whether the person asked for the answer of a turn on this page', () => {
  it.each<[string, string, string[], boolean]>([
    ['a message that the person typed', 'Add a gate after the builder.', [], true],
    ['a stretch that the app wrote and words of the person', 'Explain this drawing. Keep it short.', ['Explain this drawing.'], true],
    ['a stretch that the app wrote, alone', 'Explain this drawing.', ['Explain this drawing.'], false],
    ['two stretches that the app wrote', 'Explain this drawing. Then tidy it.', ['Explain this drawing.', 'Then tidy it.'], false],
    ['a turn that is only followed: its message is empty', '', [], false],
    ['an address alone', 'https://example.com/a', [], false],
    ['marks alone', '?!', [], false],
  ])('%s', (_name, message, suggested, asked) => {
    expect(askedByPerson({ message, suggested })).toBe(asked)
  })

  it('is not said of a turn that came back from the server: its stretches are known no more', () => {
    expect(askedByPerson({ message: 'Add a gate after the builder.' })).toBe(false)
  })
})
