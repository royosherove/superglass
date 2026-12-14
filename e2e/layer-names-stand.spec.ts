import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { sheetsOfOneSize } from './sheetFit.ts'

/**
 * In the 3D view the names of the layers stay readable as the camera goes round a drawing, comes down to its level
 * and goes under it: looked down on they lie on their tabs along the edge of their sheet that is nearest the camera,
 * and where a name that lies cannot be read they stand up and face the camera. A person turns "Layered system"
 * (bottom to top Data, Services and Experience) in a window of 1280 x 720, in the classic and in the simple
 * interface, and presses the names where they are drawn.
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
  /** In the drawing's own space (x east, y up, z south): the corner of the plate on the edge of its sheet where the name begins, and its middle. */
  corner: number[]
  middle: number[]
  /** Whether the plate lies on the plane of its layer and, lying, how many quarter turns round its sheet it has gone from the south edge. */
  lies: boolean
  quarter: number
}

/** The names of the layers as the stage draws them, bottom layer first, read from the letters themselves. */
const names = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root
    const stage = gl.domElement.getBoundingClientRect()
    const layers: { id: string; name: string }[] = useDoc.getState().doc.layers
    // oxlint-disable-next-line typescript/no-explicit-any
    const onPage = (o: any, x: number, y: number): [number, number] => {
      const p = o.position.clone().set(x, y, 0).applyMatrix4(o.matrixWorld).project(camera)
      return [stage.left + ((p.x + 1) / 2) * stage.width, stage.top + ((1 - p.y) / 2) * stage.height]
    }
    const found: Name[] = []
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
        middle: inSpace(width / 2, height / 2),
        lies: Math.abs(inSpace(width, 0)[1] - inSpace(0, 0)[1]) < 1e-6 && Math.abs(inSpace(0, height)[1] - inSpace(0, 0)[1]) < 1e-6,
        quarter: Math.round(o.rotation.z / (Math.PI / 2)),
      })
    })
    return found.sort((a, b) => layers.findIndex((layer) => layer.id === a.id) - layers.findIndex((layer) => layer.id === b.id))
  }) as Promise<Name[]>

