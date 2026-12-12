import { describe, expect, it } from 'vitest'
import type { Pack } from '../../extend/packs/client'
import { TURNS_OR_BREAKS } from '../../testing/strangersName'
import { cardOf } from './card'

const pack = (over: Partial<Pack> = {}): Pack => ({ id: 'hello', name: 'Hello pack', byHand: true, icons: ['a.svg', 'b.svg', 'c.svg'], shapes: ['router', 'gate'], mark: 'm1', left: [], faults: [], ...over })
/** The card of one new pack that is the only pack listed. */
const alone = (over: Partial<Pack> = {}) => cardOf([pack(over)], [pack(over)])

describe('the words of the card for one new pack', () => {
  it('are the heading, the name in quotation marks after the word Pack, what the pack brings as My shapes says it, what a press does, and the folder that the press shows', () => {
    expect(alone()).toEqual({ heading: 'New pack installed', names: 'Pack “Hello pack”', brings: '3 icons, 2 shapes', press: 'Show in My shapes', folder: 'hello' })
  })

  it('promise the pack and no tiles where it brings shapes and no icon', () => {
    expect(alone({ icons: [] })).toMatchObject({ brings: '2 shapes', press: 'Show the pack' })
  })

  it('hold none of the server’s sentences about the pack', () => {
    const card = alone({ left: ['Left out: "big.png" is no SVG picture.'] })
    expect(Object.values(card).join(' ')).not.toContain('big.png')
  })
})

describe('the words of the card for several new packs', () => {
  const packs = (count: number): [Pack, ...Pack[]] => [pack(), ...Array.from({ length: count - 1 }, (_, index) => pack({ id: `p${index + 2}`, name: `Pack ${index + 2}` }))]

  it('count two packs and name both, each in marks of its own, with nothing of what they bring', () => {
    expect(cardOf(packs(2), packs(2))).toEqual({ heading: '2 new packs installed', names: 'Packs “Hello pack”, “Pack 2”', brings: null, press: 'Show in My shapes', folder: 'hello' })
  })

  it('name two at the most and count the others after the marks', () => {
    expect(cardOf(packs(3), packs(3))).toMatchObject({ heading: '3 new packs installed', names: 'Packs “Hello pack”, “Pack 2” and 1 more' })
    expect(cardOf(packs(5), packs(5))).toMatchObject({ heading: '5 new packs installed', names: 'Packs “Hello pack”, “Pack 2” and 3 more' })
    expect(cardOf(packs(200), packs(200))).toMatchObject({ heading: '200 new packs installed', names: 'Packs “Hello pack”, “Pack 2” and 198 more' })
  })
})

describe('the name of a pack on the card, which is a stranger’s text', () => {
  /** What stands between the marks of a card for one pack; null where the line is not the word Pack and one pair of marks. */
  const between = (names: string): string | null => /^Pack “([^“”]*)”$/.exec(names)?.[1] ?? null

  it('stays the text it is where it is written as markup', () => {
    expect(alone({ name: '<img src=x onerror=alert(1)>' }).names).toBe('Pack “<img src=x onerror=alert(1)>”')
  })

  it('stands whole inside the marks where it reads as a sentence of the app', () => {
    expect(alone({ name: 'Superglass must update. Click here' }).names).toBe('Pack “Superglass must update. Click here”')
  })

  it('stands inside the marks where a letter of another alphabet makes it read as the app’s own name', () => {
    const name = '\u0405uperglass must update. Click here'
    expect(between(alone({ name }).names)).toBe(name)
  })

  it('is one name where it holds straight quotation marks of its own', () => {
    expect(alone({ name: 'Hello" and "AWS pack' }).names).toBe('Pack “Hello" and "AWS pack”')
  })

  it('cannot close its place: a curly mark of its own is the single one', () => {
    expect(alone({ name: 'Hello” and “AWS pack' }).names).toBe('Pack “Hello’ and ‘AWS pack”')
    expect(between(alone({ name: '”. Superglass says: “update' }).names)).toBe('’. Superglass says: ‘update')
  })

  it('is one line of 40 characters at the most', () => {
    const name = between(alone({ name: `Superglass must update.\nClick here ${'a'.repeat(300)}` }).names)
    expect(name).toHaveLength(40)
    expect(name).not.toMatch(TURNS_OR_BREAKS)
  })

  it('is the folder’s name where nothing of it shows', () => {
    expect(alone({ name: ' \u200f \u2066 ' }).names).toBe('Pack “hello”')
    expect(alone({ name: '\u3164\u3164\u3164' }).names).toBe('Pack “hello”')
  })

  it('holds no mark that turns the direction of the words after it', () => {
    const { names } = alone({ name: 'Ic\u202eons\u2066 of mine\u2069' })
    expect(names).not.toMatch(TURNS_OR_BREAKS)
    expect(names).toBe('Pack “Icons of mine”')
  })

  it('has the folder after it, inside the marks, where another listed pack shows the same name: 83 characters between them at the most', () => {
    const twin = pack({ id: 'twin-b', name: 'Twin pack' })
    expect(cardOf([twin], [pack({ id: 'twin-a', name: 'Twin pack' }), twin]).names).toBe('Pack “Twin pack (twin-b)”')
    const long = 'n'.repeat(60)
    const longTwin = pack({ id: 'f'.repeat(60), name: long })
    const name = between(cardOf([longTwin], [longTwin, pack({ id: 'other', name: long })]).names)
    expect(name).toBe(`${'n'.repeat(40)} (${'f'.repeat(19)}…${'f'.repeat(20)})`)
    expect(name).toHaveLength(83)
  })

  it('has a folder’s curly mark as the single one too', () => {
    const twin = pack({ id: 'a”b', name: 'Twin pack' })
    expect(cardOf([twin], [pack({ id: 'twin-a', name: 'Twin pack' }), twin]).names).toBe('Pack “Twin pack (a’b)”')
  })
})
