// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FACTORY_LIMITS } from '../../model/validate'
import { MIXED_WORD } from '../factory/build/panel/fields'
import { click, mount, prepare, unmountAll } from '../factory/build/panel/testkit'
import { ListField } from './ListField'
import type { ListEntry } from './needs'
import { ADD, removeWord, tooLongSays } from './words'

/*
 * The row of a need that is a list (./ListField.tsx), drawn alone on a list made up here: what it draws, and what
 * it hands on. The rule of the words is ./needs.test.ts's; the row on the real store is ./NeedsPart.test.tsx's.
 */

/** A list of made-up words: a word more is written `<said>+<word>`, a word fewer `<said>-<place>`, and a word makes a fact of ten times its letters. */
const made = (items: string[], unsaid: string[], differ = false): ListEntry => ({
  kind: 'list',
  open: false,
  items,
  differ,
  unsaid,
  typed: (text) => ({ words: [text] }),
  more: (said, words) => `${said}+${words.join('+')}`,
  fewer: (said, place) => `${said}-${place}`,
  longest: (words) => words.join('').length * 10,
})

let host: HTMLElement
/** What the row said to a slot that says "was", in the order said; and how often it told that it went. */
let said: Array<string | undefined>
let gone: number
function show(list: ListEntry, rests = false): void {
  host = mount(<ListField list={list} stated="a yard or a pier" sayEach={(next) => said.push(next('was'))} rests={rests} onGone={() => gone++} />)
}
const chips = () => [...host.querySelectorAll('.bf-chip > span')].map((each) => each.textContent)
const crosses = () => [...host.querySelectorAll<HTMLButtonElement>('.bf-chip button')]
const add = () => [...host.querySelectorAll('button')].find((each) => each.textContent === ADD)!
const offered = () => [...document.querySelectorAll('[role="menuitem"] .k-menu__label')].map((each) => each.textContent)
const pick = (word: string) => {
  click(add())
  click([...document.querySelectorAll('[role="menuitem"]')].find((each) => each.querySelector('.k-menu__label')?.textContent === word)!)
}

beforeEach(() => {
  prepare()
  said = []
  gone = 0
})
afterEach(unmountAll)

describe('the row of a list', () => {
  it('draws a chip for each word in the order given, each with a cross that names its word, then "Add" with the words not yet said in their order', () => {
    show(made(['kiln', 'loom', 'kiln'], ['anvil', 'forge']))
    expect([chips(), crosses().map((each) => each.getAttribute('aria-label')), host.querySelector('.bf-note')]).toEqual([['kiln', 'loom', 'kiln'], ['kiln', 'loom', 'kiln'].map(removeWord), null])
    expect(removeWord('kiln')).toBe('Remove kiln')
    click(add())
    expect(offered()).toEqual(['anvil', 'forge'])
  })

  it('a pick hands the word on to be said last, and a cross its place', () => {
    show(made(['kiln', 'loom', 'kiln'], ['anvil', 'forge']))
    pick('forge')
    click(crosses()[2])
    expect(said).toEqual(['was+forge', 'was-2'])
  })

  it('"Add" rests where every word is said, and where no slot can keep a word', () => {
    show(made(['kiln'], []))
    expect(add().disabled).toBe(true)
    unmountAll()
    show(made([], ['anvil']), true)
    expect(add().disabled).toBe(true)
  })

  it('lists that differ read "Mixed" with no chip, and "Add" stays', () => {
    show(made([], ['anvil'], true))
    expect([chips(), host.querySelector('.bf-note')?.textContent, add().disabled]).toEqual([[], MIXED_WORD, false])
  })

  it('a word that would make a fact longer than a value holds is not handed on, and the row says so with both numbers until the next pick or cross', () => {
    const long = 'a'.repeat(FACTORY_LIMITS.factValue / 10 + 1)
    show(made(['kiln'], [long, 'anvil']))
    const says = () => host.querySelector('.bf-note--bad')?.textContent
    pick(long)
    expect([said, says()]).toEqual([[], tooLongSays(FACTORY_LIMITS.factValue, long.length * 10)])
    pick('anvil')
    expect([said, says()]).toEqual([['was+anvil'], undefined])
    pick(long)
    click(crosses()[0])
    expect([said, says()]).toEqual([['was+anvil', 'was-0'], undefined])
  })

  it('tells that it goes only where the cross of the one word left had the keyboard: a press of a pointer that left the keyboard elsewhere moves it nowhere', () => {
    show(made(['kiln'], ['anvil']))
    click(crosses()[0])
    expect([gone, document.activeElement === document.body]).toEqual([0, true])
    act(() => crosses()[0].focus())
    click(crosses()[0])
    expect([gone, said]).toEqual([1, ['was-0', 'was-0']])
  })

  it('a list with no words to pick has a short field with the grey text of how a value is stated and a plain "Add", and opens no list; both rest where no slot can keep a word', () => {
    show({ ...made(['kiln'], []), open: true })
    const field = () => host.querySelector('input')!
    expect([field().placeholder, field().disabled, add().disabled, add().hasAttribute('aria-haspopup'), field().closest('.k-input--sm') !== null]).toEqual(['a yard or a pier', false, false, false, true])
    click(add())
    expect([offered(), said]).toEqual([[], []])
    unmountAll()
    show({ ...made([], []), open: true }, true)
    expect([field().disabled, add().disabled]).toEqual([true, true])
  })

  it('draws words that are names of an object’s own parts, and a word of 199 letters, as any other word', () => {
    const odd = ['__proto__', 'constructor', 'toString', 'k'.repeat(199)]
    show(made(odd.slice(0, 2), odd.slice(2)))
    expect(chips()).toEqual(odd.slice(0, 2))
    click(add())
    expect(offered()).toEqual(odd.slice(2))
  })
})
