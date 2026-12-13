import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { glide } from './dotPull.ts'
import { handle, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'

/**
 * A rotation changes the look of a shape and not the plan of its lines: every connector still comes to the shape
 * from the side of the stage it came from, at the same place along that side.
 */

/** Each interface with one of the two keyboards, so both are pressed. */
const INTERFACES: Array<{ name: string; shell: string; platform: Platform }> = [
  { name: 'the advanced UI', shell: '', platform: 'mac' },
  { name: 'the simple UI', shell: '&shell=lean', platform: 'windows' },
]
const VIEWS = ['2d', '3d'] as const

/** How far the east dot stands outside the middle of its side, in pixels (scene/interaction/dots.ts). */
const DOT_OUT = 14

/** A point of the stage's plan, in its own units. */
interface OnStage {
  x: number
  z: number
}

/**
 * A wide box with four connectors: one from its east side, one to its north side off the middle, one with no
 * side and one from the box to itself. The first two are laid as a pull out of a dot and a drop on an edge lay
 * them; the flat view's case pulls one more by a real pointer.
 */
async function drawTheBox(page: Page): Promise<void> {
  await page.evaluate(() => {
    const store = () => window.__app.useDoc.getState()
    store().removeNodes(Object.keys(store().doc.nodes))
    const layerId = store().doc.layers[0].id
    store().addNode({ id: 'wide', layerId, kind: 'box', label: 'Wide', x: 0, z: 0, size: { width: 160, depth: 80 } })
    store().addNode({ id: 'east', layerId, kind: 'box', label: 'East', x: 320, z: 0 })
    store().addNode({ id: 'far', layerId, kind: 'box', label: 'Far', x: 320, z: 200 })
    store().addNode({ id: 'north', layerId, kind: 'box', label: 'North', x: 47, z: -240 })
    store().addNode({ id: 'free', layerId, kind: 'box', label: 'Free', x: -320, z: 160 })
    store().addEdge({ id: 'from_east', source: 'wide', target: 'east', sourceSide: 'e' })
    store().addEdge({ id: 'to_north', source: 'north', target: 'wide', targetSide: 'n', targetOffset: 0.6 })
    store().addEdge({ id: 'no_side', source: 'wide', target: 'free' })
    store().addEdge({ id: 'to_itself', source: 'wide', target: 'wide', sourceSide: 'w', targetSide: 's' })
    window.__app.runCommand('view.fit')
  })
  await viewAtRest(page)
}

/** Every end of the drawing's connectors as the drawing holds it: what a rotation must leave alone. */
const endsOf = (page: Page) =>
  page.evaluate(() =>
    Object.values(window.__app.useDoc.getState().doc.edges as Record<string, { id: string; source: object; target: object; waypoints?: unknown }>)
      .map((edge) => JSON.stringify([edge.id, edge.source, edge.target, edge.waypoints ?? null]))
      .sort(),
  )

const rotationOf = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.nodes.wide.rotation as number)

/** Where the line of a connector begins and ends on the stage, as it is drawn now: the first and the last point of its first piece. */
const drawnOnStage = (page: Page, edgeId: string) =>
  page.evaluate((id) => {
    const root = window.__app.bridge.root
    let found: { first: OnStage; last: OnStage } | null = null
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    root.scene.getObjectByName(`edge:${id}`)?.traverse((o: any) => {
      const pieces = o.geometry?.attributes?.instanceStart?.data?.array
      if (found || !pieces || pieces.length < 6 || !o.visible) return
      const at = (i: number): OnStage => {
        const p = o.localToWorld(root.camera.position.clone().set(pieces[i], pieces[i + 1], pieces[i + 2]))
        return { x: p.x, z: p.z }
      }
      found = { first: at(0), last: at(pieces.length - 3) }
    })
    return found as { first: OnStage; last: OnStage } | null
  }, edgeId)

/**
 * The end on the east side stays on the level line through the box's centre, where that line first meets the box
 * as it stands (`eastReach` from the centre), and the end put at 0.6 of the north side stays that far along the
 * north side of the box as it stands (`northAt`, across the page).
 */
async function expectEndsOnTheirLines(page: Page, eastReach: number, northAt: number, when: string): Promise<void> {
  await expect.poll(async () => Math.abs(((await drawnOnStage(page, 'from_east'))?.first.z ?? 99) - 0), { message: `${when}: the east end is level with the centre` }).toBeLessThan(0.5)
  await expect.poll(async () => Math.abs(((await drawnOnStage(page, 'from_east'))?.first.x ?? 999) - eastReach), { message: `${when}: the east end is on the outline` }).toBeLessThan(0.5)
  await expect.poll(async () => Math.abs(((await drawnOnStage(page, 'to_north'))?.last.x ?? 999) - northAt), { message: `${when}: the north end is at its place along the side` }).toBeLessThan(0.5)
}

/** Selects the wide box by a click on it. */
async function selectTheBox(page: Page): Promise<void> {
  const middle = await shapeOnPage(page, 'wide')
  await page.mouse.move(middle.x - 20, middle.y, { steps: 4 })
  await page.mouse.click(middle.x - 20, middle.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.join())).toBe('wide')
}

