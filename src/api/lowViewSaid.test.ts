import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, SavedView } from '../model/types'
import { checkAnswered, describeCheck } from './check'
import { LOW_VIEW } from './clearestView'

/** What the check of a drawing says that opens with a view from near the ground. The bakery is made up. */

/** A bakery that opens with a view from so many degrees over the ground. */
function opensFrom(up: number, names = ['Counter', 'Oven']): ArchDocument {
  const doc = createDocument('Bakery')
  names.forEach((label, at) => {
    doc.nodes[`s${at}`] = createNode({ id: `s${at}`, kind: 'box', label, layerId: doc.layers[0].id, x: at * 600, z: 0 })
  })
  const rad = (up * Math.PI) / 180
  const view: SavedView = { id: 'v1', name: 'Shop window', start: true, pose: { position: [300, 2000 * Math.sin(rad), 2000 * Math.cos(rad)], target: [300, 0, 0], projection: 'perspective', zoom: 1 } }
  return { ...doc, views: [view] }
}
const said = (doc: ArchDocument): string => describeCheck(checkAnswered(doc))

describe('the check of a drawing that opens with a low view', () => {
  it('says that names are not judged from there, and names the camera that looks from where the least is hidden', () => {
    expect(LOW_VIEW).toBe('Names are not judged from so low a view. A picture with the camera "clearest" looks from where the least is hidden.')
    for (const up of [2, 12, 25]) {
      expect(said(opensFrom(up))).toContain(`Judged in the flat view. ${LOW_VIEW}`)
      expect(checkAnswered(opensFrom(up)).checked[0]).toMatchObject({ low: true })
    }
  })

  it('says nothing of it for a view that is judged, one from straight above, or a drawing with one name', () => {
    for (const doc of [opensFrom(27), opensFrom(90), opensFrom(12, ['Counter']), opensFrom(12, ['Counter', ' '])]) {
      expect(said(doc)).not.toContain('so low a view')
      expect(checkAnswered(doc).checked[0]).not.toHaveProperty('low')
    }
    expect(said(opensFrom(90))).toContain('In 3D: look at a picture.')
  })
})
