import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, shapeOnPage, ui } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'

/**
 * "Options…": one dialog for everything a shape has: its options, such as its decision and what it runs as,
 * which the side panel also shows, are set in one dialog with tabs, opened by a double click on the shape
 * or by Enter.
 *
 * A person opens it with Enter on "Developer" of the example "AI software factory" in a window of 1280 x 720 and
 * works it by real keys and a real pointer. EVERY ROW IS FOUND INSIDE THE DIALOG: the same row stands in the right
 * bar, which the dialog covers. (The rule of the keys, row by row: e2e/rename-rule.spec.ts.)
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory'
const OPTIONS = 'shapeOptions'

interface Shape {
  id: string
  label: string
  kind: string
  position: { x: number; z: number }
  factory?: { workers?: number; facts?: Record<string, string>; role?: string }
  sim?: { role?: string }
}

const shapes = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[])
const shape = (page: Page, id: string) => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id] as Shape, id)
const named = async (page: Page, label: string) => (await shapes(page)).find((each) => each.label === label)!.id
const select = (page: Page, ids: string[]) => page.evaluate((ids) => window.__app.useUI.getState().select({ nodeIds: ids, edgeIds: [] }), ids)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const dialog = (page: Page): Locator => page.getByRole('dialog')
const tab = (page: Page, words: string | RegExp): Locator => dialog(page).getByRole('tab', { name: words })
const nameField = (page: Page): Locator => dialog(page).locator('[data-part~="name"] textarea')
/** The control of the dialog's row with that label. */
const row = (page: Page, label: string): Locator => dialog(page).locator('.k-field', { has: page.locator('.k-field__label', { hasText: new RegExp(`^${label}$`) }) }).locator('input, textarea, [role="combobox"]').first()
const box = (page: Page) => dialog(page).evaluate((el) => { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) } })

const selected = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds

/** An empty place of the stage in the example as it opens, clear of the dialog where it stands at the right. */
const EMPTY = { x: 420, y: 640 }
/**
 * A shape whose options stand at the stage's left edge in the example as it opens: its box ends twelve pixels before
 * the dialog's place at the right, and its name under it is wider and would be cut.
 */
const AT_THE_LEFT = 'Review agent'
/** A shape that stands clear of that dialog at the left. */
const BESIDE_IT = 'Infra agent'

/** One press on a shape, where the stage draws it. */
async function pressOn(page: Page, label: string): Promise<string> {
  const id = await named(page, label)
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  return id
}

/** Opens the options of the selected shapes as a person does: Enter. */
async function openByEnter(page: Page): Promise<void> {
  await page.keyboard.press('Enter')
  await expect(dialog(page).getByTestId('shape-options')).toBeVisible()
}

/** Types a new fact into its row of "About it" and does not add it: words that no leaving keeps. */
async function typeFactNotAdded(page: Page): Promise<void> {
  await tab(page, 'About it').click()
  await dialog(page).getByRole('button', { name: 'Add a fact' }).click()
  await dialog(page).getByLabel('Name of the fact').fill('On call')
  await dialog(page).getByLabel('What the fact says').fill('Thursdays')
}

async function openOn(page: Page, label: string, query = SAMPLE): Promise<string> {
  await openApp(page, query)
  const id = await named(page, label)
  await select(page, [id])
  await openByEnter(page)
  return id
}

test('it opens from the list of commands, named after the shape, the name ready to type over, everything on six tabs', async ({ page }) => {
  await openOn(page, 'Developer')
  await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText('Developer: options')
  await expect(nameField(page)).toBeFocused()
  expect(await nameField(page).evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 'Developer'.length])
  await expect(dialog(page).getByRole('tab')).toHaveText(['In a run', 'About it', 'Decisions (0)', 'Look', 'Diagram inside', 'Place'])
  // One line of tabs, and no title cut.
  const tabs = await dialog(page).getByRole('tab').evaluateAll((all) => all.map((el) => ({ top: Math.round(el.getBoundingClientRect().top), cut: el.scrollWidth > el.clientWidth })))
  expect(new Set(tabs.map((each) => each.top)).size).toBe(1)
  expect(tabs.some((each) => each.cut)).toBe(false)
  // The rows of "In a run" are the right bar's own, word for word.
  const labels = (root: Locator) => root.locator('[data-part~="run"] .k-field__label').allTextContents()
  expect(await labels(dialog(page))).toEqual(await labels(page.getByTestId('inspector')))
  expect((await labels(dialog(page))).slice(0, 3)).toEqual(['Team', 'Done by', 'At once'])
})

