import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/*
 * In the 3D view a name that the next shape hides where it lies stands beside its own shape instead, and is read.
 *
 * A web shop has lines to two services in a column, as a plain layout puts them. From the usual view "Orders" lies
 * behind the body of "Returns". Each name is read from the page's own record (the plates of the group `shape-names`,
 * src/scene/names/ShapeNames.tsx); a name with no plate is the drawing's own, lying under its shape.
 */

test.use({ viewport: { width: 1800, height: 1200 } })

type Box = { x: number; y: number; width: number; height: number }
interface Plate {
  label: string
  place: string
  shown: number
  box: Box
}

const plates = (page: Page): Promise<Plate[]> =>
  page.evaluate(() => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>
    return (group?.children ?? [])
      .filter((plate: { name: string; visible: boolean; userData: Record<string, unknown> }) => plate.name.startsWith('name:') && plate.visible && Number(plate.userData.shown) > 0)
      .map(({ name, userData }: { name: string; userData: Record<string, unknown> }) => ({ label: nodes[name.slice(5)].label, place: userData.place, shown: userData.shown, box: userData.box })) as Plate[]
  })

/** How each shape is seen, by its label. */
const shapes = (page: Page): Promise<Record<string, Box>> =>
  page.evaluate(() => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>
    return Object.fromEntries((group?.userData.shapes as Array<{ id: string; box: Box }>).map(({ id, box }) => [nodes[id].label, box]))
  })

async function fan(page: Page, query: string): Promise<void> {
  await openApp(page, `sample=tiny&theme=dark${query}`)
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  await page.evaluate(() => {
    const { useDoc, useUI, runCommand } = window.__app
    const layer = useDoc.getState().doc.layers[0].id
    const put = (concept: string, label: string, x: number, z: number) => useDoc.getState().addNode({ concept, layerId: layer, x, z, label })
    put('client', 'Web shop', 120, 0)
    put('service', 'Orders', 340, -80)
    put('service', 'Returns', 340, 80)
    useUI.getState().clearSelection()
    runCommand('view.fit')
  })
  await viewAtRest(page)
}

const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

for (const { where, shell } of [
  { where: 'the classic interface', shell: '' },
  { where: 'the simple interface', shell: '&shell=lean' },
]) {
  test(`${where}: a name that the next shape hides stands whole over its own shape, and the names that are seen stay as they are drawn`, async ({ page }) => {
    await fan(page, `&mode=3d${shell}`)
    await expect.poll(async () => (await plates(page)).map(({ label, place, shown }) => [label, place, shown])).toEqual([['Orders', 'over', 1]])
    const [{ box }] = await plates(page)
    const seen = await shapes(page)
    expect(meet(box, seen.Returns)).toBe(false)
    // Over the middle of its shape, and close to it.
    expect(Math.abs(box.x + box.width / 2 - (seen.Orders.x + seen.Orders.width / 2))).toBeLessThan(2)
    expect(seen.Orders.y - (box.y + box.height)).toBeLessThan(8)
  })
}

test('the flat view hides no name and draws no plate for one', async ({ page }) => {
  await fan(page, '&mode=2d')
  await page.waitForTimeout(600)
  expect(await plates(page)).toEqual([])
})

test('while the view turns the name keeps its place until the shape before it is out of the way, and goes once', async ({ page }) => {
  await fan(page, '&mode=3d')
  await expect.poll(async () => (await plates(page)).length).toBe(1)
  await page.evaluate(() => {
    const kept: string[] = []
    ;(window as unknown as { turned: string[] }).turned = kept
    const look = () => {
      const plate = window.__app.bridge.root!.scene.getObjectByName('shape-names')!.children.find((one: { name: string; visible: boolean; userData: { shown?: number } }) => one.name.startsWith('name:') && one.visible && (one.userData.shown ?? 0) > 0)
      const now = plate ? String(plate.userData.place) : 'none'
      if (kept.at(-1) !== now) kept.push(now)
      requestAnimationFrame(look)
    }
    look()
  })
  const stage = await page.evaluate(() => {
    const { x, y, width, height } = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { x: x + width * 0.4, y: y + height * 0.8 }
  })
  await page.mouse.move(stage.x, stage.y)
  await page.mouse.down({ button: 'right' })
  for (let step = 1; step <= 24; step++) {
    await page.mouse.move(stage.x + step * 14, stage.y)
    await page.waitForTimeout(40)
  }
  await page.mouse.up({ button: 'right' })
  await viewAtRest(page)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as unknown as { turned: string[] }).turned)).toEqual(['over', 'none'])
})

test('from the far side of the drawing each name that its own shape hides stands over that shape', async ({ page }) => {
  await fan(page, '&mode=3d')
  await page.evaluate(() => {
    const { camera } = window.__app.bridge
    const pose = camera.getPose()
    // Turned half round the middle of what it looks at.
    return camera.setPose({ ...pose, position: [2 * pose.target[0] - pose.position[0], pose.position[1], 2 * pose.target[2] - pose.position[2]] }, { animate: false })
  })
  await viewAtRest(page)
  await expect.poll(async () => (await plates(page)).map(({ label, place, shown }) => [label, place, shown]).sort()).toEqual([['Orders', 'over', 1], ['Returns', 'over', 1], ['Web shop', 'over', 1]])
})
