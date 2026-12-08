import { expect, test } from '@playwright/test'
import { openApp } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/**
 * A file's name as a stranger may choose it: a sentence of its own, a mark that turns the direction of the words
 * after it, a separator of lines, and more letters than a sentence says of one file.
 */
const NAME = `Plan.superglass.json. A sentence of its own${String.fromCharCode(0x202e, 0x2028)}${'a'.repeat(70)}.superglass.json`
/** That name as a sentence says the one file that it names: on one line, 80 characters of it, between marks. */
const SAID = `“Plan.superglass.json. A sentence of its own ${'a'.repeat(35)}…”`

/** Lets a file of that name go on the stage, holding the drawing that is open under another id: it is opened. */
async function openSuchAFile(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate((name) => {
    const doc = JSON.parse(JSON.stringify((window.__arch3d.useDoc.getState() as { doc: Record<string, unknown> }).doc)) as Record<string, unknown>
    doc.id = 'd_stranger'
    doc.name = 'From a stranger'
    const carried = new DataTransfer()
    carried.items.add(new File([JSON.stringify(doc)], name, { type: 'application/json' }))
    const under = document.elementFromPoint(600, 380)!
    const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried })
    under.dispatchEvent(event('dragenter'))
    under.dispatchEvent(event('dragover'))
    under.dispatchEvent(event('drop'))
  }, NAME)
  const said = () => page.evaluate(() => (window.__arch3d.useUI.getState() as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))
  await expect.poll(said, { timeout: 60_000 }).toContain(`Opened ${SAID}.`)
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} the sentence of where the work is kept says an opened file’s name on one line, cut, between marks`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await openSuchAFile(page)
    await page.locator('.chrome-keeping:visible, .lean-foot__kept:visible').first().hover()
    // The classic UI's tip holds its title and the keys of Save around the sentence.
    await expect(page.getByRole('tooltip').first()).toContainText(`Everything in this diagram is in ${SAID}.`, { timeout: 20_000 })
    expect(errors).toEqual([])
  })
}
