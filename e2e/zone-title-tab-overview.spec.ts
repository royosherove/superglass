import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest } from './helpers.ts'

/**
 * Zoomed far out, where the letters of a title are too small to read, the readable title of a zone whose title
 * is on a tab stands on a small tab in the paint of that tab, which begins inside the frame of the zone, and
 * begins on it where the lying title begins. A zone with no such word has none and keeps its title where it
 * was, nor has a title that finds no place in its corner and stands above its zone. Zoomed in again the stage
 * draws the tab of the zone itself. In 3D the tab is drawn where it lies in its zone as that is seen: from
 * above, and not in a tilted view. A pill and a circle, whose tab is cut to their round floor, have no small tab:
 * their readable title stands as on a zone with no such word. On made-up drawings; the tab is read from the plate
 * of the name and from the picture of the stage.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ORCHARD = 'z_orchard'
const MEADOW = 'z_meadow'
const YARD = 'z_yard'
const WIDE = 360
const DEEP = 280
/** Pixels a unit: the letters of a title, 15 units, are 9 pixels tall, and 13 pixels. */
const FAR = 9 / 15
const NEAR = 13 / 15

interface Title {
  place: string
  strength: number
  box: { x: number; y: number; width: number; height: number }
  tab: { left: number; top: number; right: number; bottom: number; paint: string } | null
}

/** Three zones in a row: the first and the third with their title on a tab, the third with a shape in its corner. */
const layDrawing = (page: Page) =>
  page.evaluate(
    ({ orchard, meadow, yard, wide, deep }) => {
      const { useDoc } = window.__app
      useDoc.getState().newDocument('Farm')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      store.addNode({ id: orchard, layerId, kind: 'zone', x: -420, z: 0, label: 'Orchard', size: { width: wide, depth: deep } })
      store.addNode({ id: meadow, layerId, kind: 'zone', x: 0, z: 0, label: 'Meadow', size: { width: wide, depth: deep } })
      store.addNode({ id: yard, layerId, kind: 'zone', x: 420, z: 0, label: 'Stable yard', size: { width: wide, depth: deep } })
      store.addNode({ id: 'bx_press', layerId, kind: 'box', x: -380, z: 60, label: 'Press' })
      // A shape that fills the corner of the third zone, just inside its wall: the title would cover half of it.
      store.addNode({ id: 'bx_gate', layerId, kind: 'box', x: 420 - wide / 2 + 16 + 30, z: -deep / 2 + 16 + 15, label: 'Gate', size: { width: 60, depth: 30 } })
      useDoc.getState().apply(
        (doc: { nodes: Record<string, { style: object }> }) => {
          for (const id of [orchard, yard]) Object.assign(doc.nodes[id].style, { titleAs: 'tab' })
        },
        { history: false },
      )
    },
    { orchard: ORCHARD, meadow: MEADOW, yard: YARD, wide: WIDE, deep: DEEP },
  )

/** The flat view with the three zones in sight, one unit of the drawing on `pixels` pixels. */
const lookFrom = (page: Page, pixels: number) =>
  page.evaluate(async (zoom) => {
    const camera = window.__app.bridge.camera!
    const pose = camera.getPose()
    const move = [0 - pose.target[0], 0, 0 - pose.target[2]]
    const moved = (from: number[]): number[] => from.map((value, at) => value + move[at])
    await camera.setPose({ ...pose, zoom, target: moved(pose.target), position: moved(pose.position) } as typeof pose, { animate: false })
  }, pixels)

/** The 3D view from the angle it opens at, all three zones in sight, the camera `back` times as far from them. */
const lookTilted = (page: Page, back: number) =>
  page.evaluate(
    async ({ ids, back }) => {
      const camera = window.__app.bridge.camera!
      camera.fit(ids, { animate: false })
      const pose = camera.getPose()
      const position = pose.position.map((value: number, at: number) => pose.target[at] + (value - pose.target[at]) * back)
      await camera.setPose({ ...pose, position } as typeof pose, { animate: false })
    },
    { ids: [ORCHARD, MEADOW, YARD], back },
  )

