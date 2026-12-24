import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/**
 * A line whose "When" is set to passed or failed wears an icon that marks success or failure, and so does
 * what a line carries: where it carries a request, the request's icon stands under the word "request"
 * beside the line. By a real pointer on "Ticket to merged pull request"
 * in the flat view, in a window of 1280 x 720: a person clicks the line the pipeline's failures take, chooses
 * "Any way…" on the bar over it and its cross is gone; "It ends as failed" puts the cross back on that line;
 * "Carries: request" on another line puts the word with the request's icon under it beside that line. The icons
 * are there in Story, and Basic has none.
 *
 * Every icon is a mesh of the scene named `line-sign:<connector id>:<when|carries|only>`; where it stands in
 * the last drawing is on the mesh (`userData`), in pixels of the stage.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ticket-to-pull-request&mode=2d'
/** The line from "CI pipeline" back to "Coding agent": taken when the pipeline failed, as the example opens. */
const FAILED = { id: 'e_ci_to_agent', from: 'CI pipeline', to: 'Coding agent' }
/** The line from "Pull request" to "CI pipeline": nothing is set on it as the example opens. */
const PLAIN = { id: 'e_pull_request_to_ci', from: 'Pull request', to: 'CI pipeline' }
/** How many lines of the example ask for an outcome ("passed", "approved", "failed", "changed" twice, "gave up"). */
const WITH_A_WHEN = 6

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Sign {
  name: string
  box: Box
  stands: 'line' | 'beside'
  at: { x: number; y: number }
  crossed: number
  /** How many pixels across it is drawn, whether as its drawing or as a plain dot, and the colour it is told by (`#rrggbb`). */
  size: number
  form: 'drawing' | 'dot'
  ink: string
  tile?: Box
  words?: Box | null
}

/** The icons the stage draws at this moment, each with where its last drawing put it. */
const signs = (page: Page) =>
  page.evaluate(() => {
    const found: Sign[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => {
      if (!o.name.startsWith('line-sign:') || !o.visible || !(o.material.uniforms.opacity.value > 0.01)) return
      found.push({ name: o.name, ...o.userData })
    })
    return found
  })

const signOf = async (page: Page, id: string, part: 'when' | 'carries' | 'only') => (await signs(page)).find((sign) => sign.name === `line-sign:${id}:${part}`) ?? null
/** The rings the stage draws at this moment: the icons of "When". */
const drawnRings = async (page: Page) => (await signs(page)).filter((sign) => sign.name.endsWith(':when'))
const rings = async (page: Page) => (await drawnRings(page)).length

/** How many pixels across an icon is asked to stand in the flat view at the zoom in hand: 22 px in this window at 100 per cent and nearer, smaller with the shapes zoomed out, and never under 4 px (`signAcross`). */
const acrossNow = (page: Page) => page.evaluate(() => Math.max(4, Math.round(22 * Math.min(1, window.__app.bridge.camera.getZoomPercent() / 100))))

/** What the document holds of the line: its text, and what "When" and "Carries" were set to. */
const set = (page: Page, id: string) =>
  page.evaluate((id) => {
    const edge = window.__app.useDoc.getState().doc.edges[id] as { label: string; factory?: { on?: string; carries?: string } }
    return { text: edge.label, on: edge.factory?.on ?? '', carries: edge.factory?.carries ?? '' }
  }, id)

/** The id of the shape of this name. */
const shapeId = (page: Page, name: string) =>
  page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, name)

/** Where the stage begins on the page: an icon says its place in pixels of the stage. */
const stageCorner = (page: Page) =>
  page.evaluate(() => {
    const rect = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    return { x: rect.left, y: rect.top }
  })

interface Point {
  x: number
  y: number
}

/** Moves the pointer to these points of the page, one after the other, until the app says it is on the line, and clicks there. */
async function clickTheLine(page: Page, id: string, tries: readonly Point[]) {
  for (const at of tries) {
    await page.mouse.move(at.x, at.y, { steps: 3 })
    const onIt = await page
      .waitForFunction((id) => window.__app.useUI.getState().hoveredEdgeId === id, id, { timeout: 400 })
      .then(() => true)
      .catch(() => false)
    if (!onIt) continue
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.edgeIds)).toEqual([id])
    return
  }
  throw new Error(`The pointer did not find the line ${id}.`)
}

/** Points on the straight way between two shapes: where a line that joins two neighbours runs. */
async function between(page: Page, line: { from: string; to: string }): Promise<Point[]> {
  const from = await shapeOnPage(page, await shapeId(page, line.from))
  const to = await shapeOnPage(page, await shapeId(page, line.to))
  return [0.5, 0.4, 0.6, 0.3, 0.7].map((share) => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }))
}

