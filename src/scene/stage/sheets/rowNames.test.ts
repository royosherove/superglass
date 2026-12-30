import { afterEach, describe, expect, it } from 'vitest'
import { FIRST_LAYER_NAME } from '../../../model/defaults'
import { laidApart, liesApart, openLaidApart } from '../../../model/layersApart'
import { bakeryStack } from '../../../model/testing/bakeryStack'
import type { ArchDocument } from '../../../model/types'
import { keepLayerNames, rowNamesOnPage } from './nameTabs'
import { ROW_NAME, rowNameGrowth, rowNames, rowNamesBox } from './rowNames'

/** The bakery as the flat view has it, changed first by `change`. */
function page(change: (doc: ArchDocument) => void = () => {}): ArchDocument {
  const doc = bakeryStack()
  change(doc)
  return openLaidApart(doc)
}
const layer = (doc: ArchDocument, id: string) => doc.layers.find((one) => one.id === id)!
const said = (doc: ArchDocument) => rowNames(doc).map(({ text }) => text)
const letters = (...codes: number[]) => String.fromCodePoint(...codes)

afterEach(() => keepLayerNames(true))

describe('the names of the layers on a page that lays them apart', () => {
  it('stand level with the middle of their rows, from the top', () => {
    expect(rowNames(page()).map(({ layer: id, text, middle }) => [id, text, middle])).toEqual([['Shop', 'Shop', 100], ['Kitchen', 'Kitchen', 540], ['Stores', 'Stores', 980]])
  })

  it('leave out the name that a first layer has by itself, a layer that is hidden and one with no shape', () => {
    expect(said(page((doc) => void (layer(doc, 'Stores').name = FIRST_LAYER_NAME)))).toEqual(['Shop', 'Kitchen'])
    expect(said(page((doc) => void (layer(doc, 'Shop').visible = false)))).toEqual(['Kitchen', 'Stores'])
    expect(said(page((doc) => void doc.layers.push({ ...layer(doc, 'Shop'), id: 'Attic', name: 'Attic' })))).toEqual(['Shop', 'Kitchen', 'Stores'])
  })

  it('are none where one row alone is there, and none where the rows overlap', () => {
    expect(said(page((doc) => void doc.layers.forEach((one) => (one.visible = one.id === 'Shop'))))).toEqual([])
    expect(said(bakeryStack(false))).toEqual([])
  })

  it('share a row from left to right where layers of one floor lie side by side, and have one each where they lie one under the other', () => {
    const beside = (across: number, down: number) =>
      page((doc) => {
        doc.layers.push({ ...layer(doc, 'Shop'), id: 'Terrace', name: 'Terrace', beside: true } as ArchDocument['layers'][number])
        const table = structuredClone(doc.nodes.Shop1)
        doc.nodes.Table = { ...table, id: 'Table', layerId: 'Terrace', position: { x: across, z: down } }
      })
    expect(said(beside(-400, 0))).toEqual(['Terrace, Shop', 'Kitchen', 'Stores'])
    expect(said(beside(0, 500))).toEqual(['Shop', 'Terrace', 'Kitchen', 'Stores'])
  })

  it('are one line, cut with a mark where they are longer than a name may be', () => {
    const [long] = rowNames(page((doc) => void (layer(doc, 'Shop').name = 'Everything that a guest meets\nbetween the door, the counter and the garden')))
    expect(long.text).toMatch(/^Everything that a guest meets between .*…$/)
    expect(long.width).toBeLessThanOrEqual(ROW_NAME.widest)
    const hebrew = letters(0x5de, 0x5d8, 0x5d1, 0x5d7)
    expect(said(page((doc) => void (layer(doc, 'Kitchen').name = hebrew)))).toContain(hebrew)
  })

  it('grow where they would be too small to read, away from the drawing and never into one another', () => {
    const names = rowNames(page())
    expect(rowNameGrowth(names, 2)).toBe(1)
    const grown = rowNameGrowth(names, 0.25)
    expect(grown * ROW_NAME.fontSize * 0.25).toBeCloseTo(12)
    const [usual, large] = [1, grown].map((growth) => rowNamesBox(names, -80, growth)!)
    expect(usual.maxX).toBe(-80 - ROW_NAME.gap)
    expect(large.maxX).toBe(usual.maxX)
    expect(large.minX).toBeLessThan(usual.minX)
    const close = names.map((name, at) => ({ ...name, middle: at * 20 }))
    expect(rowNameGrowth(close, 0.1) * ROW_NAME.fontSize).toBeLessThan(20)
  })

  it('are on the page by the setting and by the copy that is laid, unless the person keeps no names without sheets', () => {
    const doc = bakeryStack()
    expect([doc, openLaidApart(doc), laidApart(doc), bakeryStack(false)].map(rowNamesOnPage)).toEqual([true, true, true, false])
    keepLayerNames(false)
    expect(rowNamesOnPage(doc)).toBe(false)
    expect(liesApart(doc)).toBe(true)
  })
})
