import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * Help, its last row: the dialog that says what a person can add of their own.
 *
 * Opened from Help and from the list of commands, in the full and in the simple interface. Four rows, each with
 * one button that opens where its last step is done and a quiet one that copies three lines for an agent; the name of a row opens it to its examples and to what
 * it cannot be; Escape closes and the focus comes back; nothing of the dialog is in the page before it is asked for.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const COMMAND = 'help.extend'
const FULL = 'sample=tiny&mode=2d'
const SIMPLE = 'shell=lean&app=basic&sample=tiny&mode=2d'

const GUIDE = '[data-extend-guide]'
const ROWS = `${GUIDE} [data-extend-way]`
const MENU_ROW = '.k-menu__item'
const TOP = '[data-testid="lean-top"]'
const dialog = (page: Page) => page.getByRole('dialog')
const field = (page: Page) => page.getByRole('combobox', { name: 'Find a command' })
const openDialog = (page: Page) => page.evaluate(() => window.__app.useUI.getState().dialog as string | null)

/** A command's title, read from the command and never typed. */
const titleOf = (page: Page, id: string): Promise<string> =>
  page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)

/** What has the focus, as one word a failure can say: the element, its label and its command. */
const focused = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const el = document.activeElement
    return el === null || el === document.body ? 'nothing' : `${el.tagName.toLowerCase()} ${el.getAttribute('aria-label') ?? el.textContent?.trim() ?? ''}`.trim()
  })

/** Help in the menu bar, open. */
async function openHelp(page: Page): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Help', exact: true }).click()
  await expect(page.locator(`${MENU_ROW}[data-menu-command="${COMMAND}"]`)).toBeVisible()
}

/** The list of commands, open, with something typed. */
async function typeInList(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(field(page)).toBeFocused()
  await field(page).fill(typed)
}

/** The dialog stands with its four rows. */
async function guideStands(page: Page): Promise<void> {
  await expect(dialog(page)).toBeVisible()
  await expect(page.locator(ROWS)).toHaveCount(4)
  expect(await openDialog(page)).toBe('extendGuide')
}

test('nothing of the dialog is in the page before it is asked for; Help ends with its row, which opens it; Escape closes it and the keyboard is back with the stage', async ({ page }) => {
  const errors = await openApp(page, FULL)
  const title = await titleOf(page, COMMAND)
  await expect(page.locator(GUIDE)).toHaveCount(0)
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)

  await openHelp(page)
  const rows = page.getByRole('menu').last().getByRole('menuitem')
  await expect(rows.last()).toHaveText(title)
  await rows.last().click()
  await guideStands(page)
  await expect(dialog(page).getByRole('heading', { name: title, exact: true })).toBeVisible()
  // The focus is in the dialog, on Close.
  expect(await focused(page)).toBe('button Close')

  await page.keyboard.press('Escape')
  await expect(page.locator(GUIDE)).toHaveCount(0)
  expect(await openDialog(page)).toBe(null)
  // Opened by the pointer, it leaves the keyboard with the stage, as every window of the app does.
  expect(await focused(page)).toBe('nothing')
  expect(errors).toEqual([])
})

test('the four rows are the pack and the three kinds, each with its name, which opens it, and its two buttons; Tab reaches every button and stays in the dialog', async ({ page }) => {
  const errors = await openApp(page, FULL)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  expect(await page.locator(ROWS).evaluateAll((rows) => rows.map((row) => [row.getAttribute('data-extend-way'), row.querySelectorAll('button').length]))).toEqual([
    ['pack', 3],
    ['view', 3],
    ['icons', 3],
    ['rule', 3],
  ])
  // The row of the pack names no chat: the agent of the chat writes no file.
  await expect(page.locator(`${ROWS}[data-extend-way="pack"]`)).not.toContainText(/chat/i)
  for (const kind of ['view', 'icons', 'rule']) await expect(page.locator(`${ROWS}[data-extend-way="${kind}"] .xg__who`)).toContainText('Ask in the chat: ')

  const reached = new Set<string>()
  for (let press = 0; press < 16; press++) {
    await page.keyboard.press('Tab')
    reached.add(await focused(page))
    expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), 'the focus stays in the dialog').toBe(true)
  }
  const doors = await page.locator(`${ROWS} button`).evaluateAll((buttons) => buttons.map((button) => `button ${button.getAttribute('aria-label') ?? button.textContent?.trim()}`))
  expect(doors).toHaveLength(12)
  for (const door of [...doors, 'button Close']) expect([...reached], door).toContain(door)
  expect(errors).toEqual([])
})

