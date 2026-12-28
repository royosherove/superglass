import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * Help, its last row: the dialog that says what a person can add of their own.
 *
 * Opened from Help and from the list of commands, in the full and in the simple interface. Three rows, each with
 * one button that opens where its last step is done and a quiet one that copies three lines for an agent; the row of
 * the pack has one line more, for an icon set by itself, with two such buttons of its own; the name of a row opens it
 * to its examples and to what it cannot be, and an example that is one file has a button that saves it; Escape closes and the focus comes back; nothing of the dialog is in the page before it is asked for.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const COMMAND = 'help.extend'
/** The example of a view that the app ships, as its file says it. */
const COSTS = JSON.parse(readFileSync(new URL('../src/extend/view/examples/costs.superglass-ext.json', import.meta.url), 'utf8')) as { id: string; name: string }
const FULL = 'sample=tiny&mode=2d'
const SIMPLE = 'shell=lean&app=basic&sample=tiny&mode=2d'

const GUIDE = '[data-extend-guide]'
const ROWS = `${GUIDE} [data-extend-way]`
/** The line of the icon set on the row of the pack. */
const ICONS_LINE = `${GUIDE} [data-extend-way="pack"] [data-extend-also="icons"]`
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

/** The dialog stands with its three rows. */
async function guideStands(page: Page): Promise<void> {
  await expect(dialog(page)).toBeVisible()
  await expect(page.locator(ROWS)).toHaveCount(3)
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

test('the three rows are the pack and the kinds that no pack brings, each with its name, which opens it, and its two buttons; the row of the pack has the line of the icon set with two more; Tab reaches every button and stays in the dialog', async ({ page }) => {
  const errors = await openApp(page, FULL)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  expect(await page.locator(ROWS).evaluateAll((rows) => rows.map((row) => [row.getAttribute('data-extend-way'), row.querySelectorAll('button').length]))).toEqual([
    ['pack', 5],
    ['view', 3],
    ['rule', 3],
  ])
  // Of the pack itself no word names the chat: the agent of the chat writes no file. The line under it says what the chat makes.
  await expect(page.locator(`${ROWS}[data-extend-way="pack"] .xg__text`)).toContainText('New shapes, pictures, an icon set, views and rules, in a folder that you install.')
  await expect(page.locator(`${ROWS}[data-extend-way="pack"] .xg__text`)).not.toContainText(/chat/i)
  await expect(page.locator(`${ICONS_LINE} p`)).toHaveText('An icon set by itself: ask in the chat “make me a set of icons like ...”')
  await expect(page.locator(`${ICONS_LINE} button`)).toHaveCount(2)
  for (const kind of ['view', 'rule']) await expect(page.locator(`${ROWS}[data-extend-way="${kind}"] .xg__who`)).toContainText('Ask in the chat: ')

  const reached = new Set<string>()
  for (let press = 0; press < 16; press++) {
    await page.keyboard.press('Tab')
    reached.add(await focused(page))
    expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), 'the focus stays in the dialog').toBe(true)
  }
  const doors = await page.locator(`${ROWS} button`).evaluateAll((buttons) => buttons.map((button) => `button ${button.getAttribute('aria-label') ?? button.textContent?.trim()}`))
  expect(doors).toHaveLength(11)
  for (const door of [...doors, 'button Close']) expect([...reached], door).toContain(door)
  expect(errors).toEqual([])
})

