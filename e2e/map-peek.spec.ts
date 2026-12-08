import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * The small map of a shape's card shows where each neighbour is before any press: while the pointer rests on
 * a connected shape in the small map, that shape is highlighted in the diagram, clearly enough to see where
 * it is, with the lines in and out of it, and the view goes to it and what is around it. When the pointer
 * leaves the connected shape, the diagram goes back to the place where the person was.
 * On "Agent platform 2027", by a real
 * pointer and real keys, at the size a presenter's window has.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=agent-platform-2027'
/** Longer than the rest that sends the view (`REST_MS` of src/peek/rule.ts), with a frame to spare. */
const A_REST = 360
/** The width, in pixels of the screen, of the connector that leads to the shape pointed at, and of the others at that shape (src/scene/peekMark/litRoute.ts). */
const LEADS_PX = 4
const JOINS_PX = 2

interface Pose {
  [key: string]: number | string | Pose
}

const pose = (page: Page) => page.evaluate(() => JSON.stringify(window.__arch3d.bridge.camera.getPose()))
/** What the zoom's read-out says, as text. */
const readout = (page: Page) => page.evaluate(() => String(window.__arch3d.bridge.camera.getZoomPercent()))
const idOf = (page: Page, name: string) =>
  page.evaluate((label) => Object.values(window.__arch3d.useDoc.getState().doc.nodes as Record<string, { id: string; label: string }>).find((shape) => shape.label === label)!.id, name)

/** What the stage wears for the small map: the shape that holds the band, and the widths of the lit connectors. */
const marks = (page: Page) =>
  page.evaluate(() => {
    const worn = { band: [] as string[], lines: [] as number[] }
    window.__arch3d.bridge.root!.scene.traverse((part: { name: string; parent: { name: string } | null; material?: { linewidth: number } }) => {
      if (part.name === 'peek-band') worn.band.push(part.parent?.name ?? '')
      if (part.name === 'peek-line') worn.lines.push(part.material!.linewidth)
    })
    return worn
  })

/** Where the middle of the shape with this name is on the page now, on the plane it stands on: in the flat view and through a lens. */
const shapeOnPage = (page: Page, name: string) =>
  page.evaluate((label) => {
    const { useDoc, bridge } = window.__arch3d
    const shape = Object.values(useDoc.getState().doc.nodes as Record<string, { id: string; label: string }>).find((one) => one.label === label)!
    const { scene, camera, gl } = bridge.root!
    camera.updateMatrixWorld()
    const stage = gl.domElement.getBoundingClientRect()
    const group = scene.getObjectByName(`node:${shape.id}`)!
    const at = group.getWorldPosition(camera.position.clone()).project(camera)
    return { x: stage.left + ((at.x + 1) / 2) * stage.width, y: stage.top + ((1 - at.y) / 2) * stage.height }
  }, name)

/** What a person could undo, and the drawing as text. */
const drawing = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__arch3d.useDoc.getState()
    return `${past.length} ${JSON.stringify(doc)}`
  })

/** Waits until the camera stands where it stood a frame before, twice running. */
const cameraRests = (page: Page) =>
  expect
    .poll(async () => {
      const was = await pose(page)
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
      return was === (await pose(page))
    })
    .toBe(true)

const card = (page: Page) => page.locator('.whatis')
const tile = (page: Page, name: string, within = '.whatis') =>
  page.locator(`${within} button.neighbours__tile`).filter({ has: page.locator('.neighbours__name', { hasText: new RegExp(`^${name}$`) }) })
const cornerOf = async (part: ReturnType<Page['locator']>) => {
  const box = await part.boundingBox()
  return `${box!.x},${box!.y}`
}

/** The hand brings the pointer to rest on a shape, and its card comes. */
async function restOn(page: Page, name: string): Promise<void> {
  const at = await shapeOnPage(page, name)
  await page.mouse.move(at.x - 40, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 8 })
  await expect(card(page)).toBeVisible()
}

/** The hand goes onto a tile in a few moves and stays there. */
async function onto(page: Page, part: ReturnType<Page['locator']>): Promise<void> {
  const box = await part.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2, { steps: 6 })
}

/** The hand leaves the card for an empty place of the stage, clear of the card. */
async function offTheCard(page: Page): Promise<void> {
  const box = (await card(page).boundingBox())!
  await page.mouse.move(box.x + box.width + 12, box.y + box.height + 40, { steps: 4 })
}

/** The numbers of a pose, each by its path. */
function numbers(of: Pose, at = ''): [string, number][] {
  return Object.entries(of).flatMap(([key, value]) => (typeof value === 'number' ? [[`${at}${key}`, value] as [string, number]] : typeof value === 'object' ? numbers(value, `${at}${key}.`) : []))
}

/** HOME through a lens: each number of the pose within one part in a thousand million of the pose's own span (an arrival drops whole turns of the azimuth). */
function expectHomeIn3d(now: string, home: string): void {
  const before = new Map(numbers(JSON.parse(home) as Pose))
  const span = Math.max(1, ...[...before.values()].map(Math.abs))
  for (const [path, value] of numbers(JSON.parse(now) as Pose)) {
    const was = before.get(path)!
    const apart = path.endsWith('azimuth') ? Math.abs(Math.sin((value - was) / 2)) : Math.abs(value - was)
    expect(apart, path).toBeLessThanOrEqual(span * 1e-9)
  }
}

