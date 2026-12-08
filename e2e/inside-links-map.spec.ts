import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * Hovering over an item of a diagram inside a shape, where the item has links to items outside, shows those
 * outside items in the card's small map, and a click on one of them goes to it.
 *
 * Inside a shape, the small map on the card of a shape shows each shape OUTSIDE the diagram that leads to it,
 * or that it leads to, as a tile under "From outside" or "To outside": marked as outside (the word first in its
 * small line, an arrow after its name, a double outer edge), never as a shape of this diagram. A press leaves
 * the diagram and stands at that shape, with nothing written; one "Go back" (Ctrl+[, Cmd+[ on a Mac) returns to
 * the shape whose card was pressed. Here a person does it with a real pointer and real keys inside "CI
 * pipeline" of the example "AI software factory", in the flat view, in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const poseNow = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__arch3d.bridge.camera!.getPose()))

/** The id of a shape of the open diagram, by its name on one line. */
const idOf = (page: Page, name: string): Promise<string> =>
  page.evaluate((label) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n').join(' ') === label)!.id, name)

/** Which diagram inside is open (null at the top one), and the names of the shapes that are selected. */
const stands = (page: Page): Promise<{ open: string | null; selected: string[] }> =>
  page.evaluate(() => {
    const { doc } = window.__arch3d.useDoc.getState()
    return { open: doc.openDiagramId ?? null, selected: window.__arch3d.useUI.getState().selection.nodeIds.map((id: string) => doc.nodes[id]?.label.split('\n').join(' ') ?? id) }
  })

/** The drawing as text, whichever diagram is open, and how many steps Undo has. */
const written = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { doc, past } = window.__arch3d.useDoc.getState()
    interface Content {
      nodes: unknown
      edges: unknown
    }
    const part = (content: Content) => ({ nodes: content.nodes, edges: content.edges })
    const by: Record<string, unknown> = {}
    for (const [id, diagram] of Object.entries((doc.diagrams ?? {}) as Record<string, Content>)) by[id] = part(diagram)
    for (const frame of doc.trail ?? []) by[frame.diagramId ?? 'top'] = part(frame)
    by[doc.openDiagramId ?? 'top'] = part(doc)
    return JSON.stringify([past.length, Object.keys(by).sort().map((id) => [id, by[id]])])
  })

/** The example with the diagram inside "CI pipeline" open, nothing selected, the view at rest. */
async function insideCi(page: Page, query = ''): Promise<void> {
  expect(await openApp(page, `sample=ai-software-factory&mode=2d${query}`)).toEqual([])
  const ci = await idOf(page, 'CI pipeline')
  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), ci)
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => !!window.__arch3d.useDoc.getState().doc.openDiagramId)
  await viewAtRest(page)
  await page.evaluate(() => window.__arch3d.useUI.getState().clearSelection())
  await viewAtRest(page)
}

/** The card that came to the pointer, by its map; the card that is open has a class of its own. */
const card = (page: Page): Locator => page.locator('.neighbours:not([data-open])')
const outsideTile = (map: Locator, name: string): Locator => map.locator('[data-outside]').filter({ has: map.page().locator('.neighbours__name', { hasText: new RegExp(`^${name}$`) }) })
/** The rows of one side as a person reads them down: a neighbour's name, the line that counts the shapes outside, a shape outside (slim where it is). */
async function rowsOf(map: Locator, side: 'in' | 'out'): Promise<string[]> {
  // The rows are read at once, as they stand: the map itself is waited for first.
  await expect(map).toBeVisible()
  return map.locator(`.neighbours__tiles[data-side='${side}'] > li`).evaluateAll((rows) =>
    rows.map((row) => {
      const outside = row.querySelector('[data-outside]')
      if (outside) return `${outside.hasAttribute('data-slim') ? 'slim' : 'outside'}: ${outside.querySelector('.neighbours__name')?.textContent}`
      return row.querySelector('.neighbours__name, .neighbours__subhead, .neighbours__more')?.textContent ?? ''
    }),
  )
}

/** How high the part of a tile is that the map's one line lies over, in pixels: the line must never hide the tile it speaks of. */
const underTheLine = (tile: Locator): Promise<number> =>
  tile.evaluate((part) => {
    const line = part.closest('.neighbours')!.querySelector('.peek-says__line')!.getBoundingClientRect()
    const box = part.getBoundingClientRect()
    return Math.max(0, Math.min(box.bottom, line.bottom) - Math.max(box.top, line.top))
  })

