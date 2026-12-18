import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { PART, PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { NO_STATE, READY_STATES_BUTTON, STATE_ROW, stateFull, STATES_DIFFER } from '../src/ui/inspector/stateWords.ts'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, shapeOnPage } from './helpers.ts'

/*
 * The row "State" of the side panel: a person selects a shape and reads, under its name, the short word the
 * drawing keeps of where the shape stands; they type a word of their own or take a ready one from the list, and
 * "None" takes it off. Every change is one step of Undo. By real keys and a real pointer, in the right bar.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const BASIC = 'sample=layered-system&app=basic&mode=2d'
const FACTORY = 'sample=ai-software-factory&mode=2d'

const panel = (page: Page) => page.getByTestId('inspector')
const field = (page: Page) => panel(page).getByRole('textbox', { name: STATE_ROW, exact: true })
const button = (page: Page) => panel(page).getByRole('button', { name: READY_STATES_BUTTON, exact: true })
const rows = (page: Page) => page.getByRole('menuitemcheckbox')
const row = (page: Page, word: string) => page.getByRole('menuitemcheckbox', { name: word, exact: true })
/** How many ready words the list offers under "None". */
const READY = 5
/** The words of the open list after "None": the ready states as the drawing will keep them. */
const readyWords = async (page: Page): Promise<string[]> => (await rows(page).allTextContents()).slice(1)
/** The most characters the field takes, which is as long as a state can be. */
const longest = async (page: Page): Promise<number> => Number(await field(page).getAttribute('maxlength'))
/** The fields of the name of the selected shapes, of which the state is the last. */
const identity = (page: Page) => panel(page).locator(`[data-part~="${PART.name}"]`)

const stateOf = (page: Page, id: string) => page.evaluate((one) => (window.__app.useDoc.getState().doc.nodes[one].state as string | undefined) ?? null, id)
const statesOf = (page: Page, ids: string[]) => Promise.all(ids.map((id) => stateOf(page, id)))
const keepsState = (page: Page, id: string) => page.evaluate((one) => 'state' in window.__app.useDoc.getState().doc.nodes[one], id)
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
/** A state laid from outside the panel, as an agent lays one. */
const lay = (page: Page, id: string, state: string) => page.evaluate(([one, word]) => window.__app.useDoc.getState().updateNodes([one], { state: word }), [id, state] as const)
/** The first shapes of the drawing that are no zone, by their ids. */
const shapes = (page: Page, count: number) =>
  page.evaluate((n) => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; kind: string }>).filter((node) => node.kind !== 'zone').slice(0, n).map((node) => node.id), count)

/** A press on a shape of the stage; with Shift it joins the selection. */
async function pressShape(page: Page, id: string, joins = false): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.move(at.x - 40, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 5 })
  if (joins) await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.up()
  if (joins) await page.keyboard.up('Shift')
}

/** The shapes selected one after another by the pointer, until the selection is those. */
async function selectShapes(page: Page, ids: string[]): Promise<void> {
  for (const [at, id] of ids.entries()) {
    await pressShape(page, id, at > 0)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])).toEqual(ids.slice(0, at + 1))
  }
}

/** A word typed over what the field holds; nothing is kept yet. */
async function typeOver(page: Page, word: string): Promise<void> {
  await field(page).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(word)
}

/** One step of Undo from the stage: the field is left first, so that the key is the drawing's. */
async function undo(page: Page): Promise<void> {
  if (await field(page).evaluate((input) => input === document.activeElement)) await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+z')
}

