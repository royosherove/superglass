import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { FIELD, linksGoTo, NOT_OF_FOUR_KINDS, TITLE } from '../src/ui/noteDoc/noteDocWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, stageCentre, ui, viewAtRest, shapeOnPage } from './helpers.ts'

/*
 * A STICKY NOTE AS MARKDOWN. A double click on a sticky note opens a dialog: the note's words as Markdown in a
 * field and, beside it, how they read. In the classic and in the simple UI, flat and in 3D. What is typed there
 * is kept in the note as one step of Undo. A note that was just dropped is typed in place, as it was, and so is
 * a note whose words are opened by Shift+Enter. Over the field stand the six buttons of an explanation's field
 * and one that adds a picture; a picture also comes in by a paste, and the app draws it again before it keeps it.
 * By real keys and a real pointer, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The dialog of a sticky note, as the interface's store names it. */
const NOTE_DOC = 'noteDoc'
/** The field of a name that stands open in place. */
const IN_PLACE = '[data-testid="label-editor"] textarea'
const BEGAN = 'Ask the night shift'
/** Where the browser keeps the size of the interface text. */
const TEXT_SIZE = 'superglass.textSize'
const LARGEST_TEXT = TEXT_STEPS[TEXT_STEPS.length - 1].step
/** The buttons over the field, as a person reads them: the unit rows hold them against the list of an explanation's. */
const SIX = ['Strong', 'Emphasis', 'Code', 'Link', 'List', 'Heading']
/** And after the six, the one button that adds a picture. */
const OVER_THE_FIELD = [...SIX, 'Add a picture']
const MARKDOWN = '# Before the shift\n\n- count the **open** tickets\n- read [the rota](https://rota.example/week)'

const labelOf = (page: Page, id: string) => page.evaluate((nodeId) => (window.__app.useDoc.getState().doc.nodes[nodeId] as { label: string }).label, id)

/**
 * A new drawing that holds one sticky note, whole in the window, and a box that was added after it: the note is
 * no shape of the latest step, whose first words would go into the step that made it.
 */
async function oneNote(page: Page): Promise<void> {
  await page.evaluate((label) => {
    const store = () => window.__app.useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string }
    store().newDocument('A note to edit')
    const layerId = store().doc.layers[0].id
    store().addNode({ id: 'note', layerId, kind: 'note', label, x: 0, z: 0 })
    store().addNode({ id: 'beside', layerId, kind: 'box', label: 'Night desk', x: 320, z: 0 })
    window.__app.runCommand('view.fit')
  }, BEGAN)
  await viewAtRest(page)
}

for (const [where, query] of [
  ['the classic UI, flat', 'sample=tiny&mode=2d'],
  ['the classic UI, in 3D', 'sample=tiny&mode=3d'],
  ['the simple UI, flat', 'shell=lean&sample=tiny&mode=2d'],
  ['the simple UI, in 3D', 'shell=lean&sample=tiny&mode=3d'],
] as const) {
  test(`${where}: a double click on a sticky note opens it as Markdown with how it reads beside it, and Done keeps the text in one step of Undo`, async ({ page }) => {
    const errors = await openApp(page, query)
    await oneNote(page)
    const at = await shapeOnPage(page, 'note')
    await page.mouse.dblclick(at.x, at.y)
    const dialog = page.getByRole('dialog', { name: TITLE })
    await expect(dialog).toBeVisible()
    expect(await ui(page, 'editing')).toBeNull()
    const field = dialog.getByRole('textbox', { name: FIELD })
    await expect(field).toBeFocused()
    await expect(field).toHaveValue(BEGAN)

    await field.fill(MARKDOWN)
    const look = dialog.getByTestId('note-doc-look')
    await expect(look.locator('.explain__heading')).toHaveText('Before the shift')
    await expect(look.locator('li')).toHaveCount(2)
    await expect(look.locator('strong')).toHaveText('open')
    // A link is drawn as one and is none: nothing in the look can be pressed.
    await expect(look.locator('.explain__link')).toHaveText('the rota')
    await expect(look.locator('a')).toHaveCount(0)
    await expect(dialog.getByText(linksGoTo(['rota.example']))).toBeVisible()

    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(dialog).toBeHidden()
    expect(await labelOf(page, 'note')).toBe(MARKDOWN)
    await page.evaluate(() => window.__app.runCommand('edit.undo'))
    expect(await labelOf(page, 'note')).toBe(BEGAN)
    expect(errors).toEqual([])
  })
}

