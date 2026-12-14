// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layerElevation } from '../../../model/layers'
import { withStageGaps } from '../../../model/stageGaps'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { lowView, useLowView } from '../../nodes/labelView'
import { closeStage, frame, openStage, show, state } from '../../nodes/ringStage.testkit'
import { stageView } from '../viewState'
import { NameTab } from './NameTab'
import { TAB } from './tabSlide'

/**
 * A layer's name tab in the 3D view as the camera comes down and goes under the sheets: it lies on its layer
 * while the drawing is looked down on, and stands up facing the camera where a name that lies cannot be read,
 * while the names of shapes stand. The real tab in a scene with no graphics card, read as it is drawn: the
 * group `sheet-tab` is the frame of the plate, x along the name and y across it.
 */

vi.mock('@react-three/drei', async () => (await import('../../nodes/fontGate.testkit')).gatedDrei)

const RECT = { minX: 0, minZ: 0, maxX: 400, maxZ: 300 }
const STAGE = { width: 800, height: 600 }
const DEG = Math.PI / 180
/** Round the drawing, every 45 degrees from the south. */
const SIDES = [0, 45, 90, 135, 180, 225, 270, 315]

/** What the hook of the low view says to a component, heard beside the tab. */
const heard = { low: false }
function Hears() {
  heard.low = useLowView()
  return null
}

interface Shown {
  name: string
  /** How far along the edge its place in a queue of one plane is. */
  offset?: number
}

/** The tabs of these names on a sheet at this height, with the font of their names read. */
async function tabsOn(elevation: number, names: Shown[] = [{ name: 'Agents' }]): Promise<void> {
  const layerId = useDoc.getState().doc.layers[0].id
  show(
    <>
      <Hears />
      <group position-y={elevation}>
        {names.map(({ name, offset = 0 }) => (
          <NameTab key={name} layerId={layerId} name={name} rect={RECT} offset={offset} run={0} fill="#222222" hoverFill="#333333" textColor="#ffffff" showing={{ current: 1 }} renderOrder={1} onWidth={() => {}} />
        ))}
      </group>
    </>,
  )
  await fontComes(labelFont(true, false))
}

/** The camera `azimuth` degrees round from the south, looking down on the middle of the sheet by `down` degrees (up at it when negative), and a frame drawn. */
function lookFrom(azimuth: number, down: number, zoom = 1, height = 0): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 20_000)
  const middle = new THREE.Vector3((RECT.minX + RECT.maxX) / 2, height, (RECT.minZ + RECT.maxZ) / 2)
  camera.position.set(Math.sin(azimuth * DEG) * Math.cos(down * DEG), Math.sin(down * DEG), Math.cos(azimuth * DEG) * Math.cos(down * DEG)).multiplyScalar(3000).add(middle)
  camera.lookAt(middle)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  act(() => state().set({ camera }))
  frame()
  return camera
}

function tabs(): THREE.Object3D[] {
  const found: THREE.Object3D[] = []
  state().scene.traverse((object) => {
    if (object.name === 'sheet-tab') found.push(object)
  })
  return found
}

/** A point of the plate (x along the name, y across it) in the world, and on the screen in pixels from its middle, up the screen positive. */
function ofPlate(tab: THREE.Object3D, camera: THREE.Camera, x: number, y: number): { world: THREE.Vector3; screen: THREE.Vector2 } {
  tab.updateWorldMatrix(true, false)
  const world = new THREE.Vector3(x, y, 0).applyMatrix4(tab.matrixWorld)
  const seen = world.clone().project(camera)
  return { world, screen: new THREE.Vector2((seen.x * STAGE.width) / 2, (seen.y * STAGE.height) / 2) }
}

/** The tab as it is drawn: where its foot is, and what one unit along the name and one unit toward the tops of the letters are on the screen. */
function drawn(camera: THREE.Camera, tab = tabs()[0]): { foot: THREE.Vector3; line: THREE.Vector2; tops: THREE.Vector2 } {
  const foot = ofPlate(tab, camera, 0, 0)
  return { foot: foot.world, line: ofPlate(tab, camera, 1, 0).screen.sub(foot.screen), tops: ofPlate(tab, camera, 0, 1).screen.sub(foot.screen) }
}

