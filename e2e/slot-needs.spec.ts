import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { createServer } from 'vite'
import { FIRST_DRAWING } from '../src/definition/kept/firstDrawing.ts'
import { SECOND_DRAWING } from '../src/definition/kept/secondDrawing.ts'
import { conditionSays } from '../src/ui/definition/conditionWords.ts'
import { SAVE_HINT, SAVE_TITLE } from '../src/ui/definition/saveWords.ts'
import { ADD, ADD_A_CONDITION, ADD_A_NEED, ANOTHER_NEED, HOW_MANY, KEY, KEY_NAME, MORE_NEEDS, NO, REMOVE_CONDITION, TIME_WORDS, YES, removeNeed, removeWord } from '../src/ui/definition/words.ts'
import { PART, PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openByKeys, said as message, tabs } from './fileKit.ts'
import { openApp, shapeOnPage, ui } from './helpers.ts'

/*
 * WHAT A SLOT NEEDS, SAID IN THE SIDE PANEL WITH NO KEY TYPED. A slot is a shape that says what it is (its fact
 * `is`): here two shapes of the small example are made slots, a merge gate and a durable store. With a slot
 * selected the right bar has one part more, "What it needs", in AI factory and in Basic: a gate's first row asks
 * who decides; "Add a need" lists what that kind of slot can be asked for, by name; what is picked or typed is
 * kept as a fact of the shape, and the factory as text says it. The dialog of the slot's options opens on a tab
 * of that name. In the simple UI the pressed slot has the word on its tool line. A shape that is no slot shows
 * none of it. A need that is a list with no words of the map takes a word that no list offers, typed into its
 * field: the word stays through the saved definition file and back, at the usual and at the largest text. By a
 * real pointer and real keys, at 1280 x 720. Words of the app are read from their file; the names of the needs
 * are the map's.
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

/** Picks a need from the list of "Add a need": its row stands at once. */
async function pickNeed(view: Locator, name: string): Promise<void> {
  await part(view).getByRole('button', { name: ADD_A_NEED }).click()
  await view.page().locator('.k-menu').getByRole('menuitem', { name }).click()
}

/** Picks a need from the list of "Add a need" and types its value into the row that comes. */
async function addNeed(view: Locator, name: string, value: string): Promise<void> {
  const page = view.page()
  await pickNeed(view, name)
  // The keyboard is in the row's field.
  await expect(row(view, name).getByRole('textbox')).toBeFocused()
  await page.keyboard.type(value)
  await page.keyboard.press('Enter')
}

