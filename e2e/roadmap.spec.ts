import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * The roadmap, phase by phase (a factory as it is and as it is to be, in phases: a slider of the phases and a
 * roadmap view): the one number that changes beside the phases' bar, and the sheet with a row for each phase, on the
 * example "Ticket to pull request in three phases" at 1280 x 720 with real keys and a real pointer. What is on
 * the stage is read from the app; the words are read from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Window {
  dialog: string | null
  phaseAt: string | null
  view: string
  kept: number
  steps: number
}

const windowNow = (page: Page): Promise<Window> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const ui = useUI.getState() as { dialog: string | null; phaseAt: string | null; factoryView: string }
    const store = useDoc.getState() as { doc: { factory?: { kept?: unknown[] } }; past: unknown[] }
    return { dialog: ui.dialog, phaseAt: ui.phaseAt, view: ui.factoryView, kept: store.doc.factory?.kept?.length ?? 0, steps: store.past.length }
  })

const showPhase = (page: Page, phase: string | null) => page.evaluate((id) => (window.__app.useUI.getState() as { showPhase: (id: string | null) => void }).showPhase(id), phase)
const number = (page: Page) => page.locator('[data-roadmap="number"]')
const row = (page: Page, phase: string) => page.locator(`[data-roadmap="row"][data-phase="${phase}"]`)

/** The cases open in the view Phases, where the bar stands; the sheet is Build's and the other views'. */
test.beforeEach(async ({ page }) => {
  await openApp(page, 'sample=ticket-in-three-phases&mode=2d&view=phases')
})

/** To Build by its tab, and there the sheet "Roadmap" by its command: the one road to it from a view with no bar. */
async function sheetFromBuild(page: Page): Promise<void> {
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Build$/ }).click()
  await page.evaluate(() => window.__app.runCommand('roadmap.show'))
}

test('the one number beside the bar changes with the phase and says what it was', async ({ page }) => {
  await expect(number(page)).toHaveCount(0)
  await showPhase(page, 'p_today')
  await expect(number(page)).toHaveText('Done 16 a day')
  // Which scenario the number is from is said in words under it: a room has no pointer to rest on it.
  await expect(page.locator('[data-roadmap="from"]')).toHaveText('from “A ticket, from the board to production”, simulated')
  await showPhase(page, 'p_pilot')
  await expect(number(page)).toHaveText('Done 16 a day, was 16 a day (the same)')
  await showPhase(page, 'p_scale')
  await expect(number(page)).toHaveText('Done 42 a day, was 16 a day (better)')
  // A phase takes with it the story that can be told as of it (the phases' bar), and the number is from the story in hand.
  await expect(page.locator('[data-roadmap="from"]')).toHaveText('from “Scale: a pipeline deploys the change”, simulated')
  await showPhase(page, null)
  await expect(number(page)).toHaveCount(0)
})

test('a press on the number chooses which one it is, and the choice outlasts a reload', async ({ page }) => {
  await showPhase(page, 'p_scale')
  await expect(number(page)).toHaveText('Done 42 a day, was 16 a day (better)')
  // The numbers are worked out again for the story the phase took with it: the list is opened once they stand.
  await expect(page.locator('[data-roadmap="from"]')).toHaveText('from “Scale: a pipeline deploys the change”, simulated')
  await number(page).getByRole('combobox').click()
  await page.getByRole('option', { name: 'Lead time 6 h, was 1.5 days (better)' }).click()
  await expect(number(page)).toHaveText('Lead time 6 h, was 1.5 days (better)')
  await page.reload()
  await page.waitForFunction(() => window.__app?.useDoc !== undefined)
  await showPhase(page, 'p_scale')
  await expect(number(page)).toHaveText('Lead time 6 h, was 1.5 days (better)')
})

test('from Build “Show the roadmap” opens the sheet: a row a phase, what was under each number, the lists of the row in hand', async ({ page }) => {
  await showPhase(page, 'p_scale')
  const before = await windowNow(page)
  await sheetFromBuild(page)
  await expect(page.locator('[data-roadmap="head"]')).toHaveText('Roadmap of Ticket to pull request in three phases: 3 phases. Numbers from “Scale: a pipeline deploys the change”, simulated.')
  await expect(page.locator('[data-roadmap="row"]')).toHaveCount(3)
  await expect(row(page, 'p_scale')).toBeFocused()
  await expect(row(page, 'p_scale')).toContainText('6 hwas 1.5 days (better)')
  await expect(page.locator('[data-roadmap="lists"]')).toContainText('Review: 6 at once (drawn: 1)')
  // The story in hand is Scale's (the phase took it with it): it can be told as of Scale, and not whole as of the phases before.
  await expect(page.locator('[data-roadmap="under"]').first()).toHaveText('“Scale: a pipeline deploys the change” does not fit “Today” in 4 places.')
  await expect(row(page, 'p_pilot').locator('+ [data-roadmap="under"]')).toHaveText('“Scale: a pipeline deploys the change” does not fit “Pilot” in 2 places.')
  await expect(page.locator('[data-roadmap="cannot"]')).toHaveCount(0)
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('[data-roadmap="lists"]')).toContainText('Build to Review')
  // Where it does not fit is listed under the lists of the row in hand, a line a place.
  await expect(page.locator('[data-roadmap="cannot"] li')).toHaveCount(2)
  // Nothing of it is written into the drawing: no kept run, nothing new to undo.
  expect(await windowNow(page)).toMatchObject({ kept: before.kept, steps: before.steps })
  await page.keyboard.press('Escape')
  expect((await windowNow(page)).dialog).toBeNull()
})

