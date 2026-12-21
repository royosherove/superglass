import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FIELD, LOOKS_FIELD, MODE, MODES, TITLE } from '../src/ui/noteDoc/noteDocWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * What the browser cases of a sticky note typed as it looks share (note-looks.spec.ts, note-link-row.spec.ts): a
 * drawing with one note and its dialog open, the two ways of typing, and the Markdown under both.
 */

export const BEGAN = 'Ask the night shift'
export const [AS_IT_LOOKS, MARKDOWN] = MODES.map((mode) => mode.label)
/** The elements that the look of a note may hold: what the one renderer draws, and the line with no words yet. */
export const KNOWN = ['BR', 'CODE', 'DIV', 'EM', 'LI', 'OL', 'P', 'SPAN', 'STRONG', 'UL']

export const labelOf = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.nodes.note as { label: string }).label)

/**
 * A new drawing with one sticky note, its dialog open by a double click; every request to another host is counted
 * and refused. `pictures`: so many pictures of the page's own drawing, each of one colour, are the note's, and
 * the note is read as Markdown.
 */
export async function noteOpen(page: Page, query?: string, began = BEGAN, pictures = 0): Promise<{ dialog: Locator; errors: string[]; asked: string[] }> {
  const asked: string[] = []
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => {
      asked.push(route.request().url())
      return route.abort()
    },
  )
  const errors = await openApp(page, query)
  await page.evaluate(
    ([label, count]) => {
      const store = () =>
        window.__app.useDoc.getState() as unknown as {
          doc: { layers: { id: string }[] }
          newDocument(name: string): void
          addNode(node: unknown): string
          apply(change: (draft: { nodes: Record<string, object> }) => void): void
        }
      store().newDocument('A note to type into')
      const layerId = store().doc.layers[0].id
      const drawn = ['#2f9e44', '#1971c2', '#e8590c'].slice(0, count).map((colour) => {
        const canvas = document.createElement('canvas')
        canvas.width = 240
        canvas.height = 120
        const pen = canvas.getContext('2d')!
        pen.fillStyle = colour
        pen.fillRect(0, 0, 240, 120)
        return canvas.toDataURL('image/png')
      })
      store().addNode({ id: 'note', layerId, kind: 'note', label, x: 0, z: 0 })
      if (drawn.length > 0) store().apply((draft) => void Object.assign(draft.nodes.note, { labelAs: 'markdown', pictures: drawn }))
      store().addNode({ id: 'beside', layerId, kind: 'box', label: 'Night desk', x: 320, z: 0 })
      window.__app.runCommand('view.fit')
    },
    [began, pictures] as const,
  )
  await viewAtRest(page)
  const at = await shapeOnPage(page, 'note')
  await page.mouse.dblclick(at.x, at.y)
  const dialog = page.getByRole('dialog', { name: TITLE })
  await expect(dialog.getByRole('textbox', { name: FIELD })).toBeFocused()
  return { dialog, errors, asked }
}

export const way = (dialog: Locator, name: string) => dialog.getByRole('radiogroup', { name: MODE }).getByRole('radio', { name, exact: true })

/** The look that is typed into, with the keyboard in it and the caret after its last word. */
export async function looksOf(page: Page, dialog: Locator): Promise<Locator> {
  await way(dialog, AS_IT_LOOKS).click()
  const look = dialog.getByRole('textbox', { name: LOOKS_FIELD })
  await look.click()
  await page.keyboard.press('ControlOrMeta+End')
  return look
}

export const tagsOf = (look: Locator) => look.evaluate((el) => [...new Set([...el.querySelectorAll('*')].map((one) => one.tagName))].sort())

/** The Markdown under both ways, read where a person reads it: in the field. */
export async function markdownOf(dialog: Locator): Promise<string> {
  await way(dialog, MARKDOWN).click()
  const value = await dialog.getByRole('textbox', { name: FIELD }).inputValue()
  await way(dialog, AS_IT_LOOKS).click()
  return value
}
