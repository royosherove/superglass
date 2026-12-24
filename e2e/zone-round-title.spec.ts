import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The title of a zone with round corners stands inside the zone: zoomed out, where it is shown as a readable
 * name, and zoomed in, where it lies as letters of the drawing; in the flat view and in 3D. Three zones side by
 * side: one that says no radius, one of 60 and one of 200, which is half its short side.
 */

const SIZE = { width: 600, depth: 400 }
/** The corner that a zone of `SIZE` has where it says none. */
const USUAL = 14
const ZONES = [
  { label: 'Cold store', x: -680, radius: null },
  { label: 'Sorting hall', x: 0, radius: 60 },
  { label: 'Loading bay', x: 680, radius: 200 },
] as const
/** How many frames in a row a title is read the same before it is taken. */
const FRAMES_STILL = 3

interface Pt {
  x: number
  y: number
}

interface Seen {
  /** `name`: shown as a readable name; `letters`: lying as letters of the drawing; null: no title is drawn. */
  drawn: 'name' | 'letters' | null
  /** Where the readable name stands; null for letters of the drawing. */
  place: string | null
  /** The four corners of the title on the page. */
  title: Pt[]
  /** The outline of the zone on the page, round its four corners. */
  outline: Pt[]
  /** The four corners of the box of the zone on the page. */
  box: Pt[]
}

/** Draws the three zones south of the example and answers their ids, in the order of `ZONES`. */
const drawZones = (page: Page): Promise<string[]> =>
  page.evaluate(
    ({ zones, size }) => {
      const { useDoc, useUI, bridge } = window.__app
      const layerId = useUI.getState().activeLayerId as string
      const ids = zones.map(({ label, x, radius }) => {
        const id = useDoc.getState().addNode({ layerId, kind: 'zone', x, z: 900, size, label }) as string
        if (radius !== null) useDoc.getState().updateNode(id, { style: { radius } })
        return id
      })
      bridge.camera.fit('all', { animate: false })
      return ids
    },
    { zones: ZONES, size: SIZE },
  )

/** The names stand: the opening is over once their group says that the next drawing keeps what this one laid out. */
const namesStand = (page: Page) => page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('shape-names')?.userData.fresh === false, null, { timeout: 15_000 })

/** The title of a zone and the outline of the zone as the camera sees them, once the title has stood still over three frames. */
const seenOf = (page: Page, id: string, radius: number): Promise<Seen> =>
  page.evaluate(
    ([zone, round, frames]) =>
      new Promise<Seen>((resolve) => {
        type Words = { text?: unknown; visible: boolean; parent: Words | null; textRenderInfo?: { blockBounds: number[] } | null; localToWorld(v: unknown): { project(camera: unknown): { x: number; y: number } } }
        /** Whether an object of the scene is drawn: it and everything that holds it. */
        const isDrawn = (object: Words | null): boolean => object === null || (object.visible && isDrawn(object.parent))
        const read = (): Seen => {
          const { camera, scene, gl } = window.__app.bridge.root!
          const rect = gl.domElement.getBoundingClientRect()
          camera.updateMatrixWorld()
          const node = window.__app.useDoc.getState().doc.nodes[zone] as { label: string; size: { width: number; depth: number; height: number } }
          const body = scene.getObjectByName(`node:${zone}`)
          const onPage = (from: Words, x: number, y: number, z: number): Pt => {
            const at = from.localToWorld(camera.position.clone().set(x, y, z)).project(camera)
            return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
          }
          // The circle of each corner, from the middle of the zone: thirty-two points a quarter.
          const [halfWide, halfDeep] = [node.size.width / 2, node.size.depth / 2]
          const outline: Pt[] = []
          for (const [quarter, towardX, towardZ] of [
            [2, -1, -1],
            [3, 1, -1],
            [0, 1, 1],
            [1, -1, 1],
          ]) {
            for (let step = 0; step <= 32; step += 1) {
              const angle = (quarter + step / 32) * (Math.PI / 2)
              outline.push(onPage(body, towardX * (halfWide - round) + round * Math.cos(angle), node.size.height, towardZ * (halfDeep - round) + round * Math.sin(angle)))
            }
          }
          const box = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([towardX, towardZ]) => onPage(body, towardX * halfWide, node.size.height, towardZ * halfDeep))
          const name = scene.getObjectByName('shape-names')?.getObjectByName(`name:${zone}`)
          const said = name?.visible && name.userData.shown === 1 ? name.userData : null
          if (said) {
            const [west, north] = [rect.left + said.box.x, rect.top + said.box.y]
            const title = [
              { x: west, y: north },
              { x: west + said.box.width, y: north },
              { x: west + said.box.width, y: north + said.box.height },
              { x: west, y: north + said.box.height },
            ]
            return { drawn: 'name', place: said.place, title, outline, box }
          }
          let letters: Words | null = null
          body.traverse((object: Words) => {
            if (object.text === node.label && object.textRenderInfo && isDrawn(object)) letters = object
          })
          const words = letters as Words | null
          if (!words?.textRenderInfo) return { drawn: null, place: null, title: [], outline, box }
          const [left, bottom, right, top] = words.textRenderInfo.blockBounds
          const title = [
            [left, top],
            [right, top],
            [right, bottom],
            [left, bottom],
          ].map(([x, y]) => onPage(words, x, y, 0))
          return { drawn: 'letters', place: null, title, outline, box }
        }
        let was = ''
        let still = 0
        let looked = 0
        const look = () => {
          const now = read()
          const text = JSON.stringify(now)
          still = text === was && now.drawn !== null ? still + 1 : 1
          was = text
          looked += 1
          // A title that is not drawn at all after five seconds of frames is answered as it is: the row then says so.
          if (still >= frames || looked > 300) resolve(now)
          else requestAnimationFrame(look)
        }
        look()
      }),
    [id, radius, FRAMES_STILL] as const,
  )

