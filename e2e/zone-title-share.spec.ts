import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest } from './helpers.ts'

/**
 * The title of a zone is drawn at the share of its strength that its style says (`labelOpacity`): its words on
 * the stage, flat and in 3D, and the readable name that stands in their place far out; the tab under a title
 * keeps the strength of a zone that says no share, at rest and after the readable names came and went. A zone
 * whose floor, frame and title are all at nought is still found by the pointer on its border, by a box drawn
 * over it and by Select all, and its floor is as free as the floor of the zone beside it. On a made-up drawing,
 * read from the scene of the page and from its selection.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const WIDE = 200
const DEEP = 160
/** Five zones in a row, each with what its style says and the share that its title is drawn at. */
const ZONES = [
  { id: 'z_whole', label: 'Lavender', x: -430, style: { labelOpacity: 1 }, share: 1 },
  { id: 'z_part', label: 'Marjoram', x: -215, style: { labelOpacity: 0.4 }, share: 0.4 },
  { id: 'z_gone', label: 'Tarragon', x: 0, style: { labelOpacity: 0, fillOpacity: 0, strokeOpacity: 0 }, share: 0 },
  { id: 'z_tab_part', label: 'Chervil', x: 215, style: { titleAs: 'tab', labelOpacity: 0.4 }, share: 0.4 },
  { id: 'z_tab_plain', label: 'Lovage', x: 430, style: { titleAs: 'tab' }, share: 1 },
] as const
const [WHOLE, , GONE] = ZONES
const IDS = ZONES.map(({ id }) => id)
/** Pixels a unit: the letters of a title, 15 units, are 9 pixels tall, and 13 pixels. */
const FAR = 9 / 15
const NEAR = 13 / 15

const layDrawing = (page: Page, background?: string) =>
  page.evaluate(
    ({ zones, wide, deep, background }) => {
      const { useDoc } = window.__app
      useDoc.getState().newDocument('Herb garden')
      const store = useDoc.getState()
      const layerId = store.doc.layers[0].id
      for (const { id, label, x } of zones) store.addNode({ id, layerId, kind: 'zone', x, z: 0, label, size: { width: wide, depth: deep } })
      useDoc.getState().apply(
        (doc: { nodes: Record<string, { style: object }>; settings: { background: string } }) => {
          for (const { id, style } of zones) Object.assign(doc.nodes[id].style, style)
          if (background) doc.settings.background = background
        },
        { history: false },
      )
    },
    { zones: ZONES, wide: WIDE, deep: DEEP, background },
  )

/** The flat view with the five zones in sight, one unit of the drawing on `pixels` pixels. */
const lookFrom = (page: Page, pixels: number) =>
  page.evaluate(async (zoom) => {
    const camera = window.__app.bridge.camera!
    const pose = camera.getPose()
    const move = [0 - pose.target[0], 0, 0 - pose.target[2]]
    const moved = (from: number[]): number[] => from.map((value, at) => value + move[at])
    await camera.setPose({ ...pose, zoom, target: moved(pose.target), position: moved(pose.position) } as typeof pose, { animate: false })
  }, pixels)

/** The 3D view from the angle it opens at, all five zones in sight. */
const lookTilted = (page: Page) =>
  page.evaluate((ids) => {
    window.__app.bridge.camera!.fit(ids, { animate: false })
  }, IDS as string[])

/** The view of the mode that a case runs in, the zones near enough for their own titles. */
const lookNear = async (page: Page, mode: string): Promise<void> => {
  if (mode === '2d') await lookFrom(page, NEAR)
  else await lookTilted(page)
  await pictureAtRest(page)
}

interface Drawn {
  name: string
  visible: boolean
  parent: Drawn | null
  text?: unknown
  fillOpacity?: unknown
  material?: { opacity: number }
  matrixWorld: { elements: number[] }
  userData: { box?: object; place?: string; strength?: number }
}

/** How strong the words of the title of each zone are painted in the drawing itself, by the words: nought where they are out of the picture. */
const words = (page: Page): Promise<Record<string, number>> =>
  page.evaluate((labels) => {
    const painted: Record<string, number> = {}
    const scene = window.__app.bridge.root!.scene as unknown as { traverse(visit: (object: Drawn) => void): void }
    scene.traverse((object) => {
      if (typeof object.text !== 'string' || typeof object.fillOpacity !== 'number' || !labels.includes(object.text)) return
      let shown = true
      for (let up: Drawn | null = object; up; up = up.parent) shown = shown && up.visible
      painted[object.text] = shown ? Math.round(object.fillOpacity * 1000) / 1000 : 0
    })
    return painted
  }, ZONES.map(({ label }) => label) as string[])

/** How strong each readable name that the stage shows now is painted, by the id of its zone. */
const readableNames = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(() => {
    const shown: Record<string, number> = {}
    const scene = window.__app.bridge.root!.scene as unknown as { traverse(visit: (object: Drawn) => void): void }
    scene.traverse((object) => {
      const { box, place, strength } = object.userData
      if (object.name.startsWith('name:') && box && place !== undefined && (strength ?? 0) > 0) shown[object.name.slice(5)] = Math.round((strength ?? 0) * 1000) / 1000
    })
    return shown
  })

