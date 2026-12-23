import { describe, expect, it } from 'vitest'
import { LAYER_NOT_SHOWN, LAYER_SHOWN_ALONE } from '../../factory/words/leanLines'
import { createLayer } from '../../model/defaults'
import { layersNamed } from '../../model/testing/storeyStack'
import type { Layer } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { onSameFloorAs, rowSummary } from '../layers/layerMath'
import { labelInParts, layerRows, notShownNow } from './layerRows'

/*
 * The rows of the list of layers that the layer's button of the simple UI's (UI-v2's) foot line opens, and the
 * button's own name in the parts that the line's forms draw. Pure: the layers and what the window knows of
 * them are handed in.
 */

const BASE = createLayer('Delivery', 0, 'base')
const MID = createLayer('Agents', 1, 'mid')
const TOP = createLayer('  ', 2, 'top')
const on = (layerId: string) => ({ layerId })
const NODES = { a: on('base'), b: on('base'), c: on('base'), m: on('mid') }
const rows = (layers: Layer[], notShown: string[] = [], inHand = 'mid', alone: string | null = null, hiddenHere: string[] = []) =>
  layerRows({ layers, nodes: NODES, inHand, notShown: new Set(notShown), hiddenHere, alone })

describe('the rows of the list of layers', () => {
  it('makes every layer a row, the top one first, with its name, its colour, the count of its shapes in words and whether it is in hand', () => {
    expect(rows([BASE, MID, TOP])).toEqual([
      { id: 'top', name: 'Unnamed layer', color: TOP.color, inHand: false, says: 'no shapes', hidden: false, hiddenHere: false, locked: false, alone: false },
      { id: 'mid', name: 'Agents', color: MID.color, inHand: true, says: '1 shape', hidden: false, hiddenHere: false, locked: false, alone: false },
      { id: 'base', name: 'Delivery', color: BASE.color, inHand: false, says: '3 shapes', hidden: false, hiddenHere: false, locked: false, alone: false },
    ])
  })

  it('says of each row whether its eye is closed and whether it is locked, for the words of its two buttons; and of the one layer that is shown alone “(shown alone)”, whatever else is so of it', () => {
    const read = rows([{ ...BASE, visible: false }, { ...MID, locked: true }, { ...TOP, visible: false }], ['mid'], 'mid', 'mid')
    expect(read.map((row) => [row.id, row.hidden, row.locked, row.alone, row.says])).toEqual([
      ['top', true, false, false, 'no shapes (hidden)'],
      ['mid', false, true, true, `1 shape ${LAYER_SHOWN_ALONE}`],
      ['base', true, false, false, '3 shapes (hidden)'],
    ])
  })

  it('says “(not shown)” after the count of a layer that stands above a pinned cut or that an agent set aside; a closed eye and a lock are said in the house’s own words, and a closed eye is said before anything else', () => {
    const said = (layers: Layer[], notShown: string[] = []) => rows(layers, notShown).map((row) => row.says)
    expect(said([BASE, MID, TOP], ['top', 'mid'])).toEqual([`no shapes ${LAYER_NOT_SHOWN}`, `1 shape ${LAYER_NOT_SHOWN}`, '3 shapes'])
    expect(said([{ ...BASE, visible: false }, { ...MID, locked: true }, TOP])).toEqual(['no shapes', '1 shape (locked)', '3 shapes (hidden)'])
    expect(said([{ ...BASE, locked: true }, { ...MID, visible: false }], ['base', 'mid'])).toEqual(['1 shape (hidden)', `3 shapes ${LAYER_NOT_SHOWN}`])
  })
})

describe('a row of a layer that stands beside another', () => {
  /** What each row says of a floor, the top row first: nothing where the row bears no such word. */
  const floors = (layers: Layer[]) => rows(layers).map((row) => [row.id, row.floor])

  it('names the layer that it stands beside, in a storey of two and in a storey of three; the row of that layer and of a layer alone on its storey bear no word of a floor', () => {
    expect(floors(layersNamed('Yard', 'Barn+', 'Loft'))).toEqual([['Loft', undefined], ['Barn', onSameFloorAs('Yard')], ['Yard', undefined]])
    expect(floors(layersNamed('Cellar', 'Yard', 'Barn+', 'Shed+'))).toEqual([['Shed', onSameFloorAs('Yard')], ['Barn', onSameFloorAs('Yard')], ['Yard', undefined], ['Cellar', undefined]])
  })

  it('names an unnamed layer as the house names one', () => {
    expect(floors(layersNamed('  ', 'Barn+'))).toEqual([['Barn', onSameFloorAs('Unnamed layer')], ['  ', undefined]])
  })

  it('bears the word on 0 rows of a list with no layer beside another, and on 0 rows of every shipped example', () => {
    const bearing = (layers: Layer[]) => rows(layers).filter((row) => 'floor' in row).length
    expect(bearing([BASE, MID, TOP])).toBe(0)
    const shipped = SAMPLES.map(({ id }) => bearing(loadSample(id)!.layers))
    expect(shipped.length).toBeGreaterThan(20)
    expect(shipped.filter((count) => count > 0)).toEqual([])
  })

  it('says what it said of the count, a closed eye, a lock, a layer not shown and a layer shown alone, to the letter, beside the word of the floor', () => {
    const [yard, barn] = layersNamed('Yard', 'Barn+')
    const read = (layer: Layer, notShown: string[] = [], alone: string | null = null) => {
      const [row] = rows([yard, layer], notShown, 'Yard', alone)
      return [row.says, row.floor]
    }
    const floor = onSameFloorAs('Yard')
    expect(read(barn)).toEqual(['no shapes', floor])
    expect(read({ ...barn, visible: false })).toEqual(['no shapes (hidden)', floor])
    expect(read({ ...barn, locked: true })).toEqual(['no shapes (locked)', floor])
    expect(read(barn, ['Barn'])).toEqual([`no shapes ${LAYER_NOT_SHOWN}`, floor])
    expect(read(barn, [], 'Barn')).toEqual([`no shapes ${LAYER_SHOWN_ALONE}`, floor])
  })

  it('says the words that the Layers panel reads out of such a row', () => {
    const [, row] = rows(layersNamed('Yard', 'Barn+', 'Loft'))
    expect(row.floor).toBe('on the same floor as Yard')
    expect(rowSummary('Barn', 0, { beside: 'Yard' }).split(', ')).toContain(row.floor)
  })
})

