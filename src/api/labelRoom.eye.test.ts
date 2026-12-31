import { beforeEach, describe, expect, it, vi } from 'vitest'
import { exactRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { checkSteps } from './checkBound'
import { eyeIn3d, hiddenIn3d } from './hiddenIn3d'
import { labelsApart } from './labelRoom'
import { PICTURE_SIZE } from './pictureNames'

/** The places that take labels apart are looked for with the eye of the 3D view alone: what hides what is not asked. */

const { asked } = vi.hoisted(() => ({ asked: { times: 0 } }))
vi.mock('../geometry/lineOfSight', async (original) => {
  const real = await original<typeof import('../geometry/lineOfSight')>()
  return { ...real, standsBefore: (...of: Parameters<typeof real.standsBefore>) => (asked.times++, real.standsBefore(...of)) }
})
beforeEach(() => void (asked.times = 0))

/** A bakery whose two orders run close beside each other, each with its words in the middle. */
function bakery(): ArchDocument {
  const doc = createDocument('Bakery')
  const put = (id: string, x: number, z: number): void => void (doc.nodes[id] = createNode({ id, kind: 'box', layerId: doc.layers[0].id, label: id, x, z, size: { width: 120, depth: 16, height: 80 } }))
  for (const [id, x, z] of [['oven', 0, 0], ['shop', 700, 0], ['mixer', 0, 17], ['van', 700, 17]] as const) put(id, x, z)
  doc.edges.bread = createEdge({ id: 'bread', source: 'oven', target: 'shop', label: 'bread for the morning', routing: 'straight' })
  doc.edges.cakes = createEdge({ id: 'cakes', source: 'mixer', target: 'van', label: 'cakes for the evening', routing: 'straight' })
  return doc
}

describe('labels that are taken apart', () => {
  it('are, and no line of sight is asked for', () => {
    expect(labelsApart(bakery(), () => true, 1, checkSteps())).toHaveLength(1)
    expect(asked.times).toBe(0)
    hiddenIn3d(bakery(), exactRoutes(bakery()), PICTURE_SIZE)
    expect(asked.times).toBeGreaterThan(0)
  })

  it('are seen with the eye that the check looks with, in every example', () => {
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      const [one, other] = [eyeIn3d(doc, exactRoutes(doc), PICTURE_SIZE), hiddenIn3d(doc, exactRoutes(doc), PICTURE_SIZE).eye]
      const places = [{ x: 0, y: 0, z: 0 }, { x: 300, y: 40, z: -200 }]
      expect([id, places.map((at) => one?.seen(at))]).toEqual([id, places.map((at) => other?.seen(at))])
    }
  })
})
