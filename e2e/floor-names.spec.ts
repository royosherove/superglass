import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Two layers that share a storey, with sheets that lie apart: in the 3D view each name stands at its own sheet,
 * and in the Layers panel a bracket joins their two rows and no other. A person opens "Layered system" (bottom to
 * top Data, Services and Experience) in a window of 1280 x 720; the drawing then says that Experience stands beside
 * Services, far to the east of it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** How far east of where it stood every shape of Experience is laid. */
const EAST = 2400

type Box = [left: number, top: number, right: number, bottom: number]

/** Lays Experience beside Services, away to the east, and fits the view. */
async function sideBySide(page: Page): Promise<void> {
  await page.evaluate((east) => {
    const { useDoc, runCommand } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    const wing = doc.layers[2]
    wing.beside = true
    for (const node of Object.values(doc.nodes) as { layerId: string; position: { x: number } }[]) if (node.layerId === wing.id) node.position.x += east
    useDoc.getState().setDocument(doc)
    runCommand('view.fit')
  }, EAST)
  await viewAtRest(page)
}

/** By the layer's name: the box of its name on the page as the stage draws it, and the middle of its shapes there. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { scene, camera, gl } = bridge.root
    const canvas = gl.domElement.getBoundingClientRect()
    const { doc } = useDoc.getState()
    const found: Record<string, { name: number[]; shapes: number[] }> = {}
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const onPage = (x: number, y: number, z: number, local: boolean) => {
        const p = o.position.clone().set(x, y, z)
        if (local) p.applyMatrix4(o.matrixWorld)
        p.project(camera)
        return [canvas.left + ((p.x + 1) / 2) * canvas.width, canvas.top + ((1 - p.y) / 2) * canvas.height]
      }
      const { width, height, layerId } = o.userData
      const corners = [onPage(0, 0, 0, true), onPage(width, 0, 0, true), onPage(0, height, 0, true), onPage(width, height, 0, true)]
      const across = corners.map((corner) => corner[0])
      const down = corners.map((corner) => corner[1])
      // The plane of the layer is where the tab hangs: its own height in the drawing's space.
      const plane = o.position.clone().set(0, height, 0).applyMatrix4(o.matrixWorld).y
      const on = (Object.values(doc.nodes) as { layerId: string; position: { x: number; z: number } }[]).filter((node) => node.layerId === layerId)
      const middle = (of: (node: { position: { x: number; z: number } }) => number) => on.reduce((sum, node) => sum + of(node), 0) / on.length
      const layer = doc.layers.find((one: { id: string }) => one.id === layerId)
      found[layer.name] = {
        name: [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)],
        shapes: onPage(
          middle((node) => node.position.x),
          plane,
          middle((node) => node.position.z),
          false,
        ),
      }
    })
    return found
  }) as Promise<Record<string, { name: Box; shapes: [number, number] }>>

const middleOf = ([left, top, right, bottom]: Box): [number, number] => [(left + right) / 2, (top + bottom) / 2]
const apart = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1])

test('each name of two layers on one storey stands at its own sheet, and the two names do not meet', async ({ page }) => {
  await openApp(page, 'sample=layered-system&mode=3d')
  await sideBySide(page)
  await expect.poll(async () => Object.keys(await onStage(page)).sort()).toEqual(['Data', 'Experience', 'Services'])
  await viewAtRest(page)
  const { Services: west, Experience: east } = await onStage(page)

  // Each name is nearer the shapes of its own layer than those of its mate: neither hangs in a column at the other.
  expect(apart(middleOf(west.name), west.shapes)).toBeLessThan(apart(middleOf(west.name), east.shapes))
  expect(apart(middleOf(east.name), east.shapes)).toBeLessThan(apart(middleOf(east.name), west.shapes))
  // The two plates stand apart on the page: by more than a plate is wide.
  const between = Math.max(east.name[0] - west.name[2], west.name[0] - east.name[2], east.name[1] - west.name[3], west.name[1] - east.name[3])
  expect(between).toBeGreaterThan(0)
  expect(Math.abs(middleOf(east.name)[0] - middleOf(west.name)[0])).toBeGreaterThan(Math.max(west.name[2] - west.name[0], east.name[2] - east.name[0]))
})

test('a bracket joins the two rows of the storey in the Layers panel, and no other row bears one', async ({ page }) => {
  await openApp(page, 'sample=layered-system&mode=3d')
  await sideBySide(page)
  const rows = page.locator('.layers__list [data-layer-row]')
  await expect(rows).toHaveCount(3)
  const parts = await rows.evaluateAll((all) =>
    all.map((row) => {
      const part = row.querySelector<HTMLElement>('.layers__floor')
      const box = part?.getBoundingClientRect()
      return { name: row.querySelector('.layers__name')?.textContent ?? '', part: part?.dataset.floor ?? null, top: box?.top ?? 0, bottom: box?.bottom ?? 0, left: box?.left ?? 0, row: row.getBoundingClientRect().left, hidden: part?.getAttribute('aria-hidden') ?? null, line: part ? getComputedStyle(part).borderLeftWidth : null }
    }),
  )
  expect(parts.map(({ name, part }) => [name, part])).toEqual([
    ['Experience', 'first'],
    ['Services', 'last'],
    ['Data', null],
  ])
  const [first, last] = parts
  // One stroke from the upper row down to the lower: the part of the first row ends where that of the last begins, or under it, at one place across.
  expect(first.bottom).toBeGreaterThanOrEqual(last.top)
  expect(first.top).toBeLessThan(last.top)
  expect(first.left).toBe(last.left)
  expect([first.line, last.line, first.hidden, last.hidden]).toEqual(['1px', '1px', 'true', 'true'])
  // The bracket takes no room: it stands at the left of its row.
  expect(first.left - first.row).toBeLessThanOrEqual(1)
  expect(await rows.nth(0).getAttribute('aria-label')).toContain('on the same floor as Services')
  expect(await rows.nth(1).getAttribute('aria-label')).not.toContain('on the same floor')

  // With Experience in hand the line of its slider stands between the two rows: the stroke runs on through it.
  await rows.nth(0).locator('.layers__name').click()
  await expect(rows.nth(0)).toHaveClass(/is-active/)
  await expect(page.locator('.layers__list [data-layer-row] + .layers__sheet').first()).toBeVisible()
  const reach = await rows.evaluateAll((all) => all.slice(0, 2).map((row) => row.querySelector('.layers__floor')!.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })))
  expect(reach[1].top - reach[0].bottom).toBeLessThanOrEqual(0)
  expect(reach[1].top - reach[0].top).toBeGreaterThan(40)
})
