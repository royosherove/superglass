import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * The title of a round zone on a tab: a zone with the corners of its kind, one with a large corner radius, a pill
 * and a circle each show one plate under their title once the command is picked, in the flat view and in 3D, and
 * no corner of a plate leaves the outline of its zone. On a made-up drawing; the plates are read from the stage.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROW = 'look.zoneTitle.tab'

/** The zones of the drawing: where each stands, how wide and deep it is and the corner radius that its style says. */
const ZONES = [
  { id: 'z_yard', label: 'Yard', x: 0, z: 0, width: 360, depth: 240, radius: undefined },
  { id: 'z_pond', label: 'Pond', x: 460, z: 0, width: 360, depth: 240, radius: 60 },
  { id: 'z_track', label: 'Track', x: 0, z: 320, width: 360, depth: 140, radius: 70 },
  { id: 'z_well', label: 'Well', x: 460, z: 320, width: 220, depth: 220, radius: 110 },
] as const

/** Lays the made-up drawing with the store's own steps and selects its zones. */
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
    useUI.getState().select({ nodeIds: zones.map((zone) => zone.id), edgeIds: [] })
  }, ZONES)

interface Plate {
  /** The zone whose middle the plate is laid from. */
  zone: string
  /** How many corners its piece has. */
  corners: number
  /** How far the corner of its piece that lies furthest out leaves the outline of the zone: nothing for a plate inside it. */
  leaves: number
}

/** The plates under titles that the stage holds now. */
const platesOnStage = (page: Page): Promise<Plate[]> =>
  page.evaluate((zones) => {
    type Piece = { name: string; getWorldPosition: (into: object) => { x: number; z: number }; geometry: { getAttribute: (name: string) => { count: number; getX: (at: number) => number; getY: (at: number) => number } } }
    const { useDoc, bridge } = window.__app
    const root = bridge.root!
    const nodes = useDoc.getState().doc.nodes as Record<string, { position: { x: number; z: number } }>
    const found: Plate[] = []
    root.scene.updateMatrixWorld(true)
    root.scene.traverse((thing: unknown) => {
      const piece = thing as Piece
      if (piece.name !== 'title-tab') return
      const middle = piece.getWorldPosition(root.camera.position.clone())
      const zone = zones.find(({ id }) => Math.hypot(nodes[id].position.x - middle.x, nodes[id].position.z - middle.z) < 1)
      if (!zone) return void found.push({ zone: 'none', corners: 0, leaves: Number.POSITIVE_INFINITY })
      // The outline of a zone is round by the radius that its style says, at most half its short side; with none said, by the 14 of its kind.
      const round = Math.min(zone.radius ?? 14, zone.width / 2, zone.depth / 2)
      const at = piece.geometry.getAttribute('position')
      let leaves = 0
      for (let corner = 0; corner < at.count; corner++) {
        const beside = (from: number, long: number): number => Math.max(Math.abs(from) - (long / 2 - round), 0)
        leaves = Math.max(leaves, Math.hypot(beside(at.getX(corner), zone.width), beside(at.getY(corner), zone.depth)) - round)
      }
      found.push({ zone: zone.id, corners: at.count, leaves })
    })
    return found.sort((a, b) => a.zone.localeCompare(b.zone))
  }, ZONES)

for (const mode of ['2d', '3d']) {
  test(`a zone with the corners of its kind, a round zone, a pill and a circle each lay their title on one plate that stays inside their outline (${mode})`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=${mode}&shell=full`)
    await layDrawing(page)
    await viewAtRest(page)
    expect(await platesOnStage(page)).toEqual([])

    await page.evaluate((row) => window.__app.runCommand(row), ROW)
    await expect.poll(async () => (await platesOnStage(page)).map((plate) => plate.zone)).toEqual(['z_pond', 'z_track', 'z_well', 'z_yard'])
    const plates = await platesOnStage(page)
    for (const plate of plates) {
      expect(plate.corners, plate.zone).toBeGreaterThanOrEqual(4)
      expect(plate.leaves, plate.zone).toBeLessThan(0.01)
    }

    // The same row takes all four off again.
    await page.evaluate((row) => window.__app.runCommand(row), ROW)
    await expect.poll(() => platesOnStage(page)).toEqual([])
    expect(errors).toEqual([])
  })
}