/** The tabs that the stage itself draws under the titles of its zones, from west to east, as strong as each is seen. */
const stageTabs = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const seen: Array<{ west: number; strength: number }> = []
    const scene = window.__app.bridge.root!.scene as unknown as { traverse(visit: (object: Drawn) => void): void }
    scene.traverse((object) => {
      if (object.name !== 'title-tab') return
      let shown = true
      for (let up: Drawn | null = object; up; up = up.parent) shown = shown && up.visible
      seen.push({ west: object.matrixWorld.elements[12], strength: shown ? (object.material?.opacity ?? 0) : 0 })
    })
    return seen.sort((one, other) => one.west - other.west).map(({ strength }) => strength)
  })

/** Where a point of the ground is seen, in pixels of the page. */
const onPage = (page: Page, x: number, z: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ({ x, z }) => {
      const { bridge } = window.__app
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { x, z },
  )

const selected = (page: Page): Promise<string[]> => page.evaluate(() => [...window.__app.useUI.getState().selection.nodeIds].sort())
const underPointer = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)
const SHARES = Object.fromEntries(ZONES.map(({ label, share }) => [label, share]))

/** Where a picture of the look goes, where a run asks for the pictures; else nowhere. */
const PICTURES = process.env.ZONE_TITLE_SHARE_PICTURES
const keep = (name: string, picture: Buffer): void => {
  if (!PICTURES) return
  mkdirSync(PICTURES, { recursive: true })
  writeFileSync(path.join(PICTURES, `${name}.png`), picture)
}

for (const [canvas, background] of [
  ['dark', undefined],
  ['pale', '#f2eee4'],
] as const) {
  test(`flat, on a ${canvas} canvas: the words of each title stand at its share and the tab of a title at 0.4 is the tab of a zone that says none`, async ({ page }) => {
    await openApp(page, 'mode=2d')
    await layDrawing(page, background)
    await lookFrom(page, NEAR)
    keep(`1-flat-${canvas}`, await pictureAtRest(page))
    expect(await words(page)).toEqual(SHARES)
    const [withShare, plain] = await stageTabs(page)
    expect(plain).toBeGreaterThan(0)
    expect(withShare).toBe(plain)
  })

  test(`in 3D, on a ${canvas} canvas: each title, or the readable name that stands in its place, stands at its share`, async ({ page }) => {
    await openApp(page, 'mode=3d')
    await layDrawing(page, background)
    await lookTilted(page)
    keep(`2-tilted-${canvas}`, await pictureAtRest(page))
    const [own, readable] = [await words(page), await readableNames(page)]
    // From the angle that 3D opens at the five zones are far enough for readable names: each zone shows one of the two.
    expect(Object.fromEntries(ZONES.map(({ id, label }) => [label, readable[id] ?? own[label]]))).toEqual(SHARES)
  })

  test(`far out, on a ${canvas} canvas: the readable names stand at the shares; near again the words stand at theirs and the tab is the tab of before`, async ({ page }) => {
    await openApp(page, 'mode=2d')
    await layDrawing(page, background)
    await lookFrom(page, NEAR)
    await pictureAtRest(page)
    const tabsAtRest = await stageTabs(page)
    await lookFrom(page, FAR)
    keep(`3-far-${canvas}`, await pictureAtRest(page))
    // A title at nought has no readable name that is painted; every other stands at the share of its title.
    expect(await readableNames(page)).toEqual(Object.fromEntries(ZONES.filter(({ share }) => share > 0).map(({ id, share }) => [id, share])))
    await lookFrom(page, NEAR)
    keep(`4-near-again-${canvas}`, await pictureAtRest(page))
    expect(await readableNames(page)).toEqual({})
    expect(await words(page)).toEqual(SHARES)
    expect(await stageTabs(page)).toEqual(tabsAtRest)
  })
}

for (const mode of ['2d', '3d']) {
  test(`${mode}: a zone with its floor, frame and title at nought is found on its border and selected there; its floor is free`, async ({ page }) => {
    await openApp(page, `mode=${mode}`)
    await layDrawing(page)
    await lookNear(page, mode)
    const border = await onPage(page, GONE.x - WIDE / 2, 0)
    await page.mouse.move(border.x, border.y, { steps: 3 })
    await expect.poll(() => underPointer(page)).toBe(GONE.id)
    keep(`5-under-the-pointer-${mode}`, await page.screenshot())
    await page.mouse.click(border.x, border.y)
    expect(await selected(page)).toEqual([GONE.id])
    keep(`5-selected-${mode}`, await page.screenshot())
    await page.keyboard.press('Escape')
    expect(await selected(page)).toEqual([])
    // The middle of a floor selects nothing: on the zone at nought as on the zone beside it that says no nought.
    for (const zone of [GONE, WHOLE]) {
      const floor = await onPage(page, zone.x, 0)
      await page.mouse.click(floor.x, floor.y)
      expect(await selected(page), `a press on the floor of ${zone.id}`).toEqual([])
    }
  })

  test(`${mode}: a box drawn over a zone at nought takes it, and Select all takes it`, async ({ page }) => {
    await openApp(page, `mode=${mode}`)
    await layDrawing(page)
    await lookNear(page, mode)
    const from = await onPage(page, GONE.x - WIDE / 2 - 6, -DEEP / 2 - 6)
    const to = await onPage(page, GONE.x + WIDE / 2 + 6, DEEP / 2 + 6)
    await page.keyboard.down('Control')
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await page.mouse.up()
    await page.keyboard.up('Control')
    expect(await selected(page)).toContain(GONE.id)
    await page.keyboard.press('Escape')
    expect(await selected(page)).toEqual([])
    await page.keyboard.press('ControlOrMeta+a')
    expect(await selected(page)).toEqual([...IDS].sort())
  })
}
