import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { MORE, WHAT_IT_DOES, WHAT_IT_IS } from '../src/factory/words/leanLines.ts'
import { PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/*
 * THE BAR OVER WHAT IS PRESSED, IN THE SIMPLE UI: the bar of tools that the advanced UI lays over a pressed shape
 * or connector stands in the simple UI too, with the same buttons, inside the drawing and off the tool line and
 * the foot line, while the words of what is pressed stay at the right end of the tool line. By real keys and a
 * real pointer. Words are read from their file, a command's title from the app.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where this browser keeps the size of the interface's text (src/ui/settings). */
const TEXT_KEY = 'superglass.textSize'
const EXAMPLE = 'sample=ai-software-factory&mode=2d'
const LEAN = `shell=lean&${EXAMPLE}`
const FULL = `shell=full&${EXAMPLE}`
const STAGE = '.app__stage'
const LINE = '[data-testid="lean-tools"]'
const FOOT = '[data-testid="lean-foot"]'
const PRESSED = `${LINE} [data-testid="lean-pressed"]`
const BAR = '[data-testid="selection-toolbar"]'
/** The word that opens the pressed shape's colours: on it stands the title of that part of the page Properties. */
const LOOK = PART_TITLE.colours
/** How the foot line begins where the stage has no place for the bar, not even folded to one button (src/ui/stageRoom/noRoomWords.ts). */
const NO_ROOM = 'No room here for this selection’s tools.'
/** A shape of the example with room around it, by its name, and a connector of the example. */
const PRESSED_SHAPE = 'Review agent'
const HANDS_ON = 'e_chat_message_to_slack'

interface Connector {
  id: string
  source: { nodeId: string }
  target: { nodeId: string }
}
interface Box {
  x: number
  y: number
  width: number
  height: number
}

const shapeCalled = (page: Page, label: string): Promise<string> => page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, label)
const connector = (page: Page, id: string) => page.evaluate((line) => window.__app.useDoc.getState().doc.edges[line] as Connector, id)
const pressedNow = (page: Page) => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')
const titleOf = (page: Page, command: string) => page.evaluate((id) => window.__app.allCommands().find((one: { id: string }) => one.id === id).title as string, command)
const boxOf = async (page: Page, selector: string): Promise<Box> => (await page.locator(selector).boundingBox())!
const inside = (inner: Box, outer: Box) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
const meet = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The page as it starts, once every view has said what it puts in its places and the view is at rest. */
async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await page.waitForFunction(() => {
    const ids = (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })
  await viewAtRest(page)
  return errors
}

/**
 * Where a pointer meets a shape: at the shape's foot on the page or, in the 3D view, where the shape stands on a
 * risen layer, the first place above its foot at which the stage says that the pointer is on the shape.
 */
async function pointerOnShape(page: Page, id: string): Promise<void> {
  const foot = await shapeOnPage(page, id)
  for (const aside of [0, -24, 24, -48, 48]) {
    for (let up = 0; up <= 280; up += 8) {
      await page.mouse.move(foot.x + aside, foot.y - up, { steps: 2 })
      await settled(page)
      if ((await ui<string | null>(page, 'hoveredNodeId')) === id) return
    }
  }
  throw new Error(`the pointer met no shape ${id} at its place or above it`)
}

/** The shape pressed where the pointer meets it: it is then the one thing selected. */
async function pressShape(page: Page, id: string): Promise<void> {
  await viewAtRest(page)
  await pointerOnShape(page, id)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => pressedNow(page)).toEqual({ nodeIds: [id], edgeIds: [] })
}

/** The connector pressed where a pointer that goes from its first shape towards its second meets it: it is then the one thing selected. */
async function pressConnector(page: Page, id: string): Promise<void> {
  await viewAtRest(page)
  const { source, target } = await connector(page, id)
  const [from, to] = [await shapeOnPage(page, source.nodeId), await shapeOnPage(page, target.nodeId)]
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)
  for (let step = 1; step < steps; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps)
    if ((await ui<string | null>(page, 'hoveredEdgeId')) !== id) continue
    await page.mouse.down()
    await page.mouse.up()
    await expect.poll(() => pressedNow(page)).toEqual({ nodeIds: [], edgeIds: [id] })
    return
  }
  throw new Error(`the pointer met no connector ${id} between its two shapes`)
}