test('a sticky note that was just dropped is typed in place, and Shift+Enter on a plain note types in place: neither opens the dialog; kept with a mark, the note opens in the dialog by Shift+Enter too', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => (window.__app.useDoc.getState() as unknown as { newDocument(name: string): void }).newDocument('A note to drop'))
  await viewAtRest(page)
  const centre = await stageCentre(page)
  await page.keyboard.press('n')
  await page.mouse.click(centre.x, centre.y)
  const inPlace = page.locator(IN_PLACE)
  await expect(inPlace).toBeFocused()
  expect(await ui(page, 'dialog')).toBeNull()
  await page.keyboard.type('Call Ada')
  await page.keyboard.press('Enter')
  await expect(inPlace).toHaveCount(0)
  const [id] = await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))
  expect(await labelOf(page, id)).toBe('Call Ada')

  // The note is still the one selected shape: the rename's chord opens its words where they stand.
  await page.keyboard.press('Shift+Enter')
  await expect(inPlace).toBeFocused()
  await expect(inPlace).toHaveValue('Call Ada')
  expect(await ui(page, 'dialog')).toBeNull()
  await page.keyboard.press('Enter')

  // And a double click on it now opens the dialog.
  await viewAtRest(page)
  const at = await shapeOnPage(page, id)
  await page.mouse.dblclick(at.x, at.y)
  const dialog = page.getByRole('dialog', { name: TITLE })
  await expect(dialog).toBeVisible()
  expect(await ui(page, 'dialog')).toBe(NOTE_DOC)

  // Kept there with a heading, the note reads as Markdown from then on: the rename's chord opens the dialog, not a field in place.
  await dialog.getByRole('textbox', { name: FIELD }).fill('# Call Ada\n\n- at nine')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await page.evaluate((nodeId) => (window.__app.useDoc.getState().doc.nodes[nodeId] as { labelAs?: string }).labelAs, id)).toBe('markdown')
  await page.keyboard.press('Shift+Enter')
  await expect(dialog).toBeVisible()
  await expect(inPlace).toHaveCount(0)
  await expect(dialog.getByRole('textbox', { name: FIELD })).toHaveValue('# Call Ada\n\n- at nine')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect(errors).toEqual([])
})

test('the six buttons over the field of a sticky note and the one that adds a picture stand whole inside the dialog at the largest text in a window of 1,024 px; a press wraps what is selected, the undo of the field takes it back, and the note itself is made neither bold nor italic', async ({ page }) => {
  await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_SIZE, LARGEST_TEXT] as const)
  await page.setViewportSize({ width: 1024, height: 720 })
  const errors = await openApp(page)
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(LARGEST_TEXT)
  await oneNote(page)
  const at = await shapeOnPage(page, 'note')
  await page.mouse.dblclick(at.x, at.y)
  const dialog = page.getByRole('dialog', { name: TITLE })
  const field = dialog.getByRole('textbox', { name: FIELD })
  await expect(field).toBeFocused()

  const buttons = dialog.getByRole('toolbar', { name: 'Marks' }).getByRole('button')
  await expect(buttons).toHaveCount(OVER_THE_FIELD.length)
  const around = (await dialog.boundingBox())!
  expect(around.x).toBeGreaterThanOrEqual(0)
  expect(around.x + around.width).toBeLessThanOrEqual(1024)
  const boxes = []
  for (const [i, name] of OVER_THE_FIELD.entries()) {
    const button = buttons.nth(i)
    await expect(button).toContainText(name)
    // Its words are not cut, and it stands inside the dialog, over the field.
    expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const box = (await button.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(around.x)
    expect(box.x + box.width).toBeLessThanOrEqual(around.x + around.width)
    expect(box.y + box.height).toBeLessThanOrEqual((await field.boundingBox())!.y)
    boxes.push(box)
  }
  // No button stands on another: where the line is short they go on to the next.
  for (const [i, one] of boxes.entries()) {
    for (const other of boxes.slice(i + 1)) {
      const apart = one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y
      expect(apart).toBe(true)
    }
  }

  await page.keyboard.press('ControlOrMeta+a')
  await buttons.nth(0).click()
  await expect(field).toHaveValue(`**${BEGAN}**`)
  await expect(field).toBeFocused()
  await expect(dialog.getByTestId('note-doc-look').locator('strong')).toHaveText(BEGAN)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(field).toHaveValue(BEGAN)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+i')
  await expect(field).toHaveValue(`*${BEGAN}*`)

  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await labelOf(page, 'note')).toBe(`*${BEGAN}*`)
  const { bold = false, italic = false } = await page.evaluate(() => (window.__app.useDoc.getState().doc.nodes.note as { style: { bold?: boolean; italic?: boolean } }).style)
  expect({ bold, italic }).toEqual({ bold: false, italic: false })
  expect(errors).toEqual([])
})