test('it stands at the right over the right bar, the stage bright, and a change of tab moves nothing', async ({ page }) => {
  // "Planning" stands well clear of the dialog's place at the right.
  await openOn(page, 'Planning')
  await expect.poll(() => box(page)).toEqual({ left: 696, top: 24, width: 560, height: 672 })
  // The first press is made with the name in hand: the strip stands still when the name is left, so it meets its tab.
  const stripTop = () => dialog(page).getByRole('tab').first().evaluate((el) => Math.round(el.getBoundingClientRect().top))
  const top = await stripTop()
  for (const words of (await dialog(page).getByRole('tab').allTextContents()).reverse()) {
    await tab(page, words).click()
    await expect(tab(page, words)).toHaveAttribute('aria-selected', 'true')
    expect(await box(page), words).toEqual({ left: 696, top: 24, width: 560, height: 672 })
    expect(await stripTop(), words).toBe(top)
  }
  expect(await page.locator('.k-scrim').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await page.locator('.seltool').evaluateAll((all) => all.map((el) => getComputedStyle(el).visibility))).not.toContain('visible')
  // It is no wall before the drawing: a press on an empty place closes it and clears the selection, as a press on the stage does.
  await page.mouse.click(EMPTY.x, EMPTY.y)
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect(await selected(page)).toEqual([])
})

test('one press on another shape closes the options and selects that shape, and what was half typed is kept', async ({ page }) => {
  const id = await openOn(page, AT_THE_LEFT)
  await tab(page, 'About it').click()
  await row(page, 'Notes').fill('Reviews on Fridays')
  const other = await pressOn(page, BESIDE_IT)
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect(await selected(page)).toEqual([other])
  expect((await shape(page, id)).factory?.facts?.notes).toBe('Reviews on Fridays')
})

test('where it would cut its shape’s readable name it stands at the stage’s left edge', async ({ page }) => {
  await openOn(page, AT_THE_LEFT)
  const stageLeft = await page.getByTestId('stage').evaluate((el) => Math.round(el.getBoundingClientRect().left))
  await expect.poll(async () => (await box(page)).left).toBe(stageLeft + 8)
})

test('one Tab after the name is the strip of tabs, the arrows walk it, and Shift+Tab from the name is "Kind"', async ({ page }) => {
  await openOn(page, 'Developer')
  await page.keyboard.press('Tab')
  await expect(tab(page, 'In a run')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, 'About it')).toBeFocused()
  await expect(tab(page, 'About it')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('End')
  await expect(tab(page, 'Place')).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.press('Tab')
  await expect(dialog(page).getByRole('button', { name: 'Set the team…' })).toBeFocused()
  await nameField(page).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog(page).locator('[data-part~="name"] button').first()).toBeFocused()
})

test('a field holds at once as one step, and Mod+Z inside the dialog takes it back without leaving', async ({ page }) => {
  const id = await openOn(page, 'Developer')
  const steps = await undoSteps(page)
  await row(page, 'At once').fill('3')
  await page.keyboard.press('Enter')
  expect((await shape(page, id)).factory?.workers).toBe(3)
  expect(await undoSteps(page)).toBe(steps + 1)
  // From a control that is no text field: in a field the chord is the field's own.
  await tab(page, 'In a run').focus()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await shape(page, id)).factory?.workers).not.toBe(3)
  expect(await ui(page, 'dialog')).toBe(OPTIONS)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(async () => (await shape(page, id)).factory?.workers).toBe(3)
  await dialog(page).locator('[data-shape-options="undo"]').click()
  await expect.poll(async () => (await shape(page, id)).factory?.workers).not.toBe(3)
  expect(await ui(page, 'dialog')).toBe(OPTIONS)
})

