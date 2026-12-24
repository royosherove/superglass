import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CLOSE, DISCARD, PLAY, RECORD, RECORD_CORNER, SAVE, STOP, TAKE_LIST } from '../src/ui/record/recordWords.ts'
import { openApp, stageCentre, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, KEPT_CASE, serverIsBehind } from './record-kept.ts'

/*
 * A recording that is opened again from the list of the kept recordings plays the drawing that was recorded, in
 * the simple interface in Basic, by a real pointer at 1280 x 720, on the first drawing of the app.
 *
 * THE CASE NEEDS A BUILT COPY OF THE APP SERVED BY THE APP'S OWN SERVER, with a workspace it may write in: the
 * server keeps the recordings, and only a built copy holds the worker of a build, which a kept recording passes
 * on its way back. Against a page with no server the case is skipped.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name, exact: true })
const reads = async (page: Page) => (await corner(page).getByRole('button').allTextContents()).map((words) => words.replace(/\d+:\d\d$/, ''))
const list = (page: Page) => page.getByRole('dialog', { name: TAKE_LIST.name, exact: true })

/** The list opened by its row of More, while Record is on. */
async function listFromMore(page: Page): Promise<void> {
  const row = page.locator('.k-menu [data-menu-command="view.recordings"]')
  // The row is there once the folder has answered.
  await expect(async () => {
    if ((await page.locator('.k-menu').count()) > 0) await page.keyboard.press('Escape')
    await page.locator('[data-testid="lean-more"] button').click()
    await expect(row).toBeVisible({ timeout: 1_000 })
  }).toPass()
  await row.click()
  await expect(list(page)).toBeVisible()
}

/** How one shape is drawn, as the drawing on the stage says it: its outline, the picture that draws it, its size and its colour. */
interface Drawn {
  kind: string
  art: string | null
  size: { width: number; depth: number; height: number }
  fill: string
}

/** A shape as the drawing of the page holds it, as far as this case reads it. */
interface Laid {
  id: string
  kind: string
  art?: string
  size: Drawn['size']
  style: { fill: string }
}

/** The name that the drawing of the case that runs bears, and no other case, run or try of it. */
const ownName = (): string => `${KEPT_CASE} ${test.info().testId} ${test.info().workerIndex}-${test.info().repeatEachIndex}-${test.info().retry}`

test.afterEach(({ page }) => forgetKeptTakes(page, ownName()))

test('Play of a row of the list lays the drawing that was recorded: a shape that a picture draws is drawn by that picture, at its size and in its colour, as right after Stop', async ({ page, request }) => {
  test.skip(!(await serverIsBehind(request)), 'the app’s server keeps the recordings, and none answers behind this page')
  const errors = await openApp(page, 'app=basic&mode=2d&shell=lean')
  await viewAtRest(page)
  const name = ownName()
  await page.evaluate((to) => window.__app.useDoc.getState().renameDocument(to), name)
  await forgetKeptTakes(page, name)

  // One shape of the first drawing that a picture of an icon set draws, and how it is drawn right after Stop.
  const shape = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Laid[]).find((node) => node.kind === 'art' && node.art !== undefined)?.id ?? null)
  expect(shape).not.toBeNull()
  await tab(page, RECORD).click()
  await corner(page).getByRole('button', { name: RECORD }).click()
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.wheel(0, -300)
  await viewAtRest(page)
  await page.waitForTimeout(400)
  await corner(page).getByRole('button', { name: STOP }).click()
  await expect.poll(() => reads(page)).toEqual([PLAY, SAVE, DISCARD, CLOSE])
  const afterStop = await page.evaluate((id): Drawn => {
    const { kind, art, size, style } = window.__app.useDoc.getState().doc.nodes[id as string] as Laid
    return { kind, art: art ?? null, size, fill: style.fill }
  }, shape)
  expect(afterStop.kind).toBe('art')

  // The take leaves the corner and comes back from the folder by its row of the list.
  await corner(page).getByRole('button', { name: CLOSE, exact: true }).click()
  await listFromMore(page)
  const row = list(page).getByRole('listitem').filter({ hasText: name })
  await expect(row.getByRole('button')).toHaveText([TAKE_LIST.play, TAKE_LIST.saveAgain, TAKE_LIST.forget])

  // While a replay runs the stage holds the drawing of the take: every drawing that the stage is given from before
  // the press on, other than the one it holds now, is noted with how it draws the shape. A short take is over within a second.
  await page.evaluate((id) => {
    const { useDoc } = window.__app
    const mine = useDoc.getState().doc
    const noted: Drawn[] = []
    Object.assign(window, { replayDrew: noted })
    useDoc.subscribe(({ doc }: { doc: { nodes: Record<string, Laid | undefined> } }) => {
      const one = doc.nodes[id as string]
      if (doc !== mine && one) noted.push({ kind: one.kind, art: one.art ?? null, size: one.size, fill: one.style.fill })
    })
  }, shape)
  await corner(page).evaluate((drawn) => {
    const phases: string[] = []
    Object.assign(window, { cornerWas: phases })
    new MutationObserver(() => phases.push(drawn.getAttribute('data-phase') ?? '')).observe(drawn, { attributes: true, attributeFilter: ['data-phase'] })
  })
  await row.getByRole('button', { name: TAKE_LIST.play, exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { cornerWas: string[] }).cornerWas.slice(-2))).toEqual(['playing', 'taken'])
  const replayDrew = await page.evaluate(() => (window as unknown as { replayDrew: Drawn[] }).replayDrew)

  // No state of the replay passes by not being looked at: at least one was laid, and each draws the shape as it was drawn.
  expect(replayDrew.length).toBeGreaterThan(0)
  expect(replayDrew.filter((drawn) => JSON.stringify(drawn) !== JSON.stringify(afterStop))).toEqual([])
  expect(errors).toEqual([])
})
