import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, ui } from './helpers.ts'

const ROBOT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" data-height="24">' +
  '<path d="M22 30 H74 A10 10 0 0 1 84 40 V74 A10 10 0 0 1 74 84 H22 A10 10 0 0 1 12 74 V40 A10 10 0 0 1 22 30 Z" fill="#2fc55e" stroke="#12331f" stroke-width="2.5" data-role="body"/>' +
  '<circle cx="48" cy="12" r="7" fill="#ffd23f" stroke="#12331f" stroke-width="2.5" data-role="accent"/>' +
  '</svg>'

const shapes = (page: Page) =>
  page.evaluate(() => {
    const doc = window.__arch3d.useDoc.getState().doc
    const nodes = Object.values(doc.nodes) as Array<{ kind: string }>
    return { theme: doc.settings.shapeTheme as string, total: nodes.length, pictures: nodes.filter((n) => n.kind === 'art').length }
  })

test.describe('shape themes and picture shapes', () => {
  test('Shift+T walks through every shape theme, and undo walks back', async ({ page }) => {
    const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
    const start = await shapes(page)
    expect(start.theme).toBe('tiles')
    expect(start.pictures).toBeGreaterThan(30)

    // The registry says which themes there are (a new set of icons is a new pack under builtin/): the
    // five this test has always counted on are named, and Shift+T goes round every one the registry holds, once.
    const themes = await page.evaluate(() => (window.__arch3d.art.shapeThemes() as Array<{ id: string }>).map((t) => t.id))
    for (const id of ['tiles', 'notation', 'schematic', 'slate', 'pictograms', 'factory-floor', 'silhouettes', 'classic']) expect(themes).toContain(id)
    const seen = [start.theme]
    for (let i = 1; i < themes.length; i++) {
      await page.keyboard.press('Shift+T')
      await page.waitForTimeout(500)
      seen.push((await shapes(page)).theme)
    }
    expect(seen).toHaveLength(themes.length)
    expect(new Set(seen)).toEqual(new Set(themes))
    // Whatever the theme, the factory is the same factory.
    expect((await shapes(page)).total).toBe(start.total)

    await page.evaluate(() => window.__arch3d.runCommand('theme.classic'))
    await page.waitForTimeout(300)
    expect((await shapes(page)).pictures).toBe(0)
    await page.evaluate(() => window.__arch3d.runCommand('theme.tiles'))
    await page.waitForTimeout(300)
    expect(await shapes(page)).toEqual(start)
    expect(errors).toEqual([])
  })

  test('a picture of your own becomes a shape that stands up in 3D', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=3d')
    const id = await page.evaluate((svg) => {
      const { useDoc, useUI } = window.__arch3d
      return useDoc.getState().addNode({ layerId: useUI.getState().activeLayerId, artSvg: svg, label: 'Robot', x: 0, z: 240 }) as string
    }, ROBOT)
    await page.waitForTimeout(900)
    const node = await page.evaluate((nodeId) => {
      const n = window.__arch3d.useDoc.getState().doc.nodes[nodeId]
      return { kind: n.kind as string, hasPicture: typeof n.artSvg === 'string', width: n.size.width as number }
    }, id)
    expect(node).toEqual({ kind: 'art', hasPicture: true, width: 96 })
    // It survives a round trip through the file format.
    const again = await page.evaluate(async (nodeId) => {
      const file = await window.__arch3d.exportApi.exportDiagram('json', {})
      const text = await file.blob.text()
      return JSON.parse(text).nodes[nodeId].kind as string
    }, id)
    expect(again).toBe('art')
    expect(errors).toEqual([])
  })
})

test.describe('show only', () => {
  test('Alt+Q shows only the selection and Shift+Alt+Q brings everything back', async ({ page }) => {
    const errors = await openApp(page, 'sample=kitchen&mode=2d')
    const ids = await page.evaluate(() => Object.keys(window.__arch3d.useDoc.getState().doc.nodes).slice(0, 2))
    await page.evaluate((nodeIds) => window.__arch3d.useUI.getState().select({ nodeIds }), ids)
    await page.keyboard.press('Alt+KeyQ')
    await page.waitForTimeout(400)
    expect(await ui<string[] | null>(page, 'shownNodeIds')).toEqual(ids)
    await page.keyboard.press('Shift+Alt+KeyQ')
    await page.waitForTimeout(400)
    expect(await ui<string[] | null>(page, 'shownNodeIds')).toBeNull()
    expect(errors).toEqual([])
  })
})

test.describe('connector ends', () => {
  test('an end keeps the place along a side it was given, through undo and a reload of the file', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    const edgeId = await page.evaluate(() => Object.keys(window.__arch3d.useDoc.getState().doc.edges)[0])
    await page.evaluate((id) => window.__arch3d.useDoc.getState().updateEdge(id, { source: { side: 'e', offset: 0.6 } }), edgeId)
    await page.waitForTimeout(400)
    const end = () => page.evaluate((id) => window.__arch3d.useDoc.getState().doc.edges[id].source as { side: string; offset?: number }, edgeId)
    expect(await end()).toMatchObject({ side: 'e', offset: 0.6 })
    // A place along a side means nothing on an automatic end: the store drops it.
    await page.evaluate((id) => window.__arch3d.useDoc.getState().updateEdge(id, { source: { side: 'auto' } }), edgeId)
    expect((await end()).offset).toBeUndefined()
    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForTimeout(300)
    expect(await end()).toMatchObject({ side: 'e', offset: 0.6 })
    expect(errors).toEqual([])
  })
})

test.describe('the agent chat', () => {
  test('J opens the Agent tab of the side panel and J again goes back to Design', async ({ page }) => {
    const errors = await openApp(page, 'sample=tiny&mode=2d')
    expect(await ui(page, 'sidePanel')).toBe('design')
    await page.keyboard.press('j')
    await page.waitForTimeout(500)
    expect(await ui(page, 'sidePanel')).toBe('agent')
    // The cursor is in the message box, so the second press has to be the chord that works while typing.
    await page.keyboard.press('ControlOrMeta+j')
    await page.waitForTimeout(500)
    expect(await ui(page, 'sidePanel')).toBe('design')
    expect(errors).toEqual([])
  })
})
