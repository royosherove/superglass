import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, ui, viewAtRest } from './helpers.ts'

/**
 * An agent starts a presentation that the person walks themselves, and turns its slides when asked. The page
 * takes a list exactly as the server relays it and answers what an agent is told of each action
 * (`window.__app.remote.applyAndTell`): no server and no agent stand behind this case; what goes through a
 * server is held in mcp/ and cli/. Basic, on a drawing with three saved views.
 */

/** Sends one `factory` action to the page as the server relays it; answers what the page says became of it, once the view rests. */
async function agentAsks(page: Page, fields: Record<string, unknown>): Promise<string> {
  const told = await page.evaluate((action) => window.__app.remote.applyAndTell([action]) as Promise<Array<{ did: string }>>, { type: 'factory', ...fields })
  await viewAtRest(page)
  return told[0].did
}

/** What the tab would report of its view. */
const report = (page: Page) => page.evaluate(() => window.__app.remote.currentViewState() as { appMode: string; presenting: boolean; slides?: { word: string; at: number; count: number; name?: string } })

/** Whether the camera stands on the saved view of that name, as "Go to saved view" leaves it. */
const standsOn = (page: Page, name: string) =>
  page.evaluate((view) => {
    const { useDoc, bridge } = window.__app
    const saved = useDoc.getState().doc.views.find((one: { name: string }) => one.name === view)
    const pose = bridge.camera?.getPose()
    if (!saved || !pose) return false
    const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    return apart(pose.position, saved.pose.position) < 0.5 && apart(pose.target, saved.pose.target) < 0.5 && Math.abs(pose.zoom - saved.pose.zoom) < 0.01
  }, name)

const arrivesAt = (page: Page, name: string) => expect.poll(() => standsOn(page, name), { message: `the camera goes to the saved view “${name}”`, timeout: 10_000 }).toBe(true)

test('an agent starts a presentation in Basic and the tab stays in Basic; the person walks it by their own keys and the agent turns a slide; the report says the slide in hand; the last slide and a tab that presents no more answer a sentence', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'app=basic&sample=layered-system&theme=dark')

  // "present": true alone: the interface is hidden, the tab is still in Basic, and the answer says the keys.
  expect(await agentAsks(page, { present: true })).toBe('done. Presenting. Right click or → for the next view, ← to go back, Space plays and pauses, Esc ends. Slide in hand: view 1 of 3, "Overview".')
  expect(await ui(page, 'showUI')).toBe(false)
  await arrivesAt(page, 'Overview')
  expect(await report(page)).toMatchObject({ appMode: 'basic', presenting: true, slides: { word: 'view', at: 1, count: 3, name: 'Overview' } })

  // The agent turns the slide: the second view is on the stage and in the report.
  expect(await agentAsks(page, { slide: 'next' })).toBe('done. Slide in hand: view 2 of 3, "Services close-up".')
  await arrivesAt(page, 'Services close-up')
  expect((await report(page)).slides).toMatchObject({ at: 2, name: 'Services close-up' })

  // The person's own key goes on from there, and the report says it.
  await page.keyboard.press('ArrowRight')
  await arrivesAt(page, 'From above')
  await expect.poll(async () => (await report(page)).slides?.at, { timeout: 10_000 }).toBe(3)

  // A number goes there.
  expect(await agentAsks(page, { slide: 1 })).toBe('done. Slide in hand: view 1 of 3, "Overview".')
  await arrivesAt(page, 'Overview')

  // "next" until the last, then once more: the sentence of the last slide, and the view has not moved.
  await agentAsks(page, { slide: 'next' })
  await agentAsks(page, { slide: 'next' })
  await arrivesAt(page, 'From above')
  expect(await agentAsks(page, { slide: 'next' })).toBe('refused: This is the last slide (view 3 of 3, "From above"): nothing was turned. "slide": "first" goes back to the start.')
  expect(await standsOn(page, 'From above')).toBe(true)
  expect((await report(page)).slides).toMatchObject({ at: 3, name: 'From above' })

  // The person's own Esc: the interface is back, and a slide then answers that no presentation runs.
  await page.keyboard.press('Escape')
  await expect.poll(() => ui(page, 'showUI'), { timeout: 10_000 }).toBe(true)
  expect(await agentAsks(page, { slide: 'next' })).toBe('refused: No presentation runs on this tab, so no slide was turned. "present": true starts one.')
  const atRest = await report(page)
  expect([atRest.appMode, atRest.presenting, atRest.slides]).toEqual(['basic', false, undefined])
  expect(errors).toEqual([])
})
