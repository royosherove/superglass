import { describe, expect, it } from 'vitest'
import { messageLife } from './uiStore'

describe('how long a message stays, by its length', () => {
  const words = (length: number): string => 'x'.repeat(length)

  it('is 3.2 s up to 60 characters', () => {
    expect(messageLife('')).toBe(3200)
    expect(messageLife('Layer 2: new shapes go here')).toBe(3200)
    expect(messageLife(words(60))).toBe(3200)
  })

  it('is 50 ms more for every character beyond, by the words without the space round them', () => {
    expect(messageLife(words(61))).toBe(3250)
    expect(messageLife(words(100))).toBe(5200)
    expect(messageLife(`  ${words(100)}  `)).toBe(5200)
  })

  it('is 12 s at the most', () => {
    expect(messageLife(words(236))).toBe(12000)
    expect(messageLife(words(2000))).toBe(12000)
    expect(messageLife(words(2000), 'error')).toBe(12000)
  })

  it('is 12 s for one that offers a command, however short it is', () => {
    expect(messageLife('Made a Sankey from 8 rows.', 'info', true)).toBe(12000)
    expect(messageLife('Made a Sankey from 8 rows.', 'success', true)).toBe(12000)
    expect(messageLife(words(2000), 'info', true)).toBe(12000)
    expect(messageLife('Made a Sankey from 8 rows.')).toBe(3200)
  })

  it('is 6 s at the least for an error, and as long as any other message beyond that', () => {
    expect(messageLife('It failed', 'error')).toBe(6000)
    expect(messageLife(words(116), 'error')).toBe(6000)
    expect(messageLife(words(140), 'error')).toBe(7200)
    expect(messageLife('Done', 'success')).toBe(3200)
  })
})
