import { describe, expect, it } from 'vitest'
import { BLOCK_BRANCHES, BLOCK_OPENS } from './sequenceRead'
import type { BlockHead } from './sequenceRead'
import { dividerSays, headSays, noteSays } from './sequenceCaptions'

describe('what a note, the head of a block and a divider of a sequence diagram say in its story', () => {
  it.each<[BlockHead, string, string]>([
    ['alt', 'Either:', 'If the oven is hot:'],
    ['opt', 'Optionally:', 'If the oven is hot:'],
    ['else', 'Else:', 'Else if the oven is hot:'],
    ['loop', 'Repeat:', 'Repeat, the oven is hot:'],
    ['par', 'At the same time:', 'At the same time, the oven is hot:'],
    ['and', 'And:', 'And, the oven is hot:'],
    ['critical', 'Critical:', 'Critical, the oven is hot:'],
    ['option', 'Option:', 'Option, the oven is hot:'],
    ['break', 'Break:', 'Break, the oven is hot:'],
    ['group', 'Group:', 'Group, the oven is hot:'],
  ])('says the head %s alone as "%s" and with its words as "%s"', (head, alone, withWords) => {
    expect([headSays(head, ''), headSays(head, 'the oven is hot')]).toEqual([alone, withWords])
  })

  it('has words for every head that opens a block or begins a branch of one', () => {
    for (const head of [...BLOCK_OPENS, ...BLOCK_BRANCHES]) expect(headSays(head, '')).toMatch(/^[A-Z][a-z ]+:$/)
  })

  it('says a head that is no head of the table by its own word, a name that every object answers to too', () => {
    const heads = ['constructor', 'toString', 'hasOwnProperty', '__proto__'] as unknown as BlockHead[]
    expect(heads.map((head) => headSays(head, 'the oven is hot'))).toEqual(['Constructor, the oven is hot:', 'ToString, the oven is hot:', 'HasOwnProperty, the oven is hot:', '__proto__, the oven is hot:'])
  })

  it('says a note by where it stands, so that it is told apart from a message of a shape to itself', () => {
    expect(noteSays(['Oven'], 'Still warm')).toBe('Note at Oven: Still warm')
    expect(noteSays(['Oven', 'Baker'], 'Still warm')).toBe('Note at Oven and Baker: Still warm')
    expect(noteSays(['Oven'], '')).toBe('Note at Oven')
    expect(noteSays([], 'Still warm')).toBe('Note: Still warm')
    expect(noteSays([], '')).toBe('Note')
  })

  it('says a divider by its title with no colon, and one without a title by its kind', () => {
    expect([dividerSays('The next morning'), dividerSays('')]).toEqual(['The next morning', 'Divider'])
  })
})