test.describe('the small map shows where a neighbour is', () => {
  test('the pointer on a tile marks that neighbour at once with its lines lit; a rest takes the view there beside the card; off the card the view is home', async ({ page }) => {
    await openApp(page, `${SAMPLE}&mode=2d`)
    const [home, said] = [await pose(page), await readout(page)]
    await restOn(page, 'Mail agent')
    const corner = await cornerOf(card(page))

    await onto(page, tile(page, 'LLM gateway'))
    await expect.poll(async () => (await marks(page)).band).toEqual([`node:${await idOf(page, 'LLM gateway')}`])
    const lit = (await marks(page)).lines
    // One connector joins "Mail agent" and "LLM gateway": the strongest line; the gateway's other connectors are lit more quietly.
    expect(lit.filter((px) => px === LEADS_PX)).toHaveLength(1)
    expect(lit.filter((px) => px === JOINS_PX).length).toBeGreaterThanOrEqual(4)
    expect(await pose(page), 'the view waits for the hand to rest').toBe(home)

    await page.waitForTimeout(A_REST)
    await cameraRests(page)
    const out = await pose(page)
    expect(out).not.toBe(home)
    expect(await cornerOf(card(page)), 'the card has not moved a pixel').toBe(corner)
    await expect(card(page)).toBeVisible()

    await onto(page, tile(page, 'Batch'))
    await expect.poll(async () => (await marks(page)).band).toEqual([`node:${await idOf(page, 'Batch')}`])
    await page.waitForTimeout(A_REST)
    await cameraRests(page)
    expect(await pose(page), 'the view went on to the next neighbour').not.toBe(out)

    await offTheCard(page)
    await expect.poll(() => pose(page)).toBe(home)
    expect(await readout(page)).toBe(said)
    expect(await marks(page)).toEqual({ band: [], lines: [] })
  })

  test('zoomed in to work, a neighbour out of the window is brought beside the card, and the view comes home to the digit', async ({ page }) => {
    await openApp(page, `${SAMPLE}&mode=2d`)
    const mail = await shapeOnPage(page, 'Mail agent')
    await page.mouse.click(mail.x, mail.y)
    await page.keyboard.press('f')
    await cameraRests(page)
    await page.keyboard.press('Escape')
    const [home, said] = [await pose(page), await readout(page)]
    // The pointer was left where the shape stood before the zoom, which may be on the shape still: a shape that
    // was pressed has no card until the hand has left it, so the hand comes to it from a free corner of the stage.
    const stage = (await page.locator('canvas').first().boundingBox())!
    await page.mouse.move(stage.x + 12, stage.y + 12)
    await restOn(page, 'Mail agent')

    await onto(page, tile(page, 'LLM gateway'))
    await page.waitForTimeout(A_REST)
    await cameraRests(page)
    const at = await shapeOnPage(page, 'LLM gateway')
    const over = (await card(page).boundingBox())!
    expect(at.x > stage.x && at.x < stage.x + stage.width && at.y > stage.y && at.y < stage.y + stage.height, 'the neighbour is on the stage').toBe(true)
    expect(at.x > over.x && at.x < over.x + over.width && at.y > over.y && at.y < over.y + over.height, 'and not under the card').toBe(false)

    await offTheCard(page)
    await expect.poll(() => pose(page)).toBe(home)
    expect(await readout(page)).toBe(said)
  })

  test('in 3D the view goes and comes home', async ({ page }) => {
    await openApp(page, `${SAMPLE}&mode=3d`)
    const [home, said] = [await pose(page), await readout(page)]
    await restOn(page, 'Mail agent')
    await onto(page, tile(page, 'LLM gateway'))
    await page.waitForTimeout(A_REST)
    await cameraRests(page)
    expect(await pose(page)).not.toBe(home)

    await offTheCard(page)
    await cameraRests(page)
    await expect.poll(() => readout(page)).toBe(said)
    expectHomeIn3d(await pose(page), home)
  })

  test('a hand that only crosses the tiles moves the mark from shape to shape and never the view', async ({ page }) => {
    await openApp(page, `${SAMPLE}&mode=2d`)
    const home = await pose(page)
    await restOn(page, 'Mail agent')
    const tiles = page.locator('.whatis ul[data-side="out"] button.neighbours__tile')
    const [first, last] = [(await tiles.first().boundingBox())!, (await tiles.last().boundingBox())!]
    // Every pose the camera has while the hand crosses, read in every frame.
    await page.evaluate(() => {
      const seen = new Set<string>()
      const reads = (): void => {
        seen.add(JSON.stringify(window.__arch3d.bridge.camera.getPose()))
        ;(window as unknown as { posesSeen: Set<string>; reading: number }).reading = requestAnimationFrame(reads)
      }
      ;(window as unknown as { posesSeen: Set<string> }).posesSeen = seen
      reads()
    })
    // The count of moves is what this holds: forty moves down the column, none a rest.
    await page.mouse.move(first.x + 30, first.y + 4, { steps: 6 })
    await page.mouse.move(last.x + 30, last.y + last.height - 4, { steps: 40 })
    const band = (await marks(page)).band
    await page.mouse.move(last.x + 30, last.y + last.height + 60, { steps: 4 })
    const poses = await page.evaluate(() => [...(window as unknown as { posesSeen: Set<string> }).posesSeen])

    expect(band, 'the mark is on the last tile’s neighbour').toHaveLength(1)
    expect(poses).toEqual([home])
  })

  test('a press after the view has gone keeps that view; a press before it is the hop as it always was', async ({ page }) => {
    await openApp(page, `${SAMPLE}&mode=2d`)
    await restOn(page, 'Mail agent')
    const corner = await cornerOf(card(page))
    await onto(page, tile(page, 'LLM gateway'))
    await page.waitForTimeout(A_REST)
    await cameraRests(page)
    const out = await pose(page)

    await page.mouse.down()
    await page.mouse.up()
    await expect(page.locator('.whatis-open__card .neighbours__self-name')).toHaveText('LLM gateway')
    await cameraRests(page)
    expect(await pose(page), 'the person stays at what they were looking at').toBe(out)
    expect(await cornerOf(page.locator('.whatis-open__card'))).toBe(corner)
    expect(await page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)).toEqual([await idOf(page, 'LLM gateway')])
    expect(await marks(page)).toEqual({ band: [], lines: [] })

    // Before the view has gone: the pointer walks onto a tile of the open card and presses at once.
    const zoom = await readout(page)
    await onto(page, tile(page, 'AWS Bedrock', '.whatis-open__card'))
    await page.mouse.down()
    await page.mouse.up()
    await expect(page.locator('.whatis-open__card .neighbours__self-name')).toHaveText('AWS Bedrock')
    await cameraRests(page)
    expect(await readout(page), 'the hop keeps the zoom in hand').toBe(zoom)
  })

  test('nothing is saved and nothing can be undone after the pointer has been on every tile of three cards, and a view saved while the view is out is home', async ({ page }) => {
    await openApp(page, `${SAMPLE}&mode=2d`)
    const before = await drawing(page)
    for (const name of ['Mail agent', 'Lead agent', 'Batch']) {
      await restOn(page, name)
      const tiles = page.locator('.whatis button.neighbours__tile')
      for (let n = 0; n < (await tiles.count()); n++) await onto(page, tiles.nth(n))
      await page.waitForTimeout(A_REST)
      await cameraRests(page)
      await offTheCard(page)
      await expect(card(page)).toBeHidden()
      await cameraRests(page)
    }
    expect(await drawing(page)).toBe(before)

    const home = await pose(page)
    await restOn(page, 'Mail agent')
    await onto(page, tile(page, 'LLM gateway'))
    await page.waitForTimeout(A_REST)
    await cameraRests(page)
    expect(await pose(page)).not.toBe(home)
    await page.keyboard.press('Alt+Shift+S')
    const saved = await page.evaluate(() => JSON.stringify(window.__arch3d.useDoc.getState().doc.views.at(-1)?.pose))

    expect(saved).toBe(home)
    expect(await pose(page)).toBe(home)
  })

  test('with the pointer never on a tile the cards come and go and the view stays', async ({ page }) => {
    await openApp(page, `${SAMPLE}&mode=2d`)
    const home = await pose(page)
    for (const name of ['Mail agent', 'Lead agent', 'Batch']) {
      await restOn(page, name)
      await page.waitForTimeout(A_REST)
      expect(await marks(page)).toEqual({ band: [], lines: [] })
      await page.mouse.move(40, 700, { steps: 4 })
      await expect(card(page)).toBeHidden()
    }

    expect(await pose(page)).toBe(home)
  })

  test('the view goes every time: ten times running the hand comes back to the same small shape of the same card, after a key sent the view home and took the card away', async ({ page }) => {
    await openApp(page, 'sample=ai-software-factory&mode=2d')
    const home = await pose(page)
    for (let time = 1; time <= 10; time++) {
      await cameraRests(page)
      await restOn(page, 'Infra agent')
      const [plate, planning] = [(await card(page).boundingBox())!, (await tile(page, 'Planning').boundingBox())!]
      // Into the card off its map in a few moves, then onto the small shape's middle in one: every move heard on it is at the place the hand pointed at the time before.
      await page.mouse.move(plate.x + plate.width / 2, plate.y + 14, { steps: 6 })
      await page.mouse.move(planning.x + planning.width / 2, planning.y + planning.height / 2)
      await page.waitForTimeout(A_REST)
      await cameraRests(page)
      expect(await pose(page), `the view went to "Planning", time ${time} of 10`).not.toBe(home)

      // The key with the hand still on the small shape: the place last heard in the card that goes is the small shape's own.
      await page.keyboard.press('Escape')
      await expect(card(page)).toBeHidden()
      await expect.poll(() => pose(page)).toBe(home)
    }
  })
})
