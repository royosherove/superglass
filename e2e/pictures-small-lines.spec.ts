import { expect, test } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A picture that is smaller than the stage has every line that the stage has. The file itself is read: along the whole
 * way of a plain connector each step finds the colour of the line, flat and in 3D, on the drawing's own ground and on none.
 */

/** The least of a line, in whole pixels, that a column has where the line is there. */
const LINE = 0.15

for (const mode of ['2d', '3d'] as const) {
  for (const background of ['document', 'transparent'] as const) {
    test(`a ${mode === '2d' ? 'flat' : '3D'} picture of 480 by 300 has the whole of a long connector, ${background === 'document' ? 'on its own ground' : 'with no ground'}`, async ({ page }) => {
      await openApp(page, `/?sample=tiny&mode=${mode}&app=basic`)
      await page.evaluate(() => {
        const { useDoc, useUI, runCommand } = window.__app
        const { doc } = useDoc.getState()
        useDoc.getState().removeItems(Object.keys(doc.nodes), Object.keys(doc.edges))
        const layerId = useUI.getState().activeLayerId
        const [left, right] = [-1500, 1500].map((x) => useDoc.getState().addNode({ layerId, kind: 'roundedBox', x, z: 0 }) as string)
        const line = useDoc.getState().addEdge({ source: left, target: right }) as string
        useDoc.getState().updateEdge(line, { style: { color: '#ff0000', dash: 'solid', width: 1 } } as never)
        useUI.getState().select({ nodeIds: [], edgeIds: [] })
        runCommand('view.fit')
      })
      await viewAtRest(page)
      const { steps, bare } = await page.evaluate(async ([ground, LINE]) => {
        const { exportApi } = window.__app
        const { blob } = await exportApi.exportDiagram('png', { width: 480, height: 300, framing: 'fit', background: ground })
        const picture = await createImageBitmap(blob)
        const canvas = new OffscreenCanvas(picture.width, picture.height)
        const ink = canvas.getContext('2d')!
        ink.drawImage(picture, 0, 0)
        const { data } = ink.getImageData(0, 0, canvas.width, canvas.height)
        /** How much of the red of the line a column of the picture has, over all its pixels: a line may lie half on one row and half on the next. */
        const red = Array.from({ length: canvas.width }, (_, x) =>
          Array.from({ length: canvas.height }, (__, y) => {
            const at = (y * canvas.width + x) * 4
            return (Math.max(0, data[at] - Math.max(data[at + 1], data[at + 2])) / 255) * (data[at + 3] / 255)
          }).reduce((all, one) => all + one, 0),
        )
        const first = red.findIndex((share) => share > LINE)
        const last = red.findLastIndex((share) => share > LINE)
        return { steps: last - first, bare: red.slice(first, last + 1).filter((share) => share < LINE).length }
      }, [background, LINE] as const)
      expect(steps).toBeGreaterThan(250)
      expect(bare).toBe(0)
    })
  }
}
