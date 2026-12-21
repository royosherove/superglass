import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * "Show this layer and those beneath" at a layer that shares its storey. A person opens "Layered system" in a
 * window of 1280 x 720 and the drawing is then made over: bottom to top Cellar, Yard, Barn beside Yard and far to
 * the east of it, and Loft above the two. A press held on the row of Yard, and then of Barn, keeps both of them
 * on the stage and takes Loft away; let go on the pin, the view stays and the status bar names the layer beside;
 * and a zoom down through the stack makes them ghosts together.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** How far east of where it stood every shape of Barn is laid. */
const EAST = 2400

type Ids = { Cellar: string; Yard: string; Barn: string; Loft: string }

async function farm(page: Page): Promise<Ids> {
  const ids = await page.evaluate((east) => {
    const { useDoc, runCommand } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    const [cellar, yard, barn] = doc.layers
    cellar.name = 'Cellar'
    yard.name = 'Yard'
    barn.name = 'Barn'
    barn.beside = true
    const nodes = Object.values(doc.nodes) as { id: string; layerId: string; position: { x: number } }[]
    for (const node of nodes) if (node.layerId === barn.id) node.position.x += east
    doc.layers.push({ ...structuredClone(yard), id: 'loft', name: 'Loft' })
    doc.nodes.lamp = { ...structuredClone(nodes.find((node) => node.layerId === yard.id)!), id: 'lamp', layerId: 'loft' }
    useDoc.getState().setDocument(doc)
    runCommand('view.fit')
    return { Cellar: cellar.id, Yard: yard.id, Barn: barn.id, Loft: 'loft' }
  }, EAST)
  await viewAtRest(page)
  return ids
}

/** What the stage holds: the names that are drawn, and the layers that it counts as not there or as ghosts, by their names. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc, useUI } = window.__app
    const { layers } = useDoc.getState().doc
    const named = (id: string) => layers.find((layer: { id: string }) => layer.id === id)?.name as string
    const ghosts = (useUI.getState().ghostLayerIds as string[]).map(named).sort()
    const names: string[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      names.push(named(o.userData.layerId))
    })
    return { names: names.filter((name) => !ghosts.includes(name)).sort(), ghosts }
  })

const cut = (page: Page) => page.evaluate(() => (({ layerCutId, layerCutHeldId }) => ({ pinned: layerCutId as string | null, held: layerCutHeldId as string | null }))(window.__app.useUI.getState()))
const hint = (page: Page) => page.locator('.chrome-status__hint')
const row = (page: Page, id: string) => page.locator(`.layers__list [data-layer-row="${id}"]`)

/** Presses the name in a row and holds it until the cut is there. */
async function hold(page: Page, id: string): Promise<void> {
  const box = (await row(page, id).locator('.layers__name').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 })
  await page.mouse.down()
  await expect.poll(async () => (await cut(page)).held, { message: 'a press held on the row' }).toBe(id)
}

test('a press held on either layer of a storey keeps both on the stage, and the pin and the status bar say so', async ({ page }) => {
  const errors = await openApp(page, 'sample=layered-system&mode=3d')
  const ids = await farm(page)
  await expect.poll(async () => (await onStage(page)).names).toEqual(['Barn', 'Cellar', 'Loft', 'Yard'])

  // Held on the first layer of the storey: its mate stays, the layer above goes.
  await hold(page, ids.Yard)
  await expect.poll(async () => await onStage(page), { message: 'held on Yard' }).toEqual({ names: ['Barn', 'Cellar', 'Yard'], ghosts: ['Loft'] })
  await expect(hint(page)).toHaveText('Showing Yard, Barn and the layer beneath. Let go to show everything.')
  await page.mouse.up()
  await expect.poll(async () => await onStage(page), { message: 'let go' }).toEqual({ names: ['Barn', 'Cellar', 'Loft', 'Yard'], ghosts: [] })

  // Held on the mate: the same three, and letting go on the pin keeps the view.
  await hold(page, ids.Barn)
  await expect.poll(async () => await onStage(page), { message: 'held on Barn' }).toEqual({ names: ['Barn', 'Cellar', 'Yard'], ghosts: ['Loft'] })
  await expect(hint(page)).toHaveText('Showing Barn, Yard and the layer beneath. Let go to show everything.')
  const pin = (await page.locator(`.layers__pin--row[data-layer-pin="${ids.Barn}"]`).boundingBox())!
  await page.mouse.move(pin.x + pin.width / 2, pin.y + pin.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => await cut(page)).toEqual({ pinned: ids.Barn, held: null })
  await expect.poll(async () => await onStage(page), { message: 'pinned at Barn' }).toEqual({ names: ['Barn', 'Cellar', 'Yard'], ghosts: ['Loft'] })
  await page.mouse.move(640, 420, { steps: 3 })
  await expect(hint(page)).toHaveText('Showing Barn, Yard and the layer beneath. Esc shows everything.')

  // In the pane the rule line stands over the topmost row of the storey alone, and the row of the mate is not muted.
  await expect(page.locator('.layers__list .has-cut-rule')).toHaveCount(1)
  await expect(row(page, ids.Barn)).toHaveClass(/has-cut-rule/)
  await expect(row(page, ids.Yard)).not.toHaveClass(/is-cut\b/)
  await expect(row(page, ids.Loft)).toHaveClass(/is-cut\b/)
  expect(await row(page, ids.Barn).getAttribute('aria-label')).toContain('only this layer with Yard on the same floor and those beneath them are showing')
  expect(errors).toEqual([])
})

