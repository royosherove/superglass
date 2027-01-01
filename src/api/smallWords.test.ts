import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps, type Op } from './ops'
import { smallWordsAmong, wordsPictured } from './smallWords'

/** What a picture says of the words of connectors that it draws too small to read. The shop is made up. */

/** The sentence on them where the name of every shape can be read. */
const smallWordsSaid = (...asked: Parameters<typeof wordsPictured>): string | null => wordsPictured(...asked)?.said() ?? null

/** So many shapes in a row, each joined to the next with a word on the line. */
function row(shapes: number, more: Op[] = []): ArchDocument {
  return applyOps(createDocument('Shop'), [
    ...Array.from({ length: shapes }, (_, at): Op => ({ op: 'addShape', id: `s${at}`, label: `Shelf ${at}`, position: { x: at * 300, z: 0 } })),
    ...Array.from({ length: shapes - 1 }, (_, at): Op => ({ op: 'connect', from: `s${at}`, to: `s${at + 1}`, label: 'fills' })),
    ...more,
  ]).doc
}

const PICTURE = { width: 1600, height: 1000, flat: true, most: 4096, stage: { width: 1600, height: 1000 }, layerNames: true }
/** A picture that is as large as one may be asked. */
const LARGEST = { ...PICTURE, most: 1600 }
const sizeIn = (said: string | null): number => Number(/"connectorFontSize": (\d+)/.exec(said ?? '')?.[1])
const pictureIn = (said: string | null): number[] => (/a picture of (\d+) x (\d+) px/.exec(said ?? '')?.slice(1) ?? []).map(Number)

