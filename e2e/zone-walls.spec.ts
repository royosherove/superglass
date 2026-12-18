import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nodeCount, nodePosition, openApp, toSettingsTab } from './helpers.ts'

/**
 * A zone is a low walled enclosure, and how large its walls are is a person's own setting: a shape that
 * frames others is more like a box, in that it has small walls, and how high they stand is chosen in
 * Settings, where a preview shows them. Tried on an
 * example at 1280 x 720, with a real pointer and real keys: what the stage draws is read from the scene, where a
 * press goes is worked out from it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const REFERENCE = 'sample=agent-platform-2027&mode=3d'
/** "Lead agent runtime", a zone of the reference, and "Lead agent", which stands in it. */
const RUNTIME = 'n_lead_runtime'
const AGENT = 'n_lead'
/** The usual wall: how high it stands and how wide it is. */
const WALL = 16

/** How high the drawn parts of a shape reach over its foot, read from the scene. */
const drawnTop = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    let top = 0
    for (const mesh of window.__app.bridge.root.scene.getObjectByName(`node:${nodeId}`).children) {
      if (!mesh.isMesh || !mesh.visible || mesh.name) continue
      const at = mesh.geometry.attributes.position
      for (let k = 0; k < at.count; k++) top = Math.max(top, at.getY(k))
    }
    return top
  }, id)

/** Where a place of a shape's own frame is on the page. */
const onPage = (page: Page, id: string, local: readonly [number, number, number]) =>
  page.evaluate(
    ({ nodeId, local }) => {
      const root = window.__app.bridge.root
      root.scene.updateMatrixWorld(true)
      root.camera.updateMatrixWorld()
      const spot = root.scene.getObjectByName(`node:${nodeId}`).localToWorld(root.camera.position.clone().set(local[0], local[1], local[2])).project(root.camera)
      const rect = root.gl.domElement.getBoundingClientRect()
      return { x: rect.left + ((spot.x + 1) / 2) * rect.width, y: rect.top + ((1 - spot.y) / 2) * rect.height }
    },
    { nodeId: id, local },
  )

const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return { shapes: nodeIds as string[], connectors: edgeIds as string[] }
  })

const sizeOf = (page: Page, id: string) => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].size as { width: number; depth: number; height: number }, id)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)

/** Brings the runtime near, as a person does with "Zoom to selection". */
async function comeNear(page: Page): Promise<void> {
  await page.evaluate((id) => window.__app.bridge.camera.fit([id], { animate: false, padding: 0.25 }), RUNTIME)
  await page.evaluate(() => window.__app.bridge.root.invalidate())
}

/** Places on the middle line of the wall's top, two on each side of the zone, clear of the sides' middles. */
async function onTheWallsTop(page: Page): Promise<Array<readonly [number, number, number]>> {
  const { width, depth } = await sizeOf(page, RUNTIME)
  const [east, south] = [width / 2 - WALL / 2, depth / 2 - WALL / 2]
  return [-0.3, 0.3].flatMap((along) => [
    [width * along, WALL, -south],
    [width * along, WALL, south],
    [east, WALL, depth * along],
    [-east, WALL, depth * along],
  ] as const)
}

/**
 * Whether the runtime's own floor is seen through the wall's top at a place on it: the ray from the eye through
 * the place comes down within the wall. A press there is the floor's (src/geometry/zoneWall.ts).
 */
const floorSeenThrough = (page: Page, place: readonly [number, number, number]) =>
  page.evaluate(
    ({ nodeId, place, wall }) => {
      const root = window.__app.bridge.root
      root.scene.updateMatrixWorld(true)
      const eye = root.scene.getObjectByName(`node:${nodeId}`).worldToLocal(root.camera.position.clone())
      const { width, depth } = window.__app.useDoc.getState().doc.nodes[nodeId].size
      const on = place[1] / (eye.y - place[1])
      const lands = [place[0] + (place[0] - eye.x) * on, place[2] + (place[2] - eye.z) * on]
      return Math.abs(lands[0]) < width / 2 - wall && Math.abs(lands[1]) < depth / 2 - wall
    },
    { nodeId: RUNTIME, place, wall: WALL },
  )

