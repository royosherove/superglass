import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/** Three shapes of one size in a row: a box, a box whose style says a radius, and a rounded box. */
const SQUARE = 'n_square'
const ROUND = 'n_round'
const ROUNDED = 'n_rounded'
const SIZE = { width: 180, depth: 120 }
const RADIUS = 44
/** How far in from the corner of its box, along both sides, a spot is pressed: inside a square corner, outside the arc of a round one. */
const IN_FROM_CORNER = 7

const draw = (page: Page): Promise<void> =>
  page.evaluate(
    ({ square, round, rounded, size, radius }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Corners')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      store.addNode({ id: square, kind: 'box', layerId, x: 0, z: 0, size, label: '' })
      store.addNode({ id: round, kind: 'box', layerId, x: 300, z: 0, size, label: '', style: { radius } })
      store.addNode({ id: rounded, kind: 'roundedBox', layerId, x: 600, z: 0, size, label: '' })
      window.__app.bridge.camera.fit('all', { animate: false })
    },
    { square: SQUARE, round: ROUND, rounded: ROUNDED, size: SIZE, radius: RADIUS },
  )

/**
 * How far the bodies that the stage holds for a shape (the one it draws and the one the pointer hits) reach into
 * the square of a corner, measured from the centre of the arc of `radius` there: the radius at the most for a
 * round corner, the diagonal of that square for a square one.
 */
const reachIntoCorner = (page: Page, id: string): Promise<number[]> =>
  page.evaluate(
    ({ id, size, radius }) => {
      type Body = { isMesh?: boolean; geometry?: { getAttribute(name: string): { count: number; getX(i: number): number; getZ(i: number): number } | undefined } }
      const centre = { x: size.width / 2 - radius, z: size.depth / 2 - radius }
      const reaches: number[] = []
      window.__app.bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Body) => {
        const at = object.isMesh ? object.geometry?.getAttribute('position') : undefined
        if (!at || at.count < 8) return
        let wide = 0
        let reach = 0
        for (let i = 0; i < at.count; i++) {
          const [x, z] = [Math.abs(at.getX(i)), Math.abs(at.getZ(i))]
          wide = Math.max(wide, x)
          if (x > centre.x && z > centre.z) reach = Math.max(reach, Math.hypot(x - centre.x, z - centre.z))
        }
        // A body spans the box of its shape; a name, a mark and a shadow do not.
        if (Math.abs(wide - size.width / 2) < 0.5) reaches.push(Math.round(reach * 10) / 10)
      })
      return reaches
    },
    { id, size: SIZE, radius: RADIUS },
  )

/** Where a spot of the top of a shape is on the page: `inFrom` units in from the corner that lies furthest from the eye, along both sides. */
const cornerOnPage = (page: Page, id: string, inFrom: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ({ id, size, inFrom }) => {
      const { useDoc, bridge } = window.__app
      const node = useDoc.getState().doc.nodes[id] as { position: { x: number; z: number }; size: { height: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      // Past the far corner a line of sight meets nothing more of the shape.
      const east = node.position.x >= camera.position.x ? 1 : -1
      const south = node.position.z >= camera.position.z ? 1 : -1
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position
        .clone()
        .set(node.position.x + east * (size.width / 2 - inFrom), node.size.height, node.position.z + south * (size.depth / 2 - inFrom))
        .project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    { id, size: SIZE, inFrom },
  )

const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])

for (const mode of ['3d', '2d'] as const) {
  test(`a box whose style says a corner radius stands with round corners in the ${mode} view, and a press beside the arc misses it`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=${mode}`)
    await draw(page)
    await viewAtRest(page)

    // The body that is drawn and the body that the pointer hits both end at the arc; a plain box reaches its corner.
    const round = await reachIntoCorner(page, ROUND)
    expect(round.length).toBeGreaterThanOrEqual(2)
    for (const reach of round) expect(reach).toBeLessThanOrEqual(RADIUS)
    for (const reach of round) expect(reach).toBeGreaterThan(RADIUS - 6)
    const square = await reachIntoCorner(page, SQUARE)
    expect(square.length).toBeGreaterThanOrEqual(2)
    for (const reach of square) expect(reach).toBeGreaterThan(RADIUS * 1.3)

    // A press in the square of the corner: on the plain box it picks the box, on the box with the radius it lands beside the arc.
    const onSquare = await cornerOnPage(page, SQUARE, IN_FROM_CORNER)
    await page.mouse.click(onSquare.x, onSquare.y)
    expect(await selected(page)).toEqual([SQUARE])
    const besideArc = await cornerOnPage(page, ROUND, IN_FROM_CORNER)
    await page.mouse.click(besideArc.x, besideArc.y)
    expect(await selected(page)).toEqual([])
    // Further in, on the far side of the arc, the press picks it.
    const insideArc = await cornerOnPage(page, ROUND, RADIUS * 0.6)
    await page.mouse.click(insideArc.x, insideArc.y)
    expect(await selected(page)).toEqual([ROUND])
    expect(errors).toEqual([])
  })
}
