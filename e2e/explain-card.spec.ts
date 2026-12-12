import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * The card of a shape that holds a diagram inside: hovering over such a shape shows a small preview of the
 * diagram inside it, and a click on the preview goes into that diagram.
 * On "AI software factory", where "CI pipeline" holds "Inside CI" (9 shapes), by a real pointer.
 */

const SAMPLE = 'sample=ai-software-factory&mode=2d'

/** The id of the shape with this name. */
const shapeNamed = (page: Page, name: string) =>
  page.evaluate((label) => {
    const shapes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    const node = shapes.find((shape) => shape.label === label)
    if (!node) throw new Error(`No shape named ${label}`)
    return node.id
  }, name)

/** Where the middle of the shape with this name is on the page. */
const middleOf = async (page: Page, name: string) => shapeOnPage(page, await shapeNamed(page, name))

/** The name of the diagram that is open on the stage; null at the top. */
const openDiagram = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    return doc.openDiagramId ? ((doc.diagrams?.[doc.openDiagramId]?.name as string | undefined) ?? null) : null
  })

const card = (page: Page) => page.locator('.whatis')
const row = (page: Page) => card(page).getByRole('button', { name: /^Open the diagram inside CI pipeline/ })

/** A shape whose middle lies under the plate of the card that is up, on no link and no button of it: its id, and where that middle is on the page. */
async function shapeUnderThePlate(page: Page): Promise<{ id: string; x: number; y: number } | null> {
  const ids = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; kind: string }>).filter((shape) => shape.kind !== 'zone').map((shape) => shape.id))
  for (const id of ids) {
    const at = await shapeOnPage(page, id)
    const onThePlate = await page.evaluate(({ x, y }) => {
      const on = document.elementFromPoint(x, y)
      return on !== null && on.closest('.whatis') !== null && on.closest('a[href], button') === null
    }, at)
    if (onThePlate) return { id, ...at }
  }
  return null
}

/** The hand brings the pointer to rest on "CI pipeline", and its card comes with the row for the diagram inside. */
async function restOnCiPipeline(page: Page): Promise<void> {
  const at = await middleOf(page, 'CI pipeline')
  await page.mouse.move(at.x - 60, at.y - 4)
  await page.mouse.move(at.x, at.y, { steps: 8 })
  await expect(row(page)).toBeVisible()
}

/**
 * The hand takes the pointer off the shape and its card, to a corner of the stage where nothing is drawn, and
 * rests there. Answers how long the card stayed, in milliseconds as the page counts them: from the moment the
 * scene said the pointer was on no shape until the card left the page.
 */
async function leaveAndSeeItGo(page: Page): Promise<number> {
  const corner = await page.evaluate(() => {
    const { left, bottom } = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { x: left + 20, y: bottom - 30 }
  })
  // The page listens before the hand moves: a listener nobody waited for may come after the hand's first move on
  // a busy machine, and then waits for ever for a leaving that has already happened.
  const heard = await page.evaluateHandle(() => ({
    stayed: new Promise<number>((resolve) => {
      let leftAt: number | null = null
      const stop = window.__app.useUI.subscribe((ui: { hoveredNodeId: string | null }) => {
        if (ui.hoveredNodeId === null) leftAt ??= performance.now()
      })
      const seen = new MutationObserver(() => {
        if (leftAt === null || document.querySelector('.whatis')) return
        seen.disconnect()
        stop()
        resolve(performance.now() - leftAt)
      })
      seen.observe(document.body, { childList: true, subtree: true })
    }),
  }))
  await page.mouse.move(corner.x, corner.y, { steps: 4 })
  return heard.evaluate((the) => the.stayed)
}

/** The hand takes the pointer from the shape onto the middle of the card's row, and rests there. */
async function walkOntoTheRow(page: Page): Promise<{ x: number; y: number }> {
  const box = await row(page).boundingBox()
  expect(box).not.toBeNull()
  const at = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
  await page.mouse.move(at.x, at.y, { steps: 12 })
  // Longer than the card waits for the pointer to cross to it.
  await page.waitForTimeout(700)
  return at
}

