import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { sheetsOfOneSize } from './sheetFit.ts'

/**
 * In the 3D view the names of the layers turn and tilt with the view as the camera goes round a drawing, comes down
 * to its level and goes under it: each faces the reader at every angle, hangs from the rim of its own sheet at the
 * corner nearest the reader on the left, and nothing of it jumps. A person turns "Layered system" (bottom to top
 * Data, Services and Experience) in a window of 1280 x 720, in the classic and in the simple interface, and presses
 * the names where they are drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=layered-system&mode=3d', simple: 'sample=layered-system&mode=3d&shell=lean' }
const NAMES = ['Data', 'Services', 'Experience']
/** Round the drawing, every 45 degrees from the south. */
const SIDES = [0, 45, 90, 135, 180, 225, 270, 315]
/** How far the camera looks down: where a drawing opens, steeply, level with it, and from under its sheets. */
const OPENING = 35
const STEEP = 60
const LEVEL = 10
const BELOW = -20

type Pt = [number, number]

/** What the stage drew in one frame: the turn of its camera, how far round the drawing and how far down it looks, and each name as drawn. */
interface Frame {
  camera: number[]
  round: number
  down: number
  /** By the layer's name: the turn of the plate in space, where its head begins on the page, and one step along its letters and one toward their tops (up the page). */
  names: Record<string, { turn: number[]; head: Pt; line: Pt; tops: Pt }>
}
/**
 * How far the head of a name may move on the page between two frames, in px, when the camera turned so many
 * degrees between them. It moves most while the name goes from one corner of its sheet to the next: along an edge,
 * which is never longer on the page than the page is wide, over ten degrees of the camera's turn. A busy machine
 * draws fewer frames, each with more of the turn in it, so the bound goes by the turn and not by the frame. A
 * change of edge at one step was some hundreds of px in a frame of half a degree.
 */
const headMayMove = (pageWidth: number, cameraTurned: number): number => (pageWidth / 10) * Math.max(cameraTurned, 0.5) + 8

interface Name {
  id: string
  name: string
  /** The middle of the plate on the page, and the middle of its end, where the eye and the pin stand. */
  x: number
  y: number
  end: Pt
  /** One step along the line of the letters and one toward their tops, on the page: across to the right, and UP the page. */
  line: Pt
  tops: Pt
  /** The plate's box on the page: left, top, right, bottom. */
  box: [number, number, number, number]
  /** The plate's four corners on the page, round it. */
  quad: Pt[]
  /** In the drawing's own space (x east, y up, z south): the two ends of the head of the plate, where the name begins and where it ends, and its middle. */
  corner: number[]
  headEnd: number[]
  middle: number[]
}

/** How many frames in a row the stage has drawn the same names, for the camera where it stands, before they are at rest. */
const FRAMES_THE_SAME = 3
/** How many frames a wait looks at before it gives up and says so: five seconds at sixty frames a second. */
const FRAMES_AT_MOST = 300
/**
 * How many frames the waits of one case may look at for each time it asks. A wait that ends with the view it waits
 * for looks at a handful; one that lets a view stand for a time looks at more than this however slowly frames come.
 */
const FRAMES_A_WAIT = 24

/** By its page: how often a case has asked for the names at rest, how often of those the view was waited for first, and how many frames its waits looked at together. */
const waited = new WeakMap<Page, { asked: number; behindTheView: number; frames: number }>()

/**
 * The names of the layers as the stage draws them, bottom layer first, read from the letters themselves in the
 * frame in which they are at rest. The page is looked at in every frame until, for `same` frames in a row, the stage
 * owes no drawing and lays out no text, no diagram is on its way, every name is turned as the camera of that frame
 * is, and the camera and the names stand where they stood the frame before. It says how many frames it looked at,
 * and gives up after `atMost` of them.
 */
