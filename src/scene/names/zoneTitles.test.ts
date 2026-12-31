import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { setTextBoxes, textBoxes } from '../factory/stageText'
import { layOutNames, readAgainst } from './nameRules'
import type { NameAsk, NameLayout, NamePlace, NameStage } from './nameRules'
import drawing from './ShapeNames.tsx?raw'

/*
 * A zone's readable title is among what a sign of a line keeps off: a sign reads the
 * texts it keeps off from the stage's book (`textBoxes()` of `stageText.ts`), and the names' second layout hands
 * the book every name it has put that is not in hand, a zone's title as any other. Nothing of that was missing
 * when the ruling was laid (8 of 8 titles of the reference were among the book's boxes): this file HOLDS it, by
 * the rule, by the book and by the drawing's text, so that a later hand cannot leave the zones out unseen.
 */

vi.mock('../bridge', () => ({ bridge: { root: null }, invalidate: vi.fn() }))

const FRAME = { width: 932, height: 614 }
/** A zone of 100 x 60 px whose north-west corner is seen at (200, 200), and its title of 85 x 16 px. */
const ZONE: Box = { x: 200, y: 200, width: 100, height: 60 }
const title = (more: Partial<NameAsk> = {}): NameAsk => ({
  id: 'zone',
  width: 85,
  height: 16,
  lies: 'corner',
  shape: ZONE,
  corners: [
    { x: 200, y: 200 },
    { x: 300, y: 200 },
    { x: 300, y: 260 },
    { x: 200, y: 260 },
  ],
  ...more,
})
const stage = (given: Partial<NameStage> = {}): NameStage => ({ frame: FRAME, before: [], signs: [], tabs: [], lines: [], shapes: [], ...given })
/** A drawing's two layouts, as the stage runs them: the names in hand, then every other name. */
const laidOut = (asks: readonly NameAsk[], on: NameStage): NameLayout => layOutNames(asks, on, { phase: 'second', from: layOutNames(asks, on, { phase: 'first' }) })

describe('a zone’s readable title in the names’ layout', () => {
  it('is put as an ordinary name, in its zone’s corner: the second layout’s, not a name in hand', () => {
    const put = laidOut([title()], stage()).names.get('zone')
    expect(put?.place).toBe('corner')
    expect(put?.hand).toBe(false)
  })

  it('is an ordinary name at its other places too: wherever it stands, it is the same list’s', () => {
    // Something stands on its corner: the title takes the next of its four places.
    const onCorner: Box = { x: 196, y: 196, width: 60, height: 30 }
    const put = laidOut([title()], stage({ before: [onCorner] })).names.get('zone')
    expect(put?.place).not.toBe('corner')
    expect(put?.hand).toBe(false)
  })

  it('is a name in hand while its zone is in hand: then the list of the names in hand has it', () => {
    expect(laidOut([title({ hand: true })], stage()).names.get('zone')?.hand).toBe(true)
  })
})

describe('the stage’s book, where a sign of a line reads what it keeps off', () => {
  afterEach(() => {
    setTextBoxes('names', [])
    setTextBoxes('hand', [])
  })

  it('answers the ordinary names and the names in hand to whoever asks for every text', () => {
    const ordinary: Box = { x: 204, y: 203, width: 85, height: 16 }
    const inHand: Box = { x: 400, y: 300, width: 48, height: 19 }
    setTextBoxes('names', [ordinary])
    setTextBoxes('hand', [inHand])
    expect(textBoxes()).toEqual(expect.arrayContaining([ordinary, inHand]))
  })
})

