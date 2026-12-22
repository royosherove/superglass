import { describe, expect, it } from 'vitest'
import { makeBlock } from '../../../embed/block/makeBlock'
import type { BlockMade } from '../../../embed/block/makeBlock'
import { EMBED_STACK, EMBED_WORDS } from './embedWords'

/** The stack of the panel: the whole block first, then its parts in the order in which a block holds them. */

const made = makeBlock({ name: 'Net loft', nodes: {} }) as BlockMade

describe('the stack of the panel', () => {
  it('is the whole block, then the parts of a block in the order of the maker, numbered from one', () => {
    const [whole, ...parts] = EMBED_STACK
    expect([whole.part, whole.number]).toEqual(['block', null])
    expect(parts.map((card) => card.number)).toEqual(parts.map((_card, index) => index + 1))
    expect(parts.map((card) => made[card.part]).join('\n')).toBe(made.block)
  })

  it('says for each card a name and a button that do not end, and one sentence that does', () => {
    for (const card of EMBED_STACK) {
      for (const name of [card.name, card.field, card.copy]) expect(name).toMatch(/^[A-Z][A-Za-z0-9 ]+$/)
      expect(card.goes).toMatch(/^[A-Z][^.]*\.$/)
    }
    expect(new Set(EMBED_STACK.flatMap((card) => [card.name, card.field, card.copy])).size).toBe(EMBED_STACK.length * 3)
  })

  it('gives the field and the button of the whole block the names that the window reads', () => {
    expect([EMBED_WORDS.field, EMBED_WORDS.copyBlock]).toEqual([EMBED_STACK[0].field, EMBED_STACK[0].copy])
  })
})
