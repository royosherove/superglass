import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { ADDRESS_NOT_TAKEN, LINK_ROW, REMOVE_LINK, SET_LINK, linksGoTo } from '../src/ui/noteDoc/noteDocWords.ts'
import { AS_IT_LOOKS, BEGAN, KNOWN, labelOf, looksOf, MARKDOWN, markdownOf, noteOpen, tagsOf, way } from './noteLooksKit.ts'

/*
 * A LINK BY THE BUTTON, IN A STICKY NOTE TYPED AS IT LOOKS. Link, among the buttons over the look, opens one row
 * with a field for the address of the selected words: Enter lays the link, Esc closes the row alone, and on a
 * link the row changes its address or takes the link off. Nothing in the look can be followed, and no host is
 * asked from the first key to Done. By real keys, a real pointer and the real clipboard, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const GUIDE_HOST = 'guide.example'
const GUIDE = `https://${GUIDE_HOST}/night`
const DESK_HOST = 'desk.example'
const sign = (...points: number[]): string => String.fromCodePoint(...points)
const LT = sign(0x3c)
/** A fragment of a web page whose plain text is an address with no scheme: the field takes the plain text alone. */
const PASTED_PLAIN = `${DESK_HOST}/rota`
const PASTED = `${LT}a href="https://pictures.example/page">${LT}b>${PASTED_PLAIN}${LT}/b>${LT}img src="https://pictures.example/seen.png">${LT}/a>`
const WORDS = 'the guide'

/** The last `count` characters before the caret, selected by the keyboard. */
async function selectBack(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) await page.keyboard.press('Shift+ArrowLeft')
}

/** Link reached from the look by the keyboard alone: back to the row of buttons, then along it. */
async function toLinkByKeys(page: Page, link: Locator): Promise<void> {
  await page.keyboard.press('Shift+Tab')
  for (let i = 0; i < 8 && !(await link.evaluate((one) => one === document.activeElement)); i += 1) await page.keyboard.press('ArrowLeft')
  for (let i = 0; i < 8 && !(await link.evaluate((one) => one === document.activeElement)); i += 1) await page.keyboard.press('ArrowRight')
  await expect(link).toBeFocused()
}

for (const [where, query] of [
  ['the classic UI', undefined],
  ['the simple UI', 'shell=lean&sample=tiny&mode=2d'],
] as const) {
  test(`${where}: Link over the look of a sticky note opens a row for the address of the selected words; Enter lays the link, the row changes it and takes it off, a refused address says why, each is one step back, and no host is asked`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const { dialog, errors, asked } = await noteOpen(page, query)
    const look = await looksOf(page, dialog)
    const link = look.locator('.explain__link')
    const button = dialog.getByRole('button', { name: 'Link', exact: true })
    const row = dialog.getByRole('group', { name: LINK_ROW })
    const field = row.getByRole('textbox')

    // By the pointer: the selected words, Link, the address typed over https://, Enter.
    await page.keyboard.type(` and ${WORDS}`)
    await selectBack(page, WORDS.length)
    await button.click()
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('https://')
    await expect(row).toContainText(WORDS)
    await page.keyboard.type(GUIDE)
    await expect(field).toHaveValue(GUIDE)
    await page.keyboard.press('Enter')
    await expect(row).toHaveCount(0)
    await expect(dialog).toBeVisible()
    await expect(look).toBeFocused()
    await expect(link).toHaveText([WORDS])
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(WORDS)
    await expect(dialog.getByText(linksGoTo([GUIDE_HOST]))).toBeVisible()

    // A refused address keeps the row and what was typed, and says why; Esc closes the row and not the dialog.
    await button.click()
    await expect(field).toHaveValue(GUIDE)
    await page.keyboard.type('javascript:void0')
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('status').filter({ hasText: ADDRESS_NOT_TAKEN })).toBeVisible()
    await expect(field).toHaveValue('javascript:void0')
    await expect(link).toHaveText([WORDS])
    await page.keyboard.press('Escape')
    await expect(row).toHaveCount(0)
    await expect(dialog).toBeVisible()
    await expect(look).toBeFocused()

    // The row goes with the way of typing, and lays nothing.
    await button.click()
    await page.keyboard.type('https://desk.example/unlaid')
    await way(dialog, MARKDOWN).click()
    await way(dialog, AS_IT_LOOKS).click()
    await expect(row).toHaveCount(0)
    await expect(dialog.getByText(linksGoTo([GUIDE_HOST]))).toBeVisible()

    // Changed, with the caret put in the link by a click, by a paste of a fragment of a web page into the field: its plain text alone, a host with no scheme.
    await link.click()
    await page.evaluate(([html, plain]) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]), [PASTED, PASTED_PLAIN])
    await button.click()
    await page.keyboard.press('ControlOrMeta+v')
    await expect(field).toHaveValue(PASTED_PLAIN)
    await expect(row.locator('a, b, img')).toHaveCount(0)
    await row.getByRole('button', { name: SET_LINK }).click()
    await expect(row).toHaveCount(0)
    await expect(dialog.getByText(linksGoTo([DESK_HOST]))).toBeVisible()

    // One step back is the address of before, one ahead the new one.
    await page.keyboard.press('ControlOrMeta+z')
    await expect(dialog.getByText(linksGoTo([GUIDE_HOST]))).toBeVisible()
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(dialog.getByText(linksGoTo([DESK_HOST]))).toBeVisible()

    // Taken off by the keyboard alone: Link by the row of buttons, Tab to the button of the row.
    await toLinkByKeys(page, button)
    await page.keyboard.press('Enter')
    await expect(field).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(row.getByRole('button', { name: REMOVE_LINK })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(link).toHaveCount(0)
    await expect(look).toBeFocused()

    // And laid again by the keyboard alone: Space on Link, the address, Enter.
    await toLinkByKeys(page, button)
    await page.keyboard.press('Space')
    await expect(field).toBeFocused()
    await page.keyboard.type(GUIDE)
    await page.keyboard.press('Enter')
    await expect(link).toHaveText([WORDS])

    // Nothing of the look can be followed; Done keeps the Markdown.
    await expect(look.locator('a, [href], [src]')).toHaveCount(0)
    expect(KNOWN).toEqual(expect.arrayContaining(await tagsOf(look)))
    const kept = `${BEGAN} and [${WORDS}](${GUIDE})`
    expect(await markdownOf(dialog)).toBe(kept)
    // Done with the row open and an address in its field that was not laid: the note is kept as it stands.
    await link.click()
    await button.click()
    await page.keyboard.type('https://desk.example/unlaid')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(dialog).toBeHidden()
    expect(await labelOf(page)).toBe(kept)
    expect(context.pages()).toHaveLength(1)
    expect(asked).toEqual([])
    expect(errors).toEqual([])
  })
}
