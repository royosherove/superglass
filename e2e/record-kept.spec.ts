import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RECORDINGS_FOLDER } from '../src/record/keptTakeBounds.ts'
import { TAKES_NO_PRESS_MS } from '../src/ui/linked/firstMoment.ts'
import { CLOSE, DISCARD, PLAY, RECORD, RECORD_CORNER, SAVE, STOP, TAKE_LIST } from '../src/ui/record/recordWords.ts'
import { openApp, shapeOnPage, stageCentre, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, KEPT_CASE, keptTakes, serverIsBehind } from './record-kept.ts'

/*
 * A take is kept when Stop is pressed, in the simple interface in Basic, by a real pointer at 1280 x 720: Close
 * stands after Discard, the row of More opens the list of the kept recordings under the corner, the list still
 * shows the take after the page is loaded anew, and Forget with its question removes it from the folder. Play of
 * its row brings a kept take back into the corner and plays it, and Save again opens the Export window on it. A
 * kept take holds what was selected: the Export window offers the same tick for it after the page is loaded anew.
 *
 * THE FIRST THREE CASES NEED THE APP'S OWN SERVER BEHIND THE PAGE, with a workspace it may write in. Against a page
 * with no server they are skipped. Other cases keep takes in the same folder, so the drawing bears a name of its
 * case alone, and a case forgets the takes of that name alone.
 *
 * The cases after them stand a host of plain files behind the page, whatever serves it: the doors of the folder are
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

/** The list opened by its row of More, while Record is on. */
async function listFromMore(page: Page): Promise<void> {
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

/** Record on, and the list opened by its row of More. */
async function openList(page: Page): Promise<void> {
  await tab(page, RECORD).click()
  await expect(corner(page).getByRole('button', { name: RECORD })).toBeVisible()
  await listFromMore(page)
}

/** A take of a turn of the wheel over the stage, from Record to Stop: it is kept, and the corner holds it. */
async function recordATake(page: Page): Promise<void> {
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.wheel(0, -300)
  await viewAtRest(page)
  await page.waitForTimeout(400)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, DISCARD, CLOSE])
}

/** The name that the drawing of the case that runs bears, and no other case, run or try of it. */
const ownName = (): string => `${KEPT_CASE} ${test.info().testId} ${test.info().workerIndex}-${test.info().repeatEachIndex}-${test.info().retry}`

test.afterEach(({ page }) => forgetKeptTakes(page, ownName()))

test('a take is kept at Stop: Close stands after Discard, the list shows the take before and after the page is loaded anew, and Forget with its question removes it from the folder', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server keeps the recordings, and none answers behind this page')
  const errors = await openApp(page, BASIC)
  await viewAtRest(page)
  const name = ownName()
  await page.evaluate((to) => window.__app.useDoc.getState().renameDocument(to), name)
  const mine = async () => (await keptTakes(page)).filter((take) => take.name === name).length
  await forgetKeptTakes(page, name)
  // The address of every keep that the page sends.
  const keeps: string[] = []
  page.on('request', (asked) => {
    const { pathname, search } = new URL(asked.url())
    if (pathname.endsWith('/recordings/keep')) keeps.push(`${pathname}${search}`)
  })

  await recordATake(page)
  expect(await mine()).toBe(1)
  expect(keeps).toEqual(['/api/recordings/keep'])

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

test('Play of a row plays a kept take after the page was loaded anew: it comes back into the corner with Close and without Discard, and Save again of the row opens the Export window on it', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server keeps the recordings, and none answers behind this page')
  // No example in the address: the page loaded anew shows the drawing that the browser kept, which the take was recorded on.
  const errors = await openApp(page, 'app=basic&mode=2d&shell=lean')
  await viewAtRest(page)
  const name = ownName()
  await page.evaluate((to) => window.__app.useDoc.getState().renameDocument(to), name)
  const drawing = () => page.evaluate(() => window.__app.useDoc.getState().doc.id as string)
  const recordedOn = await drawing()
  await forgetKeptTakes(page, name)
  await recordATake(page)

  // The browser has kept the drawing by now.
  await page.waitForTimeout(1_500)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await viewAtRest(page)
  expect(await drawing()).toBe(recordedOn)
  await openList(page)
  const row = list(page).getByRole('listitem').filter({ hasText: name })
  await expect(row.getByRole('button')).toHaveText([TAKE_LIST.play, TAKE_LIST.saveAgain, TAKE_LIST.forget])

  // Play: every state of the corner is noted from before the press, since a short take is over within a second.
  await corner(page).evaluate((drawn) => {
    const noted: string[] = []
    Object.assign(window, { cornerWas: noted })
    new MutationObserver(() => noted.push(drawn.getAttribute('data-phase') ?? '')).observe(drawn, { attributes: true, attributeFilter: ['data-phase'] })
  })
  const cornerWas = () => page.evaluate(() => (window as unknown as { cornerWas: string[] }).cornerWas)
  await row.getByRole('button', { name: TAKE_LIST.play, exact: true }).click()
  await expect.poll(async () => (await cornerWas()).slice(-2)).toEqual(['playing', 'taken'])
  await expect(list(page)).toHaveCount(0)
  expect(await reads(page)).toEqual([PLAY, SAVE, CLOSE])

  // Save again of the row takes the place of the take in the corner and opens the Export window on it.
  await listFromMore(page)
  await row.getByRole('button', { name: TAKE_LIST.saveAgain, exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Export', exact: true })).toBeVisible()
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, CLOSE])
  expect(errors).toEqual([])
})

