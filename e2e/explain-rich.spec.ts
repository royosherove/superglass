import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/*
 * Pictures in an explanation: the explanation of a shape can hold rich text, pictures, embedded videos and
 * links. On "AI software factory", at the size of a laptop in front of a room, by a real pointer
 * and real keys: a picture added by the dialog's button shows in the card; a press in the side panel's section
 * opens it large over the stage; after a reload it is there; and no request leaves the page but to its own origin.
 *
 * Two tests, since a page opened by an example's address keeps nothing in the browser while the example is on
 * the stage (src/persistence/startup.ts): the reload is tried on a drawing of the tab's own.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory&mode=2d'
/** A shape of the example that holds no diagram inside: its card has words and the picture alone. */
const SHAPE = 'Planning'
const SHOWS = 'How the review gate works'

interface PictureBlock {
  block: string
  src?: string
  alt?: string
}

/** The pictures of every explanation of the drawing. */
const pictures = (page: Page) =>
  page.evaluate(() => {
    const all = (window.__app.useDoc.getState().doc.explanations ?? {}) as Record<string, { blocks: Array<{ block: string }> }>
    return Object.values(all).flatMap((one) => one.blocks.filter((block) => block.block === 'picture'))
  }) as Promise<PictureBlock[]>

/** A screenshot of 2,400 by 1,500 as a PNG's bytes, drawn in the page: larger than a picture is kept. */
const screenshot = async (page: Page) =>
  Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 2400
      canvas.height = 1500
      const pen = canvas.getContext('2d')!
      pen.fillStyle = '#ffffff'
      pen.fillRect(0, 0, 2400, 1500)
      pen.fillStyle = '#1d3b6e'
      pen.fillRect(0, 0, 2400, 200)
      pen.fillStyle = '#17233a'
      pen.font = '60px sans-serif'
      for (let line = 0; line < 10; line++) pen.fillText(`${line + 1}. A line of a screenshot`, 100, 340 + line * 100)
      return canvas.toDataURL('image/png').split(',')[1]
    }),
    'base64',
  )

/** Every address the page asks for, from now on; one that is not of the app's own origin is stopped at the browser. */
async function requestsOf(page: Page): Promise<{ all: string[]; elsewhere: string[] }> {
  const own = new URL(page.url()).origin
  const asked = { all: [] as string[], elsewhere: [] as string[] }
  await page.route('**/*', (route) => {
    const address = route.request().url()
    asked.all.push(address)
    if (/^(data|blob):/.test(address) || new URL(address).origin === own) return route.continue()
    asked.elsewhere.push(address)
    return route.abort()
  })
  return asked
}

/**
 * Explains the selected shape with a picture, as a person does: the list of commands by its key, the words a
 * person would type, Enter; the dialog's button "Add a picture"; what it shows, typed; Ctrl+Enter.
 */
async function explainWithAPicture(page: Page): Promise<PictureBlock> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('explanation')
  await expect(page.getByRole('option').first()).toContainText('Add an explanation…')
  await page.keyboard.press('Enter')
  const field = page.getByRole('dialog').getByRole('textbox', { name: 'The words' })
  await expect(field).toBeFocused()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add a picture' }).click()])
  await chooser.setFiles({ name: 'gate.png', mimeType: 'image/png', buffer: await screenshot(page) })

  // The field names the picture on a line of its own, with what it shows selected: the next keys say it.
  await expect(field).toHaveValue('![what it shows](picture 1)')
  await expect(field).toBeFocused()
  await page.keyboard.type(SHOWS)
  await expect(field).toHaveValue(`![${SHOWS}](picture 1)`)
  await expect(page.getByTestId('explain-look').locator('img')).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const [kept] = await pictures(page)
  return kept
}

test('a picture in an explanation: added by the button, shown in the card, opened large from the side panel', async ({ page }) => {
  await openApp(page, SAMPLE)
  const asked = await requestsOf(page)
  const id = await page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === label)!.id, SHAPE)
  const at = await shapeOnPage(page, id)
  await page.mouse.click(at.x, at.y)

  // The drawing holds it embedded, as a PNG or a JPEG of 1,600 px at the most.
  const kept = await explainWithAPicture(page)
  expect(kept.alt).toBe(SHOWS)
  expect(kept.src).toMatch(/^data:image\/(png|jpeg);base64,/)
  const size = await page.evaluate((src) => new Promise<number[]>((resolve) => Object.assign(new Image(), { onload: (e: Event) => resolve([(e.target as HTMLImageElement).naturalWidth, (e.target as HTMLImageElement).naturalHeight]), src })), kept.src!)
  expect(size).toEqual([1600, 1000])

  // The card: the pointer rests on the shape, and the card shows the picture under what the shape is.
  await page.mouse.move(at.x + 40, at.y + 90)
  await page.mouse.move(at.x, at.y, { steps: 6 })
  const card = page.locator('.whatis')
  await expect(card.locator('.whatis__words img')).toHaveAttribute('alt', SHOWS)
  await page.mouse.move(4, 300)

  // The side panel's section: the picture is a button; a press opens it large over the stage, the keyboard on "Close".
  const picture = page.getByTestId('explain-section').getByRole('button', { name: `Show larger: ${SHOWS}` })
  await picture.click()
  const large = page.getByTestId('explain-large')
  await expect(large).toBeVisible()
  await expect(page.locator('.explain-viewer__close')).toBeFocused()
  // The dialog grows into place as it opens (the kit's own motion, from 97 per cent of its size): the picture is measured once it stands.
  await page.locator('.explain-viewer').evaluate((dialog) => Promise.all(dialog.getAnimations().map((motion) => motion.finished)))
  const [box, stage] = [await large.boundingBox(), await page.locator('.app__canvas canvas').boundingBox()]
  expect(box!.width).toBeLessThanOrEqual(stage!.width * 0.8 + 1)
  expect(box!.height).toBeLessThanOrEqual(stage!.height * 0.8 + 1)
  // Large: a screenshot of 16 to 10 fills the four fifths of the stage one way.
  expect(Math.max(box!.width / (stage!.width * 0.8), box!.height / (stage!.height * 0.8))).toBeGreaterThan(0.97)
  await expect(card).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(large).toHaveCount(0)
  await expect(picture).toBeFocused()
  // By keys: Space on the picture opens it; a press beside it closes it.
  await page.keyboard.press('Space')
  await expect(large).toBeVisible()
  await page.mouse.click(6, 6)
  await expect(large).toHaveCount(0)

  // Nothing left the page for another machine, from the first press to the last.
  expect(asked.elsewhere).toEqual([])
  expect(asked.all.length).toBeGreaterThan(0)
})

test('a picture in an explanation is there after a reload: the browser keeps the drawing with it', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const asked = await requestsOf(page)
  // A drawing of the tab's own, with one shape in hand.
  await page.evaluate(async () => {
    const { runCommand, useDoc, useUI } = window.__app
    await runCommand('file.new')
    const { doc, addNode } = useDoc.getState()
    useUI.getState().select({ nodeIds: [addNode({ kind: 'roundedBox', layerId: doc.layers[0].id, label: 'Gate', x: 0, z: 0 })] })
  })
  const kept = await explainWithAPicture(page)
  expect(kept.src).toMatch(/^data:image\/(png|jpeg);base64,/)

  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await expect.poll(async () => (await pictures(page)).map((one) => `${one.alt}: ${one.src === kept.src}`)).toEqual([`${SHOWS}: true`])
  expect(asked.elsewhere).toEqual([])
})
