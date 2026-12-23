import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * After a fit in the 3D view no name of a layer stands under the legend's card at the foot of the stage, where
 * it could be neither read nor pressed: the drawing is framed beside the card. A person opens "Layered system" in
 * a window of 1280 x 720; the drawing then gets more layers on one storey, Bay 1 to Bay 12 or further, whose
 * names stand as one column that reaches down to the card. A column draws twelve names and, where it leaves
 * names out, one plate that counts them.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const CLASSIC = 'sample=layered-system&mode=3d'
const INTERFACES = { classic: CLASSIC, simple: `${CLASSIC}&shell=lean` }
const BAYS = 12

type Box = [left: number, top: number, right: number, bottom: number]
interface Pose {
  position: number[]
  target: number[]
}

/** Puts every layer of the drawing on one storey, this many in all, each named Bay and its number. */
const baysOnOneStorey = (page: Page, bays = BAYS): Promise<void> =>
  page.evaluate((bays) => {
    const { useDoc } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    for (let at = doc.layers.length; at < bays; at++) doc.layers.push({ ...doc.layers[0], id: `shelf${at}` })
    doc.layers.forEach((layer: { name: string; beside?: boolean }, at: number) => {
      layer.name = `Bay ${at + 1}`
      if (at > 0) layer.beside = true
    })
    useDoc.getState().setDocument(doc)
  }, bays)

const atRest = async (page: Page): Promise<void> => {
  await viewAtRest(page)
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
}

const fit = async (page: Page): Promise<void> => {
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await atRest(page)
}

/** The name plates that the stage draws, lowest first: the layer of each and its box on the page. */
const names = (page: Page) =>
  page.evaluate(() => {
    const { scene, camera, gl } = window.__app.bridge.root
    const canvas = gl.domElement.getBoundingClientRect()
    const found: { layer: string; box: number[] }[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab' && o.name !== 'sheet-more') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const { width, height, layerId } = o.userData
      const corners = [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => {
        const p = o.position.clone().set(x, y, 0).applyMatrix4(o.matrixWorld).project(camera)
        return [canvas.left + ((p.x + 1) / 2) * canvas.width, canvas.top + ((1 - p.y) / 2) * canvas.height]
      })
      const across = corners.map((corner) => corner[0])
      const down = corners.map((corner) => corner[1])
      found.push({ layer: layerId ?? '', box: [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)] })
    })
    return found.sort((a, b) => b.box[3] - a.box[3])
  }) as Promise<{ layer: string; box: Box }[]>

const legendCard = async (page: Page): Promise<Box> => {
  const box = await page.getByTestId('legend').boundingBox()
  if (!box) throw new Error('the legend is on the page')
  return [box.x, box.y, box.x + box.width, box.y + box.height]
}

const meets = (a: Box, b: Box): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

const pose = (page: Page): Promise<Pose> =>
  page.evaluate(() => {
    const { position, target } = window.__app.bridge.camera.getPose()
    return { position: [...position], target: [...target] }
  })

/** How far two poses are apart, in units of the drawing: the most along any axis, of where the camera stands and of where it looks. */
const apart = (a: Pose, b: Pose): number => Math.max(...(['position', 'target'] as const).flatMap((part) => a[part].map((at, axis) => Math.abs(at - b[part][axis]))))

const inHand = (page: Page): Promise<string> => page.evaluate(() => window.__app.useUI.getState().activeLayerId as string)

/** The column of twelve names after a fit, with the legend's card on the page: in the simple interface it stands once the shapes show something. */
async function columnFitted(page: Page, query: string, bays = BAYS): Promise<void> {
  await openApp(page, query)
  if (query !== CLASSIC) await page.keyboard.press('9')
  await baysOnOneStorey(page, bays)
  await fit(page)
  await expect.poll(async () => (await names(page)).length).toBe(Math.min(bays, BAYS + 1))
  await fit(page)
}

for (const [ui, query] of Object.entries(INTERFACES)) {
  test(`in the ${ui} interface no name of the column stands under the legend's card after a fit, and the lowest takes a press`, async ({ page }) => {
    await columnFitted(page, query)
    const card = await legendCard(page)
    const drawn = await names(page)
    for (const name of drawn) expect(meets(name.box, card), `the name of ${name.layer} at ${name.box.map(Math.round)} and the card at ${card.map(Math.round)}`).toBe(false)
    // A click on the second lowest name and then on the lowest: each takes its layer in hand.
    for (const name of [drawn[1], drawn[0]]) {
      await page.mouse.click((name.box[0] + name.box[2]) / 2, (name.box[1] + name.box[3]) / 2)
      await expect.poll(() => inHand(page), { message: `a click on the name of ${name.layer}` }).toBe(name.layer)
    }
  })

  test(`in the ${ui} interface another choice of what the shapes show changes the card and moves the drawing by nothing`, async ({ page }) => {
    await columnFitted(page, query)
    const before = { pose: await pose(page), card: await legendCard(page) }
    await page.keyboard.press('9')
    await expect.poll(() => legendCard(page)).not.toEqual(before.card)
    await atRest(page)
    expect(await pose(page)).toEqual(before.pose)
  })
}

