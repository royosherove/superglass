import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * An agent turns the 3D view of a person one step round and shows it with or without perspective, as the keys
 * of the person do. The page takes a list exactly as the server relays it
 * (`window.__app.remote.applyUiActions`): no server stands behind these cases; what goes through one is held
 * in server/, mcp/ and cli/ (`viewReach.test.ts`).
 */

const IN_3D = 'sample=agent-platform-2027&mode=3d'
const FLAT = 'sample=agent-platform-2027&mode=2d'

/** Sends a list to the page as the server relays it; answers what became of each action when the page is done. */
const agentSends = (page: Page, actions: unknown[]): Promise<void> =>
  page.evaluate((list) => {
    const told = window.__app.remote.applyUiActions(list)
    ;(window as unknown as { told: Promise<boolean[]> }).told = told
  }, actions)
const agentDone = (page: Page) => page.evaluate(() => (window as unknown as { told: Promise<boolean[]> }).told)
const report = (page: Page) => page.evaluate(() => window.__app.remote.currentViewState())

/** What the page answers of each action of a list, in words. */
const agentIsTold = (page: Page, actions: unknown[]): Promise<string[]> =>
  page.evaluate(async (list) => ((await window.__app.remote.applyAndTell(list)) as Array<{ did: string }>).map((one) => one.did), actions)

/** The first chord of a command, read from the command itself. */
const chordOf = (page: Page, id: string): Promise<string> =>
  page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; keys: string[] }>).find((one) => one.id === command)!.keys[0], id)

const pressKeyOf = async (page: Page, id: string): Promise<void> => pressChord(page, await chordOf(page, id), 'windows')

/** Where the camera stands once the view rests, to a whole unit. */
async function stands(page: Page): Promise<number[]> {
  await viewAtRest(page)
  return page.evaluate(() => (window.__app.bridge.camera.getPose().position as number[]).map((n) => Math.round(n)))
}

/** The projection that the page reports once the view rests, and whether the switch of the View menu is ticked. */
async function perspective(page: Page): Promise<{ reported: string; ticked: boolean }> {
  await viewAtRest(page)
  const reported = (await report(page)).camera.projection as string
  const ticked = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; checked: () => boolean }>).find((one) => one.id === 'view.projection')!.checked())
  return { reported, ticked }
}

test.describe('an agent turns the 3D view of the person', () => {
  test('one step round is the step of the key of the person: after the action the camera stands where the key left it, for each of the four ways', async ({ page }) => {
    await openApp(page, IN_3D)
    for (const [way, back] of [['left', 'right'], ['right', 'left'], ['up', 'down'], ['down', 'up']]) {
      const start = await stands(page)
      await pressKeyOf(page, `view.orbit.${way}`)
      const byKey = await stands(page)
      expect(byKey, way).not.toEqual(start)
      await pressKeyOf(page, `view.orbit.${back}`)
      expect(await stands(page), way).toEqual(start)
      await agentSends(page, [{ type: 'view', orbit: way }])
      expect(await agentDone(page), way).toEqual([true])
      expect(await stands(page), way).toEqual(byKey)
      await agentSends(page, [{ type: 'view', orbit: back }])
      await agentDone(page)
    }
  })

  test('with and without perspective is the switch of the person: the page reports the projection that was asked and the switch of the View menu says the same', async ({ page }) => {
    await openApp(page, IN_3D)
    const without = { reported: 'orthographic', ticked: true }
    const withIt = { reported: 'perspective', ticked: false }
    await pressKeyOf(page, 'view.projection')
    expect(await perspective(page)).toEqual(without)
    await pressKeyOf(page, 'view.projection')
    expect(await perspective(page)).toEqual(withIt)
    await agentSends(page, [{ type: 'view', projection: 'orthographic' }])
    expect(await agentDone(page)).toEqual([true])
    expect(await perspective(page)).toEqual(without)
    await agentSends(page, [{ type: 'view', projection: 'perspective' }])
    await agentDone(page)
    expect(await perspective(page)).toEqual(withIt)
  })

  test('a step up at the top and a step down at the bottom turn nothing and the page says so; the page reports that an agent turned the view until the person turns it', async ({ page }) => {
    await openApp(page, IN_3D)
    const step = (way: string) => ({ type: 'view', orbit: way })
    await agentSends(page, [{ type: 'view', preset: 'top' }])
    await agentDone(page)
    const top = await stands(page)
    expect(await agentIsTold(page, [step('up')])).toEqual(['nothing to do; the view is at its top, so nothing turned'])
    expect(await stands(page)).toEqual(top)
    // Down and round from the top: the view is at none of the four viewpoints, and it was an agent that turned it.
    expect(await agentIsTold(page, [step('down'), step('left')])).toEqual(['done', 'done'])
    await viewAtRest(page)
    expect(await report(page)).toMatchObject({ viewpoint: 'free', turnedBy: 'agent' })
    await pressKeyOf(page, 'view.orbit.left')
    await viewAtRest(page)
    const theirs = await report(page)
    expect([theirs.viewpoint, theirs.turnedBy]).toEqual(['free', undefined])
    // Step by step down to the bottom, each from where the one before goes; then once more when the view rests there.
    const down = await agentIsTold(page, Array.from({ length: 9 }, () => step('down')))
    expect(down.slice(0, 7)).toEqual(Array(7).fill('done'))
    expect(down[8]).toBe('nothing to do; the view is at its bottom, so nothing turned')
    const bottom = await stands(page)
    expect(await agentIsTold(page, [step('down')])).toEqual(['nothing to do; the view is at its bottom, so nothing turned'])
    expect(await stands(page)).toEqual(bottom)
  })

  test('in the flat view nothing turns and nothing of the projection changes, and the page says to send the 3D view with it', async ({ page }) => {
    await openApp(page, FLAT)
    const kept = () => page.evaluate(() => [window.__app.useUI.getState().viewMode, window.__app.useUI.getState().projection])
    const start = await stands(page)
    const told = await agentIsTold(page, [{ type: 'view', orbit: 'left' }, { type: 'view', projection: 'orthographic' }, { type: 'view', preset: 'top', orbit: 'up' }])
    const sentence = (word: string): string => `refused: "${word}" is of the 3D view and the person is in the flat view, so nothing was changed. Send "mode": "3d" with it.`
    expect(told).toEqual([sentence('orbit'), sentence('projection'), sentence('orbit')])
    expect(await stands(page)).toEqual(start)
    expect(await kept()).toEqual(['2d', 'perspective'])
    await agentSends(page, [{ type: 'view', mode: '3d', orbit: 'left', projection: 'orthographic' }])
    expect(await agentDone(page)).toEqual([true])
    await viewAtRest(page)
    expect(await kept()).toEqual(['3d', 'orthographic'])
  })
})
