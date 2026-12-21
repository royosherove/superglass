import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, openApp, ui, viewAtRest } from './helpers.ts'

/**
 * An agent points at a loop on the person's page: the action that selects, with one loop, picks it as a click on
 * its line does. The actions are sent to the page as the server relays them (`window.__app.remote.applyAndTell`):
 * no server stands behind this case.
 */

const agentSends = (page: Page, action: unknown) => page.evaluate(async (one) => ((await window.__app.remote.applyAndTell([one])) as Array<{ did: string }>)[0].did, action)
const reported = (page: Page) => page.evaluate(() => window.__app.remote.currentViewState().selection)
const picked = (page: Page, id: string | null) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
const pick = (loop: string) => ({ type: 'select', shapes: [], connectors: [], loops: [loop] })

test('select with one loop picks it on the page, and select with a shape lets it go', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openApp(page, 'mode=2d&sample=loops')
  await viewAtRest(page)
  await expect.poll(() => homeLoopCount(page)).toBe(3)

  await test.step('the loop is picked: the status line says it, nothing else is selected and the page reports it', async () => {
    expect(await agentSends(page, pick('h_east'))).toBe('done')
    await picked(page, 'h_east')
    await expect(page.locator('.chrome-status__hint')).toContainText('Loop from "Home" to "East".')
    expect(await reported(page)).toEqual({ shapes: [], connectors: [], loops: ['h_east'] })
    await viewAtRest(page)
    await page.screenshot({ path: testInfo.outputPath('loop-picked-by-select.png') })
  })

  await test.step('the same loop again changes nothing, and a loop that the diagram does not hold is refused: the pick stays', async () => {
    expect(await agentSends(page, pick('h_east'))).toBe('nothing to do')
    expect(await agentSends(page, pick('h_nowhere'))).toBe('refused: This page has no loop h_nowhere on its stage.')
    await picked(page, 'h_east')
  })

  await test.step('a select of a shape lets the loop go', async () => {
    expect(await agentSends(page, { type: 'select', shapes: ['n_east'], connectors: [] })).toBe('done')
    await picked(page, null)
    expect(await reported(page)).toEqual({ shapes: ['n_east'], connectors: [] })
  })
})
