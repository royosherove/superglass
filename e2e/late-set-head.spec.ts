import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/*
 * A drawing in the icon set of a pack is on the stage before the set has come: until then the Icon tiles
 * picture of each concept stands in, and that picture may be lower than the square of its shape. When the set
 * comes, the shape is drawn with the set's picture, and every connector ends on that picture with the
 * arrowhead that its file says, flat and in 3D.
 *
 * The server's mark on the page and its routes of packs are stood in by the page's own routes, as
 * e2e/pack-set-chooser.spec.ts stands them in: no server is behind the page and no network is asked. The pack is
 * made up: its set is a grammar of two colours, with no picture.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SET_ID = 'x-quarry'
const SET_FILES = { grammar: JSON.stringify({ paper: '#e9f1e4', ink: '#2c5a3f' }), pictures: [] }
const QUARRY = { id: 'quarry', name: 'Quarry', about: 'Pale stone, green lines.', release: '1.0.0', from: null, mark: '1', icons: [], shapes: [], iconSet: 'Icon set: every picture from its grammar.', left: [], faults: [] }

/** The page as a server that reads packs hands it out: with its mark. */
async function markedForPacks(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-packs" content="1">') })
    },
  )
}

/** The server's routes of the packs stood in. The files of the set are answered once `setMayGo` settles. */
async function packRoutes(page: Page, setMayGo: Promise<void>): Promise<string[]> {
  const asked: string[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    async (route) => {
      const { pathname } = new URL(route.request().url())
      asked.push(pathname)
      if (pathname === '/api/packs') return route.fulfill({ json: { folder: '/srv/diagrams/packs', packs: [QUARRY], left: [], unread: null } })
      await setMayGo
      return route.fulfill({ json: { iconSet: SET_FILES }, headers: { 'X-Content-Type-Options': 'nosniff' } })
    },
  )
  return asked
}

/**
 * Three pictures of the set in squares on one row and a box far off. `cuts` runs from the first to the third,
 * whose concept has an Icon tiles picture that is wide and low; `rings` leaves the second.
 */
const layTheDrawing = (page: Page): Promise<void> =>
  page.evaluate(
    async ([defaults, set]) => {
      const { createDocument, createEdge, createNode } = await import(/* @vite-ignore */ defaults)
      const doc = createDocument('Late set')
      const layerId = doc.layers[0].id
      const size = { width: 96, depth: 96, height: 18 }
      const style = { width: 2.5, arrowEnd: 'arrow' }
      doc.nodes.mason = createNode({ id: 'mason', layerId, art: `${set}/developer`, label: 'Mason', x: 440, z: 240, size })
      doc.nodes.bell = createNode({ id: 'bell', layerId, art: `${set}/webhook`, label: 'Bell', x: 660, z: 240, size })
      doc.nodes.slab = createNode({ id: 'slab', layerId, art: `${set}/pull-request`, label: 'Slab', x: 880, z: 240, size })
      doc.nodes.yard = createNode({ id: 'yard', layerId, kind: 'roundedBox', label: 'Yard', x: 0, z: 0, size })
      doc.edges.cuts = createEdge({ id: 'cuts', source: 'mason', target: 'slab', label: 'cuts', style })
      doc.edges.rings = createEdge({ id: 'rings', source: 'bell', target: 'yard', style })
      doc.settings.shapeTheme = set
      window.__app.useDoc.getState().setDocument(doc)
    },
    ['/src/model/defaults.ts', SET_ID],
  )

interface HeadSeen {
  /** How deep the picture is that the shape at the end is drawn with now, in units. */
  pictureDepth: number
  /** The arrowheads that the stage draws for the connector, hidden ones aside. */
  heads: number
  /** How far the tip of the head lies from the outline of that picture, in units. */
  tipFromOutline: number
  /** Whether the middle of the head's base lies inside that outline: the head is then under the shape. */
  baseInside: boolean
}

/** The head at the end of `cuts` as the stage draws it, held against the picture that its shape has now. */
const headSeen = (page: Page): Promise<HeadSeen> =>
  page.evaluate(
    async ([outlines]) => {
      const { nodeFootprint, pointInOutline } = await import(/* @vite-ignore */ outlines)
      const { useDoc, bridge } = window.__app
      const node = useDoc.getState().doc.nodes.slab
      const outline = nodeFootprint(node) as Array<{ x: number; z: number }>
      const heads: Array<{ tip: { x: number; z: number }; base: { x: number; z: number } }> = []
      bridge.root.scene.getObjectByName('edge:cuts')?.traverse((thing: any) => {
        if (!thing.isMesh || thing.geometry?.type !== 'ConeGeometry') return
        for (let up = thing; up; up = up.parent) if (!up.visible) return
        thing.updateWorldMatrix(true, false)
        const tip = thing.localToWorld(thing.position.clone().set(0, 0, 0))
        const base = thing.localToWorld(thing.position.clone().set(0, -1, 0))
        const seenFromShape = (p: { x: number; z: number }) => ({ x: p.x - node.position.x, z: p.z - node.position.z })
        heads.push({ tip: seenFromShape(tip), base: seenFromShape(base) })
      })
      const toSegment = (p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number => {
        const along = { x: b.x - a.x, z: b.z - a.z }
        const length = along.x * along.x + along.z * along.z
        const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * along.x + (p.z - a.z) * along.z) / length))
        return Math.hypot(p.x - a.x - along.x * t, p.z - a.z - along.z * t)
      }
      const depths = outline.map((corner) => corner.z)
      return {
        pictureDepth: Math.max(...depths) - Math.min(...depths),
        heads: heads.length,
        tipFromOutline: heads.length === 1 ? Math.min(...outline.map((corner, at) => toSegment(heads[0].tip, corner, outline[(at + 1) % outline.length]))) : Number.NaN,
        baseInside: heads.length === 1 && pointInOutline(outline, heads[0].base),
      }
    },
    ['/src/geometry/outline.ts'],
  )

/** The tip of a head stands on the outline within the width of a line. */
const ON_THE_OUTLINE = 1.5

for (const mode of ['2d', '3d']) {
  test(`a connector ends on the picture of a set that came after the drawing was on the stage, and its arrowhead shows (${mode})`, async ({ page }) => {
    await markedForPacks(page)
    let letTheSetGo: () => void = () => undefined
    const asked = await packRoutes(page, new Promise((resolve) => (letTheSetGo = resolve)))
    const errors = await openApp(page, `sample=tiny&mode=${mode}`)
    await viewAtRest(page)
    await expect.poll(() => asked).toContain('/api/packs/quarry/iconSet')

    // The set is still on its way: the Icon tiles picture stands in, lower than its square, and the head ends on it.
    await layTheDrawing(page)
    await expect.poll(async () => (await headSeen(page)).heads).toBe(1)
    const standsIn = await headSeen(page)
    expect(standsIn.pictureDepth).toBeLessThan(70)
    expect(standsIn.tipFromOutline).toBeLessThan(ON_THE_OUTLINE)
    expect(standsIn.baseInside).toBe(false)

    // The set comes: the picture fills its square, and the head ends on that picture, none of it under the shape.
    letTheSetGo()
    await expect.poll(async () => (await headSeen(page)).pictureDepth).toBeGreaterThan(90)
    await expect.poll(async () => (await headSeen(page)).tipFromOutline).toBeLessThan(ON_THE_OUTLINE)
    expect(await headSeen(page)).toMatchObject({ heads: 1, baseInside: false })
    expect(errors).toEqual([])
  })
}
