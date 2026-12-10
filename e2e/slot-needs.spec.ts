import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ADD_A_NEED, HOW_MANY, removeNeed } from '../src/ui/definition/words.ts'
import { PART, PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/*
 * WHAT A SLOT NEEDS, SAID IN THE SIDE PANEL WITH NO KEY TYPED. A slot is a shape that says what it is (its fact
 * `is`): here two shapes of the small example are made slots, a merge gate and a durable store. With a slot
 * selected the right bar has one part more, "What it needs", in AI factory and in Basic: a gate's first row asks
 * who decides; "Add a need" lists what that kind of slot can be asked for, by name; what is picked or typed is
 * kept as a fact of the shape, and the factory as text says it. The dialog of the slot's options opens on a tab
 * of that name. In the simple UI the pressed slot has the word on its tool line. A shape that is no slot shows
 * none of it. By a real pointer and real keys, at 1280 x 720. Words of the app are read from their file; the
 * names of the needs are the map's.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=tiny&mode=2d'
/** The shapes of the small example: the first stays as it is, the second is made a merge gate, the third a durable store. */
const PLAIN = 'n_a'
const GATE = 'n_b'
const STORE = 'n_c'
const NEEDS = PART_TITLE.needs
const INTERFACES = [
  { name: 'AI factory', app: 'factory' },
  { name: 'Basic', app: 'basic' },
] as const

/** Opens the example and makes two of its shapes slots, each by saying what it is. */
async function openWithSlots(page: Page, query: string): Promise<void> {
  const errors = await openApp(page, `${query}&${EXAMPLE}`)
  await page.evaluate(
    ([gate, store]) => {
      const { updateNode } = window.__app.useDoc.getState()
      updateNode(gate, { label: 'Merge gate', factory: { facts: { is: 'gate-merge' } } })
      updateNode(store, { label: 'Uploads', factory: { facts: { is: 'durable-store' } } })
    },
    [GATE, STORE],
  )
  expect(errors).toEqual([])
}

/** One press on a shape, where the stage draws it. */
async function pressOn(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds).toEqual([id])
}

const facts = (page: Page, id: string) => page.evaluate((shape) => (window.__app.useDoc.getState().doc.nodes[shape] as { factory?: { facts?: Record<string, string> } }).factory?.facts ?? null, id)
/** The factory as text, as an agent reads the drawing. */
const outline = (page: Page) => page.evaluate(async () => (await window.__app.exportApi.exportDiagram('md', { what: 'factory' })).blob.text())
const bar = (page: Page): Locator => page.getByTestId('inspector')
/** The part "What it needs" inside a view of what a shape has. */
const part = (view: Locator): Locator => view.locator(`[data-part="${PART.needs}"]`)
/** The row of the part under that name. */
const row = (view: Locator, name: string): Locator => part(view).locator('.k-field', { has: view.page().locator('.k-field__label', { hasText: new RegExp(`^${name}$`) }) })
const sections = (page: Page) => bar(page).locator('.k-section:not(.insp-off) .k-section__name').allTextContents()

/** Picks an entry of a row's list. */
async function pick(view: Locator, name: string, words: string): Promise<void> {
  await row(view, name).getByRole('combobox').click()
  await view.page().getByRole('option', { name: words, exact: true }).click()
}

/** Picks a need from the list of "Add a need" and types its value into the row that comes. */
async function addNeed(view: Locator, name: string, value: string): Promise<void> {
  const page = view.page()
  await part(view).getByRole('button', { name: ADD_A_NEED }).click()
  await page.locator('.k-menu').getByRole('menuitem', { name }).click()
  // The row stands at once, the keyboard in its field.
  await expect(row(view, name).getByRole('textbox')).toBeFocused()
  await page.keyboard.type(value)
  await page.keyboard.press('Enter')
}

