import { BoxGeometry, Group, Mesh, Scene } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { setTextBoxes } from '../factory/stageText'
import { CUBE_CORNER } from '../stage/constants'
import { registerSmallName } from '../names'
import type { Sight } from './place'
import { roomOf } from './room'

const STAGE = { width: 932, height: 664 }
const before = useUI.getState()

/** A scene with no name in it, and a camera that draws a unit of the world as a pixel, x to the right and y upward from 100, 100. */
const BARE = new Scene()
const DRAWS: Sight['draws'] = (point) => ({ x: 100 + point.x, y: 100 - point.y })
const room = (nodeId: string, scene = BARE) => roomOf(STAGE, nodeId, scene, DRAWS)

/** A drawing in which the shape `a` wears its readable name at `box`, as the names leave it in the scene. */
function withReadableName(box: { x: number; y: number; width: number; height: number }): Scene {
  const scene = new Scene()
  const names = new Group()
  names.name = 'shape-names'
  const plate = new Mesh()
  plate.name = 'name:a'
  plate.userData.box = box
  names.add(plate)
  scene.add(names)
  setTextBoxes('names', [box])
  return scene
}

afterEach(() => {
  setTextBoxes('here', [])
  setTextBoxes('names', [])
  useUI.setState(before, true)
})

describe('the canvas as the small model finds it', () => {
  it('holds the view cube’s corner at the top right of the canvas while the cube is shown', () => {
    useUI.setState({ viewMode: '3d' })
    expect(room('a').taken).toEqual([{ x: STAGE.width - CUBE_CORNER.width, y: 0, ...CUBE_CORNER }])
    useUI.setState({ viewMode: '2d' })
    expect(room('a').taken).toEqual([])
  })

  it('holds the marker of a selection where the stage drew it', () => {
    useUI.setState({ viewMode: '2d' })
    const marker = { x: 470, y: 109, width: 32, height: 42 }
    setTextBoxes('here', [marker])
    expect(room('a')).toEqual({ ...STAGE, taken: [marker], handles: false, name: null })
  })

  it('says that a selected shape wears the handles of a selection', () => {
    useUI.setState({ selection: { nodeIds: ['a', 'b'], edgeIds: [] } })
    expect([room('a').handles, room('c').handles]).toEqual([true, false])
  })

  it('says the readable name of the model’s own shape where the stage shows it, and of no other shape', () => {
    const box = { x: 440, y: 92, width: 58, height: 16 }
    const scene = withReadableName(box)
    expect([room('a', scene).name, room('b', scene).name]).toEqual([box, null])
  })

  it('says the drawing’s own name of the shape by the box round what it draws, as the camera draws it, while it is shown', () => {
    useUI.setState({ names: true })
    // A name 40 units wide and 10 high, 30 right of and 20 over the origin, with a part that is not shown.
    const name = new Group()
    const text = new Mesh(new BoxGeometry(40, 10, 2))
    text.position.set(30, 20, 0)
    const unseen = new Mesh(new BoxGeometry(500, 500, 2))
    unseen.visible = false
    name.add(text, unseen)
    name.updateMatrixWorld(true)
    const takeBack = registerSmallName('a', { object: name, drawnAt: 12, lies: false, strength: 1 })
    expect(room('a').name).toEqual({ x: 110, y: 75, width: 40, height: 10 })
    // The readable name stands in its place: the drawing's own is hidden.
    name.visible = false
    expect(room('a').name).toBeNull()
    takeBack()
    name.visible = true
    expect(room('a').name).toBeNull()
  })
})