/** The pointer comes to rest on a shape of the open diagram, and its card with the map stands. */
async function restOn(page: Page, name: string): Promise<void> {
  const at = await shapeOnPage(page, await idOf(page, name))
  await page.mouse.move(at.x - 60, at.y - 46)
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await expect(card(page)).toBeVisible()
  // A card opens with a scale: its parts are where a pointer finds them once it stands still.
  let was = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await card(page).boundingBox())
      const still = now === was
      was = now
      return still
    })
    .toBe(true)
}

/** The pointer goes onto a part of the card and stays there. */
async function pointAt(page: Page, part: Locator): Promise<void> {
  const box = (await part.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
}

/** The person stands outside, at a shape of the top diagram, selected alone. */
async function standsOutsideAt(page: Page, name: string): Promise<void> {
  await expect.poll(() => stands(page)).toEqual({ open: null, selected: [name] })
  await viewAtRest(page)
}

/** One "Go back" returns inside, to the shape whose card was pressed. */
async function goesBackInsideTo(page: Page, name: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+BracketLeft')
  await expect.poll(() => stands(page)).toEqual({ open: 'g_inside_ci', selected: [name] })
  await viewAtRest(page)
}

/**
 * In the page: the state a person's drags leave. `outside` shapes of the diagram above lead in at "PR event"
 * (each by a connector whose end at the door says it), and `inside` shapes of the open diagram lead to it.
 */
const leadToPrEvent = (page: Page, inside: number, outside: number): Promise<void> =>
  page.evaluate(
    ([within, above]) => {
      interface End {
        nodeId: string
        inside?: string
      }
      interface Edge {
        id: string
        label: string
        source: End
        target: End
      }
      interface Shape {
        id: string
        kind: string
        label: string
      }
      const { useDoc } = window.__arch3d
      const doc = useDoc.getState().doc
      const drawn = (shape: Shape): boolean => !['zone', 'text', 'note', 'image'].includes(shape.kind)
      const shapes = Object.values(doc.nodes) as Shape[]
      const pr = shapes.find((shape) => shape.label.split('\n')[0] === 'PR event')!
      const frame = doc.trail![doc.trail!.length - 1]
      const into = (Object.values(frame.edges) as Edge[]).find((edge) => edge.target.nodeId === frame.viaNodeId)!
      const ways: Record<string, Edge> = { [into.id]: { ...into, target: { ...into.target, inside: pr.id } } }
      const others = (Object.values(frame.nodes) as Shape[]).filter((shape) => shape.id !== frame.viaNodeId && shape.id !== into.source.nodeId && drawn(shape)).slice(0, above - 1)
      others.forEach((shape, at) => (ways[`way_${at}`] = { ...into, id: `way_${at}`, source: { ...into.source, nodeId: shape.id }, target: { ...into.target, inside: pr.id } }))
      const edges = Object.values(doc.edges) as Edge[]
      const leads: Record<string, Edge> = {}
      const neighbours = shapes.filter((shape) => shape.id !== pr.id && drawn(shape) && !edges.some((edge) => edge.source.nodeId === pr.id && edge.target.nodeId === shape.id)).slice(0, within)
      neighbours.forEach((shape, at) => (leads[`lead_${at}`] = { ...edges[0], id: `lead_${at}`, label: '', source: { ...edges[0].source, nodeId: shape.id }, target: { ...edges[0].target, nodeId: pr.id } }))
      useDoc.setState({ doc: { ...doc, edges: { ...doc.edges, ...leads }, trail: [...doc.trail!.slice(0, -1), { ...frame, edges: { ...frame.edges, ...ways } }] } as typeof doc })
    },
    [inside, outside],
  )

test('the card of a shape inside shows the shape outside that leads to it as a tile, marked as outside', async ({ page }) => {
  await insideCi(page)
  await restOn(page, 'PR event')
  const map = card(page)
  const tile = outsideTile(map, 'Source control')

  await expect(map.locator('.neighbours__head')).toHaveText(['From outside · 1', 'Goes out · 3'])
  expect(await rowsOf(map, 'in')).toEqual(['outside: Source control'])
  expect(await rowsOf(map, 'out')).toEqual(['Lint', 'Build', 'Security scan'])
  await expect(tile).toHaveAttribute('aria-label', 'Source control, outside this diagram, in “AI software factory”. Leave and go to it.')
  await expect(tile.locator('.neighbours__says')).toHaveText(/^outside/)
  await expect(tile.locator('.neighbours__name + svg')).toBeVisible()
  // A double line on its outer edge, the left one for what comes in; never dashed, which means "not shown".
  await expect(tile).toHaveCSS('border-left-style', 'double')
  for (const edge of ['top', 'right', 'bottom']) await expect(tile).toHaveCSS(`border-${edge}-style`, 'solid')
  expect(await tile.evaluate((button) => [button.tagName, button.hasAttribute('data-shape')])).toEqual(['BUTTON', false])
  // The line of words that stood there is gone, and the card is no higher than a card may be.
  await expect(page.locator('.neighbours__outside')).toHaveCount(0)
  expect((await map.locator('..').boundingBox())!.height).toBeLessThanOrEqual(368)
})

test('pointing at the tile moves nothing on the stage, keeps the card, and the map says what a click does', async ({ page }) => {
  await insideCi(page)
  await restOn(page, 'PR event')
  const pose = await poseNow(page)

  await pointAt(page, outsideTile(card(page), 'Source control'))
  await page.waitForTimeout(2000)

  await expect(card(page)).toBeVisible()
  // The map's line says it: a tooltip of the kit would say the same a second time, over the tiles beside.
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(card(page).locator('.peek-says')).toHaveText('Outside this diagram. Click to go there.')
  expect(await underTheLine(outsideTile(card(page), 'Source control'))).toBe(0)
  expect(await poseNow(page)).toBe(pose)
  expect(await page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)).toEqual([])
  // Off the tile the map says it no longer.
  await pointAt(page, card(page).locator('.neighbours__self'))
  await expect(card(page).locator('.peek-says')).toHaveText('')
})