for (const { name, app } of INTERFACES) {
  test(`${name}: a selected merge gate has the part "${NEEDS}" right under the explanation; who decides is picked there, kept as a fact of the shape, and the factory as text says it`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, GATE)
    expect((await sections(page)).slice(0, 2)).toEqual(['Explanation', NEEDS])
    await expect(part(bar(page)).locator('.k-field__label')).toHaveText(['Who decides', HOW_MANY])
    await pick(bar(page), 'Who decides', 'A person')
    await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.mode': 'human-approves' })
    expect(await outline(page)).toContain('needs.mode: human-approves')
    // With a person on exception the next row asks when a person is asked.
    await pick(bar(page), 'Who decides', 'A person, on exception')
    await expect(part(bar(page)).locator('.k-field__label')).toHaveText(['Who decides', 'When a person is asked', HOW_MANY])
    await expect(row(bar(page), 'Who decides').getByRole('combobox')).toHaveText('A person, on exception')
  })

  test(`${name}: a durable store gains the need "Egress cost" from the list of "${ADD_A_NEED}", with the value none, and no key is typed; its cross takes the need off`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, STORE)
    await expect(part(bar(page)).locator('.k-field__label')).toHaveText([HOW_MANY])
    await addNeed(bar(page), 'Egress cost', 'none')
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.egress-cost': 'none' })
    await expect(part(bar(page)).locator('.k-field__label')).toHaveText(['Egress cost', HOW_MANY])
    expect(await outline(page)).toContain('needs.egress-cost: none')
    await part(bar(page)).getByRole('button', { name: removeNeed('Egress cost') }).click()
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store' })
    await expect(part(bar(page)).locator('.k-field__label')).toHaveText([HOW_MANY])
  })

  test(`${name}: a shape that is no slot has no such part, alone or selected with a slot; the options of a slot open on a tab "${NEEDS}", and a pick there is kept`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, PLAIN)
    await expect(part(bar(page))).toHaveCount(0)
    expect(await sections(page)).not.toContain(NEEDS)
    await page.evaluate((ids) => window.__app.useUI.getState().select({ nodeIds: ids, edgeIds: [] }), [PLAIN, STORE])
    await expect(bar(page).locator('.insp__title')).toHaveText('2 shapes')
    await expect(part(bar(page))).toHaveCount(0)
    // The options of the store open on the tab, their first: no other tab was shown on this page before.
    await pressOn(page, STORE)
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByTestId('shape-options')).toBeVisible()
    await expect(dialog.getByRole('tab').first()).toHaveText(NEEDS)
    await expect(dialog.getByRole('tab', { selected: true })).toHaveText(NEEDS)
    await pick(dialog, HOW_MANY, 'Several side by side')
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', arity: 'set' })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    // The options of the plain shape have no such tab.
    await pressOn(page, PLAIN)
    await page.keyboard.press('Enter')
    await expect(dialog.getByTestId('shape-options')).toBeVisible()
    await expect(dialog.getByRole('tab', { name: NEEDS, exact: true })).toHaveCount(0)
  })

  test(`the simple UI, ${name}: a pressed slot has the word "${NEEDS}" before "${PART_TITLE.colours}" on its tool line; it opens the part above the line, where a need is added from the list and the panel stays; a shape that is no slot has no such word`, async ({ page }) => {
    await openWithSlots(page, `shell=lean&app=${app}`)
    const words = page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"] button')
    await pressOn(page, PLAIN)
    await expect(words.filter({ hasText: PART_TITLE.colours })).toHaveCount(1)
    await expect(words.filter({ hasText: NEEDS })).toHaveCount(0)
    await pressOn(page, STORE)
    const said = await words.allTextContents()
    expect(said.indexOf(NEEDS)).toBe(said.indexOf(PART_TITLE.colours) - 1)
    await words.filter({ hasText: NEEDS }).click()
    const panel = page.locator('.lean-part')
    await expect(panel).toHaveAttribute('aria-label', NEEDS)
    await expect(part(panel).locator('.k-field__label')).toHaveText([HOW_MANY])
    await addNeed(panel, 'Egress cost', 'none')
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.egress-cost': 'none' })
    await expect(part(panel).locator('.k-field__label')).toHaveText(['Egress cost', HOW_MANY])
  })
}
