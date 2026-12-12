import { describe, expect, it } from 'vitest'
import type { Pack } from '../../extend/packs/client'
import { newPacks } from './newPacks'

const pack = (id: string, over: Partial<Pack> = {}): Pack => ({ id, name: id, byHand: true, icons: ['a.svg'], shapes: [], mark: `mark of ${id}`, left: [], faults: [], ...over })
const folders = (...ids: string[]): ReadonlySet<string> => new Set(ids)
const ids = (packs: readonly Pack[]): string[] => packs.map((one) => one.id)

describe('the packs that are new since the list before', () => {
  it('answers a pack whose folder the list before did not hold', () => {
    expect(ids(newPacks(folders('one'), [pack('one'), pack('two')]))).toEqual(['two'])
  })

  it('answers no pack whose folder stood in the list before, whatever its mark', () => {
    expect(newPacks(folders('one'), [pack('one', { mark: 'another mark', icons: ['a.svg', 'b.svg'] })])).toEqual([])
  })

  it('answers no pack that has a fault', () => {
    expect(newPacks(folders(), [pack('one', { faults: ['Its file pack.json is no JSON.'] })])).toEqual([])
  })

  it('answers no pack that brings no icon and no shape', () => {
    expect(newPacks(folders(), [pack('one', { icons: [], shapes: [], left: ['Left out: a.png is no SVG.'] })])).toEqual([])
  })

  it('answers a pack that brings shapes and no icon', () => {
    expect(ids(newPacks(folders(), [pack('one', { icons: [], shapes: ['gate'] })]))).toEqual(['one'])
  })

  it('answers nothing for a pack that went', () => {
    expect(newPacks(folders('one', 'two'), [pack('one')])).toEqual([])
  })

  it('answers two new packs in the order of the list', () => {
    expect(ids(newPacks(folders('b'), [pack('c'), pack('b'), pack('a')]))).toEqual(['c', 'a'])
  })

  it('answers nothing while no list came before: the packs that stand as the page starts are not new', () => {
    expect(newPacks(null, [pack('one'), pack('two')])).toEqual([])
  })

  it('answers a pack again that the list before no longer held, though an earlier list held it', () => {
    // Three lists: "two" stood, went, and stands again. Only the list before the last is asked.
    expect(newPacks(folders('one', 'two'), [pack('one')])).toEqual([])
    expect(ids(newPacks(folders('one'), [pack('one'), pack('two')]))).toEqual(['two'])
  })
})