for (const platform of ['windows', 'mac'] as const) {
  test(`on ${platform}: in a shape's Options both keys of Redo bring back a change that Undo took, and the dialog stays open`, async ({ page }) => {
    await tellPlatform(page, platform)
    const id = await openOn(page, 'Developer')
    await row(page, 'At once').fill('3')
    await page.keyboard.press('Enter')
    expect((await shape(page, id)).factory?.workers).toBe(3)
    // From a control that is no text field: in a field the chord is the field's own.
    await tab(page, 'In a run').focus()
    for (const redo of ['Mod+Y', 'Shift+Mod+Z']) {
      await pressChord(page, 'Mod+Z', platform)
      await expect.poll(async () => (await shape(page, id)).factory?.workers, redo).not.toBe(3)
      await pressChord(page, redo, platform)
      await expect.poll(async () => (await shape(page, id)).factory?.workers, redo).toBe(3)
      expect(await ui(page, 'dialog'), redo).toBe(OPTIONS)
    }
  })
}

test('Esc keeps a note half typed and closes; a number half typed is given back first and the dialog stands', async ({ page }) => {
  const id = await openOn(page, 'Developer')
  await tab(page, 'Place').click()
  const x = dialog(page).getByLabel('X position')
  const before = await x.inputValue()
  await x.click()
  await page.keyboard.type('77')
  await page.keyboard.press('Escape')
  await expect(x).toHaveValue(before)
  expect(await ui(page, 'dialog')).toBe(OPTIONS)
  await tab(page, 'About it').click()
  await row(page, 'Notes').click()
  await page.keyboard.type('Reviews on Fridays')
  await page.keyboard.press('Escape')
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect((await shape(page, id)).factory?.facts?.notes).toBe('Reviews on Fridays')
})

test('a fact that was typed and not added is asked about once, by Esc, by Done and by a press on another shape, which the stage never hears', async ({ page }) => {
  const id = await openOn(page, AT_THE_LEFT)
  await typeFactNotAdded(page)
  const asks = dialog(page).locator('[data-shape-options="asks"]')
  const goBack = dialog(page).locator('[data-shape-options="go-back"]')
  for (const leave of [() => page.keyboard.press('Escape'), () => dialog(page).locator('[data-shape-options="done"]').click(), () => pressOn(page, BESIDE_IT)]) {
    await tab(page, 'Look').click()
    await leave()
    await expect(asks).toContainText('A fact you typed is not added yet.')
    expect(await ui(page, 'dialog')).toBe(OPTIONS)
    expect(await selected(page)).toEqual([id])
    await goBack.click()
    await expect(dialog(page).getByLabel('Name of the fact')).toBeFocused()
    await expect(dialog(page).getByLabel('Name of the fact')).toHaveValue('On call')
    await expect(dialog(page).getByLabel('What the fact says')).toHaveValue('Thursdays')
  }
  await page.keyboard.press('Escape')
  await dialog(page).locator('[data-shape-options="close-without"]').click()
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect((await shape(page, id)).factory?.facts?.['On call']).toBeUndefined()
})

test('a fact typed and not added, then a double click on another shape: the question stands, and the options with it', async ({ page }) => {
  const id = await openOn(page, AT_THE_LEFT)
  await typeFactNotAdded(page)
  const other = await shapeOnPage(page, await named(page, BESIDE_IT))
  await page.mouse.dblclick(other.x, other.y)
  // The first press asks. The second finds the question asked and is kept from the page as the first was.
  await expect(dialog(page).locator('[data-shape-options="asks"]')).toContainText('A fact you typed is not added yet.')
  await expect(dialog(page)).toContainText(`${AT_THE_LEFT}: options`)
  expect(await selected(page)).toEqual([id])
  await expect(dialog(page).getByLabel('Name of the fact')).toHaveValue('On call')
})

