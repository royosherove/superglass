import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A draw.io file of several layers that is chosen in File, Open diagram opens as a diagram of the same layers.
 * The file is made here, a few lines, and handed to the file input with a name, as a person's choice is.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const layer = (id: string, name: string, more = ''): string => `<mxCell id="${id}" value="${name}" parent="0"${more}/>`
const box = (id: string, label: string, x: number, y: number, on: string): string =>
  `<mxCell id="${id}" value="${label}" style="rounded=0;html=1;" vertex="1" parent="${on}"><mxGeometry x="${x}" y="${y}" width="120" height="60" as="geometry"/></mxCell>`
const arrow = (id: string, source: string, target: string, on: string): string =>
  `<mxCell id="${id}" style="html=1;" edge="1" parent="${on}" source="${source}" target="${target}"><mxGeometry relative="1" as="geometry"/></mxCell>`

/**
 * Three layers: the second hidden, the third locked. Two boxes on the first and one on each of the others. Four
 * arrows: between the boxes of the first layer, from the first layer to the third, from the first layer to the box
 * of the hidden layer, and one that lies on the hidden layer between the two boxes of the first.
 */
const PLAN = `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/>${[
  layer('1', 'Lower'),
  layer('2', 'Middle', ' visible="0"'),
  layer('3', 'Upper', ' style="locked=1;"'),
  box('a', 'Orders', 40, 40, '1'),
  box('b', 'Billing', 300, 40, '1'),
  box('c', 'Ledger', 40, 200, '2'),
  box('d', 'Audit', 300, 200, '3'),
  arrow('e', 'a', 'b', '1'),
  arrow('f', 'a', 'd', '1'),
  arrow('g', 'a', 'c', '1'),
  arrow('h', 'a', 'b', '2'),
].join('')}</root></mxGraphModel></diagram></mxfile>`

const OPENED = `Opened “plan.drawio” as a new diagram, in Superglass's own colours. Left out: 1 other thing that was not read. The draw.io file stays as it is.`

/** The key of Open diagram, and the file that a person then chooses. */
async function openByKeys(page: Page, file: string, text: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: file, mimeType: '', buffer: Buffer.from(text) })
}

/** What the drawing holds, as the page tells it: the layers from the bottom up, each shape with the layer that it stands on, and the count of connectors. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const layers = doc.layers as Array<{ id: string; name: string; visible: boolean; locked: boolean }>
    const named = Object.fromEntries(layers.map((one) => [one.id, one.name]))
    return {
      layers: layers.map((one) => [one.name, one.visible ? 'shown' : 'hidden', one.locked ? 'locked' : 'open'].join(', ')),
      shapes: Object.values(doc.nodes as Record<string, { label: string; layerId: string }>).map((node) => `${node.label} on ${named[node.layerId]}`),
      connectors: Object.keys(doc.edges).length,
    }
  })

/** The name tags that the stage draws, by the names of their layers. The tag of a hidden layer is all that the stage draws of it. */
const tags = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const named: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((one: { id: string; name: string }) => [one.id, one.name]))
    const found: string[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    bridge.root.scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      found.push(`${named[o.userData.layerId]}${o.parent.name === 'layer-tag' ? ', the tag alone' : ''}`)
    })
    return found.sort()
  })

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} File, Open diagram opens a draw.io file of three layers as a diagram of three layers: their names in the order of the file, the hidden one hidden, the locked one locked, every shape on its layer, and the 3D view shows the name tag of each`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=3d&shell=${shell}`)
    await openByKeys(page, 'plan.drawio', PLAN)
    // The message counts what was left out and names no layer.
    await expect(page.locator(SAID[shell]).filter({ hasText: 'plan.drawio' }).first()).toHaveText(OPENED, { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({
      layers: ['Lower, shown, open', 'Middle, hidden, open', 'Upper, shown, locked'],
      shapes: ['Orders on Lower', 'Billing on Lower', 'Ledger on Middle', 'Audit on Upper'],
      connectors: 3,
    })
    // The tags are read once the view rests, and again at rest: their count stands still.
    const drawn = ['Lower', 'Middle, the tag alone', 'Upper']
    await viewAtRest(page)
    await expect.poll(() => tags(page), { timeout: 60_000 }).toEqual(drawn)
    await viewAtRest(page)
    expect(await tags(page)).toEqual(drawn)
    expect(errors).toEqual([])
  })
}
