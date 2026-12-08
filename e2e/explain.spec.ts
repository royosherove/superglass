import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/*
 * An explanation of a person's own on an item: each item can be given an explanation that shows over it
 * while the pointer rests on it, and one explanation can be given to several items that are alike.
 * On "AI software factory", at the size of a laptop in front of a
 * room, by real keys and a real pointer: written by keys alone, read on the shape after a rest, shared by four
 * shapes, kept through a cut and a paste and through a saved file; and nothing leaves the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory&mode=2d'
/** A shape of the example that holds no diagram inside: its card has words alone. */
const SHAPE = 'Planning'

interface Item {
  id: string
  label: string
  explainedBy?: string
}

const shapes = (page: Page) => page.evaluate(() => Object.values(window.__arch3d.useDoc.getState().doc.nodes)) as Promise<Item[]>
const shapesNamed = async (page: Page, label: string) => (await shapes(page)).filter((shape) => shape.label === label)
const selected = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds as string[])
/** The words of every explanation of the drawing, by its id. */
const explanations = (page: Page) =>
  page.evaluate(() => {
    const all = (window.__arch3d.useDoc.getState().doc.explanations ?? {}) as Record<string, { blocks: unknown[] }>
    return Object.fromEntries(Object.entries(all).map(([id, one]) => [id, JSON.stringify(one.blocks)]))
  })
const toasts = (page: Page) => page.evaluate(() => (window.__arch3d.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))

/** Every address the page asks for, from now on. */
function requestsOf(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  return asked
}
/** Those that went anywhere but to the app's own origin. */
const leftThePage = (page: Page, asked: readonly string[]) => asked.filter((url) => !/^(data|blob):/.test(url) && new URL(url).origin !== new URL(page.url()).origin)

/** Tab walks the shapes until the one with this name is the one selected shape. */
async function walkTo(page: Page, label: string): Promise<string> {
  const [{ id }] = await shapesNamed(page, label)
  for (let tabs = 0; tabs < 80; tabs++) {
    await page.keyboard.press('Tab')
    if ((await selected(page)).join() === id) return id
  }
  throw new Error(`Tab never arrived at ${label}`)
}

/** The list of commands by its key, the words a person would type, Enter: the dialog comes with the keyboard in its field. */
async function openTheDialogByKeys(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('dialog').getByRole('combobox').or(page.getByRole('dialog').locator('input')).first().waitFor()
  await page.keyboard.type('explain')
  await expect(page.getByRole('option').first()).toContainText(/an explanation…|the explanation…/)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').locator('textarea')).toBeFocused()
}

/** The hand brings the pointer to rest on a shape. */
async function restOn(page: Page, id: string): Promise<void> {
  const at = await shapeOnPage(page, id)
  await page.mouse.move(at.x - 50, at.y - 30)
  await page.mouse.move(at.x, at.y, { steps: 6 })
}

const card = (page: Page) => page.locator('.whatis')

