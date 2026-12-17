import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { EXPORT, MAKE_MOVIE } from '../src/ui/factory/movie/buttons.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/** The key under which the browser keeps the size of the interface's text. */
const TEXT_SIZE = 'superglass.textSize'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

type Box = { x: number; y: number; width: number; height: number }

/** Whether a box lies inside another, to half a pixel. */
const inside = (inner: Box, outer: Box): boolean =>
  inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5

const boxOf = (part: Locator): Promise<Box> =>
  part.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x, y, width, height }
  })

/** The dialog once it has come to rest: its animations have ended and its box is the same in two frames in a row. */
const atRest = (dialog: Locator): Promise<void> =>
  dialog.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((one) => one.finished))
    const box = () => JSON.stringify(el.getBoundingClientRect())
    for (let was = '', now = box(); was !== now; ) {
      await new Promise((frame) => requestAnimationFrame(frame))
      was = now
      now = box()
    }
  })

/** Opens the Export window on the diagram in a page of one width, at one size of text, and holds what stays in sight there. */
async function keepsInSight(page: Page, width: number, step: string | null): Promise<void> {
  await page.setViewportSize({ width, height: 720 })
  if (step !== null) {
    await page.addInitScript(([key, kept]) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, JSON.stringify({ step: kept }))
    }, [TEXT_SIZE, step] as const)
  }
  const errors = await openApp(page, 'sample=ai-software-factory&view=build&mode=2d')
  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  await expect(row('png')).toBeFocused()
  await atRest(dialog)

  // The whole window is in the page, with both buttons of its foot, and nothing in it is reached by a scroll to the side.
  const frame = await boxOf(dialog)
  expect(inside(frame, { x: 0, y: 0, width, height: 720 })).toBe(true)
  for (const name of ['Cancel', /^Export/]) {
    const button = dialog.getByRole('button', { name })
    expect(inside(await boxOf(button), frame)).toBe(true)
    await button.click({ trial: true })
  }
  expect(await dialog.evaluate((el) => [el, ...el.querySelectorAll('*')].filter((one) => one.scrollWidth > one.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(one).overflowX)).length)).toBe(0)

  // Every entry of the switch is in the window with its words whole, and the last one can be pressed.
  const entries = dialog.getByRole('radiogroup', { name: 'What to export' }).getByRole('radio')
  expect(await entries.count()).toBeGreaterThan(4)
  for (const entry of await entries.all()) {
    expect(inside(await boxOf(entry), frame)).toBe(true)
    expect(await entry.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  await entries.last().click()
  await expect(entries.last()).toHaveAttribute('aria-checked', 'true')
  await entries.first().click()
  await expect(entries.first()).toHaveAttribute('aria-checked', 'true')

  // A switch that is not asked to wrap is one row, as tall as its options and its frame's two lines.
  const sizes = dialog.getByRole('radiogroup').filter({ has: page.getByRole('radio', { name: '2×' }) })
  const options = await Promise.all((await sizes.getByRole('radio').all()).map(boxOf))
  expect(new Set(options.map((option) => option.y)).size).toBe(1)
  expect((await boxOf(sizes)).height).toBe(options[0].height + 2)

  // With PNG and SVG ticked the foot holds both names, and the ending of each is in sight.
  await row('png').focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(dialog.getByRole('button', { name: /^Export 2 files/ })).toBeEnabled()
  await atRest(dialog)
  // The line of the names is in the window and is not cut at its end, so the ending of the last name stands on it.
  const names = dialog.locator('.xd__file-name')
  expect((await names.innerText()).split(', ').map((name) => name.split('.').pop())).toEqual(['png', 'svg'])
  expect(await names.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(inside(await boxOf(names), frame)).toBe(true)
  expect(errors).toEqual([])
}

test('in a window of 520 px the Export window keeps its buttons and every entry of What to export in sight, and its foot shows both file names', async ({ page }) => {
  await keepsInSight(page, 520, null)
})

test('at the largest text the Export window keeps its buttons and every entry of What to export in sight, and its foot shows both file names', async ({ page }) => {
  await keepsInSight(page, 1280, LARGEST)
})

test('with two long names the foot of the Export window cuts the middle of each and shows both endings', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ai-software-factory&view=story&mode=2d')
  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  await expect(dialog.getByRole('radio', { name: 'The story', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect(row('mp4')).toBeFocused()

  // MP4 is ticked as the window opens; PowerPoint is ticked beside it, and its file is made first.
  for (const format of ['webm', 'gif', 'pptx']) {
    await page.keyboard.press('ArrowDown')
    await expect(row(format)).toBeFocused()
  }
  await page.keyboard.press('Space')
  await expect(dialog.getByRole('button', { name: /^Export 2 files/ })).toBeEnabled()
  await atRest(dialog)
  const names = dialog.locator('.xd__file-name')
  const whole = (await names.innerText()).split(', ')
  expect(whole.map((name) => name.split('.').pop())).toEqual(['pptx', 'mp4'])
  expect(whole[0].slice(0, -'.pptx'.length)).toBe(whole[1].slice(0, -'.mp4'.length))
  // The names are longer than the foot: each beginning is cut, and both endings stand inside the line.
  const beginnings = names.locator('.xd__file-stem')
  await expect(beginnings).toHaveCount(2)
  for (const beginning of await beginnings.all()) expect(await beginning.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  const endings = names.locator('[data-ending]')
  await expect(endings).toHaveText(['.pptx', '.mp4'])
  for (const ending of await endings.all()) expect(inside(await boxOf(ending), await boxOf(names))).toBe(true)
  await expect(dialog.locator('.xd__file')).toContainText('Your browser may ask to allow several downloads.')
  expect(errors).toEqual([])
})

test('a reason of a format that is not ticked is no alert and leaves Export live; a ticked format that is not in hand says which one to untick', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&view=movie')
  // A movie of the story, made on the Movie card, is longer than a GIF can be; "Export" on the card opens the window on it.
  const onCard = (name: string) => page.locator('.movie-card').getByRole('button', { name, exact: true })
  await viewAtRest(page)
  await onCard(MAKE_MOVIE).click()
  await onCard(EXPORT).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  const button = dialog.getByRole('button', { name: /^Export/ })
  const alert = dialog.getByRole('alert')
  await expect(row('mp4')).toBeFocused()

  // GIF in hand and not ticked: its reason is a sentence and no alert, and Export still makes the MP4.
  await page.keyboard.press('End')
  await expect(row('gif')).toBeFocused()
  await expect(row('gif')).toHaveAttribute('aria-checked', 'false')
  await expect(dialog.getByText(/^This movie is longer than a GIF can be \(1 minute\)\. /)).toBeVisible()
  await expect(alert).toHaveCount(0)
  await expect(button).toHaveText(/^Export MP4/)
  await expect(button).toBeEnabled()

  // GIF ticked and MP4 in hand: Export rests, and the alert names the format and says what to do.
  await page.keyboard.press('Space')
  await page.keyboard.press('Home')
  await expect(row('mp4')).toBeFocused()
  await expect(alert).toHaveText(/^GIF: .* Untick GIF to export the rest\.$/)
  await expect(button).toBeDisabled()
  expect(errors).toEqual([])
})

test('an export that is begun outside the Export window, in a format its list does not have, leaves the window open and answering keys', async ({ page }) => {
  // The window is drawn inside a boundary that takes its errors: what it said is read from the console.
  const crashes: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /crashed|Maximum update depth/.test(message.text())) crashes.push(message.text().split('\n')[0])
  })
  const errors = await openApp(page, 'sample=ai-software-factory&view=build&mode=2d')
  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  await expect(row('png')).toBeFocused()

  // The diagram has no Markdown: the export is refused, and the window says so with PNG still in hand.
  expect(await page.evaluate(() => window.__app.exportApi.saveExport('md'))).toBe('failed')
  await expect(dialog.getByRole('alert')).toContainText('Markdown')
  await expect(row('png')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(row('jpeg')).toBeFocused()

  // The browser keeps no format that the diagram does not have.
  expect(await page.evaluate(() => Object.values({ ...window.localStorage }).join(' '))).not.toContain('"format":"md"')
  expect(crashes).toEqual([])
  expect(errors).toEqual([])
})