test(`Basic: a hairline closes the part "${NEEDS}" over the shape's own rows, which have no title of their own; a shape that is no slot has no part and no such line`, async ({ page }) => {
  await openWithSlots(page, 'app=basic')
  const ownRows = bar(page).locator('.insp__body > .insp-lead')
  const lineOver = () => ownRows.evaluate((rows) => getComputedStyle(rows).borderTopWidth)
  await pressOn(page, PLAIN)
  await expect(ownRows.locator('.k-field__label').first()).toHaveText('Kind')
  expect(await lineOver()).toBe('0px')
  await pressOn(page, STORE)
  await expect(part(bar(page))).toHaveCount(1)
  expect(await lineOver()).toBe('1px')
  // It is the panel's own line: the one that stands over every section.
  const [line, sections] = await bar(page).evaluate((panel) => ['.insp__body > .insp-lead', '.insp__body > .k-section'].map((block) => getComputedStyle(panel.querySelector(block)!).borderTopColor))
  expect(line).toBe(sections)
})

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

  test(`${name}: a second need is added while the keyboard is still in the field of the first: both have their rows, the keyboard in the second`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, STORE)
    await addNeed(bar(page), 'Egress cost', 'none')
    // Enter says the value and leaves the keyboard in that field: the next need is picked from there.
    await expect(row(bar(page), 'Egress cost').getByRole('textbox')).toBeFocused()
    await addNeed(bar(page), 'Retention', '30 d')
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.egress-cost': 'none', 'needs.retention': '30 d' })
    await expect(part(bar(page)).locator('.k-field__label')).toHaveText(['Egress cost', 'Retention', HOW_MANY])
    await expect(row(bar(page), 'Retention').getByRole('textbox')).toBeFocused()
  })

  test(`${name}: a need that is yes or no is picked as "${YES}" or "${NO}" and kept as true or false; a count is a number field that takes no comma, and a pasted 10,000 is ten thousand`, async ({ page, context }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, GATE)
    const view = bar(page)
    await pickNeed(view, 'Audit trail')
    const flag = row(view, 'Audit trail').getByRole('combobox')
    await expect(flag).toBeFocused()
    await expect(flag).toHaveText('Choose')
    await pick(view, 'Audit trail', YES)
    await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.audit-trail': 'true' })
    await pick(view, 'Audit trail', NO)
    await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.audit-trail': 'false' })
    await expect(flag).toHaveText(NO)
    await pickNeed(view, 'Approvers needed')
    const count = row(view, 'Approvers needed').getByRole('spinbutton')
    await expect(count).toBeFocused()
    // The comma is not typed: what is kept is the digits.
    await page.keyboard.type('1,5')
    await page.keyboard.press('Enter')
    await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.audit-trail': 'false', 'needs.quorum': '15' })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.evaluate(() => navigator.clipboard.writeText('10,000'))
    await count.press('ControlOrMeta+a')
    await count.press('ControlOrMeta+v')
    await expect(count).toHaveValue('10000')
    await page.keyboard.press('Enter')
    await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.audit-trail': 'false', 'needs.quorum': '10000' })
    expect(await outline(page)).toContain('needs.quorum: 10000')
    // What is no count is not pasted: the field shows what stood.
    await page.evaluate(() => navigator.clipboard.writeText('1,5'))
    await count.press('ControlOrMeta+a')
    await count.press('ControlOrMeta+v')
    await expect(count).toHaveValue('10000')
  })

  test(`${name}: an amount is a number with its unit beside it: a number typed is kept with the unit that the list shows, a unit picked is kept with the number, an amount typed whole is kept as a file writes it, 1,000 is not taken, and the definition file says what the row shows`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, STORE)
    const view = bar(page)
    const point = row(view, 'Recovery point')
    const number = point.getByRole('textbox')
    const kept = (amount: string) => expect.poll(async () => (await facts(page, STORE))?.['needs.recovery-point']).toBe(amount)
    /** Types over what the number's field holds and hands it over. */
    const typeOver = async (text: string) => {
      await number.click()
      await number.press('ControlOrMeta+a')
      await page.keyboard.type(text)
      await page.keyboard.press('Enter')
    }
    await pickNeed(view, 'Recovery point')
    // The keyboard is in the number's field, and the list reads the unit of the need's example.
    await expect(number).toBeFocused()
    await expect(point.getByRole('combobox')).toHaveText(TIME_WORDS.s)
    // The list stands beside the number, on its line.
    const [field, list] = [await number.boundingBox(), await point.getByRole('combobox').boundingBox()]
    expect(list!.x).toBeGreaterThanOrEqual(field!.x + field!.width)
    expect(Math.abs(list!.y - field!.y)).toBeLessThan(field!.height)
    await page.keyboard.type('45')
    await page.keyboard.press('Enter')
    await kept('45 s')
    await pick(view, 'Recovery point', TIME_WORDS.min)
    await kept('45 min')
    await expect(number).toHaveValue('45')
    await point.getByRole('radio', { name: 'none' }).click()
    await kept('none')
    await expect(number).toHaveValue('')
    await typeOver('2')
    await kept('2 min')
    await typeOver('0.5 h')
    await kept('0.5 h')
    await expect(point.getByRole('combobox')).toHaveText(TIME_WORDS.h)
    // What is no amount is not taken: the field shows what stood.
    await typeOver('1,000')
    await expect(number).toHaveValue('0.5')
    await kept('0.5 h')
    // A need of one unit has no list: the unit stands in words after the number.
    await pickNeed(view, 'Egress cost')
    const cost = row(view, 'Egress cost')
    await expect(cost.getByRole('textbox')).toBeFocused()
    await expect(cost.getByRole('combobox')).toHaveCount(0)
    await expect(cost).toContainText('USD per GB')
    await page.keyboard.type('0.1')
    if (app === 'factory') {
      // The key of the list of commands hands the typed number over, as Enter does: the file says what the rows show.
      const { text } = await saveDefinitionByKeys(page)
      expect(text).toContain('recovery-point: 0.5 h')
      expect(text).toContain('egress-cost: 0.1 USD per GB')
    } else await page.keyboard.press('Enter')
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.recovery-point': '0.5 h', 'needs.egress-cost': '0.1 USD per GB' })
  })

  test(`${name}: a need that is a list is said word by word: a durable store gains two words of "API contract" by the pointer, each a chip, and one is crossed by keys alone; a word of "Platforms" is added by keys alone`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, STORE)
    const view = bar(page)
    // The button's look puts a plus before its word, and a browser counts the plus into its name.
    const addOf = (name: string) => row(view, name).getByRole('button', { name: new RegExp(`${ADD}$`) })
    const chips = (name: string) => row(view, name).locator('.bf-chip > span')
    await pickNeed(view, 'API contract')
    await expect(addOf('API contract')).toBeFocused()
    await addOf('API contract').click()
    await expect(page.locator('.k-menu').first().locator('.k-menu__label')).toHaveText(['s3', 'posix'])
    await page.getByRole('menuitem', { name: 'posix' }).click()
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.api-compat': '[posix]' })
    await addOf('API contract').click()
    await page.getByRole('menuitem', { name: 's3' }).click()
    await expect(chips('API contract')).toHaveText(['posix', 's3'])
    expect(await outline(page)).toContain('needs.api-compat: [posix, s3]')
    // Every word is said: "Add" rests, and the keyboard is on the cross of the last word.
    await expect(addOf('API contract')).toBeDisabled()
    await expect(row(view, 'API contract').getByRole('button', { name: removeWord('s3') })).toBeFocused()
    // By keys alone: back to the cross of the first word; Enter takes that word off, and the keyboard is on the cross that follows.
    await page.keyboard.press('Shift+Tab')
    await expect(row(view, 'API contract').getByRole('button', { name: removeWord('posix') })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(chips('API contract')).toHaveText(['s3'])
    await expect(row(view, 'API contract').getByRole('button', { name: removeWord('s3') })).toBeFocused()
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.api-compat': '[s3]' })
    // A list under "More needs", by keys alone from its row on: Enter opens the list of "Add", the arrow goes to its second word, Enter says it; the row stands and the keyboard is on "Add" again.
    await part(view).getByRole('button', { name: ADD_A_NEED }).click()
    await page.getByRole('menuitem', { name: MORE_NEEDS }).hover()
    await page.getByRole('menuitem', { name: 'Platforms' }).click()
    await expect(addOf('Platforms')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('.k-menu').first().locator('.k-menu__label')).toHaveText(['linux-x64', 'linux-arm64', 'macos', 'windows', 'gpu'])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(chips('Platforms')).toHaveText(['linux-arm64'])
    await expect(addOf('Platforms')).toBeFocused()
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.api-compat': '[s3]', 'needs.platforms': '[linux-arm64]' })
    expect(await outline(page)).toContain('needs.platforms: [linux-arm64]')
  })

  test(`${name}: "${ADD_A_NEED}" lists a gate's own needs, then "${MORE_NEEDS}" and "${ANOTHER_NEED}"; a word under "${MORE_NEEDS}" is picked from its list, by the pointer and by keys alone`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, GATE)
    const view = bar(page)
    const add = part(view).getByRole('button', { name: ADD_A_NEED })
    await add.click()
    await expect(page.locator('.k-menu').first().locator('.k-menu__label')).toHaveText(['When a person is asked', 'Approver', 'Approvers needed', 'Longest wait', 'Audit trail', MORE_NEEDS, ANOTHER_NEED])
    await page.getByRole('menuitem', { name: MORE_NEEDS }).hover()
    await page.getByRole('menuitem', { name: 'Licence' }).click()
    await expect(row(view, 'Licence').getByRole('combobox')).toBeFocused()
    await pick(view, 'Licence', 'copyleft')
    await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.licence': 'copyleft' })
    // By keys alone: the list's last row but one is "More needs"; the right arrow opens it, letters find a need, and a letter picks its word.
    await add.press('Enter')
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.type('tenancy')
    await page.keyboard.press('Enter')
    await expect(row(view, 'Tenancy').getByRole('combobox')).toBeFocused()
    await page.keyboard.type('d')
    await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.licence': 'copyleft', 'needs.tenancy': 'dedicated' })
    await expect(part(view).locator('.k-field__label')).toHaveText(['Who decides', 'Licence', 'Tenancy', HOW_MANY])
    expect(await outline(page)).toContain('needs.tenancy: dedicated')
  })

  test(`${name}: a need typed by hand under "${KEY}" is added when the keyboard leaves its row with both fields filled: a press elsewhere does not lose it`, async ({ page }) => {
    await openWithSlots(page, `app=${app}`)
    await pressOn(page, STORE)
    const view = bar(page)
    await pickNeed(view, ANOTHER_NEED)
    const typed = part(view).getByRole('textbox', { name: KEY_NAME })
    await expect(typed).toBeFocused()
    await expect(typed).toHaveAttribute('placeholder', KEY)
    await page.keyboard.type('Max object size')
    await page.keyboard.press('Tab')
    await page.keyboard.type('5 GB')
    // Between the row's two fields nothing is added; a press on the panel's title, which takes no keyboard, leaves the row.
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store' })
    await view.locator('.insp__title').click()
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.max-object-size': '5 GB' })
    await expect(part(view).locator('.k-field__label')).toHaveText(['max-object-size', HOW_MANY])
    await expect(typed).toHaveCount(0)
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

test(`a merge gate at which a person is asked on exception: "${ADD_A_CONDITION}" adds "${conditionSays('change-size')}" with 400, kept as one fact as a definition file writes it; its cross, pressed by a key, takes the fact off`, async ({ page }) => {
  await openWithSlots(page, 'app=factory')
  await pressOn(page, GATE)
  await pick(bar(page), 'Who decides', 'A person, on exception')
  const asked = row(bar(page), 'When a person is asked')
  await asked.getByRole('button', { name: ADD_A_CONDITION }).click()
  await page.locator('.k-menu').getByRole('menuitem', { name: conditionSays('change-size') }).click()
  // The keyboard is in the value of the row that came.
  await expect(asked.getByRole('textbox')).toBeFocused()
  await page.keyboard.type('400')
  await page.keyboard.press('Enter')
  await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.mode': 'human-on-exception', 'needs.exception-rule.1': '{ when: change-size, above: 400 lines }' })
  // The cross is the next stop of Tab; pressed by a key it takes the fact off, and the keyboard stands on the button that adds.
  await asked.getByRole('textbox').focus()
  await page.keyboard.press('Tab')
  await expect(asked.getByRole('button', { name: REMOVE_CONDITION })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.mode': 'human-on-exception' })
  await expect(asked.getByRole('button', { name: ADD_A_CONDITION })).toBeFocused()
  // A level is picked from the list of the row that was just added: the row stays while its list is open.
  await asked.getByRole('button', { name: ADD_A_CONDITION }).click()
  await page.locator('.k-menu').getByRole('menuitem', { name: conditionSays('change-risk') }).click()
  await asked.getByRole('combobox').click()
  await page.getByRole('option', { name: 'high', exact: true }).click()
  await expect.poll(() => facts(page, GATE)).toEqual({ is: 'gate-merge', 'needs.mode': 'human-on-exception', 'needs.exception-rule.1': '{ when: change-risk, at-least: high }' })
})

/*
 * THE DRAWING AS A DEFINITION FILE. The drawing of the kept file is made from its one list of operations; the
 * list of commands is opened by its key, "save definition" is typed and Enter saves. A scripted browser has no
 * dialog that asks where a file goes, so the file is a download: its name and its bytes are held, and the
 * message. Then a plain Slot is added and the command is run again.
 */
const KEPT_FILE = readFileSync(new URL('../src/definition/kept/first.definition.yaml', import.meta.url), 'utf8')
/** The same drawing with two standing checks and the binding-change gate, and its file. */
const SECOND_KEPT_FILE = readFileSync(new URL('../src/definition/kept/second.definition.yaml', import.meta.url), 'utf8')
const FILE_NAME = 'city-bikes.definition.yaml'
const DOWNLOADED = `Downloaded “${FILE_NAME}”: 6 slots and 1 form.`
/** A slot that does not say what it is, beside the kept drawing. */
const PLAIN_SLOT = { op: 'addShape', id: 'plain', concept: 'abstract-slot', label: 'Rentals copy', position: { x: 900, z: 300 } }

/** The drawing that these operations make on an empty one, made in this test's own process: Vite loads the door, which reads the shapes' catalogue. */
async function drawingOf(ops: readonly unknown[]): Promise<unknown> {
  const vite = await createServer({ appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const { applyOps } = (await vite.ssrLoadModule('/src/api/ops.ts')) as { applyOps: (doc: unknown, ops: readonly unknown[]) => { doc: unknown } }
    const { createDocument } = (await vite.ssrLoadModule('/src/model/defaults.ts')) as { createDocument: () => unknown }
    return applyOps(createDocument(), ops).doc
  } finally {
    await vite.close()
  }
}

/** Opens the list of commands by its key, types the words and presses Enter on the first row; answers the file that this saves. */
async function saveDefinitionByKeys(page: Page): Promise<{ name: string; text: string }> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type('save definition')
  const first = page.getByRole('option').first()
  await expect(first).toContainText(SAVE_TITLE)
  await expect(first).toContainText(SAVE_HINT)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') }
}

const drawingNow = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.nodes))

for (const { name, query, said } of [
  { name: 'AI factory', query: 'app=factory', said: '.chrome-toast__text' },
  { name: 'the simple UI', query: 'shell=lean&app=factory', said: '[data-testid="lean-said"] .lean-said__words' },
] as const) {
  test(`${name}: Ctrl+K, save definition, Enter saves the drawing as <factory>.definition.yaml: the file is the kept one to the letter, the message says how many slots it holds and, for a drawing with a slot that does not say what it is, one sentence with a count; the drawing is as it was`, async ({ page }) => {
    const errors = await openApp(page, `${query}&${EXAMPLE}`)
    const open = (doc: unknown) => page.evaluate((made) => window.__app.useDoc.getState().setDocument(made as never), doc)
    await open(await drawingOf(FIRST_DRAWING))
    expect(await saveDefinitionByKeys(page)).toEqual({ name: FILE_NAME, text: KEPT_FILE })
    await expect(page.locator(said).last()).toHaveText(DOWNLOADED)

    await open(await drawingOf([...FIRST_DRAWING, PLAIN_SLOT]))
    const before = await drawingNow(page)
    // One change that the file does not show, so that Undo has one step: the card a little to the north.
    await page.evaluate(() => window.__app.useDoc.getState().updateNode('card', { position: { x: 0, z: -400 } }))
    const changed = await drawingNow(page)
    expect(await saveDefinitionByKeys(page)).toEqual({ name: FILE_NAME, text: KEPT_FILE })
    await expect(page.locator(said).last()).toHaveText(`${DOWNLOADED} 1 thing is not in the file: "Rentals copy" does not say what it is.`)

    expect(await drawingNow(page)).toBe(changed)
    await page.keyboard.press('Control+z')
    await expect.poll(() => drawingNow(page)).toBe(before)
    expect(errors).toEqual([])
  })

  test(`${name}: Ctrl+K, save definition, Enter saves a drawing with standing checks and a binding-change gate: the file is the second kept one to the letter and the message counts the standing checks; the drawing is as it was`, async ({ page }) => {
    const errors = await openApp(page, `${query}&${EXAMPLE}`)
    await page.evaluate((made) => window.__app.useDoc.getState().setDocument(made as never), await drawingOf(SECOND_DRAWING))
    const before = await drawingNow(page)
    // One change that the file does not show, so that Undo has one step: the card a little to the north.
    await page.evaluate(() => window.__app.useDoc.getState().updateNode('card', { position: { x: 0, z: -400 } }))
    const changed = await drawingNow(page)
    expect(await saveDefinitionByKeys(page)).toEqual({ name: FILE_NAME, text: SECOND_KEPT_FILE })
    await expect(page.locator(said).last()).toHaveText(`Downloaded “${FILE_NAME}”: 7 slots, 1 form and 2 standing checks.`)

    expect(await drawingNow(page)).toBe(changed)
    await page.keyboard.press('Control+z')
    await expect.poll(() => drawingNow(page)).toBe(before)
    expect(errors).toEqual([])
  })
}

test('on a drawing that holds no slot the command writes no file and says which shapes are slots', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('save definition')
  await expect(page.getByRole('option').first()).toContainText(SAVE_TITLE)
  await page.keyboard.press('Enter')
  await expect(page.locator('.chrome-toast__text').last()).toHaveText('This drawing holds no slot. The shapes of "Abstract bindings" are slots.')
  expect(errors).toEqual([])
})