test('a press on the tile leaves the diagram for that shape, writes nothing, and ONE “Go back” returns to the shape whose card it was', async ({ page }) => {
  await insideCi(page)
  const before = await written(page)
  await restOn(page, 'PR event')

  await pointAt(page, outsideTile(card(page), 'Source control'))
  await page.mouse.down()
  await page.mouse.up()

  await standsOutsideAt(page, 'Source control')
  expect(await written(page)).toBe(before)
  await expect(page.locator('.neighbours')).toHaveCount(0)
  await goesBackInsideTo(page, 'PR event')
})

for (const gap of [150, 300]) {
  for (const motion of ['no-preference', 'reduce'] as const) {
    test(`a double press on the tile, ${gap} ms apart (motion: ${motion}): the second press reaches nothing, and ONE “Go back” returns inside`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion })
      await insideCi(page)
      const before = await written(page)
      await restOn(page, 'PR event')
      await pointAt(page, outsideTile(card(page), 'Source control'))
      // The second press is SENT `gap` ms after the first, whatever the page is busy with: a press that is
      // awaited comes back only when the page has heard it, and the swap of diagrams holds the page meanwhile.
      const first = page.mouse.down().then(() => page.mouse.up())
      const second = new Promise((resolve) => setTimeout(resolve, gap)).then(() => page.mouse.down()).then(() => page.mouse.up())
      await Promise.all([first, second])
      await standsOutsideAt(page, 'Source control')
      // Past the time of a double click: what a second press would have cleared or changed has happened by now.
      await page.waitForTimeout(600)
      expect(await stands(page)).toEqual({ open: null, selected: ['Source control'] })
      expect(await written(page)).toBe(before)
      await goesBackInsideTo(page, 'PR event')
    })
  }
}