/** Rotate left on a Mac: Option+Shift+R types a sign of its own there, and the app reads the key's place. */
async function rotateLeft(page: Page, platform: Platform): Promise<void> {
  if (platform !== 'mac') return pressChord(page, 'Alt+Shift+R', platform)
  const event = { modifiers: 1 | 8, key: '‰', code: 'KeyR', windowsVirtualKeyCode: 'R'.charCodeAt(0) }
  const browser = await page.context().newCDPSession(page)
  await page.keyboard.down('Alt')
  await page.keyboard.down('Shift')
  await browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event })
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
  await page.keyboard.up('Shift')
  await page.keyboard.up('Alt')
  await browser.detach()
}

/** Where a point of the plan is on the page, on the sheet. */
const onPage = (page: Page, at: OnStage) =>
  page.evaluate(({ x, z }) => {
    const root = window.__app.bridge.root
    const p = root.camera.position.clone().set(x, 0, z).project(root.camera)
    const box = root.gl.domElement.getBoundingClientRect()
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
  }, at)

for (const { name, shell, platform } of INTERFACES) {
  for (const view of VIEWS) {
    test(`a shape that is rotated by the keys and by the knob keeps its connectors, in ${name}, ${view}: each end stays on the same side of the stage at the same place along it, a connector pulled from the east dot of a turned shape is tied to the east, and Undo gives the turn back in one step`, async ({ page }) => {
      await tellPlatform(page, platform)
      const errors = await openApp(page, `sample=tiny&mode=${view}${shell}`)
      await drawTheBox(page)
      const ends = await endsOf(page)
      // Not turned, the box is 160 wide: its east side is 80 from its centre, and 0.6 of its north side is 0.6 of 98 hundredths of 80.
      await expectEndsOnTheirLines(page, 80, 0.6 * 0.98 * 80, 'before a turn')

      await selectTheBox(page)
      for (let press = 0; press < 6; press++) await pressChord(page, 'Shift+R', platform)
      await expect.poll(() => rotationOf(page)).toBe(90)
      expect(await endsOf(page)).toEqual(ends)
      // Turned a quarter the box stands 80 wide and 160 deep.
      await expectEndsOnTheirLines(page, 40, 0.6 * 0.98 * 40, 'after a quarter turn')

      if (view === '2d') {
        // The east dot stands east of the box as it stands: a pull out of it is tied to the east.
        const middle = await shapeOnPage(page, 'wide')
        const eastEdge = await onPage(page, { x: 40, z: 0 })
        const dot = { x: eastEdge.x + DOT_OUT, y: eastEdge.y }
        await glide(page, middle, dot)
        await page.mouse.down()
        await glide(page, dot, await shapeOnPage(page, 'far'), 20)
        await page.mouse.up()
        await expect
          .poll(() =>
            page.evaluate(() =>
              Object.values(window.__app.useDoc.getState().doc.edges as Record<string, { source: { nodeId: string; side: string }; target: { nodeId: string } }>)
                .filter((edge) => edge.source.nodeId === 'wide' && edge.target.nodeId === 'far')
                .map((edge) => edge.source.side)
                .join(),
            ),
          )
          .toBe('e')
        await page.keyboard.press('Escape')
        await page.evaluate(() => window.__app.useDoc.getState().undo())
        expect(await endsOf(page)).toEqual(ends)
        await selectTheBox(page)
      }

      for (let press = 0; press < 3; press++) await rotateLeft(page, platform)
      await expect.poll(() => rotationOf(page)).toBe(45)
      expect(await endsOf(page)).toEqual(ends)
      // Turned 45 degrees: the level line through the centre meets the long edge 40 times the root of two out, and
      // the box as it stands reaches 120 over the root of two east of its centre.
      await expectEndsOnTheirLines(page, 40 * Math.SQRT2, (0.6 * 0.98 * 120) / Math.SQRT2, 'at 45 degrees')

      // The knob, dragged round the middle of the box by more than a quarter as the page shows it.
      await viewAtRest(page)
      const knob = await handle(page, 'rotate')
      expect(knob, 'the knob of a selected shape is drawn').not.toBeNull()
      const centre = await shapeOnPage(page, 'wide')
      const round = (degrees: number) => {
        const a = (degrees * Math.PI) / 180
        const dx = knob!.x - centre.x
        const dy = knob!.y - centre.y
        return { x: centre.x + dx * Math.cos(a) - dy * Math.sin(a), y: centre.y + dx * Math.sin(a) + dy * Math.cos(a) }
      }
      await page.mouse.move(knob!.x, knob!.y, { steps: 4 })
      await page.mouse.down()
      for (const degrees of [20, 40, 60, 80, 100, 120]) await page.mouse.move(round(degrees).x, round(degrees).y, { steps: 3 })
      await page.mouse.up()
      await expect.poll(() => rotationOf(page)).not.toBe(45)
      expect(await endsOf(page)).toEqual(ends)
      await expect.poll(async () => Math.abs((await drawnOnStage(page, 'from_east'))?.first.z ?? 99), { message: 'after the knob: the east end is level with the centre' }).toBeLessThan(0.5)

      await pressChord(page, 'Mod+Z', platform)
      await expect.poll(() => rotationOf(page)).toBe(45)
      expect(await endsOf(page)).toEqual(ends)
      expect(errors).toEqual([])
    })
  }
}