const namesWhenDrawn = (page: Page) =>
  page.evaluate(
    ([same, atMost]) =>
      new Promise<{ seen: Name[]; frames: number; rested: boolean }>((resolve) => {
        const { bridge, exportApi, useDoc, useUI } = window.__app
        const read = (): { seen: Name[]; forThisView: boolean } => {
          const { scene, camera, gl } = bridge.root
          const stage = gl.domElement.getBoundingClientRect()
          const layers: { id: string; name: string }[] = useDoc.getState().doc.layers
          const cameraTurn = camera.getWorldQuaternion(camera.quaternion.clone())
          // oxlint-disable-next-line typescript/no-explicit-any
          const onPage = (o: any, x: number, y: number): [number, number] => {
            const p = o.position.clone().set(x, y, 0).applyMatrix4(o.matrixWorld).project(camera)
            return [stage.left + ((p.x + 1) / 2) * stage.width, stage.top + ((1 - p.y) / 2) * stage.height]
          }
          const found: Name[] = []
          let forThisView = true
          // oxlint-disable-next-line typescript/no-explicit-any
          scene.traverse((o: any) => {
            if (o.name !== 'sheet-tab') return
            for (let up = o; up; up = up.parent) if (!up.visible) return
            o.updateWorldMatrix(true, true)
            // oxlint-disable-next-line typescript/no-explicit-any
            let letters: any = null
            // oxlint-disable-next-line typescript/no-explicit-any
            o.traverse((part: any) => void (letters === null && typeof part.text === 'string' && (letters = part)))
            if (letters === null) return
            // A name faces the camera that it was last drawn for: one that the camera has turned away from since is still to be drawn.
            if (Math.abs(o.getWorldQuaternion(camera.quaternion.clone()).dot(cameraTurn)) < 1 - 1e-9) forThisView = false
            const [fromX, fromY] = onPage(letters, 0, 0)
            const [alongX, alongY] = onPage(letters, 1, 0)
            const [upX, upY] = onPage(letters, 0, 1)
            const { width, height } = o.userData
            const corners = [onPage(o, 0, 0), onPage(o, width, 0), onPage(o, 0, height), onPage(o, width, height)]
            const inSpace = (x: number, y: number): number[] => o.position.clone().set(x, y, 0).applyMatrix4(o.matrixWorld).toArray()
            const [x, y] = onPage(o, width / 2, height / 2)
            found.push({
              id: o.userData.layerId,
              name: layers.find((layer) => layer.id === o.userData.layerId)?.name ?? '',
              x,
              y,
              end: onPage(o, width, height / 2),
              line: [alongX - fromX, fromY - alongY],
              tops: [upX - fromX, fromY - upY],
              box: [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1])), Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1]))],
              quad: [corners[0], corners[1], corners[3], corners[2]],
              corner: inSpace(0, height),
              headEnd: inSpace(width, height),
              middle: inSpace(width / 2, height / 2),
            })
          })
          return { seen: found.sort((a, b) => layers.findIndex((layer) => layer.id === a.id) - layers.findIndex((layer) => layer.id === b.id)), forThisView }
        }
        let was = ''
        let stood = 0
        let frames = 0
        const look = () => {
          frames++
          const { seen, forThisView } = read()
          const arrived = forThisView && exportApi.stageHasArrived() && useUI.getState().diagramTransition === null
          const now = JSON.stringify([bridge.camera.getPose(), seen])
          stood = !arrived ? 0 : now === was ? stood + 1 : 1
          was = now
          if (stood >= same || frames >= atMost) resolve({ seen, frames, rested: stood >= same })
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    [FRAMES_THE_SAME, FRAMES_AT_MOST],
  )

/**
 * The names once the stage has drawn them for the view as it stands (`namesWhenDrawn`). A framing that is still the
 * automatic one may yet follow a card of the interface that came or went, a turn of the rig's watch later: there
 * the view is waited for first, as every case waits for it.
 */
