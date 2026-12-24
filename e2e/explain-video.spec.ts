import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/*
 * A video in an explanation. On "AI software factory", at the size of a laptop in front of a room, by a real
 * pointer and real keys: a line of its own in the editor that names a video by its address shows a plate with
 * the name in the editor's look, in the card and in the side panel's section; the drawing keeps the letters that
 * name the video and no address; the page holds no frame and asks nothing outside its own origin.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory&mode=2d'
const SHAPE = 'Planning'
/** Eleven letters that name no video. */
const ID = 'k3_Zq-7Lm0p'
const NAME = 'How the line drains'

/** Every address the page asks for, from now on; one that is not of the app's own origin is stopped at the browser. */
async function askedElsewhere(page: Page): Promise<string[]> {
  const own = new URL(page.url()).origin
  const elsewhere: string[] = []
  await page.route('**/*', (route) => {
    const address = route.request().url()
    if (/^(data|blob):/.test(address) || new URL(address).origin === own) return route.continue()
    elsewhere.push(address)
    return route.abort()
  })
  return elsewhere
}

/** Selects the shape and opens the editor of its explanation by the words a person would type in the list of commands: where the shape stands, and the editor's field. */
async function openEditor(page: Page) {
  const id = await page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === label)!.id, SHAPE)
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('explanation')
  await expect(page.getByRole('option').first()).toContainText('Add an explanation…')
  await page.keyboard.press('Enter')
  const field = page.getByRole('dialog').getByRole('textbox', { name: 'The words' })
  await expect(field).toBeFocused()
  return { at, field }
}

test('a video in an explanation: typed as a line of its own, a plate in the look, the card and the side panel, and nothing asked elsewhere', async ({ page }) => {
  await openApp(page, SAMPLE)
  const elsewhere = await askedElsewhere(page)
  // The line of a video between two paragraphs.
  const { at } = await openEditor(page)
  await page.keyboard.insertText(`Reads the plan.\n\n![${NAME}](https://youtu.be/${ID}?t=90&list=PLmadeUp0001)\n\nThen writes the change.`)
  const look = page.getByTestId('explain-look').locator('.explain__video')
  await expect(look).toHaveCount(1)
  await expect(look.locator('strong')).toHaveText(NAME)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // The drawing keeps the letters, the name and the start: no address, and nothing else of what was pasted.
  const blocks = await page.evaluate(() => Object.values((window.__app.useDoc.getState().doc.explanations ?? {}) as Record<string, { blocks: Array<{ block: string }> }>).flatMap((one) => one.blocks))
  expect(blocks.filter((block) => block.block === 'video')).toEqual([{ block: 'video', id: ID, name: NAME, start: 90 }])

  // The card: the pointer rests on the shape, and the plate stands between the two paragraphs with its one link.
  await page.mouse.move(at.x + 40, at.y + 90)
  await page.mouse.move(at.x, at.y, { steps: 6 })
  const plate = page.locator('.whatis .explain__video')
  await expect(plate.locator('strong')).toHaveText(NAME)
  await expect(plate.locator('a')).toHaveCount(1)
  await expect(plate.locator('a')).toHaveText('Open on YouTube')
  await expect(plate.locator('> span')).toHaveText('Open on YouTube (www.youtube.com)')
  await expect(plate.locator('a')).toHaveAttribute('href', `https://www.youtube.com/watch?v=${ID}&t=90s`)
  await expect(plate.locator('a')).toHaveAttribute('target', '_blank')
  await page.mouse.move(4, 300)

  // The side panel's section shows the same plate.
  const section = page.getByTestId('explain-section')
  await expect(section.locator('.explain__video strong')).toHaveText(NAME)
  // Its link is reached there: with the keyboard on it, it stands inside what the section shows.
  await section.locator('.explain__video a').focus()
  expect(await section.locator('.explain__video a').evaluate((a) => a.getBoundingClientRect().bottom <= a.closest('.explain-section__words')!.getBoundingClientRect().bottom + 1)).toBe(true)

  // Nothing of another site is on the page, and nothing was asked of one.
  await expect(page.locator('iframe, frame, embed, object, video')).toHaveCount(0)
  expect(elsewhere).toEqual([])
})

test('"Add a video" lays the line of a video with the place of its address selected: what is pasted next is the address', async ({ page }) => {
  await openApp(page, SAMPLE)
  const elsewhere = await askedElsewhere(page)
  const { field } = await openEditor(page)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Add a video' }).click()
  await expect(field).toHaveValue('![](paste the address of a video on YouTube)')
  await expect(field).toBeFocused()
  await expect(dialog.getByText(/^A video is a line of its own/)).toBeVisible()

  // The words in the place of the address are selected: the address replaces them, and the line is the video.
  await page.keyboard.insertText(`https://www.youtube.com/watch?v=${ID}`)
  await expect(field).toHaveValue(`![](https://www.youtube.com/watch?v=${ID})`)
  await expect(page.getByTestId('explain-look').locator('.explain__video strong')).toHaveText('A video on YouTube')
  await expect(dialog.getByText('1 new link: www.youtube.com')).toBeVisible()

  // A second video gets its line; a third gets none, and the editor says why.
  await dialog.getByRole('button', { name: 'Add a video' }).click()
  await page.keyboard.insertText(`https://youtu.be/${ID}?t=30`)
  await expect(page.getByTestId('explain-look').locator('.explain__video')).toHaveCount(2)
  const two = await field.inputValue()
  await dialog.getByRole('button', { name: 'Add a video' }).click()
  await expect(dialog.getByText('An explanation has 2 videos at most: the rest were left out.')).toBeVisible()
  expect(await field.inputValue()).toBe(two)
  await expect(page.locator('iframe, frame, embed, object, video')).toHaveCount(0)
  expect(elsewhere).toEqual([])
})
