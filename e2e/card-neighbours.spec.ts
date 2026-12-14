import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * Travelling the drawing from a shape's card: the card offers the shapes connected to its shape, so that a
 * person can move around the graph by hovering and choosing a related one: a press on a neighbour in the
 * card's small map goes to it, and its card comes where the last one stood; "Back" walks back. On "Ticket to
 * merged pull request" (13 shapes), by a real pointer and real keys, at the size a presenter's window has.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ticket-to-pull-request&mode=2d'
/** The line a presenter walks from "New ticket", hop by hop. */
const LINE = ['Coding agent', 'Pull request', 'CI pipeline', 'Reviewer agent', 'Reviewer']

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

const whole = (inner: Box, outer: Box, slack = 0.6): boolean => inner.left >= outer.left - slack && inner.top >= outer.top - slack && inner.right <= outer.right + slack && inner.bottom <= outer.bottom + slack

/** True where two boxes share more than 4 px each way: one lies on the other. */
const liesOn = (a: Box, b: Box): boolean => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4

const boxOf = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const { left, top, right, bottom } = document.querySelector(sel)!.getBoundingClientRect()
    return { left, top, right, bottom }
  }, selector)

/** What the app says of the drawing, the selection and the view. */
const now = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const { doc } = useDoc.getState()
    const ui = useUI.getState()
    const named = (id: string): string => String(doc.nodes[id]?.label ?? id)
    return {
      selected: ui.selection.nodeIds.map(named),
      layerInHand: doc.layers.find((layer: { id: string }) => layer.id === ui.activeLayerId)?.name as string,
      zoom: bridge.camera.getZoomPercent() as number,
      shapes: Object.keys(doc.nodes).length,
      drawing: JSON.stringify(doc),
      said: ui.toasts.map((toast: { message: string }) => toast.message) as string[],
    }
  })

/** The box of the shape with this name on the page, with the room of its name under it, in the flat view. */
const shapeBox = (page: Page, name: string) =>
  page.evaluate((label) => {
    const { useDoc, bridge } = window.__app
    const node = Object.values(useDoc.getState().doc.nodes as Record<string, { label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>).find((shape) => shape.label === label)
    if (!node) throw new Error(`No shape named ${label}`)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
    }
    const a = onPage(node.position.x - node.size.width / 2, node.position.z - node.size.depth / 2)
    const b = onPage(node.position.x + node.size.width / 2, node.position.z + node.size.depth / 2)
    return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }, name)

const stageBox = (page: Page) =>
  page.evaluate(() => {
    const { left, top, right, bottom } = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { left, top, right, bottom }
  })
const openCard = (page: Page) => page.locator('.whatis-open__card')
const middle = (page: Page) => openCard(page).locator('.neighbours__self-name')
const tile = (page: Page, card: string, name: string) => page.locator(`${card} button.neighbours__tile`).filter({ has: page.locator('.neighbours__name', { hasText: new RegExp(`^${name}$`) }) })
const back = (page: Page) => openCard(page).locator('button.neighbours__back')
const keyboardInTheCard = (page: Page) => page.evaluate(() => document.querySelector('.whatis-open__card')?.contains(document.activeElement) ?? false)
const keyboardOn = (page: Page) => page.evaluate(() => document.activeElement?.querySelector('.neighbours__name')?.textContent ?? null)

/** Waits until the shape with this name is whole on the stage and stands where it stood a frame before: the camera's move has landed. */
const restsOnStage = (page: Page, name: string, stage: Box) =>
  expect
    .poll(async () => {
      const was = await shapeBox(page, name)
      await page.evaluate(() => new Promise(requestAnimationFrame))
      const is = await shapeBox(page, name)
      return whole(is, stage) && Math.abs(is.left - was.left) + Math.abs(is.top - was.top) < 0.01
    })
    .toBe(true)

/** The hand brings the pointer to rest on a shape, and its card comes. */
async function restOn(page: Page, name: string): Promise<void> {
  const at = await shapeBox(page, name)
  await page.mouse.move(at.x - 50, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 8 })
  await expect(page.locator('.whatis')).toBeVisible()
}

/** A real press on what a locator finds: the pointer walks there first, as a hand does. */
async function pressOn(page: Page, part: ReturnType<Page['locator']>): Promise<void> {
  await part.scrollIntoViewIfNeeded()
  const box = await part.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
}

