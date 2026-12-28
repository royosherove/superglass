import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, settled, viewAtRest } from './helpers.ts'

/** The icon set whose lines are drawn by hand. */
const SET = 'hand-drawn'
/** The name that the wire by hand of a shape has on the stage (src/scene/nodes/wireLine.ts). */
const WIRE = 'wire-by-hand'
/** The kinds that wear a wire in the 3D view, each with the pieces of its two passes; a round one has as many as its loop takes, and its two side lines. */
const WIRED = { box: 96, diamond: 96, hexagon: 144, roundedBox: null, ellipse: null } as const
/** The pieces of the two side lines of a round shape, in two passes: the only ones of its wire that leave the floor. */
const SIDE_LINES = 24
/** Two that stand as they do under any set. */
const AS_EVER = ['person', 'pipe']

const SHAPES = [...Object.keys(WIRED), ...AS_EVER].map((kind, at) => ({ id: `n_${kind}`, kind, x: (at % 4) * 280, z: Math.floor(at / 4) * 220, label: kind }))

/** Two shapes that step back, one of each kind of wire, beside a person, who wears none and is told to stand out. */
const STEP_BACK = ['box', 'roundedBox'].map((kind) => `n_${kind}`)
const STANDS_OUT = 'n_person'
const BESIDE = [...STEP_BACK, STANDS_OUT].map((id, at) => ({ id, kind: id.slice(2), x: at * 320, z: 0, label: '' }))
/** At or above this the lightest channel of a pixel is the bare page, where the page is white. */
const PAGE = 250

/** A new drawing of shapes, under the set that Shift+T leaves for the set by hand. */
const drawShapes = (page: Page, shapes: ReadonlyArray<{ id: string; kind: string; x: number; z: number; label: string }> = SHAPES): Promise<string> =>
  page.evaluate(
    ({ shapes, set }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Wires')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const shape of shapes) store.addNode({ layerId, ...shape })
      const sets = (window.__app.art.shapeThemes() as Array<{ id: string }>).map((one) => one.id)
      const before = sets[sets.indexOf(set) - 1]
      store.setShapeTheme(before)
      window.__app.bridge.camera.fit('all', { animate: false })
      return before
    },
    { shapes, set: SET },
  )

const setNow = (page: Page): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme as string)

/** What stands of one wire: its pieces, how many of them leave the floor, the geometry it is drawn from, and how it is painted. */
interface Worn {
  pieces: number
  upright: number
  geometry: string
  wide: number
  depthTest: boolean
  seeThrough: boolean
}

/** The wires on the stage, by the shape that wears each. */
const wiresWorn = (page: Page): Promise<Record<string, Worn>> =>
  page.evaluate((name) => {
    type Ends = { count: number; getY(at: number): number }
    type Wire = { name: string; parent: { name: string }; geometry: { uuid: string; attributes: { instanceStart: Ends; instanceEnd: Ends } }; material: { linewidth: number; depthTest: boolean; transparent: boolean } }
    const worn: Record<string, Worn> = {}
    window.__app.bridge.root.scene.traverse((object: Wire) => {
      if (object.name !== name) return
      const { instanceStart: from, instanceEnd: to } = object.geometry.attributes
      let upright = 0
      for (let at = 0; at < from.count; at++) if (from.getY(at) !== 0 || to.getY(at) !== 0) upright++
      worn[object.parent.name] = { pieces: from.count, upright, geometry: object.geometry.uuid, wide: object.material.linewidth, depthTest: object.material.depthTest, seeThrough: object.material.transparent }
    })
    return worn
  }, WIRE)

/**
 * The draw calls of a whole frame at rest: taken once three frames in a row agree. The 3D stage is drawn in more
 * than one pass and the renderer counts each pass anew: here the passes of a frame are counted together.
 */
const callsAtRest = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const root = window.__app.bridge.root
    const { info } = root.gl
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const counts: number[] = []
    info.autoReset = false
    while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
      info.reset()
      root.invalidate()
      await frame()
      await frame()
      counts.push(info.render.calls)
    }
    info.autoReset = true
    return counts.at(-1) ?? -1
  })

/** Whether nothing of the stage is still arriving, by the app's own rule (`stageHasArrived` of src/export/arrived.ts). */
const stageHasArrived = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.exportApi.stageHasArrived())

