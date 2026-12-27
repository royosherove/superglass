import { describe, expect, it } from 'vitest'
import { conceptById, CONCEPTS, layCopiedConcepts, SHIPPED_PACKS } from '../../model/defaults'
import { MAKER_SETS } from '../../model/makerSets'
import { makerSetOf } from '../../model/productShapes'
import { copiedShapeId } from '../../packs/id'
import { MADE_FROM, NOT_KNOWN } from './facts'
import { guide, GUIDE_GROUPS } from './guide'
import { idLines, PACK_HEAD } from './idLines'
import type { ListedShape, NamedPack } from './idLines'
import { DEPLOY, drawn } from './testing'

// Made-up tables: no maker, pack or service of these names is known to the app.
const SHORT_HINT = 'quillfrost'
const LONG_HINT = 'marrowgale '.repeat(11).trim()
const PACKS: readonly NamedPack[] = [
  ['zembrik', 'Zembrik services'],
  ['ovalune', 'Ovalune services'],
]
const BELL: ListedShape = { id: 'tide-bell', group: 'Triggers', hint: 'Rings when the tide turns' }
const KILN: ListedShape = { id: 'proof-kiln', group: 'Tests', hint: 'Fires a proof' }
const ZEMBRIK: readonly ListedShape[] = [
  { id: 'zembrik-tide-runner', group: 'Triggers', hint: SHORT_HINT },
  { id: 'zembrik-proof-oven', group: 'Tests', hint: LONG_HINT },
]
const SHAPES: readonly ListedShape[] = [BELL, ZEMBRIK[0], KILN, ZEMBRIK[1]]
/** The pack of a made-up shape: the one whose folder and a hyphen begin its id. */
const byFolder = (id: string): string | undefined => PACKS.map(([pack]) => pack).find((pack) => id.startsWith(`${pack}-`))
const lines = (shapes: readonly ListedShape[], packs = PACKS, packOf = byFolder): string[] => idLines(GUIDE_GROUPS, shapes, packs, packOf)
const letters = (shapes: readonly ListedShape[]): number => lines(shapes).join('\n').length
const timesIn = (text: string, word: string): number => text.split(word).length - 1

describe('the lines of ids, on made-up tables', () => {
  it('names each shape of a pack once, by its id alone, in the one line of its pack under the lines of the families', () => {
    const made = lines(SHAPES)
    expect(made.length).toBe(GUIDE_GROUPS.length + 1)
    expect(made.at(-1)).toBe(`  Zembrik services${PACK_HEAD}zembrik-tide-runner; zembrik-proof-oven`)
    expect(ZEMBRIK.map((shape) => timesIn(made.join('\n'), shape.id))).toEqual([1, 1])
    expect(made.filter((line) => line.includes(SHORT_HINT) || line.includes('marrowgale'))).toEqual([])
  })

  it('grows by the id of one more shape of a pack and two characters, whatever its hint holds', () => {
    const one = (hint: string): ListedShape => ({ id: 'zembrik-ledger-vane', group: 'CI/CD', hint })
    for (const hint of ['', SHORT_HINT, LONG_HINT.repeat(3)]) expect(letters([...SHAPES, one(hint)]) - letters(SHAPES)).toBe('zembrik-ledger-vane'.length + 2)
  })

  it('does not grow by a shape of a pack in a family that the guide does not hand', () => {
    expect(lines([...SHAPES, { id: 'zembrik-root-cellar', group: 'Cellars', hint: LONG_HINT }])).toEqual(lines(SHAPES))
  })

  it('gives no line to a pack that has no shape in the families', () => {
    const made = lines([...SHAPES, { id: 'ovalune-root-cellar', group: 'Cellars', hint: SHORT_HINT }])
    expect(made.filter((line) => line.includes('Ovalune'))).toEqual([])
    expect(made.length).toBe(GUIDE_GROUPS.length + 1)
  })

  it('leaves a shape whose pack is not answered in the line of its family, with its hint', () => {
    const made = lines(SHAPES, PACKS, () => undefined)
    expect(made.length).toBe(GUIDE_GROUPS.length)
    expect(made[0]).toBe(`  Triggers: tide-bell (Rings when the tide turns); zembrik-tide-runner (${SHORT_HINT})`)
    expect(made[GUIDE_GROUPS.indexOf('Tests')]).toBe(`  Tests: proof-kiln (Fires a proof); zembrik-proof-oven (${LONG_HINT})`)
  })

  it('leaves a shape of a pack that has no name in the line of its family, with its hint', () => {
    expect(lines(SHAPES, [PACKS[1]])).toEqual(lines(SHAPES, PACKS, () => undefined))
  })

  it('names a shape once where the folder of its pack is the name of a family', () => {
    const made = lines(SHAPES, [['Tests', 'Zembrik services']], (id) => (id === ZEMBRIK[1].id ? 'Tests' : undefined))
    expect(timesIn(made.join('\n'), ZEMBRIK[1].id)).toBe(1)
    expect(made.at(-1)).toBe(`  Zembrik services${PACK_HEAD}${ZEMBRIK[1].id}`)
  })

  it('says the same 60 characters at the most behind the name of every pack', () => {
    const made = lines([...SHAPES, { id: 'ovalune-night-post', group: 'Environments', hint: SHORT_HINT }]).slice(GUIDE_GROUPS.length)
    expect(made.map((line) => line.slice(0, line.indexOf(PACK_HEAD) + PACK_HEAD.length))).toEqual(PACKS.map(([, name]) => `  ${name}${PACK_HEAD}`))
    expect(PACK_HEAD.length).toBeLessThanOrEqual(60)
  })
})