test('each row’s button closes the dialog and opens where its last step is done: Settings at its icon packs for the pack, File, Extensions for a kind', async ({ page }) => {
  const errors = await openApp(page, FULL)
  const extensions = await titleOf(page, 'extend.manage')
  for (const way of ['pack', 'view', 'icons', 'rule']) {
    await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
    await guideStands(page)
    await page.locator(`${ROWS}[data-extend-way="${way}"] [data-extend-door]`).click()
    await expect(page.locator(GUIDE)).toHaveCount(0)
    if (way === 'pack') {
      await expect(page.getByRole('tab', { name: 'Icon packs', exact: true })).toHaveAttribute('aria-selected', 'true')
      expect(await openDialog(page)).toBe('settings')
    } else {
      await expect(dialog(page).getByRole('heading', { name: extensions, exact: true })).toBeVisible()
      expect(await openDialog(page)).toBe('extensions')
    }
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

test('each row’s quiet button copies three lines for an agent: what is asked, the page to read first, where it stops; it says “Copied” and keeps the focus', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page, FULL)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  const copies = page.locator(`${ROWS} [data-extend-copy]`)
  await expect(copies).toHaveCount(4)
  const copied: string[][] = []
  for (const at of [0, 1, 2, 3]) {
    const copy = copies.nth(at)
    await expect(copy).toHaveText('Copy the prompt')
    // By the keyboard, as by the pointer: the button holds the focus before and after.
    await copy.focus()
    await page.keyboard.press('Enter')
    await expect(copy).toHaveText('Copied')
    await expect(copy).toBeFocused()
    copied.push((await page.evaluate(() => navigator.clipboard.readText())).split('\n'))
  }
  for (const lines of copied) {
    expect(lines).toHaveLength(3)
    expect(lines[1]).toMatch(/^Read first: /)
    expect(lines[2]).toMatch(/^Stop when /)
    expect(lines.join(' ')).not.toMatch(/--yes|--accept/)
  }
  // The pack ends at a folder that the person installs, a kind at an offer that the person adds.
  expect(copied.map((lines) => /Do not install it/.test(lines[2]))).toEqual([true, false, false, false])
  expect(copied.map((lines) => /Do not add it/.test(lines[2]))).toEqual([false, true, true, true])
  expect(new Set(copied.map((lines) => lines[0])).size).toBe(4)
  // Nothing opened and nothing closed: the four rows stand.
  await guideStands(page)
  expect(errors).toEqual([])
})

test('the name of a row opens it to its examples and to what it cannot be, and closes it again; open, the dialog scrolls inside and stays in the window; every row is closed at the next opening', async ({ page }) => {
  const errors = await openApp(page, FULL)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  const names = page.locator(`${ROWS} [data-extend-opens]`)
  const parts = page.locator(`${GUIDE} [data-extend-more]`)
  const examplesOf = (way: string) => page.locator(`${ROWS}[data-extend-way="${way}"] [data-extend-example]`)
  const expanded = () => names.evaluateAll((all) => all.map((name) => name.getAttribute('aria-expanded')))
  // As the page lays it out: the dialog opens with a short move that a measure on the screen would catch midway.
  const height = () => dialog(page).evaluate((box) => (box as HTMLElement).offsetHeight)
  expect(await expanded()).toEqual(['false', 'false', 'false', 'false'])
  await expect(parts).toHaveCount(0)
  const closed = await height()

  // By the keyboard: Enter on the name opens the row and the focus stays on the name.
  const icons = page.locator(`${ROWS}[data-extend-way="icons"] [data-extend-opens]`)
  await icons.focus()
  await page.keyboard.press('Enter')
  await expect(icons).toHaveAttribute('aria-expanded', 'true')
  await expect(icons).toBeFocused()
  await expect(examplesOf('icons').first()).toBeVisible()
  expect(await examplesOf('icons').count()).toBeGreaterThan(3)
  // A set that ships is found by its folder, an example that the app offers by where it is offered.
  await expect(examplesOf('icons').filter({ hasText: /builtin\/[a-z0-9-]+\/iconSet/ }).first()).toBeVisible()
  await expect(examplesOf('icons').filter({ hasText: 'Try an example' }).first()).toBeAttached()
  await expect(parts.locator('p').last()).toContainText('runs no code')

  // By the pointer: the pack opens beside it, to the pack to copy and the page that shows its files.
  await page.locator(`${ROWS}[data-extend-way="pack"] [data-extend-opens]`).click()
  expect(await expanded()).toEqual(['true', 'false', 'true', 'false'])
  await expect(examplesOf('pack')).toHaveCount(1)
  await expect(examplesOf('pack')).toContainText('examples/packs/hello')
  await expect(page.locator(`${GUIDE} [data-extend-page]`)).toContainText('extend.md')

  // Open, a row adds words alone, and the dialog scrolls inside: it never leaves the window.
  await expect(page.locator(`${ROWS} button`)).toHaveCount(12)
  await expect(dialog(page).locator('a, input, pre, code')).toHaveCount(0)
  const box = (await dialog(page).boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(720)
  expect(await page.locator('.k-dialog__body').evaluate((body) => body.scrollHeight > body.clientHeight && getComputedStyle(body).overflowY === 'auto')).toBe(true)

  // Space on the name closes its row.
  await icons.focus()
  await page.keyboard.press('Space')
  await expect(icons).toHaveAttribute('aria-expanded', 'false')
  await expect(examplesOf('icons')).toHaveCount(0)

  // Escape closes the dialog, and it opens again with every row closed, as tall as it was.
  await page.keyboard.press('Escape')
  await expect(page.locator(GUIDE)).toHaveCount(0)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  expect(await expanded()).toEqual(['false', 'false', 'false', 'false'])
  await expect(parts).toHaveCount(0)
  expect(await height()).toBe(closed)
  expect(errors).toEqual([])
})

test('in the list of commands “plugin” lists the row behind what led; “extend” typed whole leads with it and Enter opens the dialog; by the keyboard from Help the focus comes back to Help', async ({ page }) => {
  const errors = await openApp(page, FULL)
  const title = await titleOf(page, COMMAND)
  await typeInList(page, 'plugin')
  const options = page.getByRole('option')
  await expect(options.filter({ hasText: title })).toHaveCount(1)
  await expect(options.first()).not.toContainText(title)
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)

  await typeInList(page, 'extend')
  await expect(options.first()).toContainText(title)
  await page.keyboard.press('Enter')
  await guideStands(page)
  expect(await focused(page)).toBe('button Close')
  await page.keyboard.press('Escape')
  await expect(page.locator(GUIDE)).toHaveCount(0)

  // By the keyboard alone, from Help in the menu bar: the last row, the dialog, and the focus comes back to Help.
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Help', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator(`${MENU_ROW}[data-menu-command="${COMMAND}"]`)).toBeVisible()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await guideStands(page)
  expect(await focused(page)).toBe('button Close')
  await page.keyboard.press('Escape')
  await expect(page.locator(GUIDE)).toHaveCount(0)
  expect(await focused(page)).toBe('button Help')
  expect(errors).toEqual([])
})

test('in the simple interface the row stands under “Menu”, Help, and in the list of commands; each opens the dialog and Escape closes it', async ({ page }) => {
  const errors = await openApp(page, SIMPLE)
  const title = await titleOf(page, COMMAND)
  await expect(page.locator('.app--lean')).toHaveCount(1)
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)

  await page.locator(TOP).getByRole('button', { name: 'Menu', exact: true }).click()
  const own = page.locator(`${MENU_ROW}[data-menu-command="${COMMAND}"]`)
  const leads = page.locator(`${MENU_ROW}[data-menu-command~="${COMMAND}"]:not([data-menu-command="${COMMAND}"])`)
  await expect(leads.locator('.k-menu__label')).toHaveText('Help')
  await leads.click()
  await expect(own).toHaveText(title)
  await own.click()
  await guideStands(page)
  await page.keyboard.press('Escape')
  await expect(page.locator(GUIDE)).toHaveCount(0)

  await typeInList(page, 'extend')
  await expect(page.getByRole('option').first()).toContainText(title)
  await page.keyboard.press('Enter')
  await guideStands(page)
  await page.keyboard.press('Escape')
  await expect(page.locator(GUIDE)).toHaveCount(0)
  expect(errors).toEqual([])
})
