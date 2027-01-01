import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps, type Op } from './ops'
import { poseOfCamera } from './fittedScale'
import { smallWordsAmong, smallWordsSaid } from './smallWords'

/** What a picture says of the words of connectors that it draws too small to read. The shop is made up. */

/** So many shapes in a row, each joined to the next with a word on the line. */
function row(shapes: number, more: Op[] = []): ArchDocument {
  return applyOps(createDocument('Shop'), [
    ...Array.from({ length: shapes }, (_, at): Op => ({ op: 'addShape', id: `s${at}`, label: `Shelf ${at}`, position: { x: at * 300, z: 0 } })),
    ...Array.from({ length: shapes - 1 }, (_, at): Op => ({ op: 'connect', from: `s${at}`, to: `s${at + 1}`, label: 'fills' })),
    ...more,
  ]).doc
}

const PICTURE = { width: 1600, height: 1000, flat: true, most: 4096, stage: { width: 1600, height: 1000 }, layerNames: true }
const sizeIn = (said: string | null): number => Number(/"connectorFontSize": (\d+)/.exec(said ?? '')?.[1])

describe('the words of connectors in a picture', () => {
  it('says nothing where all of them can be read, and nothing where no connector has words', () => {
    for (const flat of [true, false]) {
      expect(smallWordsSaid(row(3), { ...PICTURE, flat })).toBeNull()
      expect(smallWordsSaid(createDocument('Shop'), { ...PICTURE, flat })).toBeNull()
    }
    const mute = row(12, Array.from({ length: 11 }, (_, at): Op => ({ op: 'updateConnector', connector: `e${at + 1}`, label: '' })))
    expect(smallWordsSaid(mute, { ...PICTURE, width: 600 })).toBeNull()
  })

  it.each([true, false])('says how high they are and the size of text that makes them large enough, which then says nothing more: flat %s', (flat) => {
    const doc = row(12)
    const said = smallWordsSaid(doc, { ...PICTURE, flat })
    expect(said).toMatch(/^The words of (11|10|[1-9]) connectors? are too small to read in this picture \(about [1-7] px high\): \{ "op": "setSettings", "connectorFontSize": \d+ \} makes them 11 px\.$/)
    const { doc: larger } = applyOps(doc, [{ op: 'setSettings', connectorFontSize: sizeIn(said) }])
    expect(smallWordsSaid(larger, { ...PICTURE, flat })).toBeNull()
    // It is found again behind what else is said with the picture.
    expect(smallWordsAmong(`Two stored pictures are not here. ${said}`)).toBe(said)
    for (const other of [undefined, 'Two stored pictures are not here.']) expect(smallWordsAmong(other)).toBeNull()
  })

  it('names a larger picture where the words would have to grow too much, and parts of the drawing where none is large enough', () => {
    const said = smallWordsSaid(row(12), { ...PICTURE, width: 400, height: 250 })
    const [, width, height] = /a picture of (\d+) x (\d+) px makes them 11 px\.$/.exec(said ?? '')!.map(Number)
    expect(width).toBeGreaterThan(1200)
    expect(smallWordsSaid(row(12), { ...PICTURE, width, height })).toBeNull()
    expect(smallWordsSaid(row(80), PICTURE)).toMatch(/: take the picture in parts \("shapes" or "layer"\)\.$/)
  })

  it('names other views in place of a size where the camera looks from so low that shapes stand before the words', () => {
    const doc = row(12)
    const from = (camera: string, width = 1600): string | null => smallWordsSaid(doc, { ...PICTURE, width, height: width / 1.6, flat: false, pose: poseOfCamera(doc, camera, undefined, PICTURE.stage)! })
    for (const width of [1600, 640]) {
      const said = from('side', width)
      expect(said).toMatch(/^The words of \d+ connectors are too small to read in this picture \(about \d px high\), and from so low a view shapes may hide them in a larger one too: take it with the camera "clearest" or in the flat view\.$/)
      expect(smallWordsAmong(`Two stored pictures are not here. ${said}`)).toBe(said)
      expect(from('iso', width)).toMatch(/ makes them 11 px\.$/)
    }
  })

  it('names a larger picture where a connector says a size of its own, which the setting would not turn', () => {
    const doc = row(3, [{ op: 'updateConnector', connector: 'e1', style: { fontSize: 4 } }])
    expect(smallWordsSaid(doc, PICTURE)).toMatch(/^The words of 1 connector are too small to read in this picture \(about \d px high\): a picture of \d+ x \d+ px makes them 11 px\.$/)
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
    const size = (more: Op[], picture = {}): number => sizeIn(smallWordsSaid(stack(more), { ...PICTURE, ...picture }))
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
    const said = (more: Op[], layerNames = true): number => sizeIn(smallWordsSaid(wide([{ op: 'setSettings', connectorFontSize: 8 }, ...more]), { ...PICTURE, flat: false, layerNames }))
    const usual = said([])
    expect(usual).toBeGreaterThan(8)
    expect(said([{ op: 'setSettings', layerFontSize: 60 }])).toBeGreaterThan(usual)
    expect(said([{ op: 'setSettings', showLayerPlanes: false }])).toBe(usual)
    expect(said([], false)).toBeLessThan(usual)
    // Whatever view the diagram opens with, a picture that asks for no camera is of the usual one.
    expect(said([{ op: 'saveView', name: 'From the street', position: [4000, 2600, 600], target: [800, 200, 100], start: true }])).toBe(usual)
  })
})
