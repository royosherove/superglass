import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest } from './helpers.ts'

/**
 * A plain shape whose drawing file says two colours and a direction for its fill: its top is drawn running from
 * the one into the other, in the flat view and in the 3D view, and in one colour while its fill is another.
 */

/** A wide box as a file says it: white into a dark blue, to the right, and the colour at the middle as its fill. */
const BOX = { id: 'n_wide', kind: 'box', x: 0, z: 0, label: '', size: { width: 420, depth: 160, height: 40 }, style: { fill: '#8899bb', fillFrom: '#ffffff', fillTo: '#113377', fillDirection: 'right' } }

const drawBox = (page: Page): Promise<void> =>
  page.evaluate((box) => {
    const store = window.__app.useDoc.getState()
    store.newDocument('Two colours')
    store.addNode({ layerId: window.__app.useDoc.getState().doc.layers[0].id, ...box })
    window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
    window.__app.bridge.camera.fit('all', { animate: false })
  }, BOX)

const setView = (page: Page, mode: '2d' | '3d'): Promise<void> => page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)
const fillNow = (page: Page): Promise<string> => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].style.fill as string, BOX.id)

/** What the top of the box shows along its run, a tenth in from each end: how light its first and its last quarter are (0 to 255) and how many colours stand between. */
interface Along {
  start: number
  end: number
  colours: number
}

/** Reads the top of the box in a picture of the page, at 48 places from the side where the run starts to the side where it ends. */
async function alongTheTop(page: Page): Promise<Along> {
  const picture = await pictureAtRest(page)
  return page.evaluate(
    async ({ png, box, places }) => {
      const { bridge } = window.__app
      const group = bridge.root.scene.getObjectByName(`node:${box.id}`)
      const camera = bridge.root.camera
      camera.updateMatrixWorld()
      group.updateWorldMatrix(true, false)
      const rect = bridge.root.gl.domElement.getBoundingClientRect()
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const reach = box.size.width * 0.4
      const seen: Array<{ light: number; colour: string }> = []
      for (let at = 0; at < places; at++) {
        const onTop = group.localToWorld(group.position.clone().set(-reach + (2 * reach * at) / (places - 1), box.size.height, 0)).project(camera)
        const x = Math.round(rect.left + ((onTop.x + 1) / 2) * rect.width)
        const y = Math.round(rect.top + ((1 - onTop.y) / 2) * rect.height)
        const [r, g, b] = context.getImageData(x, y, 1, 1).data
        seen.push({ light: (r + g + b) / 3, colour: `${r} ${g} ${b}` })
      }
      const quarter = places / 4
      const mean = (some: typeof seen) => some.reduce((sum, one) => sum + one.light, 0) / some.length
      return { start: mean(seen.slice(0, quarter)), end: mean(seen.slice(-quarter)), colours: new Set(seen.map((one) => one.colour)).size }
    },
    { png: picture.toString('base64'), box: BOX, places: 48 },
  )
}

const runs = (top: Along): boolean => top.start - top.end > 60 && top.colours >= 24
const oneColour = (top: Along): boolean => Math.abs(top.start - top.end) < 6 && top.colours <= 4

test('a box whose file says white into a dark blue runs on its top in the flat view and in the 3D view; a fill colour chosen for it is one colour, and Undo makes it run again', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await drawBox(page)
  const flat = await alongTheTop(page)
  expect(runs(flat), JSON.stringify(flat)).toBe(true)

  await setView(page, '3d')
  const solid = await alongTheTop(page)
  expect(runs(solid), JSON.stringify(solid)).toBe(true)

  // The same page, no load between: a colour is chosen for the fill by its command.
  const chosen = await page.evaluate((id) => {
    window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] })
    const command = (window.__app.allCommands() as Array<{ id: string }>).find((one) => one.id.startsWith('style.fill.'))!.id
    window.__app.runCommand(command)
    window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
    return command
  }, BOX.id)
  expect(chosen).toMatch(/^style\.fill\./)
  expect(await fillNow(page)).not.toBe(BOX.style.fill)
  const painted = await alongTheTop(page)
  expect(oneColour(painted), JSON.stringify(painted)).toBe(true)
  await setView(page, '2d')
  const paintedFlat = await alongTheTop(page)
  expect(oneColour(paintedFlat), JSON.stringify(paintedFlat)).toBe(true)

  await page.evaluate(() => window.__app.runCommand('edit.undo'))
  expect(await fillNow(page)).toBe(BOX.style.fill)
  const flatAgain = await alongTheTop(page)
  expect(runs(flatAgain), JSON.stringify(flatAgain)).toBe(true)
  await setView(page, '3d')
  const solidAgain = await alongTheTop(page)
  expect(runs(solidAgain), JSON.stringify(solidAgain)).toBe(true)
  expect(errors).toEqual([])
})
