import { expect, test } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A single picture has every name at its full strength. The stage of a large drawing draws by its own clock while the
 * capture begins: here it does so for certain, and the picture is the one of a stage that stood still.
 */
test('a flat picture of a drawing whose stage still draws as it is taken is the picture of one that stands still', async ({ page }) => {
  await openApp(page, '/?sample=agent-platform-2027&mode=2d&app=basic')
  await viewAtRest(page)
  const { drawn, high, differs } = await page.evaluate(async () => {
    const { bridge, exportApi, useUI } = window.__app
    const pixels = async (): Promise<Uint8ClampedArray> => {
      const { blob } = await exportApi.exportDiagram('png', { scale: 1 })
      const picture = await createImageBitmap(blob)
      const ink = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!
      ink.drawImage(picture, 0, 0)
      return ink.getImageData(0, 0, picture.width, picture.height).data
    }
    // The first picture brings what the page had not loaded yet.
    await pixels()
    const still = await pixels()
    let drawn = 0
    const stop = useUI.subscribe(({ exporting }: { exporting: boolean }) => {
      if (!exporting || drawn > 0) return
      drawn++
      // A drawing of the stage's own, a third of a second after the one before, once the capture has begun.
      queueMicrotask(() => bridge.root!.advance(bridge.root!.clock.elapsedTime + 0.3))
    })
    const busy = await pixels()
    stop()
    return { drawn, high: still.some((value, at) => at % 4 < 3 && value > 240), differs: busy.reduce((count, value, at) => count + Number(Math.abs(value - still[at]) > 40), 0) }
  })
  expect(drawn).toBe(1)
  expect(high).toBe(true)
  expect(differs).toBe(0)
})
