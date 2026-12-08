import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/**
 * A card for every connector: hovering over a line shows what the line is and the items it connects, as
 * hovering over a shape on the board does: in AI factory a pointer that rests on a
 * connector gets the card a shape gets, with what the connector is and the two shapes it joins, each a tile to
 * press. On "Ticket to merged pull request", by a real pointer and real keys, at the size a presenter's window
 * has.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ticket-to-pull-request&mode=2d'
const FAILED = 'e_ci_to_agent'
const PLAIN = 'e_new_ticket_to_agent'
const POSTS = 'e_agent_to_conversation'

interface Point {
  x: number
  y: number
}

/** Points along a connector as it is drawn, on the page: the middle of each piece first, then its thirds. */
const alongConnector = (page: Page, id: string) =>
  page.evaluate((edgeId) => {
    const root = window.__arch3d.bridge.root!
    const stage = root.gl.domElement.getBoundingClientRect()
    const points: { x: number; y: number }[] = []
    root.scene.traverse((line: { name: string; traverse: (each: (part: any) => void) => void }) => {
      if (line.name !== `edge:${edgeId}`) return
      line.traverse((part) => {
        const from = part.geometry?.attributes?.instanceStart
        const to = part.geometry?.attributes?.instanceEnd
        if (!from || !to) return
        for (const share of [0.5, 0.3, 0.7])
          for (let at = 0; at < from.count; at++) {
            const point = root.camera.position.clone().set(from.getX(at) + (to.getX(at) - from.getX(at)) * share, from.getY(at) + (to.getY(at) - from.getY(at)) * share, from.getZ(at) + (to.getZ(at) - from.getZ(at)) * share)
            point.applyMatrix4(part.matrixWorld).project(root.camera)
            points.push({ x: stage.left + ((point.x + 1) / 2) * stage.width, y: stage.top + ((1 - point.y) / 2) * stage.height })
          }
      })
    })
    return points.filter((point) => point.x > stage.left + 8 && point.x < stage.right - 8 && point.y > stage.top + 8 && point.y < stage.bottom - 8)
  }, id)

const pointedAt = (page: Page) =>
  page.evaluate(() => {
    const { hoveredNodeId, hoveredEdgeId } = window.__arch3d.useUI.getState()
    return { shape: hoveredNodeId as string | null, connector: hoveredEdgeId as string | null }
  })

/** A corner of the stage where nothing is drawn: the hand sets out from there. */
const aside = async (page: Page): Promise<Point> => {
  const stage = await page.evaluate(() => {
    const { left, bottom } = window.__arch3d.bridge.root!.gl.domElement.getBoundingClientRect()
    return { left, bottom }
  })
  return { x: stage.left + 20, y: stage.bottom - 30 }
}

/** The hand brings the pointer onto a connector in small moves and leaves it still; answers where it rests. */
async function restOn(page: Page, id: string): Promise<Point> {
  let at = await aside(page)
  await page.mouse.move(at.x, at.y)
  for (const to of await alongConnector(page, id)) {
    await page.mouse.move(to.x, to.y, { steps: 6 })
    at = to
    await page.waitForTimeout(80)
    const on = await pointedAt(page)
    if (on.connector === id && on.shape === null) return at
  }
  throw new Error(`The pointer found no place on the connector ${id}`)
}

const card = (page: Page) => page.locator('.whatis')
const openCard = (page: Page) => page.locator('.whatis-open__card')
const end = (page: Page, within: string, name: string) => page.locator(`${within} .line-ends button.neighbours__tile`).filter({ has: page.locator('.neighbours__name', { hasText: new RegExp(`^${name}$`) }) })
const lineOf = (page: Page, about: string) => card(page).locator(`.line-says > [data-line='${about}']`)
const selected = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__arch3d.useDoc.getState()
    const { selection } = window.__arch3d.useUI.getState()
    return { shapes: selection.nodeIds.map((id: string) => String(doc.nodes[id]?.label)), connectors: selection.edgeIds as string[] }
  })
const selectedIds = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds as string[])
/** What the card must leave as it was: the drawing itself, the length of Undo's list and the keeping mark. */
const written = (page: Page) =>
  page.evaluate(() => {
    const { doc, past, dirty } = window.__arch3d.useDoc.getState()
    return { drawing: JSON.stringify(doc), undoSteps: past.length as number, changed: dirty as boolean }
  })