async function namesAtRest(page: Page): Promise<Name[]> {
  const automatic: boolean = await page.evaluate(() => window.__app.bridge.camera.framingIsAutomatic())
  if (automatic) await viewAtRest(page)
  const { seen, frames, rested } = await namesWhenDrawn(page)
  const so = waited.get(page) ?? { asked: 0, behindTheView: 0, frames: 0 }
  waited.set(page, { asked: so.asked + 1, behindTheView: so.behindTheView + Number(automatic), frames: so.frames + frames })
  expect(rested, `the names of the layers stood still within ${FRAMES_AT_MOST} frames`).toBe(true)
  expect(seen.map((one) => one.name)).toEqual(NAMES)
  return seen
}

/** The waits of a case looked at few frames: each ended with the view it waited for, not after a time by the clock. The report of the case says how many. */
function expectShortWaits(page: Page): void {
  const { asked, behindTheView, frames } = waited.get(page)!
  test.info().annotations.push({ type: 'waits for the names', description: `${asked} waits, ${behindTheView} of them behind the wait for the view, looked at ${frames} frames` })
  expect(frames, `frames that the ${asked} waits for the names looked at together`).toBeLessThan(asked * FRAMES_A_WAIT)
}

/** The view a drawing opened with: every stand is taken round what it looks at, from as far. */
const viewNow = (page: Page) => page.evaluate(() => window.__app.bridge.camera.getPose()) as Promise<{ position: number[]; target: number[] }>

/** The camera `side` degrees round from the south, looking down by `down` degrees (up from under the sheets when negative), placed at once. */
async function lookFrom(page: Page, home: { position: number[]; target: number[] }, side: number, down: number): Promise<Name[]> {
  await page.evaluate(
    ([home, side, down]) => {
      const turn = (side * Math.PI) / 180
      const tilt = (down * Math.PI) / 180
      const far = Math.hypot(...home.position.map((value, axis) => value - home.target[axis]))
      const from = [Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt)]
      return window.__app.bridge.camera.setPose({ ...home, position: home.target.map((value, axis) => value + from[axis] * far) } as never, { animate: false })
    },
    [home, side, down] as const,
  )
  return namesAtRest(page)
}

const length = ([x, y]: Pt): number => Math.hypot(x, y)
/** Degrees by which the line of the letters leaves level, running to the right. */
const offLevel = (one: Name): number => Math.abs((Math.atan2(one.line[1], one.line[0]) * 180) / Math.PI)
/** Letters seen from behind read right to left. */
const mirrored = (one: Name): boolean => one.line[0] * one.tops[1] - one.line[1] * one.tops[0] <= 0
/** The tops of the letters point down the page, within 45 degrees. */
const upsideDown = (one: Name): boolean => one.tops[1] < -length(one.tops) * Math.SQRT1_2
/** The plate faces the reader: its letters are as tall as they are wide apart. */
const stands = (one: Name): boolean => offLevel(one) <= 15 && one.tops[1] > 0 && !mirrored(one) && length(one.tops) > length(one.line) * 0.95

/** How tall the letters are on the page, in px: the font's size across the line of the letters. */
const lettersTall = (one: Name): number => (Math.abs(one.line[0] * one.tops[1] - one.line[1] * one.tops[0]) / Math.max(length(one.line), 1e-6)) * 14

/** Whether two plates, each by its corners on the page, have a line between them. */
function clearOf(a: Pt[], b: Pt[]): boolean {
  for (const quad of [a, b]) {
    for (const [i, [x, y]] of quad.entries()) {
      const [nextX, nextY] = quad[(i + 1) % quad.length]
      const across = ([px, py]: Pt): number => px * (y - nextY) + py * (nextX - x)
      if (Math.max(...a.map(across)) <= Math.min(...b.map(across)) || Math.max(...b.map(across)) <= Math.min(...a.map(across))) return true
    }
  }
  return false
}

/** Names are apart when their plates are. */
function expectPlatesApart(seen: Name[], where: string): void {
  for (const [i, one] of seen.entries()) {
    for (const other of seen.slice(i + 1)) expect(clearOf(one.quad, other.quad), `${one.name} and ${other.name} apart ${where}`).toBe(true)
  }
}

