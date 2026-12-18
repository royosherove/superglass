import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid file that is a Sankey opens as a new diagram that holds one Sankey: let go on the drawing, or picked
 * in File, Open diagram. The file is made here, a few rows.
 */

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

const TAB = '.doc-tabs [role="tab"]'

/** The model's reader of the Sankeys of a diagram, which the development server serves as it serves the app. */
const MODEL = '/src/model/sankey.ts'

/** Four rows that read, two of them from one bar, and a row from a bar to itself, which cannot be read. */
const FLOWS = ['sankey-beta', 'Orchard,Press,120', 'Orchard,Market,45', 'Press,Bottles,90', 'Press,Press,5', 'Press,Compost,30', ''].join('\n')

const opened = (file: string): string =>
  `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. Left out: 1 row that could not be read. The Mermaid file stays as it is.`

/** Lets a file go on the stage. */
async function letGo(page: Page, name: string, text: string): Promise<void> {
  await page.evaluate(
    ([fileName, fileText]) => {
      const carried = new DataTransfer()
      carried.items.add(new File([fileText], fileName, { type: '' }))
      const under = document.elementFromPoint(600, 380)!
      const event = (type: string) => new DragEvent(type, { bubbles: true, cancelable: true, clientX: 600, clientY: 380, dataTransfer: carried })
      under.dispatchEvent(event('dragenter'))
      under.dispatchEvent(event('dragover'))
      under.dispatchEvent(event('drop'))
    },
    [name, text] as const,
  )
}

/** File, Open diagram by its keys, answered with a file of that name. */
async function openByKeys(page: Page, file: string, text: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: file, mimeType: '', buffer: Buffer.from(text) })
}

/** The tabs as a person reads them: each by its name, the one in front marked. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.querySelector('.doc-tabs__label')?.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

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

/** The message of these words, where a person reads it. */
const said = (page: Page, shell: keyof typeof SAID, words: string) => page.locator(SAID[shell]).filter({ hasText: words }).first()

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

    await letGo(page, 'flows.mmd', FLOWS)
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