/** Whether the plate faces the camera: its line runs level to the right and the tops of its letters point straight up. */
function stands(camera: THREE.Camera, tab = tabs()[0]): boolean {
  const { line, tops } = drawn(camera, tab)
  return line.x > 0 && Math.abs(line.y) < 1e-6 && tops.y > 0 && Math.abs(tops.x) < 1e-6 && Math.abs(tops.y - line.x) < 1e-6
}

/** Whether the plate lies on the plane of its layer. */
function lies(camera: THREE.Camera, tab = tabs()[0]): boolean {
  const height = (x: number, y: number) => ofPlate(tab, camera, x, y).world.y
  return Math.abs(height(1, 0) - height(0, 0)) < 1e-9 && Math.abs(height(0, 1) - height(0, 0)) < 1e-9
}

/** Whether a press at this point of the screen (pixels from the middle of the stage) is taken by the tab. */
function takesPressAt(camera: THREE.Camera, screen: THREE.Vector2, tab = tabs()[0]): boolean {
  const pointer = new THREE.Raycaster()
  pointer.setFromCamera(new THREE.Vector2((screen.x * 2) / STAGE.width, (screen.y * 2) / STAGE.height), camera)
  const hits: THREE.Intersection[] = []
  // The tab's sensor is its last part (NameTab.tsx); it is where the tab is, as in a frame that was drawn.
  tab.updateWorldMatrix(true, true)
  tab.children.at(-1)!.raycast(pointer, hits)
  return hits.length > 0
}

beforeEach(async () => {
  await openStage()
  useUI.setState({ tool: 'select', gesture: null, presenting: false, diagramTransition: null })
  Object.assign(stageView, { flat: 0, ...STAGE })
})
afterEach(() => {
  closeStage()
  stageView.flat = 1
})