/** The 3D view from `high` units straight over the middle of the drawing: a hair to the south, so that north is up. */
const lookFromAbove = (page: Page, high: number) =>
  page.evaluate(async (high) => {
    const camera = window.__app.bridge.camera!
    const pose = camera.getPose()
    await camera.setPose({ ...pose, target: [0, 0, 0], position: [0, high, high / 1000] } as typeof pose, { animate: false })
  }, high)

/** That view from as high as shows one unit of the ground on `pixels` pixels, at rest. */
const lookFromAboveShowing = async (page: Page, pixels: number) => {
  await lookFromAbove(page, 2000)
  await pictureAtRest(page)
  const unit = ((await seenAt(page, 100, 0)).x - (await seenAt(page, 0, 0)).x) / 100
  await lookFromAbove(page, (2000 * unit) / pixels)
  await pictureAtRest(page)
}

/** The readable titles that the stage shows now, by the id of their zone. */
const titles = (page: Page): Promise<Record<string, Title>> =>
  page.evaluate(() => {
    const shown: Record<string, Title> = {}
    const scene = window.__app.bridge.root!.scene as unknown as { traverse(visit: (object: { name: string; userData: Partial<Title> }) => void): void }
    scene.traverse((object) => {
      const { box, place, strength, tab } = object.userData
      if (object.name.startsWith('name:') && box && place !== undefined && (strength ?? 0) > 0) shown[object.name.slice(5)] = { box, place, strength: strength ?? 0, tab: tab ?? null }
    })
    return shown
  })

/** The tabs that the stage itself draws under the titles of its zones, as strong as each is seen. */
const stageTabs = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const seen: number[] = []
    interface Drawn {
      name: string
      visible: boolean
      parent: Drawn | null
      material?: { opacity: number }
    }
    const scene = window.__app.bridge.root!.scene as unknown as { traverse(visit: (object: Drawn) => void): void }
    scene.traverse((object) => {
      if (object.name !== 'title-tab') return
      let shown = true
      for (let up: Drawn | null = object; up; up = up.parent) shown = shown && up.visible
      seen.push(shown ? (object.material?.opacity ?? 0) : 0)
    })
    return seen
  })

/** Where a point of the ground is seen, in pixels of the stage. */
const seenAt = (page: Page, x: number, z: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ({ x, z }) => {
      const { bridge } = window.__app
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: ((v.x + 1) / 2) * rect.width, y: ((1 - v.y) / 2) * rect.height }
    },
    { x, z },
  )

/** Where the north-west corner of a zone is seen, in pixels of the stage: the corner of the box that holds a round zone. */
const cornerOf = async (page: Page, id: string, size = { width: WIDE, depth: DEEP }): Promise<{ x: number; y: number }> => {
  const middle = await page.evaluate((id) => (window.__app.useDoc.getState().doc.nodes[id] as { position: { x: number; z: number } }).position, id)
  return seenAt(page, middle.x - size.width / 2, middle.z - size.depth / 2)
}

/** The colours of a picture of the page at spots given in pixels of the stage: red, green and blue of each. */
const coloursAt = (page: Page, picture: Buffer, spots: Array<{ x: number; y: number }>): Promise<number[][]> =>
  page.evaluate(
    async ({ png, spots }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
      return spots.map(({ x, y }) => [...context.getImageData(Math.round(rect.left + x), Math.round(rect.top + y), 1, 1).data.slice(0, 3)])
    },
    { png: picture.toString('base64'), spots },
  )

const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
const apart = (one: number[], other: number[]): number => Math.max(...one.map((value, at) => Math.abs(value - other[at])))
/** A spot on the tab of a title, east of its words; on a title with no tab the same spot lies on the floor of its zone. */
const eastOfWords = ({ box }: Title, past: number): { x: number; y: number } => ({ x: box.x + box.width + past, y: box.y + box.height / 2 })