test('in the simple interface the sentence of a pinned cut stands whole to its way out, with one layer beside and with several', async ({ page }) => {
  const errors = await openApp(page, 'sample=layered-system&mode=3d&shell=lean')
  const ids = await farm(page)
  const says = page.locator('.lean-foot__says')
  // Whole as the foot line itself asks it: neither the sentence nor a box of its words ends early.
  const endsEarly = () => says.evaluate((sentence) => [sentence, ...sentence.querySelectorAll('*')].some((box) => box.scrollWidth > box.clientWidth))
  await page.evaluate((id) => {
    window.__app.useUI.getState().setActiveLayer(id)
    window.__app.runCommand('layer.cut')
  }, ids.Yard)
  await expect.poll(async () => await cut(page)).toEqual({ pinned: ids.Yard, held: null })
  await page.mouse.move(640, 420, { steps: 3 })
  await expect(says).toHaveText('Showing Yard, Barn and the layer beneath. Esc shows everything.')
  await expect.poll(endsEarly, { message: 'one layer beside' }).toBe(false)

  // Loft comes down beside the two: several layers beside are counted.
  await page.evaluate(() => {
    const { useDoc } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    doc.layers[3].beside = true
    useDoc.getState().setDocument(doc)
  })
  await expect(says).toHaveText('Showing Yard, 2 layers beside it and 1 beneath. Esc shows everything.')
  await expect.poll(endsEarly, { message: 'several layers beside' }).toBe(false)
  expect(errors).toEqual([])
})

/** The way out of the foot line's sentence: its words, whether its box holds them and ends inside the sentence's box, and whether what stands before it is cut. */
const wayOut = (page: Page) =>
  page.evaluate(() => {
    const says = document.querySelector<HTMLElement>('.lean-foot__says')!
    const [before, way] = [says.querySelector<HTMLElement>('.lean-foot__before'), says.querySelector<HTMLElement>('.lean-foot__way')]
    if (!before || !way) return null
    const [box, line] = [way.getBoundingClientRect(), says.getBoundingClientRect()]
    return { says: way.textContent, whole: box.width > 0 && way.scrollWidth <= way.clientWidth && box.right <= line.right + 0.5, beforeIsCut: before.scrollWidth > before.clientWidth }
  })

/** Pins the cut at the topmost layer, which has no layer beside it, under a name of its own. */
async function pinAtLoft(page: Page, name: string): Promise<void> {
  await page.evaluate((name) => {
    const { useDoc, useUI, runCommand } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    doc.layers[3].name = name
    useDoc.getState().setDocument(doc)
    useUI.getState().setActiveLayer('loft')
    runCommand('layer.cut')
  }, name)
  await expect.poll(async () => await cut(page)).toEqual({ pinned: 'loft', held: null })
  await page.mouse.move(640, 420, { steps: 3 })
}

test('in the simple interface at the largest text the sentence of a cut keeps its way out whole, and what stands before it is cut', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: '150' })))
  const errors = await openApp(page, 'sample=layered-system&mode=3d&shell=lean')
  await farm(page)
  await pinAtLoft(page, 'Loft')
  await expect(page.locator('.lean-foot__says')).toHaveText('Showing Loft and the 3 layers beneath it. Esc shows everything.')
  await expect.poll(async () => await wayOut(page), { message: 'in 3D, beside “Sheets”' }).toEqual({ says: ' Esc shows everything.', whole: true, beforeIsCut: true })
  await page.evaluate(() => window.__app.runCommand('view.2d'))
  await viewAtRest(page)
  await expect.poll(async () => await wayOut(page), { message: 'in the flat view' }).toEqual({ says: ' Esc shows everything.', whole: true, beforeIsCut: true })
  expect(errors).toEqual([])
})

test('in the simple interface a long name on the layer in hand costs the sentence of a cut no letter of its way out', async ({ page }) => {
  const errors = await openApp(page, 'sample=layered-system&mode=3d&shell=lean')
  await farm(page)
  for (const name of ['Storehouse of grain', 'Storehouse of grain and tools', 'Storehouse of grain and tools by the river']) {
    await pinAtLoft(page, name)
    await expect(page.locator('.lean-foot__says')).toHaveText(`Showing ${name} and the 3 layers beneath it. Esc shows everything.`)
    await expect.poll(async () => (await wayOut(page))?.whole, { message: `a name of ${name.length} letters` }).toBe(true)
    await page.evaluate(() => window.__app.runCommand('layer.cut'))
    await expect.poll(async () => await cut(page)).toEqual({ pinned: null, held: null })
  }
  expect(errors).toEqual([])
})

test('a zoom down through the stack makes the two layers of a storey ghosts together', async ({ page }) => {
  const errors = await openApp(page, 'sample=layered-system&mode=3d')
  await farm(page)
  expect(await page.evaluate(() => window.__app.useUI.getState().dive)).toBe(true)
  // The zoom of the keys is aimed at no shape: it goes down through the stack.
  const seen: string[][] = []
  for (let step = 0; step < 60; step++) {
    await page.keyboard.press('=')
    await page.waitForTimeout(120)
    const { ghosts } = await onStage(page)
    seen.push(ghosts)
    expect(ghosts.includes('Yard'), `step ${step}: Yard and Barn are ghosts together or neither is (${ghosts.join(', ')})`).toBe(ghosts.includes('Barn'))
    if (ghosts.includes('Yard')) break
  }
  expect(seen.at(-1), `the zoom reached the storey of the two in ${seen.length} steps`).toEqual(['Barn', 'Loft', 'Yard'])
  expect(seen.some((ghosts) => ghosts.length === 1 && ghosts[0] === 'Loft'), 'the layer above fades first').toBe(true)
  expect(errors).toEqual([])
})
