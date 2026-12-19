import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid file that is a Sankey opens as a new diagram that holds one Sankey: let go on the drawing, or picked
 * in File, Open diagram. The file is made here, a few rows.
 */

/** The model's reader of the Sankeys of a diagram, which the development server serves as it serves the app. */
const MODEL = '/src/model/sankey.ts'

/** Four rows that read, two of them from one bar, and a row from a bar to itself, which cannot be read. */
const FLOWS = ['sankey-beta', 'Orchard,Press,120', 'Orchard,Market,45', 'Press,Bottles,90', 'Press,Press,5', 'Press,Compost,30', ''].join('\n')

const opened = (file: string): string =>
  `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. Left out: 1 row that could not be read. The Mermaid file stays as it is.`

/**
 * What the drawing in front holds, as the page tells it: its name, how many Sankeys, the shapes by their names in
 * the order made, each band as from, to and amount, the connectors that are no band, and whether the bar that
 * carries the most is longer than the one that carries the least, as the app sizes the bars of a Sankey.
 */
const onStage = (page: Page) =>
  page.evaluate(async (model) => {
    const { sankeysOf } = await import(model)
    interface Shape {
      label: string
      size: { depth: number }
    }
    interface Line {
      source: { nodeId: string }
      target: { nodeId: string }
      value?: number
      sankey?: string
    }
    const { doc } = window.__app.useDoc.getState()
    const nodes = doc.nodes as Record<string, Shape>
    const edges = Object.values(doc.edges as Record<string, Line>)
    const depthOf = (label: string): number => Object.values(nodes).find((node) => node.label === label)?.size.depth ?? 0
    return {
      name: doc.name as string,
      sankeys: sankeysOf(doc).length as number,
      bars: Object.values(nodes).map((node) => node.label),
      bands: edges.filter((edge) => edge.sankey !== undefined).map((edge) => [nodes[edge.source.nodeId].label, nodes[edge.target.nodeId].label, edge.value]),
      plainConnectors: edges.filter((edge) => edge.sankey === undefined).length,
      sizedByAmount: depthOf('Orchard') > depthOf('Compost'),
    }
  }, MODEL)

/** The diagram that the file opens as, under the name of its file. */
const flows = (name: string) => ({
  name,
  sankeys: 1,
  bars: ['Orchard', 'Press', 'Market', 'Bottles', 'Compost'],
  bands: [
    ['Orchard', 'Press', 120],
    ['Orchard', 'Market', 45],
    ['Press', 'Bottles', 90],
    ['Press', 'Compost', 30],
  ],
  plainConnectors: 0,
  sizedByAmount: true,
})

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Mermaid file that is a Sankey opens as a Sankey in a tab of its own when it is let go on the drawing, and File, Open diagram opens it too`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    page.on('request', (request) => void asked.push(request.url()))

    await letGo(page, [{ name: 'flows.mmd', text: FLOWS }])
    await expect(said(page, shell, 'flows.mmd')).toContainText(opened('flows.mmd'), { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(flows('flows'))
    expect(await tabs(page)).toEqual([first, 'flows*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, the file under the other ending opens the same way.
    await openByKeys(page, 'second.mermaid', FLOWS)
    await expect(said(page, shell, 'second.mermaid')).toContainText(opened('second.mermaid'), { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(flows('second'))
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}