/*
 * A WORD THAT NO LIST OFFERS. "Region" is a need of every slot, under "More needs": a list for which the map
 * closes no words, so its row has a short field in the place of the list of "Add". A made-up word is typed
 * there; the definition file that is saved says it, and the file opened again holds it. At the usual text of the
 * interface and at the largest; the row is counted in px against the right bar.
 */
const OWN_WORD = 'larch-basin'
const TEXT_SIZE = 'superglass.textSize'
/** The saved file is opened again under a name of its own: the message of the download says the name it was saved under. */
const AGAIN = 'uploads-again.definition.yaml'
const opened = (file: string): string => `Opened “${file}” as a new diagram, in Superglass's own colours. The factory definition file stays as it is.`
/** The shape of that name in the drawing in front. */
const shapeNamed = (page: Page, label: string) => page.evaluate((name) => Object.entries(window.__app.useDoc.getState().doc.nodes).find(([, shape]) => (shape as { label?: string }).label === name)?.[0], label)
const rightEdge = (thing: Locator) => thing.evaluate((box) => box.getBoundingClientRect().right)
/** Where the right bar stops showing what stands in it: the least right edge of the bar and of every box, from this one up to it, that cuts what is wider than itself. */
const shownTo = (from: Locator) =>
  from.evaluate((first) => {
    const panel = first.closest('[data-testid="inspector"]')!
    let edge = panel.getBoundingClientRect().right
    for (let box = first.parentElement!; box !== panel; box = box.parentElement!) if (getComputedStyle(box).overflowX !== 'visible') edge = Math.min(edge, box.getBoundingClientRect().left + box.clientLeft + box.clientWidth)
    return edge
  })