for (const bays of [30, 200]) {
  test(`a column of ${bays} layers stands clear of the card after a fit, the plate that counts the names left out too`, async ({ page }) => {
    await columnFitted(page, CLASSIC, bays)
    const card = await legendCard(page)
    const drawn = await names(page)
    expect(drawn.filter((name) => name.layer === '')).toHaveLength(1)
    for (const name of drawn) expect(meets(name.box, card), `the plate of ${name.layer || 'the count'} at ${name.box.map(Math.round)} and the card at ${card.map(Math.round)}`).toBe(false)
  })
}

test('a drawing opened from a file stands clear of the card once the view rests, with no fit asked', async ({ page }) => {
  await openApp(page, CLASSIC)
  await baysOnOneStorey(page)
  const file = await page.evaluate(async () => {
    const out = await window.__app.exportApi.exportDiagram('json', {})
    const blob = out instanceof Blob ? out : ((out as { blob?: Blob; data?: Blob }).blob ?? (out as { data: Blob }).data)
    return blob.text()
  })
  await openApp(page, 'sample=tiny&mode=3d')
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('menuitem', { name: /^Open diagram(?! in a new tab)/ }).click()
  await (await chooser).setFiles({ name: 'Twelve bays.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file) })
  await expect.poll(async () => (await names(page)).length, { timeout: 30_000 }).toBe(BAYS)
  await atRest(page)
  const card = await legendCard(page)
  for (const name of await names(page)) expect(meets(name.box, card), `the name of ${name.layer} at ${name.box.map(Math.round)}`).toBe(false)
})

test('a drawing whose names stand clear opens where it always did', async ({ page }) => {
  const opens = { [INTERFACES.classic]: { position: [1366.409, 1514.894, 1978.31], target: [39.381, -105.108, 83.118] }, [INTERFACES.simple]: { position: [1389.292, 1545.773, 2010.627], target: [38.703, -102.992, 81.785] } }
  for (const [query, where] of Object.entries(opens)) {
    await openApp(page, query)
    await atRest(page)
    const stands = await pose(page)
    for (const part of ['position', 'target'] as const) stands[part].forEach((at, axis) => expect(at, `${part} ${axis} with ${query}`).toBeCloseTo(where[part][axis], 2))
  }
})

test('a picture of the stage as it shows is not framed beside a card that is not in it, and the camera stands where it stood after it', async ({ page }) => {
  await columnFitted(page, CLASSIC)
  const before = await pose(page)
  const drawn = await page.evaluate(async () => {
    const { blob } = await window.__app.exportApi.exportDiagram('png', { width: 1280, height: 720, scale: 1, framing: 'view' })
    const image = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const at = (y * image.width + x) * 4
        if (data[at] === data[0] && data[at + 1] === data[1] && data[at + 2] === data[2]) continue
        box.left = Math.min(box.left, x)
        box.top = Math.min(box.top, y)
        box.right = Math.max(box.right, x + 1)
        box.bottom = Math.max(box.bottom, y + 1)
      }
    }
    return box
  })
  // The box of what the picture draws where a fit knows no card: within an edge's pixel or two of it.
  const framedForTheWholeStage = { left: 85, top: 95, right: 1121, bottom: 636 }
  for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(drawn[side] - framedForTheWholeStage[side]), `the ${side} side at ${drawn[side]}`).toBeLessThanOrEqual(2)
  await atRest(page)
  expect(await pose(page)).toEqual(before)
})

test('the pose of a fit beside the card, set again after the card changed, is still the automatic framing: a window of another size fits again', async ({ page }) => {
  // "Layered system" seen square to the south: the name of its lowest layer hangs toward the card, and the fit frames the drawing beside it.
  await openApp(page, CLASSIC)
  await page.evaluate(() => window.__app.bridge.camera.orbitBy(-35, 0, { animate: false }))
  await fit(page)
  const card = await legendCard(page)
  for (const name of await names(page)) expect(meets(name.box, card), `the name of ${name.layer}`).toBe(false)
  const fitted = await pose(page)
  await page.keyboard.press('9')
  await expect.poll(() => legendCard(page)).not.toEqual(card)
  await atRest(page)
  await page.evaluate((to) => window.__app.bridge.camera.setPose({ ...window.__app.bridge.camera.getPose(), ...to }, { animate: false }), fitted)
  await atRest(page)
  expect(apart(await pose(page), fitted)).toBeLessThan(0.001)
  expect(await page.evaluate(() => window.__app.bridge.camera.framingIsAutomatic?.())).toBe(true)
  // A view that a person placed stays where it is in a window of another size; the automatic framing follows the window.
  await page.setViewportSize({ width: 1180, height: 700 })
  await expect.poll(async () => apart(await pose(page), fitted)).toBeGreaterThan(1)
})
