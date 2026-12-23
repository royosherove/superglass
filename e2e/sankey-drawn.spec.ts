import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, settled, ui, viewAtRest } from './helpers.ts'

/**
 * The bands of a Sankey on the stage. No command makes a Sankey yet, so the case lays one into the store of the
 * page with the helpers of the unit rows, which the development server serves as it serves the app: the budget
 * (eight amounts, nine bars in three columns), its bars and bands where the layout puts them.
 * Held: its bands are one mesh and none of them is a line; a band is seen where its middle lies, and is not the
 * canvas beside it; the same mesh is drawn flat and tilted; and nothing is written while the camera moves.
 * A band thinner than a line and a band of nought are a second mesh of ink: a line, and dots with gaps.
 * While only some bars are shown, the bands between those bars and their words alone are drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Place {
  x: number
  y: number
  z: number
}

/** What the case knows of the budget it laid: its bands, the middle of its widest band, and a place at the edge of its frame, between two columns, where no band lies. */
interface Laid {
  bands: string[]
  band: Place
  bare: Place
}

const HELPERS = ['/src/geometry/testing/sankeys.ts', '/src/model/testing/sankeys.ts', '/src/geometry/sankeyLaid.ts', '/src/model/geometry.ts', '/src/model/sankeyStyle.ts']

async function layBudget(page: Page): Promise<Laid> {
  const laid = await page.evaluate(async (paths) => {
    const [{ settledInto }, { budget }, { sankeyLaid }, { nodeBaseY }, { SANKEY_PICTURE }] = await Promise.all(paths.map((path) => import(path)))
    const { useDoc, bridge } = window.__app
    const doc = settledInto(budget())
    useDoc.getState().setDocument(doc)
    bridge.camera?.fit('all', { animate: false })
    const { sankey, layout } = sankeyLaid(doc, 'sk1')
    const { from, to } = layout.bands.get('e-Salary-Budget')
    const y = nodeBaseY(doc, doc.nodes.Salary) + SANKEY_PICTURE.bandAbove
    const x = (from.x + to.x) / 2
    return { bands: Object.keys(doc.edges), band: { x, y, z: (from.z + to.z) / 2 }, bare: { x, y, z: sankey.across - 4 } }
  }, HELPERS)
  await viewAtRest(page)
  await settled(page)
  return laid
}

/** What the stage holds of the Sankey: its meshes of bands, what the mesh of `sk1` says, how often its buffers were handed to the card, and the bands that are mounted as connectors. */
const onStage = (page: Page, bands: readonly string[]) =>
  page.evaluate((ids) => {
    const scene = window.__app.bridge.store!.getState().scene
    const mesh = scene.getObjectByName('sankey-bands:sk1') as unknown as { uuid: string; userData: { bands: number; written: number }; geometry: { index: { version: number }; attributes: Record<string, { version: number }> } }
    return {
      meshes: (scene.getObjectByName('sankeys')?.children ?? []).map((child: { name: string }) => child.name).filter((name: string) => name.startsWith('sankey-bands:')),
      mesh: mesh.uuid,
      says: mesh.userData,
      handed: [mesh.geometry.attributes.position.version, mesh.geometry.attributes.color.version, mesh.geometry.index.version],
      lines: ids.filter((id) => scene.getObjectByName(`edge:${id}`) !== undefined),
    }
  }, bands)

/** What the stage holds once two looks, a frame apart, say the same. */
async function atRest(page: Page, bands: readonly string[]) {
  let was = await onStage(page, bands)
  await expect(async () => {
    await settled(page)
    const now = await onStage(page, bands)
    const same = JSON.stringify(now) === JSON.stringify(was)
    was = now
    expect(same).toBe(true)
  }).toPass()
  return was
}