/** A place on the outer face of the runtime's south wall, the one nearest the eye, half way up. */
const onTheNearFace = async (page: Page, along: number): Promise<readonly [number, number, number]> => {
  const { width, depth } = await sizeOf(page, RUNTIME)
  return [width * along, WALL / 2, depth / 2]
}

/** Tab goes from stop to stop until this one holds the keyboard. */
async function tabTo(page: Page, stop: Locator): Promise<void> {
  for (let tabs = 0; tabs < 40 && !(await stop.evaluate((one) => one === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(stop).toBeFocused()
}

/** The part "Zone walls" of Settings: its heading, which opens and closes its rows; the switch beside it; behind it the slider and its picture. */
function wallsPart(page: Page) {
  const part = page.locator('section[aria-label="Zone walls"]')
  return {
    part,
    heading: part.getByRole('button', { name: 'Zone walls', exact: true }),
    walls: part.getByRole('switch', { name: 'Zone walls: shown' }),
    slider: part.getByRole('slider'),
    picture: part.locator('canvas.settings__walls'),
  }
}

test('a zone’s walls are 16 high; Settings changes them by keys alone, the stage follows the slider, and the choice is kept in the browser, not in the drawing', async ({ page }) => {
  await openApp(page, REFERENCE)
  expect(await drawnTop(page, RUNTIME)).toBe(WALL)

  await page.keyboard.press('ControlOrMeta+Comma')
  await toSettingsTab(page, 'Look')
  const { part, heading, slider, picture } = wallsPart(page)
  await expect(part).toBeVisible()
  // Tab goes from choice to choice until the heading of the walls holds the keyboard; Enter opens their rows, and Tab goes on to the slider.
  await tabTo(page, heading)
  await page.keyboard.press('Enter')
  await tabTo(page, slider)
  await expect(slider).toHaveAttribute('aria-valuetext', 'Large (usual)')
  await expect(picture).toBeInViewport({ ratio: 1 })

  // The dialog is still open: the stage behind it has the new walls at once.
  await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveAttribute('aria-valuetext', 'Medium')
  await expect.poll(() => drawnTop(page, RUNTIME)).toBe(8)
  await page.keyboard.press('End')
  await expect(slider).toHaveAttribute('aria-valuetext', 'Extra large')
  await expect.poll(() => drawnTop(page, RUNTIME)).toBe(24)
  await page.keyboard.press('Escape')
  await expect(part).toBeHidden()

  expect(await page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc).includes('zoneWalls'))).toBe(false)
  await openApp(page, REFERENCE)
  expect(await drawnTop(page, RUNTIME)).toBe(24)
})

test('with the walls never shown a zone is the flat frame it was', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.zoneWalls', '{"shown":"never"}'))
  await openApp(page, REFERENCE)
  expect(await drawnTop(page, RUNTIME)).toBe((await sizeOf(page, RUNTIME)).height)
})

