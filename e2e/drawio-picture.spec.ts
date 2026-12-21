import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * An SVG picture that draw.io saved with its drawing inside, let go on the drawing: alone it opens as that drawing
 * in a tab of its own; with Alt held it is added as the picture it is. The picture is made here: three boxes and
 * two arrows as a draw.io file, written into the attribute of a small picture under the escapes of XML.
 */

const cell = (attributes: string, geometry: string): string => `<mxCell ${attributes}><mxGeometry ${geometry} as="geometry"/></mxCell>`
const box = (id: string, label: string, x: number): string => cell(`id="${id}" value="${label}" style="rounded=0;html=1;" vertex="1" parent="1"`, `x="${x}" y="40" width="120" height="60"`)
const arrow = (id: string, source: string, target: string): string => cell(`id="${id}" style="html=1;" edge="1" parent="1" source="${source}" target="${target}"`, 'relative="1"')
const DRAWING = `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${[box('a', 'Intake', 40), box('b', 'Review', 300), box('c', 'Archive', 560), arrow('d', 'a', 'b'), arrow('e', 'b', 'c')].join('')}</root></mxGraphModel></diagram></mxfile>`
const asValue = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="121px" height="61px" viewBox="-0.5 -0.5 121 61" content="${asValue(DRAWING)}"><rect x="0" y="0" width="120" height="60" fill="#ffffff" stroke="#000000"/></svg>`
const carried = { name: 'desk.drawio.svg', text: PICTURE, type: 'image/svg+xml' }

/** What the stage holds, as the page tells it. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, { label: string; kind: string }>)
    return { name: doc.name as string, labels: nodes.map((node) => node.label), kinds: [...new Set(nodes.map((node) => node.kind))], connectors: Object.keys(doc.edges).length }
  })

test('an SVG picture that carries a draw.io drawing, let go alone, opens as that drawing in a tab of its own and says how to add the picture itself', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)

  await letGo(page, [carried])
  const sentence = said(page, 'full', 'desk.drawio.svg')
  await expect(sentence).toContainText('Opened “desk.drawio.svg” as a new diagram.', { timeout: 60_000 })
  await expect(sentence).toContainText('The picture carried a draw.io drawing, which is what opened.')
  await expect(sentence).toContainText(/To add the picture itself, hold \S+ while you drop it for a flat picture, or use “Add artwork from an SVG file”\./)
  // Counted once the count stands still.
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ name: 'desk', labels: ['Intake', 'Review', 'Archive'], kinds: ['box'], connectors: 2 })
  expect(await tabs(page)).toEqual([first.name, 'desk*'])
  expect(errors).toEqual([])
})

test('the same picture let go with Alt held is added to the drawing in front as a flat picture, and no tab opens', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)

  await letGo(page, [carried], true)
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual({ ...first, labels: [...first.labels, 'Desk.drawio'], kinds: [...new Set([...first.kinds, 'image'])] })
  expect(await tabs(page)).toEqual([`${first.name}*`])
  await expect(page.getByText('The picture carried a draw.io drawing')).toHaveCount(0)
  expect(errors).toEqual([])
})