/** The colours of the page round a place of the drawing, as a person sees them: the pixel of the place and those within `wide` beside it and `high` above and under it, row by row. */
async function seenRound(page: Page, place: Place, wide: number, high: number): Promise<number[][]> {
  const at = await page.evaluate(({ x, y, z }) => {
    const { camera, gl, scene } = window.__app.bridge.store!.getState()
    const point = scene.position.clone().set(x, y, z).project(camera)
    const stage = gl.domElement.getBoundingClientRect()
    return { x: stage.left + ((point.x + 1) / 2) * stage.width, y: stage.top + ((1 - point.y) / 2) * stage.height }
  }, place)
  const size = { width: 2 * wide + 1, height: 2 * high + 1 }
  const shot = await page.screenshot({ clip: { x: Math.round(at.x) - wide, y: Math.round(at.y) - high, ...size } })
  return page.evaluate(
    async ({ png, width, height }) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
      const canvas = new OffscreenCanvas(width, height).getContext('2d')!
      canvas.drawImage(picture, 0, 0)
      const { data } = canvas.getImageData(0, 0, width, height)
      return Array.from({ length: width * height }, (_, at) => [...data.slice(at * 4, at * 4 + 3)])
    },
    { png: shot.toString('base64'), ...size },
  )
}

/** The colour of the page at a place of the drawing, as a person sees it. */
const seenAt = async (page: Page, place: Place): Promise<number[]> => (await seenRound(page, place, 0, 0))[0]

/** How far two colours are apart: the largest step of one of their three parts. */
const apart = (a: number[], b: number[]): number => Math.max(...a.map((value, at) => Math.abs(value - b[at])))

for (const mode of ['2d', '3d'] as const) {
  test(`the bands of a Sankey are one see-through mesh and no lines, ${mode === '2d' ? 'flat' : 'tilted'}`, async ({ page }) => {
    await openApp(page, `sample=tiny&mode=${mode}`)
    const { bands, band, bare } = await layBudget(page)
    const stage = await atRest(page, bands)
    expect(bands).toHaveLength(8)
    expect(stage.meshes).toEqual(['sankey-bands:sk1'])
    expect(stage.says).toEqual({ bands: 8, written: 8 })
    expect(stage.lines).toEqual([])

    // The band is seen where its middle lies, and it is not the canvas beside it.
    expect(apart(await seenAt(page, band), await seenAt(page, bare))).toBeGreaterThan(24)

    // The camera moves and comes to rest: the same mesh, and nothing was written or handed to the card.
    await page.evaluate(() => {
      const camera = window.__app.bridge.camera!
      camera.zoomBy(0.8, { animate: false })
      camera.panBy(40, 20, { animate: false })
      camera.orbitBy(15, -10, { animate: false })
    })
    await viewAtRest(page)
    expect(await atRest(page, bands)).toEqual(stage)
  })
}

test('the same mesh is drawn in the flat and in the tilted view', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const { bands } = await layBudget(page)
  const flat = await atRest(page, bands)
  await page.evaluate(() => window.__app.useUI.getState().setViewMode('3d'))
  await viewAtRest(page)
  expect(await atRest(page, bands)).toEqual(flat)
})

/** What the case knows of the thin bands it laid: a place on a hairline where it runs alone, the middle of the middle dot of the band of nought, the middle of the gap after it, and a place beside the Sankey. */
interface Thin {
  hairline: Place
  dot: Place
  gap: Place
  beside: Place
}