/**
 * A picture of the stage as it stands still, by the steps of `pictureAtRest` of e2e/helpers.ts, which takes the
 * whole page: the view at rest, then two pictures in a row that are the same to the pixel, taken while the stage
 * has arrived both before the first and after the second. The readable names of a view come after the camera has
 * stopped, so the view rests first; and before the two pictures the stage draws what it has once more, because of
 * two drawings in two frames in a row the browser can go on showing the first.
 */
async function pictureAtRest(page: Page, stage: Locator): Promise<Buffer> {
  await viewAtRest(page)
  let picture!: Buffer
  await expect
    .poll(
      async () => {
        if (!(await stageHasArrived(page))) return false
        await page.evaluate(() => window.__app.bridge.root.invalidate())
        await settled(page)
        const first = await stage.screenshot()
        picture = await stage.screenshot()
        return first.equals(picture) && (await stageHasArrived(page))
      },
      { timeout: 30_000 },
    )
    .toBe(true)
  return picture
}

const wired = async (page: Page): Promise<string[]> => Object.keys(await wiresWorn(page)).sort()

/** What the page says of the two side lines of a round shape, in the frame of the shape, by the camera that stands. */
interface SideLines {
  /** The sight of the camera on the ground of the shape, of length one. */
  sight: { x: number; z: number }
  /** Where each line begins on the ground: the first of its points. */
  begins: { x: number; z: number }[]
  /** How far to the right of the sight the points of each line lie at the least and at the most. */
  across: { least: number; most: number }[]
  /** How far to the right of the sight the foot of the shape reaches, and how far to the left. */
  foot: { right: number; left: number }
  /** The half of the shape's width and of its depth. */
  half: { x: number; z: number }
}

const sideLines = (page: Page, id: string): Promise<SideLines> =>
  page.evaluate(
    ({ id, name, lines }) => {
      type V = { x: number; y: number; z: number; clone(): V; sub(other: V): V }
      type Wire = { name: string; parent: { name: string }; updateWorldMatrix(up: boolean, down: boolean): void; worldToLocal(v: V): V; getWorldPosition(v: V): V; geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } }
      type Camera = { isPerspectiveCamera?: boolean; position: V; updateMatrixWorld(): void; getWorldPosition(v: V): V; getWorldDirection(v: V): V }
      const root = window.__app.bridge.root
      let wire!: Wire
      root.scene.traverse((object: Wire) => {
        if (object.name === name && object.parent.name === `node:${id}`) wire = object
      })
      const camera = root.camera as Camera
      camera.updateMatrixWorld()
      wire.updateWorldMatrix(true, false)
      const middle = wire.worldToLocal(wire.getWorldPosition(camera.position.clone()))
      // Through a lens the sight goes from the eye to the middle of the shape; a parallel camera has one for all.
      const eye = camera.isPerspectiveCamera ? camera.getWorldPosition(camera.position.clone()) : wire.getWorldPosition(camera.position.clone()).sub(camera.getWorldDirection(camera.position.clone()))
      const from = wire.worldToLocal(eye)
      const length = Math.hypot(middle.x - from.x, middle.z - from.z)
      const sight = { x: (middle.x - from.x) / length, z: (middle.z - from.z) / length }
      const right = (x: number, z: number): number => z * sight.x - x * sight.z
      const { array } = wire.geometry.attributes.instanceStart.data
      const first = array.length - lines * 6
      const foot = { right: Number.NEGATIVE_INFINITY, left: Number.POSITIVE_INFINITY }
      for (let at = 0; at < first; at += 3) {
        foot.right = Math.max(foot.right, right(array[at], array[at + 2]))
        foot.left = Math.min(foot.left, right(array[at], array[at + 2]))
      }
      const begins: { x: number; z: number }[] = []
      const across: { least: number; most: number }[] = []
      for (let side = 0; side < 2; side++) {
        const start = first + (side * lines * 6) / 2
        begins.push({ x: array[start], z: array[start + 2] })
        const reach = { least: Number.POSITIVE_INFINITY, most: Number.NEGATIVE_INFINITY }
        for (let at = start; at < start + (lines * 6) / 2; at += 3) {
          reach.least = Math.min(reach.least, right(array[at], array[at + 2]))
          reach.most = Math.max(reach.most, right(array[at], array[at + 2]))
        }
        across.push(reach)
      }
      const { width, depth } = window.__app.useDoc.getState().doc.nodes[id].size
      return { sight, begins, across, foot, half: { x: width / 2, z: depth / 2 } }
    },
    { id, name: WIRE, lines: SIDE_LINES },
  )

