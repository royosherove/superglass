import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The grid in the 3D view. Set on, it lies on the ground under the whole drawing, whichever layer is in hand;
 * set off, or with the sheets hidden, nothing of it is drawn. In the flat view it is the whiteboard.
 */

const INTERFACES = { classic: '', simple: '&shell=lean' }
/** A drawing of eight layers, opened in 3D. */
const EXAMPLE = 'sample=agent-platform-2027&mode=3d'
/** The drawing's own paper, and a light one. */
const PAPERS = [undefined, '#ffffff']
/** The side of the square of pixels read about a place, and the fewest of them that a grid turns. */
const SQUARE = 60
const FEWEST = 12

type Place = [x: number, y: number]

const setting = (page: Page, patch: Record<string, unknown>) => page.evaluate((next) => window.__app.useDoc.getState().updateSettings(next), patch)
const gridIsOn = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.showGrid)

/** The page as it stands still: the picture that the next picture repeats. */
async function still(page: Page): Promise<Buffer> {
  await viewAtRest(page)
  let last = await page.screenshot()
  await expect
    .poll(
      async () => {
        const now = await page.screenshot()
        const same = now.equals(last)
        last = now
        return same
      },
      { timeout: 30_000 },
    )
    .toBe(true)
  return last
}

/** Three places of the ground on the page that nothing of the interface covers: near the corners of the widest grid that the stage draws. */
const groundPlaces = (page: Page): Promise<Place[]> =>
  page.evaluate((side) => {
    const { root } = window.__app.bridge
    let ground: { area: number; box: { x: number; y: number; z: number; w: number }; height: number } | undefined
    root.scene.traverse((drawn: { visible: boolean; position: { y: number }; material?: { uniforms?: Record<string, { value: { x: number; y: number; z: number; w: number } }> } }) => {
      const uniforms = drawn.material?.uniforms
      if (!uniforms?.uConfine || !drawn.visible) return
      const box = uniforms.uRect.value
      const area = (box.z - box.x) * (box.w - box.y)
      if (!ground || area > ground.area) ground = { area, box, height: drawn.position.y }
    })
    if (!ground) return []
    const { box, height } = ground
    const camera = root.camera
    camera.updateMatrixWorld()
    const canvas: HTMLCanvasElement = root.gl.domElement
    const stage = canvas.getBoundingClientRect()
    const corners = [
      [0.1, 0.1],
      [0.1, 0.9],
      [0.9, 0.9],
      [0.9, 0.1],
    ].map(([across, along]): [number, number] => {
      const seen = camera.position
        .clone()
        .set(box.x + (box.z - box.x) * across, height, box.y + (box.w - box.y) * along)
        .project(camera)
      return [Math.round(stage.left + ((seen.x + 1) / 2) * stage.width), Math.round(stage.top + ((1 - seen.y) / 2) * stage.height)]
    })
    const bare = ([x, y]: [number, number]) => [-1, 1].every((dx) => [-1, 1].every((dy) => document.elementFromPoint(x + (dx * side) / 2, y + (dy * side) / 2) === canvas))
    return corners.filter(bare).slice(0, 3)
  }, SQUARE)

/** Three places of the flat stage: the whiteboard is everywhere. */
const stagePlaces = (page: Page): Promise<Place[]> =>
  page.evaluate(() => {
    const stage = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    return [0.25, 0.5, 0.75].map((across): [number, number] => [Math.round(stage.left + stage.width * across), Math.round(stage.top + stage.height * 0.12)])
  })

/** How many pixels of the square about each place differ between two pictures of the page. */
function turned(page: Page, one: Buffer, other: Buffer, places: Place[]): Promise<number[]> {
  return page.evaluate(
    async ({ pictures, at, side }) => {
      const [a, b] = await Promise.all(
        pictures.map(async (base64) => {
          const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
          context.drawImage(bitmap, 0, 0)
          return context
        }),
      )
      return at.map(([x, y]) => {
        const corner = [Math.round(x - side / 2), Math.round(y - side / 2)] as const
        const [p, q] = [a, b].map((context) => context.getImageData(corner[0], corner[1], side, side).data)
        let count = 0
        for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > 2 || Math.abs(p[i + 1] - q[i + 1]) > 2 || Math.abs(p[i + 2] - q[i + 2]) > 2) count++
        return count
      })
    },
    { pictures: [one.toString('base64'), other.toString('base64')], at: places, side: SQUARE },
  )
}

/** The grid switched on and off where the page stands: what it turns at each place, and what a second picture without it turns. */
async function onAndOff(page: Page, places: Place[]): Promise<{ grid: number[]; without: number[] }> {
  await setting(page, { showGrid: false })
  const off = await still(page)
  const without = await turned(page, off, await page.screenshot(), places)
  await setting(page, { showGrid: true })
  return { grid: await turned(page, off, await still(page), places), without }
}

const NOTHING = [0, 0, 0]
const everyPlaceHasGrid = (counts: number[]) => counts.length === 3 && counts.every((count) => count >= FEWEST)

for (const [name, more] of Object.entries(INTERFACES)) {
  test(`in 3D the grid lies on the ground under the whole drawing, on a dark and a light paper and with any layer in hand; off, or with the sheets hidden, none is drawn; the flat view has its whiteboard (${name})`, async ({ page }) => {
    const errors = await openApp(page, EXAMPLE + more)
    await still(page)
    expect(await gridIsOn(page)).toBe(true)
    const places = await groundPlaces(page)
    expect(places).toHaveLength(3)

    for (const paper of PAPERS) {
      if (paper) await setting(page, { background: paper })
      const seen = await onAndOff(page, places)
      expect(everyPlaceHasGrid(seen.grid), `${paper ?? 'the paper of the drawing'}: ${seen.grid}`).toBe(true)
      expect(seen.without).toEqual(NOTHING)
    }

    // The command switches it as the setting does.
    await page.evaluate(() => window.__app.runCommand('view.grid'))
    expect(await gridIsOn(page)).toBe(false)
    await page.evaluate(() => window.__app.runCommand('view.grid'))
    expect(await gridIsOn(page)).toBe(true)

    // The highest layer in hand: the ground keeps its grid.
    await page.evaluate(() => {
      const { layers } = window.__app.useDoc.getState().doc
      window.__app.useUI.getState().setActiveLayer(layers[layers.length - 1].id)
    })
    const above = await onAndOff(page, places)
    expect(everyPlaceHasGrid(above.grid), `an upper layer in hand: ${above.grid}`).toBe(true)

    // With the sheets hidden no grid is drawn in 3D.
    await setting(page, { showLayerPlanes: false })
    expect((await onAndOff(page, places)).grid).toEqual(NOTHING)
    await setting(page, { showLayerPlanes: true })

    // The flat view: the whiteboard.
    await page.evaluate(() => window.__app.runCommand('view.2d'))
    const flat = await onAndOff(page, await stagePlaces(page))
    expect(everyPlaceHasGrid(flat.grid), `the flat view: ${flat.grid}`).toBe(true)
    expect(errors).toEqual([])
  })
}
