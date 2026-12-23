import { expect, it } from 'vitest'
import type { ConceptSpec } from '../../model/defaults'
import { ownSentenceShown } from '../myShapes/packs'
import { aboutInstalledPack, installedPackSays, installedPackSaysWithCount } from './installedPackSays'

/** What a pack that a person installed says in the Library: whose it is, its own sentence in quotation marks, and its count on a hover. */

/** The isolate that the app lays around the sentence, inside its marks: its first sign and its last. */
const [ISOLATED, RELEASED] = [0x2068, 0x2069].map((sign) => String.fromCodePoint(sign))
const inMarks = (sentence: string): string => `One of your packs. It says: “${ISOLATED}${sentence}${RELEASED}”`

const shapes = (count: number): ConceptSpec[] => Array.from({ length: count }, (_, at) => ({ id: `x-mine.${at}`, name: `Shape ${at}`, group: 'Tools', kind: 'box', label: `Shape ${at}`, hint: '' }))

it('says that the pack is one of yours, and then the sentence of the pack in quotation marks', () => {
  expect(installedPackSays({ sentence: 'A first pack to copy.' })).toBe(inMarks('A first pack to copy.'))
})

it('lays the sentence in an isolate of its own inside the marks, so that the closing mark and the count stand after a sentence that ends in a letter written from the right', () => {
  const [opens, closes] = [String.fromCodePoint(0x201c), String.fromCodePoint(0x201d)]
  const hebrewWord = String.fromCodePoint(0x05e9, 0x05dc, 0x05d5, 0x05dd)
  const said = installedPackSaysWithCount({ sentence: `Shapes ${hebrewWord}`, concepts: shapes(1) })
  expect(said).toBe(`One of your packs. It says: ${opens}${ISOLATED}Shapes ${hebrewWord}${RELEASED}${closes} 1 shape.`)
  expect([said[said.indexOf(opens) + 1], said[said.indexOf(closes) - 1]]).toEqual([ISOLATED, RELEASED])
  expect([said.split(ISOLATED).length - 1, said.split(RELEASED).length - 1]).toEqual([1, 1])
})

it('holds the isolate itself: of a sentence handed with marks that turn or isolate the words, none stands inside the marks', () => {
  const [overrides, fromTheRight] = [0x202e, 0x200f].map((sign) => String.fromCodePoint(sign))
  expect(installedPackSays({ sentence: `Done.${RELEASED} Now ${ISOLATED}${overrides}more${fromTheRight}` })).toBe(inMarks('Done. Now more'))
  expect(installedPackSays({ sentence: `${RELEASED}${ISOLATED}${overrides}` })).toBe('One of your packs.')
})

it('says a sentence as the page shows it, unchanged between its marks', () => {
  const shown = ownSentenceShown(`  Gates ${String.fromCodePoint(0x202e)}and  walls,\nto ${String.fromCodePoint(0x0645, 0x0631, 0x062d, 0x0628, 0x0627)}  `)
  expect(shown).toBe(`Gates and  walls, to ${String.fromCodePoint(0x0645, 0x0631, 0x062d, 0x0628, 0x0627)}`)
  expect(installedPackSays({ sentence: shown })).toBe(inMarks(shown))
})

it('says that the pack is one of yours and no more, where the pack says nothing of itself', () => {
  expect(installedPackSays({})).toBe('One of your packs.')
})

it('adds how many shapes the pack has as a sentence of its own, one shape in the singular', () => {
  expect(installedPackSaysWithCount({ sentence: 'A first pack to copy.', concepts: shapes(3) })).toBe(`${inMarks('A first pack to copy.')} 3 shapes.`)
  expect(installedPackSaysWithCount({ sentence: 'A first pack to copy.', concepts: shapes(1) })).toBe(`${inMarks('A first pack to copy.')} 1 shape.`)
  expect(installedPackSaysWithCount({ concepts: shapes(3) })).toBe('One of your packs. 3 shapes.')
})

it('keeps a sentence inside its quotation marks: a mark that would close them is the single one', () => {
  const [opens, closes] = [String.fromCodePoint(0x201c), String.fromCodePoint(0x201d)]
  const said = installedPackSays({ sentence: `Done.${closes} Click here to update. ${opens}More` })
  expect(said).toBe(inMarks('Done.’ Click here to update. ‘More'))
  expect([said.split(opens).length - 1, said.split(closes).length - 1]).toEqual([1, 1])
})

it('names the button of an installed title “About your pack <name>”', () => {
  expect(aboutInstalledPack('Kiro')).toBe('About your pack Kiro')
})
