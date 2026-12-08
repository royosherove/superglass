import { afterEach, describe, expect, it } from 'vitest'
import drawing from '../factory/ConnectorTags.tsx?raw'
import type { Box } from '../factory/plateLayout'
import { tagsToDraw } from '../factory/tagRules'
import { noteSignPlaces, signPlace } from '../factory/waitSource'
import type { SignPlace } from '../factory/waitSource'

/*
 * A connector's tags give way to the words beside a sign of what work waits for (a tag
 * was seen across "no machine · 731 wait"). No sign is in the book of `stageText.ts`: the tags' layout asks the
 * signs' own seat where each sign's words stand (`signPlace`) and hands those boxes to the tags' rule with the
 * book's. The rule is held here by its own function; the drawing, which needs a graphics context, by its text.
 */

const WORDS: Box = { x: 120, y: 92, width: 126, height: 18 }
const sign = (text: Box | null): SignPlace => ({ x: 100, y: 100, reach: 16, text })

describe('a connector’s tags and the words beside a sign', () => {
  afterEach(() => noteSignPlaces(null))

  /** The boxes of the signs' words, gathered as the tags' layout gathers them. */
  const wordsOf = (ids: readonly string[]): Box[] => ids.flatMap((id) => signPlace(id)?.text ?? [])

  it('are not drawn where they would lie on a sign’s words, and are drawn beside them', () => {
    noteSignPlaces(new Map([['cloud', sign(WORDS)]]))
    const words = wordsOf(['swarm', 'cloud'])
    expect(words).toEqual([WORDS])
    const across = { id: 'on-the-words', box: { x: 200, y: 96, width: 40, height: 14 } }
    const beside = { id: 'beside-them', box: { x: 260, y: 96, width: 40, height: 14 } }
    expect([...tagsToDraw([across, beside], words)]).toEqual(['beside-them'])
    // With the words left out, as the layout had it before, the tag lay across them.
    expect([...tagsToDraw([across, beside], [])]).toEqual(['on-the-words', 'beside-them'])
  })

  it('give way to nothing of a sign that has no words, or that is not drawn', () => {
    noteSignPlaces(new Map([['swarm', sign(null)]]))
    expect(wordsOf(['swarm', 'cloud'])).toEqual([])
    const tag = { id: 'tag', box: { x: 96, y: 96, width: 40, height: 14 } }
    // The disc itself takes no tag's place: no text gives way to a sign (T2.7), only to its words.
    expect([...tagsToDraw([tag], wordsOf(['swarm']))]).toEqual(['tag'])
  })

  it('are laid out with the signs’ words among what they give way to: the drawing hands them to the rule', () => {
    expect(drawing).toContain("import { signPlace } from './waitSource'")
    // ONE walk over the shapes hands the tags the signs' words and the connectors' signs their discs.
    expect(drawing).toMatch(/for \(const id in doc\.nodes\) \{\s*const waits = signPlace\(id\)\s*if \(!waits\) continue\s*discs\.push\(waits\)\s*if \(waits\.text\) words\.push\(waits\.text\)\s*\}/)
    expect(drawing.match(/signPlace\(/g)?.length).toBe(1)
    expect(drawing).toContain('const drawn = tagsToDraw(asks, words.length > 0 ? [...textBoxes(), ...words] : textBoxes())')
    // One call of the rule, and none that leaves the words out.
    expect(drawing.match(/tagsToDraw\(/g)?.length).toBe(1)
  })
})
