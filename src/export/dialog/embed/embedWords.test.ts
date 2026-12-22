import { describe, expect, it } from 'vitest'
import { VIEWER_IS_PUBLISHED } from '../../../embed/block/blockAddress.mjs'
import { makeBlock } from '../../../embed/block/makeBlock'
import type { BlockMade } from '../../../embed/block/makeBlock'
import { read } from '../../../testing/pages'
import { sourcesOf } from '../../../testing/imports'
import { EMBED_STACK, EMBED_WORDS, viewerSaid } from './embedWords'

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

describe('what the panel says of the viewer, at its head and by the button that saves a page', () => {
  it('says where a page loads the viewer from and what the saved page is, once the viewer is published', () => {
    expect(viewerSaid(true)).toEqual({ head: EMBED_WORDS.loads, byPage: EMBED_WORDS.pageIs })
  })

  it('says at both places that a page shows no diagram, while the viewer is not published', () => {
    const { head, byPage } = viewerSaid(false)
    expect([head, byPage]).toEqual([EMBED_WORDS.notYet, EMBED_WORDS.pageNotYet])
    expect(head).toMatch(/^The viewer [a-z ]+ is not published yet\. Until it is, a page with this block shows one line of text in place of the diagram\.$/)
    expect(byPage).toMatch(/^The saved page shows no diagram until the viewer is published\.$/)
  })

  it('reads a fact that is a boolean beside the address, and each sentence of the viewer that is not published is typed in one file: that of the head where the command line and the tool of an agent read it too', () => {
    expect(typeof VIEWER_IS_PUBLISHED).toBe('boolean')
    const typedIn = (sentence: string): string[] => sourcesOf('src').filter((file) => read(file).includes(sentence))
    expect([EMBED_WORDS.notYet, EMBED_WORDS.pageNotYet].map(typedIn)).toEqual([['src/embed/block/viewerNotYet.ts'], ['src/export/dialog/embed/embedWords.ts']])
  })
})
