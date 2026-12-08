import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Box } from '../factory/plateLayout'
import { setTextBoxes, textBoxes } from '../factory/stageText'
import { layOutNames } from './nameRules'
import type { NameAsk, NameLayout, NameStage } from './nameRules'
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