describe('a row of a layer that is hidden here', () => {
  it('can be brought back where its eye is open and it is not the layer shown alone; a layer above a pinned cut cannot, and a closed eye is a closed eye', () => {
    const read = (layers: Layer[], alone: string | null = null) => rows(layers, ['top', 'mid'], 'base', alone, ['mid']).map((row) => [row.id, row.hiddenHere, row.says])
    expect(read([BASE, MID, TOP])).toEqual([
      ['top', false, `no shapes ${LAYER_NOT_SHOWN}`],
      ['mid', true, `1 shape ${LAYER_NOT_SHOWN}`],
      ['base', false, '3 shapes'],
    ])
    expect(read([BASE, { ...MID, visible: false }, TOP])[1]).toEqual(['mid', false, '1 shape (hidden)'])
    expect(read([BASE, MID, TOP], 'mid')[1]).toEqual(['mid', false, `1 shape ${LAYER_SHOWN_ALONE}`])
  })
})

describe('what the chip of shapes that are not shown counts', () => {
  const now = (layers: Layer[], shownIds: string[] | null = null, aside: string[] = [], eyes = true) => notShownNow({ layers, nodes: NODES, shownIds, aside, eyes })

  it('counts the shapes of the layers whose eye is closed and names those layers, the lowest first; a closed eye over no shape counts for nothing and is not named; with every eye open and no “show only” all are shown', () => {
    expect(now([BASE, MID, TOP])).toEqual({ shown: null, hidden: [], aside: 0 })
    expect(now([BASE, { ...MID, visible: false }, TOP])).toEqual({ shown: 3, hidden: ['Agents'], aside: 0 })
    expect(now([{ ...BASE, visible: false }, { ...MID, visible: false }, TOP])).toEqual({ shown: 0, hidden: ['Delivery', 'Agents'], aside: 0 })
    expect(now([BASE, MID, { ...TOP, visible: false }])).toEqual({ shown: null, hidden: [], aside: 0 })
  })

  it('counts a shape once where a person shows only some and a layer’s eye is closed too; a shape that is no longer in the drawing is not counted', () => {
    expect(now([BASE, { ...MID, visible: false }, TOP], ['a', 'm'])).toEqual({ shown: 1, hidden: ['Agents'], aside: 0 })
    expect(now([BASE, MID, TOP], ['a', 'b', 'gone'])).toEqual({ shown: 2, hidden: [], aside: 0 })
  })

  it('counts the layers an agent set aside, but not one that the sentence already names as hidden, nor one that is no longer in the drawing; and counts no closed eye where it is told not to (a phase holds the stage)', () => {
    expect(now([BASE, { ...MID, visible: false }, TOP], null, ['mid', 'top', 'gone'])).toEqual({ shown: 3, hidden: ['Agents'], aside: 1 })
    expect(now([BASE, { ...MID, visible: false }, TOP], ['a'], ['mid'], false)).toEqual({ shown: 1, hidden: [], aside: 1 })
  })
})

describe('the name of the layer in hand, in the parts the foot line draws', () => {
  it('cuts a name to six letters, with no space left before the “…” that the line draws for the rest; a name of seven letters or fewer is whole; what the house says after a name is never cut, and the three parts together are the house’s label', () => {
    expect(labelInParts(BASE)).toEqual({ head: 'Delive', rest: 'ry', state: '' })
    expect(labelInParts(MID)).toEqual({ head: 'Agents', rest: '', state: '' })
    expect(labelInParts(createLayer('Storage', 0))).toEqual({ head: 'Storage', rest: '', state: '' })
    expect(labelInParts(createLayer('Layer 12', 0))).toEqual({ head: 'Layer', rest: ' 12', state: '' })
    expect(labelInParts({ ...BASE, visible: false })).toEqual({ head: 'Delive', rest: 'ry', state: ' (hidden)' })
    expect(labelInParts({ ...MID, locked: true })).toEqual({ head: 'Agents', rest: '', state: ' (locked)' })
    expect(labelInParts(TOP)).toEqual({ head: 'Unname', rest: 'd layer', state: '' })
  })
})
