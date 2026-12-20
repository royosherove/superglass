import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Two connectors join the same two shapes, one each way, and each says a few words. The words stand apart on
 * the stage, flat and in 3D, so that both read. A text that is put somewhere along its line stays there and the
 * other stands at the middle of its own line again. Nothing is written into the drawing for it.
 */

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

interface Line {
  id: string
  labelAlong?: number
}

/** A made-up drawing: two shapes one above the other, a connector down and a connector up, each with words. */
const drawPair = (page: Page) =>
  page.evaluate(() => {
    window.__app.useDoc.getState().newDocument('Pair')
    const store = window.__app.useDoc.getState()
    const layerId = store.doc.layers[0].id
    store.addNode({ id: 'idle', layerId, kind: 'box', label: 'Idle', x: 0, z: 0 })
    store.addNode({ id: 'busy', layerId, kind: 'box', label: 'Busy', x: 0, z: 240 })
    store.addEdge({ id: 'down', source: 'idle', target: 'busy', label: 'work comes' })
    store.addEdge({ id: 'up', source: 'busy', target: 'idle', label: 'all done' })
    window.__app.runCommand('view.fit')
  })

const lines = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.edges) as Line[])

/** Where the words of the two connectors stand on the page, once the view rests and both texts are laid out. */
async function wordsOnPage(page: Page): Promise<Record<'down' | 'up', Box>> {
  await viewAtRest(page)
  const boxes = await page.waitForFunction(() => {
    const root = window.__app.bridge.root!
    const camera = root.camera
    camera.updateMatrixWorld()
    const stage = root.gl.domElement.getBoundingClientRect()
    const found: Record<string, { left: number; right: number; top: number; bottom: number }> = {}
    for (const id of ['down', 'up']) {
      root.scene.getObjectByName(`edge:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; textRenderInfo?: { blockBounds: number[] } | null }
        if (typeof words.text !== 'string' || words.text === '' || !words.textRenderInfo) return
        const [left, bottom, right, top] = words.textRenderInfo.blockBounds
        words.updateWorldMatrix(true, false)
        const corners = [left, right].flatMap((x) =>
          [bottom, top].map((y) => {
            const seen = camera.position.clone().set(x, y, 0).applyMatrix4(words.matrixWorld).project(camera)
            return { x: stage.left + ((seen.x + 1) / 2) * stage.width, y: stage.top + ((1 - seen.y) / 2) * stage.height }
          }),
        )
        const across = corners.map((corner) => corner.x)
        const down = corners.map((corner) => corner.y)
        found[id] = { left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) }
      })
    }
    return found.down && found.up ? found : null
  })
  return (await boxes.jsonValue()) as Record<'down' | 'up', Box>
}

const liesOver = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

const middle = (box: Box): number => (box.top + box.bottom) / 2

for (const mode of ['2d', '3d'] as const) {
  test(`the words of two connectors between the same two shapes stand apart in the ${mode} view`, async ({ page }) => {
    await openApp(page, `sample=tiny&mode=${mode}`)
    await drawPair(page)
    const words = await wordsOnPage(page)
    expect(words.down.right - words.down.left).toBeGreaterThan(20)
    expect(liesOver(words.down, words.up)).toBe(false)
    // The connector that comes first in the drawing has its words nearer the upper shape.
    expect(middle(words.down)).toBeLessThan(middle(words.up))
    // The places are worked out as the stage draws: the drawing holds none.
    expect((await lines(page)).map((line) => line.labelAlong)).toEqual([undefined, undefined])
  })
}

test('a text that is put somewhere along its line stays there, and the other stands at the middle of its line again', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  await drawPair(page)
  const apart = await wordsOnPage(page)
  // What a drag of the text writes: a share of the way along its line.
  await page.evaluate(() =>
    window.__app.useDoc.getState().apply((draft: { edges: Record<string, Line> }) => {
      draft.edges.down.labelAlong = 0.15
    }),
  )
  const placed = await wordsOnPage(page)
  expect(middle(placed.down)).toBeLessThan(middle(apart.down))
  // The other text went down its line to make room; alone it stands at the middle, halfway between where the two stood.
  expect(middle(placed.up)).toBeLessThan(middle(apart.up))
  expect(Math.abs(middle(placed.up) - (middle(apart.down) + middle(apart.up)) / 2)).toBeLessThan(2)
  expect(liesOver(placed.down, placed.up)).toBe(false)
  expect((await lines(page)).map((line) => line.labelAlong)).toEqual([0.15, undefined])
})