test('by keys alone, from Build: the list of commands, “roadmap”, Enter, an arrow, Enter shows that phase in Build', async ({ page }) => {
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Build$/ }).click()
  await page.keyboard.press('Control+k')
  await page.keyboard.type('roadmap')
  await page.keyboard.press('Enter')
  await expect(row(page, 'p_today')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect.poll(() => windowNow(page)).toMatchObject({ dialog: null, phaseAt: 'p_pilot', view: 'build' })
  await expect(number(page)).toHaveText('Done 16 a day, was 16 a day (the same)')
  // The keyboard is on that phase of the bar, not where the sheet was opened from: the arrows go on from it.
  await expect(page.locator('[data-testid="phase-bar"] [role="radio"][aria-checked="true"]')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => windowNow(page)).toMatchObject({ phaseAt: 'p_scale' })
})

test('“Copy as text” puts the Markdown and a real table on the clipboard in one write', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await sheetFromBuild(page)
  await page.locator('[data-roadmap="copy"]').click()
  await expect(page.getByText('The roadmap is on the clipboard')).toBeVisible()
  const kinds = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read()
    const read = async (kind: string) => (item.types.includes(kind) ? (await item.getType(kind)).text() : '')
    return { plain: await read('text/plain'), html: await read('text/html') }
  })
  expect(kinds.plain).toContain('# Ticket to pull request in three phases: roadmap')
  expect(kinds.plain).toContain('| Scale | 2 shapes and 3 connectors | 1 change | 2 shapes and 3 connectors | 42 a day, was 16 a day (better) | 6 h, was 1.5 days (better) | $1.36, was $3.58 (better) | Review |')
  const numbers = kinds.plain.split('\n').filter((one) => one.startsWith('Done '))
  expect(numbers).toHaveLength(3)
  for (const line of numbers) expect(line.endsWith('Simulated.')).toBe(true)
  // The table a mail takes has each phase's lists by name under it, as the plain text has.
  expect(kinds.html).toContain('<li>Taken away: Build to Review</li>')
  expect(kinds.html).toContain('<td>6 h, was 1.5 days (better)</td>')
  expect(kinds.html.match(/<tr>/g)).toHaveLength(4)
})

/** What the Export dialog saves with Pilot pressed on the bar, once `choose` (an entry or a format, by its name) is pressed: the file's name and its text. */
async function exportedWithPilot(page: Page, choose: string): Promise<{ name: string; text: string }> {
  await page.locator('[data-testid="phase-bar"] [role="radio"]', { hasText: 'Pilot' }).first().click()
  await expect(number(page)).toContainText('Done')
  return exported(page, choose)
}

/** What the Export dialog saves where the person is, once `choose` (an entry or a format, by its name) is pressed: the file's name and its text. */
async function exported(page: Page, choose: string): Promise<{ name: string; text: string }> {
  await page.keyboard.press('Control+e')
  const dialog = page.getByRole('dialog').last()
  await dialog.getByText(choose, { exact: true }).first().click()
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: /^Export / }).last().click()])
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') }
}

test('a file of the drawing made with a phase in hand says the phase in its name and leaves out what has left', async ({ page }) => {
  const file = await exportedWithPilot(page, 'SVG')
  expect(file.name).toBe('Ticket to pull request in three phases, as of Pilot.svg')
  expect(file.text).not.toContain('data-id="e_build_review"')
  expect(file.text).toContain('data-id="e_build_reviewer_agent"')
})

test('a file of the drawing made in Build with a phase in hand is of that phase and says so in its name; with all phases at once it claims no phase and holds every phase', async ({ page }) => {
  await page.locator('[data-testid="phase-bar"] [role="radio"]', { hasText: 'Pilot' }).first().click()
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Build$/ }).click()
  const ofPilot = await exported(page, 'SVG')
  expect(ofPilot.name).toBe('Ticket to pull request in three phases, as of Pilot.svg')
  expect(ofPilot.text).not.toContain('data-id="e_build_review"')
  await page.getByTestId('phase-all').click()
  const file = await exported(page, 'SVG')
  expect(file.name).toBe('Ticket to pull request in three phases.svg')
  expect(file.text).toContain('data-id="e_build_review"')
  expect(file.text).toContain('data-id="e_build_reviewer_agent"')
})

test('a file of a running view claims no phase in its name: it runs all phases at once', async ({ page }) => {
  const file = await exportedWithPilot(page, 'The results')
  expect(file.name).toMatch(/^Ticket to pull request in three phases - .* - results\.png$/)
})

test('a drawing with no phases has no part of the roadmap, and the command says why', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await expect(page.locator('[data-roadmap]')).toHaveCount(0)
  await page.evaluate(() => window.__app.runCommand('roadmap.show'))
  await expect(page.getByText('This drawing has no phases yet. Open the tab “Phases” to add them.')).toBeVisible()
  expect((await windowNow(page)).dialog).toBeNull()
})
