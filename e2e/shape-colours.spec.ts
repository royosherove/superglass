import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A shape's two colours, background and text, chosen together from the bar over a selection: a person
 * chooses the background and the text colour of the shape itself (say, AWS Lambda in orange with a white
 * lambda on it), both from the toolbar. At 1280 x 720 with a real pointer and real keys: the chip
 * and its chooser are read from the page, the colours from the drawing.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A shape to lay: a drawn kind, or a concept, which a new drawing draws as its icon. */
interface Laid {
  id: string
  kind?: string
  concept?: string
  label: string
  x: number
}

interface Colours {
  fill: string
  textColor: string
  markColor?: string
}

/** AI factory's Build on a new drawing with these shapes on it, laid through the app's store: the set-up is not what a test tries. */
async function drawingWith(page: Page, shapes: Laid[]): Promise<void> {
  await openApp(page, 'app=factory&view=build&mode=2d')
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)).toBe(0)
  await page.evaluate((list) => {
    const store = window.__app.useDoc.getState() as { doc: { layers: { id: string }[] }; addNode: (node: unknown) => void }
    for (const { x, ...shape } of list) store.addNode({ ...shape, x, z: 0, layerId: store.doc.layers[0].id })
  }, shapes)
  // The view frames shapes that come onto an empty stage, a frame or more after they come: a place read before
  // that is beside the shape, and a press there selects nothing (seen drawn in software, where a frame is slow).
  await viewAtRest(page)
}

const colours = (page: Page): Promise<Record<string, Colours>> =>
  page.evaluate(() => {
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { style: Colours }>
    return Object.fromEntries(Object.entries(nodes).map(([id, node]) => [id, { fill: node.style.fill, textColor: node.style.textColor, markColor: node.style.markColor }]))
  })
const whole = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.nodes))
const steps = (page: Page): Promise<number> => page.evaluate(() => (window.__app.useDoc.getState() as { past: unknown[] }).past.length)
const selected = (page: Page): Promise<number> =>
  page.evaluate(() => (window.__app.useUI.getState() as { selection: { nodeIds: string[] } }).selection.nodeIds.length)

const bar = (page: Page) => page.getByTestId('selection-toolbar')
const chip = (page: Page) => bar(page).locator('[data-shape-colours-chip]')
const chooser = (page: Page) => page.getByRole('dialog', { name: 'Background and text colours' })
const row = (page: Page, word: string) => chooser(page).getByRole('radiogroup', { name: word, exact: true })
const colour = (page: Page, word: string, name: string) => row(page, word).getByRole('radio', { name, exact: true })
/** What the chip says of the pair it shows. */
const pair = (page: Page) => chip(page).getAttribute('aria-label')
/** The first choice of the row "Background": the colour a new shape of the kind has. */
const byDefault = (page: Page) => colour(page, 'Background', 'Default')
const asDrawn = (page: Page) => chooser(page).getByRole('button', { name: 'As drawn', exact: true })
/** True where nothing of the window holds the keyboard: it is the stage's. */
const keyboardOnStage = (page: Page): Promise<boolean> => page.evaluate(() => document.activeElement === document.body)

/** True where two things of the page lie on one another. */
async function overlap(a: Locator, b: Locator): Promise<boolean> {
  const [one, other] = [await a.boundingBox(), await b.boundingBox()]
  if (!one || !other) throw new Error('one of the two is not on the page')
  return one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height
}

test('P2, a box: the chip shows its pair; three presses make it orange with white words; Esc; each Ctrl+Z is one choice', async ({ page }) => {
  await drawingWith(page, [{ id: 'box', kind: 'roundedBox', label: 'Box', x: 0 }])
  const before = await whole(page)
  const at = await shapeOnPage(page, 'box')
  await page.mouse.click(at.x, at.y)
  await expect(chip(page)).toBeVisible()
  expect(await pair(page)).toBe('Background and text colours: White, Auto')

  await bar(page).getByRole('button', { name: 'Orange', exact: true }).click()
  expect(await pair(page)).toBe('Background and text colours: Orange, Auto')

  await chip(page).click()
  await expect(chooser(page)).toBeVisible()
  await expect(chooser(page).getByRole('radiogroup')).toHaveCount(2)
  await expect(colour(page, 'Background', 'Orange')).toBeChecked()

  await colour(page, 'Text', 'White').click()
  expect(await pair(page)).toBe('Background and text colours: Orange, White')
  // It stays open for the next colour, clear of the bar and of the box it colours.
  await expect(chooser(page)).toBeVisible()
  expect(await overlap(chooser(page), bar(page))).toBe(false)
  const box = await chooser(page).boundingBox()
  expect(at.x > box!.x && at.x < box!.x + box!.width && at.y > box!.y && at.y < box!.y + box!.height).toBe(false)

  await colour(page, 'Background', 'Blue').click()
  expect(await pair(page)).toBe('Background and text colours: Blue, White')
  const chosen = await colours(page)
  expect(chosen.box.fill).not.toBe(chosen.box.textColor)

  await page.keyboard.press('Escape')
  await expect(chooser(page)).toBeHidden()
  // As after every palette of the bar, the keyboard is the stage's again: the next arrow moves the box.
  expect(await keyboardOnStage(page)).toBe(true)

  for (const was of ['Orange, White', 'Orange, Auto', 'White, Auto']) {
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => pair(page)).toBe(`Background and text colours: ${was}`)
  }
  expect(await whole(page)).toBe(before)
})

