import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { THE_3D_VIEW, THIS_DRAWING } from '../src/ui/settings/words.ts'
import { openApp, openSettingsHeading, toSettingsTab } from './helpers.ts'
import { partsBehind } from './settingsLookKit.ts'

/**
 * Settings covers the middle of the drawing. A choice of "Look" whose change the drawing shows beside the window
 * adds nothing to the window; each other choice draws a small picture under its line. This file holds what both
 * lean on: the stage stays in sight beside the window, and each picture is seen whole once its heading is open.
 */

const INTERFACES = { classic: 'sample=layered-system&mode=3d&shell=full', simple: 'sample=layered-system&mode=3d&shell=lean' }

/** The least width of the stage, in pixels, that stays in sight at one side of Settings: 288 were measured in the classic interface and 340 in the simple one. */
const STAGE_IN_SIGHT = 280

/** The one part behind a heading of "Look" that draws no picture: the drawing beside the window shows its change. */
const ON_THE_STAGE = 'drawingLook'
/** The headings of "Look" and the parts behind each that draw a small picture. */
const HEADINGS = [THIS_DRAWING, THE_3D_VIEW].map((heading) => [heading, partsBehind(heading).filter((part) => part !== ON_THE_STAGE)] as const)

/** The rows of the page that are asked for the stage, from under the bars to over the status line. */
const ROWS = [200, 280, 360, 440, 520]

/** For each row and every second pixel of it: whether the stage itself is what a person sees there. */
const stageByRow = (page: Page): Promise<boolean[][]> =>
  page.evaluate((rows) => rows.map((y) => Array.from({ length: window.innerWidth / 2 }, (_, at) => document.elementFromPoint(at * 2, y)?.tagName === 'CANVAS')), ROWS)

/** How many pixels of the stage stand in one stretch right beside the window, at its wider side, in the row that shows the most. */
function inSightBeside(stage: boolean[][], window: { x: number; width: number }): number {
  const stretch = (row: boolean[], from: number, step: number): number => {
    let at = from
    while (row[at]) at += step
    return Math.abs(at - from) * 2
  }
  return Math.max(...stage.flatMap((row) => [stretch(row, Math.floor(window.x / 2) - 1, -1), stretch(row, Math.ceil((window.x + window.width) / 2), 1)]))
}

/** The box of a thing on the page once it rests. */
async function boxAtRest(thing: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  let box = (await thing.boundingBox())!
  await expect(async () => {
    const was = box
    box = (await thing.boundingBox())!
    expect(box).toEqual(was)
  }).toPass({ timeout: 10_000 })
  return box
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface, in a window of 1280 by 720 Settings leaves the stage in sight beside it, and each small picture of Look stands whole in the window once its heading is open`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    for (const text of ['usual', 'largest'] as const) {
      // The largest interface text is kept as a person's choice before the page loads again.
      if (text === 'largest') await page.addInitScript(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
      await openApp(page, query)
      const stage = await stageByRow(page)
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      const settings = page.locator('.k-dialog.settings')
      const panel = settings.locator('[role="tabpanel"]:not([hidden])')
      const pictures = settings.locator('svg.settings__sample')

      // At the usual text the stage stays in sight beside the window, under no bar and no panel.
      if (text === 'usual') expect(inSightBeside(stage, await boxAtRest(settings)), 'the stage in sight beside Settings').toBeGreaterThanOrEqual(STAGE_IN_SIGHT)

      // Every picture is in the page and none is in sight: the tab opens with its lines alone.
      await expect(pictures).toHaveCount(HEADINGS.flatMap(([, parts]) => parts).length)
      await expect(pictures.filter({ visible: true })).toHaveCount(0)

      for (const [heading, parts] of HEADINGS) {
        await openSettingsHeading(page, heading)
        for (const part of parts) {
          const picture = settings.locator(`[data-settings-part="${part}"] svg.settings__sample`)
          await picture.scrollIntoViewIfNeeded()
          await expect(picture).toBeVisible()
          const [within, box] = [await boxAtRest(panel), await boxAtRest(picture)]
          expect(box.x >= within.x && box.y >= within.y && box.x + box.width <= within.x + within.width && box.y + box.height <= within.y + within.height, `${text} text: the picture of ${part} whole in the window`).toBe(true)
        }
      }
    }
  })
}
