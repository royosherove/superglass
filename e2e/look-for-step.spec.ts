import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LOOK_FILL, LOOK_FILL_ONCE, LOOK_NAME, LOOK_NAME_ONCE, LOOK_ONCE, LOOK_STATE, LOOK_STATE_ONCE } from '../src/ui/factory/story/storyWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A look of a story step that holds at its step alone: in the Story tab a tick "This step only" stands in the
 * hand of a look once the step in hand gives the selected shape a look. Ticked, the stage draws the look at
 * that step and the shape as it was before at the next step, however the story came there. On the example
 * "Ticket to merged pull request" in the view Story, with real keys and a real pointer; what the stage draws
 * is read from the scene, once the view rests.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const STORY = 's_told'
const SHAPE = 'n_ci'
const NAME = 'CI: flaky'

interface Drawn {
  traverse(visit: (child: { text?: unknown }) => void): void
}

/** The name that the stage draws on the shape, read from the scene. */
const drawnName = (page: Page) =>
  page.evaluate((id) => {
    const group = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Drawn | undefined }).getObjectByName(`node:${id}`)
    const names: string[] = []
    group?.traverse((child) => {
      if (typeof child.text === 'string' && child.text !== '') names.push(child.text)
    })
    return names[0] ?? null
  }, SHAPE)

const beat = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().beat as number)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const rows = (page: Page) => page.getByTestId('story-tab').locator('.story-steps__list [role="option"]:not([data-folded])')
/** The looks that the steps of the story hold, by the id of their step. */
const looksHeld = (page: Page) =>
  page.evaluate((story) => {
    const told = window.__app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; looks?: unknown }> }
    return Object.fromEntries(told.steps.filter((step) => step.looks !== undefined).map((step) => [step.id, step.looks]))
  }, STORY)
/** How far the tab, the group of the looks and the page reach past their own width. */
const sideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('.story-looks__hand, .story-looks, [data-testid="story-tab"]')].map((el) => el.scrollWidth - el.clientWidth).concat(document.documentElement.scrollWidth - document.documentElement.clientWidth))

async function reads(page: Page, at: number, name: string): Promise<void> {
  await expect.poll(() => beat(page)).toBe(at)
  await viewAtRest(page)
  await expect.poll(() => drawnName(page)).toBe(name)
}

test('a look ticked "This step only" is drawn at its step and gone at the next, by keys and by the list of steps; unticked it stays; one Undo brings the tick back', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=story&mode=2d')
  await page.waitForFunction(() => !!window.__app.factory?.useRun)
  const stops = await page.evaluate((story) => {
    const app = window.__app
    app.useUI.getState().setScenario(story)
    const told = app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
    // A step with no caption of its own is told with the one before.
    return told.steps.filter((step) => !(step.hops.length > 0 && step.say.trim() === '')).map((step) => step.id)
  }, STORY)
  await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
  const drawn = await page.evaluate((id) => (window.__app.useDoc.getState().doc.nodes[id] as { label: string }).label, SHAPE)
  const middle = stops.indexOf('s_told_9')
  const hand = page.locator('.story-looks__hand')
  const name = page.locator('.story-looks__name input')
  const tick = hand.getByRole('checkbox', { name: LOOK_ONCE })
  const words = async () => [await hand.locator('.story-looks__name .k-field__label').innerText(), await hand.locator('.story-looks__state .k-field__label').innerText(), (await hand.locator('[aria-label^="Fill"]').first().getAttribute('aria-label'))?.split(':')[0]]

  // To the middle step by its row, the shape by a click: the hand has no tick while the step gives the shape no look.
  await rows(page).nth(middle).click()
  await reads(page, middle, drawn)
  const at = await shapeOnPage(page, SHAPE)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([SHAPE])
  await expect(name).toHaveValue(drawn)
  await expect(tick).toHaveCount(0)
  expect(await words()).toEqual([LOOK_NAME, LOOK_STATE, LOOK_FILL])

  // A name, typed and kept with Enter: the tick stands, off, and the look stays from this step on.
  await name.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(NAME)
  await page.keyboard.press('Enter')
  await reads(page, middle, NAME)
  await expect(tick).toBeVisible()
  await expect(tick).not.toBeChecked()
  expect(await looksHeld(page)).toEqual({ s_told_9: [{ node: SHAPE, label: NAME }] })

  // Reached by Tab from the name, turned by Space: the hand says "at this step", and the file holds the word on that look alone.
  await name.focus()
  for (let presses = 0; presses < 12 && !(await tick.evaluate((el) => el === document.activeElement)); presses++) await page.keyboard.press('Tab')
  await expect(tick).toBeFocused()
  const before = await undoSteps(page)
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  expect(await undoSteps(page)).toBe(before + 1)
  expect(await words()).toEqual([LOOK_NAME_ONCE, LOOK_STATE_ONCE, LOOK_FILL_ONCE])
  expect(await looksHeld(page)).toEqual({ s_told_9: [{ node: SHAPE, label: NAME, forThisStep: true }] })
  expect(await sideways(page)).toEqual([0, 0, 0, 0])

  // The stage: the name at this step, the drawn name at the next, the name again after a step back and after a press on the row.
  await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
  await reads(page, middle, NAME)
  await page.keyboard.press("'")
  await reads(page, middle + 1, drawn)
  await page.keyboard.press(';')
  await reads(page, middle, NAME)
  await rows(page).nth(middle + 2).click()
  await reads(page, middle + 2, drawn)
  await rows(page).nth(middle).click()
  await reads(page, middle, NAME)

  // The tick off: the next step wears the name. One Undo brings the tick back.
  await page.mouse.click(at.x, at.y)
  await expect(tick).toBeChecked()
  await tick.click()
  await expect(tick).not.toBeChecked()
  expect(await looksHeld(page)).toEqual({ s_told_9: [{ node: SHAPE, label: NAME }] })
  await rows(page).nth(middle + 1).click()
  await reads(page, middle + 1, NAME)
  await rows(page).nth(middle).click()
  await reads(page, middle, NAME)
  await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
  await page.keyboard.press('ControlOrMeta+z')
  expect(await looksHeld(page)).toEqual({ s_told_9: [{ node: SHAPE, label: NAME, forThisStep: true }] })
  await page.mouse.click(at.x, at.y)
  await expect(tick).toBeChecked()
  expect(errors).toEqual([])
})