/** The shape the scene says the pointer is on, or the connector where it is on no shape; the card that is up; the page's clock. */
const underTheHand = (page: Page): Promise<{ shape: string | null; connector: string | null; card: string | null; at: number }> =>
  page.evaluate(() => {
    const ui = window.__app.useUI.getState()
    return {
      shape: ui.hoveredNodeId as string | null,
      connector: ui.hoveredNodeId === null ? (ui.hoveredEdgeId as string | null) : null,
      card: document.querySelector('.whatis')?.getAttribute('aria-label') ?? null,
      at: performance.now(),
    }
  })

/**
 * Where the hand finds the shape with this name in 3D. A shape stands on its layer there, above the ground its
 * place is reckoned on (`shapeOnPage`): the pointer goes straight up from that place until the scene says it is
 * on the shape, and a little further.
 */
async function foundIn3D(page: Page, name: string): Promise<{ x: number; y: number }> {
  const id = await shapeNamed(page, name)
  const ground = await shapeOnPage(page, id)
  for (let up = 0; up <= 200; up += 8) {
    await page.mouse.move(ground.x, ground.y - up)
    await page.waitForTimeout(60)
    if ((await underTheHand(page)).shape === id) return { x: ground.x, y: ground.y - up - 8 }
  }
  throw new Error(`The pointer did not find the shape "${name}" above its place on the ground.`)
}

test.describe('the card of a shape that holds a diagram inside', () => {
  test('shows a small picture of that diagram, stays while the pointer walks onto it, and a click goes inside', { tag: '@smoke' }, async ({ page }) => {
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    const errors = await openApp(page, SAMPLE)
    await restOnCiPipeline(page)

    // A picture of the page whose address holds the drawing: nothing of the diagram is markup of the page.
    const picture = row(page).locator('img')
    await expect(picture).toHaveAttribute('src', /^data:image\/svg\+xml/)
    await expect(picture).toHaveAttribute('alt', 'The diagram inside CI pipeline: Inside CI')
    await expect(row(page).locator('svg, path')).toHaveCount(0)
    await expect(row(page)).toContainText('Inside CI')
    await expect(row(page)).toContainText('9 shapes')
    await expect(row(page)).toContainText('Click to open')

    const onRow = await walkOntoTheRow(page)
    await expect(row(page)).toBeVisible()

    await page.mouse.click(onRow.x, onRow.y)
    await expect.poll(() => openDiagram(page)).toBe('Inside CI')
    await expect(card(page)).toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect.poll(() => openDiagram(page)).toBeNull()

    // The picture was drawn from the drawing itself: nothing was asked of anybody but the app's own origin.
    const origin = new URL(page.url()).origin
    expect(asked.filter((url) => new URL(url).origin !== origin)).toEqual([])
    expect(errors).toEqual([])
  })

  test('the row is the way in and the head of the card is not: a click on the head is the stage’s, so the card goes and no diagram is opened', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    await restOnCiPipeline(page)
    const head = await card(page).locator('.whatis__name').boundingBox()
    expect(head).not.toBeNull()
    const at = { x: head!.x + head!.width / 2, y: head!.y + head!.height / 2 }

    await page.mouse.move(at.x, at.y, { steps: 12 })
    await expect(card(page)).toBeVisible()
    await expect(card(page)).not.toHaveCSS('cursor', 'pointer')
    await page.mouse.click(at.x, at.y)

    await expect(card(page)).toHaveCount(0)
    expect(await openDiagram(page)).toBeNull()
    expect(errors).toEqual([])
  })

  test('a right click on the card opens the menu a right click on the stage opens at that point, and not the diagram', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    await restOnCiPipeline(page)
    const onRow = await walkOntoTheRow(page)
    const menu = page.getByRole('menu')

    await page.mouse.click(onRow.x, onRow.y, { button: 'right' })

    await expect(menu).toBeVisible()
    await expect(card(page)).toHaveCount(0)
    expect(await openDiagram(page)).toBeNull()
    const onTheCard = await menu.getAttribute('aria-label')

    // The same point of the bare stage: the menu and what it selected go, and the hand moves a little and back,
    // so that the scene knows where the pointer is.
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.mouse.move(onRow.x + 3, onRow.y + 2)
    await page.mouse.move(onRow.x, onRow.y)
    await page.mouse.click(onRow.x, onRow.y, { button: 'right' })

    await expect(menu).toBeVisible()
    expect(await menu.getAttribute('aria-label')).toBe(onTheCard)
    expect(errors).toEqual([])
  })

  test('stays until the pointer has been away from the shape and the card for a second, and for the two seconds a person chose in Settings', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    await restOnCiPipeline(page)
    // There at 800 ms and gone by 1,400 ms: the usual second, and what the page needs to take the card away.
    const usual = await leaveAndSeeItGo(page)
    expect(usual).toBeGreaterThanOrEqual(950)
    expect(usual).toBeLessThan(1400)

    // What Settings keeps for "2 seconds": a page reads it as it loads.
    await page.evaluate(() => window.localStorage.setItem('superglass.card', '{"staysFor":"two"}'))
    errors.push(...(await openApp(page, SAMPLE)))
    await restOnCiPipeline(page)
    const chosen = await leaveAndSeeItGo(page)
    expect(chosen).toBeGreaterThanOrEqual(1950)
    expect(chosen).toBeLessThan(2600)
    expect(errors).toEqual([])
  })

  test('in the 3D view the card beside the pointer shows no small picture of the diagram inside: its row says the name of that diagram and how to open it, and a click on the row goes inside', async ({ page }) => {
    const errors = await openApp(page, 'sample=ai-software-factory&mode=3d')
    await viewAtRest(page)
    const at = await foundIn3D(page, 'Orchestrator')
    await page.mouse.move(at.x - 60, at.y - 4)
    await page.mouse.move(at.x, at.y, { steps: 8 })
    const inside = card(page).getByRole('button', { name: /^Open the diagram inside Orchestrator/ })
    await expect(inside).toBeVisible()

    // The small map of the shape's neighbours, further down the card, draws its shapes as pictures of its own.
    await expect(inside.locator('img')).toHaveCount(0)
    await expect(card(page).locator('.whatis__picture')).toHaveCount(0)
    await expect(inside).toContainText('Inside an agent')
    await expect(inside).toContainText('Click to open')

    const box = (await inside.boundingBox())!
    const onRow = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await page.mouse.move(onRow.x, onRow.y, { steps: 12 })
    await expect(inside).toBeVisible()
    await page.mouse.click(onRow.x, onRow.y)
    await expect.poll(() => openDiagram(page)).toBe('Inside an agent')
    expect(errors).toEqual([])
  })
})