/** Where the edge of an ellipse lies for a sight: the place of its outline furthest to the right of it. The one to the left is its mirror. */
function edgeOfEllipse({ sight, half }: SideLines): { x: number; z: number } {
  const [x, z] = [-sight.z * half.x, sight.x * half.z]
  const reach = Math.hypot(x, z)
  return { x: (x * half.x) / reach, z: (z * half.z) / reach }
}
/** Shows or hides every wire by hand on the stage. */
const showWires = (page: Page, shown: boolean): Promise<void> =>
  page.evaluate(
    ({ name, shown }) => {
      const { root } = window.__app.bridge
      root.scene.traverse((object: { name: string; visible: boolean }) => {
        if (object.name === name) object.visible = shown
      })
      root.invalidate()
    },
    { name: WIRE, shown },
  )

/** A square of the stage's picture, in its pixels: nothing of the page's bars lies in it. */
type Square = [left: number, top: number, side: number]

/** The square that each of the shapes that step back stands in: about its middle, half the way to its neighbour on every side. */
const squaresOf = (page: Page): Promise<Square[]> =>
  page.evaluate((ids) => {
    type Placed = { position: { clone(): unknown }; getWorldPosition(into: unknown): { project(camera: unknown): { x: number; y: number } } }
    const { scene, camera, gl } = window.__app.bridge.root
    const { clientWidth: width, clientHeight: height } = gl.domElement
    const middles = ids.map((id) => {
      const shape = scene.getObjectByName(`node:${id}`) as Placed
      const { x, y } = shape.getWorldPosition(shape.position.clone()).project(camera)
      return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height }
    })
    const side = Math.round(middles[1].x - middles[0].x)
    return middles.map(({ x, y }): Square => [Math.round(x - side / 2), Math.round(y - side / 2), side])
  }, STEP_BACK)

/**
 * The darkest pixel of a picture of the stage in each square, by its lightest channel. With `over`, a
 * second picture of the same stage, only where that one shows the bare page: what the first draws over the page
 * and the second does not.
 */
const darkest = (page: Page, picture: Buffer, squares: Square[], over?: Buffer): Promise<number[]> =>
  page.evaluate(
    async ({ pictures, squares, bare }) => {
      const read = async (png: string): Promise<ImageData> => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
        const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!
        pen.drawImage(image, 0, 0)
        return pen.getImageData(0, 0, image.width, image.height)
      }
      const lightest = ({ data }: ImageData, at: number): number => Math.max(data[at], data[at + 1], data[at + 2])
      const drawn = await read(pictures[0])
      const under = pictures.length > 1 ? await read(pictures[1]) : null
      return squares.map(([left, top, side]) => {
        let least = 255
        for (let y = top; y < top + side; y++) {
          for (let x = left; x < left + side; x++) {
            const at = 4 * (y * drawn.width + x)
            if (under && lightest(under, at) < bare) continue
            least = Math.min(least, lightest(drawn, at))
          }
        }
        return least
      })
    },
    { pictures: [picture, ...(over ? [over] : [])].map((one) => one.toString('base64')), squares, bare: PAGE },
  )

const setView = (page: Page, mode: '2d' | '3d'): Promise<void> => page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)