/** A million beside 3 and nought into one bar, laid into the store of the page; the bands of 3 and of nought are thin. */
async function layUneven(page: Page): Promise<Thin> {
  const laid = await page.evaluate(async () => {
    const [{ uneven }, { thinArrays, thinBands }, { barWords }] = await Promise.all(['/src/scene/sankey/testing/thin.ts', '/src/scene/sankey/thinBands.ts', '/src/scene/sankey/labelPlace.ts'].map((path) => import(path)))
    const { useDoc, bridge } = window.__app
    const doc = uneven()
    useDoc.getState().setDocument(doc)
    bridge.camera?.fit('all', { animate: false })
    const lines = thinBands(doc, 'sk1') as Array<{ id: string; from: Place; to: Place }>
    const lineOf = (id: string) => lines.find((line) => line.id === id)!
    /** The points of a thin band as it is drawn: two at each cut of its strips. */
    const pointsOf = (id: string) => (thinArrays([lineOf(id)]) as { points: Float32Array }).points
    /** The middle of some of the points, by their numbers. */
    const middle = (points: Float32Array, ...nths: number[]): Place => {
      const sum = (part: number) => nths.reduce((all, nth) => all + points[nth * 3 + part], 0) / nths.length
      return { x: sum(0), y: sum(1), z: sum(2) }
    }
    const dots = pointsOf('e-None-Hub')
    /** The first point of the dot in the middle of the band: there no other line and no control of the page lies near. */
    const dot = Math.floor(dots.length / 24) * 4

    // The hairline starts under the plate of the words of its bar and runs beside a wide band until the two part
    // for their bars. So it is looked at from its far end back, at the first cut that the words of no bar reach.
    const hair = pointsOf('e-Hub-Drip')
    const words = (barWords(doc, 'sk1') as Array<{ box: { min: Place; max: Place } }>).map((bar) => bar.box)
    /** How far a place lies, level, from the nearest words. */
    const fromWords = (place: Place) => Math.min(...words.map(({ min, max }) => Math.hypot(Math.max(min.x - place.x, 0, place.x - max.x), Math.max(min.z - place.z, 0, place.z - max.z))))
    const cuts = Array.from({ length: hair.length / 6 }, (_, cut) => middle(hair, cut * 2, cut * 2 + 1)).reverse()
    /** Words lie higher than a line: twice that far away, level, they are not seen over it in the tilted view either. */
    const hairline = cuts.find((cut) => fromWords(cut) > 2 * (words[0].min.y - cut.y))!

    return { hairline, dot: middle(dots, dot, dot + 1, dot + 2, dot + 3), gap: middle(dots, dot + 2, dot + 3, dot + 4, dot + 5), beside: { ...lineOf('e-Hub-Drip').from, z: -12 } }
  })
  await viewAtRest(page)
  await settled(page)
  return laid
}

/** What the stage holds of the thin bands: the meshes of the Sankey, what the thin mesh says, and how often its buffers were handed to the card. */
const thinOnStage = (page: Page) =>
  page.evaluate(() => {
    const scene = window.__app.bridge.store!.getState().scene
    const mesh = scene.getObjectByName('sankey-thin:sk1') as unknown as { userData: object; geometry: { index: { version: number }; attributes: Record<string, { version: number }> } }
    return {
      meshes: (scene.getObjectByName('sankeys')?.children ?? []).map((child: { name: string }) => child.name),
      says: mesh.userData,
      handed: [mesh.geometry.attributes.position.version, mesh.geometry.index.version],
    }
  })

test('a band thinner than a line is a hairline of ink and a band of nought a dotted one, flat and tilted', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const { hairline, dot, gap, beside } = await layUneven(page)
  let stage = await thinOnStage(page)
  await expect(async () => {
    await settled(page)
    const now = await thinOnStage(page)
    const same = JSON.stringify(now) === JSON.stringify(stage)
    stage = now
    expect(same).toBe(true)
  }).toPass()
  expect(stage.meshes).toEqual(['sankey-bands:sk1', 'sankey-thin:sk1', 'sankey-words:sk1'])
  expect(stage.says).toEqual({ hairlines: 2, noughts: 1, written: 1 })

  for (const mode of ['2d', '3d'] as const) {
    await page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)
    await viewAtRest(page)
    await settled(page)
    const canvas = await seenAt(page, beside)
    /** How far from the canvas the page is at the most within a pixel of a place: a line of about a pixel lies on one of them. */
    const inkAt = async (place: Place, wide: number) => Math.max(...(await seenRound(page, place, wide, 1)).map((colour) => apart(colour, canvas)))
    /**
     * The least ink of the three columns of pixels round a place, each as inked as its most inked pixel. Tilted, a
     * dot and the gap after it are about a pixel each: the gap lies in one of the columns, and a line without gaps in none.
     */
    const gapAt = async (place: Place) => {
      const inks = (await seenRound(page, place, 1, 1)).map((colour) => apart(colour, canvas))
      return Math.min(...[0, 1, 2].map((column) => Math.max(inks[column], inks[column + 3], inks[column + 6])))
    }
    // The hairline is seen where it lies; a dot is seen, and the gap after it is the canvas.
    expect(await inkAt(hairline, 1), `the hairline, ${mode}`).toBeGreaterThan(24)
    const dotSeen = await inkAt(dot, 1)
    expect(dotSeen, `a dot, ${mode}`).toBeGreaterThan(24)
    expect(await gapAt(gap), `the gap after a dot, ${mode}`).toBeLessThan(dotSeen / 2)
  }

  // Both views drew the lines and nothing more was written or handed to the card.
  expect(await thinOnStage(page)).toEqual(stage)
})