/** The bar once it stands for what is pressed now: placed, and waiting for no place. */
async function barStands(page: Page): Promise<Locator> {
  const bar = page.locator(BAR)
  await expect(bar).toHaveAttribute('data-placed', 'true')
  await expect(bar).toHaveAttribute('data-waits', 'false')
  return bar
}

/** The names of the bar's buttons as a screen reader says them, in their order. */
const namesOf = (bar: Locator): Promise<string[]> => bar.locator('button').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? one.textContent?.trim() ?? ''))

/**
 * Which form the bar has for what is pressed now, read from the page: whole, one of its shorter forms, folded to
 * one button, or away for want of room, which the foot line then says.
 */
async function formOfBar(page: Page): Promise<string> {
  const bar = page.locator(BAR)
  await viewAtRest(page)
  await expect(bar).toHaveAttribute('data-waits', 'false')
  const placed = async () => (await bar.getAttribute('data-placed')) === 'true'
  await expect.poll(async () => (await placed()) || ((await page.locator(FOOT).textContent()) ?? '').includes(NO_ROOM)).toBe(true)
  if (!(await placed())) return 'away'
  const { folded, plain, trimmed, compact } = await bar.evaluate((one) => ({ ...(one as HTMLElement).dataset }))
  return folded === 'true' ? 'folded to one button' : compact === 'true' ? 'its shortest form' : trimmed === 'true' ? 'a shorter form' : plain === 'true' ? 'its first shorter form' : 'whole'
}

/** The buttons of the bar that are in sight and do not lie whole inside it, by their names. */
const cutButtons = (page: Page): Promise<string[]> =>
  page.locator(BAR).evaluate((bar) => {
    const frame = bar.getBoundingClientRect()
    const cut = ({ left, right, top, bottom }: DOMRect) => left < frame.left - 0.5 || right > frame.right + 0.5 || top < frame.top - 0.5 || bottom > frame.bottom + 0.5
    return [...bar.querySelectorAll('button')]
      .filter((one) => one.getClientRects().length > 0 && getComputedStyle(one).visibility !== 'hidden')
      .filter((one) => cut(one.getBoundingClientRect()))
      .map((one) => one.getAttribute('aria-label') ?? one.textContent ?? '')
  })