describe('the words of connectors in a picture', () => {
  it('says nothing where all of them can be read, and nothing where no connector has words', () => {
    for (const flat of [true, false]) {
      expect(smallWordsSaid(row(3), { ...PICTURE, flat })).toBeNull()
      expect(smallWordsSaid(createDocument('Shop'), { ...PICTURE, flat })).toBeNull()
    }
    const mute = row(12, Array.from({ length: 11 }, (_, at): Op => ({ op: 'updateConnector', connector: `e${at + 1}`, label: '' })))
    expect(smallWordsSaid(mute, { ...PICTURE, width: 600 })).toBeNull()
  })

  it.each([true, false])('says how high they are and the size of a picture that makes them large enough, which then says nothing more: flat %s', (flat) => {
    const doc = row(12)
    const said = smallWordsSaid(doc, { ...PICTURE, flat })
    expect(said).toMatch(/^The words of (11|10|[1-9]) connectors? are too small to read in this picture \(about [1-7] px high\): a picture of \d+ x \d+ px makes them 11 px\.$/)
    const [width, height] = pictureIn(said)
    expect(smallWordsSaid(doc, { ...PICTURE, flat, width, height })).toBeNull()
    // It is found again behind what else is said with the picture.
    expect(smallWordsAmong(`Two stored pictures are not here. ${said}`)).toBe(said)
    for (const other of [undefined, 'Two stored pictures are not here.']) expect(smallWordsAmong(other)).toBeNull()
  })

  it('names a picture in which they can just be read where one that makes them 11 px may not be asked', () => {
    const doc = row(12)
    const [most] = pictureIn(smallWordsSaid(doc, PICTURE))
    const said = smallWordsSaid(doc, { ...PICTURE, most: most - 100 })
    expect(said).toMatch(/: a picture of \d+ x \d+ px makes them readable\.$/)
    const [width, height] = pictureIn(said)
    expect(width).toBeLessThan(most)
    expect(smallWordsSaid(doc, { ...PICTURE, width, height })).toBeNull()
  })

  it.each([true, false])('names a larger text of the drawing only where no larger picture may be asked, with the room that it may take: flat %s', (flat) => {
    const doc = row(12)
    const said = smallWordsSaid(doc, { ...LARGEST, flat })
    expect(said).toMatch(/: \{ "op": "setSettings", "connectorFontSize": \d+ \} makes them 11 px and changes the drawing: labels may then need more room\.$/)
    const { doc: larger } = applyOps(doc, [{ op: 'setSettings', connectorFontSize: sizeIn(said) }])
    expect(smallWordsSaid(larger, { ...LARGEST, flat })).toBeNull()
  })

  it('never says that they are as high as what can be read', () => {
    const heights = Array.from({ length: 40 }, (_, at) => smallWordsSaid(row(6), { ...PICTURE, width: 800 + at * 20 }))
    expect(heights.some((said) => said?.includes('(about 7 px high)'))).toBe(true)
    for (const said of heights) expect(said ?? '').not.toContain('(about 8 px high)')
  })

  it('names parts of the drawing where no picture is large enough and the text would have to grow too much', () => {
    expect(smallWordsSaid(row(80), PICTURE)).toMatch(/: take the picture in parts \("shapes" or "layer"\)\.$/)
  })

  it('says the step that it is given in place of its own', () => {
    const said = wordsPictured(row(12), { ...PICTURE, flat: false })!.said('take it from above.')
    expect(said).toMatch(/^The words of \d+ connectors are too small to read in this picture \(about \d px high\): take it from above\.$/)
    expect(smallWordsAmong(`Two stored pictures are not here. ${said}`)).toBe(said)
  })

  it('names no larger text where a connector says a size of its own, which the setting would not turn', () => {
    const doc = row(3, [{ op: 'updateConnector', connector: 'e1', style: { fontSize: 4 } }])
    expect(smallWordsSaid(doc, PICTURE)).toMatch(/^The words of 1 connector are too small to read in this picture \(about \d px high\): a picture of \d+ x \d+ px makes them 11 px\.$/)
    expect(smallWordsSaid(doc, LARGEST)).toMatch(/: take the picture in parts \("shapes" or "layer"\)\.$/)
  })

  it('reckons a flat picture as it lays the layers: one over another, or apart with the names of the layers beside the rows', () => {
    const stack = (more: Op[]): ArchDocument =>
      applyOps(createDocument('Bakery'), [
        { op: 'updateLayer', layer: 'Layer 1', name: 'Customer channels of every branch' },
        ...['Bakery kitchen', 'Suppliers'].map((name): Op => ({ op: 'addLayer', name })),
        ...['Customer channels of every branch', 'Bakery kitchen', 'Suppliers'].flatMap((layer, row) => [0, 1].map((at): Op => ({ op: 'addShape', id: `t${row}${at}`, label: `Table ${row}${at}`, layer, position: { x: at * 900, z: 0 } }))),
        ...[0, 1, 2].map((row): Op => ({ op: 'connect', from: `t${row}0`, to: `t${row}1`, label: 'passes on' })),
        { op: 'setSettings', connectorFontSize: 5 },
        ...more,
      ]).doc
    const size = (more: Op[], picture = {}): number => sizeIn(smallWordsSaid(stack(more), { ...LARGEST, ...picture }))
    const APART: Op[] = [{ op: 'setSettings', layersApart: true }]
    const over = size([])
    const bare = size(APART, { layerNames: false })
    const named = size(APART)
    expect(over).toBeGreaterThan(5)
    // The rows are wide, so the names at their left take of the width that the drawing had alone.
    expect(bare).toBe(over)
    expect(named).toBeGreaterThan(bare)
    // In a low picture it is the height that the rows take, and laid apart they are three.
    const low = (more: Op[]): number => size([{ op: 'setSettings', connectorFontSize: 10 }, ...more], { height: 300, layerNames: false })
    expect(low([])).toBeNaN()
    expect(low(APART)).toBeGreaterThan(10)
  })

  it('reckons a 3D picture with all that it holds: the names of the layers, and the sheets also where they are hidden', () => {
    const wide = (more: Op[]): ArchDocument =>
      applyOps(createDocument('Bakery'), [
        { op: 'updateLayer', layer: 'Layer 1', name: 'Customer channels of every branch in the town' },
        ...['Bakery kitchen', 'Suppliers'].map((name): Op => ({ op: 'addLayer', name })),
        ...Array.from({ length: 5 }, (_, at): Op => ({ op: 'addShape', id: `t${at}`, label: `Table ${at}`, layer: 'Bakery kitchen', position: { x: at * 420, z: (at % 2) * 260 } })),
        ...Array.from({ length: 4 }, (_, at): Op => ({ op: 'connect', from: `t${at}`, to: `t${at + 1}`, label: 'passes on' })),
        ...more,
      ]).doc
    const said = (more: Op[], layerNames = true): number => sizeIn(smallWordsSaid(wide([{ op: 'setSettings', connectorFontSize: 8 }, ...more]), { ...LARGEST, flat: false, layerNames }))
    const usual = said([])
    expect(usual).toBeGreaterThan(8)
    expect(said([{ op: 'setSettings', layerFontSize: 60 }])).toBeGreaterThan(usual)
    expect(said([{ op: 'setSettings', showLayerPlanes: false }])).toBe(usual)
    expect(said([], false)).toBeLessThan(usual)
    // Whatever view the diagram opens with, a picture that asks for no camera is of the usual one.
    expect(said([{ op: 'saveView', name: 'From the street', position: [4000, 2600, 600], target: [800, 200, 100], start: true }])).toBe(usual)
  })
})
