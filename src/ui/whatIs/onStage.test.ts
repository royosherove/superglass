// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { setTextBoxes } from '../../scene/factory/stageText'
import { useDoc } from '../../store/docStore'
import { besideShapes, shapeOnScreen, textsOnScreen } from './onStage'

/**
 * What is asked of the stage about a shape in hand: its own box, and apart from it where the scene wrote its
 * readable name and the lines under shapes. The stage here is a box of 800 by 600 at 10, 20 of the window, seen
 * straight from above.
 */

const stage = vi.hoisted(() => ({ root: null as unknown }))

vi.mock('../../scene/bridge', async (original) => ({
  ...(await original<typeof import('../../scene/bridge')>()),
  bridge: stage,
  worldToScreen: (p: { x: number; y: number; z: number }) => ({ x: 400 + p.x, y: 300 + p.z - p.y, behind: false }),
}))

beforeEach(() => {
  stage.root = { gl: { domElement: { getBoundingClientRect: () => ({ left: 10, top: 20, width: 800, height: 600 }) } } }
  const drawing = createDocument()
  drawing.nodes.a = createNode({ id: 'a', layerId: drawing.layers[0].id, kind: 'roundedBox' })
  useDoc.setState({ doc: drawing })
})

afterEach(() => {
  setTextBoxes('hand', [])
  setTextBoxes('badges', [])
})

describe('what the scene writes at shapes, as boxes of the window', () => {
  it('is where it wrote the readable names in hand and the lines under shapes, moved by the stage’s corner', () => {
    setTextBoxes('hand', [{ x: 465, y: 390, width: 56, height: 16 }])
    setTextBoxes('badges', [{ x: 418, y: 427, width: 92, height: 18 }])
    expect(textsOnScreen('hand')).toEqual([{ left: 475, top: 410, width: 56, height: 16 }])
    expect(textsOnScreen('badges')).toEqual([{ left: 428, top: 447, width: 92, height: 18 }])
  })

  it('is nothing where the scene wrote none, and where there is no stage', () => {
    expect(textsOnScreen('hand')).toEqual([])
    setTextBoxes('hand', [{ x: 465, y: 390, width: 56, height: 16 }])
    stage.root = null
    expect(textsOnScreen('hand')).toEqual([])
  })
})

describe('the box of a shape on the screen', () => {
  it('is the same with a readable name and a line at the shape as without: who wants those asks for them', () => {
    const alone = shapeOnScreen('a')
    expect(alone).not.toBeNull()
    setTextBoxes('hand', [{ x: 300, y: 200, width: 56, height: 16 }])
    setTextBoxes('badges', [{ x: 300, y: 420, width: 92, height: 18 }])
    expect(shapeOnScreen('a')).toEqual(alone)
  })
})

describe('where a menu about shapes opens', () => {
  it('is beside the upper right-hand corner of the shapes together, a small gap away', () => {
    const drawing = useDoc.getState().doc
    drawing.nodes.far = createNode({ id: 'far', layerId: drawing.layers[0].id, kind: 'roundedBox', x: 300, z: 200 })
    useDoc.setState({ doc: { ...drawing } })
    const [near, far] = [shapeOnScreen('a')!, shapeOnScreen('far')!]
    expect(far.left).toBeGreaterThan(near.left)
    expect(far.top).toBeGreaterThan(near.top)
    expect(besideShapes(['a', 'far'])).toEqual({ x: far.left + far.width + 8, y: near.top })
    expect(besideShapes(['a'])).toEqual({ x: near.left + near.width + 8, y: near.top })
  })

  it('is the upper middle of the window where the stage shows none of them', () => {
    expect(besideShapes([])).toEqual({ x: window.innerWidth / 2, y: window.innerHeight / 3 })
    expect(besideShapes(['gone'])).toEqual({ x: window.innerWidth / 2, y: window.innerHeight / 3 })
  })
})