/** Chooses a row of a list on the bar over the line ("When", "Carries") with the pointer, then lets go of the line. */
async function chooseOnTheBar(page: Page, id: string, tries: readonly Point[], list: 'When' | 'Carries', row: string | RegExp) {
  await clickTheLine(page, id, tries)
  await page.getByRole('button', { name: new RegExp(`^${list}`) }).click()
  // The bar opens a small card with the list; the side panel has a list of the same name.
  await page.getByRole('dialog', { name: list }).getByRole('combobox', { name: list }).click()
  await page.getByRole('option', { name: row, exact: true }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.edgeIds)).toEqual([])
  // Off every line and off every shape: nothing is pointed at.
  await page.mouse.move(640, 130, { steps: 3 })
}

const middle = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

test('"Any way" on the bar takes the cross off the line and "It ends as failed" puts it back on; "Carries: request" puts the request’s icon under its word beside a line', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await expect.poll(() => rings(page)).toBe(WITH_A_WHEN)
  const corner = await stageCorner(page)
  // The cross stands on its own line: the pointer finds the line under it.
  const cross = (await signOf(page, FAILED.id, 'when'))!
  const onTheLine = [{ x: corner.x + cross.at.x, y: corner.y + cross.at.y }]

  await chooseOnTheBar(page, FAILED.id, onTheLine, 'When', /^Any way/)
  expect(await set(page, FAILED.id)).toMatchObject({ on: '' })
  await expect.poll(() => signOf(page, FAILED.id, 'when')).toBeNull()
  expect(await rings(page)).toBe(WITH_A_WHEN - 1)

  await chooseOnTheBar(page, FAILED.id, onTheLine, 'When', /^It ends as failed/)
  expect(await set(page, FAILED.id)).toMatchObject({ text: 'failed', on: 'failed' })
  await expect.poll(() => signOf(page, FAILED.id, 'when')).toMatchObject({ stands: 'line', crossed: 0 })
  const ring = (await signOf(page, FAILED.id, 'when'))!
  // Its middle is on the point of its own line that it names. It is 22 px across at 100 per cent and, where the
  // example opens zoomed out, that much smaller with the shapes; on its 2 px of paper.
  const across = await acrossNow(page)
  expect(ring.box).toMatchObject({ width: across + 4, height: across + 4 })
  expect(Math.hypot(middle(ring.box).x - ring.at.x, middle(ring.box).y - ring.at.y)).toBeLessThanOrEqual(1)
  // Where the line leaves its shape, clear of the line's end: far nearer to the shape it leaves than to the one it arrives at.
  const start = await shapeOnPage(page, await shapeId(page, FAILED.from))
  const end = await shapeOnPage(page, await shapeId(page, FAILED.to))
  const toStart = Math.hypot(start.x - corner.x - ring.at.x, start.y - corner.y - ring.at.y)
  const toEnd = Math.hypot(end.x - corner.x - ring.at.x, end.y - corner.y - ring.at.y)
  expect(toStart).toBeLessThan(toEnd / 2)
  expect(await rings(page)).toBe(WITH_A_WHEN)

  expect(await signOf(page, PLAIN.id, 'carries')).toBeNull()
  await chooseOnTheBar(page, PLAIN.id, await between(page, PLAIN), 'Carries', 'request')
  expect(await set(page, PLAIN.id)).toMatchObject({ carries: 'request' })
  await expect.poll(() => signOf(page, PLAIN.id, 'carries')).toMatchObject({ stands: 'beside' })
  const block = (await signOf(page, PLAIN.id, 'carries'))!
  // The tile is as large as a ring is at this zoom, with its frame, and stands under its word; the two stand beside the line, not on it.
  expect(Math.abs(block.tile!.width - across)).toBeLessThan(0.01)
  expect(Math.abs(block.tile!.height - across)).toBeLessThan(0.01)
  expect(block.words).not.toBeNull()
  expect(block.tile!.y).toBeGreaterThanOrEqual(block.words!.y + block.words!.height)
  expect(Math.abs(middle(block.tile!).x - middle(block.words!).x)).toBeLessThanOrEqual(1)
  const off = { x: Math.max(block.box.x - block.at.x, 0, block.at.x - (block.box.x + block.box.width)), y: Math.max(block.box.y - block.at.y, 0, block.at.y - (block.box.y + block.box.height)) }
  expect(Math.hypot(off.x, off.y)).toBeGreaterThanOrEqual(5)
  expect(errors).toEqual([])
})