test('a full side keeps every tile: the shape outside stands under them as a slim tile, in the two lines the words took', async ({ page }) => {
  await insideCi(page)
  // What a drag of the plate "to Unit tests" onto "PR event" writes: that end says the shape.
  await page.evaluate(() => {
    const { useDoc } = window.__arch3d
    const doc = useDoc.getState().doc
    const frame = doc.trail![doc.trail!.length - 1]
    const pr = (Object.values(doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === 'PR event')!
    const unit = (Object.values(frame.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === 'Unit tests')!
    const out = (Object.values(frame.edges) as Array<{ id: string; source: { nodeId: string }; target: { nodeId: string } }>).find((edge) => edge.source.nodeId === frame.viaNodeId && edge.target.nodeId === unit.id)!
    useDoc.setState({ doc: { ...doc, trail: [...doc.trail!.slice(0, -1), { ...frame, edges: { ...frame.edges, [out.id]: { ...out, source: { ...out.source, inside: pr.id } } } }] } as typeof doc })
  })
  await restOn(page, 'PR event')
  const map = card(page)
  const slim = outsideTile(map, 'Unit tests')

  expect(await rowsOf(map, 'out')).toEqual(['Lint', 'Build', 'Security scan', 'To outside · 1', 'slim: Unit tests'])
  await expect(slim).toHaveCSS('border-right-style', 'double')
  await expect(slim.locator('.neighbours__picture, .neighbours__says')).toHaveCount(0)
  // The line that counts them and the slim tile are one line of the card's letters each: 32 px, as the words were.
  const heights = await map.locator(".neighbours__tiles[data-side='out'] > li").evaluateAll((rows) => rows.slice(-2).map((row) => Math.round(row.getBoundingClientRect().height)))
  expect(heights).toEqual([16, 16])
  expect(await map.evaluate((box) => box.scrollHeight <= box.clientHeight + 1)).toBe(true)

  await pointAt(page, slim)
  // The slim tile is the map's last row, where the map's one line lies: the line stands clear of it.
  await expect(map.locator('.peek-says')).toHaveText('Outside this diagram. Click to go there.')
  expect(await underTheLine(slim)).toBe(0)
  await page.mouse.down()
  await page.mouse.up()
  await standsOutsideAt(page, 'Unit tests')
})

test('five shapes outside: the side’s free rows take three, the line that counts them opens the card whole, where every one is listed', async ({ page }) => {
  await insideCi(page)
  await leadToPrEvent(page, 0, 5)
  await restOn(page, 'PR event')
  const map = card(page)
  const line = map.locator('button.neighbours__subhead')

  await expect(line).toHaveText('From outside · 5')
  await expect(line).toHaveAttribute('aria-label', '5 shapes outside lead here. Show them all.')
  await expect(map.locator('[data-outside]')).toHaveCount(3)
  expect(await map.evaluate((box) => box.scrollHeight <= box.clientHeight + 1)).toBe(true)

  await line.click()

  const open = page.locator('.whatis-open__card .neighbours')
  await expect(open.locator('[data-outside]')).toHaveCount(5)
  await expect(open.locator('.neighbours__subhead')).toHaveText('From outside · 5')
})

test('beside two neighbours inside one shape outside has a tile; beside three it is slim, and no neighbour gives way', async ({ page }) => {
  await insideCi(page)
  await leadToPrEvent(page, 2, 5)
  await restOn(page, 'PR event')
  const two = await rowsOf(card(page), 'in')
  expect(two.slice(2)).toEqual(['From outside · 5', expect.stringMatching(/^outside: /)])
  expect(two).toHaveLength(4)

  await page.mouse.move(40, 420)
  await expect(page.locator('.neighbours')).toHaveCount(0)
  await leadToPrEvent(page, 3, 5)
  await restOn(page, 'PR event')
  const three = await rowsOf(card(page), 'in')
  expect(three.slice(3)).toEqual(['From outside · 5', expect.stringMatching(/^slim: /)])
  expect(three).toHaveLength(5)
  expect((await card(page).locator('..').boundingBox())!.height).toBeLessThanOrEqual(368)
})

/** The map of the card of a shape of the open diagram, opened whole by its command, as keys open it. */
async function openCardOf(page: Page, name: string): Promise<Locator> {
  const id = await idOf(page, name)
  await page.evaluate((shape) => window.__arch3d.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), id)
  await page.evaluate(() => window.__arch3d.runCommand('whatIs.open'))
  const open = page.locator('.whatis-open__card .neighbours')
  await expect(open).toBeVisible()
  return open
}

test('by keys in the open card: Tab reaches the tile of the shape outside after its side’s tiles, and Enter leaves for it', async ({ page }) => {
  await insideCi(page)
  // "Ready for review" is where work ends inside: the app ties the way out "to Unit tests" to it.
  const open = await openCardOf(page, 'Ready for review')
  await expect(open.locator('.neighbours__head')).toContainText(['To outside · 1'])

  // From the first tile of the map, Tab walks its neighbours' tiles and then stands on the shape outside.
  const tiles = open.locator('button[data-shape]')
  await expect(tiles.first()).toBeVisible()
  const count = await tiles.count()
  expect(count).toBeGreaterThan(0)
  await tiles.first().focus()
  const stops: string[] = []
  for (let press = 0; press < count; press++) {
    await page.keyboard.press('Tab')
    stops.push(await page.evaluate(() => (document.activeElement?.hasAttribute('data-outside') ? 'outside' : document.activeElement?.hasAttribute('data-shape') ? 'tile' : 'other')))
  }
  expect(stops).toEqual([...Array.from({ length: count - 1 }, () => 'tile'), 'outside'])

  await expect(open.locator('[data-outside]')).toBeFocused()
  await expect(open.locator('.peek-says')).toHaveText('Outside this diagram. Click to go there.')
  await page.keyboard.press('Enter')
  await standsOutsideAt(page, 'Unit tests')
  await goesBackInsideTo(page, 'Ready for review')
})

test('a card that keys open stands the keyboard on a neighbour of this diagram though the shape outside is its first stop: Enter hops and never leaves', async ({ page }) => {
  await insideCi(page)
  // "PR event" has no neighbour inside that comes in: the shape outside is the first button of its map.
  const open = await openCardOf(page, 'PR event')
  await expect(open.locator('button').first()).toHaveAttribute('data-outside', 'in')

  await expect(open.locator('button[data-shape]').first()).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(page.locator('.whatis-open__card .neighbours__self-name')).toHaveText('Lint')
  expect((await stands(page)).open).toBe('g_inside_ci')
})

test('in the open card the map’s line has a room of its own under the rows: with the keyboard on the shape outside it covers no tile', async ({ page }) => {
  await insideCi(page)
  const open = await openCardOf(page, 'PR event')

  await open.locator('button[data-outside]').focus()

  await expect(open.locator('.peek-says')).toHaveText('Outside this diagram. Click to go there.')
  for (const tile of await open.locator('.neighbours__tile').all()) expect(await underTheLine(tile)).toBe(0)
})

test('after a hop by Enter the keyboard is on a neighbour of this diagram, never on the shape outside', async ({ page }) => {
  await insideCi(page)
  const open = await openCardOf(page, 'Lint')
  // "Lint" has one neighbour that comes in, "PR event", whose card shows the shape outside first on its left side.
  await open.locator('button[data-shape]').first().focus()
  await page.keyboard.press('Enter')

  await expect(page.locator('.whatis-open__card .neighbours__self-name')).toHaveText('PR event')
  await expect(page.locator('.whatis-open__card [data-outside]')).toHaveCount(1)
  expect(await page.evaluate(() => [document.activeElement?.hasAttribute('data-outside'), document.activeElement?.hasAttribute('data-shape') || document.activeElement?.classList.contains('neighbours__back')])).toEqual([false, true])
  expect((await stands(page)).open).toBe('g_inside_ci')
})

test('in front of a room the tile is to read: no arrow, no press, and the map says only that the shape is outside', async ({ page }) => {
  await insideCi(page)
  await page.evaluate(() => window.__arch3d.runCommand('factory.present'))
  await page.waitForFunction(() => window.__arch3d.useUI.getState().presenting)
  await viewAtRest(page)
  await restOn(page, 'PR event')
  const tile = outsideTile(card(page), 'Source control')

  await expect(tile).toHaveAttribute('aria-disabled', 'true')
  await expect(tile).toHaveAttribute('aria-label', 'Source control, outside this diagram, in “AI software factory”.')
  await expect(tile.locator('.neighbours__name + svg')).toHaveCount(0)
  await pointAt(page, tile)
  await expect(card(page).locator('.peek-says')).toHaveText('Outside this diagram.')
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(700)
  expect((await stands(page)).open).toBe('g_inside_ci')
})

test('Basic has no map: resting on the shape brings no card', async ({ page }) => {
  await insideCi(page, '&app=basic')
  const at = await shapeOnPage(page, await idOf(page, 'PR event'))
  await page.mouse.move(at.x - 60, at.y - 46)
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.waitForTimeout(2500)

  await expect(page.locator('.neighbours, [data-outside]')).toHaveCount(0)
})
