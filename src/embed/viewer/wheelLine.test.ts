import { describe, expect, it } from 'vitest'
import { keyWord } from '../../commands/registry'
import { LINE_PLATE, wheelLine } from './wheelLine'

describe('the line at the first plain wheel over a diagram', () => {
  it.each(['mac', 'other'] as const)('names the key of the keyboard at hand (%s), by the word of the registry', (platform) => {
    expect(wheelLine(platform)).toBe(`To zoom the diagram, hold ${keyWord('Mod', platform)} and scroll, or pinch.`)
  })

  it('names two different keys, and no function key', () => {
    expect(wheelLine('mac')).not.toBe(wheelLine('other'))
    for (const platform of ['mac', 'other'] as const) expect(wheelLine(platform)).not.toMatch(/\bF\d/)
  })

  it('stands on a plate that no press meets', () => {
    expect(LINE_PLATE.pointerEvents).toBe('none')
  })
})