test.describe('the wire drawn by hand in the 3D view', () => {
  test('Shift+T to the set gives every plain shape its foot and its uprights in one object and one draw more; the flat view has none; Undo takes them away', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    const before = await drawShapes(page)
    expect(before).not.toBe(SET)
    // The new shapes have arrived before a frame is counted.
    await page.waitForTimeout(1500)
    expect(await wired(page)).toEqual([])
    const exact = await callsAtRest(page)

    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(() => wired(page)).toEqual(Object.keys(WIRED).map((kind) => `node:n_${kind}`).sort())
    const worn = await wiresWorn(page)
    for (const [kind, pieces] of Object.entries(WIRED)) {
      const wire = worn[`node:n_${kind}`]
      // A ring with corners: its sides at the foot and an upright a corner, half the pieces each. A round ring: its loop at the foot and its two side lines.
      if (pieces === null) expect([kind, wire.pieces > SIDE_LINES, wire.upright]).toEqual([kind, true, SIDE_LINES])
      else expect([kind, wire.pieces, wire.upright]).toEqual([kind, pieces, pieces / 2])
    }
    // One object a shape: a frame draws one thing more for each wire, and nothing more.
    expect((await callsAtRest(page)) - exact).toBe(Object.keys(WIRED).length)

    await setView(page, '2d')
    await expect.poll(() => wired(page)).toEqual([])
    await setView(page, '3d')
    await expect.poll(async () => (await wired(page)).length).toBe(Object.keys(WIRED).length)

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => setNow(page)).toBe(before)
    await expect.poll(() => wired(page)).toEqual([])
    // What Undo says moves on the stage for a moment: the count is taken once the stage draws one frame at a time again.
    await expect.poll(() => callsAtRest(page)).toBe(exact)
    expect(errors).toEqual([])
  })

  test('a turn of the camera makes no wire anew; far out a wire keeps a width on the screen; a face in front of an edge hides it', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    await drawShapes(page)
    await page.keyboard.press('Shift+T')
    await expect.poll(async () => (await wired(page)).length).toBe(Object.keys(WIRED).length)
    await callsAtRest(page)
    const made = await wiresWorn(page)
    // Solid lines that read the depth of the stage, as wide as the line of their shape.
    expect(Object.values(made).map((wire) => [wire.depthTest, wire.seeThrough])).toEqual(Object.keys(WIRED).map(() => [true, false]))
    const near = made['node:n_box'].wide

    await page.evaluate(() => window.__app.bridge.camera.orbitBy(40, -15, { animate: false }))
    await callsAtRest(page)
    await page.evaluate(() => window.__app.bridge.camera.zoomBy(0.12, { animate: false }))
    await callsAtRest(page)
    const turned = await wiresWorn(page)
    expect(Object.fromEntries(Object.entries(turned).map(([id, wire]) => [id, wire.geometry]))).toEqual(Object.fromEntries(Object.entries(made).map(([id, wire]) => [id, wire.geometry])))
    expect(turned['node:n_box'].wide).toBeGreaterThan(near)

    // With the depth of the stage taken from the wires the edges behind the faces come out: the picture changes, and comes back.
    await page.evaluate(() => window.__app.bridge.camera.fit('all', { animate: false }))
    await callsAtRest(page)
    const stage = page.locator('canvas').first()
    const asDrawn = await pictureAtRest(page, stage)
    const readDepth = (read: boolean) =>
      page.evaluate(
        ({ name, read }) => {
          window.__app.bridge.root.scene.traverse((object: { name: string; material: { depthTest: boolean } }) => {
            if (object.name === name) object.material.depthTest = read
          })
          window.__app.bridge.root.invalidate()
        },
        { name: WIRE, read },
      )
    await readDepth(false)
    expect((await pictureAtRest(page, stage)).equals(asDrawn)).toBe(false)
    await readDepth(true)
    expect((await pictureAtRest(page, stage)).equals(asDrawn)).toBe(true)
    expect(errors).toEqual([])
  })

  test('a round shape wears two side lines that stand where the eye sees its edge after every turn of the view, and no turn makes a wire anew; Undo takes them away', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    await drawShapes(page)
    await page.keyboard.press('Shift+T')
    await expect.poll(async () => (await wired(page)).length).toBe(Object.keys(WIRED).length)
    await callsAtRest(page)
    const made = await wiresWorn(page)
    expect([made['node:n_ellipse'].upright, made['node:n_roundedBox'].upright]).toEqual([SIDE_LINES, SIDE_LINES])

    /** How far the first point of each line of the ellipse stands off the edge that the eye sees: the form of the line there, which a turn does not change. */
    const forms: { x: number; z: number }[][] = []
    for (const [turn, tilt] of [
      [0, 0],
      [40, -15],
      [75, 10],
      [-160, 5],
    ]) {
      await page.evaluate(([by, up]) => window.__app.bridge.camera.orbitBy(by, up, { animate: false }), [turn, tilt])
      await callsAtRest(page)
      const oval = await sideLines(page, 'n_ellipse')
      const edge = edgeOfEllipse(oval)
      forms.push([
        { x: oval.begins[0].x - edge.x, z: oval.begins[0].z - edge.z },
        { x: oval.begins[1].x + edge.x, z: oval.begins[1].z + edge.z },
      ])
      for (const id of ['n_ellipse', 'n_roundedBox']) {
        const { across, foot } = await sideLines(page, id)
        // Each line lies at the edge of the foot across the sight of this very frame, within the reach of the pen, one to each side.
        expect([id, turn, Math.abs(across[0].most - foot.right) < 8, Math.abs(across[1].least - foot.left) < 8]).toEqual([id, turn, true, true])
        expect([id, turn, across[0].least > 0, across[1].most < 0]).toEqual([id, turn, true, true])
      }
    }
    // To a unit: the line is moved whole, and stands off the true edge by the same form at every turn.
    for (const form of forms) {
      for (const side of [0, 1]) {
        expect(Math.hypot(form[side].x - forms[0][side].x, form[side].z - forms[0][side].z)).toBeLessThan(1)
        expect(Math.hypot(form[side].x, form[side].z)).toBeLessThan(5)
      }
    }
    // No turn made a wire anew.
    const turned = await wiresWorn(page)
    expect(Object.fromEntries(Object.entries(turned).map(([id, wire]) => [id, wire.geometry]))).toEqual(Object.fromEntries(Object.entries(made).map(([id, wire]) => [id, wire.geometry])))

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => wired(page)).toEqual([])
    expect(errors).toEqual([])
  })

  test('a shape that steps back takes its foot and its uprights with it: over the page they are nearer to its faint line round the top than to the ink; whole, they are as dark as that line', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    await drawShapes(page, BESIDE)
    await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ background: '#ffffff' }))
    await page.keyboard.press('Shift+T')
    await expect.poll(() => setNow(page)).toBe(SET)
    await expect.poll(() => wired(page)).toEqual(STEP_BACK.map((id) => `node:${id}`).sort())
    const stage = page.locator('canvas').first()
    const squares = await squaresOf(page)
    /** The stage as it stands, with its wires and without them. */
    const both = async (): Promise<{ worn: Buffer; bare: Buffer }> => {
      const worn = await pictureAtRest(page, stage)
      await showWires(page, false)
      const bare = await pictureAtRest(page, stage)
      await showWires(page, true)
      return { worn, bare }
    }

    const whole = await both()
    const ink = await darkest(page, whole.worn, squares, whole.bare)
    const topInk = await darkest(page, whole.bare, squares)

    await page.evaluate((id) => window.__app.useUI.getState().setStandOut({ nodeIds: [id], edgeIds: [] }), STANDS_OUT)
    await expect.poll(async () => Object.values(await wiresWorn(page)).every((wire) => wire.seeThrough)).toBe(true)
    const faint = await both()
    const top = await darkest(page, faint.bare, squares)
    const edge = await darkest(page, faint.worn, squares, faint.bare)
    // A picture of the stage has a pixel of its own for each of the page's.
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(1)
    for (const at of STEP_BACK.keys()) {
      // Whole, a wire over the page is as dark as the line round the top.
      expect(ink[at]).toBeLessThanOrEqual(topInk[at])
      // The line round the top of a shape that stepped back is far lighter than the ink …
      expect(top[at] - ink[at]).toBeGreaterThan(60)
      // … and its wire went with it.
      expect(edge[at]).toBeGreaterThan((ink[at] + top[at]) / 2)
    }
    expect(errors).toEqual([])
  })
})