/** The line from "CI pipeline" to "Reviewer agent": taken when the pipeline passed. In 3D at 1280 x 720 it is a few pixels long between its two shapes. */
const PASSED = { id: 'e_ci_to_reviewer_agent', from: 'CI pipeline', to: 'Reviewer agent' }

test('in 3D, on a line a few pixels long, "It ends as passed" and "It ends as failed" each put their icon right beside that line', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=3d')
  // Every line that asks for an outcome wears its ring as the example opens, the short one too.
  await expect.poll(() => rings(page)).toBe(WITH_A_WHEN)
  const corner = await stageCorner(page)
  const tick = (await signOf(page, PASSED.id, 'when'))!
  const onTheLine = [{ x: corner.x + tick.at.x, y: corner.y + tick.at.y }, ...(await between(page, PASSED))]

  await chooseOnTheBar(page, PASSED.id, onTheLine, 'When', /^Any way/)
  await expect.poll(() => signOf(page, PASSED.id, 'when')).toBeNull()
  for (const outcome of ['passed', 'failed']) {
    await chooseOnTheBar(page, PASSED.id, onTheLine, 'When', new RegExp(`^It ends as ${outcome}`))
    expect(await set(page, PASSED.id)).toMatchObject({ on: outcome })
    await expect.poll(() => signOf(page, PASSED.id, 'when')).toMatchObject({ stands: 'beside' })
    const ring = (await signOf(page, PASSED.id, 'when'))!
    // Right beside its own line: its middle is nearer to the point of the line it names than a ring of the usual
    // size is wide on its paper (26 px). Zoomed out as the example opens, the ring is smaller and stands as near.
    expect(Math.hypot(middle(ring.box).x - ring.at.x, middle(ring.box).y - ring.at.y)).toBeLessThanOrEqual(26)
  }
  expect(await rings(page)).toBe(WITH_A_WHEN)
  expect(errors).toEqual([])
})

interface Name {
  label: string
  title: boolean
  box: Box
  place: string
  order: number
}

/** The readable names and zones' titles the stage shows at this moment, each with where its last drawing put it. */
const names = (page: Page) =>
  page.evaluate(() => {
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { label: string; kind: string }>
    const found: Name[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => {
      if (!o.name.startsWith('name:') || !o.visible || !o.userData.shown || !o.userData.box) return
      const node = nodes[o.name.slice('name:'.length)]
      if (node) found.push({ label: node.label, title: node.kind === 'zone', box: o.userData.box, place: o.userData.place, order: o.renderOrder })
    })
    return found
  })

/** How much of an icon lies under a box, 0 to 1: of the ring without its paper, of the tile of a kind of work. */
function under(sign: Sign, over: Box): number {
  const paper = 2
  const icon = sign.tile ?? { x: sign.box.x + paper, y: sign.box.y + paper, width: sign.box.width - paper * 2, height: sign.box.height - paper * 2 }
  const wide = Math.min(icon.x + icon.width, over.x + over.width) - Math.max(icon.x, over.x)
  const high = Math.min(icon.y + icon.height, over.y + over.height) - Math.max(icon.y, over.y)
  return wide > 0 && high > 0 ? (wide * high) / (icon.width * icon.height) : 0
}

/** The largest share of any icon that lies under a readable name or a zone's title. */
const mostHidden = async (page: Page) => {
  const words = await names(page)
  return Math.max(0, ...(await signs(page)).flatMap((sign) => words.map((word) => under(sign, word.box))))
}

/**
 * How many icons the drawing the app opens with wears, of the eight that are set (four of "When", four of what
 * a line carries): an icon is drawn only where it is nearer to its own line than to any other, and a tile only
 * under its word or beside the tag that says it. Flat, the tiles of Mail to Policy and of Lead agent to Session
 * have no such place; in the very first picture, in 3D, where lines run a few pixels apart, the four tiles and
 * the ring of "approved" had none; that ring stands right at its line's own word now (a line
 * whose "When" is set wears its ring), so all four rings are drawn there and the four tiles are not.
 *
 * AN ICON IS DRAWN AT THE DRAWING'S OWN SCALE (it shrinks with the shapes as a person zooms out), and this
 * drawing opens zoomed out (20 per cent flat, 14 in 3D, in this window), and A SIGN NEVER GOES: so
 * far out each is a plain dot in its colour, 4 px across at the least. Flat all four rings and all four tiles are
 * drawn (as dots the tiles of Mail to Policy and of Lead agent to Session have places of their own), dots of
 * 4 px; in 3D the four rings and three tiles, dots of 4 px: from the camera that this drawing opens on, the tiles of
 * Month-end to Fetch ledgers, of Classify documents to Policy and of Mail to Policy each stand beside their own
 * line, nearer to it than to any other, and the tile of Lead agent to Session has no such place. Zoomed in to 100
 * per cent they are the icons of the paragraph above.
 */