describe('the drawing hands the book every name the layout has put, each step read from its text', () => {
  /** The second layout's walk over the names, from the list it fills to the book it hands the list to. */
  const walk = drawing.slice(drawing.indexOf('    const ordinary: Box[] = []\n'), drawing.indexOf("    setTextBoxes('names', ordinary)\n"))

  it('every name that is not in hand goes to the list of the ordinary names, and that list to the book', () => {
    expect(walk).toMatch(/\n        if \(!put\.hand\) ordinary\.push\(put\.box\)\n/)
    expect(drawing.match(/ordinary\.push\(/g)).toHaveLength(1)
    expect(drawing).toMatch(/\n    setTextBoxes\('names', ordinary\)\n/)
  })

  it('asks of no name there whether its shape is a zone: a title is handed as any name is', () => {
    expect(walk.length).toBeGreaterThan(0)
    expect(walk).not.toMatch(/zone/i)
  })

  it('every name in hand goes to the book as the first layout ends', () => {
    expect(drawing).toMatch(/\n    for \(const put of state\.layout\.names\.values\(\)\) if \(put\.hand\) boxes\.push\(put\.box\)\n    setTextBoxes\('hand', boxes\)\n/)
  })
})

describe('what the rim of a zone’s title is coloured as', () => {
  const GROUND = '#0f2440'
  const FLOOR = '#153e45'

  it('is the floor of its zone at the two places that lie in the zone, and the ground at the two outside it', () => {
    const title = { rim: GROUND, floor: FLOOR }
    expect(readAgainst(title, 'corner')).toBe(FLOOR)
    expect(readAgainst(title, 'north-east')).toBe(FLOOR)
    expect(readAgainst(title, 'above')).toBe(GROUND)
    expect(readAgainst(title, 'south-west')).toBe(GROUND)
    expect(readAgainst(title, null)).toBe(GROUND)
  })

  it('a name with no floor of its own is read against what it was made with, wherever it stands', () => {
    const places: NamePlace[] = ['face', 'under', 'over', 'right', 'left', 'by-sign', 'corner', 'north-east']
    for (const place of places) expect(readAgainst({ rim: GROUND, floor: null }, place)).toBe(GROUND)
  })

  it('the drawing makes a floor for a zone and for no other shape: what lies under the zone washed with the zone’s fill at the zone’s opacity', () => {
    expect(drawing.match(/\n  for \(const one of named\.values\(\)\) if \(one\.zone\) one\.against = titleAgainst\(doc, one\.node, ui\)\n/g)).toHaveLength(1)
    expect(drawing.match(/titleAgainst\(/g)).toHaveLength(1)
    // Every other name is read against what it was made with.
    expect(drawing.match(/\n      against: \{ rim, floor: null \},\n/g)).toHaveLength(1)
  })

  it('the drawing asks what lies under the titles in the drawing in which the document or the sheets turn, and in no other', () => {
    expect(drawing).toMatch(/\n    const under = surfacesKey\(ui\)\n    if \(madeFor\.current\.under !== under\) \{\n      readTitles\(namedRef\.current, doc, ui\)\n      madeFor\.current\.under = under\n    \}\n/)
    expect(drawing.match(/readTitles\(/g)).toHaveLength(2)
    // A document that turned is asked about anew, and a turn of the sheets asks for a drawing.
    expect(drawing).toMatch(/madeFor\.current = \{ doc, links, handed: smallNamesEpoch\(\), fonts: fonts\.current, under: '' \}/)
    expect(drawing).toMatch(/\n  const under = useUI\(surfacesKey\)\n  useEffect\(\(\) => \{\s*invalidate\(\)\s*\}, \[[^\]]*\bunder\b[^\]]*\]\)/)
  })

  it('the drawing makes the words of a name with it, and paints a name anew in the very drawing in which its place changes it', () => {
    // On a tab the rim is the tab's: the words are made with the tab that is on the plate, and painted anew when the tab under them turns.
    expect(drawing).toMatch(/\n        rim: readAgainst\(entry\.against, entry\.shown\.put \? entry\.shown\.put\.place : entry\.place, entry\.tab !== null\),\n/)
    expect(drawing).toMatch(
      /\n      const rim = readAgainst\(named\.against, next\.put\.place, tab !== null\)\n      if \(named\.words && \(tie !== named\.tie \|\| lines !== named\.words\.lines \|\| rim !== named\.words\.rim \|\| named\.size !== named\.words\.size \|\| tabKey\(tab\) !== tabKey\(named\.tab\) \|\| tieOut !== named\.tieOut\)\) \{\n/,
    )
    expect(drawing).toMatch(/\n        named\.words = \{ \.\.\.named\.words, lines, size: named\.size, rim, linkFrom: linkFrom\(named, lines\), tab \}\n/)
    expect(drawing.match(/readAgainst\(/g)).toHaveLength(2)
  })
})