test('the question has a row of its own over the foot’s buttons: every button of the foot says its name whole', async ({ page }) => {
  await openOn(page, 'Developer')
  await typeFactNotAdded(page)
  await page.keyboard.press('Escape')
  await expect(dialog(page).locator('[data-shape-options="asks"]')).toContainText('A fact you typed is not added yet.')
  const cut = await dialog(page).evaluate((el) =>
    [...el.querySelectorAll('.k-dialog__foot button')].filter((button) => [button, ...button.querySelectorAll('*')].some((each) => each.scrollWidth > each.clientWidth)).map((button) => button.textContent),
  )
  expect(cut).toEqual([])
  const goBack = (await dialog(page).locator('[data-shape-options="go-back"]').boundingBox())!
  const closeWithout = (await dialog(page).locator('[data-shape-options="close-without"]').boundingBox())!
  expect(closeWithout.y).toBe(goBack.y)
})

test('Enter, a word, Enter with no wait renames and ends on the stage, in one step', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, SAMPLE)
  const ids = [await named(page, 'Developer')]
  await select(page, ids)
  const steps = await undoSteps(page)
  await page.keyboard.press('Enter')
  await page.keyboard.type('Zed')
  await page.keyboard.press('Enter')
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect((await shape(page, ids[0])).label).toBe('Zed')
  expect(await undoSteps(page)).toBe(steps + 1)
  expect((await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual(ids)
})

test('a door leaves the options and they come back, the keyboard on the door and never in the name', async ({ page }) => {
  const id = await openOn(page, 'Developer')
  // "Set the team…": its menu opens beside the shape with the keyboard in it, and no dialog over it.
  const team = dialog(page).getByRole('button', { name: 'Set the team…' })
  await team.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  await expect(page.getByRole('combobox', { name: 'Set the team' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(team).toBeFocused()
  await page.keyboard.type('q')
  expect((await shape(page, id)).label).toBe('Developer')
  // "Kind": "Change shape…" takes the one place of a dialog; closed, the options stand again on "Kind".
  const kind = dialog(page).locator('[data-part~="name"] button').first()
  await kind.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => ui(page, 'dialog')).toBe('turnInto')
  await page.keyboard.press('Escape')
  await expect.poll(() => ui(page, 'dialog')).toBe(OPTIONS)
  await expect(kind).toBeFocused()
  // "Add a decision…", left by Esc: back on the tab it was left from.
  await tab(page, /^Decisions/).click()
  const add = dialog(page).getByRole('button', { name: 'Add a decision…' })
  await add.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => ui(page, 'dialog')).toBe('decisions')
  await page.keyboard.press('Escape')
  await expect.poll(() => ui(page, 'dialog')).toBe(OPTIONS)
  await expect(tab(page, /^Decisions/)).toHaveAttribute('aria-selected', 'true')
  await expect(add).toBeFocused()
})

test('it is about the selection: another selection closes it, and so does a shape that goes', async ({ page }) => {
  const id = await openOn(page, 'Developer')
  await select(page, [await named(page, 'Product')])
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  await select(page, [id])
  await openByEnter(page)
  await page.evaluate((id) => window.__app.useDoc.getState().removeNodes([id]), id)
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
})

test('a double click on another shape while the options stand opens that shape’s options, in one gesture', async ({ page }) => {
  await openOn(page, AT_THE_LEFT)
  const other = await named(page, BESIDE_IT)
  const at = await shapeOnPage(page, other)
  await page.mouse.dblclick(at.x, at.y)
  // The first press closes the options of the first shape and selects the other; the stage hears the double click.
  await expect.poll(() => selected(page)).toEqual([other])
  await expect(dialog(page).getByTestId('shape-options')).toBeVisible()
  await expect(dialog(page)).toContainText(`${BESIDE_IT}: options`)
  expect(await ui(page, 'editing')).toBeNull()
})

test('where it would lie on its shape it stands at the stage\'s left edge', async ({ page }) => {
  await openApp(page, SAMPLE)
  // Zoomed in about a point at the drawing's left, so that its right end comes under the dialog's place.
  await page.mouse.move(400, 300)
  await page.mouse.wheel(0, -500)
  await page.waitForTimeout(900)
  let under: string | null = null
  for (const each of await shapes(page)) {
    const at = await shapeOnPage(page, each.id)
    if (each.kind !== 'zone' && at.x > 800 && at.x < 1150 && at.y > 150 && at.y < 560) under = each.id
  }
  expect(under, 'a shape under the place of the dialog, after the zoom').not.toBeNull()
  await select(page, [under!])
  await openByEnter(page)
  const stageLeft = await page.getByTestId('stage').evaluate((el) => Math.round(el.getBoundingClientRect().left))
  await expect.poll(async () => (await box(page)).left).toBe(stageLeft + 8)
  expect((await box(page)).top).toBe(24)
})

test('a press on the last letters of "Set the team…" opens the team’s menu: nothing else lies on the row', async ({ page }) => {
  const id = await openOn(page, 'Developer')
  await tab(page, 'In a run').click()
  // With a number that is not the usual one the button that puts the usual numbers back is lit: it once lay here.
  await row(page, 'At once').fill('4')
  await page.keyboard.press('Tab')
  const at = (await dialog(page).getByRole('button', { name: /Set the team/ }).boundingBox())!
  await page.mouse.click(at.x + at.width - 12, at.y + at.height / 2)
  await expect(page.getByPlaceholder(/team/)).toBeVisible()
  expect((await shape(page, id)).factory?.workers).toBe(4)
})

test('words their field refuses are asked about once on leaving, by Done, by the x and by a press on another shape', async ({ page }) => {
  const id = await openOn(page, AT_THE_LEFT)
  const before = JSON.stringify(await shape(page, id))
  await tab(page, 'About it').click()
  const asks = dialog(page).locator('[data-shape-options="asks"]')
  const done = dialog(page).locator('[data-shape-options="done"]')
  for (const leave of [() => done.click(), () => dialog(page).getByRole('button', { name: 'Close', exact: true }).click(), () => pressOn(page, BESIDE_IT)]) {
    await row(page, 'Stands for').fill('stack:shop')
    await leave()
    await expect(asks).toContainText('“Stands for” does not take what you typed.')
    expect(await ui(page, 'dialog')).toBe(OPTIONS)
    expect(await selected(page)).toEqual([id])
    await dialog(page).locator('[data-shape-options="go-back"]').click()
    await expect(row(page, 'Stands for')).toBeFocused()
    await expect(row(page, 'Stands for')).toHaveValue('stack:shop')
  }
  await done.click()
  await dialog(page).locator('[data-shape-options="close-without"]').click()
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect(JSON.stringify(await shape(page, id))).toBe(before)
})

interface Line {
  id: string
  label: string
}
const lineNamed = (page: Page, label: string) => page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.edges) as Line[]).find((each) => each.label === label)!.id, label)
const line = (page: Page, id: string) => page.evaluate((id) => window.__app.useDoc.getState().doc.edges[id] as Line, id)
const selectLine = (page: Page, id: string) => page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), id)
/** The connector of the example that wears the text "loads", from "Always-on agent" to the zone "Loaded on demand". */
const LOADS = 'loads'
/** A connector of the example that hands work on, from "Chat message" to "Slack": its tab "In a run" has "When". */
const HANDS_ON = 'e_chat_message_to_slack'

