import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, pictureAtRest, settled } from './helpers.ts'

/**
 * The glowing edge of a layer's sheet (`sheetGlow` of a layer in a drawing file), in the 3D view. A drawing of
 * three layers with a shape on each: Pier says nothing and is the layer in hand, Shed says 1, Crane is outline
 * only and says 0.4. The page lays no handle for the reader of files, so the word is laid on the layers of the
 * drawing in hand, where that reader puts it. The picture is the one that the app saves as PNG.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** The glowing edge that each layer says, by the layer's name; a layer that is not named says none. */
type Edges = Readonly<Record<string, number>>

/**
 * The widths of the lines of a sheet in screen pixels, as src/scene/stage/sheets/palette.ts says them (a browser
 * case cannot read that file): the border and the line of light of the layer in hand, the border of another
 * sheet, the striped line of a sheet that is outline only, and of a glowing edge its core and the widest band of
 * its falloff.
 */
const WIDTHS = { inHand: 4, inHandLight: 13, other: 1, outlineOnly: 2, edgeCore: 2, edgeReach: 12 } as const

const SHED = { Shed: 1 }
const CRANE = { Crane: 0.4 }
const NONE = {}

/** Makes the drawing: three layers bottom to top, a shape on each, the lowest in hand. */
const makeDrawing = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useDoc.getState().newDocument('Harbour')
    const store = useDoc.getState()
    const pier = store.doc.layers[0].id
    const shed = store.addLayer({ relativeTo: pier, where: 'above', name: 'Shed' })
    const crane = store.addLayer({ relativeTo: shed, where: 'above', name: 'Crane' })
    store.updateLayer(pier, { name: 'Pier' })
    for (const [at, layerId] of [pier, shed, crane].entries()) store.addNode({ layerId, x: at * 160, z: at * 80 })
    store.apply((doc: { layers: { id: string; outlineOnly?: true }[] }) => {
      doc.layers.find((layer) => layer.id === crane)!.outlineOnly = true
    })
    useUI.getState().setActiveLayer(pier)
  })

/** Lays those glowing edges on the layers of the drawing in hand, and takes the word off every other layer. */
const layEdges = async (page: Page, edges: Edges): Promise<void> => {
  await page.evaluate((said) => {
    window.__app.useDoc.getState().apply((doc: { layers: { name: string; sheetGlow?: number }[] }) => {
      for (const layer of doc.layers) {
        if (said[layer.name] > 0) layer.sheetGlow = said[layer.name]
        else delete layer.sheetGlow
      }
    })
  }, edges)
  await settled(page)
}

