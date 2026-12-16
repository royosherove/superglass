import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TO_CLASSIC } from '../src/factory/words/shellSwitch.ts'
import { TECH } from '../src/name.mjs'
import { appIsUp, openApp } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A first run: a browser that keeps nothing of the app opens in the simple UI and keeps that choice at once. A
 * browser that has used the app and never chose an interface stays in the advanced UI, and a tutorial is in the
 * advanced UI.
 *
 * Every page here but the last case's is opened WITHOUT `openApp`: that helper lays keys of the app before a page
 * loads, so the browser of every other file is one that has used the app. The last case holds that.
 */

/** Where the browser keeps the choice of an interface (src/store/shellChoice.ts). */
const KEY = `${TECH.browserPrefix.written}shell`
/** Where the browser keeps the drawing by itself (src/persistence). */
const DRAWING = `${TECH.browserPrefix.written}autosave.v1`
const SWITCH = 'button.chrome-status__shell'

const inSimpleUI = (page: Page) => expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
const inAdvancedUI = (page: Page) => expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
const kept = (page: Page) => page.evaluate((key) => window.localStorage.getItem(key), KEY)

/** The page at an address, as a person types it into a browser, once the scene can be driven. */
async function at(page: Page, address: string): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await appIsUp(page)
  return errors
}

async function loadedAgain(page: Page): Promise<void> {
  await page.reload()
  await appIsUp(page)
}

test('a new browser opens in the simple UI and keeps that choice at once; loaded again it is still the simple UI', async ({ page }) => {
  const errors = await at(page, '/')
  await inSimpleUI(page)
  expect(await kept(page)).toBe('lean')

  await loadedAgain(page)
  await inSimpleUI(page)
  expect(await kept(page)).toBe('lean')
  expect(errors).toEqual([])
})

test('changed to the advanced UI by the button of the status bar and loaded again, it is the advanced UI', async ({ page }) => {
  await at(page, '/')
  await inSimpleUI(page)
  await expect(page.locator(SWITCH)).toHaveText(TO_CLASSIC)
  await page.locator(SWITCH).click()
  await inAdvancedUI(page)
  expect(await kept(page)).toBe('full')

  await loadedAgain(page)
  await inAdvancedUI(page)
  expect(await kept(page)).toBe('full')
})

test('a browser that keeps a drawing and no choice of an interface opens in the advanced UI, with its drawing, and still keeps no choice', async ({ page }) => {
  // What a browser holds that used the app before a new install started in the simple UI: its work, and no choice.
  await at(page, '/')
  await page.evaluate(() => {
    const { doc, renameDocument, addNode } = window.__app.useDoc.getState()
    renameDocument('My work')
    addNode({ layerId: doc.layers[0].id, label: 'A shape of my own', x: 40, z: 40 })
  })
  await expect.poll(() => page.evaluate((key) => (JSON.parse(window.localStorage.getItem(key) ?? '{}') as { name?: string }).name, DRAWING)).toBe('My work')
  await page.evaluate((key) => window.localStorage.removeItem(key), KEY)

  await loadedAgain(page)
  await inAdvancedUI(page)
  expect(await page.evaluate(() => window.__app.useDoc.getState().doc.name)).toBe('My work')
  expect(await kept(page)).toBeNull()
})

test('`shell=full` in a new browser is the advanced UI for that load alone: the next load of the plain address is the simple UI', async ({ page }) => {
  await at(page, '/?shell=full')
  await inAdvancedUI(page)

  await at(page, '/')
  await inSimpleUI(page)
})

test('a tutorial opens in the advanced UI in a new browser', async ({ page }) => {
  const errors = await at(page, '/?tutorial=firstSteps')
  await inAdvancedUI(page)
  expect(errors).toEqual([])
})

test('a browser that may keep nothing opens in the simple UI at every load, and nothing throws', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError')
      },
    })
  })
  const errors = await at(page, '/')
  await inSimpleUI(page)
  await loadedAgain(page)
  await inSimpleUI(page)
  expect(errors).toEqual([])
})

test('a case of any other file, which opens the app by `openApp` and names no interface, is in the advanced UI, and no choice is kept', async ({ page }) => {
  const errors = await openApp(page)
  await inAdvancedUI(page)
  expect(await kept(page)).toBeNull()
  expect(errors).toEqual([])
})