/** Four names of a drawing: on the face of a box, under a figure, in the corner of a zone, and a text shape. */
const NAMED = [
  { id: 'n_zone', kind: 'zone', x: 160, z: 60, label: 'Bakery line 2' },
  { id: 'n_box', kind: 'box', x: 60, z: 60, label: 'Proof box' },
  { id: 'n_person', kind: 'person', x: 260, z: 60, label: 'Night baker' },
  { id: 'n_text', kind: 'text', x: 160, z: 260, label: 'Weigh and pack' },
]

/** How one name stands on the stage: what paints it and how its words are turned. */
interface NamePainted {
  /** The meshes of the pen and the texts in the usual letters under its shape. */
  painters: number
  /** The turn of the words about their own middle, in half turns; null where no painter stands. */
  halfTurns: number | null
  /** Whether a plate stands behind the words. */
  plate: boolean
}

/** The names of the shapes of `NAMED` as they stand on the stage. */
const namesPainted = (page: Page): Promise<Record<string, NamePainted>> =>
  page.evaluate((ids) => {
    type Drawn = { name: string; textRenderInfo?: unknown; parent: { rotation: { z: number } }; traverse(each: (object: Drawn) => void): void }
    const painted: Record<string, NamePainted> = {}
    for (const id of ids) {
      const shape = window.__app.bridge.root.scene.getObjectByName(`node:${id}`) as Drawn | undefined
      const words: Drawn[] = []
      let plate = false
      shape?.traverse((object) => {
        if (object.name === 'pen-text' || object.textRenderInfo !== undefined) words.push(object)
        if (object.name === 'name-plate') plate = true
      })
      painted[id] = { painters: words.length, halfTurns: words.length ? Math.round(words[0].parent.rotation.z / Math.PI) : null, plate }
    }
    return painted
  }, NAMED.map(({ id }) => id))

