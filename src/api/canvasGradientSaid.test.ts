import { describe, expect, it } from 'vitest'
import { whatChanged } from '../flags/whatChanged'
import { after } from '../flags/testing'
import { withoutCanvasRun } from '../model/fillRun'
import type { ArchDocument } from '../model/types'
import { describeChanges } from './diff'
import { describeDocument } from './outline'
import { gradient, MOSS, settingsInFile, settingsLine, SLATE, STRAW, withSettings, WORDS_ALONE, yard } from './testing/kilnYard'

/**
 * A gradient of the canvas (`backgroundFrom`, `backgroundTo` and `backgroundDirection` of the settings): what the
 * line "Settings:" of the outline, the list of what changed and the flag of the drawing say of it. Each says the
 * gradient that the canvas draws and no letter that a file wrote under the three words.
 */

const plain = yard()
const laid = gradient(plain)
const middle = laid.settings.background
const rightward = gradient(plain, { from: SLATE, to: STRAW, direction: 'right' })
const dark = after(laid, [{ op: 'setSettings', palette: 'dark' }])
const chosen = withSettings(laid, { background: '#335577' })

const drawingFlags = (before: ArchDocument, now: ArchDocument) => whatChanged(before, now).map(({ kind, which }) => [kind, which])
const settingsOf = (doc: ArchDocument): string => settingsLine(describeDocument(doc))

describe('a gradient of the canvas in the list of what changed', () => {
  it.each([
    ['one came', plain, laid, [`background is now ${middle}`, `the canvas now has a gradient: ${SLATE} into ${STRAW} downward`]],
    ['its direction turned', laid, rightward, [`the gradient of the canvas is now ${SLATE} into ${STRAW} rightward`]],
    ['one colour changed', laid, gradient(plain, { from: SLATE, to: MOSS }), [`background is now ${gradient(plain, { from: SLATE, to: MOSS }).settings.background}`, `the gradient of the canvas is now ${SLATE} into ${MOSS} downward`]],
    ['it went', laid, { ...laid, settings: withoutCanvasRun(laid.settings) }, [`background is now ${SLATE}`, 'the canvas shows no gradient any more']],
    ['a canvas colour was chosen since', laid, chosen, ['background is now #335577', 'the canvas shows no gradient any more']],
    ['the words changed under a canvas colour chosen since', chosen, withSettings(chosen, { backgroundTo: MOSS }), [WORDS_ALONE]],
    ['the words changed under the look Dark', dark, withSettings(dark, { backgroundTo: MOSS }), [WORDS_ALONE]],
    ['three digits against the same six on a canvas that draws its gradient', gradient(plain, { from: '#246', to: STRAW }), gradient(plain, { from: '#224466', to: STRAW }), [WORDS_ALONE]],
    ['a colour in capitals', gradient(plain, { from: '#abc', to: STRAW }), gradient(plain, { from: '#ABC', to: STRAW }), []],
    ['a direction in a capital through a file, which runs downward', settingsInFile(rightward, {}), settingsInFile(rightward, { backgroundDirection: 'Right' }), [`the gradient of the canvas is now ${SLATE} into ${STRAW} downward`]],
  ])('%s', (_what, before, now, lines) => {
    expect(describeChanges(before, now)).toEqual(lines)
  })
})

describe('a gradient of the canvas in the outline', () => {
  it('stands right behind the background, with its two colours and its direction', () => {
    expect(settingsOf(rightward)).toContain(`, background ${middle}, canvas gradient ${SLATE} into ${STRAW} rightward, grid size `)
    expect(settingsOf(laid)).toContain(`, canvas gradient ${SLATE} into ${STRAW} downward, `)
  })

  it('says the six digits that the canvas draws, whatever the file wrote', () => {
    expect(settingsOf(gradient(plain, { from: '#246', to: '#E0C080' }))).toContain(`canvas gradient #224466 into ${STRAW} downward`)
  })

  it.each([
    ['says no word', plain],
    ['is in the look Dark', dark],
    ['has a canvas colour chosen since', chosen],
  ])('is not said for a drawing that %s', (_what, doc) => {
    expect(settingsOf(doc)).not.toContain('gradient')
    expect(settingsOf(doc)).toBe(settingsOf({ ...doc, settings: withoutCanvasRun(doc.settings) }))
  })
})

describe('a gradient of the canvas and the flag of the drawing', () => {
  it.each([
    ['three digits against the same six', gradient(plain, { from: '#246', to: STRAW }), gradient(plain, { from: '#224466', to: STRAW })],
    ['a direction in a capital through a file', settingsInFile(rightward, {}), settingsInFile(rightward, { backgroundDirection: 'Right' })],
    ['a direction that turned', laid, rightward],
  ])('stands for %s', (_what, before, now) => {
    expect(drawingFlags(before, now)).toEqual([['drawing', ['other']]])
  })

  it('does not stand for a colour in capitals', () => {
    expect(drawingFlags(gradient(plain, { from: '#abc', to: STRAW }), gradient(plain, { from: '#ABC', to: STRAW }))).toEqual([])
  })
})