/** The list of commands is opened by its key, a row is found by what a person types, and Enter runs it. */
async function runByName(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await page.keyboard.press('Enter')
}

test('T1: rest on “failed”: a card says what the connector is and shows the two shapes it joins; a press on one goes there, and its card stands where the connector’s stood', async ({ page }) => {
  await openApp(page, SAMPLE)

  const rested = await restOn(page, FAILED)
  await expect(card(page)).toBeVisible()
  const stood = (await card(page).boundingBox())!

  expect(Math.round(stood.width)).toBe(324)
  await expect(card(page).locator('.whatis__name')).toHaveText('failed')
  await expect(lineOf(page, 'is')).toHaveText('A hand-off: the work travels on to Coding agent.')
  await expect(card(page).locator('.line-ends .neighbours__name')).toHaveText(['CI pipeline', 'Coding agent'])
  await expect(card(page).locator('.line-ends > .neighbours__stroke')).toHaveCount(1)
  // The two ends are the card's last part, in one row.
  expect(await card(page).evaluate((shown) => shown.lastElementChild?.className)).toBe('line-ends')
  const tiles = await card(page).locator('.line-ends > .neighbours__tile').evaluateAll((both) => both.map((tile) => Math.round(tile.getBoundingClientRect().top)))
  expect(tiles[0]).toBe(tiles[1])

  // Onto the card: it stays.
  const tile = (await end(page, '.whatis', 'Coding agent').boundingBox())!
  await page.mouse.move(rested.x + (tile.x + tile.width / 2 - rested.x) / 2, rested.y + (tile.y + tile.height / 2 - rested.y) / 2, { steps: 5 })
  await page.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2, { steps: 5 })
  await page.waitForTimeout(500)
  await expect(card(page)).toBeVisible()

  await page.mouse.click(tile.x + tile.width / 2, tile.y + tile.height / 2)

  await expect(openCard(page).locator('.neighbours__self-name')).toHaveText('Coding agent')
  expect((await selected(page)).shapes).toEqual(['Coding agent'])
  // Its card stands where the connector's stood; where it would lie on the shape gone to there (it is the higher card), it stands at the shape, clear of it: the map's own rule.
  const arrived = (await openCard(page).boundingBox())!
  const shape = await shapeOnPage(page, (await selectedIds(page))[0])
  const atTheCorner = Math.round(arrived.x) === Math.round(stood.x) && Math.round(arrived.y) === Math.round(stood.y)
  const liesOnItsShape = shape.x > arrived.x && shape.x < arrived.x + arrived.width && shape.y > arrived.y && shape.y < arrived.y + arrived.height
  expect(liesOnItsShape, 'the card of arrival lies on the shape gone to').toBe(false)
  expect(atTheCorner || Math.abs(arrived.y - shape.y) < 120, `the card of arrival stands at ${Math.round(arrived.x)},${Math.round(arrived.y)}: neither at the pressed card's corner (${Math.round(stood.x)},${Math.round(stood.y)}) nor at its shape (${Math.round(shape.x)},${Math.round(shape.y)})`).toBe(true)
  // The keyboard is in it, and no way leads back to the connector.
  expect(await page.evaluate(() => document.querySelector('.whatis-open__card')?.contains(document.activeElement) ?? false)).toBe(true)
  await expect(openCard(page).locator('button.neighbours__back')).toHaveCount(0)
  // Enter goes on, as after any press on a tile of the small map.
  await page.keyboard.press('Enter')
  await expect(openCard(page).locator('.neighbours__self-name')).not.toHaveText('Coding agent')
})

test('T1, when it is taken: “failed” says “Taken when CI pipeline ends as failed.” under what it is', async ({ page }) => {
  await openApp(page, SAMPLE)

  await restOn(page, FAILED)

  await expect(lineOf(page, 'taken')).toHaveText('Taken when CI pipeline ends as failed.')
  expect(await card(page).locator('.line-says > *').evaluateAll((lines) => lines.map((line) => (line as HTMLElement).dataset.line))).toEqual(['is', 'taken'])
})

