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

/* ------------------------------------------------------------------ the name of a rotated shape */

/** A corner of something on the page. */
interface Corner {
  x: number
  y: number
}

/**
 * A box 160 by 80 with a name of four words on its face and a picture with a name of four words under it. The
 * picture has a connector from its south side to a shape below, and a shape stands aside for one more.
 */
async function drawTheNamed(page: Page): Promise<void> {
  await page.evaluate(() => {
    const store = () => window.__app.useDoc.getState()
    store().removeNodes(Object.keys(store().doc.nodes))
    const layerId = store().doc.layers[0].id
    const drawing = '<svg viewBox="0 0 100 100" data-height="20"><rect x="0" y="0" width="100" height="100" fill="#3d6dff" data-role="body"/></svg>'
    store().addNode({ id: 'wide', layerId, kind: 'box', label: 'Orders intake for partners', x: -220, z: 0, size: { width: 160, depth: 80 } })
    store().addNode({ id: 'picture', layerId, artSvg: drawing, label: 'Planner of weekly releases', x: 180, z: 0 })
    store().addNode({ id: 'below', layerId, kind: 'box', label: 'Below', x: 180, z: 300 })
    store().addNode({ id: 'aside', layerId, kind: 'box', label: 'Aside', x: -220, z: 300 })
    store().addEdge({ id: 'south', source: 'picture', target: 'below', sourceSide: 's', targetSide: 'n' })
    window.__app.runCommand('view.fit')
  })
  await viewAtRest(page)
}

/**
 * The name of a shape as the stage drew it, on the page: the corners of its block as the name reads. Where the
 * name is too small to read, the stage draws it once more at a readable size and that one is what a person
 * sees: its box. Null while neither is laid out in sight.
 */
const nameOnPage = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const root = window.__app.bridge.root
    let found: { topLeft: Corner; topRight: Corner; bottomLeft: Corner; bottomRight: Corner } | null = null
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    root.scene.getObjectByName(`node:${nodeId}`)?.traverse((o: any) => {
      const bounds = o.textRenderInfo?.blockBounds
      if (found || typeof o.text !== 'string' || !bounds || o.textRenderInfo.parameters.text !== o.text) return
      for (let at = o; at; at = at.parent) if (!at.visible) return
      o.updateWorldMatrix(true, false)
      const box = root.gl.domElement.getBoundingClientRect()
      const at = (x: number, y: number): Corner => {
        const p = o.localToWorld(root.camera.position.clone().set(x, y, 0)).project(root.camera)
        return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
      }
      found = { topLeft: at(bounds[0], bounds[3]), topRight: at(bounds[2], bounds[3]), bottomLeft: at(bounds[0], bounds[1]), bottomRight: at(bounds[2], bounds[1]) }
    })
    const readable = root.scene.getObjectByName('shape-names')?.getObjectByName(`name:${nodeId}`)
    if (readable?.visible && readable.userData.box && readable.userData.shown >= 1) {
      const stage = root.gl.domElement.getBoundingClientRect()
      const { x, y, width, height } = readable.userData.box as { x: number; y: number; width: number; height: number }
      const corner = (dx: number, dy: number): Corner => ({ x: stage.left + x + dx, y: stage.top + y + dy })
      found = { topLeft: corner(0, 0), topRight: corner(width, 0), bottomLeft: corner(0, height), bottomRight: corner(width, height) }
    }
    return found as { topLeft: Corner; topRight: Corner; bottomLeft: Corner; bottomRight: Corner } | null
  }, id)

/** The lowest point of a shape's box as it stands on the stage. */
const lowestOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId] as { position: OnStage; size: { width: number; depth: number }; rotation: number }
    const a = (node.rotation * Math.PI) / 180
    let lowest: OnStage = { x: 0, z: -Infinity }
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = (dx * node.size.width) / 2
      const z = (dz * node.size.depth) / 2
      const at = { x: node.position.x + x * Math.cos(a) - z * Math.sin(a), z: node.position.z + x * Math.sin(a) + z * Math.cos(a) }
      if (at.z > lowest.z) lowest = at
    }
    return lowest
  }, id)

/** Selects a shape by a click on its middle and turns it right by so many presses of the key. */
async function turnRight(page: Page, id: string, presses: number, platform: Platform): Promise<void> {
  const middle = await shapeOnPage(page, id)
  await page.mouse.move(middle.x, middle.y, { steps: 4 })
  await page.mouse.click(middle.x, middle.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.join())).toBe(id)
  for (let press = 0; press < presses; press++) await pressChord(page, 'Shift+R', platform)
}