test('Enter on one connector opens its options: its text in hand, what it has on tabs; Enter, a word, Enter labels it in one step', async ({ page }) => {
  await openApp(page, SAMPLE)
  const id = await lineNamed(page, LOADS)
  await selectLine(page, id)
  await openByEnter(page)
  await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText(`${LOADS}: options`)
  await expect(dialog(page)).toContainText('Always-on agent to Loaded on demand')
  const text = dialog(page).locator('[data-part~="label"] textarea')
  await expect(text).toBeFocused()
  expect(await text.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, LOADS.length])
  await expect(dialog(page).getByRole('tab')).toHaveText(['In a run', 'Explanation', 'Decisions (0)', 'Look', 'Where it attaches'])
  // The rows of "Look" are the right bar's own, word for word.
  await tab(page, 'Look').click()
  const labels = (root: Locator) => root.locator('[data-part~="line"] .k-field__label').allTextContents()
  expect(await labels(dialog(page))).toEqual(await labels(page.getByTestId('inspector')))
  expect((await labels(dialog(page))).slice(0, 3)).toEqual(['Path', 'Line', 'Dashes'])
  await text.focus()
  const steps = await undoSteps(page)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('approved')
  await page.keyboard.press('Enter')
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect((await line(page, id)).label).toBe('approved')
  expect(await undoSteps(page)).toBe(steps + 1)
  expect((await ui<{ edgeIds: string[] }>(page, 'selection')).edgeIds).toEqual([id])
  expect(await ui(page, 'editing')).toBeNull()
})

