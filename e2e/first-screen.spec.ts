import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TYPE_ADDS_A_SHAPE } from '../src/factory/words/leanLines.ts'
import { TECH } from '../src/name.mjs'
import { appIsUp, nodeCount, viewAtRest } from './helpers.ts'

/*
 * THE FIRST SCREEN OF A NEW INSTALL. A browser whose own interface is the simple UI and that has no drawing to
 * bring back opens on an empty flat diagram of the person's own, at a plain address. Every other browser opens
 * as it did: on its drawing, or on the reference example.
 *
 * No page here is opened with `openApp`: that helper lays keys of the app before a page loads, and a browser
 * that holds such a key and no choice of an interface has the advanced UI as its own.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const written = (key: string): string => `${TECH.browserPrefix.written}${key}`
/** Where the browser keeps the choice of an interface, its drawing, the size of the text and the theme. */
const SHELL = written('shell')
const DRAWING = written('autosave.v1')
const TEXT_SIZE = written('textSize')
const THEME = written('theme')

const HINT = '[data-testid="first-run-hints"]'
const TITLE = `${HINT} .so-hints__title`
const LINES = `${HINT} li`
const CARD = '[data-agent-native]'
const NAME = '.lean-name__button'
const SAID = '.lean-said__words'
const NEW_NAME = 'Untitled diagram'
const REFERENCE = 'Agent platform 2027'

/** The page at an address, as a person types it into a browser, once the scene can be driven. */
async function at(page: Page, address: string): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await appIsUp(page)
  await viewAtRest(page)
  return errors
}

/** A key that the browser holds before its first page loads, and that a later load leaves as the page kept it. */
async function keeps(page: Page, key: string, value: string): Promise<void> {
  await page.addInitScript(([name, text]) => {
    if (window === window.top && window.localStorage.getItem(name) === null) window.localStorage.setItem(name, text)
  }, [key, value] as const)
}

/** The drawing on the stage: its name, how it is viewed, the interface and whether the simple UI is in use. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const { viewMode, appMode } = window.__app.useUI.getState()
    return { name: doc.name as string, viewMode: viewMode as string, appMode: appMode as string, simple: document.querySelector('.app')!.classList.contains('app--lean') }
  })

const EMPTY_PAGE = { name: NEW_NAME, viewMode: '2d', appMode: 'basic', simple: true }

// The card of a first run is shown to no script by itself (src/ui/agentNative/due.ts): the address asks for it.
test('a new browser opens on an empty flat diagram of the person’s own, under the card that says the app is agent native; loaded again untouched it is the same, without the card', async ({ page }) => {
  const errors = await at(page, '/?agent=native')
  expect(await onStage(page)).toEqual(EMPTY_PAGE)
  expect(await nodeCount(page)).toBe(0)
  await expect(page.locator(NAME)).toHaveText(NEW_NAME)
  await expect(page.locator(TITLE)).toHaveText('This diagram is empty')
  await expect(page.locator(LINES).first()).toHaveText(TYPE_ADDS_A_SHAPE)
  await expect(page.locator(CARD)).toBeVisible()
  expect(await page.evaluate((key) => window.localStorage.getItem(key), DRAWING), 'the empty diagram is kept nowhere').toBeNull()

  await page.reload()
  await appIsUp(page)
  expect(await onStage(page)).toEqual(EMPTY_PAGE)
  expect(await nodeCount(page)).toBe(0)
  await expect(page.locator(TITLE)).toHaveText('This diagram is empty')
  await expect(page.locator(CARD)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the first shape of a new browser is kept: typed by its name it takes the hint away, and a load brings the drawing back', async ({ page }) => {
  const errors = await at(page, '/')
  await page.keyboard.type('a')
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(1)
  await page.keyboard.press('Escape')
  await expect(page.locator(HINT)).toHaveCount(0)
  await expect.poll(() => page.evaluate((key) => window.localStorage.getItem(key) !== null, DRAWING), { timeout: 30_000 }).toBe(true)

  await page.reload()
  await appIsUp(page)
  expect(await nodeCount(page)).toBe(1)
  expect(await onStage(page)).toMatchObject({ name: NEW_NAME, simple: true })
  await expect(page.locator(HINT)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a browser that keeps the advanced UI and no drawing opens on the reference example in 3D, as before', async ({ page }) => {
  await keeps(page, SHELL, 'full')
  const errors = await at(page, '/')
  expect(await onStage(page)).toMatchObject({ name: REFERENCE, viewMode: '3d', simple: false })
  expect(await nodeCount(page)).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('a new browser whose address asks for more than the simple UI opens on the reference example, as before', async ({ page }) => {
  const errors = await at(page, '/?theme=light')
  expect(await onStage(page)).toMatchObject({ name: REFERENCE, viewMode: '3d', simple: true })
  expect(errors).toEqual([])
})

test('a kept drawing that cannot be read is set aside and said, in sight, over the empty diagram', async ({ page }) => {
  await keeps(page, SHELL, 'lean')
  await keeps(page, DRAWING, '{ this is no drawing')
  await at(page, '/')
  expect(await onStage(page)).toEqual(EMPTY_PAGE)
  expect(await nodeCount(page)).toBe(0)
  await expect(page.locator(SAID)).toHaveText(/^The diagram kept in this browser is damaged and could not be opened, so it was set aside\./)
  await expect(page.locator(SAID)).toBeVisible()
  await expect(page.locator(TITLE)).toHaveText('This diagram is empty')
})

for (const theme of ['light', 'dark'] as const) {
  test(`at 1,024 by 640 at the largest text, ${theme}: the card lies on neither the title nor a line of the empty diagram, and the paper is the paper of a new diagram`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 640 })
    await keeps(page, SHELL, 'lean')
    await keeps(page, TEXT_SIZE, JSON.stringify({ step: '150' }))
    await keeps(page, THEME, theme)
    const errors = await at(page, '/?agent=native')
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe('150')
    expect(await onStage(page)).toEqual(EMPTY_PAGE)
    await expect(page.locator(CARD)).toBeVisible()
    await expect(page.locator(TITLE)).toBeVisible()

    const lies = await page.evaluate(
      ({ card, words }) => {
        const over = document.querySelector(card)!.getBoundingClientRect()
        return [...document.querySelectorAll(words)].filter((box) => {
          const range = document.createRange()
          range.selectNodeContents(box)
          return [...range.getClientRects()].some((rect) => rect.left < over.right && rect.right > over.left && rect.top < over.bottom && rect.bottom > over.top)
        }).length
      },
      { card: CARD, words: `${TITLE}, ${LINES}` },
    )
    expect(lies, 'the title and the lines that the card lies on').toBe(0)

    const paper = (): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.background as string)
    const first = await paper()
    await page.keyboard.press('Alt+ControlOrMeta+n')
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().past.length + window.__app.useDoc.getState().future.length)).toBe(0)
    await viewAtRest(page)
    expect(await paper()).toBe(first)
    expect(errors).toEqual([])
  })
}