/** A picture of the test's own drawing, a few coloured shapes: the bytes of a PNG in base64. */
const drawnPicture = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 300
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#f1f3f5'
    pen.fillRect(0, 0, 480, 300)
    pen.fillStyle = '#1c7ed6'
    pen.fillRect(48, 60, 170, 135)
    pen.fillStyle = '#f08c00'
    pen.beginPath()
    pen.arc(336, 150, 90, 0, Math.PI * 2)
    pen.fill()
    return canvas.toDataURL('image/png').split(',')[1]
  })

/** What the note keeps of its pictures: whether it reads as Markdown, and how each picture begins. */
const picturesKept = (page: Page) =>
  page.evaluate(() => {
    const note = window.__app.useDoc.getState().doc.nodes.note as { labelAs?: string; pictures?: string[] }
    return { labelAs: note.labelAs ?? null, pictures: (note.pictures ?? []).map((picture) => picture.slice(0, picture.indexOf(',') + 1)) }
  })

test('a picture pasted into the field of a sticky note and one added by its button stand in the look as the app drew them again; Done keeps both in the note and one Undo takes both back', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await openApp(page)
  await oneNote(page)
  const at = await shapeOnPage(page, 'note')
  await page.mouse.dblclick(at.x, at.y)
  const dialog = page.getByRole('dialog', { name: TITLE })
  const field = dialog.getByRole('textbox', { name: FIELD })
  await expect(field).toBeFocused()
  await page.keyboard.press('ControlOrMeta+End')

  // A real paste of a picture and nothing else: no words are pasted, the field names the picture on a line of its own.
  const picture = await drawnPicture(page)
  await page.evaluate(async (bytes) => {
    const png = new Blob([Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0))], { type: 'image/png' })
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
  }, picture)
  await page.keyboard.press('ControlOrMeta+v')
  const shown = dialog.getByTestId('note-doc-look').locator('img')
  await expect(shown).toHaveCount(1)
  expect(await field.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('what it shows')
  await page.keyboard.type('the gate at six')
  await expect(field).toHaveValue(`${BEGAN}\n![the gate at six](picture 1)`)
  await expect(shown.first()).toHaveAttribute('alt', 'the gate at six')
  await expect.poll(() => shown.first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480)

  // The one button, after the six.
  const add = dialog.getByRole('button', { name: 'Add a picture' })
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), add.click()])
  await chooser.setFiles({ name: 'yard.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') })
  await expect(shown).toHaveCount(2)

  // A file that is none of the four kinds adds nothing, and the dialog says so.
  const [again] = await Promise.all([page.waitForEvent('filechooser'), add.click()])
  await again.setFiles({ name: 'plan.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('a plan, as text') })
  await expect(dialog.getByText(NOT_OF_FOUR_KINDS)).toBeVisible()
  await expect(shown).toHaveCount(2)

  await field.focus()
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  const kept = await picturesKept(page)
  expect(kept.labelAs).toBe('markdown')
  expect(kept.pictures).toHaveLength(2)
  for (const begins of kept.pictures) expect(begins).toMatch(/^data:image\/(png|jpeg);base64,$/)
  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  expect(await picturesKept(page)).toEqual({ labelAs: null, pictures: [] })
  expect(errors).toEqual([])
})
