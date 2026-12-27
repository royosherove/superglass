import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { LOOK_FILL, LOOK_FILL_ONCE, LOOK_NAME, LOOK_NAME_ONCE, LOOK_ONCE, LOOK_STATE, LOOK_STATE_ONCE } from '../src/ui/factory/story/storyWords.ts'
import { openByKeys } from './fileKit.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A look of a story step that holds at its step alone: in the Story tab a tick "This step only" stands in the
 * hand of a look once the step in hand gives the selected shape a look. Ticked, the stage draws the look at
 * that step and the shape as it was before at the next step, however the story came there. On the example
 * "Ticket to merged pull request" in the view Story, with real keys and a real pointer; what the stage draws
 * is read from the scene, once the view rests. A drawing of this file's own that holds such a look is opened by
 * File, Open diagram, told in Story, saved, and opened again from the text that was saved.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const STORY = 's_told'
const SHAPE = 'n_ci'
const NAME = 'CI: flaky'

interface Drawn {
  traverse(visit: (child: { text?: unknown }) => void): void
}

/** The name that the stage draws on a shape, read from the scene. */
const nameDrawn = (page: Page, shape: string) =>
  page.evaluate((id) => {
    const group = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Drawn | undefined }).getObjectByName(`node:${id}`)
    const names: string[] = []
    group?.traverse((child) => {
      if (typeof child.text === 'string' && child.text !== '') names.push(child.text)
    })
    return names[0] ?? null
  }, shape)
const drawnName = (page: Page) => nameDrawn(page, SHAPE)

const beat = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().beat as number)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const rows = (page: Page) => page.getByTestId('story-tab').locator('.story-steps__list [role="option"]:not([data-folded])')
/** The looks that the steps of the story hold, by the id of their step. */
const looksHeld = (page: Page, of = STORY) =>
  page.evaluate((story) => {
    const told = window.__app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; looks?: unknown }> }
    return Object.fromEntries(told.steps.filter((step) => step.looks !== undefined).map((step) => [step.id, step.looks]))
  }, of)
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

const CLOTH = { id: 's_cloth', file: `A bolt of cloth${TECH.drawing.written}`, loom: 'n_loom', vat: 'n_vat', rack: 'n_rack' }
/** The looks that the second step of the weaving shed gives: the vat for that step alone, the loom from that step on. */
const BOILING = { node: CLOTH.vat, label: 'Vat: boiling', state: 'boiling', forThisStep: true }
const IDLE = { node: CLOTH.loom, label: 'Loom: idle' }

/**
 * A weaving shed as the text of a file: three shapes in a line, two connectors and a story of four steps. The
 * page's own drawing lends its settings, its layer and the box of a shape.
 */
async function clothFile(page: Page): Promise<string> {
  const own = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as Record<string, unknown> & { nodes: Record<string, object> })
  const [box] = Object.values(own.nodes)
  const shape = (id: string, label: string, x: number) => [id, { ...box, id, label, position: { x, z: 0 } }]
  const joins = (id: string, from: string, to: string) => [id, { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'orthogonal', label: '', style: { color: 'auto', width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow', opacity: 1 } }]
  const steps = [
    { id: 'w1', hops: [{ edge: 'e_woven' }], say: 'The cloth leaves the loom.' },
    { id: 'w2', hops: [], say: 'The vat is brought to the boil.', at: { node: CLOTH.vat }, looks: [BOILING, IDLE] },
    { id: 'w3', hops: [{ edge: 'e_dyed' }], say: 'The dyed cloth goes to the rack.' },
    { id: 'w4', hops: [], say: 'The cloth dries.', at: { node: CLOTH.rack } },
  ]
  const { format, version, settings, layers, groundLayerId } = own
  return JSON.stringify({
    format,
    version,
    id: 'd_cloth',
    name: 'A bolt of cloth',
    layers,
    groundLayerId,
    nodes: Object.fromEntries([shape(CLOTH.loom, 'Loom', 0), shape(CLOTH.vat, 'Dye vat', 400), shape(CLOTH.rack, 'Drying rack', 800)]),
    edges: Object.fromEntries([joins('e_woven', CLOTH.loom, CLOTH.vat), joins('e_dyed', CLOTH.vat, CLOTH.rack)]),
    settings,
    views: [],
    factory: {
      scenarios: [{ id: CLOTH.id, name: 'From loom to rack', about: '', load: 'one', starts: [{ at: { node: CLOTH.loom }, when: 0 }], steps, changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }],
      kinds: [],
      office: { from: 9, to: 17, weekends: false },
      kept: [],
    },
  })
}

/** The keys of each look that the steps of a saved drawing hold, step by step. */
const keysOfLooks = (text: string): string[][][] => (JSON.parse(text) as { factory: { scenarios: Array<{ steps: Array<{ looks?: object[] }> }> } }).factory.scenarios[0].steps.map((step) => (step.looks ?? []).map((look) => Object.keys(look)))

test('a file that holds a look for one step opens with nothing repaired, is told in Story, and is saved and opened again with the word on that look alone', async ({ page }) => {
  const repaired: string[] = []
  page.on('console', (message) => {
    if (message.text().includes('repaired')) repaired.push(message.text())
  })
  const errors = await openApp(page, 'sample=tiny&view=story&mode=2d')
  await page.waitForFunction(() => !!window.__app.factory?.useRun)

  /** The story as the file tells it: at step 2 both shapes wear their looks, at step 3 the vat is as drawn and the loom wears on, a step back the vat wears its look again. */
  const told = async (): Promise<void> => {
    await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual([CLOTH.loom, CLOTH.vat, CLOTH.rack])
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(CLOTH.id)
    await expect(page.locator('.chrome-toast').filter({ hasText: 'repaired' })).toHaveCount(0)
    const wears = async (at: number, vat: string): Promise<void> => {
      await expect.poll(() => beat(page)).toBe(at)
      await viewAtRest(page)
      await expect.poll(() => nameDrawn(page, CLOTH.vat)).toBe(vat)
      await expect.poll(() => nameDrawn(page, CLOTH.loom)).toBe(IDLE.label)
    }
    await rows(page).nth(1).click()
    await wears(1, BOILING.label)
    await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
    await page.keyboard.press("'")
    await wears(2, 'Dye vat')
    await page.keyboard.press(';')
    await wears(1, BOILING.label)
  }

  await openByKeys(page, CLOTH.file, await clothFile(page))
  await told()

  // Saved by its keys: the download holds the word on that one look, last in it, and on no other.
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('ControlOrMeta+s')])
  expect(download.suggestedFilename()).toBe(CLOTH.file)
  const saved = await readFile(await download.path(), 'utf8')
  expect(keysOfLooks(saved)).toEqual([[], [['node', 'label', 'state', 'forThisStep'], ['node', 'label']], [], []])
  expect(saved.match(/forThisStep/g)).toHaveLength(1)

  // The saved text opened again: another drawing in the store, told the same.
  await page.evaluate(() => {
    ;(window as unknown as { heldBefore: unknown }).heldBefore = window.__app.useDoc.getState().doc
  })
  await openByKeys(page, CLOTH.file, saved)
  await page.waitForFunction(() => window.__app.useDoc.getState().doc !== (window as unknown as { heldBefore: unknown }).heldBefore)
  await told()
  expect(await looksHeld(page, CLOTH.id)).toEqual({ w2: [BOILING, IDLE] })
  expect(repaired).toEqual([])
  expect(errors).toEqual([])
})