test('the side panel shows the state of a selected shape under its name and sets it: a word typed and Enter, a ready word by one press in the list, None takes it off, and Undo takes each back in one step', async ({ page }) => {
  const errors = await openApp(page, BASIC)
  const [id] = await shapes(page, 1)
  await selectShapes(page, [id])

  // A shape with no state: an empty field that says so, the last row under the name and over the colours.
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toHaveAttribute('placeholder', NO_STATE)
  const fields = identity(page).locator('.k-field')
  await expect(fields.last().locator('.k-field__label')).toHaveText(STATE_ROW)
  const name = await page.evaluate((one) => window.__app.useDoc.getState().doc.nodes[one].label as string, id)
  await expect(fields.nth((await fields.count()) - 2).locator('textarea')).toHaveValue(name)
  const stateBox = (await fields.last().boundingBox())!
  const coloursBox = (await panel(page).locator(`[data-part~="${PART.colours}"] .k-field`).first().boundingBox())!
  expect(stateBox.y + stateBox.height).toBeLessThanOrEqual(coloursBox.y)

  // A state that arrives while the shape is selected shows at once.
  await lay(page, id, 'In review')
  await expect(field(page)).toHaveValue('In review')

  // A word typed, then Enter: the keyboard stays in the field, and leaving it files nothing more.
  const before = await steps(page)
  await typeOver(page, 'on hold')
  await page.keyboard.press('Enter')
  await expect.poll(() => stateOf(page, id)).toBe('on hold')
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page)).toBeFocused()
  expect(await steps(page)).toBe(before + 1)

  // A ready word by one press in the list, which then ticks it.
  await button(page).click()
  await expect(rows(page)).toHaveCount(READY + 1)
  await expect(rows(page).first()).toHaveText(NO_STATE)
  const [, , third, fourth] = await readyWords(page)
  await row(page, third).click()
  await expect.poll(() => stateOf(page, id)).toBe(third)
  await expect(field(page)).toHaveValue(third)
  expect(await steps(page)).toBe(before + 2)
  await button(page).click()
  await expect(rows(page).and(page.locator('[aria-checked="true"]'))).toHaveText([third])
  await page.keyboard.press('Escape')
  await expect(rows(page)).toHaveCount(0)

  // Letters half typed are kept when the list is opened, and a row pressed then is a step of its own.
  await typeOver(page, 'half')
  await button(page).click()
  await expect.poll(() => stateOf(page, id)).toBe('half')
  expect(await steps(page)).toBe(before + 3)
  await expect(rows(page).and(page.locator('[aria-checked="true"]'))).toHaveCount(0)
  await row(page, fourth).click()
  await expect.poll(() => stateOf(page, id)).toBe(fourth)
  expect(await steps(page)).toBe(before + 4)

  // "None" takes the state off, and the shape keeps no property of it.
  await button(page).click()
  await row(page, NO_STATE).click()
  await expect.poll(() => keepsState(page, id)).toBe(false)
  await expect(field(page)).toHaveValue('')
  expect(await steps(page)).toBe(before + 5)

  // Undo, step by step, gives back each word.
  for (const was of [fourth, 'half', third, 'on hold', 'In review']) {
    await undo(page)
    await expect.poll(() => stateOf(page, id)).toBe(was)
    await expect(field(page)).toHaveValue(was)
  }
  expect(errors).toEqual([])
})

test('several shapes whose states differ say Mixed; a word goes to all of them in one step, Undo gives each its own back, and None takes it off them all', async ({ page }) => {
  const errors = await openApp(page, FACTORY)
  const ids = await shapes(page, 3)
  await lay(page, ids[0], 'planned')
  await lay(page, ids[1], 'In review')
  await selectShapes(page, ids)

  // In AI factory the row stands under the title of the shapes' look, which a press unfolds.
  await panel(page).getByRole('button', { name: PART_TITLE.name, exact: true }).click()
  await expect(panel(page).locator('.k-section', { has: page.getByRole('textbox', { name: STATE_ROW, exact: true }) }).locator('.k-section__name')).toHaveText(PART_TITLE.name)
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toHaveAttribute('placeholder', STATES_DIFFER)
  await button(page).click()
  await expect(rows(page)).toHaveCount(READY + 1)
  await expect(rows(page).and(page.locator('[aria-checked="true"]'))).toHaveCount(0)
  await page.keyboard.press('Escape')

  const before = await steps(page)
  await typeOver(page, 'shipped')
  await page.keyboard.press('Enter')
  await expect.poll(() => statesOf(page, ids)).toEqual(['shipped', 'shipped', 'shipped'])
  expect(await steps(page)).toBe(before + 1)
  await undo(page)
  await expect.poll(() => statesOf(page, ids)).toEqual(['planned', 'In review', null])
  expect(await keepsState(page, ids[2])).toBe(false)
  await expect(field(page)).toHaveAttribute('placeholder', STATES_DIFFER)

  await button(page).click()
  await row(page, NO_STATE).click()
  await expect.poll(() => statesOf(page, ids)).toEqual([null, null, null])
  expect(await Promise.all(ids.map((id) => keepsState(page, id)))).toEqual([false, false, false])
  await expect(field(page)).toHaveAttribute('placeholder', NO_STATE)
  expect(await steps(page)).toBe(before + 1)
  expect(errors).toEqual([])
})

