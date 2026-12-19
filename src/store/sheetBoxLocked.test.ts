import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import { keepSheetBox, sheetBoxKept } from '../model/layerSheet'
import type { ArchDocument } from '../model/types'
import { useDoc } from './docStore'

/** Two layers that each keep a size of their sheet; the upper one is locked. */
function drawing(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Open', 0, 'open'), { ...createLayer('Shut', 1, 'shut'), locked: true }]
  doc.groundLayerId = 'open'
  for (const layer of doc.layers) keepSheetBox(layer, { x: 0, z: 0, width: 1200, depth: 800 })
  return doc
}

const store = () => useDoc.getState()
const kept = (id: string) => sheetBoxKept(store().doc.layers.find((layer) => layer.id === id)!)

beforeEach(() => store().setDocument(drawing()))

describe('the step of the store that keeps the box of the sheet of a layer', () => {
  it('writes another box onto an unlocked layer and none onto a locked one', () => {
    const box = { x: 40, z: -20, width: 600, depth: 400 }
    store().keepLayerSheetBox(['open', 'shut'], box)
    expect(kept('open')).toEqual(box)
    expect(kept('shut')).toEqual({ x: 0, z: 0, width: 1200, depth: 800 })
  })

  it('takes the kept box from no locked layer, and is no step of Undo where every layer asked is locked', () => {
    const before = store().doc
    const steps = store().past.length
    store().keepLayerSheetBox(['shut'], null)
    expect(store().doc).toBe(before)
    expect(store().past.length).toBe(steps)
  })
})
