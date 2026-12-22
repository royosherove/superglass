import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { FIELD, LOOKS_FIELD, NOT_OF_FOUR_KINDS } from '../src/ui/noteDoc/noteDocWords.ts'
import { AS_IT_LOOKS, noteOpen, way } from './noteLooksKit.ts'

/*
 * A PICTURE FILE LET GO ON THE EDITOR OF A STICKY NOTE goes into the note as a pasted one does: drawn again by the
 * app's one door, on a line of its own, kept at Done. Under "Markdown" on the field, under "As it looks" on the
 * look, where it stands after the line under the point. A file that is no picture adds nothing and the dialog
 * says which pictures a note takes. Of very many files only the first few are tried, and the dialog goes on taking
 * keys meanwhile. The drawing under the dialog gets nothing. At 1280 x 720; the files are made
 * in the page and let go by a made drag, since no browser hands a script a file of the disk.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const FIRST_LINE = 'Weigh the first ladle'
const SECOND_LINE = 'Call the furnace desk'
const BEGAN = `${FIRST_LINE}\n\n${SECOND_LINE}`
/** The button that keeps the note, as a person reads it: the unit rows hold it against the words of the dialog. */
const DONE = 'Done'
/** What the dialog says after more files came at once than it tries and none was a picture, as a person reads it: why, then how many were tried. The unit rows hold both sentences whole. */
const WHY_THEN_ONLY_THE_FIRST_FEW = /^That file could not be read as a picture.+ Only the first \d+ picture files were tried.+ Add fewer at a time\.$/
/** The longest side that the door of pictures writes: a wider picture comes out of it this wide. */
const DOOR_WRITES = 1600

/** A file as a row lets it go: a PNG of the page's own drawing of that size, or a file of some words. */
interface Held {
  name: string
  type: string
  png?: { width: number; height: number }
  /** What a file manager lays beside the file as plain text: its path. */
  path?: string
}

/**
 * Holds a file over the middle of `on` and lets it go there, or so many files like it at once; answers whether the
 * editor cancelled the drag over it and the drop. What the pointer says is the unit rows' to hold: a made drag keeps no effect.
 */
async function letGo(on: Locator, held: Held, times = 1): Promise<{ over: boolean; taken: boolean }> {
  const box = (await on.boundingBox())!
  return on.page().evaluate(
    async ({ held, times, at }) => {
      const carried = new DataTransfer()
      let body: BlobPart = 'not a picture'
      if (held.png) {
        const canvas = document.createElement('canvas')
        canvas.width = held.png.width
        canvas.height = held.png.height
        const pen = canvas.getContext('2d')!
        pen.fillStyle = '#0b7285'
        pen.fillRect(0, 0, canvas.width, canvas.height)
        pen.fillStyle = '#ffd43b'
        pen.fillRect(canvas.width / 4, canvas.height / 4, canvas.width / 2, canvas.height / 2)
        body = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
      }
      for (let n = 0; n < times; n += 1) carried.items.add(new File([body], held.name, { type: held.type }))
      if (held.path) carried.items.add(held.path, 'text/plain')
      const under = document.elementFromPoint(at.x, at.y)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried })
      const over = event('dragover')
      under.dispatchEvent(over)
      const drop = event('drop')
      under.dispatchEvent(drop)
      return { over: over.defaultPrevented, taken: drop.defaultPrevented }
    },
    { held, times, at: { x: box.x + box.width / 2, y: box.y + box.height / 2 } },
  )
}

/**
 * The lines of a look from its first to its last: the words of a line of words, the width in px of a picture as it
 * was drawn. The line with no words yet, where the caret waits after a picture that was laid, is none of the note's.
 */
const linesOf = (look: Locator) =>
  look.evaluate((el) => [...el.querySelectorAll('p, img')].map((one) => (one instanceof HTMLImageElement ? one.naturalWidth : (one.textContent ?? ''))).filter((line) => line !== ''))

const drawing = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState() as unknown as { doc: { nodes: Record<string, { label: string; labelAs?: string; pictures?: string[] }> } }
    const toasts = (window.__app.useUI.getState() as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message)
    const { label, labelAs, pictures = [] } = doc.nodes.note
    return { shapes: Object.keys(doc.nodes).length, label, labelAs: labelAs ?? null, pictures: pictures.map((picture) => picture.slice(0, picture.indexOf(',') + 1)), toasts }
  })