/** Whether a point lies inside an outline: by the count of the edges that a ray from it to the east crosses. */
function inside(point: Pt, outline: readonly Pt[]): boolean {
  let crossed = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const [a, b] = [outline[i], outline[j]]
    if (a.y > point.y !== b.y > point.y && point.x < a.x + ((point.y - a.y) / (b.y - a.y)) * (b.x - a.x)) crossed = !crossed
  }
  return crossed
}

/**
 * For each zone how its title is drawn and how many of the corners of the title lie where the arc of a corner
 * cuts the zone: in the box of the zone and outside its round outline.
 */
async function titlesSeen(page: Page, ids: readonly string[]): Promise<Array<{ label: string; drawn: Seen['drawn']; place: string | null; cut: number }>> {
  const seen = []
  for (const [nth, id] of ids.entries()) {
    const { drawn, place, title, outline, box } = await seenOf(page, id, ZONES[nth].radius ?? USUAL)
    seen.push({ label: ZONES[nth].label, drawn, place, cut: title.filter((corner) => inside(corner, box) && !inside(corner, outline)).length })
  }
  return seen
}

const inItsCorner = (drawn: 'name' | 'letters', place: string | null) => ZONES.map(({ label }) => ({ label, drawn, place, cut: 0 }))

/** The titles once the view is zoomed in, step by step, until none of them is shown as a readable name. */
async function zoomedToLetters(page: Page, ids: readonly string[]) {
  for (let step = 0; step < 8; step += 1) {
    if ((await titlesSeen(page, ids)).every(({ drawn }) => drawn === 'letters')) break
    await page.evaluate(() => window.__app.bridge.camera.zoomBy(1.5, { animate: false }))
    await viewAtRest(page)
  }
  return titlesSeen(page, ids)
}

for (const mode of ['2d', '3d'] as const) {
  test(`in ${mode === '2d' ? 'the flat view' : '3D'} the title of a zone of each corner radius stands clear of the arcs of its zone, as a readable name at the fit and as letters of the drawing zoomed in`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    const errors = await openApp(page, `sample=tiny&mode=${mode}`)
    const ids = await drawZones(page)
    await viewAtRest(page)
    await namesStand(page)
    expect(await titlesSeen(page, ids)).toEqual(inItsCorner('name', 'corner'))

    expect(await zoomedToLetters(page, ids)).toEqual(inItsCorner('letters', null))
    expect(errors).toEqual([])
  })
}