test('P4, several shapes: one press under "Text" colours the names on shapes, never a name under one; one Ctrl+Z takes it back', async ({ page }) => {
  await drawingWith(page, [
    { id: 'box', kind: 'roundedBox', label: 'Box', x: -200 },
    { id: 'note', kind: 'note', label: 'Note', x: 0 },
    { id: 'person', kind: 'person', label: 'Person', x: 200 },
  ])
  const before = await whole(page)
  const was = await colours(page)
  const at = await shapeOnPage(page, 'note')
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('ControlOrMeta+a')
  await expect.poll(() => selected(page)).toBe(3)
  // The three differ in their background and agree in their text.
  await expect.poll(() => pair(page)).toBe('Background and text colours: Mixed, Auto')

  await chip(page).click()
  await expect(chooser(page).getByRole('radiogroup')).toHaveCount(3)
  const from = await steps(page)
  await colour(page, 'Text', 'White').click()
  const now = await colours(page)
  expect(now.box.textColor).toBe(now.note.textColor)
  expect(now.box.textColor).not.toBe(was.box.textColor)
  expect(now.person).toEqual(was.person)
  expect(await steps(page)).toBe(from + 1)

  await colour(page, 'Name under the shape', 'White').click()
  const then = await colours(page)
  expect(then.person.textColor).toBe(now.box.textColor)
  expect([then.box, then.note]).toEqual([now.box, now.note])
  expect(await steps(page)).toBe(from + 2)

  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => whole(page)).toBe(before)
})

test('P1, the colours of a brand: AWS Lambda orange with a white lambda, both from the bar; "As drawn" gives AWS\'s colours back', async ({ page }) => {
  await drawingWith(page, [{ id: 'lambda', concept: 'aws-lambda', label: 'AWS Lambda', x: 0 }])
  const before = await whole(page)
  const at = await shapeOnPage(page, 'lambda')
  await page.mouse.click(at.x, at.y)
  // As AWS drew it: its orange square and its white sign; the eight quick fills stand beside the chip.
  await expect.poll(() => pair(page)).toBe('Background and text colours: #ED7100, White')
  await expect(bar(page).locator('.seltool__quick')).toHaveCount(8)

  await chip(page).click()
  await expect(chooser(page).getByRole('radiogroup')).toHaveCount(3)
  await expect(asDrawn(page)).toHaveCount(0)
  await colour(page, 'Background', 'Orange').click()
  await colour(page, 'Text', 'White').click()
  expect(await pair(page)).toBe('Background and text colours: Orange, White')
  await expect(colour(page, 'Background', 'Orange')).toBeChecked()
  await expect(colour(page, 'Text', 'White')).toBeChecked()
  expect((await colours(page)).lambda.markColor?.toLowerCase()).toBe('#ffffff')
  expect(await overlap(chooser(page), bar(page))).toBe(false)

  await asDrawn(page).click()
  await expect.poll(() => pair(page)).toBe('Background and text colours: #ED7100, White')
  // The button went with the colours it took back; the keyboard is still the chooser's, so Esc closes it.
  await page.keyboard.press('Escape')
  await expect(chooser(page)).toBeHidden()
  await expect(chip(page)).toBeVisible()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => whole(page)).toBe(before)
})

test('P7, a tile: Orange, the chip, White under "Text" paints the mark and never the name under it; Shift and a colour on the bar is the text', async ({ page }) => {
  await drawingWith(page, [{ id: 'model', concept: 'model', label: 'Model', x: 0 }])
  const before = await whole(page)
  const was = (await colours(page)).model
  const at = await shapeOnPage(page, 'model')
  await page.mouse.click(at.x, at.y)
  await bar(page).getByRole('button', { name: 'Orange body', exact: true }).click()
  await chip(page).click()
  await expect(chooser(page).getByRole('radiogroup')).toHaveCount(3)
  await expect(chooser(page).getByText('The mark on the shape')).toBeVisible()
  await colour(page, 'Text', 'White').click()
  expect(await pair(page)).toBe('Background and text colours: Orange, White')
  const chosen = (await colours(page)).model
  expect(chosen.markColor).toBe('#ffffff')
  expect(chosen.textColor).toBe(was.textColor)
  expect(chosen.fill).not.toBe(was.fill)

  // "As drawn" gives the tile everything it was drawn in: its own background as well as its mark.
  await asDrawn(page).click()
  await expect.poll(async () => (await colours(page)).model).toEqual(was)
  await page.keyboard.press('Escape')
  await expect(chooser(page)).toBeHidden()

  await bar(page).getByRole('button', { name: 'White body', exact: true }).click({ modifiers: ['Shift'] })
  await expect.poll(async () => (await colours(page)).model).toEqual({ ...chosen, fill: was.fill })
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => whole(page)).toBe(before)
})

