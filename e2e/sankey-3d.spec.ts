import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled, viewAtRest } from './helpers.ts'

/**
 * A Sankey that steps down. The case lays the budget (eight amounts, nine bars in three columns) into the store
 * of the page with the helpers of the unit rows, as ./sankey-drawn.spec.ts does, each column so much lower than
 * the one before it.
 * Held, tilted: its bands are a mesh for each gap between two columns, each standing in the middle of its gap;
 * the card paints the far gap before the near one, from the usual camera and from the other side; and nothing is
 * written while the camera moves. Held, flat: from straight above the stage is the stage of the same Sankey
 * laid flat: no pixel is another colour.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const HELPERS = ['/src/geometry/testing/sankeys.ts', '/src/model/testing/sankeys.ts', '/src/model/sankey.ts']

/** Lays the budget, each column `fall` lower than the one before it, and fits the view to it. */
async function layBudget(page: Page, fall: number): Promise<void> {
  await page.evaluate(
    async ({ paths, fall }) => {
      const [{ settledInto }, { budget, sankeyRecord }, { withSankey }] = await Promise.all(paths.map((path) => import(path)))
      const { useDoc, bridge } = window.__app
      useDoc.getState().setDocument(settledInto(withSankey(budget(), { ...sankeyRecord(), fall })))
      bridge.camera?.fit('all', { animate: false })
    },
    { paths: HELPERS, fall },
  )
  await viewAtRest(page)
  await settled(page)
}

interface GapSeen {
  name: string
  bands: number
  written: number
  /** Where the mesh stands, and the middle of the sphere that the card measures, counted from there. */
  at: number[]
  middle: number[]
  /** How far the mesh is from the camera, as the card counts it: more is farther. */
  away: number
  handed: number[]
}

/** The meshes of the bands of `sk1` as they stand, and their names in the order in which the card painted them in one frame. */
const gapsSeen = (page: Page) =>
  page.evaluate(async () => {
    const { scene, camera, invalidate } = window.__app.bridge.store!.getState()
    const meshes = (scene.getObjectByName('sankeys')?.children ?? []).filter((child: { name: string }) => child.name.startsWith('sankey-bands:'))
    const painted: string[] = []
    for (const mesh of meshes) mesh.onBeforeRender = () => painted.push(mesh.name)
    invalidate()
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    for (const mesh of meshes) mesh.onBeforeRender = () => {}
    const gaps: GapSeen[] = meshes.map((mesh: any) => ({
      name: mesh.name,
      bands: mesh.userData.bands,
      written: mesh.userData.written,
      at: mesh.position.toArray(),
      middle: mesh.geometry.boundingSphere.center.toArray(),
      away: mesh.position.clone().project(camera).z,
      handed: [mesh.geometry.attributes.position.version, mesh.geometry.attributes.color.version, mesh.geometry.index.version],
    }))
    return { gaps, painted: painted.slice(-meshes.length) }
  })

/** The names of the gaps, the farthest from the camera first. */
const farFirst = (gaps: readonly GapSeen[]): string[] => [...gaps].sort((a, b) => b.away - a.away).map((gap) => gap.name)

test('a Sankey that steps down is a mesh a gap, the far gap painted before the near one from both sides, and a moving camera writes nothing', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  await layBudget(page, 40)
  const usual = await gapsSeen(page)
  expect(usual.gaps.map((gap) => [gap.name, gap.bands])).toEqual([
    ['sankey-bands:sk1', 2],
    ['sankey-bands:sk1:1', 6],
  ])
  for (const gap of usual.gaps) expect(gap.middle).toEqual([0, 0, 0])
  // The first gap is the higher one, and stands toward the first column.
  expect(usual.gaps[0].at[0]).toBeLessThan(usual.gaps[1].at[0])
  expect(usual.gaps[0].at[1]).toBeGreaterThan(usual.gaps[1].at[1])
  expect(usual.painted).toEqual(farFirst(usual.gaps))

  await page.evaluate(() => window.__app.bridge.camera?.orbitBy(180, 0, { animate: false }))
  await viewAtRest(page)
  await settled(page)
  const turned = await gapsSeen(page)
  expect(turned.painted).toEqual(farFirst(turned.gaps))
  expect(turned.painted).toEqual([...usual.painted].reverse())
  expect(turned.gaps.map((gap) => [gap.written, gap.handed])).toEqual(usual.gaps.map((gap) => [gap.written, gap.handed]))
})

/** The largest step by which a channel of a pixel differs between two pictures of one size. */
const largestStep = (page: Page, one: Buffer, other: Buffer): Promise<number> =>
  page.evaluate(
    async (pictures) => {
      const [a, b] = await Promise.all(
        pictures.map(async (png) => {
          const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
          const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!
          canvas.drawImage(picture, 0, 0)
          return canvas.getImageData(0, 0, picture.width, picture.height).data
        }),
      )
      return a.length === b.length ? a.reduce((most, value, at) => Math.max(most, Math.abs(value - b[at])), 0) : 255
    },
    [one.toString('base64'), other.toString('base64')],
  )

test('from straight above a Sankey that steps down is the Sankey laid flat: no pixel of the stage is another colour', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const stage = page.locator('canvas').first()
  await layBudget(page, 0)
  const flat = await stage.screenshot()
  await layBudget(page, 40)
  expect((await gapsSeen(page)).gaps).toHaveLength(2)
  // A band that lay one pixel elsewhere would turn its edge by tens of steps; the card rounds a few pixels by one.
  expect(await largestStep(page, flat, await stage.screenshot())).toBeLessThanOrEqual(2)
})
