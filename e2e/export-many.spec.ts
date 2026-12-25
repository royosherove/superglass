import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Download, Page } from '@playwright/test'
import { EXPORT, MAKE_MOVIE } from '../src/ui/factory/movie/buttons.ts'
import { appIsUp, openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/** First bytes every file of a format starts with. */
const BEGINS = { png: /^\x89PNG/, svg: /^<svg|^<\?xml/ }

test('two formats ticked by keys alone are exported by one press, each as its own file under the name of the drawing; what was ticked is there when the window opens again', async ({ page }) => {
  const errors = await openApp(page, 'sample=kitchen&mode=3d')
  const downloads: Download[] = []
  page.on('download', (download) => downloads.push(download))

  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  const button = dialog.getByRole('button', { name: /^Export/ })
  const foot = dialog.locator('.xd__file')

  // As it opens: the keyboard is on PNG, its box alone is ticked, and the button names it.
  await expect(row('png')).toBeFocused()
  await expect(dialog.locator('[role="option"][aria-checked="true"]')).toHaveCount(1)
  await expect(row('png')).toHaveAttribute('aria-checked', 'true')
  await expect(button).toHaveText(/^Export PNG/)

  // The arrow keys move the hand and turn no box; Space turns the box of the row in hand.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(row('svg')).toBeFocused()
  await expect(row('svg')).toHaveAttribute('aria-checked', 'false')
  await expect(button).toHaveText(/^Export PNG/)
  await page.keyboard.press('Space')
  await expect(row('svg')).toHaveAttribute('aria-checked', 'true')
  await expect(row('png')).toHaveAttribute('aria-checked', 'true')
  await expect(button).toHaveText(/^Export 2 files/)
  const names = (await foot.locator('.xd__file-name').innerText()).split(', ')
  expect(names).toHaveLength(2)
  expect(names.map((name) => name.split('.').pop())).toEqual(['png', 'svg'])
  await expect(foot).toContainText('Your browser may ask to allow several downloads.')

  // One press: both files come, in the order of the list, each under the name the foot said.
  await page.keyboard.press('Enter')
  await expect.poll(() => downloads.length, { timeout: 60_000 }).toBe(2)
  expect(downloads.map((download) => download.suggestedFilename())).toEqual(names)
  for (const [at, format] of (['png', 'svg'] as const).entries()) expect(readFileSync(await downloads[at].path(), 'latin1').slice(0, 16)).toMatch(BEGINS[format])
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Exported 2 files: PNG and SVG', { exact: true })).toBeVisible()
  await expect(page.locator('.chrome-toast__text').filter({ hasText: /^Exported/ })).toHaveCount(1)

  // The window opens again with what was ticked; Space on the row in hand takes its tick off, and the button names the one that is left.
  await pressChord(page, 'Mod+E', 'windows')
  await expect(dialog.locator('[role="option"][aria-checked="true"]')).toHaveCount(2)
  await expect(row('svg')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(row('svg')).toHaveAttribute('aria-checked', 'false')
  await expect(button).toHaveText(/^Export PNG/)
  await expect(foot).not.toContainText('several downloads')

  // With no box ticked Export rests and the window says why; a tick brings it back.
  await page.keyboard.press('Home')
  await page.keyboard.press('Space')
  await expect(dialog.locator('[role="option"][aria-checked="true"]')).toHaveCount(0)
  await expect(button).toBeDisabled()
  await expect(dialog.getByRole('alert')).toHaveText('Tick a format to export.')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await expect(button).toBeEnabled()
  await expect(button).toHaveText(/^Export PNG/)
  expect(downloads).toHaveLength(2)
  expect(errors).toEqual([])
})

test('in AI factory each entry of What to export keeps its own ticks while the window is open: the diagram and the story each show the ones they were left with', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&view=build&mode=2d')
  let downloads = 0
  page.on('download', () => downloads++)

  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const entry = (name: string) => dialog.getByRole('radiogroup', { name: 'What to export' }).getByRole('radio', { name, exact: true })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  const ticked = dialog.locator('[role="option"][aria-checked="true"]')
  const button = dialog.getByRole('button', { name: /^Export/ })
  const tickedAre = async (...formats: string[]) => {
    await expect(ticked).toHaveCount(formats.length)
    for (const format of formats) await expect(row(format)).toHaveAttribute('aria-checked', 'true')
  }

  // The diagram: PNG alone as the window opens, then SVG beside it by the keys.
  await expect(entry('The diagram')).toHaveAttribute('aria-checked', 'true')
  await tickedAre('png')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(row('svg')).toBeFocused()
  await page.keyboard.press('Space')
  await tickedAre('png', 'svg')
  await expect(button).toHaveText(/^Export 2 files/)

  // The story has ticks of its own: the row in hand alone the first time, then a second box by the pointer.
  await entry('The story').click()
  await expect(entry('The story')).toHaveAttribute('aria-checked', 'true')
  await expect(ticked).toHaveCount(1)
  await expect(dialog.locator('[role="option"][aria-checked="true"][aria-selected="true"]')).toHaveCount(1)
  const first = (await ticked.getAttribute('data-format')) ?? ''
  expect(first).not.toBe('pptx')
  await row('pptx').locator('.xd__format-tick').click()
  await tickedAre(first, 'pptx')

  // By the switch each entry shows the ticks it was left with.
  await entry('The diagram').click()
  await expect(entry('The diagram')).toHaveAttribute('aria-checked', 'true')
  await tickedAre('png', 'svg')
  await expect(button).toHaveText(/^Export 2 files/)
  await entry('The story').click()
  await expect(entry('The story')).toHaveAttribute('aria-checked', 'true')
  await tickedAre(first, 'pptx')

  // An entry of one format has no box.
  await entry('The trace').click()
  await expect(entry('The trace')).toHaveAttribute('aria-checked', 'true')
  await expect(dialog.locator('[role="option"]')).toHaveCount(1)
  await expect(dialog.locator('[role="option"][aria-checked]')).toHaveCount(0)

  // Closed on the trace, the window opens again on the diagram (Build is the view that is open) as a window always opens
  // on another entry: the row in hand alone is ticked.
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await pressChord(page, 'Mod+E', 'windows')
  await expect(entry('The diagram')).toHaveAttribute('aria-checked', 'true')
  await tickedAre('svg')
  await expect(row('svg')).toHaveAttribute('aria-selected', 'true')
  await expect(button).toHaveText(/^Export SVG/)

  expect(downloads).toBe(0)
  expect(errors).toEqual([])
})

test('the choices of the Export window are still there after the page is loaded again: the format in hand of each entry and the background', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&view=build&mode=2d')
  let downloads = 0
  page.on('download', () => downloads++)
  const kept = () => page.evaluate(() => window.localStorage.getItem('superglass.export'))

  const dialog = page.getByRole('dialog', { name: 'Export' })
  const entry = (name: string) => dialog.getByRole('radiogroup', { name: 'What to export' }).getByRole('radio', { name, exact: true })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  const ticked = dialog.locator('[role="option"][aria-checked="true"]')
  const button = dialog.getByRole('button', { name: /^Export/ })
  const background = dialog.getByRole('combobox', { name: 'Background' })
  const inHandAlone = async (format: string) => {
    await expect(row(format)).toHaveAttribute('aria-selected', 'true')
    await expect(ticked).toHaveCount(1)
    await expect(row(format)).toHaveAttribute('aria-checked', 'true')
  }

  // A browser in which the window was never opened keeps nothing of it.
  expect(await kept()).toBeNull()

  // The diagram: SVG in hand and ticked beside PNG, on a transparent background.
  await pressChord(page, 'Mod+E', 'windows')
  await expect(entry('The diagram')).toHaveAttribute('aria-checked', 'true')
  await inHandAlone('png')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(row('svg')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(ticked).toHaveCount(2)
  await expect(button).toHaveText(/^Export 2 files/)
  await background.click()
  await page.getByRole('option', { name: 'Transparent', exact: true }).click()
  await expect(background).toHaveText('Transparent')

  // The story: PowerPoint by a press on its name.
  await entry('The story').click()
  await row('pptx').locator('.xd__format-name').click()
  await inHandAlone('pptx')
  await entry('The diagram').click()
  await expect(ticked).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  // The page is loaded again: the window opens on the diagram with SVG in hand, ticked alone, and the background as it was left.
  await page.reload()
  await appIsUp(page)
  await pressChord(page, 'Mod+E', 'windows')
  await expect(entry('The diagram')).toHaveAttribute('aria-checked', 'true')
  await inHandAlone('svg')
  await expect(button).toHaveText(/^Export SVG/)
  await expect(background).toHaveText('Transparent')

  // The story is on PowerPoint, as it was left.
  await entry('The story').click()
  await inHandAlone('pptx')

  expect(downloads).toBe(0)
  expect(errors).toEqual([])
})

test('a choice of the Export window made in a second tab is still there after the first tab opens its window again, which shows it; a window that is only opened keeps nothing', async ({ page }) => {
  const address = 'sample=ai-software-factory&view=build&mode=2d'
  const errors = await openApp(page, address)
  const kept = (tab: Page) => tab.evaluate(() => window.localStorage.getItem('superglass.export'))
  const dialog = (tab: Page) => tab.getByRole('dialog', { name: 'Export' })
  const background = (tab: Page) => dialog(tab).getByRole('combobox', { name: 'Background' })
  const open = async (tab: Page) => {
    await pressChord(tab, 'Mod+E', 'windows')
    await expect(dialog(tab)).toBeVisible()
  }
  const close = async (tab: Page) => {
    await tab.keyboard.press('Escape')
    await expect(dialog(tab)).toBeHidden()
  }
  const choose = async (tab: Page, name: string) => {
    await background(tab).click()
    await tab.getByRole('option', { name, exact: true }).click()
    await expect(background(tab)).toHaveText(name)
  }

  // The window opened, closed and opened again with nothing chosen: the browser keeps nothing.
  await open(page)
  await close(page)
  await open(page)
  expect(await kept(page)).toBeNull()

  // The first tab chooses a transparent background and closes its window.
  await choose(page, 'Transparent')
  await close(page)

  // A second tab of the same browser opens with it, and chooses white.
  const second = await page.context().newPage()
  const secondErrors = await openApp(second, address)
  await open(second)
  await expect(background(second)).toHaveText('Transparent')
  await choose(second, 'White')
  const keptBySecond = await kept(second)
  await close(second)

  // The first tab opens its window again: white, and what the browser keeps is as the second tab left it.
  await page.bringToFront()
  await open(page)
  await expect(background(page)).toHaveText('White')
  expect(await kept(page)).toBe(keptBySecond)

  expect(errors).toEqual([])
  expect(secondErrors).toEqual([])
})

test('on The movie a ticked format that the movie is too long for rests Export and is named with its reason, whichever format is in hand; unticked, Export is live again', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&view=movie')
  let downloads = 0
  page.on('download', () => downloads++)

  // A movie of the story, made on the Movie card, is longer than a GIF can be; "Export" on the card opens the window on it.
  const onCard = (name: string) => page.locator('.movie-card').getByRole('button', { name, exact: true })
  await viewAtRest(page)
  await onCard(MAKE_MOVIE).click()
  await onCard(EXPORT).click()
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  const ticked = dialog.locator('[role="option"][aria-checked="true"]')
  const button = dialog.getByRole('button', { name: /^Export/ })
  const alert = dialog.getByRole('alert')

  // As it opens: MP4 in hand, ticked alone; nothing is said and Export is live.
  await expect(dialog.getByRole('radio', { name: 'The movie', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect(row('mp4')).toBeFocused()
  await expect(ticked).toHaveCount(1)
  await expect(row('mp4')).toHaveAttribute('aria-checked', 'true')
  await expect(alert).toHaveCount(0)
  await expect(button).toHaveText(/^Export MP4/)
  await expect(button).toBeEnabled()

  // GIF in hand and ticked beside MP4: the reason stands as it is and Export rests.
  await page.keyboard.press('End')
  await expect(row('gif')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(ticked).toHaveCount(2)
  await expect(row('gif')).toHaveAttribute('aria-checked', 'true')
  await expect(alert).toHaveText(/^This movie is longer than a GIF can be \(1 minute\)\. /)
  await expect(button).toBeDisabled()

  // MP4 in hand, both ticked: the reason is still there, after the name of the format it is about; Enter makes nothing.
  await page.keyboard.press('Home')
  await expect(row('mp4')).toBeFocused()
  await expect(ticked).toHaveCount(2)
  await expect(alert).toHaveText(/^GIF: This movie is longer than a GIF can be \(1 minute\)\. /)
  await expect(button).toHaveText(/^Export 2 files/)
  await expect(button).toBeDisabled()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()

  // GIF unticked: nothing is said and Export makes the MP4.
  await page.keyboard.press('End')
  await page.keyboard.press('Space')
  await page.keyboard.press('Home')
  await expect(ticked).toHaveCount(1)
  await expect(row('mp4')).toHaveAttribute('aria-checked', 'true')
  await expect(alert).toHaveCount(0)
  await expect(button).toHaveText(/^Export MP4/)
  await expect(button).toBeEnabled()

  expect(downloads).toBe(0)
  expect(errors).toEqual([])
})

test('the preview of a Sankey is drawn as the chosen format saves it: a PDF blends each band, slides give each one colour and say so', async ({ page }) => {
  // In the 2D view the pages of a PDF and of a deck open with the flat drawing, and so does their preview.
  const errors = await openApp(page, 'sample=household-budget&mode=2d')
  await pressChord(page, 'Mod+E', 'windows')
  const dialog = page.getByRole('dialog', { name: 'Export' })
  const row = (format: string) => dialog.locator(`[role="option"][data-format="${format}"]`)
  /**
   * How many bands the picture on show draws, and how many of them blend two colours. Null where its address can
   * no longer be read: the window takes an address back the moment the next picture is in, and the poll asks again.
   */
  const bands = () =>
    dialog.locator('.xd__preview img').evaluate(async (picture) => {
      const text = await fetch((picture as HTMLImageElement).src).then((answer) => answer.text()).catch(() => null)
      return text === null ? null : { drawn: text.split('data-band=').length - 1, blended: text.split('<linearGradient').length - 1 }
    })
  const said = dialog.locator('.xd__preview-lacks')

  await row('pdf').locator('.xd__format-name').click()
  await expect.poll(bands, { message: 'the picture on show is the one a PDF saves' }).toEqual({ drawn: 12, blended: 12 })
  await expect(said).toHaveText('')

  await row('pptx').locator('.xd__format-name').click()
  await expect.poll(bands, { message: 'the picture on show is the one slides save' }).toEqual({ drawn: 12, blended: 0 })
  await expect(said).toHaveText('Each band of a Sankey has one colour in this preview: slides cannot blend two colours along a band.')

  await row('svg').locator('.xd__format-name').click()
  await expect.poll(bands, { message: 'the picture on show is the one an SVG saves' }).toEqual({ drawn: 12, blended: 12 })
  await expect(said).toHaveText('')
  expect(errors).toEqual([])
})