/** The words that the tick of the tools of the canvas may read in the Export window. */
const TOOL_TICKS = ['Grid', 'Handles', 'Handles and grid']
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
/** The word of that tick in the Export window that stands open: none where the tick is not offered. */
async function toolTickReads(page: Page): Promise<string[]> {
  await expect(exportWindow(page)).toBeVisible()
  const offered = await Promise.all(TOOL_TICKS.map((word) => exportWindow(page).getByRole('switch', { name: word, exact: true }).count()))
  return TOOL_TICKS.filter((_, at) => offered[at] > 0)
}

test('a kept take holds what was selected: Save again of its row, after the page was loaded anew, opens the Export window with the tick Handles that it showed right after Stop', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server keeps the recordings, and none answers behind this page')
  // No example in the address: the page loaded anew shows the drawing that the browser kept, which the take was recorded on.
  const errors = await openApp(page, 'app=basic&mode=2d&shell=lean')
  await viewAtRest(page)
  const name = ownName()
  await page.evaluate((to) => window.__app.useDoc.getState().renameDocument(to), name)
  await forgetKeptTakes(page, name)
  // One shape to select, in sight and left of every shape of the drawing: nothing stands over it.
  const shape = await page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const stand = Object.values(useDoc.getState().doc.nodes as Record<string, { position: { x: number } }>)
    const x = Math.min(0, ...stand.map((node) => node.position.x)) - 600
    const id = useDoc.getState().addNode({ layerId: useUI.getState().activeLayerId as string, kind: 'box', x, z: 0, label: 'Lathe' }) as string
    useUI.getState().clearSelection()
    bridge.camera.fit('all', { animate: false })
    return id
  })
  await viewAtRest(page)
  const selected = () => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
  const on = await shapeOnPage(page, shape)
  const stage = (await page.locator('canvas').first().boundingBox())!

  // The take: a press on the shape selects it, a rest, and a press on empty canvas lets it go.
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  await page.mouse.click(on.x, on.y)
  await expect.poll(selected).toEqual([shape])
  await page.waitForTimeout(600)
  await page.mouse.click(stage.x + stage.width / 6, stage.y + (stage.height * 5) / 6)
  await expect.poll(selected).toEqual([])
  await page.waitForTimeout(400)
  await corner(page).getByRole('button', { name: STOP }).click()
  // Close stands: the take is kept.
  await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, DISCARD, CLOSE])

  await corner(page).getByRole('button', { name: SAVE }).click()
  const afterStop = await toolTickReads(page)
  expect(afterStop).toHaveLength(1)
  expect(afterStop[0]).toContain('Handles')
  await page.keyboard.press('Escape')

  // The browser has kept the drawing by now.
  await page.waitForTimeout(1_500)
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await viewAtRest(page)
  await openList(page)
  await list(page).getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: TAKE_LIST.saveAgain, exact: true }).click()
  expect(await toolTickReads(page)).toEqual(afterStop)
  await page.keyboard.press('Escape')
  await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, CLOSE])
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
