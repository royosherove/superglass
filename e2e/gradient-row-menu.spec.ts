import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ADD_GRADIENT, fillIsOfTheLook, REMOVE_GRADIENT } from '../src/commands/defs/gradientWords.ts'
import { FILL_WITH_A_PICTURE } from '../src/commands/defs/pictureFillWords.ts'
import { MORE } from '../src/scene/overlay/shapeMenuWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { openUnder } from './shape-menu.ts'

/**
 * A gradient on the fill of a shape, by a right click: the row of the command under "More". A press adds the
 * gradient and the row then takes it off; under a look of the drawing that coloured the fill the row is greyed
 * and its reason stands whole under its words; a can has no such row.
 */

const VIEWS = { '3D': 'mode=3d', flat: 'mode=2d' }
const LOOKS = ['dark', 'neon']
/** A window as a laptop has it, and a narrow one: the reason under the greyed row is whole in both. */
const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 400, height: 720 },
]
const RUST = '#8a5a2b'
const MOVE_TO_LAYER = 'Move to layer'

/** What these cases read of a shape as the page keeps it. */
interface Fill {
  fill: string
  fillFrom?: string
  fillTo?: string
}

/** A quay and nothing else on the open drawing: a box in a colour of its own, a box in the fill of a new box and a can, whole in sight. */
async function quay(page: Page): Promise<{ ferry: string; jetty: string; buoy: string }> {
  const laid = await page.evaluate((colour) => {
    const { useDoc, useUI, runCommand } = window.__app
    const store = useDoc.getState()
    const layerId = useUI.getState().activeLayerId as string
    const ids = {
      ferry: store.addNode({ layerId, kind: 'box', x: 0, z: 0, label: 'Ferry', style: { fill: colour } }) as string,
      jetty: store.addNode({ layerId, kind: 'box', x: 300, z: 0, label: 'Jetty' }) as string,
      buoy: store.addNode({ layerId, kind: 'cylinder', x: 600, z: 0, label: 'Buoy' }) as string,
    }
    const mine = new Set(Object.values(ids))
    useDoc.setState((state: { doc: { nodes: Record<string, unknown> } }) => ({
      doc: { ...state.doc, nodes: Object.fromEntries(Object.entries(state.doc.nodes).filter(([id]) => mine.has(id))), edges: {} },
    }))
    runCommand('view.fit')
    return ids
  }, RUST)
  await viewAtRest(page)
  return laid
}

const fillOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { fill, fillFrom, fillTo } = window.__app.useDoc.getState().doc.nodes[nodeId].style as Fill
    return { fill, fillFrom, fillTo }
  }, id)
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const titleOf = (page: Page, command: string) =>
  page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title, command)

/** Right-clicks a shape and opens "More" of its menu. Answers that list. */
async function moreOf(page: Page, id: string): Promise<Locator> {
  const { x, y } = await shapeOnPage(page, id)
  await page.mouse.click(x, y, { button: 'right' })
  return openUnder(page, MORE)
}

/** The row of a list that says exactly these words. */
const rowOf = (list: Locator, words: string) => list.locator('.k-menu__item').filter({ has: list.page().getByText(words, { exact: true }) })
const wordsOf = (list: Locator) => list.locator('.k-menu__item .k-menu__label').allTextContents()

for (const [view, query] of Object.entries(VIEWS)) {
  test(`a right click on a box, More, “${ADD_GRADIENT}”: the fill runs in one step that one Undo takes back, and the row then takes the gradient off (the ${view} view)`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&${query}`)
    const { ferry } = await quay(page)
    const before = await steps(page)

    const more = await moreOf(page, ferry)
    const adds = rowOf(more, ADD_GRADIENT)
    await expect(adds).toBeVisible()
    await expect(adds).not.toHaveAttribute('aria-disabled', 'true')
    await expect(adds.locator('.k-menu__desc')).toHaveCount(0)
    const words = await wordsOf(more)
    expect(words.slice(words.indexOf(FILL_WITH_A_PICTURE), words.indexOf(MOVE_TO_LAYER) + 1)).toEqual([FILL_WITH_A_PICTURE, ADD_GRADIENT, MOVE_TO_LAYER])
    await adds.click()
    await expect.poll(() => steps(page)).toBe(before + 1)
    const laid = await fillOf(page, ferry)
    expect(laid.fillFrom).toBe(RUST)
    expect(laid.fillTo).toMatch(/^#[0-9a-f]{6}$/)

    const again = await moreOf(page, ferry)
    await expect(rowOf(again, REMOVE_GRADIENT)).toBeVisible()
    await expect(rowOf(again, ADD_GRADIENT)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(again).toBeHidden()

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => steps(page)).toBe(before)
    expect(await fillOf(page, ferry)).toEqual({ fill: RUST, fillFrom: undefined, fillTo: undefined })

    const off = await moreOf(page, ferry)
    await rowOf(off, ADD_GRADIENT).click()
    await expect.poll(() => steps(page)).toBe(before + 1)
    await rowOf(await moreOf(page, ferry), REMOVE_GRADIENT).click()
    await expect.poll(() => steps(page)).toBe(before + 2)
    expect(await fillOf(page, ferry)).toEqual({ fill: RUST, fillFrom: undefined, fillTo: undefined })
    expect(errors).toEqual([])
  })
}

for (const look of LOOKS) {
  for (const { width, height } of WINDOWS) {
    test(`under the look ${look} the row is greyed over a box whose fill the look coloured, and its reason stands whole under its words (a window ${width} by ${height})`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      const errors = await openApp(page)
      const { jetty } = await quay(page)
      const stock = (await fillOf(page, jetty)).fill
      await page.evaluate((id) => window.__app.runCommand(id), `look.drawing.${look}`)
      await viewAtRest(page)
      const coloured = await fillOf(page, jetty)
      expect(coloured.fill).not.toBe(stock)
      const before = await steps(page)
      const [lookTitle, wayOut] = [await titleOf(page, `look.drawing.${look}`), await titleOf(page, 'look.drawing.none')]

      const row = rowOf(await moreOf(page, jetty), ADD_GRADIENT)
      await expect(row).toHaveAttribute('aria-disabled', 'true')
      const reason = row.locator('.k-menu__desc')
      await expect(reason).toHaveText(fillIsOfTheLook(lookTitle.slice(lookTitle.indexOf(': ') + 2), wayOut))
      const room = await reason.evaluate((line) => ({ whole: line.scrollHeight, shown: line.clientHeight, lines: Math.round(line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight)) }))
      expect(room.whole).toBeLessThanOrEqual(room.shown)
      expect(room.lines).toBeLessThanOrEqual(2)
      const box = (await row.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)

      await row.click({ force: true })
      expect(await steps(page)).toBe(before)
      expect(await fillOf(page, jetty)).toEqual(coloured)
      expect(errors).toEqual([])
    })
  }
}

test('a right click on a can, More: no row of a gradient, for a can takes none', async ({ page }) => {
  const errors = await openApp(page)
  const { buoy } = await quay(page)
  const more = await moreOf(page, buoy)
  await expect(rowOf(more, MOVE_TO_LAYER)).toBeVisible()
  expect((await wordsOf(more)).filter((words) => words === ADD_GRADIENT || words === REMOVE_GRADIENT)).toEqual([])
  expect(errors).toEqual([])
})
