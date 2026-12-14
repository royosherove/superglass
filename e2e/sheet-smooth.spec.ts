import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { sheetsOfOneSize } from './sheetFit.ts'

/**
 * A layer's sheet can be made partly solid (the slider of the sheet in the Layers pane). What lies under such a
 * sheet is drawn as smooth as under the glass sheet, and a sheet at 100% hides it. Read on "Agent platform 2027"
 * in 3D at the opening view, on the wash of the zone "Shared filesystem", which has five sheets over it.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** A small box of the page, in CSS pixels. */
interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** What a box of the page shows: its mean colour, and how far the brightness of its pixels lies from their mean (the standard deviation). */
interface Reading {
  red: number
  green: number
  blue: number
  spread: number
}

/** A place of the zone's footprint: 0 … 1 along its long side and across it; less or more lies beside the zone. */
interface Place {
  along: number
  across: number
}

/** The patch that is read: 112 pixels, the largest box of the zone's wash that its shapes, names and lines leave free at the opening view. */
const PATCH = { width: 14, height: 8 }
const ON_THE_ZONE: Place = { along: 0.6, across: 0.2 }
/** Off the zone's short side, where the same sheets lie over the same floor. */
const BESIDE_THE_ZONE: Place = { along: -0.3, across: 0.2 }
/** How much rougher than under glass the patch may read under sheets that are partly solid: a grain of pixels makes it rougher by 3.5 and more. */
const SMOOTH_WITHIN = 1.5

/** The box of the page at a place of the zone, reckoned from the camera: between the corners of the zone as the stage draws them. */
async function boxAt(page: Page, place: Place): Promise<Box> {
  return page.evaluate(
    ({ place, size }) => {
      const { useDoc, bridge } = window.__app
      const nodes = useDoc.getState().doc.nodes as Record<string, { kind: string; label: string; layerId: string; position: { x: number; z: number }; size: { width: number; depth: number } }>
      const zone = Object.values(nodes).find((node) => node.kind === 'zone' && node.label === 'Shared filesystem')!
      const root = bridge.root!
      const camera = root.camera
      camera.updateMatrixWorld()
      let height = 0
      root.scene.traverse((part: { name: string; userData?: { layerId?: string }; position: { y: number } }) => {
        if (part.name === 'layer-sheet' && part.userData?.layerId === zone.layerId) height = part.position.y
      })
      const rect = root.gl.domElement.getBoundingClientRect()
      const onPage = (x: number, z: number) => {
        const v = camera.position.clone().set(x, height, z).project(camera)
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
      }
      const { x, z } = zone.position
      const halfLong = zone.size.width / 2
      const halfShort = zone.size.depth / 2
      const corner = onPage(x - halfLong, z - halfShort)
      const alongEnd = onPage(x + halfLong, z - halfShort)
      const acrossEnd = onPage(x - halfLong, z + halfShort)
      const middle = {
        x: corner.x + (alongEnd.x - corner.x) * place.along + (acrossEnd.x - corner.x) * place.across,
        y: corner.y + (alongEnd.y - corner.y) * place.along + (acrossEnd.y - corner.y) * place.across,
      }
      return { x: Math.round(middle.x - size.width / 2), y: Math.round(middle.y - size.height / 2), ...size }
    },
    { place, size: PATCH },
  )
}

/** One picture of the page, read box by box. */
async function read(page: Page, boxes: Box[]): Promise<Reading[]> {
  const shot = await page.screenshot()
  return page.evaluate(
    async ({ base64, boxes }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const scale = image.width / window.innerWidth
      return boxes.map((box) => {
        const { data } = context.getImageData(Math.round(box.x * scale), Math.round(box.y * scale), Math.round(box.width * scale), Math.round(box.height * scale))
        const pixels = data.length / 4
        const sum = [0, 0, 0]
        const brightness: number[] = []
        for (let i = 0; i < data.length; i += 4) {
          for (let channel = 0; channel < 3; channel++) sum[channel] += data[i + channel]
          brightness.push((data[i] + data[i + 1] + data[i + 2]) / 3)
        }
        const mean = brightness.reduce((a, b) => a + b, 0) / pixels
        const spread = Math.sqrt(brightness.reduce((a, b) => a + (b - mean) ** 2, 0) / pixels)
        return { red: Math.round(sum[0] / pixels), green: Math.round(sum[1] / pixels), blue: Math.round(sum[2] / pixels), spread: Math.round(spread * 100) / 100 }
      })
    },
    { base64: shot.toString('base64'), boxes },
  )
}

/** The boxes as the stage shows them once the view rests and two readings in a row are the same. */
async function atRest(page: Page, boxes: Box[]): Promise<Reading[]> {
  await viewAtRest(page)
  let last = await read(page, boxes)
  for (let tries = 0; tries < 20; tries++) {
    const now = await read(page, boxes)
    if (JSON.stringify(now) === JSON.stringify(last)) return now
    last = now
  }
  throw new Error('The stage did not come to rest: no two readings in a row were the same.')
}

/** Makes sheets this solid (0 the glass sheet … 1 a floor) in the page's memory: the sheet of one layer by its name, or of every layer above the ground. */
const makeSheets = (page: Page, solid: number, only?: string): Promise<void> =>
  page.evaluate(
    ({ solid, only }) => {
      const { doc, updateLayer } = window.__app.useDoc.getState()
      for (const layer of doc.layers) if (only ? layer.name === only : layer.id !== doc.groundLayerId) updateLayer(layer.id, { solid })
    },
    { solid, only },
  )

const apart = (a: Reading, b: Reading): number => Math.abs(a.red - b.red) + Math.abs(a.green - b.green) + Math.abs(a.blue - b.blue)

test('under a layer sheet that is partly solid a zone is drawn as smooth as under the glass sheet, and a sheet at 100% still hides it', async ({ page }) => {
  // The patch of the zone lies under the one sheet around all the shapes: sheets of one size.
  await sheetsOfOneSize(page)
  const errors = await openApp(page, 'sample=agent-platform-2027&mode=3d')
  await viewAtRest(page)
  const patch = await boxAt(page, ON_THE_ZONE)
  const beside = await boxAt(page, BESIDE_THE_ZONE)
  const [glass] = await atRest(page, [patch])
  for (const percent of [15, 50]) {
    await makeSheets(page, percent / 100)
    const [under] = await atRest(page, [patch])
    expect(under.spread, `the wash of the zone under seven sheets at ${percent}%`).toBeLessThanOrEqual(glass.spread + SMOOTH_WITHIN)
  }
  // A floor right above the zone: the patch is the colour that floor has beside the zone, and no longer the zone's wash.
  await makeSheets(page, 0)
  await makeSheets(page, 1, 'Models and tools')
  const [hidden, floor] = await atRest(page, [patch, beside])
  expect(apart(hidden, floor), 'the patch under a floor against the floor beside the zone').toBeLessThanOrEqual(6)
  expect(apart(hidden, glass), 'the patch under a floor against the patch under glass').toBeGreaterThan(60)
  expect(errors).toEqual([])
})
