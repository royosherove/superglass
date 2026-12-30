import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { NPM_PACKAGE } from '../src/name.mjs'
import { heldWhole } from '../src/ui/update/room.ts'
import type { Box } from '../src/ui/update/room.ts'
import { changelogAt, changelogSays, moreSays } from '../src/ui/update/words.ts'
import { openApp, ui } from './helpers.ts'

/**
 * What is new, in the card that says a newer version is out. The answers of a server are the test's own, laid in
 * its place by a test of the path: no server stands behind the page, and nothing asks a network. The page of the
 * changelog is answered here too.
 */

test.use({ viewport: { width: 1024, height: 720 } })

const INTERFACES = [
  { where: 'the advanced UI', query: 'sample=tiny' },
  { where: 'the simple UI', query: 'sample=tiny&shell=lean' },
]

const LINES = ['Boats have sails: choose one under Rig, and the wind of the drawing fills it.', 'Oars float.', 'Ropes are drawn as <b>ropes</b>.', 'Flags wave.', 'A buoy keeps its place.', 'Harbours have a gate.']
const RELEASES = ['0.4.0', '0.3.2', '0.3.1'].map((version) => ({ version, lines: LINES }))

const card = (page: Page): Locator => page.locator('[data-update-card]')
const list = (page: Page): Locator => card(page).getByRole('group', { name: 'What is new' })
const further = (page: Page): Locator => card(page).locator('button[aria-expanded]')

/** Stands in for a server that says a newer version is out, with what is new; with `out` false it knows of nothing newer. `asked`: how often it was asked for the news. */
async function standIn(page: Page, whatsNew: unknown, out = true): Promise<{ out: boolean; asked: number }> {
  const server = { out, asked: 0 }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname !== '/api/update') return route.fulfill({ status: 204, body: '' })
      server.asked++
      if (!server.out) return route.fulfill({ json: { package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'current', latest: '0.3.0', line: null, whatsNew: [] } })
      return route.fulfill({ json: { package: NPM_PACKAGE, version: '0.3.0', installed: 'global', check: 'on', state: 'newer', latest: '0.4.0', line: `npm install -g ${NPM_PACKAGE}@0.4.0`, whatsNew } })
    },
  )
  return server
}

/** Puts the page away behind another, or takes it out again, as its own code hears it. */
const see = (page: Page, sees: boolean): Promise<void> =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    document.dispatchEvent(new Event('visibilitychange'))
  }, !sees)

const boxOf = (page: Page, selector: string): Promise<Box> =>
  page.evaluate((one) => {
    const { left, top, right, bottom } = document.querySelector(one)!.getBoundingClientRect()
    return { left, top, right, bottom }
  }, selector)

/** The card is drawn, and the stage holds it whole. */
async function standsWhole(page: Page): Promise<void> {
  await expect(card(page)).toBeVisible({ timeout: 20_000 })
  await expect.poll(async () => heldWhole(await boxOf(page, '.app__stage'), await boxOf(page, '[data-update-card]'))).toBe(true)
}

for (const { where, query } of INTERFACES) {
  test(`in ${where} the card shows three lines of what is new, and all of it by one press, inside the stage in 2D, in 3D and in a low window; the keyboard stays where it was`, async ({ page }) => {
    await standIn(page, RELEASES)
    const errors = await openApp(page, `${query}&mode=2d`)
    await standsWhole(page)
    await expect(list(page).getByRole('listitem')).toHaveText(LINES.slice(0, 3))
    await expect(further(page)).toHaveText(moreSays(15, false))

    await further(page).click()
    await expect(list(page).getByRole('listitem')).toHaveText(RELEASES.flatMap(({ lines }) => lines))
    await expect(list(page).locator('p')).toHaveText(['0.4.0', '0.3.2', '0.3.1'])
    await expect(further(page)).toHaveText(moreSays(15, true))
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    await standsWhole(page)

    // The view cube takes 120 px of the stage from the card, and a low window more: the list gives way and scrolls.
    await page.keyboard.press('3')
    await expect.poll(() => ui<string>(page, 'viewMode')).toBe('3d')
    await standsWhole(page)
    await page.setViewportSize({ width: 1024, height: 520 })
    await standsWhole(page)
    await list(page).hover()
    await page.mouse.wheel(0, 4000)
    await expect(list(page).getByRole('listitem').last()).toBeInViewport()

    // By the keyboard: the button folds the list again and keeps the keyboard.
    await further(page).focus()
    await page.keyboard.press('Enter')
    await expect(list(page).getByRole('listitem')).toHaveCount(3)
    await expect(further(page)).toBeFocused()
    expect(errors).toEqual([])
  })
}

test('one link opens the changelog of the newer version in a new window, with no referrer; with nothing said of what is new the link stands alone', async ({ page, context }) => {
  // Two loads of the page.
  test.slow()
  const asked: Array<{ url: string; referrer: string | undefined }> = []
  await context.route('https://github.com/**', (route) => {
    asked.push({ url: route.request().url(), referrer: route.request().headers().referer })
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Changelog</title>' })
  })
  await standIn(page, RELEASES.slice(0, 1))
  await openApp(page, 'sample=tiny&mode=2d')
  await standsWhole(page)
  const [opened] = await Promise.all([context.waitForEvent('page'), card(page).getByRole('link', { name: changelogSays('0.4.0') }).click()])
  await opened.waitForLoadState()
  expect(asked).toEqual([{ url: changelogAt('0.4.0').split('#')[0], referrer: undefined }])
  expect(await opened.evaluate(() => [document.referrer, window.opener === null])).toEqual(['', true])
  expect(opened.url()).toBe(changelogAt('0.4.0'))
  await opened.close()

  await page.unrouteAll()
  await standIn(page, 'Boats have sails.')
  await openApp(page, 'sample=tiny&mode=2d')
  await standsWhole(page)
  await expect(list(page)).toHaveCount(0)
  await expect(further(page)).toHaveCount(0)
  await expect(card(page).getByRole('link')).toHaveCount(1)
})

test('a page that stays open asks its server again every ten minutes; put away it asks nothing, and once when it is looked at again: the card comes without a reload', async ({ page }) => {
  // The page's clock is the test's: it runs as ever until the test moves it on.
  await page.clock.install()
  const server = await standIn(page, RELEASES, false)
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await expect.poll(() => server.asked).toBe(1)
  await page.waitForTimeout(500)
  await page.clock.fastForward(9 * 60_000)
  await page.waitForTimeout(500)
  expect(server.asked).toBe(1)
  await page.clock.fastForward(61_000)
  await expect.poll(() => server.asked).toBe(2)
  await page.waitForTimeout(500)

  await see(page, false)
  server.out = true
  await page.clock.fastForward(60 * 60_000)
  await page.waitForTimeout(500)
  expect(server.asked).toBe(2)
  await expect(card(page)).toHaveCount(0)
  await see(page, true)
  await standsWhole(page)
  expect(server.asked).toBe(3)
  expect(errors).toEqual([])
})
