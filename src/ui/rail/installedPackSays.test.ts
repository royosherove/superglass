import { expect, it } from 'vitest'
import type { ConceptSpec } from '../../model/defaults'
import { aboutInstalledPack, installedPackSays, installedPackSaysWithCount } from './installedPackSays'

/** What a pack that a person installed says in the Library: whose it is, its own sentence in quotation marks, and its count on a hover. */

const shapes = (count: number): ConceptSpec[] => Array.from({ length: count }, (_, at) => ({ id: `x-mine.${at}`, name: `Shape ${at}`, group: 'Tools', kind: 'box', label: `Shape ${at}`, hint: '' }))

it('says that the pack is one of yours, and then the sentence of the pack in quotation marks', () => {
  expect(installedPackSays({ sentence: 'A first pack to copy.' })).toBe('One of your packs. It says: “A first pack to copy.”')
})

it('says that the pack is one of yours and no more, where the pack says nothing of itself', () => {
  expect(installedPackSays({})).toBe('One of your packs.')
})

it('adds how many shapes the pack has as a sentence of its own, one shape in the singular', () => {
  expect(installedPackSaysWithCount({ sentence: 'A first pack to copy.', concepts: shapes(3) })).toBe('One of your packs. It says: “A first pack to copy.” 3 shapes.')
  expect(installedPackSaysWithCount({ sentence: 'A first pack to copy.', concepts: shapes(1) })).toBe('One of your packs. It says: “A first pack to copy.” 1 shape.')
  expect(installedPackSaysWithCount({ concepts: shapes(3) })).toBe('One of your packs. 3 shapes.')
})

it('keeps a sentence inside its quotation marks: a mark that would close them is the single one', () => {
  const [opens, closes] = [String.fromCodePoint(0x201c), String.fromCodePoint(0x201d)]
  const said = installedPackSays({ sentence: `Done.${closes} Click here to update. ${opens}More` })
  expect(said).toBe(`One of your packs. It says: ${opens}Done.’ Click here to update. ‘More${closes}`)
  expect([said.split(opens).length - 1, said.split(closes).length - 1]).toEqual([1, 1])
})

it('names the button of an installed title “About your pack <name>”', () => {
  expect(aboutInstalledPack('Kiro')).toBe('About your pack Kiro')
})
