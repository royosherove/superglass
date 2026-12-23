import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/**
 * A shape that is another shape from a later phase on: while that phase is shown the stage draws it so, as an
 * export of the phase does, and what a person changes there goes to the shape of the file. On the example
 * "Ticket to pull request in three phases" with classic shapes, in which a file says that "Review", a reviewer
 * of "Today", is a database from "Pilot" on; opened by File, Open diagram, in the view "Phases", in both
 * interfaces, with a real pointer and real keys. What the stage draws is read from the scene: the body of a
 * shape as the pointer meets it, and the line of a connector.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
/** The reviewer of "Today" and the database it is from "Pilot" on, as classic shapes: width and depth. */
const REVIEWER = { width: 64, depth: 72 }
const DATABASE = { width: 120, depth: 120 }

const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const text = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const toasts = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
/** The shape of the file: where it stands and how large the file says it is. */
const inFile = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { position, size } = window.__app.useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number }; size: { width: number; depth: number } }
    return { x: position.x, z: position.z, width: size.width, depth: size.depth }
  }, id)

interface Drawn {
  children: Array<{ isMesh?: boolean; visible: boolean; scale: { x: number; y: number; z: number }; geometry: { boundingBox: { min: Record<'x' | 'y' | 'z', number>; max: Record<'x' | 'y' | 'z', number> } | null; computeBoundingBox(): void } }>
  traverse(visit: (child: { text?: unknown; geometry?: { attributes?: { instanceStart?: { data: { array: Float32Array } } } } }) => void): void
}
/** The scene that the stage draws, as far as these cases read it. */
type Scene = { getObjectByName(name: string): Drawn | undefined }

/**
 * The body of a shape as the stage draws it, in the diagram's units: the solid that the pointer meets, which is
 * made from the outline and the size of the shape that is drawn. With the name that is drawn on it.
 */
const body = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`node:${nodeId}`)
    const solid = group?.children.find((child) => child.isMesh && !child.visible)
    if (!group || !solid) return null
    solid.geometry.computeBoundingBox()
    const { min, max } = solid.geometry.boundingBox!
    const names: string[] = []
    group.traverse((child) => {
      if (typeof child.text === 'string' && child.text !== '') names.push(child.text)
    })
    return { width: Math.round((max.x - min.x) * solid.scale.x), depth: Math.round((max.z - min.z) * solid.scale.z), height: Math.round((max.y - min.y) * solid.scale.y), name: names[0] ?? null }
  }, id)
const footprint = async (page: Page, id: string) => {
  const drawn = await body(page, id)
  return drawn && { width: drawn.width, depth: drawn.depth }
}

/** How far the line of a connector reaches as the stage draws it, from west to east and from north to south. */
const lineReach = (page: Page, id: string) =>
  page.evaluate((edgeId) => {
    const group = (window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`edge:${edgeId}`)
    const east: number[] = []
    const south: number[] = []
    group?.traverse((child) => {
      const held = child.geometry?.attributes?.instanceStart?.data.array
      for (let at = 0; held && at < held.length; at += 3) {
        east.push(held[at])
        south.push(held[at + 2])
      }
    })
    return east.length === 0 ? null : { west: Math.min(...east), east: Math.max(...east), north: Math.min(...south), south: Math.max(...south) }
  }, id)

