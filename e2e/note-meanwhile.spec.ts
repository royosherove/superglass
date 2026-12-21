import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FIELD } from '../src/ui/noteDoc/noteDocWords.ts'
import { BEGAN, labelOf, noteOpen } from './noteLooksKit.ts'

/*
 * ANOTHER WRITER WHILE THE EDITOR OF A STICKY NOTE IS OPEN. An operation or a second window may write the note
 * under the open dialog: a press that would write then writes nothing, the dialog stays and says so, shows what
 * is there now over the person's own words, and the person keeps theirs or what is there. In the classic UI and
 * in the simple one, by real keys, at 1280 x 720; no host is asked from the first key to the end.
 *
 * The operation itself is not applied here: a browser under test has no server, and the operations are the
 * server's. Its write is laid by the page's store, as an operation lays the label and the word of a note.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The sentences of an explanation's dialog, which this one says too: src/ui/explain/words.ts reads the inspector as well. */
const CHANGED = 'A change was made here while you were writing, so nothing was written. Only one can stay: yours, or what is there now.'
const KEEP_MINE = 'Keep mine'
const KEEP_THERE = 'Keep what is there now'
/** What the other writes: a heading, and a link that nothing in the dialog may follow. */
const THEIRS = '# Gate log\n\nSee the [rota](https://rota.example/night) first'
const MINE = `${BEGAN} and the porter`

const steps = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)

/** Another writes the note under the open dialog: its label, read as Markdown. */
const writtenByAnother = (page: Page, label: string) =>
  page.evaluate((text) => (window.__app.useDoc.getState() as unknown as { updateNode(id: string, patch: object): void }).updateNode('note', { label: text, labelAs: 'markdown' }), label)

/**
 * The other writes, the person types after the words of the note and presses Mod+Enter: the dialog has stayed
 * and says so, the field is the person's alone, what is there now and the field are whole in the window, nothing
 * of the other's words can be followed, and the keyboard is on "Keep mine".
 */
async function staysAndSaysSo(page: Page, dialog: Locator): Promise<void> {
  await writtenByAnother(page, THEIRS)
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.type(' and the porter')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog.getByRole('alert')).toHaveText(CHANGED)
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 1 })
  const there = dialog.getByTestId('note-doc-there')
  await expect(there).toHaveText('Gate logSee the rota first')
  await expect(there).toBeInViewport({ ratio: 1 })
  await expect(there.locator('a')).toHaveCount(0)
  await expect(dialog.getByRole('textbox', { name: FIELD })).toHaveValue(MINE)
  await expect(dialog.getByRole('textbox', { name: FIELD })).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: KEEP_MINE })).toBeFocused()
  await expect(dialog.getByRole('button', { name: KEEP_THERE })).toBeInViewport({ ratio: 1 })
  expect(await labelOf(page)).toBe(THEIRS)
}

test('the classic UI: words written into a sticky note under its open editor are shown, Mod+Enter writes nothing, and Return on "Keep mine" writes the person’s words in one step that Undo takes back', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page)
  await expect(page.locator('.app')).not.toHaveClass(/(^| )app--lean( |$)/)
  await staysAndSaysSo(page, dialog)
  const before = await steps(page)
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  expect([await labelOf(page), (await steps(page)) - before]).toEqual([MINE, 1])
  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  expect(await labelOf(page)).toBe(THEIRS)
  expect([errors, asked]).toEqual([[], []])
})

test('the simple UI: the same editor stays and says so, and Tab then Return on "Keep what is there now" closes it and writes nothing', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page, 'shell=lean&sample=tiny&mode=2d')
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await staysAndSaysSo(page, dialog)
  const before = await steps(page)
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: KEEP_THERE })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  expect([await labelOf(page), (await steps(page)) - before]).toEqual([THEIRS, 0])
  expect([errors, asked]).toEqual([[], []])
})