const INTERFACES = { classic: REFERENCE, simple: `${REFERENCE}&shell=lean` }

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('the walls are one line of Settings: by keys, the switch beside their heading hides and shows them on the stage without opening their rows, and Enter and Space on the heading open and close the rows', async ({ page }) => {
      await openApp(page, query)
      const flat = (await sizeOf(page, RUNTIME)).height
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      const { part, heading, walls, slider } = wallsPart(page)
      await expect(heading).toHaveAttribute('aria-expanded', 'false')
      await expect(walls).toBeChecked()
      await expect(slider).toBeHidden()

      // The line has two stops, the heading and the switch. Space and Enter turn the switch, and the rows stay closed.
      await tabTo(page, heading)
      await page.keyboard.press('Tab')
      await expect(walls).toBeFocused()
      await page.keyboard.press('Space')
      await expect(walls).not.toBeChecked()
      await expect.poll(() => drawnTop(page, RUNTIME)).toBe(flat)
      expect(await page.evaluate(() => window.localStorage.getItem('superglass.zoneWalls'))).toBe('{"shown":"never","size":"large"}')
      await page.keyboard.press('Enter')
      await expect(walls).toBeChecked()
      await expect.poll(() => drawnTop(page, RUNTIME)).toBe(WALL)
      expect(await page.evaluate(() => window.localStorage.getItem('superglass.zoneWalls'))).toBeNull()
      await expect(heading).toHaveAttribute('aria-expanded', 'false')
      // The next stop is past the part: its closed rows take no key.
      await page.keyboard.press('Tab')
      expect(await part.evaluate((one) => one.contains(document.activeElement))).toBe(false)

      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(heading).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(heading).toHaveAttribute('aria-expanded', 'true')
      await expect(slider).toBeVisible()
      await expect(part.getByRole('button', { name: 'Reset the walls' })).toBeVisible()
      await page.keyboard.press('Space')
      await expect(heading).toHaveAttribute('aria-expanded', 'false')
      await expect(slider).toBeHidden()
      await expect(heading).toBeFocused()
    })

    test('the command “Zone walls…”, found in the list of commands by its words, opens Settings at “Look” with the rows of the walls open: the keyboard is on their heading, and the slider and its picture are whole in view', async ({ page }) => {
      await openApp(page, query)
      await page.keyboard.press('ControlOrMeta+K')
      await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
      await page.keyboard.type('zone walls')
      const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'settings.zoneWalls')!.title)
      await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(title)
      await page.keyboard.press('Enter')

      const { heading, slider, picture } = wallsPart(page)
      await expect(page.locator('.k-dialog.settings').getByRole('tab', { name: 'Look', exact: true })).toHaveAttribute('aria-selected', 'true')
      await expect(heading).toBeFocused()
      await expect(heading).toHaveAttribute('aria-expanded', 'true')
      await expect(heading).toBeInViewport({ ratio: 1 })
      await expect(slider).toBeInViewport({ ratio: 1 })
      await expect(picture).toBeInViewport({ ratio: 1 })

      // Opened again as always, the rows are closed.
      await page.keyboard.press('Escape')
      await expect(heading).toBeHidden()
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await expect(heading).toHaveAttribute('aria-expanded', 'false')
    })
  })
}

test('the picture of the walls in Settings rests while it is not seen: nothing is painted on it while its rows are closed or another tab shows, and it turns while they are open', async ({ page }) => {
  await openApp(page)
  await page.keyboard.press('ControlOrMeta+Comma')
  await toSettingsTab(page, 'Look')
  const { heading, picture } = wallsPart(page)
  const painted = () => picture.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  /** Whether nothing is painted on the picture while a third of a second passes: turning, it changes with every frame. */
  const rests = async (): Promise<boolean> => {
    const was = await painted()
    await page.waitForTimeout(300)
    return (await painted()) === was
  }
  // Closed as Settings opens: the canvas is as one that nobody has painted on.
  expect(await painted()).toBe(await picture.evaluate((canvas: HTMLCanvasElement) => Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).toDataURL()))
  expect(await rests()).toBe(true)

  await tabTo(page, heading)
  await page.keyboard.press('Enter')
  await expect.poll(rests).toBe(false)
  await page.keyboard.press('Enter')
  await expect(picture).toBeHidden()
  await expect.poll(rests).toBe(true)

  await page.keyboard.press('Enter')
  await expect.poll(rests).toBe(false)
  await toSettingsTab(page, 'General')
  await expect(picture).toBeHidden()
  await expect.poll(rests).toBe(true)
})