test('T2: a connector with no text is headed by its two shapes; a call between two layers says “×2” and each tile wears its layer’s name', async ({ page }) => {
  await openApp(page, SAMPLE)

  await restOn(page, PLAIN)
  await expect(card(page).locator('.whatis__name')).toHaveText('New ticket to Coding agent')
  await expect(lineOf(page, 'taken')).toHaveCount(0)

  const away = await aside(page)
  await page.mouse.move(away.x, away.y, { steps: 4 })
  await expect(card(page)).toHaveCount(0)
  await restOn(page, POSTS)
  await expect(card(page).locator('.whatis__name')).toHaveText('posts')
  await expect(lineOf(page, 'is')).toHaveText('A call: Coding agent asks Conversation and waits for the answer. The work stays at Coding agent.')
  await expect(lineOf(page, 'tags')).toHaveText('×2')
  await expect(card(page).locator('.line-ends .neighbours__says')).toHaveText(['The line', 'People and conversation'])
  await expect(end(page, '.whatis', 'Conversation')).toHaveAttribute('aria-label', 'Conversation, on the layer “People and conversation”. Go to it.')
})

test('T3: by keys, with the connector selected: “what is” opens its card with the keyboard on the shape it arrives at; Enter goes there; Tab walks, Escape closes', async ({ page }) => {
  await openApp(page, SAMPLE)
  const on = await restOn(page, FAILED)
  await page.mouse.click(on.x, on.y)
  expect((await selected(page)).connectors).toEqual([FAILED])

  await runByName(page, 'what is')

  await expect(openCard(page).locator('.whatis__name')).toHaveText('failed')
  await expect(openCard(page).locator('.line-says > [data-line="is"]')).toHaveText('A hand-off: the work travels on to Coding agent.')
  await expect(end(page, '.whatis-open__card', 'Coding agent')).toBeFocused()

  await page.keyboard.press('Shift+Tab')
  await expect(end(page, '.whatis-open__card', 'CI pipeline')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(openCard(page).locator('button.whatis__edit')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(openCard(page)).toHaveCount(0)

  await runByName(page, 'what is')
  await expect(end(page, '.whatis-open__card', 'Coding agent')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(openCard(page).locator('.neighbours__self-name')).toHaveText('Coding agent')
  expect((await selected(page)).shapes).toEqual(['Coding agent'])
})

test('T3b: by keys alone: Tab to “New ticket”, its connector selected by its command, “what is”: the card of “New ticket to Coding agent”; Enter is at Coding agent', async ({ page }) => {
  await openApp(page, SAMPLE)
  await page.locator('canvas').first().focus()
  for (let pressed = 0; pressed < 20 && (await selected(page)).shapes[0] !== 'New ticket'; pressed++) await page.keyboard.press('Tab')
  expect((await selected(page)).shapes).toEqual(['New ticket'])

  await runByName(page, 'Select the connectors of the selected shapes')
  expect((await selected(page)).connectors).toEqual([PLAIN])
  await runByName(page, 'what is')

  await expect(openCard(page).locator('.whatis__name')).toHaveText('New ticket to Coding agent')
  await page.keyboard.press('Enter')
  await expect(openCard(page).locator('.neighbours__self-name')).toHaveText('Coding agent')
})

test('T4: a hand that passes or works gets no card: none on a crossing of the drawing, none with the Connector tool in hand', async ({ page }) => {
  await openApp(page, SAMPLE)
  const from = await aside(page)
  await page.mouse.move(from.x, from.y)
  await page.evaluate(() => {
    const seen = { cards: 0 }
    new MutationObserver((changes) => {
      for (const change of changes) for (const added of change.addedNodes) if (added instanceof HTMLElement && (added.matches('.whatis') || added.querySelector('.whatis'))) seen.cards++
    }).observe(document.body, { childList: true, subtree: true })
    ;(window as unknown as { cardsSeen: { cards: number } }).cardsSeen = seen
  })
  const stage = await page.evaluate(() => {
    const { left, top, right, bottom } = window.__arch3d.bridge.root!.gl.domElement.getBoundingClientRect()
    return { left, top, right, bottom }
  })

  // Across the drawing and back, as a hand goes: about a second each way, over a dozen connectors.
  for (const [x, y] of [
    [stage.right - 330, stage.top + 60],
    [stage.left + 20, stage.bottom - 30],
  ]) {
    await page.mouse.move(x, y, { steps: 60 })
  }
  expect(await page.evaluate(() => (window as unknown as { cardsSeen: { cards: number } }).cardsSeen.cards)).toBe(0)

  await page.keyboard.press('c')
  const on = (await alongConnector(page, FAILED))[0]
  await page.mouse.move(on.x, on.y, { steps: 6 })
  await page.waitForTimeout(900)
  await expect(card(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('T4: a piece of a connector is pulled where the cursor offers it, as before: no card comes while it is pulled, and the piece moves', async ({ page }) => {
  await openApp(page, SAMPLE)
  const cursor = () => page.evaluate(() => getComputedStyle(window.__arch3d.bridge.root!.gl.domElement).cursor)
  const bends = () => page.evaluate((id) => JSON.stringify(window.__arch3d.useDoc.getState().doc.edges[id].waypoints ?? []), FAILED)
  const before = await bends()
  // A place on "failed" where the cursor offers to pull the piece under it: an arrow with two heads.
  let at: Point | null = null
  const from = await aside(page)
  await page.mouse.move(from.x, from.y)
  for (const to of await alongConnector(page, FAILED)) {
    await page.mouse.move(to.x, to.y, { steps: 6 })
    await page.waitForTimeout(80)
    if ((await pointedAt(page)).connector === FAILED && /^(ns|ew)-resize$/.test(await cursor())) {
      at = to
      break
    }
  }
  expect(at, 'no piece of “failed” offered to be pulled').not.toBeNull()
  const across = (await cursor()) === 'ns-resize' ? { x: 0, y: -24 } : { x: 24, y: 0 }

  await page.mouse.down()
  await page.mouse.move(at!.x + across.x, at!.y + across.y, { steps: 4 })
  await page.waitForTimeout(700)
  await expect(card(page)).toHaveCount(0)
  await page.mouse.up()

  expect(await bends()).not.toBe(before)
})

test('T5: in Basic a pointer at rest on a connector gets nothing, as before', async ({ page }) => {
  await openApp(page, `${SAMPLE}&app=basic`)

  await restOn(page, FAILED)
  await page.waitForTimeout(900)

  await expect(card(page)).toHaveCount(0)
})

test('at an end that names a shape inside, the card’s tile says where it goes in, and the stage’s own tooltip does not stand beside the card; in Basic, where no card comes, the tooltip stays', async ({ page }) => {
  for (const basic of [false, true]) {
    await openApp(page, basic ? `${SAMPLE}&app=basic` : SAMPLE)
    // No example has such an end: one is made in the drawing on the page. "Pull request to CI pipeline" goes in at "PR event", inside CI pipeline.
    const made = await page.evaluate(() => {
      const { useDoc } = window.__arch3d
      const { doc } = useDoc.getState()
      const shapes = Object.values(doc.nodes) as Array<{ id: string; label: string }>
      const ci = shapes.find((shape) => shape.label === 'CI pipeline')!
      const like = shapes.find((shape) => shape.label === 'Pull request')!
      const edge = (Object.values(doc.edges) as Array<{ id: string; target: { nodeId: string } }>).find((one) => one.target.nodeId === ci.id)!
      const layer = { id: 'l_in', name: 'Layer 1', visible: true, locked: false, color: '#888888' }
      const inside = { id: 'g_in', name: 'Inside CI', layers: [layer], groundLayerId: 'l_in', nodes: { n_event: { ...like, id: 'n_event', label: 'PR event', layerId: 'l_in' } }, edges: {}, views: [] }
      useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, [ci.id]: { ...ci, explodesTo: 'g_in' } }, diagrams: { ...doc.diagrams, g_in: inside }, edges: { ...doc.edges, [edge.id]: { ...edge, target: { ...edge.target, inside: 'n_event' } } } } })
      return { connector: edge.id, shape: ci.id }
    })
    // The last pixels of that end: the place of the connector nearest to the middle of CI pipeline, and a few pixels on toward it.
    const middle = await shapeOnPage(page, made.shape)
    const far = (point: Point): number => Math.hypot(point.x - middle.x, point.y - middle.y)
    const [nearest, next] = (await alongConnector(page, made.connector)).sort((a, b) => far(a) - far(b))
    const step = Math.hypot(nearest.x - next.x, nearest.y - next.y)
    const at = { x: nearest.x + ((nearest.x - next.x) / step) * 4, y: nearest.y + ((nearest.y - next.y) / step) * 4 }
    const from = await aside(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.move(at.x, at.y, { steps: 12 })
    await page.mouse.move(at.x - 1, at.y, { steps: 2 })
    await page.mouse.move(at.x, at.y, { steps: 2 })
    expect((await pointedAt(page)).connector).toBe(made.connector)
    const title = () => page.evaluate(() => window.__arch3d.bridge.root!.gl.domElement.title)

    if (basic) {
      await page.waitForTimeout(900)
      await expect(card(page)).toHaveCount(0)
      expect(await title()).toBe('Goes in at PR event, inside CI pipeline.')
    } else {
      await expect(card(page).locator('.line-ends .neighbours__says')).toHaveText(['Goes in at PR event'])
      expect(await title()).toBe('')
    }
  }
})

test('nothing is saved and nothing is edited: twenty rests and ten presses on ends leave the drawing, Undo’s list and the keeping mark as they were', async ({ page }) => {
  test.setTimeout(150_000)
  await openApp(page, SAMPLE)
  const before = await written(page)
  const away = await aside(page)
  const lines = [FAILED, PLAIN, POSTS, 'e_ci_to_reviewer_agent']

  for (let rest = 0; rest < 20; rest++) {
    await restOn(page, lines[rest % lines.length])
    await expect(card(page)).toBeVisible()
    if (rest % 2 === 0) {
      // A press on an end, the first and the second by turns; Escape closes the shape's card.
      await card(page).locator('.line-ends button.neighbours__tile').nth((rest / 2) % 2).click()
      await expect(openCard(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(openCard(page)).toHaveCount(0)
    }
    await page.mouse.move(away.x, away.y, { steps: 4 })
    await expect(card(page)).toHaveCount(0)
  }

  expect(await written(page)).toEqual(before)
})

/** A place within three pixels of `from` where the scene says the pointer is on the connector `id` and on no shape. */
async function besideOn(page: Page, from: Point, id: string): Promise<Point> {
  for (const far of [2, 3])
    for (const [dx, dy] of [[far, 0], [-far, 0], [0, far], [0, -far]]) {
      const to = { x: from.x + dx, y: from.y + dy }
      await page.mouse.move(to.x, to.y)
      await page.waitForTimeout(80)
      const on = await pointedAt(page)
      if (on.connector === id && on.shape === null) return to
    }
  throw new Error(`No place within three pixels of ${from.x}, ${from.y} is on the connector ${id}`)
}

test('two connectors that share a lane: from a rest on “Reviewer agent to Reviewer”, with its card standing, two pixels on to “changed”: the card “changed” comes within two seconds', async ({ page }) => {
  await openApp(page, SAMPLE)
  const NEIGHBOUR = 'e_reviewer_agent_to_reviewer'
  const CHANGED = 'e_reviewer_agent_to_agent'
  // Where the two run side by side: a place on “changed”, and one on its neighbour no more than three pixels from it.
  const onChanged = await restOn(page, CHANGED)
  const onNeighbour = await besideOn(page, onChanged, NEIGHBOUR)
  const from = await aside(page)
  await page.mouse.move(from.x, from.y, { steps: 4 })
  await expect(card(page)).toHaveCount(0)

  await page.mouse.move(onNeighbour.x, onNeighbour.y, { steps: 6 })
  await expect(card(page).locator('.whatis__name')).toHaveText('Reviewer agent to Reviewer')
  // The neighbour’s card is kept for its grace (no other item’s card comes meanwhile), and only then the rest for the new card begins.
  await page.mouse.move(onChanged.x, onChanged.y)

  await expect(card(page).locator('.whatis__name')).toHaveText('changed', { timeout: 2000 })
  await expect(end(page, '.whatis', 'Reviewer agent')).toBeVisible()
  await expect(end(page, '.whatis', 'Coding agent')).toBeVisible()
})
