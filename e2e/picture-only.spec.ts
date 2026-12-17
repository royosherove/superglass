import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A picture of some shapes can keep the frame of the picture of the whole diagram: the shapes that stay stand
 * where they stand in the picture of everything, and what was taken out is gone. The drawing is "Layered system"
 * in the 3D view. The shapes are taken out as a server's page does it: by the store's own "Show only", with the
 * whole drawing on the stage. What is read is the picture itself, made by the page's own export, and where the
 * camera of that drawing lays the middle of each shape.
 */

/** The size of the picture that is asked of the page, in px. */
const PICTURE = { width: 1920, height: 1080 }

interface Pictured {
  /** The four sides of the box of what is drawn: the px that differ from the px of the corner. */
  box: { left: number; top: number; right: number; bottom: number }
  /** Where the camera of the drawing lays the middle of each shape that the stage draws, in px, with the colour of the picture there. */
  middles: Record<string, { x: number; y: number; colour: string }>
  /** The colour of the picture at each px that was asked about. */
  colours: Record<string, string>
}

/** A PNG of the stage by the page's own export with this frame, read in the page. `drawn` is a shape that the picture draws; `at` are px to say the colour of. */
const pictured = (page: Page, framing: string, shapes: string[], drawn: string, at: Record<string, { x: number; y: number }> = {}) =>
  page.evaluate(
    async ({ size, framing, shapes, drawn, at }) => {
      const { bridge, exportApi } = window.__app
      const scene = bridge.root.scene
      const places = new Map<string, { x: number; y: number }>()
      const undo: Array<() => void> = []
      // oxlint-disable-next-line typescript/no-explicit-any
      scene.getObjectByName(`node:${drawn}`).traverse((mesh: any) => {
        if (!mesh.isMesh) return
        const was = mesh.onBeforeRender
        undo.push(() => (mesh.onBeforeRender = was))
        // oxlint-disable-next-line typescript/no-explicit-any
        mesh.onBeforeRender = (renderer: any, _scene: unknown, camera: any) => {
          if (places.size > 0 || renderer.domElement.width !== size.width || renderer.domElement.height !== size.height) return
          for (const id of shapes) {
            const shape = scene.getObjectByName(`node:${id}`)
            if (!shape) continue
            const middle = shape.getWorldPosition(shape.position.clone()).project(camera)
            places.set(id, { x: Math.round(((middle.x + 1) / 2) * size.width), y: Math.round(((1 - middle.y) / 2) * size.height) })
          }
        }
      })
      let blob: Blob
      try {
        ;({ blob } = await exportApi.exportDiagram('png', { ...size, scale: 1, framing }))
      } finally {
        for (const back of undo) back()
      }
      const image = await createImageBitmap(blob)
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const at = (y * image.width + x) * 4
          if (data[at] === data[0] && data[at + 1] === data[1] && data[at + 2] === data[2]) continue
          box.left = Math.min(box.left, x)
          box.top = Math.min(box.top, y)
          box.right = Math.max(box.right, x + 1)
          box.bottom = Math.max(box.bottom, y + 1)
        }
      }
      const colourAt = ({ x, y }: { x: number; y: number }): string => {
        const px = (y * image.width + x) * 4
        return [data[px], data[px + 1], data[px + 2]].join(' ')
      }
      const middles: Record<string, { x: number; y: number; colour: string }> = {}
      for (const [id, place] of places) middles[id] = { ...place, colour: colourAt(place) }
      const colours: Record<string, string> = {}
      for (const [name, place] of Object.entries(at)) colours[name] = colourAt(place)
      return { box, middles, colours, size: { width: image.width, height: image.height } }
    },
    { size: PICTURE, framing, shapes, drawn, at },
  ) as Promise<Pictured & { size: { width: number; height: number } }>