test('each row’s button closes the dialog and opens where its last step is done: Settings at its packs for the pack, File, Extensions for a kind and for the line of the icon set', async ({ page }) => {
  const errors = await openApp(page, FULL)
  const extensions = await titleOf(page, 'extend.manage')
  for (const way of ['pack', 'view', 'icons', 'rule']) {
    await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
    await guideStands(page)
    await page.locator(way === 'icons' ? `${ICONS_LINE} [data-extend-door]` : `${ROWS}[data-extend-way="${way}"] > .xg__doors [data-extend-door]`).click()
    await expect(page.locator(GUIDE)).toHaveCount(0)
    if (way === 'pack') {
      await expect(page.getByRole('tab', { name: 'Packs', exact: true })).toHaveAttribute('aria-selected', 'true')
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
  // Four that copy: the pack's, then the one on the line of the icon set, then one for each kind with a row.
  const copies = page.locator(`${ROWS} [data-extend-copy]`)
  await expect(copies).toHaveCount(4)
  await expect(page.locator(`${ICONS_LINE} [data-extend-copy]`)).toHaveCount(1)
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
  expect(copied[1][0]).toContain('make me a set of icons like ...')
  expect(copied[1][2]).toMatch(/^Stop when you have offered the icon set\./)
  // Nothing opened and nothing closed: the three rows stand.
  await guideStands(page)
  expect(errors).toEqual([])
})

test('the name of a row opens it to its examples and to what it cannot be, and closes it again; open, the dialog scrolls inside and stays in the window; every row is closed at the next opening', async ({ page }) => {
  const errors = await openApp(page, FULL)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  const names = page.locator(`${ROWS} [data-extend-opens]`)
  const parts = page.locator(`${GUIDE} [data-extend-more]`)
  const examplesOf = (way: string) => page.locator(`${GUIDE} [data-extend-examples="${way}"] [data-extend-example]`)
  const expanded = () => names.evaluateAll((all) => all.map((name) => name.getAttribute('aria-expanded')))
  // As the page lays it out: the dialog opens with a short move that a measure on the screen would catch midway.
  const height = () => dialog(page).evaluate((box) => (box as HTMLElement).offsetHeight)
  expect(await expanded()).toEqual(['false', 'false', 'false'])
  await expect(parts).toHaveCount(0)
  const closed = await height()

  // By the keyboard: Enter on the name opens the row and the focus stays on the name. The pack opens to its own
  // example and, under a heading that names them, to those of an icon set.
  const pack = page.locator(`${ROWS}[data-extend-way="pack"] [data-extend-opens]`)
  await pack.focus()
  await page.keyboard.press('Enter')
  await expect(pack).toHaveAttribute('aria-expanded', 'true')
  await expect(pack).toBeFocused()
  await expect(examplesOf('icons').first()).toBeVisible()
  await expect(parts.locator('h4')).toHaveText(['Examples', 'Examples of an icon set'])
  expect(await examplesOf('icons').count()).toBeGreaterThan(3)
  // A set that ships is found by its folder, an example that the app offers by where it is offered.
  await expect(examplesOf('icons').filter({ hasText: /builtin\/[a-z0-9-]+\/iconSet/ }).first()).toBeVisible()
  await expect(examplesOf('icons').filter({ hasText: 'Try an example' }).first()).toBeAttached()
  await expect(parts.locator('p').last()).toContainText('runs no code')

  // Its own: the packs to copy, each by its folder, and the page that shows their files.
  await expect(examplesOf('pack').filter({ hasText: 'examples/packs/hello' })).toHaveCount(1)
  await expect(examplesOf('pack').filter({ hasNotText: /examples\/packs\/[a-z0-9-]+/ })).toHaveCount(0)
  await expect(page.locator(`${GUIDE} [data-extend-page]`)).toContainText('extend.md')

  // By the pointer: a kind opens beside it.
  await page.locator(`${ROWS}[data-extend-way="rule"] [data-extend-opens]`).click()
  expect(await expanded()).toEqual(['true', 'false', 'true'])
  await expect(examplesOf('rule').first()).toBeVisible()

  // Open, a row adds words and, beside each example that the app offers as one file, a button that saves it.
  // The dialog scrolls inside: it never leaves the window.
  const offered = await page.locator(`${GUIDE} [data-extend-example]`).filter({ hasText: 'Try an example' }).count()
  expect(offered).toBeGreaterThan(0)
  await expect(page.locator(`${GUIDE} [data-extend-save]`)).toHaveCount(offered)
  await expect(page.locator(`${ROWS} button`)).toHaveCount(11 + offered)
  await expect(dialog(page).locator('a, input, pre, code')).toHaveCount(0)
  const box = (await dialog(page).boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(720)
  expect(await page.locator('.k-dialog__body').evaluate((body) => body.scrollHeight > body.clientHeight && getComputedStyle(body).overflowY === 'auto')).toBe(true)

  // Space on the name closes its row.
  await pack.focus()
  await page.keyboard.press('Space')
  await expect(pack).toHaveAttribute('aria-expanded', 'false')
  await expect(examplesOf('icons')).toHaveCount(0)

  // Escape closes the dialog, and it opens again with every row closed, as tall as it was.
  await page.keyboard.press('Escape')
  await expect(page.locator(GUIDE)).toHaveCount(0)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  expect(await expanded()).toEqual(['false', 'false', 'false'])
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

test('an example of a view is saved as a file by the keyboard: the download bears its id and holds the example, one message names it, and that file with its name changed is added by File, Extensions', async ({ page }) => {
  const errors = await openApp(page, FULL)
  await page.waitForFunction(() => !!window.__app.extend)
  await page.evaluate((command) => window.__app.runCommand(command), COMMAND)
  await guideStands(page)
  const view = page.locator(`${ROWS}[data-extend-way="view"]`)
  const name = view.locator('[data-extend-opens]')
  await name.click()
  const save = view.locator('[data-extend-save]')
  await expect(save).toHaveCount(1)
  await expect(save).toHaveAccessibleName(`Save as a file: ${COSTS.name}`)

  await save.focus()
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  const fileName = `${COSTS.id}.superglass-ext.json`
  expect(download.suggestedFilename()).toBe(fileName)
  const text = readFileSync(await download.path(), 'utf8')
  expect(JSON.parse(text)).toEqual(COSTS)
  // The dialog and the row stand, the focus is on the button, and one message says the name and where a changed file goes.
  await expect(save).toBeFocused()
  await expect(name).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.chrome-toast__text')).toHaveText([`Downloaded the example as “${fileName}”: add your changed file with File, Extensions, “Add from a file”.`])

  // The road that the message names, walked: the file under a name of its own stands in File, Extensions as added.
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__app.runCommand('extend.manage'))
  const manager = page.getByRole('dialog')
  await expect(manager.locator('[data-extend-add-file]')).toHaveText(/^Add from a file/)
  await manager.locator('[data-extend-file]').setInputFiles({ name: fileName, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...JSON.parse(text), name: 'Freight by the mile' })) })
  await expect(manager.locator(`.xt__row--added[data-extend-row="${COSTS.id}"] .xt__name`)).toHaveText('Freight by the mile')
  expect(errors).toEqual([])
})
