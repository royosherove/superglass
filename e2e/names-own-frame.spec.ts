import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/*
 * The names of a picture that is fitted to the whole drawing are laid out in the frame of that picture, wherever
 * the view stood when it was asked for: a shape that the view did not show has its name in the picture as every
 * other has.
 *
 * A row of shapes, whose names lie under them too small to be read. The view stands off the row, or in on a
 * part of it, and what the picture shows is read from the plates that are drawn in its last drawing.
 */

test.use({ viewport: { width: 1200, height: 750 } })

const NAMES = ['Archive', 'Events', 'Ledger', 'Notices', 'Orders', 'Stock']

async function row(page: Page): Promise<void> {
  await openApp(page, 'sample=tiny&theme=dark&mode=3d')
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  await page.evaluate((names) => {
    const { useDoc, useUI, runCommand } = window.__app
    const layer = useDoc.getState().doc.layers[0].id
    names.forEach((label, at) => useDoc.getState().addNode({ concept: 'service', layerId: layer, x: at * 420, z: 0, label }))
    useUI.getState().clearSelection()
    runCommand('view.fit')
  }, NAMES)
  await viewAtRest(page)
}

/** The names on plates in the drawing that a fitted picture is read from. */
const inPicture = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const { bridge, exportApi, useDoc, useUI } = window.__app
    const { gl, scene } = bridge.root!
    const nodes = useDoc.getState().doc.nodes as Record<string, { label: string }>
    const drawn = gl.render
    let names: string[] = []
    gl.render = (...args: Parameters<typeof drawn>) => {
      drawn.apply(gl, args)
      if (args[0] !== scene || !useUI.getState().exporting) return
      const plates = (scene.getObjectByName('shape-names')?.children ?? []) as Array<{ name: string; visible: boolean; userData: { shown?: number } }>
      names = plates.filter((plate) => plate.name.startsWith('name:') && plate.visible && Number(plate.userData.shown) > 0).map((plate) => nodes[plate.name.slice(5)].label)
    }
    try {
      await exportApi.exportDiagram('png', { framing: 'fit', width: 1200, height: 750 })
    } finally {
      gl.render = drawn
    }
    return names.sort()
  })

const stand = (page: Page, across: number, near: number): Promise<void> =>
  page.evaluate(
    async ({ across, near }) => {
      const { camera } = window.__app.bridge
      const { position, target } = camera!.getPose()
      const at = (from: number[]) => from.map((own, axis) => target[axis] + (own - target[axis]) * near + (axis === 0 ? across : 0)) as [number, number, number]
      await camera!.setPose({ ...camera!.getPose(), position: at(position), target: at(target) }, { animate: false })
    },
    { across, near },
  )

test('a fitted picture names the shapes that stood beside the view', async ({ page }) => {
  await row(page)
  const whole = await inPicture(page)
  expect(whole).toEqual(NAMES)
  for (const { across, near } of [{ across: 2_000, near: 1 }, { across: 9_000, near: 1 }, { across: -900, near: 0.4 }]) {
    await stand(page, across, near)
    await viewAtRest(page)
    expect(await inPicture(page)).toEqual(whole)
    await stand(page, -across, 1 / near)
    await viewAtRest(page)
  }
})

test('the names of the view stand as they did once the picture is taken', async ({ page }) => {
  await row(page)
  const standing = (): Promise<string> =>
    page.evaluate(() => {
      const plates = window.__app.bridge.root!.scene.getObjectByName('shape-names')!.children as Array<{ name: string; visible: boolean; userData: { place?: string; box?: unknown } }>
      return JSON.stringify(plates.filter((plate) => plate.name.startsWith('name:') && plate.visible).map(({ name, userData }) => [name, userData.place, userData.box]))
    })
  await stand(page, 700, 0.8)
  await viewAtRest(page)
  const before = await standing()
  await inPicture(page)
  await expect.poll(standing).toBe(before)
})
