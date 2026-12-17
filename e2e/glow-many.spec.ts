import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CONNECTOR_HALO, HALOS_MOST } from '../src/look/glow.ts'
import { callsAtRest, connectorBands, framesDrawnAtRest, layGlow, shapeBands } from './glowKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Many halos at once, in the flat view: five hundred shapes in a grid on two layers, each joined to a neighbour,
 * every shape and every connector glowing. They wear no more halos between them than the bound allows, by turns
 * in the order of the drawing; a halo costs a frame a known few draw calls and no more, and at rest the stage
 * draws no frame. Counts only: how long a frame takes is no row's to hold.
 */

const SHAPES = 500
const COLUMNS = 25

/** The drawing in hand becomes the grid: copies of its first shape, half on a second layer, each joined to the one on its right and each row to the next. */
const drawGrid = (page: Page): Promise<{ shapes: number; connectors: number }> =>
  page.evaluate(
    ({ shapes, columns }) => {
      const { useDoc, runCommand } = window.__app
      const { doc } = useDoc.getState()
      const first = doc.nodes[Object.keys(doc.nodes)[0]]
      const line = doc.edges[Object.keys(doc.edges)[0]]
      const upper = { ...doc.layers[0], id: 'l_upper', name: 'Upper' }
      const nodes = Object.fromEntries(
        Array.from({ length: shapes }, (_, at) => {
          const id = `n_${at}`
          return [id, { ...first, id, label: `Unit ${at}`, layerId: at < shapes / 2 ? first.layerId : upper.id, position: { x: (at % columns) * 320, z: Math.floor(at / columns) * 260 } }]
        }),
      )
      const edges: Record<string, object> = {}
      const join = (from: number, to: number) => {
        const id = `e_${from}_${to}`
        edges[id] = { ...line, id, label: '', source: { ...line.source, nodeId: `n_${from}` }, target: { ...line.target, nodeId: `n_${to}` } }
      }
      for (let at = 0; at < shapes; at++) {
        if ((at + 1) % columns !== 0 && at + 1 < shapes) join(at, at + 1)
        else if (at + 1 < shapes) join(at + 1 - columns, at + 1)
      }
      useDoc.getState().setDocument({ ...doc, layers: [doc.layers[0], upper], nodes, edges })
      runCommand('view.fit')
      return { shapes, connectors: Object.keys(edges).length }
    },
    { shapes: SHAPES, columns: COLUMNS },
  )

/** Half of the halos that the bound allows are of shapes and half of connectors, where a drawing has more of each. */
const EACH = HALOS_MOST / 2

/** The groups of the things that wear a halo that is drawn, each once, in order. */
const wearers = async (page: Page): Promise<string[]> => {
  const bands = [...(await shapeBands(page)), ...(await connectorBands(page))]
  return [...new Set(bands.filter((band) => band.visible).map((band) => band.of))].sort()
}

test('five hundred glowing shapes and their connectors wear no more halos than the bound, which cost a frame two draw calls a connector and one a shape, and none at rest', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=tiny&shell=full')
  await viewAtRest(page)
  const { shapes, connectors } = await drawGrid(page)
  expect(connectors).toBe(SHAPES - 1)
  expect(shapes).toBeGreaterThan(EACH)
  await viewAtRest(page)
  const without = await callsAtRest(page)
  expect(await connectorBands(page)).toEqual([])
  expect(await shapeBands(page)).toEqual([])

  await layGlow(page, 0.8)
  await expect.poll(async () => (await shapeBands(page)).length).toBe(EACH)
  await expect.poll(async () => (await connectorBands(page)).length).toBe(EACH * CONNECTOR_HALO.bands.length)
  await viewAtRest(page)
  expect((await shapeBands(page)).length).toBe(EACH)
  expect((await connectorBands(page)).length).toBe(EACH * CONNECTOR_HALO.bands.length)
  expect(await callsAtRest(page)).toBeLessThanOrEqual(without + EACH * CONNECTOR_HALO.bands.length + EACH)
  await expect.poll(() => framesDrawnAtRest(page)).toBe(0)

  await layGlow(page, 0)
  await expect.poll(async () => (await connectorBands(page)).length + (await shapeBands(page)).length).toBe(0)
  await viewAtRest(page)
  expect(await callsAtRest(page)).toBe(without)
  expect(errors).toEqual([])
})

test('the same things wear their halo as the view turns in 3D, and a selected thing past the bound takes a place', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=3d&sample=tiny&shell=full')
  await viewAtRest(page)
  await drawGrid(page)
  await layGlow(page, 0.8)
  await expect.poll(async () => (await wearers(page)).length).toBe(HALOS_MOST)
  await viewAtRest(page)
  const first = await wearers(page)
  expect(first).toHaveLength(HALOS_MOST)
  expect(first).toContain('node:n_0')
  expect(first).not.toContain(`node:n_${SHAPES - 1}`)

  for (const way of ['left', 'left', 'up', 'right', 'right', 'right']) {
    await page.evaluate((id) => window.__app.runCommand(id), `view.orbit.${way}`)
    await viewAtRest(page)
    expect(await wearers(page), `after a turn ${way}`).toEqual(first)
  }

  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), `n_${SHAPES - 1}`)
  await expect.poll(() => wearers(page)).toContain(`node:n_${SHAPES - 1}`)
  expect(await wearers(page)).toHaveLength(HALOS_MOST)
  expect(errors).toEqual([])
})