describe('the lines of ids in the guide', () => {
  const said = guide()
  const families = GUIDE_GROUPS.map((group) => said.findIndex((line) => line.startsWith(`  ${group}: `)))
  const ofPacks = said.slice(Math.max(...families) + 1, said.findIndex((line) => line.startsWith('If it is ')))
  const inTheFamilies = (pack: string): boolean => CONCEPTS.some((concept) => GUIDE_GROUPS.includes(concept.group) && makerSetOf(concept.id)?.pack === pack)

  it('keeps each line of a family to the letter, without the shapes of the packs of the makers', () => {
    const kept = (group: string): string => CONCEPTS.filter((concept) => concept.group === group && makerSetOf(concept.id) === undefined).map((concept) => `${concept.id} (${concept.hint})`).join('; ')
    expect(families.map((at) => said[at])).toEqual(GUIDE_GROUPS.map((group) => `  ${group}: ${kept(group)}`))
  })

  it('has one line for each pack of a maker with a shape in the five families, between the last family and the first form, in the order of the packs', () => {
    const names = MAKER_SETS.filter(([pack]) => inTheFamilies(pack)).map(([pack]) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.name)
    expect(names.length).toBeGreaterThan(0)
    // The name of a pack stands before the head of its line: a name with a colon and a blank would read as a line of its own.
    expect(names.filter((name) => name === undefined || name.includes(': '))).toEqual([])
    expect(ofPacks.map((line) => line.slice(0, line.indexOf(PACK_HEAD)))).toEqual(names.map((name) => `  ${name}`))
  })

  it('writes the lines of the packs in plain ASCII, and no line of ids with a brace or as an operation begins', () => {
    expect(ofPacks.filter((line) => !/^[\x20-\x7e]+$/.test(line))).toEqual([])
    expect([...families.map((at) => said[at]), ...ofPacks].filter((line) => /[{}]/.test(line) || !line.startsWith('  '))).toEqual([])
  })
})

describe('what an answer may name, as before', () => {
  const answer = { says: 'A made-up answer.', leftOut: 'nothing', couldNotTell: 'nothing' }
  const ofMakers = CONCEPTS.filter((concept) => makerSetOf(concept.id) !== undefined)

  it('draws a shape of a maker that the answer names by its id, of the five families and outside them', () => {
    const named = [ofMakers.find((concept) => GUIDE_GROUPS.includes(concept.group))!, ofMakers.find((concept) => !GUIDE_GROUPS.includes(concept.group))!]
    const ops = named.map((concept, at) => ({ op: 'addShape', concept: concept.id, label: `Made-up ${at}`, factory: { facts: { [MADE_FROM]: `an-example.tf, line ${at + 1}`, [NOT_KNOWN]: 'who approves' } } }))
    const shapes = Object.values(drawn(DEPLOY, { ...answer, ops }).nodes)
    expect(named.map((_concept, at) => shapes.find((shape) => shape.label === `Made-up ${at}`)?.concept)).toEqual(named.map((concept) => concept.id))
  })

  it('says no word of a shape of a copied pack that stands in one of the five families', () => {
    const before = guide()
    const stood = layCopiedConcepts([{ ...conceptById(CONCEPTS.find((concept) => concept.group === GUIDE_GROUPS[0])!.id)!, id: copiedShapeId('zembrik', 'tide-runner')!, name: 'Tide runner', hint: SHORT_HINT }])
    try {
      expect(conceptById(copiedShapeId('zembrik', 'tide-runner')!)?.group).toBe(GUIDE_GROUPS[0])
      expect(guide()).toEqual(before)
    } finally {
      layCopiedConcepts(stood)
    }
  })
})
