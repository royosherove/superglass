import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, edgeCount, lastNodeIds, nodeCount, nodePosition, openApp, stageCentre, ui } from './helpers.ts'

/**
 * Where the middle of a shape is on the page right now. The view eases to keep new shapes in frame as they
 * arrive, so a shape does not stay under the point where it was dropped.
 */
const centreOf = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId]
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

test.describe('drawing a diagram with keyboard and mouse', () => {
  test('drop shapes, move one, undo, connect, rename, add a connected shape', { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page)
    const c = await stageCentre(page)
    const a = { x: c.x - 250, y: c.y - 200 }
    const b = { x: c.x + 100, y: c.y - 200 }
    const before = await nodeCount(page)

    // R arms the rounded box; a click drops it, open for typing: the name typed next goes into the shape
    // (and runs no single-key shortcut), and Enter finishes it
    await page.keyboard.press('r')
    expect(await ui(page, 'tool')).toBe('place')
    await page.mouse.click(a.x, a.y)
    await page.waitForTimeout(250)
    expect(await ui(page, 'editing')).not.toBeNull()
    await page.keyboard.type('Load balancer')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    expect(await ui(page, 'editing')).toBeNull()
    await page.keyboard.press('d')
    await page.mouse.click(b.x, b.y)
    await page.waitForTimeout(250)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    expect(await nodeCount(page)).toBe(before + 2)
    expect(await ui(page, 'tool')).toBe('select')

    // dragging moves the shape, and one undo puts it back
    const [first, second] = await lastNodeIds(page, 2)
    expect(await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].label, first)).toBe('Load balancer')
    // The view has settled by now: from here on the two shapes are found where they are on the page.
    await page.waitForTimeout(700)
    const start = await nodePosition(page, first)
    const grab = await centreOf(page, first)
    await drag(page, grab, { x: grab.x + 50, y: grab.y + 80 })
    const moved = await nodePosition(page, first)
    expect(Math.hypot(moved.x - start.x, moved.z - start.z)).toBeGreaterThan(20)
    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForTimeout(150)
    const undone = await nodePosition(page, first)
    expect(Math.hypot(undone.x - start.x, undone.z - start.z)).toBeLessThan(0.01)

    // the Connect tool: drag from one shape to the other
    const edges = await edgeCount(page)
    await page.keyboard.press('c')
    await drag(page, await centreOf(page, first), await centreOf(page, second))
    expect(await edgeCount(page)).toBe(edges + 1)
    await page.keyboard.press('Escape')
    await page.keyboard.press('v')

    // a click, Shift+Enter, type, Enter renames (a double click opens the shape's options)
    const onFirst = await centreOf(page, first)
    await page.mouse.click(onFirst.x, onFirst.y)
    await page.keyboard.press('Shift+Enter')
    await page.waitForTimeout(300)
    expect(await ui(page, 'editing')).not.toBeNull()
    await page.keyboard.type('Checkout API')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    expect(await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].label, first)).toBe('Checkout API')

    // Mod+Right adds a connected shape next to the selection
    await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id] }), first)
    const n = await nodeCount(page)
    const e = await edgeCount(page)
    await page.keyboard.press('ControlOrMeta+ArrowRight')
    await page.waitForTimeout(250)
    expect(await nodeCount(page)).toBe(n + 1)
    expect(await edgeCount(page)).toBe(e + 1)

    expect(errors).toEqual([])
  })
})
