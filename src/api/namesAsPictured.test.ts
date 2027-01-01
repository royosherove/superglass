import { describe, expect, it } from 'vitest'
import { exactRoutes } from '../geometry/routing'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { loadSample } from '../samples'
import { hiddenIn3d, USUAL } from './hiddenIn3d'
import { opened, PICTURE_SIZE, tooSmall } from './pictureNames'

/*
 * The names that a picture of the whole drawing leaves out, as the page draws it, and what is reckoned of them. What
 * stands here for the page was read from its own pictures of these examples (e2e/names-own-frame.spec.ts reads one so).
 */

const inWindow = (id: string): ArchDocument => {
  const view = opened(loadSample(id)!, null)!
  return { ...view, settings: { ...view.settings, labelMode: 'billboard' } }
}

/** The names that no plate shows and that are hidden or too small to read, seen from so far round of the usual side. */
const leftOut = (view: ArchDocument, round = 0): string[] => {
  const seen = hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE, round === 0 ? undefined : { ...USUAL, round: USUAL.round + round })
  return [...seen.hidden.map(({ name }) => name), ...tooSmall(seen.small()).map(({ node }) => node)].map(({ label }) => label).sort()
}

describe('the names that a picture leaves out', () => {
  it.each([
    ['ransomware-in-a-cloud-account', 0, ['Ransomware']],
    ['data-leaves-through-a-staff-account', 315, ['Data taken out']],
    ['stolen-access-key', 135, ['Watch for 30 minutes']],
    ['from-production', 135, ['Alarm']],
  ])('are told of %s, %s degrees round, and no other', (id, round, names) => {
    expect(leftOut(inWindow(id), round)).toEqual(names)
  })

  it('are none where the picture, which frames the drawing closer than the view, has room beside each shape', () => {
    const pose: CameraPose = { position: [-1488, 1402, -1442], target: [42, -113, 88], projection: 'perspective', zoom: 1 }
    const view = { ...inWindow('layered-system'), views: [{ id: 'v', name: 'Back left', start: true as const, pose }] }
    const { hidden, small, lying } = hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE)
    expect([hidden, small(), [...lying()]]).toEqual([[], [], []])
  })

  it('are told as well where the name stands over its shape and faces the camera', () => {
    expect(leftOut(inWindow('c4-in-layers'))).toEqual([expect.stringMatching(/^Dock\n/)])
    expect(leftOut(inWindow('data-flows'))).toEqual(['A01', 'A02'])
  })

  it('are few or many by how close the boxes stand whose names face the camera, and none that is large enough on its tag', () => {
    const boxes = (row: number, fontSize: number): ArchDocument => {
      const doc = createDocument('Depot')
      for (let at = 0; at < row * row; at++) doc.nodes[`b${at}`] = createNode({ id: `b${at}`, kind: 'box', label: `Goods bay ${at}`, layerId: doc.layers[0].id, x: (at % row) * 220, z: Math.floor(at / row) * 100, size: { width: 140, depth: 60, height: 20 }, style: { fontSize } })
      return { ...doc, settings: { ...doc.settings, labelMode: 'billboard' } }
    }
    expect(leftOut(boxes(4, 14))).toEqual([])
    expect(leftOut(boxes(12, 14)).length).toBeGreaterThan(20)
    expect(leftOut(boxes(12, 60))).toEqual([])
  })

  it('are the same however near the view stands: the picture has the whole drawing in it', () => {
    const view = inWindow('ransomware-in-a-cloud-account')
    const { pose } = hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE)
    const beside = { ...pose!, position: pose!.position.map((at) => at + 400) as CameraPose['position'], target: pose!.target.map((at) => at + 400) as CameraPose['target'] }
    expect(leftOut({ ...view, views: [{ id: 'v', name: 'Beside', start: true as const, pose: beside }] })).toEqual(leftOut(view))
  })
})