test('an explanation written by keys alone shows on the shape after a rest, and a cut, a paste and a saved file keep the words', async ({ page }) => {
  const asked = requestsOf(page)
  const errors = await openApp(page, SAMPLE)

  // By keys alone: Tab to the shape, the list of commands, "explain", Enter, the words, Ctrl+Enter.
  const id = await walkTo(page, SHAPE)
  await openTheDialogByKeys(page)
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Explain this shape' })).toBeVisible()
  await page.keyboard.type('Checks the change. **Never** merges alone.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('- reads the diff')
  await expect(page.getByTestId('explain-look').locator('strong')).toHaveText('Never')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const written = Object.entries(await explanations(page))
  expect(written).toHaveLength(1)
  const [[name, words]] = written
  expect(JSON.parse(words)).toHaveLength(2)
  expect((await shapesNamed(page, SHAPE))[0].explainedBy).toBe(name)

  // After a rest of the pointer the card says what the shape is and, under it, the person's words: nothing in them can be
  // pressed. The shape has connectors, so the card ends in the small map of its neighbours, which are pressed.
  await restOn(page, id)
  await expect(card(page).locator('.whatis__words')).toHaveText('Checks the change. Never merges alone.reads the diff')
  await expect(card(page).locator('.whatis__words strong')).toHaveText('Never')
  expect(await card(page).evaluate((el) => [...el.children].map((part) => part.className))).toEqual(['whatis__name', 'whatis__sentence', 'whatis__words', 'neighbours'])
  await expect(card(page).locator('.whatis__words').locator('a, button')).toHaveCount(0)
  await expect(card(page).locator('.neighbours button.neighbours__tile')).toHaveCount(5)
  await expect(card(page)).toHaveCSS('pointer-events', 'auto')

  // A cut takes the words with the last shape that shows them; the paste brings both back.
  await page.mouse.click((await shapeOnPage(page, id)).x, (await shapeOnPage(page, id)).y)
  await page.keyboard.press('ControlOrMeta+x')
  await expect.poll(() => shapesNamed(page, SHAPE)).toHaveLength(0)
  expect(await explanations(page)).toEqual({})
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(() => shapesNamed(page, SHAPE)).toHaveLength(1)
  const [pasted] = await shapesNamed(page, SHAPE)
  expect(Object.values(await explanations(page))).toEqual([words])
  expect(Object.keys(await explanations(page))).toEqual([pasted.explainedBy])
  await page.mouse.move(8, 400)
  await restOn(page, pasted.id)
  await expect(card(page).locator('.whatis__words')).toHaveText('Checks the change. Never merges alone.reads the diff')

  // The file the drawing is saved as opens with the words and with nothing to repair.
  const file = await page.evaluate(async () => {
    const out = await window.__arch3d.exportApi.exportDiagram('json', {})
    const blob = out instanceof Blob ? out : ((out as { blob?: Blob; data?: Blob }).blob ?? (out as { data: Blob }).data)
    return blob.text()
  })
  expect(file).toContain('"explainedBy"')
  await page.keyboard.press('Escape')
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: 'explained.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
  await expect.poll(() => toasts(page).then((said) => said.join(' '))).toContain('explained.superglass.json')
  expect((await toasts(page)).join(' ')).not.toMatch(/repair|problem|Ignored|Left out/i)
  expect(Object.values(await explanations(page))).toEqual([words])
  expect((await shapesNamed(page, SHAPE))[0].explainedBy).toBe(Object.keys(await explanations(page))[0])

  expect(leftThePage(page, asked)).toEqual([])
  expect(errors).toEqual([])
})

test('four shapes explained at once share one explanation, and one undo takes it off all four', async ({ page }) => {
  const asked = requestsOf(page)
  const errors = await openApp(page, SAMPLE)
  const four = await Promise.all(['Planning', 'Product', 'Developer', 'Pull request'].map(async (label) => (await shapesNamed(page, label))[0].id))

  // Click the first, Shift-click three more.
  for (const [index, id] of four.entries()) {
    const at = await shapeOnPage(page, id)
    if (index > 0) await page.keyboard.down('Shift')
    await page.mouse.click(at.x, at.y)
    if (index > 0) await page.keyboard.up('Shift')
  }
  expect((await selected(page)).sort()).toEqual([...four].sort())

  await openTheDialogByKeys(page)
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Explain 4 shapes' })).toBeVisible()
  await page.keyboard.type('Works on its own.')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const names = (await shapes(page)).filter((shape) => four.includes(shape.id)).map((shape) => shape.explainedBy)
  expect(new Set(names).size).toBe(1)
  expect(Object.keys(await explanations(page))).toEqual([names[0]])

  // One of the four says the same words on the stage as the other three.
  await page.mouse.move(8, 400)
  await restOn(page, four[2])
  await expect(card(page).locator('.whatis__words')).toHaveText('Works on its own.')

  await page.keyboard.press('ControlOrMeta+z')
  expect(await explanations(page)).toEqual({})
  expect((await shapes(page)).filter((shape) => shape.explainedBy !== undefined)).toEqual([])

  expect(leftThePage(page, asked)).toEqual([])
  expect(errors).toEqual([])
})
