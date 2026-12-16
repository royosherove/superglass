import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { stageBox, win } from './phasesWindow.ts'

/**
 * What stays while the phases' window is put away, the chip with "Show phases" and the arrows of the phases:
 * it stands in the bottom right corner of the stage, whole inside it, on nothing else that takes a press, and
 * nothing at the top of the stage starts lower for it. By a real pointer; every box is read from the page once
 * the view rests.
 */

const EXAMPLE = 'sample=ticket-in-three-phases'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 640 },
] as const
/** How far from the edges of its corner the chip may stand, in px: the air of its frame and its own border. */
const NEAR = 24

const chip = (page: Page) => page.getByTestId('phases-chip')
/** The tab of a view, in the classic UI and in the simple one. */
const place = (page: Page, name: string) => page.locator('.factory-tabs [role="tab"], .lean-places [role="tab"]').filter({ hasText: name }).first()

async function putAway(page: Page): Promise<void> {
  await win(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
  await expect(win(page)).toHaveCount(0)
  await expect(chip(page)).toBeVisible()
  await viewAtRest(page)
}

/** The chip as the page has it: its seat's box and corner, what else takes a press under it, whether it is on top there, and where the app's floating bars start. */
const chipOnPage = (page: Page) =>
  page.evaluate(() => {
    const seat = document.querySelector<HTMLElement>('.ph-away')!
    const box = seat.getBoundingClientRect()
    const pressed = [...document.querySelectorAll<HTMLElement>('button, a, input, select, [role="button"], [role="radio"], [role="tab"], [role="toolbar"]')]
    const under = pressed
      .filter((one) => !seat.contains(one) && !one.contains(seat))
      .filter((one) => {
        const other = one.getBoundingClientRect()
        return other.width > 0 && other.height > 0 && other.left < box.right && other.right > box.left && other.top < box.bottom && other.bottom > box.top
      })
      .map((one) => `${one.tagName} ${one.className} ${one.textContent?.slice(0, 20)}`)
    const points = [
      [box.left + 2, box.top + 2],
      [box.right - 2, box.top + 2],
      [box.left + 2, box.bottom - 2],
      [box.right - 2, box.bottom - 2],
      [(box.left + box.right) / 2, (box.top + box.bottom) / 2],
    ]
    const footBars = [...document.querySelectorAll('.chrome-viewbar__stack, .factory-playback__bar')].map((bar) => bar.getBoundingClientRect()).filter((bar) => bar.height > 0)
    return {
      corner: seat.dataset.corner,
      box: { x: box.left, y: box.top, width: box.width, height: box.height },
      under,
      onTop: points.every(([x, y]) => seat.contains(document.elementFromPoint(x, y))),
      barsStartAt: [...document.querySelectorAll('.app__stage > .app__overlay')].map((layer) => Math.round(layer.getBoundingClientRect().top)),
      bands: document.querySelectorAll('.ph-band').length,
      footBarsTop: footBars.length > 0 ? Math.min(...footBars.map((bar) => bar.top)) : null,
    }
  })

/** The chip stands in the bottom right corner of the stage: whole inside, near its right edge, and near its foot or, where bars stand along the foot (the camera's row and the zoom's buttons, the run's controls), near their top. */
async function standsInFirstCorner(page: Page): Promise<void> {
  const stage = await stageBox(page)
  const said = await chipOnPage(page)
  expect(said.corner).toBe('bottomRight')
  expect(said.box.x).toBeGreaterThanOrEqual(stage.x)
  expect(said.box.y).toBeGreaterThanOrEqual(stage.y)
  const right = stage.x + stage.width - (said.box.x + said.box.width)
  expect(right).toBeGreaterThanOrEqual(0)
  expect(right).toBeLessThanOrEqual(NEAR)
  const floor = Math.min(stage.y + stage.height, said.footBarsTop ?? Infinity)
  const foot = floor - (said.box.y + said.box.height)
  expect(foot).toBeGreaterThanOrEqual(0)
  expect(foot).toBeLessThanOrEqual(NEAR)
  expect(said.under, 'what else takes a press under the chip').toEqual([])
  expect(said.onTop, 'the chip is on top at its corners and its middle').toBe(true)
  // Nothing at the top of the stage starts lower for the chip: no band, and the app's floating bars start at the stage's top.
  expect(said.bands).toBe(0)
  expect(said.barsStartAt.length).toBeGreaterThan(0)
  for (const top of said.barsStartAt) expect(top).toBe(Math.round(stage.y))
}

for (const [ui, shell] of INTERFACES) {
  for (const size of SIZES) {
    test(`in ${ui} in Basic at ${size.width} x ${size.height} the x leaves “Show phases” in the bottom right corner of the stage, on nothing else that takes a press, and nothing at the stage’s top starts lower`, async ({ page }) => {
      await page.setViewportSize(size)
      const errors = await openApp(page, `app=basic&${EXAMPLE}&mode=2d${shell}`)
      await putAway(page)
      await standsInFirstCorner(page)
      // A press that does not move is the press of today: an arrow steps the phase, “Show phases” brings the window back.
      await chip(page).getByRole('button', { name: 'Next phase' }).click()
      await expect(chip(page)).toContainText('Today, 1 of 3')
      await viewAtRest(page)
      await standsInFirstCorner(page)
      await chip(page).getByRole('button', { name: 'Show the phases’ window' }).click()
      await expect(win(page)).toBeVisible()
      await expect(chip(page)).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }

  test(`in ${ui} the chip stands in the same corner in Build, in Simulate and in the view Phases, in the dark theme too`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, `${EXAMPLE}&mode=2d&theme=dark${shell}`)
    await putAway(page)
    await standsInFirstCorner(page)
    for (const view of ['Simulate', 'Phases']) {
      await place(page, view).click()
      await expect(chip(page)).toBeVisible()
      await viewAtRest(page)
      // The chip is looked at again a few times a second: its place is read once it has stood still.
      await expect.poll(async () => (await chipOnPage(page)).under).toEqual([])
      await standsInFirstCorner(page)
      await expect(page.locator('.ph-away')).toHaveCount(1)
    }
  })
}

test('in the classic UI in 3D, in the view Phases, the chip in the bottom right corner stands over the camera’s row and the zoom’s buttons, on neither', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  await openApp(page, `${EXAMPLE}&mode=3d&view=phases`)
  await putAway(page)
  const said = await chipOnPage(page)
  expect(said.footBarsTop).not.toBeNull()
  await standsInFirstCorner(page)
})