/** What holds after every hop of a walk along the line: the shape is in hand, nothing moved, the card is about it and has the keyboard. */
async function arrivedAt(page: Page, name: string, zoom: number): Promise<void> {
  await expect(middle(page)).toHaveText(name)
  const state = await now(page)
  expect(state.selected).toEqual([name])
  expect(state.zoom).toBe(zoom)
  const [stage, card, shape] = [await stageBox(page), await boxOf(page, '.whatis-open__card'), await shapeBox(page, name)]
  expect(whole(shape, stage), `${name} is whole on the stage`).toBe(true)
  expect(liesOn(card, shape), `the card does not lie on ${name}`).toBe(false)
  expect(whole(card, stage), `the card of ${name} is whole on the stage`).toBe(true)
  expect(await keyboardInTheCard(page)).toBe(true)
}

test.describe('travelling from the card', () => {
  test('five presses walk the line, the card goes on where it stood and nothing on the stage moves; “Back” five times walks back', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    const start = await now(page)
    expect(start.shapes).toBe(13)

    await restOn(page, 'New ticket')
    // The map and every tile of it are whole in the card that came to the pointer.
    const card = await boxOf(page, '.whatis')
    expect(whole(await boxOf(page, '.whatis .neighbours'), card)).toBe(true)
    const tiles = await page.locator('.whatis .neighbours__tile').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })))
    expect(tiles.length).toBeGreaterThan(0)
    for (const one of tiles) expect(whole(one, card)).toBe(true)

    let from = '.whatis'
    let stayed = 0
    for (const name of LINE) {
      const stood = from === '.whatis' ? card : await boxOf(page, '.whatis-open__card')
      await pressOn(page, tile(page, from, name))
      await arrivedAt(page, name, start.zoom)
      const stands = await boxOf(page, '.whatis-open__card')
      if (Math.abs(stands.left - stood.left) < 1 && Math.abs(stands.top - stood.top) < 1) stayed++
      from = '.whatis-open__card'
    }
    // Where the card would lie on the shape gone to, or has no room under the line of shapes, it stands at that shape; along this line it stays at the last hop.
    expect(stayed).toBeGreaterThanOrEqual(1)

    for (const name of [...LINE.slice(0, -1).reverse(), 'New ticket']) {
      await expect(back(page)).toContainText(`Back to ${name}`)
      await pressOn(page, back(page))
      await expect(middle(page)).toHaveText(name)
      expect(await keyboardInTheCard(page)).toBe(true)
    }
    await expect(back(page)).toHaveCount(0)
    const end = await now(page)
    expect(end.selected).toEqual(['New ticket'])
    expect(end.shapes).toBe(13)
    expect(end.drawing).toBe(start.drawing)
    expect(end.zoom).toBe(start.zoom)

    await page.keyboard.press('Escape')
    await expect(openCard(page)).toHaveCount(0)
    expect((await now(page)).selected).toEqual(['New ticket'])
    const origin = new URL(page.url()).origin
    expect(requests.filter((url) => !url.startsWith(origin) && !/^(data|blob):/.test(url))).toEqual([])
    expect(errors).toEqual([])
  })

  test('by keys alone: “What is this shape?”, then Enter goes on from shape to shape and Shift+Enter goes back', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    for (let i = 0; i < 40 && (await now(page)).selected[0] !== 'New ticket'; i++) await page.keyboard.press('Tab')
    expect((await now(page)).selected).toEqual(['New ticket'])
    const start = await now(page)

    await page.keyboard.press('/')
    await expect(page.locator('input:focus')).toBeVisible()
    await page.keyboard.type('what is this shape')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'What New ticket is' })).toBeVisible()
    // The card's first stop is its one neighbour; after every hop the keyboard is on the first way out.
    expect(await keyboardOn(page)).toBe('Coding agent')

    // Enter goes on by the first way out that is not on the way back: five times Enter is this line. (The first
    // line out of "CI pipeline" leads back to "Coding agent", where its failed work goes: the keyboard passes it.)
    for (const name of LINE) {
      expect(await keyboardOn(page)).toBe(name)
      await page.keyboard.press('Enter')
      await arrivedAt(page, name, start.zoom)
    }

    await expect(back(page).locator('kbd').first()).toBeVisible()
    for (const name of [...LINE.slice(0, -1).reverse(), 'New ticket']) {
      await page.keyboard.press('Shift+Enter')
      await expect(middle(page)).toHaveText(name)
      expect((await now(page)).selected).toEqual([name])
    }
    // Nothing is left to go back to: the key does nothing, and presses no tile.
    await page.keyboard.press('Shift+Enter')
    await expect(middle(page)).toHaveText('New ticket')
    expect((await now(page)).drawing).toBe(start.drawing)

    await page.keyboard.press('Escape')
    await expect(openCard(page)).toHaveCount(0)
    // The next key is the stage's: Tab walks on from the shape arrived at.
    await page.keyboard.press('Tab')
    expect((await now(page)).selected).not.toEqual(['New ticket'])
    expect(errors).toEqual([])
  })

  test('a press on a neighbour whose layer is hidden shows the layer, says so and goes there; one undo hides it again', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    const hidden = await page.evaluate(() => {
      const { useDoc } = window.__app
      const { doc, updateLayer } = useDoc.getState()
      const layer = doc.layers.find((one: { name: string }) => one.name === 'People and conversation')
      updateLayer(layer.id, { visible: false })
      return layer.id as string
    })
    const eye = () => page.evaluate((id) => window.__app.useDoc.getState().doc.layers.find((layer: { id: string }) => layer.id === id).visible as boolean, hidden)

    await restOn(page, 'Reviewer agent')
    const reviewer = tile(page, '.whatis', 'Reviewer').first()
    await expect(reviewer).toHaveAttribute('data-not-shown', '')
    await expect(reviewer).toHaveAttribute('aria-label', /Show its layer and go to it\.$/)
    await pressOn(page, reviewer)

    await expect(middle(page)).toHaveText('Reviewer')
    expect(await eye()).toBe(true)
    const state = await now(page)
    expect(state.selected).toEqual(['Reviewer'])
    expect(state.layerInHand).toBe('People and conversation')
    expect(state.said.at(-1)).toMatch(/^The layer People and conversation is shown again, to show Reviewer\. .+ hides it again\.$/)

    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+z')
    expect(await eye()).toBe(false)
    expect(errors).toEqual([])
  })

  test('in a view a person zoomed, a press on a neighbour that is off the stage brings it onto the stage at that zoom, and it rests clear of the card', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    // The zoom keys' own move: from here the view is the person's, and "New ticket" is off the stage.
    await page.evaluate(() => window.__app.bridge.camera.zoomBy(63 / window.__app.bridge.camera.getZoomPercent(), { animate: false }))
    await page.waitForTimeout(400)
    const zoom = (await now(page)).zoom
    const stage = await stageBox(page)
    expect(whole(await shapeBox(page, 'New ticket'), stage)).toBe(false)

    await restOn(page, 'Coding agent')
    await pressOn(page, tile(page, '.whatis', 'New ticket'))

    await expect(middle(page)).toHaveText('New ticket')
    // The camera's move lands: the shape is whole on the stage, at the zoom the person chose.
    await restsOnStage(page, 'New ticket', stage)
    const state = await now(page)
    expect(state.selected).toEqual(['New ticket'])
    expect(state.zoom).toBe(zoom)
    // The camera keeps no room beside a card in the middle of the stage: where the shape came to rest under
    // the card, the card has given way and stands at the shape. The room sees the shape that was reached.
    await expect.poll(async () => liesOn(await boxOf(page, '.whatis-open__card'), await shapeBox(page, 'New ticket'))).toBe(false)
    expect(whole(await boxOf(page, '.whatis-open__card'), stage)).toBe(true)
    await expect(middle(page)).toHaveText('New ticket')
    expect(await keyboardInTheCard(page)).toBe(true)
    expect(errors).toEqual([])
  })

  test('a press on a neighbour on a locked layer brings it into view and shows its card: nothing is selected', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    await page.evaluate(() => {
      const { useDoc } = window.__app
      const { doc, updateLayer } = useDoc.getState()
      updateLayer(doc.layers.find((one: { name: string }) => one.name === 'People and conversation').id, { locked: true })
    })
    const before = await now(page)

    await restOn(page, 'Reviewer agent')
    const reviewer = tile(page, '.whatis', 'Reviewer').first()
    await expect(reviewer).toHaveAttribute('aria-label', /Look at it\.$/)
    await pressOn(page, reviewer)

    await expect(middle(page)).toHaveText('Reviewer')
    const state = await now(page)
    expect(state.selected).toEqual(before.selected)
    expect(state.layerInHand).toBe(before.layerInHand)
    expect(state.drawing).toBe(before.drawing)
    expect(whole(await shapeBox(page, 'Reviewer'), await stageBox(page))).toBe(true)
    expect(errors).toEqual([])
  })

  test('a second press at the same place, as a double click makes it, does nothing: the person is on the neighbour meant, with its card', async ({ page }) => {
    const errors = await openApp(page, SAMPLE)
    const start = await now(page)
    // Two presses that the page hears this far apart, or further, are no double click: the half second of
    // src/ui/neighbours/secondPress.ts.
    const DOUBLE_CLICK_MS = 500
    // A second press that is sent, and does not wait for the card, goes this long after the first: an unhurried double click.
    const SENT_AFTER_MS = 250
    type Noting = Window & { pressNoted: { x: number; y: number; at: number; gap: number; met: string | null; lies: () => string | null } }
    // The page notes each press of the pointer before the app hears it, because the app ends every event of a second
    // press: where the last click was, how long after it the pointer went down again, and what lay there at that
    // moment, by the clock of the page.
    await page.evaluate(() => {
      /** What lies where the last click was: a tile of the open card, or the stage. */
      const lies = () => {
        const part = document.elementFromPoint(noted.x, noted.y)
        const name = part?.closest('.whatis-open__card button.neighbours__tile')?.querySelector('.neighbours__name')?.textContent
        return name ? `the tile “${name}”` : part?.tagName === 'CANVAS' ? 'the stage' : null
      }
      const noted: Noting['pressNoted'] = ((window as unknown as Noting).pressNoted = { x: 0, y: 0, at: 0, gap: 0, met: null, lies })
      window.addEventListener('click', (click) => click.detail > 0 && Object.assign(noted, { x: click.clientX, y: click.clientY, at: click.timeStamp }), true)
      window.addEventListener('pointerdown', (down) => Object.assign(noted, { gap: down.timeStamp - noted.at, met: lies() }), true)
    })
    /** The shape that the open card is about and what lies where the last click was; and of the press after that click, how long after it the pointer went down and what it met there. */
    const noted = () =>
      page.evaluate(() => {
        const { gap, met, lies } = (window as unknown as Noting).pressNoted
        return { card: document.querySelector('.whatis-open__card .neighbours__self-name')?.textContent ?? null, under: lies(), gap, met }
      })
    const letGo = async () => {
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await page.mouse.move(640, 62)
    }

    // The card of "Reviewer" gives way to its shape and leaves the stage under the pointer; the card of "Reviewer" that
    // comes from "Coding agent" puts one of its own tiles there (which one follows the height of the card's head). The
    // second press of the first pair goes down once that is so.
    for (const [from, meets] of [['Main branch', 'the stage'], ['Coding agent', 'a tile of that card']] as const) {
      // A second press that waits for the card goes down several exchanges with the page after the first, and on a busy
      // machine those alone can take the half second. A pair that the page heard so says nothing of a double click: it
      // is made again with the second press sent, whatever the page is busy with.
      const gaps: number[] = []
      let met: string | null = null
      do {
        const reviewer = tile(page, '.whatis', 'Reviewer').first()
        if (gaps.length === 0) {
          await restOn(page, from)
          await pressOn(page, reviewer)
          const under = meets === 'the stage' ? meets : expect.stringMatching(/^the tile “.+”$/)
          await expect.poll(noted, `the first press opens the card of “Reviewer”, with ${meets} under the pointer`).toMatchObject({ card: 'Reviewer', under })
          await page.mouse.down()
          await page.mouse.up()
        } else {
          await letGo()
          await restOn(page, from)
          await reviewer.hover()
          const first = page.mouse.down().then(() => page.mouse.up())
          const second = new Promise((resolve) => setTimeout(resolve, SENT_AFTER_MS)).then(() => page.mouse.down()).then(() => page.mouse.up())
          await Promise.all([first, second])
        }
        const heard = await noted()
        gaps.push(Math.round(heard.gap))
        met = heard.met
      } while (gaps.at(-1)! >= DOUBLE_CLICK_MS && gaps.length < 3)
      expect(gaps.at(-1)! < DOUBLE_CLICK_MS, `one of three pairs of presses from “${from}” is a double click: the page heard them ${gaps.join(', ')} ms apart, the second and third with their second press sent ${SENT_AFTER_MS} ms after the first`).toBe(true)
      await expect(middle(page), `after a pair of presses heard ${gaps.at(-1)} ms apart, the second on ${met}`).toHaveText('Reviewer')
      // What a second press would do, it would have done by now: a card comes within a quarter of a second.
      await page.waitForTimeout(600)
      await expect(middle(page)).toHaveText('Reviewer')
      const state = await now(page)
      expect(state.selected).toEqual(['Reviewer'])
      expect(state.drawing).toBe(start.drawing)
      if (from === 'Main branch') await letGo()
    }

    // A press that comes later is a press: the tile that stands under the pointer now is gone to.
    const next = (await noted()).under?.match(/^the tile “(.+)”$/)?.[1]
    expect(next, 'a tile of the card of “Reviewer” lies under the pointer').toBeTruthy()
    await page.mouse.down()
    await page.mouse.up()
    await expect(middle(page)).toHaveText(next!)
    expect((await now(page)).selected).toEqual([next])
    expect(errors).toEqual([])
  })
})
