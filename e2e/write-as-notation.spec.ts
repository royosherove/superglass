import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { WRITE_AS, writeAsCommand } from '../src/commands/defs/writeAsWords.ts'
import type { WrittenAs } from '../src/commands/defs/writeAsWords.ts'
import { openApp } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * “Write as a C4 model” and “Write as it was before” in the list of commands: the shapes of an example become the
 * shapes of a C4 model in one step of Undo, the run of the drawing stands and plays, and the second row
 * brings every shape back.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** Where a run keeps the pictures of the row and of the stage, when it is asked for them. */
const SHOTS = process.env.WRITE_AS_SHOTS

const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
/** The shapes of the main diagram as they stand, and how many of them are of the C4 model. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const { nodes } = window.__app.useDoc.getState().doc
    const all = Object.values(nodes) as Array<{ concept?: string }>
    return { nodes: JSON.parse(JSON.stringify(nodes)) as Record<string, unknown>, ofC4: all.filter(({ concept }) => concept?.startsWith('c4-')).length }
  })
/** What the run on the stage came to, once it is worked out for the drawing as it stands. */
async function cameTo(page: Page) {
  await page.waitForFunction(() => window.__app.factory?.useRun?.getState().status === 'ready', null, { timeout: 30_000 })
  return page.evaluate(() => {
    const { ended, stopped, items, spans } = window.__app.factory.useRun.getState().run
    return JSON.parse(JSON.stringify({ ended, stopped, items: items.length, spans })) as { items: number }
  })
}

/** Types the title of the command whole into the list of commands and presses Return on its row, which leads. */
async function writeAs(page: Page, to: WrittenAs): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(WRITE_AS[to].title.toLowerCase())
  const row = page.locator(`.palette__row[data-command="${writeAsCommand(to)}"]`)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await expect(row).toContainText(WRITE_AS[to].hint)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-${to}.png` })
  await page.keyboard.press('Enter')
}

test('an example becomes a C4 model and comes back by the two rows, and the run plays in between', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=observe&mode=2d&theme=light')
  const [before, stepsBefore, ranTo] = [await drawn(page), await steps(page), await cameTo(page)]
  expect(before.ofC4).toBe(0)
  expect(ranTo.items).toBeGreaterThan(0)

  await writeAs(page, 'c4')
  await expect.poll(async () => (await drawn(page)).ofC4).toBeGreaterThan(5)
  expect(await steps(page)).toBe(stepsBefore + 1)
  await expect(page.getByText(/^Notation: C4 model\. \d+ of \d+ shapes .*turned\..* brings the drawing back\.$/)).toBeVisible()
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stage-c4.png` })

  // To the engine it is the same factory: the run that stood still stands, and it plays.
  expect(await cameTo(page)).toEqual(ranTo)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stage-c4-plays.png` })
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === false)

  await writeAs(page, 'none')
  await expect.poll(async () => (await drawn(page)).nodes).toEqual(before.nodes)
  expect(await steps(page)).toBe(stepsBefore + 2)
  expect(await cameTo(page)).toEqual(ranTo)
  expect(errors).toEqual([])
})
