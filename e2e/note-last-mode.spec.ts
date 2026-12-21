import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FIELD, LOOKS_FIELD, TITLE } from '../src/ui/noteDoc/noteDocWords.ts'
import { appIsUp, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { AS_IT_LOOKS, BEGAN, MARKDOWN, labelOf, noteOpen, way } from './noteLooksKit.ts'

/*
 * THE EDITOR OF A STICKY NOTE OPENS THE WAY IT WAS LAST TYPED IN THIS BROWSER. A press on the switch of two at the
 * head of the dialog is kept by the browser: the next double click on a note opens the dialog that way, with the
 * keyboard where a person types, so a letter typed at once after the double click is in the note. It holds after
 * a reload of the page and in a second page of the same browser.
 * By real keys and a real pointer, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** A drawing with one sticky note that says `label`, where the page has no such note. */
async function noteLaid(page: Page, label: string): Promise<void> {
  await page.evaluate((words) => {
    const store = () =>
      window.__app.useDoc.getState() as unknown as {
        doc: { layers: { id: string }[]; nodes: Record<string, unknown> }
        newDocument(name: string): void
        addNode(node: unknown): string
      }
    if (store().doc.nodes.note !== undefined) return
    store().newDocument('A note typed again')
    const layerId = store().doc.layers[0].id
    store().addNode({ id: 'note', layerId, kind: 'note', label: words, x: 0, z: 0 })
    store().addNode({ id: 'beside', layerId, kind: 'box', label: 'Loading bay', x: 320, z: 0 })
    window.__app.runCommand('view.fit')
  }, label)
}

/** A double click on the note, and nothing waited for: the next key is typed at once. */
async function doubleClickOnNote(page: Page): Promise<Locator> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, 'note')
  await page.mouse.dblclick(at.x, at.y)
  return page.getByRole('dialog', { name: TITLE })
}

/** One letter typed at once after the double click, then Done by its chord: the letter is the last of the note. */
async function letterAtOnce(page: Page, letter: string, after: string): Promise<void> {
  const dialog = await doubleClickOnNote(page)
  await page.keyboard.type(letter)
  const look = dialog.getByRole('textbox', { name: LOOKS_FIELD })
  await expect(look).toBeFocused()
  await expect(look).toHaveText(`${after}${letter}`)
  await expect(dialog.getByRole('textbox', { name: FIELD })).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await labelOf(page)).toBe(`${after}${letter}`)
}

test('after a press on "As it looks" the next double click on a sticky note opens the look with the keyboard in it: a letter typed at once is the last of the note, after a reload and in a second page too', async ({ page }) => {
  const { dialog, errors } = await noteOpen(page)
  await expect(way(dialog, MARKDOWN)).toBeChecked()
  await way(dialog, AS_IT_LOOKS).click()
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()

  await letterAtOnce(page, '!', BEGAN)

  // After a reload the browser still keeps the way; the note is laid again where the reload brought another drawing.
  await page.reload()
  await appIsUp(page)
  await noteLaid(page, `${BEGAN}!`)
  await letterAtOnce(page, '?', `${BEGAN}!`)

  // A second page of the same browser opens a note of its own under the way that the first page pressed.
  const second = await page.context().newPage()
  const secondErrors = await openApp(second)
  await noteLaid(second, 'Count the pallets')
  const there = await doubleClickOnNote(second)
  await expect(way(there, AS_IT_LOOKS)).toBeChecked()
  await expect(there.getByRole('textbox', { name: LOOKS_FIELD })).toBeFocused()
  await second.keyboard.type('.')
  await expect(there.getByRole('textbox', { name: LOOKS_FIELD })).toHaveText('Count the pallets.')

  expect([...errors, ...secondErrors]).toEqual([])
})

test('after a press back on "Markdown" the next double click opens the field with the keyboard in it', async ({ page }) => {
  const { dialog, errors } = await noteOpen(page)
  await way(dialog, AS_IT_LOOKS).click()
  await way(dialog, MARKDOWN).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  const again = await doubleClickOnNote(page)
  await expect(way(again, MARKDOWN)).toBeChecked()
  await expect(again.getByRole('textbox', { name: FIELD })).toBeFocused()
  await expect(again.getByRole('textbox', { name: LOOKS_FIELD })).toHaveCount(0)
  expect(errors).toEqual([])
})
