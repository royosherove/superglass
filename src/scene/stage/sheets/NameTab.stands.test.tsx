// @vitest-environment jsdom
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CUT } from '../../../model/accountId'
import { layerElevation } from '../../../model/layers'
import { sheetOutline } from '../../../model/sheetPlace'
import { withStageGaps } from '../../../model/stageGaps'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { labelFont } from '../../fonts'
import { fontComes } from '../../nodes/fontGate.testkit'
import { needsSystemFont } from '../../nodes/labelText'
import { useLowView } from '../../nodes/labelView'
import { closeStage, frame, openStage, show } from '../../nodes/ringStage.testkit'
import { stageView } from '../viewState'
import { NameTab } from './NameTab'
import { DEG, lookFrom, ofPlate, SHEET as RECT, STAGE, tabs } from './NameTab.testkit'
import { roughTabWidth, TAB } from './tabSlide'

/**
 * A layer's name tab in the 3D view as the camera goes round a drawing, comes down and goes under the sheets: it
 * faces the camera at every angle, hangs from the rim of its sheet outside it, and nothing of it jumps. The real tab in a
 * scene with no graphics card, read as it is drawn: the group `sheet-tab` is the frame of the plate, x along the
 * name and y across it.
 */

vi.mock('@react-three/drei', async () => (await import('../../nodes/fontGate.testkit')).gatedDrei)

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
  /** How far under the first plate of the column of its plane it hangs. */
  down?: number
  /** The rim of its sheet, where the sheet has an outline of its own. */
  rim?: NonNullable<ReturnType<typeof sheetOutline>>
}

/** The tabs of these names on a sheet at this height, with the font of their names read; `tall` is how far under the first plate of their column the last one hangs. */
async function tabsOn(elevation: number, names: Shown[] = [{ name: 'Agents' }], tall = 0): Promise<void> {
  const layerId = useDoc.getState().doc.layers[0].id
  show(
    <>
      <Hears />
      <group position-y={elevation}>
        {names.map(({ name, down = 0, rim }) => (
          <NameTab key={name} layerId={layerId} name={name} column={{ rect: RECT, widest: 0, down, tall, ...(rim ? { rim } : {}) }} fill="#222222" hoverFill="#333333" textColor="#ffffff" showing={{ current: 1 }} renderOrder={1} onWidth={() => {}} />
        ))}
      </group>
    </>,
  )
  await fontComes(labelFont(true, false))
}

/**
 * The tab as it is drawn: where its lower left corner is, where its head (its upper edge) begins and ends, and what
 * one unit along the name and one unit toward the tops of the letters are on the screen.
 */
function drawn(camera: THREE.Camera, tab = tabs()[0]): { foot: THREE.Vector3; head: THREE.Vector3; end: THREE.Vector3; line: THREE.Vector2; tops: THREE.Vector2 } {
  const foot = ofPlate(tab, camera, 0, 0)
  const head = ofPlate(tab, camera, 0, TAB.height).world
  const end = ofPlate(tab, camera, tab.userData.width as number, TAB.height).world
  return { foot: foot.world, head, end, line: ofPlate(tab, camera, 1, 0).screen.sub(foot.screen), tops: ofPlate(tab, camera, 0, 1).screen.sub(foot.screen) }
}

/** Whether the plate faces the camera: its line runs level to the right and the tops of its letters point straight up. */
function facesReader(camera: THREE.Camera, tab = tabs()[0]): boolean {
  const { line, tops } = drawn(camera, tab)
  return line.x > 0 && Math.abs(line.y) < 1e-6 && tops.y > 0 && Math.abs(tops.x) < 1e-6 && Math.abs(tops.y - line.x) < 1e-6
}

