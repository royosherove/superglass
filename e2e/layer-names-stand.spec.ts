import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * In the 3D view the names of the layers stay readable as the camera goes round a drawing, comes down to its level
 * and goes under it: looked down on they lie on their tabs, and where a name that lies cannot be read they stand up
 * and face the camera. A person turns "Layered system" (bottom to top Data, Services and Experience) in a window
 * of 1280 x 720, in the classic and in the simple interface, and presses the names where they are drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=layered-system&mode=3d', simple: 'sample=layered-system&mode=3d&shell=lean' }
const NAMES = ['Data', 'Services', 'Experience']
/** Round the drawing, every 45 degrees from the south. */
const SIDES = [0, 45, 90, 135, 180, 225, 270, 315]
/** From due east and due west a name that lies runs up or down the screen, as the flat name of a shape does. */
const SIDE_ON = [90, 270]
/** How far the camera looks down: where a drawing opens, level with it, and from under its sheets. */
const OPENING = 35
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
          if (!SIDE_ON.includes(side)) expect(one.line[0], `${at}: runs to the right`).toBeGreaterThan(0)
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
  })
}
