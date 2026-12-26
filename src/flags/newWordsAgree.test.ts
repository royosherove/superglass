import { describe, expect, it } from 'vitest'
import { describeChanges } from '../api/diff'
import { cut, gradient, MOSS, settingsInFile, SLATE, STRAW, styled, withSettings, yard, yardOf, yardWithInside } from '../api/testing/kilnYard'
import { withoutCanvasRun } from '../model/fillRun'
import type { ArchDocument } from '../model/types'
import { after } from './testing'
import { whatChanged } from './whatChanged'

/**
 * The flags and the list of what changed, held together for the corners of a shape and for a gradient of the
 * canvas: both are fed the same pairs, and neither may see a change that the other does not.
 */

const plain = yard()
const inside = yardWithInside()
const twelve = yardOf(12)
const laid = gradient(plain)
const rightward = gradient(plain, { from: SLATE, to: STRAW, direction: 'right' })
const dark = after(laid, [{ op: 'setSettings', palette: 'dark' }])
const chosen = withSettings(laid, { background: '#335577' })
const worded = (word: unknown): ArchDocument => styled(plain, 'kiln', 'corner', word)

const PAIRS: ReadonlyArray<readonly [what: string, before: ArchDocument, now: ArchDocument, changes: boolean]> = [
  ['corners cut', plain, cut(plain, 'kiln'), true],
  ['corners round again', cut(plain, 'kiln'), plain, true],
  ['the word of the corners in a capital', cut(plain, 'kiln'), worded('Cut'), true],
  ['the word of the corners in small letters again', worded('Cut'), cut(plain, 'kiln'), true],
  ['another word for the corners', cut(plain, 'kiln'), worded('snip'.repeat(10)), true],
  ['the same word for the corners', cut(plain, 'kiln'), cut(plain, 'kiln'), false],
  ['corners cut and a radius beside', plain, styled(cut(plain, 'kiln'), 'kiln', 'radius', 24), true],
  ['the corners of twelve shapes cut', twelve, cut(twelve, ...Array.from({ length: 12 }, (_, at) => `b${at + 1}`)), true],
  ['the corners of a shape inside cut', inside, cut(inside, 'brick'), true],
  ['a number under the corners against no word', plain, worded(7), true],
  ['nothing under the corners against no word', plain, worded(null), false],
  ['a fill in capitals', styled(plain, 'kiln', 'fill', '#aabbcc'), styled(plain, 'kiln', 'fill', '#AABBCC'), false],
  ['a gradient came', plain, laid, true],
  ['the direction of a gradient turned', laid, rightward, true],
  ['one colour of a gradient changed', laid, gradient(plain, { from: SLATE, to: MOSS }), true],
  ['a gradient went', laid, { ...laid, settings: withoutCanvasRun(laid.settings) }, true],
  ['a canvas colour chosen on a gradient', laid, chosen, true],
  ['the words of a gradient changed under a canvas colour chosen since', chosen, withSettings(chosen, { backgroundTo: MOSS }), true],
  ['the words of a gradient changed under the look Dark', dark, withSettings(dark, { backgroundTo: MOSS }), true],
  ['a direction that no build knows against another, unseen', withSettings(chosen, { backgroundDirection: 'spiral' }), withSettings(chosen, { backgroundDirection: 'Spiral' }), true],
  ['a direction that no build knows against another, on a canvas that draws its gradient', withSettings(laid, { backgroundDirection: 'spiral' }), withSettings(laid, { backgroundDirection: 'Spiral' }), true],
  ['the usual direction written out against no word', laid, withSettings(laid, { backgroundDirection: 'down' }), true],
  ['three digits against the same six', gradient(plain, { from: '#246', to: STRAW }), gradient(plain, { from: '#224466', to: STRAW }), true],
  ['a colour of a gradient in capitals', gradient(plain, { from: '#abc', to: STRAW }), gradient(plain, { from: '#ABC', to: STRAW }), false],
  ['a direction in a capital through a file', settingsInFile(rightward, {}), settingsInFile(rightward, { backgroundDirection: 'Right' }), true],
  ['a gradient read again from its file', rightward, settingsInFile(rightward, {}), false],
]

describe('the flags and the list of what changed agree on the corners of a shape and on a gradient of the canvas', () => {
  it.each(PAIRS)('%s', (_what, before, now, changes) => {
    expect(describeChanges(before, now).length > 0).toBe(changes)
    expect(whatChanged(before, now).length > 0).toBe(changes)
  })
})
