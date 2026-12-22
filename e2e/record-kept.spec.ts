import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RECORDINGS_FOLDER } from '../src/record/keptTakeBounds.ts'
import { TAKES_NO_PRESS_MS } from '../src/ui/linked/firstMoment.ts'
import { CLOSE, DISCARD, PLAY, RECORD, RECORD_CORNER, SAVE, STOP, TAKE_LIST } from '../src/ui/record/recordWords.ts'
import { openApp, stageCentre, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, KEPT_CASE, keptTakes, serverIsBehind } from './record-kept.ts'

/*
 * A take is kept when Stop is pressed, in the simple interface in Basic, by a real pointer at 1280 x 720: Close
 * stands after Discard, the row of More opens the list of the kept recordings under the corner, the list still
 * shows the take after the page is loaded anew, and Forget with its question removes it from the folder.
 *
 * THE FIRST CASE NEEDS THE APP'S OWN SERVER BEHIND THE PAGE, with a workspace it may write in. Against a page with
 * no server it is skipped. Other cases keep takes in the same folder, so the drawing bears a name of this case alone.
 *
 * The cases after it stand a host of plain files behind the page, whatever serves it: the doors of the folder are
 * answered as such a host answers, and the host is sent no take.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BASIC = 'app=basic&sample=tiny&mode=2d&shell=lean'
const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
/** The command of the list, as its row of More names it. */
const RECORDINGS_COMMAND = 'view.recordings'
const list = (page: Page) => page.getByRole('dialog', { name: TAKE_LIST.name, exact: true })
const cornerHeight = (page: Page) => corner(page).evaluate((drawn) => drawn.getBoundingClientRect().height)

/** Record on, and the list opened by its row of More. */
async function openList(page: Page): Promise<void> {
  await tab(page, RECORD).click()
  await expect(corner(page).getByRole('button', { name: RECORD })).toBeVisible()
  const row = page.locator(`.k-menu [data-menu-command="${RECORDINGS_COMMAND}"]`)
  // The row is there once the folder has answered.
  await expect(async () => {
    if ((await page.locator('.k-menu').count()) > 0) await page.keyboard.press('Escape')
    await page.locator('[data-testid="lean-more"] button').click()
    await expect(row).toBeVisible({ timeout: 1_000 })
  }).toPass()
  await row.click()
  await expect(list(page)).toBeVisible()
}

test.afterEach(({ page }) => forgetKeptTakes(page, true))

test('a take is kept at Stop: Close stands after Discard, the list shows the take before and after the page is loaded anew, and Forget with its question removes it from the folder', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server keeps the recordings, and none answers behind this page')
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const name = `${KEPT_CASE} ${test.info().workerIndex}-${test.info().repeatEachIndex}-${test.info().retry}`
  await page.evaluate((to) => window.__app.useDoc.getState().renameDocument(to), name)
  const mine = async () => (await keptTakes(page)).filter((take) => take.name === name).length
  await forgetKeptTakes(page, true)

  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.wheel(0, -300)
  await viewAtRest(page)
  await page.waitForTimeout(400)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, DISCARD, CLOSE])
  expect(await mine()).toBe(1)

  // Close lets the take go, and it stays kept. The list hangs from the corner and moves nothing of it.
  await corner(page).getByRole('button', { name: CLOSE }).click()
  expect(await reads(page)).toEqual([RECORD])
  const height = await cornerHeight(page)
  await tab(page, RECORD).click()
  await openList(page)
  const row = list(page).getByRole('listitem').filter({ hasText: name })
  await expect(row).toHaveCount(1)
  await expect(list(page)).toContainText(TAKE_LIST.where(RECORDINGS_FOLDER))
  expect(await cornerHeight(page)).toBe(height)
  const box = (await list(page).boundingBox())!
  expect([box.x >= 0, box.x + box.width <= 1280, box.y + box.height <= 720]).toEqual([true, true, true])

  // The page loaded anew: the take is still kept and listed.
  await openApp(page, BASIC)
  await viewAtRest(page)
  await openList(page)
  await expect(row).toHaveCount(1)

  // Forget asks in the row: the answer that keeps holds the keyboard, and the other takes a press after its first moment.
  await row.getByRole('button', { name: TAKE_LIST.forget, exact: true }).click()
  await expect(row.getByRole('button', { name: TAKE_LIST.keepIt, exact: true })).toBeFocused()
  await page.waitForTimeout(TAKES_NO_PRESS_MS + 200)
  await row.getByRole('button', { name: TAKE_LIST.forgetIt, exact: true }).click()
  await expect(row).toHaveCount(0)
  await expect.poll(mine).toBe(0)
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

/** The two makes of a host of plain files: one refuses what is no file of its own, one answers its page to every address. */
const PLAIN_HOSTS = [
  { make: 'refuses a POST with 405', status: 405, body: '<!doctype html><title>Not allowed</title>' },
  { make: 'answers its page to every address', status: 200, body: '<!doctype html><title>The app</title>' },
]

for (const host of PLAIN_HOSTS) {
  test(`behind the page a host of plain files that ${host.make}: Record goes on twice and two takes are stopped; the host is asked once whether a folder answers, with no body, and is sent no take`, async ({ page }) => {
    await page.route('**/api/recordings/**', (route) => route.fulfill({ status: host.status, contentType: 'text/html', body: host.body }))
    // Every request of the page that is no GET, with the weight of its body.
    const sent: string[] = []
    page.on('request', (asked) => {
      if (asked.method() !== 'GET') sent.push(`${asked.method()} ${new URL(asked.url()).pathname} ${asked.postDataBuffer()?.length ?? 0}`)
    })
    const errors = await openApp(page, BASIC)
    await viewAtRest(page)
    const centre = await stageCentre(page)
    for (const turn of [1, 2]) {
      await tab(page, RECORD).click()
      await corner(page).getByRole('button', { name: RECORD }).click()
      await page.mouse.move(centre.x, centre.y)
      await page.mouse.wheel(0, turn === 1 ? -300 : 300)
      await viewAtRest(page)
      await page.waitForTimeout(400)
      await corner(page).getByRole('button', { name: STOP }).click()
      await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, DISCARD])
      // A take would have been written and sent by now.
      await page.waitForTimeout(1_000)
      expect(await reads(page)).toEqual([PLAY, SAVE, DISCARD])
      await tab(page, 'Basic').click()
      await expect(corner(page)).toHaveCount(0)
    }
    expect(sent).toEqual(['POST /api/recordings/list 0'])
    expect(errors).toEqual([])
  })
}
