import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A diagram inside a shape with a background colour of its own, on the drawn stage: the colour that stands in a
 * corner of the picture, where nothing but the background is drawn, is read back from the picture itself.
 */

const LINEN = '#f4f1e8'
const COAL = '#14202e'

/** Opens a light drawing whose shed holds a dark diagram; the file says the colour of the diagram, as a person's file would. */
async function openWorks(page: Page): Promise<void> {
  await openApp(page, 'app=basic&mode=2d')
  await page.evaluate(
    ({ linen, coal }) => {
      const { useDoc } = window.__app
      const store = useDoc.getState()
      store.newDocument('Works')
      store.updateSettings({ background: linen, showGrid: false, showLayerPlanes: false })
      const layerId = useDoc.getState().doc.layers[0].id
      const shed = store.addNode({ layerId, label: 'Shed' })
      const inside = useDoc.getState().createSubDiagram(shed, 'Inside the shed')
      useDoc.getState().enterDiagram(shed)
      const room = useDoc.getState().doc.layers[0].id
      const [saw, plane] = ['Saw', 'Plane'].map((label, at) => useDoc.getState().addNode({ layerId: room, label, x: at * 400 }))
      useDoc.getState().addEdge({ source: saw, target: plane })
      useDoc.getState().exitDiagram()
      const { doc } = useDoc.getState()
      useDoc.getState().setDocument({ ...doc, diagrams: { ...doc.diagrams, [inside]: { ...doc.diagrams[inside], background: coal } } })
      ;(window as unknown as { shed: string }).shed = shed
    },
    { linen: LINEN, coal: COAL },
  )
  await viewAtRest(page)
}

/** The colour in the lower left corner of a picture that the app saves of the stage, and the darkest and the lightest colour in it. */
const saved = (page: Page, background: string) =>
  page.evaluate(async (asked) => {
    const picture = await createImageBitmap((await window.__app.exportApi.exportDiagram('png', { width: 640, height: 360, background: asked, framing: 'fit' })).blob)
    const canvas = new OffscreenCanvas(picture.width, picture.height)
    const context = canvas.getContext('2d')!
    context.drawImage(picture, 0, 0)
    const { data } = context.getImageData(0, 0, picture.width, picture.height)
    const at = ((picture.height - 3) * picture.width + 2) * 4
    let [darkest, lightest] = [255, 0]
    for (let i = 0; i < data.length; i += 4) {
      const light = (data[i] + data[i + 1] + data[i + 2]) / 3
      darkest = Math.min(darkest, light)
      lightest = Math.max(lightest, light)
    }
    return { corner: `#${[data[at], data[at + 1], data[at + 2]].map((part) => part.toString(16).padStart(2, '0')).join('')}`, darkest, lightest }
  }, background)

const file = (page: Page) => page.evaluate(() => JSON.stringify([window.__app.useDoc.getState().doc.settings.background, Object.values(window.__app.useDoc.getState().doc.diagrams).map((one) => (one as { background?: string }).background)]))
const go = async (page: Page, inside: boolean) => {
  await page.evaluate((enter) => (enter ? window.__app.useDoc.getState().enterDiagram((window as unknown as { shed: string }).shed) : window.__app.useDoc.getState().exitDiagram()), inside)
  await viewAtRest(page)
}

test('a diagram inside a shape is drawn on its own colour, outside on that of the drawing, and a picture on white has inks that read and changes neither', async ({ page }) => {
  await openWorks(page)
  expect((await saved(page, 'document')).corner).toBe(LINEN)
  await go(page, true)
  const words = await file(page)
  expect(words).toBe(JSON.stringify([LINEN, [COAL]]))
  expect((await saved(page, 'document')).corner).toBe(COAL)
  const onWhite = await saved(page, '#ffffff')
  expect(onWhite.corner).toBe('#ffffff')
  // The line between the two shapes and the words are dark on white.
  expect(onWhite.darkest).toBeLessThan(80)
  expect(await file(page)).toBe(words)
  expect((await saved(page, 'document')).corner).toBe(COAL)
  await go(page, false)
  expect((await saved(page, 'document')).corner).toBe(LINEN)
})

test('Only this diagram, turned on in the Design tab or by the list of commands, has the canvas colours change the diagram that is open alone', async ({ page }) => {
  await openWorks(page)
  const only = page.getByRole('switch', { name: 'Only this diagram' })
  await expect(only).toHaveCount(0)
  await go(page, true)
  await expect(only).toBeChecked()
  await only.click({ force: true })
  await expect(only).not.toBeChecked()
  expect((await saved(page, 'document')).corner).toBe(LINEN)
  await only.click({ force: true })
  expect(await file(page)).toBe(JSON.stringify([LINEN, [LINEN]]))
  await page.locator('.side .insp').getByRole('button', { name: 'Graphite', exact: true }).click()
  expect(await file(page)).toBe(JSON.stringify([LINEN, ['#1b1e24']]))
  expect((await saved(page, 'document')).corner).toBe('#1b1e24')
  await go(page, false)
  expect((await saved(page, 'document')).corner).toBe(LINEN)
  await go(page, true)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('only this diagram')
  await page.keyboard.press('Enter')
  await expect(only).not.toBeChecked()
  expect(await file(page)).toBe(JSON.stringify([LINEN, [null]]))
})
