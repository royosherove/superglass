// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FakeCamera } from '../../commands/defs/testkit'
import { diagramDepth } from '../../model/diagrams'
import type { CameraPose } from '../../model/types'
import { closeDiagram, openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bringToFront } from './swap'
import { freshPage, keyOf, openChanged } from './testkit'

/**
 * What a way back up knows of the diagram above is a drawing's own. A drawing that comes back to the front
 * standing inside a shape, after another tab's drawing went inside a shape of its own, goes back up as where
 * nothing is known of the level above: framed whole, in the mode it came back in.
 */

const store = () => useDoc.getState()
const ui = () => useUI.getState()

/** A view from the side through a lens: the 3D view's. */
const IN_3D: CameraPose = { position: [300, 200, 300], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
/** Where the camera stands at the top of each drawing as its person goes inside. */
const OVER_BEE: CameraPose = { position: [50, 400, 700], target: [50, 0, 50], projection: 'perspective', zoom: 1 }
const OVER_AY: CameraPose = { position: [9000, 1000, 9000], target: [9000, 0, 9000], projection: 'orthographic', zoom: 3 }

let camera: FakeCamera & { pose: CameraPose }
const moves = () => camera.calls.filter(([name]) => name === 'fit' || name === 'setPose')

/** A shape of the open drawing with a diagram inside, which has a start view at `start` where one is given. */
function shapeWithDiagram(label: string, start?: CameraPose): string {
  const id = store().addNode({ layerId: store().doc.layers[0].id, label })
  store().createSubDiagram(id)
  store().enterDiagram(id)
  store().addNode({ layerId: store().doc.layers[0].id, label: `${label} inside` })
  if (start) store().setStartView(store().saveView('Close up', start))
  store().exitDiagram()
  return id
}

beforeAll(() => {
  // Reduced motion: a diagram is opened and left without the animation, so the rows need no clock.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  camera = freshPage()
})

describe('going back up in one tab’s drawing after another tab’s drawing went inside a shape', () => {
  /** The tab of Bee: looked at in 3D, its person inside a shape. Then the tab of Ay, its person inside a shape too. Then Bee in front again. */
  async function beeComesBackAfterAy(ayAtItsTop: '2d' | '3d', ayStartsInside?: CameraPose): Promise<void> {
    openChanged('Bee')
    const bee = shapeWithDiagram('Bee shape')
    useUI.setState({ viewMode: '3d', projection: 'perspective' })
    camera.pose = OVER_BEE
    await openDiagramOf(bee)
    openChanged('Ay')
    ui().setViewMode(ayAtItsTop)
    const ay = shapeWithDiagram('Ay shape', ayStartsInside)
    camera.pose = OVER_AY
    await openDiagramOf(ay, { fromStart: true })
    expect(await bringToFront(keyOf('Bee'))).toBe(true)
    expect([store().doc.name, diagramDepth(store().doc), ui().viewMode]).toEqual(['Bee', 1, '3d'])
    camera.calls.length = 0
  }

  it.each<[string, '2d' | '3d', CameraPose | undefined]>([
    ['flat at its top, a start view in 3D inside its shape', '2d', IN_3D],
    ['in 3D at its top, as this one', '3d', undefined],
  ])('is framed whole in the mode the drawing came back in, with nothing of the other drawing (%s)', async (_ay, ayAtItsTop, ayStartsInside) => {
    await beeComesBackAfterAy(ayAtItsTop, ayStartsInside)
    expect(await closeDiagram()).toBe(true)
    expect([diagramDepth(store().doc), ui().viewMode]).toEqual([0, '3d'])
    expect(moves()).toEqual([['fit', 'all', { animate: false }]])
  })
})