/** The box of an element on the page. */
const boxOf = async (one: Locator) => (await one.boundingBox())!

test('at the largest text the row of the state stands on one line, whole and no wider than the panel, and its list stands inside the window', async ({ page }) => {
  const largest = TEXT_STEPS[TEXT_STEPS.length - 1].step
  for (const size of [largest, USUAL.step]) {
    // The size is the key that the browser keeps, laid before the page loads.
    await page.addInitScript((kept) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: kept })), size)
    const errors = await openApp(page, BASIC)
    await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100'), size).toBe(size)
    const [id] = await shapes(page, 1)
    await selectShapes(page, [id])
    const line = identity(page).locator('.k-field').last()
    const label = line.locator('.k-field__label')
    const input = line.locator('.k-input')
    await button(page).click()
    const lastReady = (await readyWords(page))[READY - 1]
    await page.keyboard.press('Escape')
    const most = await longest(page)
    let width = 0
    for (const word of [null, lastReady, 'W'.repeat(most)]) {
      if (word !== null) await lay(page, id, word)
      await expect(field(page), `${size}: ${word}`).toHaveValue(word ?? '')
      const [rowBox, labelBox, inputBox, buttonBox, panelBox] = await Promise.all([boxOf(line), boxOf(label), boxOf(input), boxOf(button(page)), boxOf(panel(page))])
      // The word "State" and its field at one height, the word before the field.
      expect(Math.abs(labelBox.y + labelBox.height / 2 - (inputBox.y + inputBox.height / 2)), `${size}: ${word}: one line`).toBeLessThanOrEqual(labelBox.height / 2)
      expect(labelBox.x + labelBox.width, `${size}: ${word}`).toBeLessThanOrEqual(inputBox.x)
      expect(Math.abs(buttonBox.y + buttonBox.height / 2 - (inputBox.y + inputBox.height / 2)), `${size}: ${word}: the button on the line`).toBeLessThanOrEqual(inputBox.height / 2)
      // The field and the button inside the row, the row inside the panel, and the panel as wide as what it holds.
      expect(inputBox.x + inputBox.width, `${size}: ${word}`).toBeLessThanOrEqual(buttonBox.x)
      expect(buttonBox.x + buttonBox.width, `${size}: ${word}`).toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5)
      expect(rowBox.x + rowBox.width, `${size}: ${word}`).toBeLessThanOrEqual(panelBox.x + panelBox.width + 0.5)
      expect(await panel(page).evaluate((el) => el.scrollWidth - el.clientWidth), `${size}: ${word}: the panel scrolls no way sideways`).toBeLessThanOrEqual(0)
      // What the field says is whole in it, but for the longest word, which scrolls inside and widens nothing.
      const room = await field(page).evaluate((el: HTMLInputElement) => {
        const pen = document.createElement('canvas').getContext('2d')!
        pen.font = getComputedStyle(el).font
        return { said: pen.measureText(el.value || el.placeholder).width, wide: el.clientWidth }
      })
      if (word === null || word.length < most) expect(room.said, `${size}: ${word}: whole in the field`).toBeLessThanOrEqual(room.wide)
      else expect(room.said, `${size}: the longest word is wider than the field`).toBeGreaterThan(room.wide)
      if (width > 0) expect(rowBox.width, `${size}: ${word}: the row keeps its width`).toBe(width)
      width = rowBox.width
    }
    // The sentence of the bound stands under the row, and the open list inside the window.
    await expect(line.locator('.k-field__hint')).toHaveText(stateFull(most))
    await button(page).click()
    await expect(rows(page)).toHaveCount(READY + 1)
    const menu = await boxOf(page.getByRole('menu'))
    const window_ = page.viewportSize()!
    expect([menu.x >= 0, menu.y >= 0, menu.x + menu.width <= window_.width, menu.y + menu.height <= window_.height], `${size}: the list inside the window`).toEqual([true, true, true, true])
    await page.keyboard.press('Escape')
    expect(errors, size).toEqual([])
  }
})
