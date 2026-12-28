import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest, settled } from './helpers.ts'

/**
 * A solid sheet that wears more of the colour of its layer, in the 3D view: set by the slider "Colour on the sheet"
 * in the palette of the layer's colour, and drawn in the picture and in the clip that the app saves.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** Makes the drawing: two layers with solid sheets, a shape on each, the lower one in hand. */
const makeDrawing = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useDoc.getState().newDocument('Market')
    const store = useDoc.getState()
    const hall = store.doc.layers[0].id
    const roof = store.addLayer({ relativeTo: hall, where: 'above', name: 'Roof' })
    for (const [at, layerId] of [hall, roof].entries()) {
      store.updateLayer(layerId, { solid: 1 })
      store.addNode({ layerId, x: at * 160, z: at * 80 })
    }
    store.updateLayer(hall, { name: 'Hall' })
    useUI.getState().setActiveLayer(hall)
  })

const tints = (page: Page): Promise<(number | null)[]> => page.evaluate(() => window.__app.useDoc.getState().doc.layers.map((layer: { sheetTint?: number }) => layer.sheetTint ?? null))

/** The colour of a floor on the stage, by the name of its layer. */
const floorOf = (page: Page, name: string): Promise<string> =>
  page.evaluate((layerName) => {
    const { bridge, useDoc } = window.__app
    const id = useDoc.getState().doc.layers.find((layer: { name: string }) => layer.name === layerName).id
    let colour = ''
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      // oxlint-disable-next-line typescript/no-explicit-any
      if (o.name === 'layer-sheet' && o.userData.layerId === id) colour = o.children.find((child: any) => child.name === 'sheet-fill').material.color.getHexString()
    })
    return `#${colour}`
  }, name)

/** The share of a saved picture, or of the first frame of a saved clip, that is of a colour, to a few steps of each channel. */
const shareOf = (page: Page, format: 'png' | 'gif', colour: string): Promise<number> =>
  page.evaluate(
    async ([kind, hex]) => {
      const { blob } = await window.__app.exportApi.exportDiagram(kind, { width: 640, height: 400, scale: 1, ...(kind === 'gif' && { duration: 1 }) })
      const bitmap = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const pen = canvas.getContext('2d', { willReadFrequently: true })!
      pen.drawImage(bitmap, 0, 0)
      const wanted = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
      const { data } = pen.getImageData(0, 0, canvas.width, canvas.height)
      let count = 0
      for (let at = 0; at < data.length; at += 4) if (wanted.every((channel, i) => Math.abs(data[at + i] - channel) <= 8)) count++
      return (4 * count) / data.length
    },
    [format, colour] as const,
  )

test('the slider in the palette of a layer sets how much of its colour the floor wears, by the keys and by a drag, and one Undo takes each back', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await makeDrawing(page)
  await page.evaluate(() => window.__app.runCommand('focus.layers'))
  const quiet = await floorOf(page, 'Hall')
  await page.getByRole('row', { name: /Hall/ }).getByRole('button', { name: /^Layer colour/ }).click()
  const slider = page.getByRole('slider', { name: 'Colour on the sheet of Hall' })
  await expect(slider).toHaveAttribute('aria-valuetext', '0%')

  // From the ticked colour: the code, the picker of the browser, then the slider.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab')
  await expect(slider).toBeFocused()
  await page.keyboard.press('End')
  await expect(slider).toHaveAttribute('aria-valuetext', '100%')
  await settled(page)
  expect(await tints(page)).toEqual([1, null])
  expect(await floorOf(page, 'Hall')).not.toBe(quiet)

  const track = (await slider.boundingBox())!
  await page.mouse.move(track.x + track.width - 5, track.y + track.height / 2)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width * 0.75, track.y + track.height / 2, { steps: 3 })
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2, { steps: 3 })
  await page.mouse.up()
  expect(await tints(page)).toEqual([0.5, null])

  await page.keyboard.press('Escape')
  await expect(slider).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+z')
  expect(await tints(page)).toEqual([1, null])
  await page.keyboard.press('ControlOrMeta+z')
  expect(await tints(page)).toEqual([null, null])
  await settled(page)
  expect(await floorOf(page, 'Hall')).toBe(quiet)
  expect(errors).toEqual([])
})

test('a saved picture and a saved clip show the floor as strongly coloured as the stage', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await makeDrawing(page)
  await pictureAtRest(page)
  await page.evaluate(() => {
    const { useDoc } = window.__app
    useDoc.getState().updateLayer(useDoc.getState().doc.layers[1].id, { sheetTint: 1 })
  })
  await settled(page)
  // The upper floor: the layer that is not in hand has the same colour on the stage and in what is saved.
  const strong = await floorOf(page, 'Roof')
  for (const format of ['png', 'gif'] as const) expect(await shareOf(page, format, strong), format).toBeGreaterThan(0.05)
  await page.evaluate(() => {
    const { useDoc } = window.__app
    useDoc.getState().updateLayer(useDoc.getState().doc.layers[1].id, { sheetTint: undefined })
  })
  await settled(page)
  for (const format of ['png', 'gif'] as const) expect(await shareOf(page, format, strong), format).toBeLessThan(0.01)
  expect(errors).toEqual([])
})
