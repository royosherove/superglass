import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest, settled, viewAtRest } from './helpers.ts'
import { HELPERS } from './sankeyLayKit.ts'

/**
 * A Sankey that steps down. The case lays the budget (eight amounts, nine bars in three columns) into the store
 * of the page with the helpers of the unit rows, as ./sankey-drawn.spec.ts does, each column so much lower than
 * the one before it.
 * Held, tilted: its bands are a mesh for each gap between two columns, each standing in the middle of its gap;
 * the card paints the far gap before the near one, from the usual camera and from the other side; and nothing is
 * written while the camera moves. Held, flat: from straight above the stage is the stage of the same Sankey
 * laid flat: no edge lies a pixel elsewhere. Held, with a bar by hand: its band ends at the face of that bar, as
 * high as a band hangs there.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** How far a bar stands by hand from where the layout lays it. */
type ByHand = Record<string, { x: number; z: number }>

/** Lays the budget, each column `fall` lower than the one before it, these bars by hand, and fits the view to it. */
async function layBudget(page: Page, fall: number, hand: ByHand = {}): Promise<void> {
  await page.evaluate(
    async ({ paths, fall, hand }) => {
      const [{ settledInto }, { budget, sankeyRecord }, { withSankey }] = await Promise.all(paths.map((path) => import(path)))
      const { useDoc, bridge } = window.__app
      let doc = settledInto(withSankey(budget(), { ...sankeyRecord(), fall }))
      if (Object.keys(hand).length > 0) {
        // A bar by hand stands that far from where it lay, and the record says so.
        for (const [bar, by] of Object.entries(hand)) doc.nodes[bar].position = { x: doc.nodes[bar].position.x + by.x, z: doc.nodes[bar].position.z + by.z }
        doc = settledInto(withSankey(doc, { ...sankeyRecord(), fall, hand }))
      }
      useDoc.getState().setDocument(doc)
      bridge.camera?.fit('all', { animate: false })
    },
    { paths: HELPERS, fall, hand },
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

/** How many pixels of two pictures of one size differ in a channel by more than so many steps: every pixel where the sizes differ. */
const pixelsApart = (page: Page, one: Buffer, other: Buffer, steps: number): Promise<number> =>
  page.evaluate(
    async ({ pictures, steps }) => {
      const [a, b] = await Promise.all(
        pictures.map(async (png) => {
          const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
          const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!
          canvas.drawImage(picture, 0, 0)
          return canvas.getImageData(0, 0, picture.width, picture.height).data
        }),
      )
      if (a.length !== b.length) return Math.max(a.length, b.length) / 4
      let apart = 0
      for (let pixel = 0; pixel < a.length; pixel += 4) if ([0, 1, 2, 3].some((channel) => Math.abs(a[pixel + channel] - b[pixel + channel]) > steps)) apart++
      return apart
    },
    { pictures: [one.toString('base64'), other.toString('base64')], steps },
  )

test('from straight above a Sankey that steps down is the Sankey laid flat: no edge of the stage lies a pixel elsewhere', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const stage = page.locator('canvas').first()
  // Each picture is taken once the page stands still: the readable names come in for a moment after the camera rests.
  await layBudget(page, 0)
  await pictureAtRest(page)
  const flat = await stage.screenshot()
  await layBudget(page, 40)
  expect((await gapsSeen(page)).gaps).toHaveLength(2)
  await pictureAtRest(page)
  // A band that lay one pixel elsewhere would turn its whole edge, a hundred pixels and more, by tens of steps. The
  // card rounds a few pixels by one, and by more the corner where a bar whose top lies between two pixels meets its band.
  expect(await pixelsApart(page, flat, await stage.screenshot(), 2)).toBeLessThanOrEqual(4)
})

test('a bar that stands by hand on a staircase is reached by its band at its own face, as high as a band hangs there', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=3d')
  const hand: ByHand = { Rent: { x: -220, z: -60 } }
  await layBudget(page, 70, hand)
  const seen = await page.evaluate(async () => {
    const [{ bandHeightAt, sankeyLaid }, { BAND_ROOM, gapsDrawn }] = await Promise.all(['/src/geometry/sankeyLaid.ts', '/src/scene/sankey/bandArrays.ts'].map((path) => import(path)))
    const { useDoc, bridge } = window.__app
    const doc = useDoc.getState().doc
    const rent = doc.nodes.Rent
    // The second gap holds the bands that leave Budget, a room each in the order made: the last two points of a room are the end of its band.
    const room = gapsDrawn(doc, 'sk1')[1].bands.findIndex((band: { id: string }) => band.id === 'e-Budget-Rent')
    const mesh = bridge.store!.getState().scene.getObjectByName('sankey-bands:sk1:1')!
    const points = mesh.geometry.attributes.position
    const ends = [BAND_ROOM.points - 2, BAND_ROOM.points - 1].map((nth) => room * BAND_ROOM.points + nth).map((nth) => ({ x: points.getX(nth) + mesh.position.x, y: points.getY(nth) + mesh.position.y }))
    return { hand: sankeyLaid(doc, 'sk1').sankey.hand, face: rent.position.x - rent.size.width / 2, hangs: bandHeightAt(doc, rent), ends }
  })
  expect(seen.hand).toEqual(hand)
  for (const end of seen.ends) {
    expect(end.x).toBeCloseTo(seen.face, 1)
    expect(end.y).toBeCloseTo(seen.hangs, 1)
  }
})

interface NameShown {
  id: string
  lines: string[]
  box: { x: number; y: number; width: number; height: number }
}

/** The readable names that the stage shows whole, each with the lines it is painted in and its box. */
const namesShown = (page: Page): Promise<NameShown[]> =>
  page.evaluate(() => {
    const plates = window.__app.bridge.root!.scene.getObjectByName('shape-names')?.children ?? []
    return plates.filter((plate: any) => plate.visible && plate.userData.shown === 1).map(({ name, userData }: any) => ({ id: name.slice('name:'.length), lines: [...userData.lines], box: userData.box }))
  })

test('tilted, the readable name of a bar has its amount with it, under it or where that has no room after it, and no name lies on another; flat, it is the name alone', async ({ page }) => {
  await openApp(page, 'sample=household-budget&mode=3d')
  await pictureAtRest(page)
  const amounts: Record<string, string | undefined> = await page.evaluate(async () => {
    const { barLength } = await import(['/src/geometry/sankeyBar.ts'][0])
    const { doc } = window.__app.useDoc.getState()
    return Object.fromEntries(Object.keys(doc.nodes).map((id) => [doc.nodes[id].label, barLength(doc, id)?.amount]))
  })
  const names = await namesShown(page)
  // Every name of this drawing is one word: its amount is the next word or the next line.
  const said = Object.fromEntries(names.map(({ lines }) => lines.join(' ').split(' ')))
  expect(names.length).toBeGreaterThan(8)
  expect(said).toEqual(Object.fromEntries(Object.keys(said).map((name) => [name, amounts[name]])))
  const meet = names.flatMap((one, nth) => names.slice(nth + 1).filter((other) => one.box.x < other.box.x + other.box.width && other.box.x < one.box.x + one.box.width && one.box.y < other.box.y + other.box.height && other.box.y < one.box.y + one.box.height).map((other) => [one.id, other.id]))
  expect(meet).toEqual([])
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
  await viewAtRest(page)
  await pictureAtRest(page)
  expect((await namesShown(page)).filter(({ lines }) => lines.some((line) => line.includes('$')))).toEqual([])
})