const OPENING_ICONS = { flat: 8, in3D: 7 }

test('on the drawing the app opens with no name and no title moves for an icon; a name is drawn over an icon, and every icon that is drawn is seen', async ({ page }) => {
  // Flat: the name an icon's title once took the place of is shown, and the titles that had moved stand where the names
  // alone put them: "Shared filesystem" at its zone's corner, "Lead agent runtime" above its zone, in whose corner the
  // name of "Lead agent" stands.
  const errors = await openApp(page, 'mode=2d')
  await page.keyboard.press('Escape')
  await page.mouse.move(1274, 716, { steps: 2 })
  await expect.poll(async () => (await signs(page)).length).toBe(OPENING_ICONS.flat)
  await expect.poll(async () => (await names(page)).map((name) => name.label)).toContain('Tool gateway')
  const flat = await names(page)
  for (const [title, place] of [['Shared filesystem', 'corner'], ['Lead agent runtime', 'above']]) expect(flat.find((name) => name.label === title)).toMatchObject({ title: true, place })
  expect(await mostHidden(page)).toBeLessThanOrEqual(0.5)

  // The very first picture, in 3D, where shapes stand a few pixels apart: no icon is lost under a word.
  await openApp(page, '')
  await page.keyboard.press('Escape')
  await page.mouse.move(1274, 716, { steps: 2 })
  await expect.poll(async () => (await signs(page)).length).toBe(OPENING_ICONS.in3D)
  await expect.poll(async () => (await names(page)).length).toBeGreaterThan(20)
  await expect.poll(() => mostHidden(page)).toBeLessThanOrEqual(2 / 3)
  // Where an icon and a word meet, the word is whole: every name is drawn after every icon.
  const lowestName = Math.min(...(await names(page)).map((name) => name.order))
  const icons = await page.evaluate(() => {
    const orders: number[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => {
      if (o.name.startsWith('line-sign:')) orders.push(o.renderOrder)
    })
    return orders
  })
  expect(Math.max(...icons)).toBeLessThan(lowestName)
  expect(errors).toEqual([])
})