/** The names once the view rests and the stage has drawn the same three for a few frames. */
async function namesAtRest(page: Page): Promise<Name[]> {
  await viewAtRest(page)
  let was = -1
  await expect
    .poll(async () => {
      const count = (await names(page)).length
      const still = count === was
      was = count
      return still && count
    })
    .toBe(NAMES.length)
  await viewAtRest(page)
  const seen = await names(page)
  expect(seen.map((one) => one.name)).toEqual(NAMES)
  return seen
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

/** Names that lie at a slant are apart when their plates are, whatever their boxes on the page do. */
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

function expectApart(seen: Name[], where: string): void {
  for (const [i, one] of seen.entries()) {
    for (const other of seen.slice(i + 1)) {
      const meet = one.box[0] < other.box[2] && other.box[0] < one.box[2] && one.box[1] < other.box[3] && other.box[1] < one.box[3]
      expect(meet, `${one.name} and ${other.name} ${where}`).toBe(false)
    }
  }
}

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

      // Level with the drawing and from under its sheets the names stand: left to right, the right way up, apart.
      for (const [down, where] of [
        [LEVEL, 'level'],
        [BELOW, 'from below'],
      ] as const) {
        for (const side of SIDES) {
          const seen = await lookFrom(page, home, side, down)
          for (const one of seen) {
            const at = `${one.name} ${where} from ${side} degrees round`
            expect(offLevel(one), `${at}: degrees off level`).toBeLessThanOrEqual(15)
            expect(one.tops[1], `${at}: the tops of the letters point up`).toBeGreaterThan(0)
            expect(mirrored(one), `${at}: mirrored`).toBe(false)
            expect(stands(one), `${at}: stands facing the reader`).toBe(true)
          }
          expectApart(seen, `${where} from ${side} degrees round`)
        }
      }

      // Looked down on, as a drawing opens, and straight down, they lie as they did: never mirrored, never upside down.
      for (const [side, down] of [...SIDES.map((side) => [side, OPENING] as const), [0, 90] as const]) {
        const seen = await lookFrom(page, home, side, down)
        for (const one of seen) {
          const at = `${one.name} looked down on by ${down} degrees from ${side} degrees round`
          expect(mirrored(one), `${at}: mirrored`).toBe(false)
          expect(upsideDown(one), `${at}: upside down`).toBe(false)
          expect(one.line[0], `${at}: runs to the right`).toBeGreaterThan(0)
          if (down === OPENING) expect(stands(one), `${at}: stands`).toBe(false)
        }
        // Straight down the tabs of sheets that lie one over the other lie one over the other too.
        if (down === OPENING) expectApart(seen, `looked down on by ${down} degrees from ${side} degrees round`)
      }

      // A press lands on the name where it is drawn, lying and standing.
      await pressesLand(page, await lookFrom(page, home, 0, OPENING), 'from the south, looked down on')
      await pressesLand(page, await lookFrom(page, home, 90, LEVEL), 'from the east, level')
      await pressesLand(page, await lookFrom(page, home, 180, BELOW), 'from the north, from below')

      // By a real hand: the right button pulled until the view is low, and the names stand.
      await lookFrom(page, home, 0, OPENING)
      const { width, height } = page.viewportSize()!
      const from = { x: Math.round(width * 0.45), y: Math.round(height * 0.75) }
      await page.mouse.move(from.x, from.y)
      await page.mouse.down({ button: 'right' })
      let pulled = 0
      let seen = await names(page)
      while (pulled < 300 && !seen.every(stands)) {
        pulled += 20
        await page.mouse.move(from.x, from.y - pulled, { steps: 4 })
        seen = await namesAtRest(page)
      }
      await page.mouse.up({ button: 'right' })
      await page.mouse.move(from.x, 12)
      expect((await namesAtRest(page)).map(stands), `the names stand after the right button was pulled up by ${pulled} px`).toEqual([true, true, true])

      // With reduced motion the names stand as soon as the view rests, as without it.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await lookFrom(page, home, 0, OPENING)
      expect((await lookFrom(page, home, 0, LEVEL)).map(stands)).toEqual([true, true, true])
    })

    test('looked down on, the names lie along the edge of their own sheet that is nearest the camera and read left to right from eight sides, and change edge at one step of a slow turn', async ({ page }) => {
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
            expect(one.lies, `${at}: lies on its layer`).toBe(true)
            expect(one.line[0], `${at}: runs to the right`).toBeGreaterThan(0)
            // Level from the four sides; between two of them it lies along the edge of the side the camera came from.
            expect(offLevel(one), `${at}: degrees off level`).toBeLessThanOrEqual(side % 90 === 0 ? 2 : 50)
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

      // Each at an edge of its own sheet: on the plane of its layer, at the corner to the reader's left. The sheets lie
      // one over the other, so the south-west and the north-east corner say where the other two are.
      const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01
      for (const [i, name] of NAMES.entries()) {
        const [south, east, north, west] = [0, 90, 180, 270].map((side) => from[side][i].corner)
        expect(south[0] < north[0] && south[2] > north[2], `${name}: the south-west corner from the south, the north-east one from the north`).toBe(true)
        expect(near(east[0], north[0]) && near(east[2], south[2]), `${name} from the east: at the south-east corner of its sheet`).toBe(true)
        expect(near(west[0], south[0]) && near(west[2], north[2]), `${name} from the west: at the north-west corner of its sheet`).toBe(true)
        expect(near(east[1], south[1]) && near(west[1], south[1]) && near(north[1], south[1]), `${name}: on the plane of its own layer from every side`).toBe(true)
        if (i > 0) expect(south[1], `${name}: above the layer under it`).toBeGreaterThan(from[0][i - 1].corner[1])
        expect([0, 90, 180, 270].map((side) => from[side][i].quarter), `${name}: quarter turns round its sheet`).toEqual([0, 1, 2, 3])
      }

      // A slow turn through the diagonal between the south and the east, a degree at a time: every name changes
      // its edge at one step, and back at another.
      await lookFrom(page, home, 0, OPENING)
      const changes: string[] = []
      let was = '0,0,0'
      for (const side of [44, 45, 46, 47, 48, 49, 50, 51, 52, 51, 50, 49, 48, 47, 46, 45, 44, 43, 42, 41, 40, 39, 38]) {
        const now = (await lookFrom(page, home, side, OPENING)).map((one) => one.quarter).join()
        if (now !== was) changes.push(`${side}: ${now}`)
        was = now
      }
      expect(changes).toEqual(['50: 1,1,1', '40: 0,0,0'])

      // With reduced motion a name is at its new edge as soon as the view rests, as without it.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await lookFrom(page, home, 0, OPENING)
      expect((await lookFrom(page, home, 90, OPENING)).map((one) => one.quarter)).toEqual([1, 1, 1])
    })

    test('a press follows a name that lies to the edge it has gone to: a click, the other button and a held press land there, and a click where it lay takes no layer in hand', async ({ page }) => {
      await openApp(page, query)
      await namesAtRest(page)
      const home = await viewNow(page)
      const lay = await lookFrom(page, home, 0, OPENING)

      await pressesLand(page, await lookFrom(page, home, 90, OPENING), 'from the east, looked down on')
      await pressesLand(page, await lookFrom(page, home, 270, OPENING), 'from the west, looked down on')

      // Where the name of the top layer lay from the south is empty stage from the east: nothing of the name is there.
      const seen = await lookFrom(page, home, 90, OPENING)
      const top = seen.at(-1)!
      if ((await layerState(page)).inHand === top.id) await page.mouse.click(seen[0].x, seen[0].y)
      await expect.poll(async () => (await layerState(page)).inHand).not.toBe(top.id)
      const before = (await layerState(page)).inHand
      const [x, y] = await onPageNow(page, lay.at(-1)!.middle)
      expect(Math.hypot(x - top.x, y - top.y), 'the name has gone from where it lay, in px').toBeGreaterThan(60)
      await page.mouse.move(x - 4, y, { steps: 3 })
      await page.mouse.move(x, y, { steps: 2 })
      await page.waitForTimeout(200)
      expect(await page.evaluate(() => window.__app.bridge.root.gl.domElement.style.cursor), 'the pointer where the name lay').not.toBe('pointer')
      await page.mouse.click(x, y)
      await page.waitForTimeout(300)
      expect((await layerState(page)).inHand, `a click where ${top.name} lay`).toBe(before)
      // The name itself still takes its layer in hand, where it lies now.
      await page.mouse.click(top.x, top.y)
      await expect.poll(async () => (await layerState(page)).inHand, { message: `a click on ${top.name} where it lies now` }).toBe(top.id)

      // The eye stands at the end of the name where it lies now, and hides and shows its layer there.
      const eye = page.locator(`[data-layer-eye="${top.id}"]`)
      const eyeAt = await eye.boundingBox()
      expect(eyeAt, `the eye of ${top.name}`).not.toBeNull()
      expect(Math.hypot(eyeAt!.x + eyeAt!.width / 2 - top.end[0], eyeAt!.y + eyeAt!.height / 2 - top.end[1]), `the eye from the end of the plate of ${top.name}, in px`).toBeLessThan(40)
      await eye.click()
      await expect.poll(async () => (await layerState(page)).hidden, { message: `the eye of ${top.name} hides its layer` }).toEqual([top.id])
      await eye.click()
      await expect.poll(async () => (await layerState(page)).hidden, { message: `the eye of ${top.name} shows its layer again` }).toEqual([])
    })
  })
}