describe("a layer's name tab while the drawing is looked down on", () => {
  it('lies on its layer outside the south edge at the south-west corner, and half round at the north-east corner from the north', async () => {
    await tabsOn(120)
    const south = lookFrom(0, 35)
    const [tab] = tabs()
    expect(tab.rotation.x).toBeCloseTo(-Math.PI / 2, 9)
    expect(tab.rotation.z).toBe(0)
    expect(drawn(south).foot.toArray()).toEqual([RECT.minX, 120, RECT.maxZ + TAB.height * tab.scale.x])

    const north = lookFrom(180, 35)
    expect(tab.rotation.x).toBeCloseTo(-Math.PI / 2, 9)
    expect(tab.rotation.z).toBe(Math.PI)
    expect(drawn(north).foot.toArray()).toEqual([RECT.maxX, 120, RECT.minZ - TAB.height * tab.scale.x])
    expect(stands(north)).toBe(false)
  })

  it("lies along the edge nearest the camera, at the end to the reader's left: the east edge at the south-east corner, the west edge at the north-west one", async () => {
    await tabsOn(120)
    lookFrom(0, 35)
    const east = lookFrom(90, 35)
    const [tab] = tabs()
    expect(tab.rotation.x).toBeCloseTo(-Math.PI / 2, 9)
    expect(tab.rotation.z).toBe(Math.PI / 2)
    expect(drawn(east).foot.toArray()).toEqual([RECT.maxX + TAB.height * tab.scale.x, 120, RECT.maxZ])
    expect(lies(east)).toBe(true)

    const west = lookFrom(270, 35)
    expect(tab.rotation.x).toBeCloseTo(-Math.PI / 2, 9)
    expect(tab.rotation.z).toBe((3 * Math.PI) / 2)
    expect(drawn(west).foot.toArray()).toEqual([RECT.minX - TAB.height * tab.scale.x, 120, RECT.minZ])
    expect(lies(west)).toBe(true)
  })

  it.each([35, 60])('reads left to right and the right way up from every side round the drawing, looked down on by %i degrees', async (down) => {
    await tabsOn(120)
    lookFrom(0, down, 1, 120)
    // Round one way and back the other: where it lies between two sides depends on the side the camera came from.
    for (const turned of [...Array(25).keys(), ...Array(25).keys()].map((step, i) => (i < 25 ? step * 15 : 360 - step * 15))) {
      const camera = lookFrom(turned, down, 1, 120)
      const { line, tops } = drawn(camera)
      const at = `from ${turned} degrees round`
      expect(lies(camera), `${at}: lies`).toBe(true)
      expect(line.x, `${at}: runs to the right`).toBeGreaterThan(0)
      expect(Math.abs(Math.atan2(line.y, line.x)) / DEG, `${at}: degrees off level`).toBeLessThanOrEqual(turned % 90 === 0 ? 1e-6 : 45)
      expect(tops.y, `${at}: the tops of the letters point up`).toBeGreaterThan(0)
      expect(line.x * tops.y - line.y * tops.x, `${at}: not mirrored`).toBeGreaterThan(0)
    }
  })

  it('changes its edge at one step as the camera goes round a degree at a time and back at another, every name of a plane in the same frame', async () => {
    await tabsOn(0, [{ name: 'Data' }, { name: 'Services', offset: 90 }])
    lookFrom(0, 35)
    const changes: string[] = []
    let was = '0,0'
    for (const turned of [...Array(31).keys()].map((step) => 30 + step).concat([...Array(31).keys()].map((step) => 60 - step))) {
      lookFrom(turned, 35)
      const now = tabs()
        .map((tab) => Math.round(tab.rotation.z / (Math.PI / 2)))
        .join()
      if (now !== was) changes.push(`${turned}: ${now}`)
      was = now
    }
    expect(changes).toEqual(['50: 1,1', '40: 0,0'])
  })

  it('queues the names of one plane along the edge they lie at', async () => {
    await tabsOn(0, [{ name: 'Data' }, { name: 'Services', offset: 90 }])
    lookFrom(0, 35)
    const east = lookFrom(90, 35)
    const [first, second] = tabs()
    const gap = drawn(east, second).foot.clone().sub(drawn(east, first).foot)
    expect(gap.x).toBeCloseTo(0, 6)
    expect(gap.y).toBeCloseTo(0, 6)
    expect(gap.z).toBeCloseTo(-90 * first.scale.x, 6)
  })

  it('takes a press where it lies now and not where it lay before the camera went round', async () => {
    await tabsOn(0)
    const south = lookFrom(0, 35)
    const [tab] = tabs()
    const width = tab.userData.width as number
    const lay = ofPlate(tab, south, width / 2, TAB.height / 2).world.clone()
    const east = lookFrom(90, 35)
    expect(takesPressAt(east, ofPlate(tab, east, width / 2, TAB.height / 2).screen)).toBe(true)
    const where = lay.project(east)
    expect(takesPressAt(east, new THREE.Vector2((where.x * STAGE.width) / 2, (where.y * STAGE.height) / 2))).toBe(false)
  })

  it('lies at every height above the low view whatever the labels setting of the drawing says', async () => {
    useDoc.getState().updateSettings({ labelMode: 'billboard' })
    await tabsOn(0)
    for (const down of [27, 35, 60, 90]) expect(lies(lookFrom(0, down)), `${down} degrees down`).toBe(true)
  })

  it('lies in the flat view, where no name stands', async () => {
    await tabsOn(0)
    stageView.flat = 1
    expect(lies(lookFrom(0, 10))).toBe(true)
  })
})

