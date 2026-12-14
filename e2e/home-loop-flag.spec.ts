import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopPoint, openApp, ui, viewAtRest } from './helpers.ts'

/**
 * A loop that somebody else added, changed or removed, in a real browser and in both interfaces: it is counted
 * among the changes by others, a click on its line takes its flag, "Go to the next flag" picks it, and the
 * message of what was removed names it by its two shapes.
 *
 * No server stands behind these cases: a change is laid as the link to the workspace lays it, the two versions of
 * the drawing through the page's door for changes of others (`window.__app.changeFlags`), by the name of an
 * agent, and the newer one onto the stage. The other version is made in the page from the drawing that it holds,
 * by the store's own action on a loop, and the page is put back before the change is laid.
 */

const chip = (page: Page) => page.locator('.flag-count__count')
const drawn = (page: Page, loops: number) => expect.poll(() => homeLoopCount(page)).toBe(loops)
const picked = (page: Page, id: string | null) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
const selected = (page: Page) =>
  page.evaluate(() => {
    const { nodeIds, edgeIds } = window.__app.useUI.getState().selection
    return nodeIds.length + edgeIds.length
  })
const said = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

/**
 * What happens to a loop: the person takes it out themselves (`takeOut`, and the page remembers the drawing with
 * it), somebody else puts that drawing back (`putBack`), gives a loop another colour (`recolour`) or removes one
 * (`remove`).
 */
type Deed = 'takeOut' | 'putBack' | 'recolour' | 'remove'

const done = (page: Page, deed: Deed, loop = '') =>
  page.evaluate(
    ({ deed, loop }) => {
      const { useDoc, changeFlags } = window.__app
      const store = () => useDoc.getState() as unknown as { doc: object; removeHomeLoop(id: string): void; updateHomeLoop(id: string, patch: { color: string }): boolean }
      const kept = window as unknown as { withTheLoop?: object }
      const before = store().doc
      let after = kept.withTheLoop
      if (deed !== 'putBack') {
        if (deed === 'recolour') store().updateHomeLoop(loop, { color: '#ff8fb1' })
        else store().removeHomeLoop(loop)
        after = store().doc
        if (deed === 'takeOut') {
          kept.withTheLoop = before
          return
        }
        useDoc.setState({ doc: before })
      }
      changeFlags.noteOutsideChange(before, after, { by: 'mcp' })
      useDoc.setState((state: { revision: number }) => ({ doc: after, revision: state.revision + 1 }))
    },
    { deed, loop },
  )

for (const [shell, query] of [
  ['classic', ''],
  ['simple', '&shell=lean'],
] as const) {
  test(`a loop that somebody else added is counted among the changes, Go to the next flag picks it and takes its flag, and a loop that somebody else removed is named in the message (the ${shell} interface)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await openApp(page, `mode=2d&sample=loops${query}`)
    await viewAtRest(page)
    await drawn(page, 3)

    await test.step('nothing is counted while nobody else changed the drawing, also after the person took a loop out', async () => {
      await done(page, 'takeOut', 'h_east')
      await drawn(page, 2)
      await expect(chip(page)).toHaveCount(0)
    })

    await test.step('somebody else adds a loop: the count says one change', async () => {
      await done(page, 'putBack')
      await drawn(page, 3)
      await expect(chip(page)).toHaveText('1 change')
    })

    await test.step('somebody else gives a second loop another colour; a click on its line picks it and takes its flag', async () => {
      await done(page, 'recolour', 'h_north')
      await expect(chip(page)).toHaveText('2 changes')
      await viewAtRest(page)
      const at = await homeLoopPoint(page, 'h_north')
      expect(at).not.toBeNull()
      await page.mouse.click(at!.x, at!.y)
      await picked(page, 'h_north')
      await expect(chip(page)).toHaveText('1 change')
    })

    await test.step('"Go to the next flag", by the button of the count, picks the loop that was added: nothing is selected, and the count is gone', async () => {
      await page.locator('.flag-count__next').click()
      await picked(page, 'h_east')
      expect(await selected(page)).toBe(0)
      await expect(chip(page)).toHaveCount(0)
    })

    await test.step('somebody else removes a loop: the message names it by its two shapes', async () => {
      await done(page, 'remove', 'h_southwest')
      await drawn(page, 2)
      await expect.poll(() => said(page)).toContain('Removed by an agent: the loop from “Home” to “South-west”.')
    })
  })
}
