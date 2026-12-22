import { BoxGeometry, Group, Mesh, Scene } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { setTextBoxes } from '../factory/stageText'
import { CUBE_CORNER } from '../stage/constants'
import { registerSmallName } from '../names'
import { handToTheStage } from '../readersStage'
import { placeModel } from './place'
import type { ScreenBox, Sight } from './place'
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
  handToTheStage({ stands: undefined })
  bridge.store = null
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

describe('the canvas of a reader’s stage as the small model finds it', () => {
  /** A made-up bar at the top middle of a frame and a made-up plate at its top left, as the page measures them in its window. */
  const BAR = { left: 262, top: 8, right: 539, bottom: 48 }
  const PLATE = { left: 8, top: 8, right: 188, bottom: 44 }
  /** The canvas begins 12 pixels from the left of that window and 30 from its top. */
  const canvasAt = (left: number, top: number) => void (bridge.store = { getState: () => ({ gl: { domElement: { getBoundingClientRect: () => ({ left, top }) } } }) } as never)
  const shares = (one: ScreenBox, other: ScreenBox): boolean => one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height

  it('holds what stands over the stage, handed in by whoever shows the drawing, in the pixels of the canvas', () => {
    useUI.setState({ viewMode: '2d' })
    canvasAt(12, 30)
    handToTheStage({ stands: () => [BAR, PLATE] })
    expect(room('a').taken).toEqual([
      { x: 250, y: -22, width: 277, height: 40 },
      { x: -4, y: -22, width: 180, height: 36 },
    ])
  })

  it('a model beside a shape under the bar, under the plate and between them shares no pixel with either', () => {
    useUI.setState({ viewMode: '2d' })
    canvasAt(0, 0)
    handToTheStage({ stands: () => [BAR, PLATE] })
    const frame = { width: 800, height: 560 }
    /** A camera without perspective that looks along -z, one pixel a unit, with the world’s origin drawn at `at`. */
    const sight = (at: { x: number; y: number }): Sight => ({ right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, ahead: { x: 0, y: 0, z: -1 }, near: 10, far: 5000, pixels: 1, depth: 1000, draws: (point) => ({ x: at.x + point.x, y: at.y - point.y }) })
    const boxUnder = (width: number, height: number, depth: number) => [-1, 1].flatMap((x) => [0, -1].flatMap((y) => [-1, 1].map((z) => ({ x: (x * width) / 2, y: y * height, z: (z * depth) / 2 }))))
    const model = boxUnder(1000, 100, 500)
    const stands = [BAR, PLATE].map(({ left, top, right, bottom }) => ({ x: left, y: top, width: right - left, height: bottom - top }))
    const tried = [
      { x: 400, y: 120 },
      { x: 400, y: 70 },
      { x: 110, y: 90 },
      { x: 110, y: 300 },
      { x: 640, y: 60 },
      { x: 230, y: 150 },
    ]
    /** The places of the models of the shapes tried, and how many of them lie on something that stands. */
    const places = () => tried.map((at) => placeModel({ x: 0, y: 0, z: 0 }, boxUnder(74, 40, 60), model, sight(at), roomOf(frame, 'a', BARE, sight(at).draws)))
    const lieOnWhatStands = (placed: ReturnType<typeof places>) => placed.filter((place) => place !== null && stands.some((stood) => shares(place.box, stood))).length
    const placed = places()
    expect(placed.filter((place) => place !== null).length).toBeGreaterThanOrEqual(4)
    expect(lieOnWhatStands(placed)).toBe(0)
    // With nothing handed in, models of these shapes lie under the bar or the plate.
    handToTheStage({ stands: undefined })
    expect(lieOnWhatStands(places())).toBeGreaterThan(0)
  })

  it('with nothing handed in, the canvas of the app, the room is what the page and the stage say alone', () => {
    useUI.setState({ viewMode: '2d' })
    canvasAt(12, 30)
    expect(room('a')).toEqual({ ...STAGE, taken: [], handles: false, name: null })
  })
})
