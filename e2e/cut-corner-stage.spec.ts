import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/** Three pairs of one size: a box, a rounded box and a zone that say cut, each beside its round twin of the same radius. */
const PAIRS = [
  { kind: 'box', cut: 'n_cut_box', round: 'n_round_box', z: 0 },
  { kind: 'roundedBox', cut: 'n_cut_rounded', round: 'n_round_rounded', z: 260 },
  { kind: 'zone', cut: 'n_cut_zone', round: 'n_round_zone', z: 520 },
] as const
const SIZE = { width: 180, depth: 120 }
const RADIUS = 44
/** How far in from the corner, along both sides, a spot lies between the chord and the arc: inside the round twin, outside the cut. */
const BETWEEN = RADIUS * 0.4

const draw = (page: Page): Promise<void> =>
  page.evaluate(
    ({ pairs, size, radius }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Cut corners')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const { kind, cut, round, z } of pairs) {
        store.addNode({ id: cut, kind, layerId, x: 0, z, size, label: '', style: { radius, corner: 'cut' } })
        store.addNode({ id: round, kind, layerId, x: 300, z, size, label: '', style: { radius } })
      }
      window.__app.bridge.camera.fit('all', { animate: false })
    },
    { pairs: PAIRS, size: SIZE, radius: RADIUS },
  )

/**
 * How far past the line of the chord the bodies that the stage holds for a shape (the one it draws and the one the
 * pointer hits) reach in the squares of their corners: nought for a cut corner, 0.29 of the radius for a round one.
 */
const pastChord = (page: Page, id: string): Promise<number[]> =>
  page.evaluate(
    ({ id, size, radius }) => {
      type Body = { isMesh?: boolean; geometry?: { getAttribute(name: string): { count: number; getX(i: number): number; getZ(i: number): number } | undefined } }
      const reaches: number[] = []
      window.__app.bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Body) => {
        const at = object.isMesh ? object.geometry?.getAttribute('position') : undefined
        if (!at || at.count < 8) return
        let wide = 0
        let past = -Infinity
        for (let i = 0; i < at.count; i++) {
          const [x, z] = [Math.abs(at.getX(i)), Math.abs(at.getZ(i))]
          wide = Math.max(wide, x)
          past = Math.max(past, (x + z - (size.width / 2 + size.depth / 2 - radius)) * Math.SQRT1_2)
        }
        // A body spans the box of its shape; a name, a mark and a shadow do not.
        if (Math.abs(wide - size.width / 2) < 0.5) reaches.push(Math.round(past * 10) / 10)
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

/** How light the picture of the page is at each of some spots, 0 to 255. */
async function lightAt(page: Page, spots: Array<{ x: number; y: number }>): Promise<number[]> {
  const picture = await page.screenshot()
  return page.evaluate(
    async ({ png, spots }) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return spots.map(({ x, y }) => {
        const [r, g, b] = context.getImageData(Math.round(x), Math.round(y), 1, 1).data
        return (r + g + b) / 3
      })
    },
    { png: picture.toString('base64'), spots },
  )
}

const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])

for (const mode of ['3d', '2d'] as const) {
  test(`a box, a rounded box and a zone whose style says cut stand with corners cut straight in the ${mode} view, and a press beyond the chord misses them`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=${mode}`)
    await draw(page)
    await viewAtRest(page)

    // The body that is drawn and the body that the pointer hits both end at the chord; the round twin reaches past it.
    for (const { cut, round } of PAIRS) {
      const cutBodies = await pastChord(page, cut)
      expect(cutBodies.length).toBeGreaterThanOrEqual(2)
      for (const past of cutBodies) expect(past).toBeLessThanOrEqual(0.1)
      for (const past of cutBodies) expect(past).toBeGreaterThan(-6)
      const roundBodies = await pastChord(page, round)
      expect(roundBodies.length).toBeGreaterThanOrEqual(2)
      for (const past of roundBodies) expect(past).toBeGreaterThan(RADIUS * 0.29 - 6)
    }

    // The picture of the stage: between the chord and the arc the round box shows its top and the cut box what lies behind it.
    const [box] = PAIRS
    const [roundSpot, roundMiddle, cutSpot, cutMiddle] = await lightAt(page, [
      await cornerOnPage(page, box.round, BETWEEN),
      await cornerOnPage(page, box.round, SIZE.depth / 2),
      await cornerOnPage(page, box.cut, BETWEEN),
      await cornerOnPage(page, box.cut, SIZE.depth / 2),
    ])
    expect(Math.abs(roundSpot - roundMiddle)).toBeLessThan(25)
    expect(Math.abs(cutSpot - cutMiddle)).toBeGreaterThan(60)

    // A press between the chord and the arc picks the round twin and lands beside the cut one; further in it picks both.
    for (const { cut, round } of PAIRS.filter(({ kind }) => kind !== 'zone')) {
      const onRound = await cornerOnPage(page, round, BETWEEN)
      await page.mouse.click(onRound.x, onRound.y)
      expect(await selected(page)).toEqual([round])
      const besideCut = await cornerOnPage(page, cut, BETWEEN)
      await page.mouse.click(besideCut.x, besideCut.y)
      expect(await selected(page)).toEqual([])
      const insideCut = await cornerOnPage(page, cut, RADIUS * 0.75)
      await page.mouse.click(insideCut.x, insideCut.y)
      expect(await selected(page)).toEqual([cut])
      const insideRound = await cornerOnPage(page, round, RADIUS * 0.75)
      await page.mouse.click(insideRound.x, insideRound.y)
      expect(await selected(page)).toEqual([round])
    }
    expect(errors).toEqual([])
  })
}