/** Where a point of the drawing's own space is on the page now. */
const onPageNow = (page: Page, point: number[]) =>
  page.evaluate((point) => {
    const { camera, gl } = window.__app.bridge.root
    const stage = gl.domElement.getBoundingClientRect()
    const p = camera.position.clone().set(point[0], point[1], point[2]).project(camera)
    return [stage.left + ((p.x + 1) / 2) * stage.width, stage.top + ((1 - p.y) / 2) * stage.height]
  }, point) as Promise<Pt>

const layerState = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const ui = useUI.getState()
    return { inHand: ui.activeLayerId as string, held: ui.layerCutHeldId as string | null, hidden: useDoc.getState().doc.layers.filter((l: { visible: boolean }) => !l.visible).map((l: { id: string }) => l.id) as string[] }
  })

/** The presses of a name where it is drawn: a click, the other button, and a press that is held. */
async function pressesLand(page: Page, seen: Name[], where: string): Promise<void> {
  // A click on the name of a layer that is not in hand takes it in hand.
  const before = await layerState(page)
  const taken = seen.find((one) => one.id !== before.inHand)!
  await page.mouse.click(taken.x, taken.y)
  await expect.poll(async () => (await layerState(page)).inHand, { message: `a click on ${taken.name} ${where}` }).toBe(taken.id)

  // The other button on another name opens that layer's menu: its first row hides that layer.
  const other = seen.find((one) => one.id !== taken.id)!
  await page.mouse.move(other.x - 4, other.y, { steps: 3 })
  await page.mouse.move(other.x, other.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
  const menu = page.getByRole('menu', { name: 'Layer menu' })
  await expect(menu.getByRole('menuitem').first(), `the menu of ${other.name} ${where}`).toContainText('Hide this layer')
  await menu.getByRole('menuitem').first().click()
  await expect.poll(async () => (await layerState(page)).hidden, { message: `the menu ${where} is the menu of ${other.name}` }).toEqual([other.id])
  await page.evaluate(() => window.__app.useDoc.getState().undo())
  await expect.poll(async () => (await layerState(page)).hidden).toEqual([])
  const again = await namesAtRest(page)

  // A press that is held shows that layer and the ones beneath it, and the pin stands at the end of its plate.
  const held = again.find((one) => one.id === other.id)!
  await page.mouse.move(held.x, held.y, { steps: 3 })
  await page.mouse.down()
  await expect.poll(async () => (await layerState(page)).held, { message: `a press held on ${held.name} ${where}` }).toBe(held.id)
  // The pin on the stage (the Layers pane has one on its row too).
  const pin = await page.locator(`.layers__pin--stage[data-layer-pin="${held.id}"]`).boundingBox()
  expect(pin, `the pin of ${held.name} ${where}`).not.toBeNull()
  const fromEnd = Math.hypot(pin!.x + pin!.width / 2 - held.end[0], pin!.y + pin!.height / 2 - held.end[1])
  expect(fromEnd, `the pin from the end of the plate of ${held.name} ${where}, in px`).toBeLessThan(40)
  await page.mouse.up()
  await expect.poll(async () => (await layerState(page)).held).toBeNull()
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('the names of the layers read left to right, the right way up, from eight sides, from above and from below, and a press on a name where it is drawn takes its layer in hand', async ({ page }) => {
      // The names are held one above the other, at the corner that sheets of one size share.
      await sheetsOfOneSize(page)
      await openApp(page, query)
      await namesAtRest(page)
      const home = await viewNow(page)

      // Steeply from above, as a drawing opens, level with it and from under its sheets the names face the reader:
      // left to right, the right way up, apart.
      for (const [down, where] of [
        [STEEP, 'steeply from above'],
        [OPENING, 'as a drawing opens'],
        [LEVEL, 'level'],
        [BELOW, 'from below'],
      ] as const) {
        for (const side of SIDES) {
          const seen = await lookFrom(page, home, side, down)
          for (const one of seen) {
            const at = `${one.name} ${where} from ${side} degrees round`
            expect(offLevel(one), `${at}: degrees off level`).toBeLessThanOrEqual(2)
            expect(one.tops[1], `${at}: the tops of the letters point up`).toBeGreaterThan(0)
            expect(mirrored(one), `${at}: mirrored`).toBe(false)
            expect(stands(one), `${at}: faces the reader`).toBe(true)
          }
          // Looked down on steeply the stage cuts the near corner of the sheets at this distance, and the names slide
          // along their edges to stay in it: there they are not held apart.
          if (down !== STEEP) expectPlatesApart(seen, `${where} from ${side} degrees round`)
        }
      }

      // Straight down they are print: left to right, the right way up. The names of sheets that lie one over the
      // other lie one over the other too.
      for (const one of await lookFrom(page, home, 0, 90)) {
        const at = `${one.name} looked at straight down`
        expect(mirrored(one), `${at}: mirrored`).toBe(false)
        expect(upsideDown(one), `${at}: upside down`).toBe(false)
        expect(offLevel(one), `${at}: degrees off level`).toBeLessThanOrEqual(2)
      }

      // A press lands on the name where it is drawn, from above, level and from below.
      await pressesLand(page, await lookFrom(page, home, 0, OPENING), 'from the south, looked down on')
      await pressesLand(page, await lookFrom(page, home, 90, LEVEL), 'from the east, level')
      await pressesLand(page, await lookFrom(page, home, 180, BELOW), 'from the north, from below')

      // By a real hand: the right button pulled until the view is low, and the names face the reader all the way.
      await lookFrom(page, home, 0, OPENING)
      const { width, height } = page.viewportSize()!
      const from = { x: Math.round(width * 0.45), y: Math.round(height * 0.75) }
      await page.mouse.move(from.x, from.y)
      await page.mouse.down({ button: 'right' })
      for (let pulled = 20; pulled <= 300; pulled += 20) {
        await page.mouse.move(from.x, from.y - pulled, { steps: 4 })
        expect((await namesAtRest(page)).map(stands), `the names face the reader after the right button was pulled up by ${pulled} px`).toEqual([true, true, true])
      }
      await page.mouse.up({ button: 'right' })
      await page.mouse.move(from.x, 12)

      // With reduced motion the names face the reader as soon as the view rests, as without it.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await lookFrom(page, home, 0, OPENING)
      expect((await lookFrom(page, home, 0, LEVEL)).map(stands)).toEqual([true, true, true])
      expectShortWaits(page)
    })

    test('looked down on, each name hangs at the corner of its own sheet nearest the reader on the left and reads level from eight sides, and on a slow turn it goes to the next corner with no step', async ({ page }) => {
      // The names are held apart, with letters of their full height, where sheets of one size hang them.
      await sheetsOfOneSize(page)
      await openApp(page, query)
      await namesAtRest(page)
      const home = await viewNow(page)

      const from: Record<number, Name[]> = {}
      for (const down of [OPENING, STEEP]) {
        for (const side of SIDES) {
          const seen = await lookFrom(page, home, side, down)
          for (const one of seen) {
            const at = `${one.name} looked down on by ${down} degrees from ${side} degrees round`
            expect(one.line[0], `${at}: runs to the right`).toBeGreaterThan(0)
            expect(offLevel(one), `${at}: degrees off level`).toBeLessThanOrEqual(2)
            expect(one.tops[1], `${at}: the tops of the letters point up`).toBeGreaterThan(0)
            expect(mirrored(one), `${at}: mirrored`).toBe(false)
            expect(lettersTall(one), `${at}: the height of its letters, in px`).toBeGreaterThanOrEqual(11.5)
          }
          // Looked down on steeply from between two sides the stage cuts the near corner of the sheets at this distance,
          // and the names slide along their edges to stay in it: there they are not held apart.
          if (down === OPENING || side % 90 === 0) expectPlatesApart(seen, `looked down on by ${down} degrees from ${side} degrees round`)
          if (down === OPENING) from[side] = seen
        }
      }

      // Each at a corner of its own sheet, on the plane of its layer: seen square to a side its name begins at the corner
      // to the reader's left; from half way to the next side it ends there. The sheets lie one over the other, so the
      // south-west and the north-east corner say where the other two are.
      const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01
      for (const [i, name] of NAMES.entries()) {
        const [south, east, north, west] = [0, 90, 180, 270].map((side) => from[side][i].corner)
        expect(south[0] < north[0] && south[2] > north[2], `${name}: the south-west corner from the south, the north-east one from the north`).toBe(true)
        expect(near(east[0], north[0]) && near(east[2], south[2]), `${name} from the east: at the south-east corner of its sheet`).toBe(true)
        expect(near(west[0], south[0]) && near(west[2], north[2]), `${name} from the west: at the north-west corner of its sheet`).toBe(true)
        expect(near(east[1], south[1]) && near(west[1], south[1]) && near(north[1], south[1]), `${name}: on the plane of its own layer from every side`).toBe(true)
        if (i > 0) expect(south[1], `${name}: above the layer under it`).toBeGreaterThan(from[0][i - 1].corner[1])
        const ends = from[45][i].headEnd
        expect(near(ends[0], south[0]) && near(ends[1], south[1]) && near(ends[2], south[2]), `${name} from half way to the east: it ends at the south-west corner`).toBe(true)
      }

      // A slow turn through the half way between the south and the east and back, a degree at a time, where a name
      // goes from one corner to the next: between two degrees no name moves on the page by more than a tenth of the
      // stage is wide, where a change of edge at one step was some hundreds.
      const { width } = page.viewportSize()!
      const slowly = [...Array(21).keys()].map((step) => 40 + step)
      let was = await lookFrom(page, home, slowly[0], OPENING)
      for (const side of [...slowly, ...slowly.toReversed()]) {
        const now = await lookFrom(page, home, side, OPENING)
        for (const [i, one] of now.entries()) expect(Math.hypot(one.x - was[i].x, one.y - was[i].y), `${one.name} at ${side} degrees round: px it moved in one degree`).toBeLessThan(width / 10)
        was = now
      }

      // With reduced motion a name is at its corner as soon as the view rests, as without it.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await lookFrom(page, home, 0, OPENING)
      const rested = await lookFrom(page, home, 90, OPENING)
      for (const [i, one] of rested.entries()) expect(near(one.corner[0], from[90][i].corner[0]) && near(one.corner[2], from[90][i].corner[2]), `${one.name} from the east with reduced motion`).toBe(true)
      expectShortWaits(page)
    })

    test('a press follows a name to the corner it has gone to: a click, the other button and a held press land there, and a click where it hung a quarter turn earlier takes no layer in hand', async ({ page }) => {
      await openApp(page, query)
      await namesAtRest(page)
      const home = await viewNow(page)
      const lay = await lookFrom(page, home, 0, OPENING)

      await pressesLand(page, await lookFrom(page, home, 90, OPENING), 'from the east, looked down on')
      await pressesLand(page, await lookFrom(page, home, 270, OPENING), 'from the west, looked down on')

      // Where the name of the top layer hung from the south is empty stage from the east: nothing of the name is there.
      const seen = await lookFrom(page, home, 90, OPENING)
      const top = seen.at(-1)!
      if ((await layerState(page)).inHand === top.id) await page.mouse.click(seen[0].x, seen[0].y)
      await expect.poll(async () => (await layerState(page)).inHand).not.toBe(top.id)
      const before = (await layerState(page)).inHand
      const [x, y] = await onPageNow(page, lay.at(-1)!.middle)
      expect(Math.hypot(x - top.x, y - top.y), 'the name has gone from where it hung, in px').toBeGreaterThan(60)
      await page.mouse.move(x - 4, y, { steps: 3 })
      await page.mouse.move(x, y, { steps: 2 })
      await page.waitForTimeout(200)
      expect(await page.evaluate(() => window.__app.bridge.root.gl.domElement.style.cursor), 'the pointer where the name hung').not.toBe('pointer')
      await page.mouse.click(x, y)
      await page.waitForTimeout(300)
      expect((await layerState(page)).inHand, `a click where ${top.name} hung`).toBe(before)
      // The name itself still takes its layer in hand, where it hangs now.
      await page.mouse.click(top.x, top.y)
      await expect.poll(async () => (await layerState(page)).inHand, { message: `a click on ${top.name} where it hangs now` }).toBe(top.id)

      // The eye stands at the end of the name where it hangs now, and hides and shows its layer there.
      const eye = page.locator(`[data-layer-eye="${top.id}"]`)
      const eyeAt = await eye.boundingBox()
      expect(eyeAt, `the eye of ${top.name}`).not.toBeNull()
      expect(Math.hypot(eyeAt!.x + eyeAt!.width / 2 - top.end[0], eyeAt!.y + eyeAt!.height / 2 - top.end[1]), `the eye from the end of the plate of ${top.name}, in px`).toBeLessThan(40)
      await eye.click()
      await expect.poll(async () => (await layerState(page)).hidden, { message: `the eye of ${top.name} hides its layer` }).toEqual([top.id])
      await eye.click()
      await expect.poll(async () => (await layerState(page)).hidden, { message: `the eye of ${top.name} shows its layer again` }).toEqual([])
    })

    test('the names of the layers follow the view as a real pointer drags the camera round and up and down: in every frame each name faces the reader, and between two frames it never turns by more than the camera did', async ({ page }) => {
      await sheetsOfOneSize(page)
      await openApp(page, query)
      await namesAtRest(page)

      // A reader in the page that runs once for each frame the stage draws, with the camera that frame was drawn by.
      await page.evaluate(() => {
        const { bridge, useDoc } = window.__app
        const { gl, scene } = bridge.root
        const layers: { id: string; name: string }[] = useDoc.getState().doc.layers
        const frames: Frame[] = []
        const draw = gl.render.bind(gl)
        // oxlint-disable-next-line typescript/no-explicit-any
        gl.render = (drawn: any, camera: any) => {
          draw(drawn, camera)
          if (drawn !== scene || camera !== bridge.root.camera) return
          const stage = gl.domElement.getBoundingClientRect()
          // oxlint-disable-next-line typescript/no-explicit-any
          const onPage = (o: any, x: number, y: number): [number, number] => {
            const p = o.position.clone().set(x, y, 0).applyMatrix4(o.matrixWorld).project(camera)
            return [stage.left + ((p.x + 1) / 2) * stage.width, stage.top + ((1 - p.y) / 2) * stage.height]
          }
          const names: Frame['names'] = {}
          // oxlint-disable-next-line typescript/no-explicit-any
          scene.traverse((o: any) => {
            if (o.name !== 'sheet-tab') return
            for (let up = o; up; up = up.parent) if (!up.visible) return
            const [fromX, fromY] = onPage(o, 0, 0)
            const [alongX, alongY] = onPage(o, 1, 0)
            const [upX, upY] = onPage(o, 0, 1)
            const name = layers.find((layer) => layer.id === o.userData.layerId)?.name ?? ''
            names[name] = { turn: o.getWorldQuaternion(camera.quaternion.clone()).toArray(), head: onPage(o, 0, o.userData.height), line: [alongX - fromX, fromY - alongY], tops: [upX - fromX, fromY - upY] }
          })
          const ahead = camera.getWorldDirection(camera.position.clone())
          frames.push({ camera: camera.quaternion.toArray(), round: (Math.atan2(-ahead.x, -ahead.z) * 180) / Math.PI, down: (Math.asin(-ahead.y) * 180) / Math.PI, names })
        }
        ;(window as unknown as { __nameFrames: Frame[] }).__nameFrames = frames
      })
      const last = () => page.evaluate(() => (window as unknown as { __nameFrames: Frame[] }).__nameFrames.at(-1)!)

      // The right button held: the camera goes where the pointer pulls it, 2 px at a time, until it has come `until`.
      const drag = async (stepX: number, stepY: number, until: (now: Frame) => boolean): Promise<void> => {
        const { width, height } = page.viewportSize()!
        for (let pass = 0; pass < 12; pass++) {
          let [x, y] = [Math.round(width * 0.45), Math.round(height * 0.5)]
          await page.mouse.move(x, y)
          await page.mouse.down({ button: 'right' })
          for (let step = 0; step < 110; step++) {
            x += stepX
            y += stepY
            await page.mouse.move(x, y)
            if (step % 5 === 4 && until(await last())) break
          }
          await page.mouse.up({ button: 'right' })
          if (until(await last())) return
        }
        throw new Error('the camera did not come there')
      }
      const turned = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)
      await page.evaluate(() => window.__app.bridge.root.invalidate())
      await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __nameFrames: Frame[] }).__nameFrames.length)) > 0).toBe(true)
      const start = await last()
      // Slowly round the drawing by more than a whole quarter turn and back, then down from the height a drawing
      // opens at to under the sheets, and up again until it looks down steeply.
      await drag(2, 0, (now) => turned(now.round, start.round) > 100)
      await drag(-2, 0, (now) => turned(now.round, start.round) < 3)
      await drag(0, -2, (now) => now.down < -15)
      await drag(0, 2, (now) => now.down > 65)
      await viewAtRest(page)

      const frames = await page.evaluate(() => (window as unknown as { __nameFrames: Frame[] }).__nameFrames)
      expect(frames.length, 'frames drawn while the pointer dragged').toBeGreaterThan(200)
      const between = (a: number[], b: number[]): number => (2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180) / Math.PI
      const pageWidth = page.viewportSize()!.width
      let farthest = 0
      for (const [i, frame] of frames.entries()) {
        expect(Object.keys(frame.names).sort(), `the names in frame ${i}`).toEqual([...NAMES].sort())
        for (const name of NAMES) {
          const one = frame.names[name]
          const at = `${name} in frame ${i}, ${frame.round.toFixed(1)} degrees round and ${frame.down.toFixed(1)} down`
          expect(Math.abs((Math.atan2(one.line[1], one.line[0]) * 180) / Math.PI), `${at}: degrees its line is off level`).toBeLessThanOrEqual(2)
          expect(one.tops[1], `${at}: the tops of its letters point up`).toBeGreaterThan(0)
          expect(one.line[0] * one.tops[1] - one.line[1] * one.tops[0], `${at}: not mirrored`).toBeGreaterThan(0)
          if (i === 0) continue
          const before = frames[i - 1]
          const cameraTurned = between(before.camera, frame.camera)
          const faceTurned = between(before.names[name].turn, one.turn)
          expect(faceTurned, `${at}: degrees its face turned while the camera turned ${cameraTurned.toFixed(2)}`).toBeLessThanOrEqual(cameraTurned + 1)
          expect(faceTurned, `${at}: degrees its face turned in one frame`).toBeLessThanOrEqual(10)
          const moved = Math.hypot(one.head[0] - before.names[name].head[0], one.head[1] - before.names[name].head[1])
          farthest = Math.max(farthest, moved)
          expect(moved, `${at}: px its head moved in one frame while the camera turned ${cameraTurned.toFixed(2)} degrees`).toBeLessThanOrEqual(headMayMove(pageWidth, cameraTurned))
        }
      }
      expect(farthest, 'a name moved with the view').toBeGreaterThan(1)
    })
  })
}

test('the eye of the layer in hand stands at the end of its name under the bar of a diagram with phases', async ({ page }) => {
  await openApp(page, 'sample=threats-in-layers&mode=3d')
  await expect(page.locator('.ph-band')).toBeVisible()
  await viewAtRest(page)
  const { seen } = await namesWhenDrawn(page)
  const { inHand } = await layerState(page)
  const name = seen.find((one) => one.id === inHand)!
  const eye = page.locator(`[data-layer-eye="${inHand}"]`)
  await expect
    .poll(async () => {
      const at = (await eye.boundingBox())!
      return Math.hypot(at.x + at.width / 2 - name.end[0], at.y + at.height / 2 - name.end[1])
    }, { message: `the eye from the end of the plate of ${name.name}, in px` })
    .toBeLessThan(40)
  await eye.click()
  await expect.poll(async () => (await layerState(page)).hidden).toEqual([name.id])
})