test('zoomed far out the title of a zone that is on a tab stands on a small tab, inside the frame of its zone', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await layDrawing(page)
  await lookFrom(page, FAR)
  const picture = await pictureAtRest(page)
  const shown = await titles(page)

  // Each title is readable in the corner of its zone, but the one whose corner a shape has taken: it stands above.
  expect(shown[ORCHARD].place).toBe('corner')
  expect(shown[MEADOW].place).toBe('corner')
  expect(shown[YARD].place).toBe('above')
  // The tab goes with the word of the zone and with the corner: no other title has one.
  const tab = shown[ORCHARD].tab
  expect(tab).not.toBeNull()
  expect(shown[MEADOW].tab).toBeNull()
  expect(shown[YARD].tab).toBeNull()
  if (!tab) return

  // It begins inside its zone, on the wall, which is in its paint and 16 units wide: here nearly 10 pixels.
  const corner = await cornerOf(page, ORCHARD)
  for (const [begins, from] of [[shown[ORCHARD].box.x + tab.left, corner.x], [shown[ORCHARD].box.y + tab.top, corner.y]]) {
    expect(begins).toBeGreaterThanOrEqual(from + 1)
    expect(begins).toBeLessThanOrEqual(from + 16 * FAR + 1)
  }
  // And the words lie on it whole, with air west and north.
  expect(tab.left).toBeLessThanOrEqual(-2)
  expect(tab.top).toBeLessThanOrEqual(-2)
  // The words begin on it where the lying title begins: 12 units east and south of the corner, a pixel of rim inside their block.
  const lying = 12 * FAR
  expect(Math.abs(shown[ORCHARD].box.x + 1 - (corner.x + lying))).toBeLessThanOrEqual(1)
  expect(Math.abs(shown[ORCHARD].box.y + 1 - (corner.y + lying))).toBeLessThanOrEqual(1)
  // And it holds them with air to spare, east and south.
  const air = tab.right - shown[ORCHARD].box.width
  expect(air).toBeGreaterThanOrEqual(4)
  expect(tab.bottom - shown[ORCHARD].box.height).toBeGreaterThanOrEqual(2)
  // The title of the zone with no word stands where it stood: 4 pixels in and 3 under its corner.
  const plain = await cornerOf(page, MEADOW)
  expect(Math.abs(shown[MEADOW].box.x - (plain.x + 4))).toBeLessThanOrEqual(0.5)
  expect(Math.abs(shown[MEADOW].box.y - (plain.y + 3))).toBeLessThanOrEqual(0.5)

  // By the picture: east of the words the page shows the paint of the tab, and beside the title of the zone with no word the floor.
  const [onTab, onFloor] = await coloursAt(page, picture, [eastOfWords(shown[ORCHARD], air / 2), eastOfWords(shown[MEADOW], air / 2)])
  expect(apart(onTab, channels(tab.paint))).toBeLessThanOrEqual(6)
  expect(apart(onTab, onFloor)).toBeGreaterThan(12)
  // The stage's own tabs have gone with the titles they lie under.
  expect(await stageTabs(page)).toEqual([0, 0])
})

test('zoomed in again the readable title goes and the stage draws the tab of the zone itself', async ({ page }) => {
  await openApp(page, 'mode=2d')
  await layDrawing(page)
  await lookFrom(page, FAR)
  await pictureAtRest(page)
  expect((await titles(page))[ORCHARD].tab).not.toBeNull()
  await lookFrom(page, NEAR)
  await pictureAtRest(page)
  expect(Object.keys(await titles(page))).toEqual([])
  expect(await stageTabs(page)).toEqual([1, 1])
})