describe("a layer's name tab in the low view", () => {
  it('stands exactly while the low view is on: up below 20 degrees, down above 26, and between the two as it was', async () => {
    await tabsOn(0)
    for (const [down, standing] of [
      [35, false],
      [23, false],
      [19, true],
      [23, true],
      [27, false],
      [23, false],
      [-20, true],
      [25, true],
      [40, false],
    ] as const) {
      const camera = lookFrom(45, down)
      expect(stands(camera), `${down} degrees down`).toBe(standing)
      expect(lies(camera), `lying at ${down} degrees down`).toBe(!standing)
      expect(lowView(), `the low view at ${down} degrees down`).toBe(standing)
      expect(heard.low, `what a component hears at ${down} degrees down`).toBe(standing)
    }
  })

  it('stands in the frame in which the camera comes down, before anything else has followed the camera', async () => {
    await tabsOn(0)
    lookFrom(0, 35)
    expect(stands(lookFrom(0, 10))).toBe(true)
  })

  it.each([
    ['level', 10],
    ['from below', -20],
  ])('reads left to right and the right way up from eight sides, %s', async (_, down) => {
    await tabsOn(120)
    for (const side of SIDES) expect(stands(lookFrom(side, down, 1, 120)), `from ${side} degrees round`).toBe(true)
  })

  it('has its foot on the edge of its own sheet at the corner where it hung: the south-west one, the north-east one from the north', async () => {
    await tabsOn(120)
    const south = drawn(lookFrom(0, 10, 1, 120)).foot
    expect([south.x, south.y, south.z].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([RECT.minX, 120, RECT.maxZ])
    const north = drawn(lookFrom(180, 10, 1, 120)).foot
    expect([north.x, north.y, north.z].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([RECT.maxX, 120, RECT.minZ])
  })

  it('stands on the edge of a sheet that room under its layer has raised', async () => {
    const doc = useDoc.getState().doc
    const upper = useDoc.getState().addLayer({ relativeTo: doc.layers[0].id, where: 'above' })
    const plain = layerElevation(useDoc.getState().doc, upper)
    const raised = layerElevation(withStageGaps(useDoc.getState().doc, { [upper]: 90 }), upper)
    expect(raised).toBe(plain + 90)
    await tabsOn(raised)
    expect(drawn(lookFrom(0, 10, 1, raised)).foot.y).toBeCloseTo(raised, 6)
  })

  it('is as tall on the screen as a readable name and no taller, however far the view backs off', async () => {
    await tabsOn(0)
    for (const zoom of [2, 1, 0.5, 0.2]) {
      const camera = lookFrom(0, 10, zoom)
      const letters = drawn(camera).tops.y * TAB.fontSize
      expect(letters, `at a zoom of ${zoom}`).toBeCloseTo(Math.max(TAB.minTextPixels, TAB.fontSize * zoom), 6)
    }
    // Backed off further than a name may grow for: it has grown as far as it may.
    lookFrom(0, 10, 0.05)
    expect(tabs()[0].scale.x).toBe(TAB.maxGrowth)
  })

  it('takes a press where it is drawn and not where it lay', async () => {
    await tabsOn(0)
    const lying = lookFrom(0, 35)
    const lay = ofPlate(tabs()[0], lying, 20, TAB.height / 2).world
    const camera = lookFrom(0, 10)
    const [tab] = tabs()
    const width = tab.userData.width as number
    expect(takesPressAt(camera, ofPlate(tab, camera, width / 2, TAB.height / 2).screen)).toBe(true)
    expect(takesPressAt(camera, ofPlate(tab, camera, width / 2, TAB.height * 3).screen)).toBe(false)
    // Where the lying plate was is now well under the standing one on the screen: nothing of the name is there.
    const where = lay.clone().project(camera)
    const under = new THREE.Vector2((where.x * STAGE.width) / 2, (where.y * STAGE.height) / 2 - TAB.height)
    expect(takesPressAt(camera, under)).toBe(false)
  })

  it('keeps the names of one plane side by side along their own line from every side, so that seen end-on they are no heap', async () => {
    await tabsOn(0, [{ name: 'Data' }, { name: 'Services', offset: 90 }])
    for (const side of SIDES) {
      const camera = lookFrom(side, 10)
      const [first, second] = tabs()
      const gap = drawn(camera, second).foot.clone().project(camera).sub(drawn(camera, first).foot.clone().project(camera))
      expect((gap.x * STAGE.width) / 2, `from ${side} degrees round, across`).toBeCloseTo(90 * first.scale.x, 4)
      expect((gap.y * STAGE.height) / 2, `from ${side} degrees round, up`).toBeCloseTo(0, 4)
    }
  })
})