/** Keeps the picture that the app saves as PNG now under a name on the page, as its pixels. */
const keepPicture = (page: Page, name: string): Promise<void> =>
  page.evaluate(async (under) => {
    const bitmap = await createImageBitmap((await window.__app.exportApi.exportDiagram('png', { width: 1280, height: 800, scale: 1 })).blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const pen = canvas.getContext('2d', { willReadFrequently: true })!
    pen.drawImage(bitmap, 0, 0)
    const kept = ((window as unknown as { edgePictures?: Record<string, Uint8ClampedArray> }).edgePictures ??= {})
    kept[under] = pen.getImageData(0, 0, canvas.width, canvas.height).data
  }, name)

/**
 * Two pictures of one drawing differ in fewer pixels than this, of 1,024,000: none on a quiet graphics card, a
 * handful of edge pixels on a busy one, a few hundred while a drawing that was just made still arrives. The line
 * of light of one sheet of this drawing is several thousand.
 */
const UNSETTLED = 1000

/** Which sheets have a line of light while the stage is drawn as a picture is, bottom to top. */
const lightInAPicture = async (page: Page): Promise<boolean[]> => {
  await page.evaluate(() => window.__app.useUI.setState({ exporting: true }))
  await settled(page)
  const light = (await sheets(page)).map((sheet) => sheet.light !== null)
  await page.evaluate(() => window.__app.useUI.setState({ exporting: false }))
  await settled(page)
  return light
}

/** How many pixels two kept pictures differ in. */
const apart = (page: Page, one: string, other: string): Promise<number> =>
  page.evaluate(
    ([a, b]) => {
      const kept = (window as unknown as { edgePictures: Record<string, Uint8ClampedArray> }).edgePictures
      const [first, second] = [kept[a], kept[b]]
      if (first.length !== second.length) return -1
      let count = 0
      for (let at = 0; at < first.length; at += 4) if ([0, 1, 2, 3].some((channel) => first[at + channel] !== second[at + channel])) count++
      return count
    },
    [one, other],
  )

interface SheetParts {
  layer: string
  inHand: boolean
  borderWidth: number
  /**
   * The light under the border, the line of light of the layer in hand or the widest band of a glowing edge: its
   * width, and whether it is striped; null where the sheet has none.
   */
  light: { width: number; striped: boolean } | null
  /** The core of a glowing edge, on the border: its width; null where the sheet has none. */
  core: number | null
}

/** The sheets on the stage by the names of their parts, bottom to top. */
const sheets = (page: Page): Promise<SheetParts[]> =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const layers: { id: string; name: string }[] = useDoc.getState().doc.layers
    const found: SheetParts[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'layer-sheet') return
      // oxlint-disable-next-line typescript/no-explicit-any
      const part = (name: string) => o.children.find((child: any) => child.name === name)
      const light = part('sheet-glow') ?? part('sheet-halo')
      found.push({
        layer: layers.find((layer) => layer.id === o.userData.layerId)?.name ?? '',
        inHand: o.userData.active === true,
        borderWidth: part('sheet-border').material.linewidth,
        light: light ? { width: light.material.linewidth, striped: Boolean(light.material.dashed) } : null,
        core: part('sheet-core')?.material.linewidth ?? null,
      })
    })
    return layers.flatMap((layer) => found.filter((sheet) => sheet.layer === layer.name))
  })

test('a layer that says a glowing edge has a line of light along its sheet in the saved picture and on the stage, and the layer in hand keeps its wide border', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await makeDrawing(page)
  // The page stands still: the view is at rest and nothing of the new drawing is still arriving.
  await pictureAtRest(page)

  // The drawing that never said the word, twice: what two pictures of one drawing differ in.
  await keepPicture(page, 'never')
  await keepPicture(page, 'never again')
  expect(await apart(page, 'never', 'never again'), 'two pictures of one drawing').toBeLessThan(UNSETTLED)

  // The word on one layer alone, then taken off: the picture changes with it and comes back to what it was.
  for (const [name, edges] of [
    ['shed', SHED],
    ['crane', CRANE],
  ] as const) {
    await layEdges(page, edges)
    await keepPicture(page, name)
    // As a picture is drawn, the line of light is on that sheet and on no other: no sheet is in hand there.
    expect(await lightInAPicture(page)).toEqual([false, name === 'shed', name === 'crane'])
    await layEdges(page, NONE)
    await keepPicture(page, `${name} off`)
    expect(await lightInAPicture(page)).toEqual([false, false, false])
    expect(await apart(page, name, `${name} off`), `pixels of the glowing edge of ${name}`).toBeGreaterThan(2 * UNSETTLED)
    expect(await apart(page, `${name} off`, 'never'), `${name}: the word taken off against the drawing that never said it`).toBeLessThan(UNSETTLED)
  }

  // Both words together: in a picture the two sheets that say one have their line of light, the third has none.
  await layEdges(page, { ...SHED, ...CRANE })
  expect(await lightInAPicture(page)).toEqual([false, true, true])

  // On the stage: the layer in hand keeps its border and its own line of light beside the glowing neighbour.
  await expect
    .poll(() => sheets(page))
    .toEqual([
      { layer: 'Pier', inHand: true, borderWidth: WIDTHS.inHand, light: { width: WIDTHS.inHandLight, striped: false }, core: null },
      { layer: 'Shed', inHand: false, borderWidth: WIDTHS.other, light: { width: WIDTHS.edgeReach, striped: false }, core: WIDTHS.edgeCore },
      { layer: 'Crane', inHand: false, borderWidth: WIDTHS.outlineOnly, light: { width: WIDTHS.edgeReach, striped: true }, core: WIDTHS.edgeCore },
    ])
  await layEdges(page, NONE)
  await expect.poll(async () => (await sheets(page)).map((sheet) => sheet.light !== null)).toEqual([true, false, false])
  expect(errors).toEqual([])
})