/**
 * A hand on its way to the card is not away from it, and does not rest on what it
 * crosses, nor on what lies under a pause on that way. On the large example, "Agent platform 2027", where the card of "Partner" stands about
 * a hundred pixels from its shape; and on "AI software factory", where a connector lies between "Coding agent"
 * and its card.
 */
test.describe('a slow hand on its way to a card that stands far from its shape', () => {
  /**
   * The hand brings the pointer to rest on the shape with this name (at `found`, where the shape is not where
   * `middleOf` reckons it: in 3D), and its card comes. Answers the way from
   * the shape's middle to a place just inside the card's nearest side, straight from the shape where the card
   * allows it.
   */
  async function restAndSeeTheWay(page: Page, name: string, found?: { x: number; y: number }): Promise<{ from: { x: number; y: number }; to: { x: number; y: number } }> {
    const from = found ?? (await middleOf(page, name))
    await page.mouse.move(from.x - 60, from.y - 4)
    await page.mouse.move(from.x, from.y, { steps: 8 })
    await expect(card(page)).toBeVisible()
    const box = (await card(page).boundingBox())!
    const to = { x: Math.min(Math.max(from.x, box.x + 20), box.x + box.width - 20), y: box.y > from.y ? box.y + 12 : box.y + box.height - 12 }
    // A case holds nothing on a card that stands beside its shape.
    expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeGreaterThan(60)
    return { from, to }
  }

  test('arrives: the card stands while the pointer walks to it for three seconds, with a pause of half a second on the way', async ({ page }) => {
    const errors = await openApp(page, 'sample=agent-platform-2027&mode=2d')
    await viewAtRest(page)
    const { from, to } = await restAndSeeTheWay(page, 'Partner')

    // The count of moves is what this case holds: thirty small moves, a tenth of a second apart, and a pause after the fifteenth.
    for (let move = 1; move <= 30; move++) {
      await page.mouse.move(from.x + ((to.x - from.x) * move) / 30, from.y + ((to.y - from.y) * move) / 30)
      await page.waitForTimeout(move === 15 ? 600 : 100)
    }

    // In the card, it stands for as long as the pointer rests there.
    await page.waitForTimeout(1500)
    await expect(card(page)).toBeVisible()
    expect(await card(page).evaluate((plate) => plate.matches(':hover'))).toBe(true)
    expect(errors).toEqual([])
  })

  test('arrives across a connector: the connector the pointer lies on for longer than a rest, on its slow way to the card, does not take the card’s place', async ({ page }) => {
    /** How long the pointer lies on an item before its card comes (`HOVER_DELAY` of the kit's tooltip), in milliseconds. */
    const REST_MS = 450
    const errors = await openApp(page, SAMPLE)
    await viewAtRest(page)
    const { from, to } = await restAndSeeTheWay(page, 'Coding agent')
    const itsCard = await card(page).getAttribute('aria-label')

    // The count of moves is what this case holds: 2 px a move, eighteen moves a second at the most.
    const moves = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2)
    const cardsSeen = new Set<string | null>()
    let onConnector: string | null = null
    let since = 0
    let longestOnOne = 0
    for (let move = 1; move <= moves; move++) {
      await page.mouse.move(from.x + ((to.x - from.x) * move) / moves, from.y + ((to.y - from.y) * move) / moves)
      await page.waitForTimeout(55)
      const seen = await underTheHand(page)
      cardsSeen.add(seen.card)
      if (seen.connector !== onConnector) {
        onConnector = seen.connector
        since = seen.at
      } else if (onConnector !== null) longestOnOne = Math.max(longestOnOne, seen.at - since)
    }

    // The case holds nothing where the way crosses no connector for longer than a rest.
    expect(longestOnOne).toBeGreaterThan(REST_MS)
    expect([...cardsSeen]).toEqual([itsCard])
    // In the card, it stands for as long as the pointer rests there.
    await page.waitForTimeout(1500)
    await expect(card(page)).toHaveAttribute('aria-label', 'What Coding agent is')
    expect(await card(page).evaluate((plate) => plate.matches(':hover'))).toBe(true)
    expect(errors).toEqual([])
  })

  for (const [view, query, find] of [
    ['on the flat view', SAMPLE, null],
    ['in 3D', 'sample=ai-software-factory&mode=3d', foundIn3D],
  ] as const) {
    test(`arrives though it pauses for half a second on a connector, ${view}: what lies under a pause on the way to the card does not take the card’s place`, async ({ page }) => {
      /** A person's pause: longer than the rest after which a card comes (`HOVER_DELAY`: 450 ms), shorter than the second the card stays. */
      const PAUSE_MS = 500
      /** How many moves the pointer has lain on a connector when the hand pauses: 8 px onto it. */
      const MOVES_ONTO_IT = 4
      const errors = await openApp(page, query)
      await viewAtRest(page)
      const { from, to } = await restAndSeeTheWay(page, 'Coding agent', await find?.(page, 'Coding agent'))
      const itsCard = await card(page).getAttribute('aria-label')

      // The count of moves is what this case holds: 2 px a move, and one pause on each connector the way crosses.
      const moves = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2)
      const cardsSeen = new Set<string | null>()
      const pausedOn = new Set<string>()
      let onConnector: string | null = null
      let movesOnIt = 0
      for (let move = 1; move <= moves; move++) {
        await page.mouse.move(from.x + ((to.x - from.x) * move) / moves, from.y + ((to.y - from.y) * move) / moves)
        await page.waitForTimeout(55)
        const seen = await underTheHand(page)
        cardsSeen.add(seen.card)
        movesOnIt = seen.connector === onConnector ? movesOnIt + 1 : 1
        onConnector = seen.connector
        if (onConnector === null || movesOnIt !== MOVES_ONTO_IT || pausedOn.has(onConnector)) continue
        pausedOn.add(onConnector)
        await page.waitForTimeout(PAUSE_MS)
        cardsSeen.add((await underTheHand(page)).card)
      }

      // The case holds nothing where no pause fell on a connector.
      expect(pausedOn.size).toBeGreaterThan(0)
      expect([...cardsSeen]).toEqual([itsCard])
      // In the card, it stands for as long as the pointer rests there.
      await page.waitForTimeout(1500)
      await expect(card(page)).toHaveAttribute('aria-label', 'What Coding agent is')
      expect(await card(page).evaluate((plate) => plate.matches(':hover'))).toBe(true)
      expect(errors).toEqual([])
    })
  }
})

