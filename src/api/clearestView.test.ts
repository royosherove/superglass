import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { checkReport, describeCheck } from './check'
import { asksClearest, clearestSaid, clearestView } from './clearestView'
import { heightOfPicture } from './heightOfPicture'
import { applyOps } from './ops'
import { PICTURE_SIZE } from './pictureNames'

/** The camera of a picture from which the least is hidden. The shop is made up. */

/** A basket, and a rack of this height that stands before it from the usual view. */
function shop(height: number): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const layerId = doc.layers[0].id
  const put = (id: string, label: string, x: number, z: number, high: number): void => void (doc.nodes[id] = createNode({ id, kind: 'box', label, layerId, x, z, size: { width: 160, depth: 96, height: high } }))
  put('basket', 'Basket', 0, 0, 40)
  put('rack', 'Rack', 112, 160, height)
  doc.edges.e1 = createEdge({ id: 'e1', source: 'basket', target: 'rack' })
  return doc
}

describe('the clearest view of a drawing', () => {
  it('is the usual one where nothing is hidden from there', () => {
    const taken = clearestView(shop(40), PICTURE_SIZE)!
    expect([taken.faults, taken.usual, taken.partly, taken.partlyUsual]).toEqual([0, 0, 0, 0])
    expect(clearestSaid(taken)).toBe('Taken from the usual view: no shape, name or label is hidden or crossed there. To keep it: {"op":"saveView","name":"Clear view","look":"iso"}')
  })

  it('is another where that hides less, the same one every time, and nothing of the drawing changes', () => {
    const doc = shop(200)
    const before = structuredClone(doc)
    const taken = clearestView(doc, PICTURE_SIZE)!
    expect(taken.usual).toBeGreaterThan(0)
    expect(taken.faults).toBeLessThan(taken.usual)
    expect(clearestView(doc, PICTURE_SIZE)).toEqual(taken)
    expect(doc).toEqual(before)
  })

  it('is another too where the usual view hides a part of a shape and no more', () => {
    const doc = shop(80)
    const taken = clearestView(doc, PICTURE_SIZE)!
    expect([taken.usual, taken.partlyUsual]).toEqual([0, 1])
    expect(taken.partly).toBe(0)
    expect(clearestSaid(taken)).toContain('hidden or crossed: 0 there, 0 from the usual view; shapes partly behind others: 0 there, 1 from the usual view.')
    expect(checkReport(doc).notes).toBeUndefined()
  })

  it('is said with the operation that keeps it, and a drawing that opens with that view hides no more', () => {
    const doc = shop(200)
    const taken = clearestView(doc, PICTURE_SIZE)!
    const said = clearestSaid(taken)
    expect(said).toMatch(/^Taken from \d+ degrees round( to the left)?, \d+ up(, without perspective)?\. Shapes, names and labels hidden or crossed: 0 there, \d+ from the usual view(; shapes partly behind others: \d+ there, \d+ from the usual view)?\. To keep it: \{"op":"saveView"/)
    const kept = applyOps(doc, [JSON.parse(said.slice(said.indexOf('{')))]).doc
    expect(kept.views.map(({ name }) => name)).toEqual(['Clear view'])
    kept.views[0].start = true
    expect(checkReport(doc).notes).toBeDefined()
    expect(checkReport(kept).notes).toBeUndefined()
  })

  it('names the diagram inside a shape that the picture is of', () => {
    expect(clearestSaid(clearestView(shop(200), PICTURE_SIZE)!, 'g1')).toMatch(/"diagram":"g1"\}$/)
  })

  it('keeps the projection that was asked', () => {
    for (const projection of ['perspective', 'orthographic'] as const) expect(clearestView(shop(200), PICTURE_SIZE, projection)!.pose.projection).toBe(projection)
  })

  it('is nothing for a drawing with nothing in it', () => {
    expect(clearestView(createDocument('Bakery'), PICTURE_SIZE)).toBeNull()
  })

  it('is asked by its word in any case, and a saved view of that name is that saved view', () => {
    const { pose } = clearestView(shop(40), PICTURE_SIZE)!
    expect(asksClearest(' Clearest ', [])).toBe(true)
    expect(asksClearest('iso', [])).toBe(false)
    expect(asksClearest('clearest', [{ id: 'v1', name: 'Clearest', pose }])).toBe(false)
  })
})

describe('what names the camera "clearest"', () => {
  it('is a check with a note of 3D that another side may not have, and no other', () => {
    expect(describeCheck(checkReport(shop(200)))).toContain('\nA picture with the camera "clearest" looks from where the least is hidden in 3D.\nChecked 1 diagram:')
    expect(describeCheck(checkReport(shop(40)))).not.toContain('clearest')
  })

  it('is a height that fits the drawing: that of the view it takes', () => {
    const doc = shop(200)
    const { pose } = clearestView(doc, PICTURE_SIZE)!
    const kept: ArchDocument = { ...doc, views: [{ id: 'v1', name: 'Kept', pose }] }
    expect(heightOfPicture(doc, null, 1600, { flat: false, camera: 'clearest' })).toBe(heightOfPicture(kept, null, 1600, { flat: false, camera: 'Kept' }))
    expect(heightOfPicture(doc, null, 1600, { flat: false, camera: 'clearest' })).not.toBe(heightOfPicture(doc, null, 1600, { flat: false }))
  })
})