test('in 3D the small tab is drawn from above, where it lies in its zone, and not in a tilted view', async ({ page }) => {
  await openApp(page, 'mode=3d')
  await layDrawing(page)
  await lookTilted(page, 1.7)
  await pictureAtRest(page)
  const tilted = await titles(page)
  // Tilted, the corner of a zone is the point of a diamond: the readable title has no tab, and stands by its
  // corner as the title of the zone with no word stands by its own.
  expect(tilted[ORCHARD].place).toBe('corner')
  expect(tilted[MEADOW].place).toBe('corner')
  expect(tilted[ORCHARD].tab).toBeNull()
  const [orchard, meadow] = [await cornerOf(page, ORCHARD), await cornerOf(page, MEADOW)]
  expect(Math.abs(tilted[ORCHARD].box.x - orchard.x - (tilted[MEADOW].box.x - meadow.x))).toBeLessThanOrEqual(1)
  expect(Math.abs(tilted[ORCHARD].box.y - orchard.y - (tilted[MEADOW].box.y - meadow.y))).toBeLessThanOrEqual(1)
  expect(await stageTabs(page)).toEqual([0, 0])

  // From above, as far as shows the letters of a title on 9 pixels: the zones are level with the screen.
  await lookFromAboveShowing(page, FAR)
  const above = await titles(page)
  const tab = above[ORCHARD].tab
  expect(above[ORCHARD].place).toBe('corner')
  expect(tab).not.toBeNull()
  expect(above[MEADOW].tab).toBeNull()
  if (!tab) return
  // The tab lies in its zone as that is seen, to two pixels.
  const corner = await cornerOf(page, ORCHARD)
  const seen = ((await cornerOf(page, MEADOW)).x - corner.x) / 420
  expect(above[ORCHARD].box.x + tab.left).toBeGreaterThanOrEqual(corner.x - 2)
  expect(above[ORCHARD].box.y + tab.top).toBeGreaterThanOrEqual(corner.y - 2)
  expect(above[ORCHARD].box.x + tab.right).toBeLessThanOrEqual(corner.x + WIDE * seen + 2)
  expect(above[ORCHARD].box.y + tab.bottom).toBeLessThanOrEqual(corner.y + DEEP * seen + 2)
})

/** Round zones in pairs with one title, the first of each pair with it on a tab: two pills, two circles, and one zone whose corners are a little round. */
const ROUND = [
  { id: 'z_track', twin: 'z_lane', label: 'Track', x: -420, z: -100, width: 360, depth: 140, radius: 70 },
  { id: 'z_well', twin: 'z_pool', label: 'Well', x: -420, z: 140, width: 220, depth: 220, radius: 110 },
] as const
const POND = 'z_pond'

const layRoundDrawing = (page: Page) =>
  page.evaluate(
    ({ round, pond }) => {
      const { useDoc } = window.__app
      useDoc.getState().newDocument('Farm')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      for (const { id, twin, label, x, z, width, depth, radius } of round) {
        store.addNode({ id, layerId, kind: 'zone', x, z, label, size: { width, depth }, style: { radius } })
        store.addNode({ id: twin, layerId, kind: 'zone', x: x + 420, z, label, size: { width, depth }, style: { radius } })
      }
      store.addNode({ id: pond, layerId, kind: 'zone', x: 420, z: -50, label: 'Pond', size: { width: 360, depth: 240 }, style: { radius: 30 } })
      useDoc.getState().apply(
        (doc: { nodes: Record<string, { style: object }> }) => {
          for (const id of [...round.map((zone) => zone.id), pond]) Object.assign(doc.nodes[id].style, { titleAs: 'tab' })
        },
        { history: false },
      )
    },
    { round: ROUND, pond: POND },
  )

for (const mode of ['2d', '3d']) {
  test(`zoomed far out a pill and a circle on a tab keep their title with no small tab, where a zone with no such word has it (${mode})`, async ({ page }) => {
    await openApp(page, `mode=${mode}`)
    await layRoundDrawing(page)
    if (mode === '2d') {
      await lookFrom(page, FAR)
      await pictureAtRest(page)
    } else await lookFromAboveShowing(page, FAR)
    const shown = await titles(page)

    for (const zone of ROUND) {
      // No small tab: a plate of four sides would stand out of the round floor.
      expect(shown[zone.id].tab, zone.id).toBeNull()
      // And the title stands by its corner exactly as the title of its twin, which has no such word, stands by its own.
      expect(shown[zone.id].place, zone.id).toBe(shown[zone.twin].place)
      const [corner, twin] = [await cornerOf(page, zone.id, zone), await cornerOf(page, zone.twin, zone)]
      expect(Math.abs(shown[zone.id].box.x - corner.x - (shown[zone.twin].box.x - twin.x)), zone.id).toBeLessThanOrEqual(1)
      expect(Math.abs(shown[zone.id].box.y - corner.y - (shown[zone.twin].box.y - twin.y)), zone.id).toBeLessThanOrEqual(1)
    }
    // A zone whose corners are so little round that the plate lies on its floor whole keeps its small tab.
    expect(shown[POND].place).toBe('corner')
    expect(shown[POND].tab).not.toBeNull()
    // The stage's own tabs have gone with the titles they lie under.
    expect(await stageTabs(page)).toEqual([0, 0, 0])
  })
}