test('a press on a wall takes the zone, or the connector that crosses the wall there, and never adds a shape; where the zone’s floor is seen through the near wall’s top the press is the floor’s; a press on a shape in the zone takes the shape', async ({ page }) => {
  await openApp(page, REFERENCE)
  await comeNear(page)
  const shapes = await nodeCount(page)
  let [zone, floor] = [0, 0]
  for (const place of [...(await onTheWallsTop(page)), await onTheNearFace(page, -0.3), await onTheNearFace(page, 0.3)]) {
    await page.keyboard.press('Escape')
    const at = await onPage(page, RUNTIME, place)
    await page.mouse.move(at.x, at.y)
    await page.mouse.click(at.x, at.y)
    const got = await selected(page)
    expect(await nodeCount(page), `a press at ${place} added a shape`).toBe(shapes)
    if (place[1] === WALL && (await floorSeenThrough(page, place))) {
      expect(got.shapes, `a press at ${place}, where the floor is seen through the wall’s top`).not.toContain(RUNTIME)
      floor += 1
      continue
    }
    expect(got.shapes.length + got.connectors.length, `a press at ${place} took ${JSON.stringify(got)}`).toBe(1)
    expect(got.shapes.filter((id) => id !== RUNTIME)).toEqual([])
    zone += got.shapes.length
  }
  // Of the ten presses, the two on the near wall's top are the floor's; of the other eight a connector may take two.
  expect(floor).toBe(2)
  expect(zone).toBeGreaterThanOrEqual(6)

  await page.keyboard.press('Escape')
  const agent = await onPage(page, AGENT, [0, (await sizeOf(page, AGENT)).height, 0])
  await page.mouse.click(agent.x, agent.y)
  expect(await selected(page)).toEqual({ shapes: [AGENT], connectors: [] })
})

test('a box begun just inside the near wall is a box: the zone stands where it stood and nothing is to undo', async ({ page }) => {
  await openApp(page, REFERENCE)
  await comeNear(page)
  const [zoneWas, steps] = [await nodePosition(page, RUNTIME), await undoSteps(page)]
  const { width, depth } = await sizeOf(page, RUNTIME)
  // 30 in from the near edge: at this eye the wall's top is drawn over that place of the floor.
  const from = await onPage(page, RUNTIME, [width * 0.3, 0, depth / 2 - 30])
  const to = await onPage(page, RUNTIME, [0, 0, 0])
  await page.keyboard.down('Control')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 4 })
  expect(await page.evaluate(() => window.__app.useUI.getState().gesture)).toBe('marquee')
  await page.mouse.up()
  await page.keyboard.up('Control')

  expect(await nodePosition(page, RUNTIME)).toEqual(zoneWas)
  expect(await undoSteps(page)).toBe(steps)
  expect((await selected(page)).shapes).not.toContain(RUNTIME)
})

test('a drag of the wall carries the zone and the shapes in it, in one step of Undo', async ({ page }) => {
  await openApp(page, REFERENCE)
  await comeNear(page)
  const [zoneWas, agentWas, steps] = [await nodePosition(page, RUNTIME), await nodePosition(page, AGENT), await undoSteps(page)]
  const from = await onPage(page, RUNTIME, await onTheNearFace(page, 0.3))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y + 20, { steps: 4 })
  await page.mouse.up()

  const [zone, agent] = [await nodePosition(page, RUNTIME), await nodePosition(page, AGENT)]
  expect(Math.hypot(zone.x - zoneWas.x, zone.z - zoneWas.z)).toBeGreaterThan(10)
  expect([agent.x - agentWas.x, agent.z - agentWas.z]).toEqual([zone.x - zoneWas.x, zone.z - zoneWas.z])
  expect(await undoSteps(page)).toBe(steps + 1)

  await page.keyboard.press('ControlOrMeta+z')
  expect([await nodePosition(page, RUNTIME), await nodePosition(page, AGENT)]).toEqual([zoneWas, agentWas])
})