/** Degrees by which the plate is tilted from the plane of its layer: 0 flat as print, 90 upright, more as it leans on toward the reader. */
function leans(tab = tabs()[0]): number {
  tab.updateWorldMatrix(true, false)
  return Math.acos(THREE.MathUtils.clamp(new THREE.Vector3(0, 0, 1).transformDirection(tab.matrixWorld).y, -1, 1)) / DEG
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

/** How far the camera looks down: straight down, steeply, where a drawing opens, near level, and from under the sheets. */
const HEIGHTS = [90, 60, 35, 10, -20]

describe("a layer's name tab from every side and height", () => {
  const rounded = (v: THREE.Vector3) => v.toArray().map((value) => Math.round(value * 1e6) / 1e6 + 0)

  it('hangs from the rim of its own sheet at the corner to the left of the reader, its head beginning there, seen square to each of the four sides at every height', async () => {
    await tabsOn(120)
    for (const down of HEIGHTS) {
      expect(rounded(drawn(lookFrom(0, down, 1, 120)).head), `from the south, ${down} degrees down`).toEqual([RECT.minX, 120, RECT.maxZ])
      expect(rounded(drawn(lookFrom(90, down, 1, 120)).head), `from the east, ${down} degrees down`).toEqual([RECT.maxX, 120, RECT.maxZ])
      expect(rounded(drawn(lookFrom(180, down, 1, 120)).head), `from the north, ${down} degrees down`).toEqual([RECT.maxX, 120, RECT.minZ])
      expect(rounded(drawn(lookFrom(270, down, 1, 120)).head), `from the west, ${down} degrees down`).toEqual([RECT.minX, 120, RECT.minZ])
    }
  })

  it('lies outside the south edge as print seen straight down from the south, and hangs under the plane of its layer in front of its sheet seen level', async () => {
    await tabsOn(120)
    const above = drawn(lookFrom(0, 90, 1, 120))
    expect(rounded(above.foot)).toEqual([RECT.minX, 120, RECT.maxZ + TAB.height * tabs()[0].scale.x])
    const level = drawn(lookFrom(0, 0, 1, 120))
    expect(rounded(level.foot)).toEqual([RECT.minX, 120 - TAB.height * tabs()[0].scale.x, RECT.maxZ])
  })

  it('ends at the south-west corner as a drawing opens, all of it to the left of its sheet, and from half way to the east on glides along the south edge to the south-east corner', async () => {
    await tabsOn(120)
    expect(rounded(drawn(lookFrom(35, 35, 1, 120)).end)).toEqual([RECT.minX, 120, RECT.maxZ])
    expect(rounded(drawn(lookFrom(45, 35, 1, 120)).end)).toEqual([RECT.minX, 120, RECT.maxZ])
    const half = drawn(lookFrom(50, 35, 1, 120))
    expect(half.head.x).toBeLessThan((RECT.minX + RECT.maxX) / 2)
    expect(half.end.x).toBeGreaterThan((RECT.minX + RECT.maxX) / 2)
    expect(rounded(drawn(lookFrom(55, 35, 1, 120)).head)).toEqual([RECT.maxX, 120, RECT.maxZ])
  })

  it.each(HEIGHTS)('reads left to right and the right way up, square to the reader, from every side round the drawing, looked down on by %i degrees', async (down) => {
    await tabsOn(120)
    for (const turned of [...Array(24).keys()].map((step) => step * 15)) {
      const camera = lookFrom(turned, down, 1, 120)
      const { line, tops } = drawn(camera)
      const at = `from ${turned} degrees round`
      expect(line.x, `${at}: runs to the right`).toBeGreaterThan(0)
      expect(Math.abs(Math.atan2(line.y, line.x)) / DEG, `${at}: degrees off level`).toBeLessThan(1e-6)
      expect(tops.y, `${at}: the tops of the letters point up`).toBeGreaterThan(0)
      expect(line.x * tops.y - line.y * tops.x, `${at}: not mirrored`).toBeGreaterThan(0)
      expect(facesReader(camera), `${at}: faces the reader`).toBe(true)
    }
  })

  it.each([
    [90, 0],
    [60, 30],
    [35, 55],
    [20, 70],
    [0, 90],
    [-30, 120],
  ])('looked down on by %i degrees it is tilted %i degrees from the plane of its sheet: flat as print from straight above, upright level, on toward the reader from below', async (down, tilt) => {
    await tabsOn(0)
    for (const side of SIDES) {
      lookFrom(side, down)
      expect(leans(), `from ${side} degrees round`).toBeCloseTo(tilt, 4)
    }
  })

  it('stands the names of one plane as a column from eight sides and three heights, each a plate and a gap under the one before, and a press on a name is taken by that name alone', async () => {
    const pitch = TAB.height + TAB.gap
    await tabsOn(0, [{ name: 'Data', down: pitch }, { name: 'Services' }], pitch)
    for (const down of [60, 10, -20]) {
      for (const side of SIDES) {
        const camera = lookFrom(side, down)
        const [lower, upper] = tabs()
        const at = `from ${side} degrees round, ${down} degrees down`
        const gap = drawn(camera, lower).foot.clone().project(camera).sub(drawn(camera, upper).foot.clone().project(camera))
        expect((gap.y * STAGE.height) / 2, `${at}, down the screen`).toBeCloseTo(-pitch * upper.scale.x, 4)
        // one under the other: the two plates share a part of the width of the screen
        const [from, to] = [lower, upper].map((tab) => [ofPlate(tab, camera, 0, 0).screen.x, ofPlate(tab, camera, tab.userData.width as number, 0).screen.x])
        expect(Math.min(from[1], to[1]) - Math.max(from[0], to[0]), `${at}, pixels of width they share`).toBeGreaterThan(0)
        for (const [tab, other] of [
          [lower, upper],
          [upper, lower],
        ]) {
          const middle = ofPlate(tab, camera, (tab.userData.width as number) / 2, TAB.height / 2).screen
          expect(takesPressAt(camera, middle, tab), `${at}: a press on a plate`).toBe(true)
          expect(takesPressAt(camera, middle, other), `${at}: the same press, asked of the other plate`).toBe(false)
        }
      }
    }
  })

  it('takes a press where it is drawn from eight sides and four heights, and none where it stood a quarter turn earlier', async () => {
    await tabsOn(0)
    const [tab] = tabs()
    const width = tab.userData.width as number
    for (const down of [60, 35, 10, -20]) {
      for (const side of SIDES) {
        const stood = ofPlate(tab, lookFrom(side - 90, down), width / 2, TAB.height / 2).world.clone()
        const camera = lookFrom(side, down)
        const at = `from ${side} degrees round, ${down} degrees down`
        expect(takesPressAt(camera, ofPlate(tab, camera, width / 2, TAB.height / 2).screen), `${at}: on the plate`).toBe(true)
        expect(takesPressAt(camera, ofPlate(tab, camera, width / 2, TAB.height * 3).screen), `${at}: above the plate`).toBe(false)
        const where = stood.project(camera)
        expect(takesPressAt(camera, new THREE.Vector2((where.x * STAGE.width) / 2, (where.y * STAGE.height) / 2)), `${at}: where it stood a quarter turn earlier`).toBe(false)
      }
    }
  })

  it('lays a long name on a diamond sheet with the letters that its rim has room for and the mark of a cut, and whole again from further round: its plate ends where the laid name ends, a press on it is the name\'s and a press where the whole name would have run is not', async () => {
    const name = 'Services that answer every request by name'
    // The stage of these rows lays a text as a mesh that says its words.
    const said = (): string => tabs()[0].getObjectByName('text')!.userData.text as string
    const plateEnds = (): number => new THREE.Box3().setFromBufferAttribute((tabs()[0].children[0] as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute).max.x
    await tabsOn(0, [{ name, rim: sheetOutline('diamond', RECT)! }])
    expect(said()).toBe(name)
    // Square from the south the rim falls from the middle of the south-west side to the south tip, a quarter of the width.
    const camera = lookFrom(0, 35)
    frame()
    const cut = said()
    expect(cut.endsWith(CUT) && name.startsWith(cut.slice(0, -CUT.length))).toBe(true)
    expect(cut.length).toBeGreaterThan(3 + CUT.length)
    expect(cut.at(-1 - CUT.length)).not.toBe(' ')
    expect(needsSystemFont(cut)).toBe(false)
    const [tab] = tabs()
    const width = tab.userData.width as number
    // The plate with its pads is no wider than the fall of the rim: a quarter of the width of the sheet.
    expect(width).toBeLessThanOrEqual((RECT.maxX - RECT.minX) / 4)
    expect(plateEnds()).toBeCloseTo(width, 6)
    expect(takesPressAt(camera, ofPlate(tab, camera, width / 2, TAB.height / 2).screen), 'on the plate as drawn').toBe(true)
    expect(takesPressAt(camera, ofPlate(tab, camera, roughTabWidth(name) - TAB.height, TAB.height / 2).screen), 'where the whole name would have run').toBe(false)
    // The same count for the same room: a second frame lays nothing anew.
    frame()
    expect(said()).toBe(cut)
    // From 15 degrees past square a name ends at its place, left of its sheet: all of it.
    lookFrom(20, 35)
    frame()
    expect(said()).toBe(name)
    expect(tabs()[0].userData.width).toBe(roughTabWidth(name))
  })

  it('is the same plate whatever the labels setting of the drawing says', async () => {
    await tabsOn(0)
    const plates = (['flat', 'billboard'] as const).map((labelMode) => {
      useDoc.getState().updateSettings({ labelMode })
      return [35, 10].map((down) => {
        const { foot, line, tops } = drawn(lookFrom(45, down))
        return [foot.toArray(), line.toArray(), tops.toArray(), leans()]
      })
    })
    expect(plates[1]).toEqual(plates[0])
  })

  it('follows the camera in the flat view as well: looked at straight down it lies as print', async () => {
    await tabsOn(0)
    stageView.flat = 1
    lookFrom(0, 90)
    expect(leans()).toBeCloseTo(0, 4)
  })

  it('has no state of its own: the names of shapes hear the low view come at 20 degrees and go at 26 while the tab only leans by the angle', async () => {
    await tabsOn(0)
    for (const [down, low] of [
      [35, false],
      [23, false],
      [19, true],
      [23, true],
      [27, false],
      [-20, true],
      [40, false],
    ] as const) {
      const camera = lookFrom(45, down)
      expect(heard.low, `what a component hears at ${down} degrees down`).toBe(low)
      expect(leans(), `the lean at ${down} degrees down`).toBeCloseTo(90 - down, 4)
      expect(facesReader(camera), `faces the reader at ${down} degrees down`).toBe(true)
    }
  })

  it('is placed in the frame in which the camera moves, before anything else has followed the camera', async () => {
    await tabsOn(0)
    lookFrom(0, 35)
    const camera = lookFrom(90, 10)
    expect(facesReader(camera)).toBe(true)
    expect(rounded(drawn(camera).head)).toEqual([RECT.maxX, 0, RECT.maxZ])
  })

  it('hangs from the edge of a sheet that room under its layer has raised', async () => {
    const doc = useDoc.getState().doc
    const upper = useDoc.getState().addLayer({ relativeTo: doc.layers[0].id, where: 'above' })
    const plain = layerElevation(useDoc.getState().doc, upper)
    const raised = layerElevation(withStageGaps(useDoc.getState().doc, { [upper]: 90 }), upper)
    expect(raised).toBe(plain + 90)
    await tabsOn(raised)
    expect(drawn(lookFrom(0, 10, 1, raised)).head.y).toBeCloseTo(raised, 6)
  })

  it.each([90, 35, 10])('is as tall on the screen as a readable name and no taller, however far the view backs off, looked down on by %i degrees', async (down) => {
    await tabsOn(0)
    for (const zoom of [2, 1, 0.5, 0.2]) {
      const camera = lookFrom(0, down, zoom)
      const letters = drawn(camera).tops.y * TAB.fontSize
      expect(letters, `at a zoom of ${zoom}`).toBeCloseTo(Math.max(TAB.minTextPixels, TAB.fontSize * zoom), 6)
    }
    // Backed off further than a name may grow for: it has grown as far as it may.
    lookFrom(0, down, 0.05)
    expect(tabs()[0].scale.x).toBe(TAB.maxGrowth)
  })
})

describe("a layer's name tab as the camera moves a degree at a time", () => {
  interface Stand {
    at: string
    /** Where the head of the plate begins. */
    head: THREE.Vector3
    /** The way the face of the plate looks, out of it. */
    face: THREE.Vector3
    size: number
  }

  /** The plate as it is drawn for a camera at this stand, with the whole sheet in the picture. */
  function plateFrom(side: number, down: number): Stand {
    const camera = lookFrom(side, down, 0.3, 120)
    const [tab] = tabs()
    tab.updateWorldMatrix(true, false)
    return { at: `${down} degrees down from ${side} degrees round`, head: ofPlate(tab, camera, 0, TAB.height).world, face: new THREE.Vector3(0, 0, 1).transformDirection(tab.matrixWorld), size: tab.scale.x }
  }

  const LONGER = Math.max(RECT.maxX - RECT.minX, RECT.maxZ - RECT.minZ)

  /** Between two neighbouring stands the face turns by a degree, the head moves by `headMay` and the size by a twentieth, at the most. */
  function expectNoJump(was: Stand, now: Stand, headMay: number): void {
    const between = `from ${was.at} to ${now.at}`
    expect(was.face.angleTo(now.face) / DEG, `${between}: degrees the face turned`).toBeLessThanOrEqual(1.01)
    expect(was.head.distanceTo(now.head), `${between}: the head moved`).toBeLessThanOrEqual(headMay + 1e-6)
    expect(Math.abs(now.size - was.size) / was.size, `${between}: the size changed`).toBeLessThanOrEqual(1 / 20)
  }

  /** The same stand gives the same plate, whatever way the camera came there. */
  function expectSame(was: Stand, now: Stand): void {
    expect(was.head.distanceTo(now.head), `${now.at}: the head, there and back`).toBeLessThan(1e-6)
    expect(was.face.angleTo(now.face) / DEG, `${now.at}: the face, there and back`).toBeLessThan(1e-4)
    expect(now.size, `${now.at}: the size, there and back`).toBeCloseTo(was.size, 9)
  }

  /** Walks the stands there and back again. */
  function sweep(stands: [number, number][], headMay: number): void {
    const there = stands.map(([side, down]) => plateFrom(side, down))
    there.slice(1).forEach((now, i) => expectNoJump(there[i], now, headMay))
    const back = stands.toReversed().map(([side, down]) => plateFrom(side, down))
    back.slice(1).forEach((now, i) => expectNoJump(back[i], now, headMay))
    back.toReversed().forEach((now, i) => expectSame(there[i], now))
  }

  it('never jumps on a whole turn round the drawing at the height a drawing opens at, one way and back: a degree moves it by a fifth of its edge and of its own width at the most', async () => {
    await tabsOn(120)
    lookFrom(0, 35, 0.3, 120)
    const [tab] = tabs()
    sweep(
      [...Array(361).keys()].map((side) => [side, 35]),
      LONGER / 5 + ((tab.userData.width as number) * tab.scale.x) / 5,
    )
  })

  it.each([0, 35])('never jumps from straight above down to under the sheets and back, from %i degrees round, and its head stays where it is', async (side) => {
    await tabsOn(120)
    sweep(
      [...Array(121).keys()].map((step) => [side, 90 - step]),
      0,
    )
  })
})