/**
 * A card that took a kept card's place is kept in its turn. On "AI software factory",
 * whose agents stand in a row and each hold a diagram inside: a person goes along the row, reads each card, and
 * then goes for the last one's small map.
 */
test.describe('the card of the last shape of a row a person went along', () => {
  const ROW = ['Always-on agent', 'Chief of staff', 'Orchestrator']
  /** Well inside the rest a card waits for: the case holds nothing where the hand was slower. */
  const QUICK_MS = 300

  /** The hand brings the pointer to rest on the shape with this name. */
  async function restOn(page: Page, name: string): Promise<void> {
    const at = await middleOf(page, name)
    await page.mouse.move(at.x - 6, at.y - 2, { steps: 4 })
    await page.mouse.move(at.x, at.y)
  }

  /**
   * The card of the shape with this name, once it is on the page with its small map: when it came, by the
   * page's clock, and the middle of the map's first tile. Looked for in every frame.
   */
  const cardWithItsMap = (page: Page, name: string): Promise<{ cameAt: number; tile: { x: number; y: number } }> =>
    page.evaluate(
      (label) =>
        new Promise((resolve) => {
          let cameAt: number | null = null
          const look = () => {
            const shown = [...document.querySelectorAll('.whatis')].find((one) => one.getAttribute('aria-label') === label)
            cameAt = shown ? (cameAt ?? performance.now()) : null
            const box = shown?.querySelector('button.neighbours__tile')?.getBoundingClientRect()
            if (cameAt === null || !box) requestAnimationFrame(look)
            else resolve({ cameAt, tile: { x: box.left + box.width / 2, y: box.top + box.height / 2 } })
          }
          look()
        }),
      `What ${name} is`,
    )

  /**
   * What the page hears of the hand from now on: when the scene last said that the pointer left the shape with
   * this name, by the page's clock (never, until it has). The page listens before the hand moves, and the time is
   * the page's own at that moment: a clock read after the hand's call has answered also counts what the page drew
   * for the move, and software takes a tenth of a second for a frame of the stage.
   */
  const hearsItLeft = async (page: Page, name: string) =>
    page.evaluateHandle((id) => {
      const heard = { leftAt: Infinity }
      window.__app.useUI.subscribe((ui: { hoveredNodeId: string | null }, was: { hoveredNodeId: string | null }) => {
        if (was.hoveredNodeId === id && ui.hoveredNodeId !== id) heard.leftAt = performance.now()
      })
      return heard
    }, await shapeNamed(page, name))

  test('stands when the hand goes for it within 300 ms of its coming, and its small map can be pointed at', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    await viewAtRest(page)
    const last = ROW[ROW.length - 1]

    for (const name of ROW.slice(0, -1)) {
      await restOn(page, name)
      await expect(card(page)).toHaveAttribute('aria-label', `What ${name} is`)
      // A person reads each card for longer than a rest: it is kept as the hand goes on, and the next card takes its place.
      await page.waitForTimeout(600)
    }
    const heard = await hearsItLeft(page, last)
    await restOn(page, last)
    const { cameAt, tile } = await cardWithItsMap(page, last)

    // One move, straight onto the tile: of it the page hears all the card must (the scene says that the pointer
    // has left the shape, then the card has the pointer). A move that changes what the page draws is answered only
    // when the page has drawn: six moves took 600 ms where software draws, twice what this case allows its hand.
    await page.mouse.move(tile.x, tile.y)
    expect((await heard.evaluate((the) => the.leftAt)) - cameAt).toBeLessThan(QUICK_MS)

    // In the card, on a tile of its small map, it stands for as long as the pointer rests there.
    await page.waitForTimeout(1500)
    await expect(card(page)).toHaveAttribute('aria-label', `What ${last} is`)
    expect(await card(page).locator('button.neighbours__tile').first().evaluate((one) => one.matches(':hover'))).toBe(true)
    expect(errors).toEqual([])
  })
})