test('a picture file let go on the field of a sticky note, then one let go on a line of its look, stand in the note as the app drew them again; Done keeps both and the drawing gets nothing else', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page, undefined, BEGAN)
  const before = await drawing(page)
  const field = dialog.getByRole('textbox', { name: FIELD })
  await page.keyboard.press('ControlOrMeta+End')

  // Under "Markdown", on the field: no word of the drop is laid, the field names the picture on a line of its own.
  expect(await letGo(field, { name: 'ladle-wide.png', type: 'image/png', png: { width: 2400, height: 600 }, path: '/srv/photos/ladle-wide.png' })).toEqual({ over: true, taken: true })
  const beside = dialog.getByTestId('note-doc-look')
  await expect(beside.locator('img')).toHaveCount(1)
  await expect(field).toHaveValue(`${BEGAN}\n![what it shows](picture 1)`)
  await expect.poll(() => linesOf(beside)).toEqual([FIRST_LINE, SECOND_LINE, DOOR_WRITES])

  // Under "As it looks", on the first line of the look: the picture stands after that line, wherever the caret was.
  await way(dialog, AS_IT_LOOKS).click()
  const look = dialog.getByRole('textbox', { name: LOOKS_FIELD })
  expect(await letGo(look.getByText(FIRST_LINE), { name: 'gauge.png', type: 'image/png', png: { width: 300, height: 200 } })).toEqual({ over: true, taken: true })
  await expect(look.locator('img')).toHaveCount(2)
  await expect.poll(() => linesOf(look)).toEqual([FIRST_LINE, 300, SECOND_LINE, DOOR_WRITES])

  await dialog.getByRole('button', { name: DONE }).click()
  await expect(dialog).toBeHidden()
  const after = await drawing(page)
  // The files were PNG and have no see-through pixel: the door wrote each again, as a JPEG.
  expect(after).toMatchObject({ shapes: before.shapes, labelAs: 'markdown', pictures: ['data:image/jpeg;base64,', 'data:image/jpeg;base64,'], toasts: before.toasts })
  expect(after.label.split('\n').filter((line) => line !== '')).toEqual([FIRST_LINE, '![](picture 2)', SECOND_LINE, '![what it shows](picture 1)'])
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

test('a PDF let go on the field of a sticky note adds nothing: the dialog says which pictures a note takes, and the page stays where it is', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page, undefined, BEGAN)
  const [before, address] = [await drawing(page), page.url()]
  const field = dialog.getByRole('textbox', { name: FIELD })
  expect(await letGo(field, { name: 'tariff.pdf', type: 'application/pdf', path: '/opt/papers/tariff.pdf' })).toEqual({ over: true, taken: true })
  await expect(dialog.getByText(NOT_OF_FOUR_KINDS)).toBeVisible()
  await expect(field).toHaveValue(BEGAN)
  await expect(dialog.getByTestId('note-doc-look').locator('img')).toHaveCount(0)
  expect([page.url(), await drawing(page)]).toEqual([address, before])
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

test('2,000 files that say they are pictures and are none, let go on the field of a sticky note: a key typed right after stands in the field within a second, and the dialog says why they added nothing and that only the first few were tried', async ({ page }) => {
  const { dialog, errors, asked } = await noteOpen(page, undefined, BEGAN)
  const field = dialog.getByRole('textbox', { name: FIELD })
  await page.keyboard.press('ControlOrMeta+End')
  expect(await letGo(field, { name: 'not-a-ladle.png', type: 'image/png' }, 2_000)).toEqual({ over: true, taken: true })
  await page.keyboard.type('!')
  await expect(field).toHaveValue(`${BEGAN}!`, { timeout: 1_000 })
  await expect(dialog.getByText(WHY_THEN_ONLY_THE_FIRST_FEW)).toBeVisible()
  await expect(dialog.getByTestId('note-doc-look').locator('img')).toHaveCount(0)
  await expect(field).toHaveValue(`${BEGAN}!`)
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})