/** How wide what stands in each box is, from this one up to the right bar, and how far those boxes are scrolled sideways, added up. */
const sideways = (from: Locator) =>
  from.evaluate((first) => {
    const panel = first.closest('[data-testid="inspector"]')
    const wide: number[] = []
    let scrolled = 0
    for (let box: Element | null = first; box !== null; box = box === panel ? null : box.parentElement) {
      wide.push(box.scrollWidth)
      scrolled += box.scrollLeft
    }
    return { wide, scrolled }
  })

for (const { step } of [TEXT_STEPS[0], TEXT_STEPS.at(-1)!]) {
  test(`AI factory, interface text ${step}%: a durable store gains "Region" from "${MORE_NEEDS}"; a word that no list offers is typed into its field and Enter says it: a chip, a fact of the shape, a line of the factory as text and of the saved definition file; the file opened again holds the fact and shows the chip; the field, "${ADD}" and the chip stand inside the right bar, which scrolls nothing sideways`, async ({ page }) => {
    await page.addInitScript(([key, kept]) => window.localStorage.setItem(key, JSON.stringify({ step: kept })), [TEXT_SIZE, step] as const)
    await openWithSlots(page, 'app=factory')
    await pressOn(page, STORE)
    const region = row(bar(page), 'Region')
    const field = region.getByRole('textbox')
    const chips = region.locator('.bf-chip > span')
    const before = await sideways(part(bar(page)))
    await part(bar(page)).getByRole('button', { name: ADD_A_NEED }).click()
    await page.getByRole('menuitem', { name: MORE_NEEDS }).hover()
    // By its whole name: the words of another need end in "region".
    await page.getByRole('menuitem', { name: /^Region( |$)/ }).click()
    // The keyboard is in the row's field, and the row has no list to open.
    await expect(field).toBeFocused()
    await expect(region.locator('[aria-haspopup]')).toHaveCount(0)
    await page.keyboard.type(OWN_WORD)
    await page.keyboard.press('Enter')
    await expect(chips).toHaveText([OWN_WORD])
    await expect(field).toHaveValue('')
    await expect.poll(() => facts(page, STORE)).toEqual({ is: 'durable-store', 'needs.region': `[${OWN_WORD}]` })
    expect(await outline(page)).toContain(`needs.region: [${OWN_WORD}]`)
    const edge = await shownTo(region)
    for (const thing of [field, region.getByRole('button', { name: ADD, exact: true }), region.locator('.bf-chip')]) expect(await rightEdge(thing)).toBeLessThanOrEqual(edge)
    // Nothing round the part is wider for the row, and nothing is scrolled sideways.
    expect(await sideways(part(bar(page)))).toEqual({ wide: before.wide, scrolled: 0 })

    const drawing = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    const saved = await saveDefinitionByKeys(page)
    expect(saved.text.split('\n')).toContain(`product: { uploads: { is: durable-store, needs: { region: [${OWN_WORD}] } } }`)

    // File, Open diagram: the saved file stands in a tab of its own, in front.
    await openByKeys(page, AGAIN, saved.text)
    await expect(message(page, 'full', AGAIN)).toContainText(opened(AGAIN), { timeout: 60_000 })
    expect(await tabs(page)).toEqual([drawing, `${drawing} 2*`])
    const again = await shapeNamed(page, 'Uploads')
    expect(again).not.toBe(STORE)
    await expect.poll(async () => (await facts(page, again!))?.['needs.region']).toBe(`[${OWN_WORD}]`)
    await pressOn(page, again!)
    await expect(chips).toHaveText([OWN_WORD])
  })
}