/**
 * The card a person can go into for its words. An explanation of a shape can hold rich text, pictures,
 * embedded videos and links, and a whole factory is built from the keyboard without knowing many
 * shortcuts. So: a link in the card is pressed, "More" opens the card, and the open card is reached
 * and walked by keys alone. "Coding agent" holds "Inside an agent"; its link goes to the app's own address, so
 * no request leaves the machine.
 */
test.describe('the card of a shape that shows many words with a link', () => {
  const open = (page: Page) => page.getByRole('dialog', { name: 'What Coding agent is' })
  const selectedShape = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.join(','))

  /** Writes twelve paragraphs with a link on "Coding agent"; answers the shape's id. */
  async function explainCodingAgent(page: Page): Promise<string> {
    const id = await shapeNamed(page, 'Coding agent')
    await page.evaluate(
      ({ id, address }) => {
        const paragraph = (n: number) => ({ block: 'text', runs: [{ text: `Paragraph ${n}: it reads the task, writes the change on a branch of its own and asks for a review before anything is merged.` }] })
        const blocks = [{ block: 'text', runs: [{ text: 'Never merges alone: see ' }, { text: 'the runbook', link: address }, { text: '.' }] }, ...Array.from({ length: 12 }, (_, i) => paragraph(i + 1))]
        window.__app.useDoc.getState().explain([id], [], { id: 'x_e2e', blocks })
      },
      { id, address: `${new URL(page.url()).origin}/?sample=tiny` },
    )
    return id
  }

  test('its link is pressed in the card: one new tab and the card stays; "More" opens the card, which Esc closes', { tag: '@smoke' }, async ({ page, context }) => {
    const errors = await openApp(page, SAMPLE)
    const at = await shapeOnPage(page, await explainCodingAgent(page))
    await page.mouse.move(at.x - 60, at.y - 4)
    await page.mouse.move(at.x, at.y, { steps: 8 })

    const link = card(page).getByRole('link', { name: 'the runbook' })
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(card(page)).toHaveCSS('pointer-events', 'auto')
    // Never more than 60 per cent of the stage: the words give way, and end in "More".
    const [cardHigh, stageHigh] = await page.evaluate(() => [document.querySelector('.whatis')!.getBoundingClientRect().height, window.__app.bridge.root!.size.height])
    expect(cardHigh).toBeLessThanOrEqual(0.6 * stageHigh + 1)

    const onLink = (await link.boundingBox())!
    await page.mouse.move(onLink.x + onLink.width / 2, onLink.y + onLink.height / 2, { steps: 12 })
    const tab = context.waitForEvent('page')
    await page.mouse.click(onLink.x + onLink.width / 2, onLink.y + onLink.height / 2)
    const opened = await tab
    expect(new URL(opened.url()).origin).toBe(new URL(page.url()).origin)
    expect(context.pages()).toHaveLength(2)
    await opened.close()
    await page.bringToFront()
    await expect(card(page)).toBeVisible()
    expect(await openDiagram(page)).toBeNull()

    // By its whole name: a row of the card's small map may say "and 3 more".
    const more = (await card(page).getByRole('button', { name: 'More', exact: true }).boundingBox())!
    await page.mouse.move(more.x + more.width / 2, more.y + more.height / 2, { steps: 6 })
    await page.mouse.click(more.x + more.width / 2, more.y + more.height / 2)
    await expect(open(page)).toBeVisible()
    await expect(card(page)).toHaveCount(0)
    await expect(open(page)).toContainText('Paragraph 12')

    await page.keyboard.press('Escape')
    await expect(open(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('a click on the plate of the card is the stage’s: the shape that lies under the card there is selected, the card goes, and no link is followed', async ({ page, context }) => {
    const errors = await openApp(page, SAMPLE)
    const at = await shapeOnPage(page, await explainCodingAgent(page))
    await page.mouse.move(at.x - 60, at.y - 4)
    await page.mouse.move(at.x, at.y, { steps: 8 })
    await expect(card(page).getByRole('link', { name: 'the runbook' })).toBeVisible()

    const under = await shapeUnderThePlate(page)
    expect(under).not.toBeNull()
    // At a hand's speed, from the shape onto its card: the card stays for a hand that comes to it.
    await page.mouse.move(under!.x, under!.y, { steps: 12 })
    await expect(card(page)).toBeVisible()
    await page.mouse.click(under!.x, under!.y)

    await expect.poll(() => selectedShape(page)).toBe(under!.id)
    await expect(card(page)).toHaveCount(0)
    expect(context.pages()).toHaveLength(1)
    expect(await openDiagram(page)).toBeNull()
    expect(errors).toEqual([])
  })

  /** Presents, and brings the pointer to rest on the shape once presenting has framed the drawing anew: the shape's card comes. */
  async function presentAndRestOn(page: Page, id: string): Promise<void> {
    await page.keyboard.press('Shift+5')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
    // Presenting frames the drawing anew on a stage as wide as the window: the hand waits until the shape has stood still for half a second.
    await page.waitForFunction(() => window.__app.bridge.root!.size.width === window.innerWidth)
    let at = await shapeOnPage(page, id)
    for (let still = 0; still < 4; ) {
      await page.waitForTimeout(150)
      const now = await shapeOnPage(page, id)
      still = Math.hypot(now.x - at.x, now.y - at.y) < 0.5 ? still + 1 : 0
      at = now
    }
    await page.mouse.move(at.x - 60, at.y - 4)
    await page.mouse.move(at.x, at.y, { steps: 8 })
    await expect(card(page)).toBeVisible()
  }

  const slide = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().beat)

  test('while presenting, a right click on the card is the next slide, as anywhere in the window: one slide, no menu, and presenting goes on', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    await presentAndRestOn(page, await explainCodingAgent(page))
    const head = (await card(page).locator('.whatis__name').boundingBox())!
    const onHead = { x: head.x + head.width / 2, y: head.y + head.height / 2 }
    await page.mouse.move(onHead.x, onHead.y, { steps: 12 })
    await expect(card(page)).toBeVisible()
    const before = await slide(page)

    await page.mouse.click(onHead.x, onHead.y, { button: 'right' })

    await expect.poll(() => slide(page)).toBe(before + 1)
    await expect(card(page)).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)
    // One press is one slide: nothing turns it a second time once the card has gone.
    await page.waitForTimeout(600)
    expect(await slide(page)).toBe(before + 1)
    expect(await page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
    expect(errors).toEqual([])
  })

  test('while presenting, the card that "More" opens leaves the keys to the clicker: Enter is the next slide and follows no link', async ({ page, context }) => {
    const errors = await openApp(page, SAMPLE)
    await presentAndRestOn(page, await explainCodingAgent(page))
    const more = (await card(page).getByRole('button', { name: 'More', exact: true }).boundingBox())!
    await page.mouse.move(more.x + more.width / 2, more.y + more.height / 2, { steps: 12 })
    await page.mouse.click(more.x + more.width / 2, more.y + more.height / 2)
    await expect(open(page)).toBeVisible()
    await expect(open(page).getByRole('link', { name: 'the runbook' })).not.toBeFocused()

    const before = await slide(page)
    await page.keyboard.press('Enter')

    await expect(open(page)).toHaveCount(0)
    await expect.poll(() => slide(page)).toBe(before + 1)
    expect(context.pages()).toHaveLength(1)
    expect(await page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
    expect(errors).toEqual([])
  })

  test('by keys alone: "What is this shape?" opens the card with the keyboard in it, Tab walks it and Space on the row goes inside', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    const id = await explainCodingAgent(page)
    for (let i = 0; i < 40 && (await selectedShape(page)) !== id; i++) await page.keyboard.press('Tab')
    expect(await selectedShape(page)).toBe(id)

    await page.keyboard.press('/')
    await expect(page.locator('input:focus')).toBeVisible()
    await page.keyboard.type('what is this shape')
    await page.keyboard.press('Enter')

    await expect(open(page)).toBeVisible()
    await expect(open(page).getByRole('link', { name: 'the runbook' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(open(page).getByRole('button', { name: /^Open the diagram inside Coding agent/ })).toBeFocused()
    // Then the neighbours of the card's map, each a stop, what comes in before what goes out; then the door.
    const neighbours = open(page).locator('button.neighbours__tile')
    const stops = await neighbours.count()
    expect(stops).toBeGreaterThan(0)
    for (let at = 0; at < stops; at++) {
      await page.keyboard.press('Tab')
      await expect(neighbours.nth(at)).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(open(page).getByRole('button', { name: 'Edit the explanation…' })).toBeFocused()

    // Back past the neighbours to the row.
    for (let at = 0; at <= stops; at++) await page.keyboard.press('Shift+Tab')
    await expect(open(page).getByRole('button', { name: /^Open the diagram inside Coding agent/ })).toBeFocused()
    await page.keyboard.press('Space')
    await expect.poll(() => openDiagram(page)).toBe('Inside an agent')
    await expect(open(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })
})