const showOnly = (page: Page, shapes: string[] | null) => page.evaluate((ids) => window.__app.useUI.getState().showOnly(ids), shapes)
const cameraPose = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose())) as Promise<string>
/** How many shapes the stage draws. */
const shapesDrawn = (page: Page) =>
  page.evaluate(() => {
    let drawn = 0
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__app.bridge.root.scene.traverseVisible((o: any) => {
      if (typeof o.name === 'string' && o.name.startsWith('node:')) drawn++
    })
    return drawn
  }) as Promise<number>

test('a picture of some shapes in the frame of the whole diagram lines up with the picture of the whole: each shape that is in both stands at the same px, and what was taken out is gone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openApp(page, 'sample=layered-system&mode=3d')
  await viewAtRest(page)
  expect(await page.evaluate(() => window.__app.exportApi.FRAMINGS)).toContain('whole')

  // Three shapes of two layers stay, and one shape of the first layer goes.
  const { stay, gone, all } = await page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const byLayer = new Map<string, string[]>()
    // oxlint-disable-next-line typescript/no-explicit-any
    for (const node of Object.values(doc.nodes) as any[]) byLayer.set(node.layerId, [...(byLayer.get(node.layerId) ?? []), node.id])
    const [first, second] = [...byLayer.values()]
    return { stay: [first[0], first[1], second[0]], gone: first[2], all: Object.keys(doc.nodes).length }
  })
  const asked = [...stay, gone]

  // The view is a little closer than the fit, so that a picture of the view is not the fitted picture by chance.
  await page.evaluate(async () => {
    const camera = window.__app.bridge.camera
    const pose = camera.getPose()
    const closer = pose.position.map((at: number, axis: number) => pose.target[axis] + (at - pose.target[axis]) * 0.88)
    await camera.setPose({ ...pose, position: closer }, { animate: false })
  })
  await viewAtRest(page)
  const stood = await cameraPose(page)

  let whole!: Pictured
  await expect(async () => {
    whole = await pictured(page, 'fit', asked, stay[0])
    expect(Object.keys(whole.middles)).toHaveLength(asked.length)
  }).toPass({ timeout: 30_000 })

  await showOnly(page, stay)
  await expect.poll(() => shapesDrawn(page)).toBe(stay.length)
  await viewAtRest(page)
  // The camera of the page stands where it stood before the shapes were taken out.
  expect(await cameraPose(page)).toBe(stood)

  await expect(async () => {
    const part = await pictured(page, 'whole', asked, stay[0], { gone: whole.middles[gone] })
    expect(part.size).toEqual(PICTURE)
    // The frame is that of the whole diagram: the sheets and the names of the layers are in both pictures.
    for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(part.box[side] - whole.box[side]), `the ${side} side of what is drawn`).toBeLessThanOrEqual(2)
    for (const id of stay) {
      expect(Math.abs(part.middles[id].x - whole.middles[id].x), `${id}: across`).toBeLessThanOrEqual(1)
      expect(Math.abs(part.middles[id].y - whole.middles[id].y), `${id}: down`).toBeLessThanOrEqual(1)
      expect(part.middles[id].colour, `${id}: the colour at its middle`).toBe(whole.middles[id].colour)
    }
    // The shape that was taken out is not drawn: the stage has it no more, and the picture has another colour where it stood.
    expect(part.middles[gone]).toBeUndefined()
    expect(part.colours.gone, `${gone}: the colour where it stood`).not.toBe(whole.middles[gone].colour)
  }).toPass({ timeout: 30_000 })
  expect(await cameraPose(page)).toBe(stood)

  // A fitted picture of the same shapes closes in on them, as it always did.
  await expect(async () => {
    const fitted = await pictured(page, 'fit', asked, stay[0])
    const moved = Math.max(...stay.map((id) => Math.hypot(fitted.middles[id].x - whole.middles[id].x, fitted.middles[id].y - whole.middles[id].y)))
    expect(moved).toBeGreaterThan(20)
  }).toPass({ timeout: 30_000 })

  await showOnly(page, null)
  await expect.poll(() => shapesDrawn(page)).toBe(all)
})