test('in the simple interface the tick is reached by Tab and turned by Space: the hand says at this step, the step holds the word on that look alone, and the stage draws the name at that step and the drawn name at the next', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=story&mode=2d&shell=lean')
  await page.waitForFunction(() => !!window.__app.factory?.useRun)
  const stops = await page.evaluate((story) => {
    const app = window.__app
    app.useUI.getState().setScenario(story)
    const told = app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
    return told.steps.filter((step) => !(step.hops.length > 0 && step.say.trim() === '')).map((step) => step.id)
  }, STORY)
  await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
  const drawn = await page.evaluate((id) => (window.__app.useDoc.getState().doc.nodes[id] as { label: string }).label, SHAPE)
  const middle = stops.indexOf('s_told_9')
  const hand = page.locator('.story-looks__hand')
  const name = page.locator('.story-looks__name input')
  const tick = hand.getByRole('checkbox', { name: LOOK_ONCE })
  const words = async () => [await hand.locator('.story-looks__name .k-field__label').innerText(), await hand.locator('.story-looks__state .k-field__label').innerText(), (await hand.locator('[aria-label^="Fill"]').first().getAttribute('aria-label'))?.split(':')[0]]
  const toTheStage = () => page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
  /** The shape selected by a click, and the Story tab shown by its command, the whole title typed into the list of commands. */
  const toTheHand = async (): Promise<void> => {
    const at = await shapeOnPage(page, SHAPE)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([SHAPE])
    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
    await page.keyboard.type(await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'story.look')!.title))
    await page.keyboard.press('Enter')
    await expect(name).toBeVisible()
  }

  // The simple interface keeps the list of steps off the screen: to the step by the key.
  await toTheStage()
  for (let at = 0; at <= middle; at++) {
    await page.keyboard.press("'")
    await expect.poll(() => beat(page)).toBe(at)
  }
  await reads(page, middle, drawn)
  await toTheHand()
  await expect(name).toHaveValue(drawn)
  await expect(tick).toHaveCount(0)

  // A name, typed and kept with Enter: the tick stands, off.
  await name.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(NAME)
  await page.keyboard.press('Enter')
  await reads(page, middle, NAME)
  await expect(tick).toBeVisible()
  await expect(tick).not.toBeChecked()
  expect(await words()).toEqual([LOOK_NAME, LOOK_STATE, LOOK_FILL])

  // Reached by Tab, turned by Space: one step of Undo more, the three labels say at this step, the word on that look alone.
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

  // The stage: the name at this step, the drawn name at the next, the name again after a step back.
  await toTheStage()
  await reads(page, middle, NAME)
  await page.keyboard.press("'")
  await reads(page, middle + 1, drawn)
  await page.keyboard.press(';')
  await reads(page, middle, NAME)

  // The tick off again by Space: the look holds no such key.
  await toTheHand()
  await expect(tick).toBeChecked()
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).not.toBeChecked()
  expect(await looksHeld(page)).toEqual({ s_told_9: [{ node: SHAPE, label: NAME }] })
  expect(await sideways(page)).toEqual([0, 0, 0, 0])
  expect(errors).toEqual([])
})