test.describe('the names of a drawing by hand in the 3D view', () => {
  test('every name has one painter: it lies as it is drawn from the front, half round from behind, and stands where names face the camera', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    await drawShapes(page, NAMED)
    await page.keyboard.press('Shift+T')
    expect(await setNow(page)).toBe(SET)
    const ids = NAMED.map(({ id }) => id)
    const lying = (halfTurns: number): Record<string, NamePainted> => Object.fromEntries(ids.map((id) => [id, { painters: 1, halfTurns, plate: false }]))
    await expect.poll(() => namesPainted(page)).toEqual(lying(0))

    await page.evaluate(() => window.__app.bridge.camera.orbitBy(180, 0, { animate: false }))
    await expect.poll(() => namesPainted(page)).toEqual(lying(1))
    await page.evaluate(() => window.__app.bridge.camera.orbitBy(180, 0, { animate: false }))
    await expect.poll(() => namesPainted(page)).toEqual(lying(0))

    // Names that face the camera: the name of the box stands on a tag, the title and the text stand on their spots, the name under the figure stays under it.
    await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ labelMode: 'billboard' }))
    await expect.poll(() => namesPainted(page)).toEqual({
      n_zone: { painters: 1, halfTurns: 0, plate: false },
      n_box: { painters: 1, halfTurns: 0, plate: true },
      n_person: { painters: 1, halfTurns: 0, plate: false },
      n_text: { painters: 1, halfTurns: 0, plate: false },
    })
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => namesPainted(page)).toEqual(lying(0))
    expect(errors).toEqual([])
  })

  test('every name but that of a note is written by the pen, from the front, from behind and where names face the camera; under another set each is printed', async ({ page }) => {
    const note = { id: 'n_note', kind: 'note', x: 460, z: 260, label: 'Call the miller' }
    const byPen = (): Promise<string[]> =>
      page.evaluate(() => {
        type Drawn = { name: string; parent: Drawn | null; traverse(each: (object: Drawn) => void): void }
        const written: string[] = []
        window.__app.bridge.root.scene.traverse((object: Drawn) => {
          if (object.name !== 'pen-text') return
          let shape: Drawn | null = object
          while (shape && !shape.name.startsWith('node:')) shape = shape.parent
          written.push(shape?.name.slice('node:'.length) ?? 'no shape')
        })
        return written.sort()
      })
    const named = NAMED.map(({ id }) => id).sort()
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    await drawShapes(page, [...NAMED, note])
    await settled(page)
    expect(await byPen()).toEqual([])

    await page.keyboard.press('Shift+T')
    await expect.poll(byPen).toEqual(named)
    await page.evaluate(() => window.__app.bridge.camera.orbitBy(180, 0, { animate: false }))
    await expect.poll(byPen).toEqual(named)
    await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ labelMode: 'billboard' }))
    await expect.poll(byPen).toEqual(named)
    await setView(page, '2d')
    await expect.poll(byPen).toEqual(named)

    await page.keyboard.press('ControlOrMeta+z')
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(byPen).toEqual([])
    expect(errors).toEqual([])
  })
})
