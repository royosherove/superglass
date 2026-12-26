import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The tab under the title of a zone in a saved SVG: a zone with the corners of its kind and a round zone, each with
 * its title on a tab, are saved with one plate as the first path of the zone, where the stage lays its plate, and a
 * browser that draws the file paints the plate apart from the floor. A zone without the tab is saved with none.
 * On a made-up drawing; the plates of the stage are read from the stage, those of the file from the file as drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROW = 'look.zoneTitle.tab'

/** The zones of the drawing: where each stands, how wide and deep it is, the corner radius that its style says, and whether its title goes on a tab. */
const ZONES = [
  { id: 'z_yard', label: 'Yard', x: 0, z: 0, width: 360, depth: 240, radius: undefined, tab: true },
  { id: 'z_pond', label: 'Pond', x: 460, z: 0, width: 360, depth: 240, radius: 80, tab: true },
  { id: 'z_field', label: 'Field', x: 0, z: 320, width: 360, depth: 240, radius: undefined, tab: false },
] as const

/** A box on the drawing, in its own units. */
interface Sides {
  west: number
  north: number
  east: number
  south: number
}

/** Lays the made-up drawing with the store's own steps and selects the zones whose title goes on a tab. */
const layDrawing = (page: Page) =>
  page.evaluate((zones) => {
    const { useDoc, useUI, runCommand } = window.__app
    useDoc.getState().newDocument('Farm')
    const store = useDoc.getState()
    const layerId = store.doc.layers[0].id
    for (const { id, label, x, z, width, depth, radius } of zones) {
      store.addNode({ id, layerId, kind: 'zone', x, z, label, size: { width, depth }, style: radius === undefined ? {} : { radius } })
    }
    runCommand('view.fit')
    useUI.getState().select({ nodeIds: zones.filter((zone) => zone.tab).map((zone) => zone.id), edgeIds: [] })
  }, ZONES)

/** The plates under titles that the stage holds now, each by its zone, as boxes on the drawing. */
const platesOnStage = (page: Page): Promise<Record<string, Sides>> =>
  page.evaluate((zones) => {
    type Piece = { name: string; getWorldPosition: (into: object) => { x: number; z: number }; geometry: { getAttribute: (name: string) => { count: number; getX: (at: number) => number; getY: (at: number) => number } } }
    const root = window.__app.bridge.root!
    const found: Record<string, Sides> = {}
    root.scene.updateMatrixWorld(true)
    root.scene.traverse((thing: unknown) => {
      const piece = thing as Piece
      if (piece.name !== 'title-tab') return
      const middle = piece.getWorldPosition(root.camera.position.clone())
      const zone = zones.find(({ x, z }) => Math.hypot(x - middle.x, z - middle.z) < 1)
      if (!zone) return
      const at = piece.geometry.getAttribute('position')
      const corners = Array.from({ length: at.count }, (_, corner) => ({ x: middle.x + at.getX(corner), z: middle.z - at.getY(corner) }))
      found[zone.id] = { west: Math.min(...corners.map((p) => p.x)), north: Math.min(...corners.map((p) => p.z)), east: Math.max(...corners.map((p) => p.x)), south: Math.max(...corners.map((p) => p.z)) }
    })
    return found
  }, ZONES)

const savedSvg = (page: Page): Promise<string> => page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg')).blob.text())

/** A zone of a saved SVG as a browser draws it. */
interface Saved {
  /** How many outlines the zone is drawn with. */
  paths: number
  /** The box of its first outline, on the drawing. */
  first: Sides
  /** What its first outline says of its paint. */
  paint: { fill: string | null; strength: string | null; line: string | null }
  /** The colour that the browser paints just inside the south-east corner of that first outline, and at the middle of the zone. */
  inCorner: number[]
  atMiddle: number[]
}

/** The zones of a saved SVG, read from the file as this browser lays it out and paints it. */
const zonesOfFile = (page: Page, svg: string): Promise<Record<string, Saved>> =>
  page.evaluate(
    async ({ file, zones }) => {
      const holder = document.createElement('div')
      holder.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;overflow:hidden;opacity:0;pointer-events:none'
      holder.append(document.importNode(new DOMParser().parseFromString(file, 'image/svg+xml').documentElement, true))
      document.body.append(holder)
      const drawing = holder.querySelector('svg')!
      const [left, top, wide] = drawing.getAttribute('viewBox')!.split(/\s+/).map(Number)
      const image = new Image()
      image.src = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' }))
      await image.decode()
      const canvas = document.createElement('canvas')
      const scale = 2
      canvas.width = image.naturalWidth * scale
      canvas.height = image.naturalHeight * scale
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const paintedAt = (x: number, z: number): number[] => Array.from(context.getImageData(Math.round(((x - left) * canvas.width) / wide), Math.round(((z - top) * canvas.width) / wide), 1, 1).data)
      const found: Record<string, Saved> = {}
      for (const zone of zones) {
        const group = holder.querySelector(`g[data-id="${zone.id}"]`)!
        const paths = Array.from(group.querySelectorAll(':scope > path')) as SVGPathElement[]
        const box = paths[0].getBBox()
        const first = { west: zone.x + box.x, north: zone.z + box.y, east: zone.x + box.x + box.width, south: zone.z + box.y + box.height }
        found[zone.id] = {
          paths: paths.length,
          first,
          paint: { fill: paths[0].getAttribute('fill'), strength: paths[0].getAttribute('fill-opacity'), line: paths[0].getAttribute('stroke') },
          inCorner: paintedAt(first.east - 3, first.south - 3),
          atMiddle: paintedAt(zone.x, zone.z),
        }
      }
      holder.remove()
      return found
    },
    { file: svg, zones: ZONES },
  )

test('a saved SVG lays the tab under the title of a zone where the stage lays it, and a browser paints it apart from the floor', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await layDrawing(page)
  await viewAtRest(page)
  await page.evaluate((row) => window.__app.runCommand(row), ROW)
  await expect.poll(async () => Object.keys(await platesOnStage(page)).sort()).toEqual(['z_pond', 'z_yard'])
  const onStage = await platesOnStage(page)

  const inFile = await zonesOfFile(page, await savedSvg(page))
  for (const id of ['z_yard', 'z_pond'] as const) {
    const [stage, file] = [onStage[id], inFile[id]]
    // The tab, the wall and the floor; the tab first, filled in the colour of the zone and see-through, with no line.
    expect(file.paths, id).toBe(3)
    expect(file.paint.fill, id).toMatch(/^#[0-9a-f]{6}$/)
    expect(Number(file.paint.strength), id).toBeGreaterThan(0)
    expect(Number(file.paint.strength), id).toBeLessThan(1)
    expect(file.paint.line, id).toBeNull()
    // It begins where the stage's begins, at the free edge of the floor; east and south each plate ends past its own words, as its drawer measures them.
    expect(Math.abs(file.first.west - stage.west), id).toBeLessThan(0.05)
    expect(Math.abs(file.first.north - stage.north), id).toBeLessThan(0.05)
    expect(Math.abs(file.first.east - stage.east), id).toBeLessThan(8)
    expect(Math.abs(file.first.south - stage.south), id).toBeLessThan(4)
    expect(file.inCorner, id).not.toEqual(file.atMiddle)
  }
  // A zone without the tab is its wall and its floor: its first outline is the wall, round the whole zone.
  const field = ZONES[2]
  expect(inFile.z_field.paths).toBe(2)
  expect(inFile.z_field.first.east - inFile.z_field.first.west).toBeCloseTo(field.width, 1)
  expect(errors).toEqual([])
})