test('in the simple UI a pressed shape has the bar of the advanced UI over it with the same buttons, and a pressed connector has its bar; a button of each does what it does in the advanced UI; the words stay on the tool line; Esc takes the bar away', async ({ page }) => {
  // The advanced UI: the names of the bar's buttons over the shape and over the connector.
  const errors = await opened(page, FULL)
  const shape = await shapeCalled(page, PRESSED_SHAPE)
  await pressShape(page, shape)
  const overShape = await namesOf(await barStands(page))
  await page.keyboard.press('Escape')
  await pressConnector(page, HANDS_ON)
  const overConnector = await namesOf(await barStands(page))
  expect([overShape.includes('Bold'), overConnector.length > 0, overConnector.includes('Bold')]).toEqual([true, true, false])

  // The simple UI: the same bar over the shape, whole inside the stage; the words of the shape stand on the tool line.
  errors.push(...(await opened(page, LEAN)))
  const [rename, remove] = [await titleOf(page, 'edit.text'), await titleOf(page, 'edit.delete')]
  await pressShape(page, shape)
  const bar = await barStands(page)
  expect(await namesOf(bar)).toEqual(overShape)
  expect(inside(await boxOf(page, BAR), await boxOf(page, STAGE)), 'the bar over the shape is whole inside the stage').toBe(true)
  await expect(page.locator(`${PRESSED} button`)).toHaveText([rename, WHAT_IT_DOES, LOOK, remove, MORE])
  expect(inside(await boxOf(page, PRESSED), await boxOf(page, LINE)), 'the words of the shape are on the tool line').toBe(true)

  // “Bold” on the bar makes the shape's name bold, and one Undo takes it back.
  const bold = () => page.evaluate((id) => (window.__app.useDoc.getState().doc.nodes[id] as { style: { bold: boolean } }).style.bold, shape)
  const wasBold = await bold()
  await bar.getByRole('button', { name: 'Bold', exact: true }).click()
  await expect.poll(bold).toBe(!wasBold)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(bold).toBe(wasBold)

  // The connector: its bar with the same buttons, and its words on the line; “Reverse” on the bar turns its two ends.
  await page.keyboard.press('Escape')
  const was = await connector(page, HANDS_ON)
  await pressConnector(page, HANDS_ON)
  expect(await namesOf(await barStands(page))).toEqual(overConnector)
  expect(inside(await boxOf(page, BAR), await boxOf(page, STAGE)), 'the bar over the connector is whole inside the stage').toBe(true)
  await expect(page.locator(`${PRESSED} button`)).toHaveText([WHAT_IT_IS, LOOK, remove, MORE])
  await page.locator(`${BAR} button.seltool__reverse`).click()
  await expect
    .poll(async () => {
      const now = await connector(page, HANDS_ON)
      return [now.source.nodeId, now.target.nodeId]
    })
    .toEqual([was.target.nodeId, was.source.nodeId])

  // Esc lets go of what is pressed, and the bar goes with it.
  await page.keyboard.press('Escape')
  await expect.poll(() => pressedNow(page)).toEqual({ nodeIds: [], edgeIds: [] })
  await expect(page.locator(BAR)).toHaveCount(0)

  // In the 3D view the bar is placed for the pressed shape too, inside the stage.
  errors.push(...(await opened(page, LEAN.replace('mode=2d', 'mode=3d'))))
  await pressShape(page, shape)
  await viewAtRest(page)
  await barStands(page)
  expect(inside(await boxOf(page, BAR), await boxOf(page, STAGE)), 'the bar in the 3D view is whole inside the stage').toBe(true)
  expect(errors).toEqual([])
})

test('in the simple UI the bar stands inside the drawing and off the tool line and the foot line, at 115 and at 130 per cent, in a window 1,280 px wide and in one 1,024 px wide', async ({ page }) => {
  test.slow()
  const errors: string[] = []
  for (const width of [1280, 1024]) {
    for (const size of ['115', '130']) {
      await page.setViewportSize({ width, height: 720 })
      await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_KEY, size] as const)
      errors.push(...(await opened(page, LEAN)))
      const shape = await shapeCalled(page, PRESSED_SHAPE)
      for (const pressed of ['the shape', 'the connector']) {
        if (pressed === 'the shape') await pressShape(page, shape)
        else {
          await page.keyboard.press('Escape')
          await pressConnector(page, HANDS_ON)
        }
        const where = `${pressed} at ${size} per cent in a window ${width} px wide`
        const form = await formOfBar(page)
        test.info().annotations.push({ type: 'the bar', description: `${where}: ${form}` })
        // Away for want of room: the foot line says so, and nothing of the bar is in sight.
        if (form === 'away') {
          await expect(page.locator(FOOT), where).toContainText(NO_ROOM)
          continue
        }
        const [bar, stage, line, foot] = [await boxOf(page, BAR), await boxOf(page, STAGE), await boxOf(page, LINE), await boxOf(page, FOOT)]
        expect([inside(bar, stage), meet(bar, line), meet(bar, foot), await cutButtons(page)], `the bar (${form}) over ${where}: ${JSON.stringify(bar)} in the stage ${JSON.stringify(stage)}`).toEqual([true, false, false, []])
      }
    }
  }
  expect(errors).toEqual([])
})