/** What the stage draws of the quarry: the bands that have an area in the meshes, what the mesh of thin lines says where it is mounted, and the bars whose words are mounted. */
const quarryOnStage = (page: Page) =>
  page.evaluate(async () => {
    const { BAND_ROOM, gapsDrawn } = await import('/src/scene/sankey/bandArrays.ts' as string)
    const { useDoc, bridge } = window.__app
    const scene = bridge.store!.getState().scene
    const numbers = BAND_ROOM.points * 3
    const meshes = (scene.getObjectByName('sankeys')?.children ?? []).filter((child: { name: string }) => child.name.startsWith('sankey-bands:')) as unknown as Array<{ geometry: { attributes: { position: { array: Float32Array } } } }>
    const gaps = gapsDrawn(useDoc.getState().doc, 'sk1') as Array<{ bands: Array<{ id: string }> }>
    /** Whether a room of a mesh holds a band with an area: its points are not all one point. */
    const hasArea = (points: Float32Array, room: number) => points.subarray(room * numbers, (room + 1) * numbers).some((value, at) => Math.abs(value - points[room * numbers + (at % 3)]) > 1e-6)
    const bands = gaps.flatMap((gap, nth) => gap.bands.filter((_, room) => hasArea(meshes[nth].geometry.attributes.position.array, room)).map((band) => band.id))
    const thin = scene.getObjectByName('sankey-thin:sk1')?.userData as { hairlines: number; noughts: number } | undefined
    return {
      bands: [...new Set(bands)].sort(),
      lines: thin ? [thin.hairlines, thin.noughts] : null,
      words: (scene.getObjectByName('sankey-words:sk1')?.children ?? []).map((child: { name: string }) => child.name.replace('sankey-words-of:', '')),
    }
  })

/** The same once two looks, a frame apart, say the same: the words are mounted when their font has come. */
async function quarryAtRest(page: Page) {
  let was = await quarryOnStage(page)
  await expect(async () => {
    await settled(page)
    const now = await quarryOnStage(page)
    const same = JSON.stringify(now) === JSON.stringify(was)
    was = now
    expect(same).toBe(true)
  }).toPass()
  return was
}

/** Runs a command by the list of commands, found by its title as the command says it. */
async function byTheList(page: Page, command: string): Promise<void> {
  const title = await page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === id)!.title, command)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(title)
  await expect(page.getByRole('option', { selected: true })).toContainText(title)
  await page.keyboard.press('Enter')
}

test('after Show only the selection a Sankey draws the bands between the shown bars and the words of those bars alone, flat and tilted, and all again after Show everything', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const wide = await page.evaluate(async () => {
    const { quarry, QUARRY_WIDE } = await import('/src/scene/sankey/testing/quarry.ts' as string)
    window.__app.useDoc.getState().setDocument(quarry())
    window.__app.bridge.camera?.fit('all', { animate: false })
    return QUARRY_WIDE as string[]
  })
  await viewAtRest(page)
  const whole = await quarryAtRest(page)
  expect(whole.bands).toEqual(wide)
  expect(whole.lines).toEqual([1, 1])
  expect(whole.words).toEqual(expect.arrayContaining(['Quarry', 'Kiln', 'Yard', 'Depot']))

  const bars = ['Quarry', 'Kiln', 'Depot']
  await page.evaluate((ids) => window.__app.useUI.getState().select({ nodeIds: ids, edgeIds: [] }), bars)
  await byTheList(page, 'view.showOnlySelection')
  await expect.poll(() => ui<string[] | null>(page, 'shownNodeIds')).toEqual(bars)
  for (const mode of ['2d', '3d'] as const) {
    await page.evaluate((to) => window.__app.useUI.getState().setViewMode(to), mode)
    await viewAtRest(page)
    expect(await quarryAtRest(page), mode).toEqual({ bands: ['e-Kiln-Depot', 'e-Quarry-Depot', 'e-Quarry-Kiln'], lines: null, words: bars })
  }

  await byTheList(page, 'view.showAll')
  await expect.poll(() => ui<string[] | null>(page, 'shownNodeIds')).toBeNull()
  expect(await quarryAtRest(page)).toEqual(whole)
})
