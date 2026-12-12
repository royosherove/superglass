import { describe, expect, it } from 'vitest'
import type { Pack } from '../../extend/packs/client'
import { TURNS_OR_BREAKS } from '../../testing/strangersName'
import { cardOf } from './card'

const pack = (over: Partial<Pack> = {}): Pack => ({ id: 'hello', name: 'Hello pack', byHand: true, icons: ['a.svg', 'b.svg', 'c.svg'], shapes: ['router', 'gate'], mark: 'm1', left: [], faults: [], ...over })
/** The card of one new pack that is the only pack listed. */
const alone = (over: Partial<Pack> = {}) => cardOf([pack(over)], [pack(over)])

describe('the words of the card for one new pack', () => {
  it('are the heading, the name and what the pack brings as My shapes says them, what a press does, and the folder that the press shows', () => {
    expect(alone()).toEqual({ heading: 'New pack installed', names: 'Hello pack', brings: '3 icons, 2 shapes', press: 'Show in My shapes', folder: 'hello' })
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

  it('count two packs and name both, with nothing of what they bring', () => {
    expect(cardOf(packs(2), packs(2))).toEqual({ heading: '2 new packs installed', names: 'Hello pack, Pack 2', brings: null, press: 'Show in My shapes', folder: 'hello' })
  })

  it('name two at the most and count the others', () => {
    expect(cardOf(packs(3), packs(3))).toMatchObject({ heading: '3 new packs installed', names: 'Hello pack, Pack 2 and 1 more' })
    expect(cardOf(packs(200), packs(200))).toMatchObject({ heading: '200 new packs installed', names: 'Hello pack, Pack 2 and 198 more' })
  })
})

describe('the name of a pack on the card, which is a stranger’s text', () => {
  it('stays the text it is where it is written as markup', () => {
    expect(alone({ name: '<img src=x onerror=alert(1)>' }).names).toBe('<img src=x onerror=alert(1)>')
  })

  it('is one line of 40 characters at the most', () => {
    const { names } = alone({ name: `Superglass must update.\nClick here ${'a'.repeat(300)}` })
    expect(names).toHaveLength(40)
    expect(names).not.toMatch(TURNS_OR_BREAKS)
  })

  it('is said to be none where it is blanks alone', () => {
    expect(alone({ name: ' \u200f \u2066 ' }).names).toBe('Unnamed pack')
  })

  it('holds no mark that turns the direction of the words after it', () => {
    const { names } = alone({ name: 'Ic\u202eons\u2066 of mine\u2069' })
    expect(names).not.toMatch(TURNS_OR_BREAKS)
    expect(names).toBe('Icons of mine')
  })

  it('has the folder after it where another listed pack shows the same name, 83 characters in all at the most', () => {
    const long = 'n'.repeat(60)
    const twin = pack({ id: 'f'.repeat(60), name: long })
    const names = cardOf([twin], [twin, pack({ id: 'other', name: long })]).names
    expect(names).toBe(`${'n'.repeat(40)} (${'f'.repeat(19)}…${'f'.repeat(20)})`)
    expect(names).toHaveLength(83)
  })
})