const turnOf = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].rotation as number, id)

for (const { name, shell, platform } of INTERFACES) {
  for (const view of VIEWS) {
    test(`the name of a rotated shape stays level, in ${name}, ${view}: on the face and under the shape it reads left to right where a person expects it, wrapped by the room of the shape as it stands, and the field of the name opens level on it`, async ({ page }) => {
      await tellPlatform(page, platform)
      const errors = await openApp(page, `sample=tiny&mode=${view}${shell}`)
      await drawTheNamed(page)
      /** How many pixels of the page one unit of the stage takes along the page, at the box. */
      const unit = async () => ((await onPage(page, { x: -120, z: 0 })).x - (await onPage(page, { x: -220, z: 0 })).x) / 100

      const reads = async (id: string, when: string): Promise<void> => {
        await viewAtRest(page)
        // Left to right, its first line above its last.
        await expect.poll(async () => { const n = await nameOnPage(page, id); return n ? n.topRight.x - n.topLeft.x : -1 }, { message: `${when}: the name of ${id} reads left to right` }).toBeGreaterThan(8)
        await expect.poll(async () => { const n = await nameOnPage(page, id); return n ? n.bottomLeft.y - n.topLeft.y : -1 }, { message: `${when}: the name of ${id} is the right way up` }).toBeGreaterThan(4)
        // Level: to a pixel in the flat view; in 3D its first letter is left of its last from the opening angle.
        if (view === '2d') await expect.poll(async () => { const n = await nameOnPage(page, id); return n ? Math.abs(n.topRight.y - n.topLeft.y) : 99 }, { message: `${when}: the name of ${id} is level` }).toBeLessThanOrEqual(1)
        else await expect.poll(async () => { const n = await nameOnPage(page, id); return n ? n.bottomRight.x - n.topLeft.x : -1 }, { message: `${when}: the name of ${id} runs to the right` }).toBeGreaterThan(8)
      }
      const underThePicture = async (when: string): Promise<void> => {
        const middle = await shapeOnPage(page, 'picture')
        const lowest = await onPage(page, await lowestOf(page, 'picture'))
        const n = (await nameOnPage(page, 'picture'))!
        // In 3D the name is read at a readable size, larger than the room it has on the sheet: it stands lower than its picture.
        expect((n.topLeft.y + n.bottomLeft.y) / 2, `${when}: the name stands lower on the page than the middle of the picture`).toBeGreaterThan(middle.y)
        if (view !== '2d') return
        expect(n.topLeft.y, `${when}: the name begins under the lowest point of the picture`).toBeGreaterThanOrEqual(lowest.y - 1)
        expect(Math.abs((n.topLeft.x + n.topRight.x) / 2 - middle.x), `${when}: the name is centred under the picture`).toBeLessThanOrEqual(2)
        expect(n.topLeft.y - lowest.y, `${when}: the name keeps its gap under the picture`).toBeLessThanOrEqual(8 * (await unit()) + 3)
      }

      await reads('wide', 'before a turn')
      await reads('picture', 'before a turn')
      await underThePicture('before a turn')

      let pressed = 0
      for (const [presses, degrees] of [[2, 30], [3, 45], [6, 90]] as const) {
        for (const id of ['wide', 'picture']) {
          await turnRight(page, id, presses - pressed, platform)
          await expect.poll(() => turnOf(page, id)).toBe(degrees)
        }
        pressed = presses
        await page.keyboard.press('Escape')
        await reads('wide', `at ${degrees} degrees`)
        await reads('picture', `at ${degrees} degrees`)
        await underThePicture(`at ${degrees} degrees`)
      }
      // Turned a quarter the box stands 80 wide: its name is wrapped by that room and lies inside it.
      if (view === '2d') {
        const wide = (await nameOnPage(page, 'wide'))!
        expect(wide.topRight.x - wide.topLeft.x, 'at a quarter turn the name on the box is no wider than the box as it stands').toBeLessThanOrEqual(80 * (await unit()) + 1)
      }

      await page.evaluate(() => {
        for (const id of ['wide', 'picture']) window.__app.useDoc.getState().updateNode(id, { rotation: 200 })
      })
      await reads('wide', 'at 200 degrees')
      await reads('picture', 'at 200 degrees')
      await underThePicture('at 200 degrees')

      // The field of the name, opened by its key, lies on the name.
      const lies = (await nameOnPage(page, 'picture'))!
      const middle = await shapeOnPage(page, 'picture')
      await page.mouse.move(middle.x, middle.y, { steps: 4 })
      await page.mouse.click(middle.x, middle.y)
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.join())).toBe('picture')
      await page.keyboard.press('Shift+Enter')
      const field = page.locator('.so-editor__input')
      await expect(field).toBeFocused()
      // In the flat view the field lies on the name to two pixels. In 3D the name was read at a readable size, which is not where the field of the small name opens: there the field opens, and its box is level.
      const centreOf = { x: (lies.topLeft.x + lies.bottomRight.x) / 2, y: (lies.topLeft.y + lies.bottomRight.y) / 2 }
      if (view === '2d') {
        await expect.poll(async () => { const box = await field.boundingBox(); return box ? Math.abs(box.x + box.width / 2 - centreOf.x) : 99 }, { message: 'the field is on the name, across the page' }).toBeLessThanOrEqual(2)
        await expect.poll(async () => { const box = await field.boundingBox(); return box ? Math.abs(box.y + box.height / 2 - centreOf.y) : 99 }, { message: 'the field is on the name, down the page' }).toBeLessThanOrEqual(2)
      }
      await expect.poll(async () => { const box = await field.boundingBox(); return box ? box.width - box.height : -1 }, { message: 'the field lies level: wider than it is tall' }).toBeGreaterThan(0)
      await page.keyboard.press('Escape')
      expect(errors).toEqual([])
    })

    test(`a connector that leaves to the south of a rotated shape starts below its name, a press on the name takes the shape, and the south dot stands under the name, in ${name}, ${view}`, async ({ page }) => {
      await tellPlatform(page, platform)
      const errors = await openApp(page, `sample=tiny&mode=${view}${shell}`)
      await drawTheNamed(page)
      await turnRight(page, 'picture', 6, platform)
      await expect.poll(() => turnOf(page, 'picture')).toBe(90)
      await page.keyboard.press('Escape')
      await viewAtRest(page)

      // The line starts under the middle of the picture, below its name.
      const lowest = await lowestOf(page, 'picture')
      await expect.poll(async () => Math.abs(((await drawnOnStage(page, 'south'))?.first.x ?? 999) - 180), { message: 'the line starts under the middle of the picture' }).toBeLessThan(0.5)
      await expect.poll(async () => (await drawnOnStage(page, 'south'))?.first.z ?? 0, { message: 'the line starts below the name, not on the outline' }).toBeGreaterThan(lowest.z + 8 + 10)
      const lies = (await nameOnPage(page, 'picture'))!
      const start = await onPage(page, (await drawnOnStage(page, 'south'))!.first)
      // In 3D the name is read at a readable size, which reaches past the room the line keeps clear on the sheet.
      if (view === '2d') expect(start.y, 'the line starts under the name on the page').toBeGreaterThanOrEqual(lies.bottomLeft.y - 1)

      // A press in the middle of the name takes the shape.
      const onName = { x: (lies.topLeft.x + lies.bottomRight.x) / 2, y: (lies.topLeft.y + lies.bottomRight.y) / 2 }
      await page.mouse.move(onName.x, onName.y, { steps: 4 })
      await page.mouse.click(onName.x, onName.y)
      await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.join()), { message: 'a click on the name selects its shape' }).toBe('picture')

      if (view === '2d') {
        // The south dot stands under the name: a pull out of it is tied to the south.
        const dot = { x: start.x, y: start.y + DOT_OUT }
        await glide(page, await shapeOnPage(page, 'picture'), onName)
        await glide(page, onName, dot)
        await page.mouse.down()
        await glide(page, dot, await shapeOnPage(page, 'aside'), 20)
        await page.mouse.up()
        await expect
          .poll(() =>
            page.evaluate(() =>
              Object.values(window.__app.useDoc.getState().doc.edges as Record<string, { source: { nodeId: string; side: string }; target: { nodeId: string } }>)
                .filter((edge) => edge.source.nodeId === 'picture' && edge.target.nodeId === 'aside')
                .map((edge) => edge.source.side)
                .join(),
            ),
          )
          .toBe('s')
      }
      expect(errors).toEqual([])
    })
  }
}