test('the icons are there in Story; Basic draws none', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&view=story`)
  await expect.poll(() => rings(page)).toBe(WITH_A_WHEN)

  await openApp(page, `${SAMPLE}&app=basic`)
  // Basic has drawn the example's lines by the time its stage has stood still for a moment; it names no icon then.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        window.__app.bridge.root.invalidate()
        requestAnimationFrame(() => requestAnimationFrame(() => done()))
      }),
  )
  const named = await page.evaluate(() => {
    const names: string[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverse((o: any) => {
      if (o.name.startsWith('line-sign:')) names.push(o.name)
    })
    return names
  })
  expect(named).toEqual([])
  expect(errors).toEqual([])
})

/** How many pixels wide a shape is on the page at this moment. */
const shapeWide = (page: Page, id: string) =>
  page.evaluate((id) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[id] as { position: { x: number; z: number }; size: { width: number } }
    const { camera, gl } = bridge.root
    camera.updateMatrixWorld()
    const seen = (x: number) => ((camera.position.clone().set(x, 0, node.position.z).project(camera).x + 1) / 2) * gl.domElement.getBoundingClientRect().width
    return Math.abs(seen(node.position.x + node.size.width / 2) - seen(node.position.x - node.size.width / 2))
  }, id)

/** Sets the zoom the read-out shows. The camera's own call: what is held is the size at a zoom, not the wheel. */
async function zoomTo(page: Page, percent: number) {
  await page.evaluate((percent) => {
    const { camera } = window.__app.bridge
    camera.zoomBy(percent / camera.getZoomPercent(), { animate: false })
  }, percent)
  await expect.poll(() => page.evaluate(() => Math.round(window.__app.bridge.camera.getZoomPercent()))).toBe(percent)
}

test('zoomed out the icons shrink with the shapes, to a plain dot that is never under 4 px: none goes; at 100 per cent and nearer they are their usual size', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await expect.poll(() => rings(page)).toBe(WITH_A_WHEN)
  const beside = await shapeId(page, FAILED.from)
  /** The ring that is not left smaller says the size of the zoom in hand. */
  const largest = async () => Math.max(0, ...(await drawnRings(page)).map((sign) => sign.size))

  await zoomTo(page, 100)
  // 22 px in a window of 1280 x 720 (`signPx`).
  await expect.poll(largest).toBe(22)
  const share = 22 / (await shapeWide(page, beside))
  // Nearer it grows no further.
  for (const percent of [200, 400]) {
    await zoomTo(page, percent)
    await expect.poll(largest).toBe(22)
  }
  // Zoomed out: against the shape beside its line it is what it is at 100 per cent, to the pixel it is rounded to.
  for (const percent of [70, 50, 35]) {
    await zoomTo(page, percent)
    await expect.poll(largest).toBe(Math.round((22 * percent) / 100))
    expect(Math.abs((await largest()) - share * (await shapeWide(page, beside)))).toBeLessThanOrEqual(0.5 + 1e-6)
    expect((await drawnRings(page)).filter((sign) => sign.size >= 7).every((sign) => sign.form === 'drawing')).toBe(true)
  }
  // Further out its drawing would tell nothing: a plain dot in its colour.
  await zoomTo(page, 25)
  await expect.poll(async () => [...new Set((await drawnRings(page)).map((sign) => sign.form))]).toEqual(['dot'])
  // And however far out, every one is still there, a dot of 4 px: a sign never goes.
  await zoomTo(page, 15)
  await expect.poll(async () => (await drawnRings(page)).map((sign) => `${sign.form} of ${sign.size} px`)).toEqual(Array.from({ length: WITH_A_WHEN }, () => 'dot of 4 px'))
  // And back: every icon again, at its usual size.
  await zoomTo(page, 100)
  await expect.poll(() => rings(page)).toBe(WITH_A_WHEN)
  await expect.poll(largest).toBe(22)
  expect(errors).toEqual([])
})

/** The colour of the page at a mark's middle, as red, green and blue: the mean of the four pixels round it. */
async function colourAt(page: Page, sign: Sign): Promise<number[]> {
  const corner = await stageCorner(page)
  const middle = { x: corner.x + sign.box.x + sign.box.width / 2, y: corner.y + sign.box.y + sign.box.height / 2 }
  const shot = await page.screenshot({ clip: { x: Math.round(middle.x) - 1, y: Math.round(middle.y) - 1, width: 2, height: 2 } })
  return page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 2
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, 2, 2)
    return [0, 1, 2].map((channel) => (data[channel] + data[channel + 4] + data[channel + 8] + data[channel + 12]) / 4)
  }, shot.toString('base64'))
}

/** A colour as it is written (`#rrggbb`), as red, green and blue. */
const channels = (ink: string) => [1, 3, 5].map((from) => Number.parseInt(ink.slice(from, from + 2), 16))
/** How far, in a channel of 0 to 255, a dot's middle on the page may be from the colour it is painted in: what is left of a painting drawn at 4 px. */
const COLOUR_NEAR = 40

for (const mode of ['2d', '3d'] as const) {
  test(`zoomed out to 15 and to 10 per cent in ${mode === '2d' ? 'the flat view' : '3D'}, every line that asks for an outcome wears a mark of at least 4 px in its colour`, async ({ page }) => {
    const errors = await openApp(page, `sample=ticket-to-pull-request&mode=${mode}`)
    // Off every line: no line is pointed at.
    await page.mouse.move(1274, 716, { steps: 2 })
    for (const percent of [15, 10]) {
      await zoomTo(page, percent)
      await expect.poll(() => rings(page)).toBe(WITH_A_WHEN)
      // The stage may place a mark anew while it is read: what holds is one reading with its picture.
      await expect(async () => {
        const marks = await drawnRings(page)
        expect(marks.length).toBe(WITH_A_WHEN)
        for (const mark of marks) {
          expect(mark.size, mark.name).toBeGreaterThanOrEqual(4)
          const seen = await colourAt(page, mark)
          const far = Math.max(...channels(mark.ink).map((channel, nth) => Math.abs(channel - seen[nth])))
          expect(far, `${mark.name} at ${percent} per cent: ${seen.join(', ')} on the page, ${mark.ink} told`).toBeLessThanOrEqual(COLOUR_NEAR)
        }
      }).toPass({ timeout: 15_000 })
    }
    // The line taken when the pipeline failed says so in red.
    const [red, green, blue] = channels((await signOf(page, FAILED.id, 'when'))!.ink)
    expect(red).toBeGreaterThan(Math.max(green, blue) + 40)
    expect(errors).toEqual([])
  })
}
