import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { AI_FACTORY, BASIC } from '../src/factory/words/leanLines.ts'
import { RECORD } from '../src/ui/record/recordWords.ts'
import { TO_CLASSIC, TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { exampleCard } from './exampleCard.ts'
import { viewAtRest } from './helpers.ts'
import { win } from './phasesWindow.ts'

/*
 * In the simple UI (UI-v2) a person works on a plain diagram unless they ask for the factory: the simple UI
 * does not open in AI factory by itself, and it has a switch to AI factory.
 * A browser that never was in the simple UI comes to Basic, by the page's start or by the switch from
 * the classic UI, unless that switch finds a drawing on one of its phases: it keeps the phase; the top line's row
 * says which of the two a person is in and takes them to the other; and the browser keeps which of the two the
 * simple UI was last in. By a real pointer, at 1280 x 720.
 *
 * Every page here is opened WITHOUT `openApp`: the person of that helper was in AI factory in the simple UI
 * before, and these cases are of a browser that never was. Their person chose the classic UI before: a browser
 * that keeps nothing of the app is at its first run, which starts in the simple UI (e2e/first-run.spec.ts).
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** Where the browser keeps which of the app's two interfaces the simple UI was last in (src/store/leanOpensIn.ts). */
const KEY = 'superglass.lean.interface'
/** Where the browser keeps the choice between the classic UI and the simple one (src/store/shellChoice.ts). */
const SHELL_KEY = 'superglass.shell'
const DRAWING = 'sample=ai-software-factory&mode=2d'
const TOP = '[data-testid="lean-top"]'
const CLASSIC_TOP = '.chrome-top'
const SWITCH = 'button.chrome-status__shell'
const SEVEN = ['Build', 'Observe', 'Story', 'Simulate', 'Bottleneck', 'Phases', 'Movie']

/** The top line's row of the interfaces and the places, tab by tab. */
const row = (page: Page) => page.locator('.lean-top__places [role="tab"]')
const lit = (page: Page) => page.locator('.lean-top__places [role="tab"][aria-selected="true"]')
const tab = (page: Page, name: string) => page.locator('.lean-top__places').getByRole('tab', { name, exact: true })

/** The interface and the view the page is in, and what the browser keeps of the simple UI's interface. */
const where = (page: Page) =>
  page.evaluate((key) => {
    const { appMode, factoryView } = window.__app.useUI.getState()
    return [appMode, factoryView, window.localStorage.getItem(key)] as [string, string, string | null]
  }, KEY)

// The classic UI is kept as the choice before a page loads, and only where none is kept: a switch that a case
// makes holds through a reload.
test.beforeEach(async ({ page }) => {
  await page.addInitScript((key) => {
    if (window === window.top && window.localStorage.getItem(key) === null) window.localStorage.setItem(key, 'full')
  }, SHELL_KEY)
})

/** The page at an address, in a browser that keeps what it keeps, once the app is up and at rest. */
async function at(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await viewAtRest(page)
}

/** The status bar's button, which goes to the other of the window's two interfaces. */
async function switchTo(page: Page, shell: 'simple' | 'classic'): Promise<void> {
  await expect(page.locator(SWITCH)).toHaveText(shell === 'simple' ? TO_SIMPLE : TO_CLASSIC)
  await page.locator(SWITCH).click()
  await expect(page.locator(shell === 'simple' ? TOP : CLASSIC_TOP)).toBeVisible()
  await viewAtRest(page)
}

test('a page that starts in the simple UI, in a browser that never was in it, opens on a plain diagram: “Basic” lit beside “Record” and “AI factory”; “AI factory” brings the seven places with “Basic” first; and a reload opens where the simple UI was last', async ({ page }) => {
  await at(page, `${DRAWING}&shell=lean`)
  await expect(row(page)).toHaveText([BASIC, RECORD, AI_FACTORY])
  await expect(lit(page)).toHaveText([BASIC])
  expect(await where(page)).toEqual(['basic', 'build', 'basic'])

  await tab(page, AI_FACTORY).click()
  await expect(row(page)).toHaveText([BASIC, ...SEVEN])
  await expect(lit(page)).toHaveText(['Build'])
  expect(await where(page)).toEqual(['factory', 'build', 'factory'])
  await at(page, `${DRAWING}&shell=lean`)
  await expect(row(page)).toHaveText([BASIC, ...SEVEN])

  await tab(page, BASIC).click()
  await expect(row(page)).toHaveText([BASIC, RECORD, AI_FACTORY])
  await expect(lit(page)).toHaveText([BASIC])
  expect(await where(page)).toEqual(['basic', 'build', 'basic'])
  await at(page, `${DRAWING}&shell=lean`)
  await expect(row(page)).toHaveText([BASIC, RECORD, AI_FACTORY])
})

test('the first switch from the classic UI’s factory comes to the plain diagram; back in the classic UI the place is kept, and from then on a switch into the simple UI keeps the place a person is in', async ({ page }) => {
  await at(page, DRAWING)
  await expect(page.locator(CLASSIC_TOP)).toBeVisible()
  expect(await where(page), 'the classic UI opens in AI factory, as it did').toEqual(['factory', 'build', null])

  await switchTo(page, 'simple')
  await expect(row(page)).toHaveText([BASIC, RECORD, AI_FACTORY])
  expect(await where(page)).toEqual(['basic', 'build', 'basic'])

  await switchTo(page, 'classic')
  expect((await where(page))[0], 'back in the classic UI').toBe('basic')
  await page.evaluate(() => window.__app.runCommand('factory.view.observe'))
  expect((await where(page)).slice(0, 2)).toEqual(['factory', 'observe'])
  await switchTo(page, 'simple')
  await expect(row(page)).toHaveText([BASIC, ...SEVEN])
  await expect(lit(page)).toHaveText(['Observe'])
  expect(await where(page)).toEqual(['factory', 'observe', 'factory'])
})

test('an address that names a view opens the factory there for that load, and the browser keeps nothing of it; “Basic” in the row goes to the plain diagram', async ({ page }) => {
  await at(page, `${DRAWING}&shell=lean&view=observe`)
  await expect(row(page)).toHaveText([BASIC, ...SEVEN])
  await expect(lit(page)).toHaveText(['Observe'])
  expect(await where(page)).toEqual(['factory', 'observe', null])

  await tab(page, BASIC).click()
  await expect(row(page)).toHaveText([BASIC, RECORD, AI_FACTORY])
  expect(await where(page)).toEqual(['basic', 'observe', 'basic'])
})

test('the first switch from the classic UI while a drawing stands on one of its phases keeps that phase: the release example, opened by its card and stepped to “After”, stays in AI factory’s “Phases”, and the phases’ window still says “After”, “4 of 4”', async ({ page }) => {
  await at(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await (await exampleCard(page, 'A release, rolled out in steps')).click()
  await expect(page.locator('.ex-dialog')).toHaveCount(0)
  const inHand = win(page).locator('[role="radio"][aria-checked="true"]')
  await expect(inHand).toHaveText('Before')
  for (const phase of ['Canary', 'Midway', 'After']) {
    await win(page).getByRole('button', { name: 'Next phase', exact: true }).click()
    await expect(inHand).toHaveText(phase)
  }
  await viewAtRest(page)
  expect(await where(page)).toEqual(['factory', 'phases', null])

  await switchTo(page, 'simple')
  await expect(row(page)).toHaveText([BASIC, ...SEVEN])
  await expect(lit(page)).toHaveText(['Phases'])
  expect(await where(page)).toEqual(['factory', 'phases', 'factory'])
  const head = win(page).getByTestId('phase-named')
  await expect(head.locator('.ph-plate__name')).toHaveText('After')
  await expect(head.locator('.ph-plate__at')).toHaveText('4 of 4')
  await expect(inHand).toHaveText('After')
})