test('a question about a name its field refuses goes with the field, when a press on another row leaves it and the name goes', async ({ page }) => {
  await openApp(page, SAMPLE)
  await selectLine(page, HANDS_ON)
  await openByEnter(page)
  await tab(page, 'In a run').click()
  await dialog(page).locator('[aria-label="When"]').click()
  await page.getByRole('option', { name: /Another way/ }).click()
  const name = dialog(page).getByLabel('Name of another way it can end')
  await name.fill('no/way!')
  await dialog(page).locator('[data-shape-options="done"]').click()
  const asks = dialog(page).locator('[data-shape-options="asks"]')
  await expect(asks).toContainText('does not take what you typed.')
  // The strip of tabs is a row of the dialog: the field is left as in the right bar, and drops what it refused.
  await tab(page, 'In a run').click()
  await expect(name).toHaveCount(0)
  await expect(asks).toBeEmpty()
  expect(await ui(page, 'dialog')).toBe(OPTIONS)
})

test('a connector’s options close at one press on a shape, which is then selected; in Basic they have the data flow and nothing of a run', async ({ page }) => {
  await openApp(page, `${SAMPLE}&app=basic`)
  const id = await lineNamed(page, LOADS)
  await selectLine(page, id)
  await openByEnter(page)
  await expect(dialog(page).getByRole('tab')).toHaveText(['Explanation', 'Look', 'Where it attaches', 'Data flow'])
  await tab(page, 'Data flow').click()
  await expect(dialog(page).locator('[data-part~="flow"] .k-field__label').first()).toHaveText('Carries data')
  const other = await pressOn(page, 'Webhook')
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
  expect(await selected(page)).toEqual([other])
})

test('in Basic it has the parts Basic has and nothing of a run, and the data flow is set by keys alone', async ({ page }) => {
  await openApp(page, `${SAMPLE}&app=basic`)
  const id = await named(page, 'Product')
  await select(page, [id])
  await openByEnter(page)
  await expect(dialog(page).getByRole('tab')).toHaveText(['Explanation', 'Look', 'Diagram inside', 'Place', 'Data flow'])
  // Tab to the strip, End to "Data flow", Tab and Tab to "Role", Enter, Down, Enter, Esc.
  await page.keyboard.press('Tab')
  await page.keyboard.press('End')
  await expect(tab(page, 'Data flow')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(row(page, 'Role')).toBeFocused()
  const before = (await shape(page, id)).sim?.role
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await shape(page, id)).sim?.role).not.toBe(before)
  await page.keyboard.press('Escape')
  await expect.poll(() => ui(page, 'dialog')).toBeNull()
})

/** Where the app says a thing: a pop-up in the classic UI, the words of the line at the top in the simple UI. */
const VOICE = '.chrome-toast, [data-testid="lean-said"] .lean-said__words'

for (const shell of ['classic', 'simple'] as const) {
  test(`${shell} UI: Enter with two connectors selected opens nothing and says why, in the sentence the greyed row wears in the list of commands`, async ({ page }) => {
    await openApp(page, shell === 'simple' ? `${SAMPLE}&shell=lean` : SAMPLE)
    const two = [await lineNamed(page, LOADS), HANDS_ON]
    await page.evaluate((ids) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ids }), two)
    await page.keyboard.press('Enter')
    const [{ message }] = await ui<Array<{ message: string }>>(page, 'toasts')
    await expect(page.locator(VOICE).filter({ hasText: message })).toHaveCount(1)
    expect(await ui(page, 'dialog')).toBeNull()
    expect((await ui<{ edgeIds: string[] }>(page, 'selection')).edgeIds).toEqual(two)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('options')
    const row = page.locator('.palette__rows [role="option"]').filter({ hasText: /^Options…/ })
    await expect(row).toBeVisible()
    await expect(row).toHaveAttribute('aria-disabled', 'true')
    await expect(row).toContainText(message)
  })
}
