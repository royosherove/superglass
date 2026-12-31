import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled } from './helpers.ts'

/*
 * What "Tidy the connectors" and "Arrange the shapes" say is on the page while their step stands: Undo takes the
 * step back and its messages with it, and Redo does not say them again. Read where a person reads: in the pop-ups
 * of the classic interface, at the right of the line over the stage in the simple one.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAID = '.chrome-toast:not([data-leaving]), .lean-said__words'
const said = (page: Page): Promise<string> => page.evaluate((where) => [...document.querySelectorAll<HTMLElement>(where)].map((one) => one.innerText).join(' '), SAID)
/** Of this step alone: the words of either message. */
const OF_THE_STEP = /Tidied|Arranged|crossings? now|hand-made|through a shape/

for (const { where, shell } of [
  { where: 'the classic interface', shell: '&shell=classic' },
  { where: 'the simple interface', shell: '&shell=lean' },
]) {
  for (const command of ['arrange.tidyConnectors', 'arrange.shapes.right']) {
    test(`${where}: ${command} is no longer said once it is undone`, async ({ page }) => {
      await openApp(page, `sample=dev-workflow&mode=2d${shell}`)
      await page.evaluate(() => {
        window.__app.useDoc.getState().apply((draft: { edges: Record<string, { waypoints?: unknown }> }) => {
          for (const edge of Object.values(draft.edges).slice(0, 3)) edge.waypoints = [{ x: 900, z: -700 }]
        })
      })
      await page.evaluate((id) => window.__app.runCommand(id), command)
      // An arrangement of this size is worked out beside the page: a line says so until its step is written.
      await expect.poll(() => said(page), { timeout: 30_000 }).toMatch(OF_THE_STEP)
      await page.keyboard.press('ControlOrMeta+z')
      // At once: a pop-up goes by itself too, once it has been there long enough to be read.
      await expect.poll(() => said(page), { timeout: 1200 }).not.toMatch(OF_THE_STEP)
      await page.keyboard.press('ControlOrMeta+Shift+z')
      await settled(page)
      expect(await said(page)).not.toMatch(OF_THE_STEP)
    })
  }
}