test('by keys: "Background and text colours…" in the list of commands opens the chooser with the keyboard in it; Enter keeps and closes', async ({ page }) => {
  await drawingWith(page, [{ id: 'box', kind: 'roundedBox', label: 'Box', x: 0 }])
  const at = await shapeOnPage(page, 'box')
  await page.mouse.click(at.x, at.y)
  await expect(chip(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('listbox', { name: 'Commands' })).toBeVisible()
  await page.keyboard.type('background and text colours')
  await expect(page.getByRole('option').first()).toContainText('Background and text colours…')
  await page.keyboard.press('Enter')
  await expect(chooser(page)).toBeVisible()
  // The keyboard is on what the box wears, the colour of its kind: the arrows move in the row, Enter keeps that colour and closes.
  await expect(byDefault(page)).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(chooser(page)).toBeHidden()
  expect(await pair(page)).not.toBe('Background and text colours: White, Auto')
  expect(await keyboardOnStage(page)).toBe(true)
})

test('an icon that is not AWS\'s: a Slack made blue gets its own purple back by "As drawn"; the Ephemeral agent\'s hourglass takes a colour', async ({ page }) => {
  await drawingWith(page, [
    { id: 'slack', concept: 'slack', label: 'Slack', x: 0 },
    { id: 'agent', concept: 'ephemeral-agent', label: 'Ephemeral agent', x: 400 },
  ])
  const before = await whole(page)
  const slack = await shapeOnPage(page, 'slack')
  await page.mouse.click(slack.x, slack.y)
  await expect.poll(() => pair(page)).toBe('Background and text colours: #7B2A86, White')
  await chip(page).click()
  await expect(asDrawn(page)).toHaveCount(0)
  await colour(page, 'Background', 'Blue').click()
  await expect.poll(() => pair(page)).toBe('Background and text colours: Blue, Auto')
  await asDrawn(page).click()
  await expect.poll(() => pair(page)).toBe('Background and text colours: #7B2A86, White')
  await expect(asDrawn(page)).toHaveCount(0)
  expect(await whole(page)).toBe(before)
  await page.keyboard.press('Escape')
  await expect(chooser(page)).toBeHidden()

  // The first shape of AI factory's rail: its hourglass is a mark, so it has the row "Text".
  const agent = await shapeOnPage(page, 'agent')
  await page.mouse.click(agent.x, agent.y)
  await chip(page).click()
  await colour(page, 'Text', 'Yellow').click()
  await expect.poll(async () => (await colours(page)).agent.markColor?.toLowerCase()).toBe('#ffd23f')
  expect((await colours(page)).slack.fill).toBe('#7b2a86')
})

test('Default: a box and an icon made orange wear the colours of their kinds again by the first choice of "Background"; one Ctrl+Z takes it back', async ({ page }) => {
  await drawingWith(page, [
    { id: 'box', kind: 'roundedBox', label: 'Box', x: -130 },
    { id: 'model', concept: 'model', label: 'Model', x: 130 },
  ])
  const laid = await whole(page)
  const at = await shapeOnPage(page, 'box')
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('ControlOrMeta+a')
  await expect.poll(() => selected(page)).toBe(2)
  await chip(page).click()
  await expect(byDefault(page)).toBeChecked()
  await expect(row(page, 'Background').getByRole('radio', { checked: true })).toHaveCount(1)

  await colour(page, 'Background', 'Orange').click()
  await expect(colour(page, 'Background', 'Orange')).toBeChecked()
  await expect(byDefault(page)).not.toBeChecked()
  const painted = await colours(page)
  expect(painted.box.fill).toBe(painted.model.fill)
  const before = await steps(page)

  await byDefault(page).click()
  await expect(byDefault(page)).toBeChecked()
  expect(await whole(page)).toBe(laid)
  expect(await steps(page)).toBe(before + 1)
  // The icon has nothing left for "As drawn" to give back: the two are one answer.
  await expect(asDrawn(page)).toHaveCount(0)

  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await colours(page)).box.fill).toBe(painted.box.fill)
  expect((await colours(page)).model.fill).toBe(painted.model.fill)
})

test('Default by keys alone: the chooser from the list of commands, a colour by the arrows and Space, then Up and Enter', async ({ page }) => {
  await drawingWith(page, [{ id: 'box', kind: 'roundedBox', label: 'Box', x: 0 }])
  const laid = await whole(page)
  await page.keyboard.press('ControlOrMeta+a')
  await expect(chip(page)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('background and text colours')
  await expect(page.getByRole('option').first()).toContainText('Background and text colours…')
  await page.keyboard.press('Enter')
  await expect(byDefault(page)).toBeFocused()

  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(chooser(page)).toBeVisible()
  await expect(byDefault(page)).not.toBeChecked()
  expect(await whole(page)).not.toBe(laid)

  await page.keyboard.press('ArrowUp')
  await expect(byDefault(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(chooser(page)).toBeHidden()
  expect(await whole(page)).toBe(laid)
  expect(await keyboardOnStage(page)).toBe(true)
})
