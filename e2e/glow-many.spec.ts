import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CONNECTOR_HALO } from '../src/look/glow.ts'
import { callsAtRest, connectorBands, framesDrawnAtRest, layGlow, shapeBands } from './glowKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Many halos at once, in the flat view: five hundred shapes in a grid on two layers, each joined to a neighbour,
 * every shape and every connector glowing. A halo costs a frame a known few draw calls and no more, and at rest
 * the stage draws no frame. Counts only: how long a frame takes is no row's to hold.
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

test('five hundred glowing shapes and their connectors cost a frame two draw calls a connector and one a shape, and none at rest', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=tiny&shell=full')
  await viewAtRest(page)
  const { shapes, connectors } = await drawGrid(page)
  expect(connectors).toBe(SHAPES - 1)
  await viewAtRest(page)
  const without = await callsAtRest(page)
  expect(await connectorBands(page)).toEqual([])
  expect(await shapeBands(page)).toEqual([])

  await layGlow(page, 0.8)
  await expect.poll(async () => (await shapeBands(page)).length).toBe(shapes)
  await expect.poll(async () => (await connectorBands(page)).length).toBe(connectors * CONNECTOR_HALO.bands.length)
  await viewAtRest(page)
  expect(await callsAtRest(page)).toBeLessThanOrEqual(without + connectors * CONNECTOR_HALO.bands.length + shapes)
  await expect.poll(() => framesDrawnAtRest(page)).toBe(0)

  await layGlow(page, 0)
  await expect.poll(async () => (await connectorBands(page)).length + (await shapeBands(page)).length).toBe(0)
  await viewAtRest(page)
  expect(await callsAtRest(page)).toBe(without)
  expect(errors).toEqual([])
})