/** Where a place of the open diagram is on the page. */
const onPage = (page: Page, x: number, z: number) =>
  page.evaluate(
    ([east, south]) => {
      const { bridge } = window.__app
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(east, 0, south).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    [x, z] as const,
  )

/** What an SVG says of a shape: the reach of its body, from the numbers of its first path. */
function bodyInSvg(svg: string, id: string): { width: number; depth: number } {
  const drawn = new RegExp(`data-id="${id}"[^>]*>\\s*<path d="([^"]*)"`).exec(svg)?.[1] ?? ''
  return reachOf(drawn, (reach) => ({ width: reach.east - reach.west, depth: reach.south - reach.north }))
}
/** What an SVG says of a connector: how far its line reaches. */
function lineInSvg(svg: string, id: string) {
  const drawn = new RegExp(`data-id="${id}"[^>]*>\\s*<path d="([^"]*)"`).exec(svg)?.[1] ?? ''
  return reachOf(drawn, (reach) => reach)
}
function reachOf<Answer>(path: string, answer: (reach: { west: number; east: number; north: number; south: number }) => Answer): Answer {
  const numbers = (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  const east = numbers.filter((_, at) => at % 2 === 0)
  const south = numbers.filter((_, at) => at % 2 === 1)
  return answer({ west: Math.min(...east), east: Math.max(...east), north: Math.min(...south), south: Math.max(...south) })
}

/**
 * The example with classic shapes, in which the file says that "Review" is a database from "Pilot" on, opened
 * by File, Open diagram. Answers the id of "Review" and the ids of its connectors.
 */
async function openTheFile(page: Page, query: string): Promise<{ errors: string[]; review: string; lines: string[] }> {
  const errors = await openApp(page, query)
  const file = await page.evaluate(() => {
    const store = window.__app.useDoc.getState() as unknown as { setShapeTheme(id: string): void }
    store.setShapeTheme('classic')
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as {
      id: string
      name: string
      phases: Array<{ id: string; name: string }>
      nodes: Record<string, { id: string; label: string; later?: unknown }>
      edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }>
    }
    const review = Object.values(doc.nodes).find((shape) => shape.label === 'Review')!
    review.later = [{ from: doc.phases.find((one) => one.name === 'Pilot')!.id, concept: 'database' }]
    const lines = Object.values(doc.edges).filter((line) => line.source.nodeId === review.id || line.target.nodeId === review.id)
    return { text: JSON.stringify({ ...doc, id: 'd_review_later', name: 'Review is a database later' }), review: review.id, lines: lines.map((line) => line.id) }
  })
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'review-later.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file.text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('Review is a database later')
  await expect(page.getByTestId('phase-bar')).toBeVisible()
  await viewAtRest(page)
  return { errors, review: file.review, lines: file.lines }
}

/** A press on a phase, and the stage at rest after it. */
async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

for (const [ui, shell] of INTERFACES) {
  for (const mode of ui === 'the classic UI' ? (['2d', '3d'] as const) : (['2d'] as const)) {
    test(`in ${ui}, in ${mode}, a shape that is another shape from a later phase on is drawn so while that phase is shown, and as it starts in the phases before`, async ({ page }) => {
      const { errors, review } = await openTheFile(page, `${EXAMPLE}&mode=${mode}${shell}`)
      const [before, shapes] = [await text(page), await nodeCount(page)]

      await show(page, 'Today')
      await expect.poll(() => footprint(page, review)).toEqual(REVIEWER)

      await show(page, 'Pilot')
      await expect.poll(() => footprint(page, review)).toEqual(DATABASE)
      expect((await body(page, review))!.name).toBe('Review')
      // It stands still: the same body a moment later.
      await viewAtRest(page)
      expect(await footprint(page, review)).toEqual(DATABASE)
      expect(await nodeCount(page)).toBe(shapes)

      await show(page, 'Today')
      await expect.poll(() => footprint(page, review)).toEqual(REVIEWER)
      await show(page, 'Pilot')
      await expect.poll(() => footprint(page, review)).toEqual(DATABASE)
      await page.getByTestId('phase-all').click()
      await expect.poll(() => footprint(page, review)).toEqual(REVIEWER)

      // Nothing was written: the file is what it was, and Undo has nothing to take back.
      expect(await text(page)).toBe(before)
      expect(await stepsOfUndo(page)).toBe(0)
      expect(errors).toEqual([])
    })
  }

  test(`in ${ui} the stage and the SVG of a phase agree on a shape that is another shape from that phase on, and on where its connectors end`, async ({ page }) => {
    const { errors, review, lines } = await openTheFile(page, `${EXAMPLE}&mode=2d${shell}`)
    await show(page, 'Pilot')
    await expect.poll(() => footprint(page, review)).toEqual(DATABASE)
    const svg = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())
    expect(bodyInSvg(svg, review)).toEqual(await footprint(page, review))
    // Each connector of "Review" that is there in "Pilot": the line reaches as far on the stage as in the SVG,
    // but for the little that each of the two cuts off a line under its arrowhead (the two outlines are 28 apart).
    const there = lines.filter((id) => svg.includes(`data-id="${id}"`))
    expect(there.length).toBeGreaterThan(0)
    for (const id of there) {
      const [onStage, exported] = [(await lineReach(page, id))!, lineInSvg(svg, id)]
      for (const side of ['west', 'east', 'north', 'south'] as const) expect(Math.abs(onStage[side] - exported[side]), `${id} ${side}`).toBeLessThan(3)
    }
    // And they end on the outline of the database, not on the reviewer's: its west and east sides are 60 from its middle.
    const middle = await inFile(page, review)
    const ends = (await Promise.all(there.map((id) => lineReach(page, id)))).flatMap((reach) => [reach!.west, reach!.east])
    expect(ends.some((x) => Math.abs(Math.abs(x - middle.x) - DATABASE.width / 2) < 1)).toBe(true)
    expect(ends.some((x) => Math.abs(Math.abs(x - middle.x) - REVIEWER.width / 2) < 12)).toBe(false)
    expect(errors).toEqual([])
  })

  test(`in ${ui} the frame stands on the shape that is drawn: its body moves the shape from that phase on, and a handle at its corner resizes it from that phase on`, async ({ page }) => {
    const { errors, review } = await openTheFile(page, `${EXAMPLE}&mode=2d${shell}`)
    await show(page, 'Pilot')
    await expect.poll(() => footprint(page, review)).toEqual(DATABASE)
    const start = await inFile(page, review)

    // A press on the grown body, outside where the reviewer stood and where its east dot would stand, picks the shape.
    const onBody = await onPage(page, start.x + 46, start.z)
    await page.mouse.click(onBody.x, onBody.y)
    await expect.poll(() => selected(page)).toEqual([review])

    // A handle stands at the corner of the grown body: pressed and dragged, it makes the database larger from
    // "Pilot" on and says nothing. The file keeps the size of the reviewer, and one step of Undo takes the pull back.
    const corner = await onPage(page, start.x + DATABASE.width / 2, start.z + DATABASE.depth / 2)
    await page.mouse.move(corner.x, corner.y)
    await page.mouse.down()
    await page.mouse.move(corner.x + 30, corner.y + 30, { steps: 4 })
    await page.mouse.up()
    await expect.poll(async () => (await footprint(page, review))!.width).toBeGreaterThan(DATABASE.width)
    expect((await toasts(page)).filter((said) => said.includes('earlier phase'))).toEqual([])
    expect(await inFile(page, review)).toEqual(start)
    expect(await stepsOfUndo(page)).toBe(1)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => footprint(page, review)).toEqual(DATABASE)
    expect(await stepsOfUndo(page)).toBe(0)

    // Dragged by its body it moves from "Pilot" on: the stage draws it further south, still as a database, and the file keeps its place.
    const drawnZ = () => page.evaluate((id) => (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { position: { z: number } } }).getObjectByName(`node:${id}`).position.z, review)
    const held = await onPage(page, start.x, start.z)
    await page.mouse.move(held.x, held.y)
    await page.mouse.down()
    await page.mouse.move(held.x + 40, held.y + 80, { steps: 4 })
    await page.mouse.up()
    await expect.poll(drawnZ).toBeGreaterThan(start.z)
    expect(await inFile(page, review)).toEqual(start)
    await expect.poll(() => footprint(page, review)).toEqual(DATABASE)
    // "Today" draws the reviewer where it was.
    await show(page, 'Today')
    await expect.poll(drawnZ).toBe(start.z)
    await expect.poll(() => footprint(page, review)).toEqual(REVIEWER)

    // One step of Undo takes the move back.
    await show(page, 'Pilot')
    expect(await stepsOfUndo(page)).toBe(1)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(drawnZ).toBe(start.z)
    expect(await stepsOfUndo(page)).toBe(0)
    expect(errors).toEqual([])
  })

  test(`in ${ui} a phase in which a shape is another shape counts it as changed in the line of the window, and the roadmap lists it under Changed`, async ({ page }) => {
    const { errors } = await openTheFile(page, `${EXAMPLE}&mode=2d${shell}`)
    const news = page.getByTestId('phase-bar').getByTestId('phase-news')
    /** The line of the window: its words, how far it scrolls and whether its last letters end past its box. */
    const newsRead = () =>
      news.evaluate((line) => {
        const words = document.createRange()
        words.selectNodeContents(line)
        return { says: line.textContent, scrolls: line.scrollWidth - line.clientWidth, cut: words.getBoundingClientRect().right > line.getBoundingClientRect().right }
      })
    const under = page.getByTestId('phases-dock')
    /** The list "Changed" of a phase under the table of the roadmap. */
    const changed = (name: string) => under.locator(`[data-roadmap="lists"][aria-label="${name}"] .roadmap__list`).filter({ has: page.getByRole('heading', { name: 'Changed', exact: true }) })
    /** The cell "Changed" of a phase's row of the table. */
    const cell = (name: string) => under.locator('[data-roadmap="row"]').filter({ has: page.getByRole('rowheader', { name, exact: true }) }).locator('td').nth(1)

    await show(page, 'Today')
    await expect(news).toHaveText('Today: 5 shapes and 4 connectors')

    await show(page, 'Pilot')
    await expect.poll(newsRead).toEqual({ says: expect.stringMatching(/^Pilot: \d+ new, 1 taken away, 1 changed$/), scrolls: 0, cut: false })
    // The simple interface keeps the panel under the drawing closed until a person asks for it.
    if (shell) await pressOrRun(page, 'factory.dock')
    await expect(under).toBeVisible()
    // The rows of the roadmap are worked out a moment after the drawing changes: the list and the cell are waited for.
    await expect(changed('Pilot').locator('li')).toHaveText(['Review: changed to Database'])
    await expect(cell('Pilot')).toHaveText('1 change')

    // "Scale" changes a number of its own and counts that alone: the database of "Pilot" is not counted again.
    await show(page, 'Scale')
    await expect(news).toHaveText(/, 1 changed$/)
    await expect(changed('Scale').locator('li')).toHaveCount(1)
    await expect(changed('Scale')).not.toContainText('changed to')
    await expect(cell('Scale')).toHaveText('1 change')

    // At the largest text the row of the line ends inside the window, and the line of the list lies inside its part.
    for (const size of ['115', '130', '150']) {
      await page.locator('.chrome-status__text-size button', { hasText: 'A+' }).click()
      await expect(page.locator('html')).toHaveAttribute('data-text-size', size)
    }
    await show(page, 'Pilot')
    await expect(news).toHaveText(/, 1 changed$/)
    const pastWindow = await page.getByTestId('phase-bar').evaluate((bar) => {
      const row = bar.querySelector('[data-testid="phase-news"]')!.parentElement!
      return Math.round(Math.max(...[...row.children].map((part) => part.getBoundingClientRect().right)) - bar.getBoundingClientRect().right)
    })
    expect(pastWindow).toBeLessThanOrEqual(0)
    await expect(changed('Pilot').locator('li')).toHaveText(['Review: changed to Database'])
    const fits = await changed('Pilot').evaluate((part) => {
      const words = document.createRange()
      words.selectNodeContents(part.querySelector('li')!)
      const [line, room] = [words.getBoundingClientRect(), part.getBoundingClientRect()]
      return { inside: line.left >= room.left - 1 && line.right <= room.right + 1, scrolls: part.scrollWidth - part.clientWidth }
    })
    expect(fits).toEqual({ inside: true, scrolls: 0 })
    expect(errors).toEqual([])
  })
}
