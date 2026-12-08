import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { clientAndItsNorthDot, glide } from './dotPull.ts'
import { edgeCount, openApp, viewAtRest } from './helpers.ts'

/**
 * In the AI factory a loop that says "While … is true" goes round in a run: a line pulled out of a shape's dot
 * and let go on the same shape, then the command from the list, with real keys and a real pointer on the tiny
 * example, whose "Client" is given two ways to end, passed and failed. What the choice lays is read from the
 * drawing, the message and the loop's card from the page. Nothing here asks the page's server for a source file,
 * so the same case runs against a built app.
 */

const QUERY = 'app=factory&view=build&mode=2d'

/**
 * Opens the tiny example in a session the browser keeps (an example opened from a link is not kept, by the app's
 * own rule, so its document is taken from such a page and laid into a page of the browser's own), with "Client"
 * ending as passed in 80% of its visits and as failed in 20%.
 */
async function openTinyThatCanFail(page: Page): Promise<string[]> {
  await openApp(page, `${QUERY}&sample=tiny`)
  const tiny = await page.evaluate(() => window.__arch3d.useDoc.getState().doc)
  const client = (Object.values(tiny.nodes) as { label: string; factory?: object }[]).find((node) => node.label === 'Client')!
  client.factory = { ...client.factory, outcomes: { passed: 0.8, failed: 0.2 } }
  const errors = await openApp(page, QUERY)
  await page.evaluate((doc) => {
    window.__arch3d.useDoc.getState().setDocument(doc)
    window.__arch3d.runCommand('view.fit')
  }, tiny)
  await viewAtRest(page)
  return errors
}

/** Pulls a connector out of the north dot of "Client", away from the shape, and lets go back on the middle of "Client". */
async function pullBackOntoClient(page: Page): Promise<void> {
  const client = await clientAndItsNorthDot(page)
  await page.mouse.move(client.middle.x, client.middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, client.middle, client.dot)
  await page.mouse.down()
  const away = { x: client.dot.x - 60, y: client.dot.y - 50 }
  await glide(page, client.dot, away)
  await glide(page, away, client.middle)
  await page.mouse.up()
}

/** The loop on "Client" as the drawing holds it, and after how many laps "Client" gives up (nothing: no number is stored). */
const loopOnClient = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__arch3d.useDoc.getState()
    const client = (Object.values(doc.nodes) as { id: string; label: string; factory?: { laps?: number } }[]).find((node) => node.label === 'Client')!
    const loop = (
      Object.values(doc.edges) as {
        logic?: string
        label: string
        source: { nodeId: string }
        target: { nodeId: string }
        style: { dash: string; arrowEnd: string }
        factory?: { role?: string; on?: string }
      }[]
    ).find((edge) => edge.source.nodeId === client.id && edge.target.nodeId === client.id)!
    return {
      says: loop.logic ?? null,
      is: loop.factory?.role ?? null,
      when: loop.factory?.on ?? null,
      text: loop.label,
      line: loop.style.dash,
      head: loop.style.arrowEnd,
      laps: client.factory?.laps ?? null,
    }
  })

/** The title of a command, read from the command itself. */
const titleOf = (page: Page, id: string) => page.evaluate((id) => window.__arch3d.allCommands().find((command: { id: string }) => command.id === id).title as string, id)

const AS_PULLED = { says: null, is: null, when: null, text: '', line: 'dotted', head: 'none', laps: null }
const GOES_ROUND = { says: 'while', is: 'flow', when: 'failed', text: 'failed', line: 'solid', head: 'arrow', laps: 3 }
const MESSAGE = 'The loop is a hand-off now: work comes round again when Client ends as failed. Client gives up after 3 laps.'
const CARD = 'Again while Client ends as failed, at most 3 visits in all. One piece of work ends as passed: it comes round only in a load, or where a step of a story says so.'

test('in the AI factory "Loop: while … is true" from the list of commands makes a pulled loop a hand-off for "failed" with three laps; a message and the loop’s card say so; one undo makes it a dotted relation again', async ({ page }) => {
  const errors = await openTinyThatCanFail(page)
  const before = await edgeCount(page)
  await pullBackOntoClient(page)
  expect(await edgeCount(page)).toBe(before + 1)
  expect(await loopOnClient(page)).toEqual(AS_PULLED)

  const title = await titleOf(page, 'loop.while')
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('loop while', { delay: 20 })
  await expect(page.getByRole('option').first()).toContainText(title)
  await page.keyboard.press('Enter')

  await expect.poll(() => loopOnClient(page)).toEqual(GOES_ROUND)
  await expect(page.getByRole('log').getByText(MESSAGE)).toBeVisible()

  // The loop is still selected: its card, by the keyboard, says what a run does with it.
  await page.keyboard.press('/')
  await page.keyboard.type('what is')
  await page.keyboard.press('Enter')
  await expect(page.locator('.whatis-open__card .line-says > [data-line="is"]')).toHaveText(CARD)
  await page.keyboard.press('Escape')
  await expect(page.locator('.whatis-open__card')).toHaveCount(0)

  // One undo takes the hand-off, its "When", the laps and what the loop says away together; redo lays them again.
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => loopOnClient(page)).toEqual(AS_PULLED)
  expect(await edgeCount(page)).toBe(before + 1)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(() => loopOnClient(page)).toEqual(GOES_ROUND)
  expect(errors).toEqual([])
})

test('in the AI factory the row "While … is true" of the button "Loop" on a selected loop’s bar lays the same, and "Nothing said" takes it off again and says what went and what the shape keeps', async ({ page }) => {
  const errors = await openTinyThatCanFail(page)
  await pullBackOntoClient(page)
  expect(await loopOnClient(page)).toEqual(AS_PULLED)

  const loop = page.getByRole('button', { name: 'Loop', exact: true })
  await loop.click()
  await page.getByRole('menuitemcheckbox', { name: 'While … is true' }).click()
  await expect.poll(() => loopOnClient(page)).toEqual(GOES_ROUND)
  await expect(page.getByRole('log').getByText(MESSAGE)).toBeVisible()

  // "Nothing said" takes off the hand-off that "While" laid: the loop is as it was pulled, and "Client" keeps its laps.
  await loop.click()
  await expect(page.getByRole('menuitemcheckbox', { name: 'While … is true' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('menuitemcheckbox', { name: 'Nothing said' }).click()
  await expect.poll(() => loopOnClient(page)).toEqual({ ...AS_PULLED, laps: 3 })
  await expect(page.getByRole('log').getByText('The loop is a relation again: its hand-off and its "When" (failed) are taken off. Client keeps its 3 laps', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})
