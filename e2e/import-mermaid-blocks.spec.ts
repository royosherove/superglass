import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid block diagram opens as a new diagram: each block a shape by its bracket form, a block that holds blocks
 * a zone with no words, each edge a connector. The first is picked in File, Open diagram, the second let go on the
 * drawing. Both files are made here.
 */

/** Three columns and seven blocks: two of them in a block of blocks, one empty cell, one edge with words and one without. */
const BAKERY = [
  'block-beta',
  '  columns 3',
  '  orders["Orders"] mixer(("Mixer")) space',
  '  block:bakehouse:2',
  '    oven[("Oven")]',
  '    rack["Cooling rack"]',
  '  end',
  '  counter{{"Counter"}}',
  '  till["Till"] van>"Van"]',
  '  mixer -- "dough" --> oven',
  '  rack --> counter',
  '',
].join('\n')

/** Under the other ending and the other header word: two blocks about an empty cell, tied by a line with no head. */
const SHOP = ['block', '  shelf space ledger', '  shelf --- ledger', ''].join('\n')

const OPENED = 'as a new diagram, laid out by Superglass in its own colours.'
const STAYS = 'The Mermaid file stays as it is.'

/**
 * What the drawing in front holds, as the page tells it: its name, its shapes by their kinds and words in the order
 * of the letters, each connector by its ends, its words and its head, the count of its kept files, and whether it
 * has unsaved changes.
 */
const onStage = (page: Page) =>
  page.evaluate(() => {
    interface Shape {
      id: string
      label: string
      kind: string
    }
    interface Line {
      source: { nodeId: string }
      target: { nodeId: string }
      label: string
      style: { arrowEnd: string }
    }
    const { doc, dirty } = window.__app.useDoc.getState()
    const shapes = Object.values(doc.nodes as Record<string, Shape>)
    const words = (id: string): string | undefined => shapes.find((one) => one.id === id)?.label
    return {
      name: doc.name as string,
      shapes: shapes.map((one) => `${one.kind} ${one.label}`.trim()).sort(),
      connectors: Object.values(doc.edges as Record<string, Line>).map(({ source, target, label, style }) => `${words(source.nodeId)} to ${words(target.nodeId)}: ${label || 'no words'}, ${style.arrowEnd}`),
      files: Object.keys(doc.files ?? {}).length,
      unsaved: dirty as boolean,
    }
  })

const bakery = {
  name: 'bakery',
  shapes: ['box Cooling rack', 'box Orders', 'box Till', 'box Van', 'cylinder Oven', 'ellipse Mixer', 'hexagon Counter', 'zone'],
  connectors: ['Mixer to Oven: dough, arrow', 'Cooling rack to Counter: no words, arrow'],
  files: 0,
  unsaved: true,
}

const shop = {
  name: 'shop',
  shapes: ['box ledger', 'box shelf'],
  connectors: ['shelf to ledger: no words, none'],
  files: 0,
  unsaved: true,
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} File, Open diagram opens a Mermaid block diagram as a new diagram, each block a shape by its form, a block of blocks a zone and each edge a connector with its words, and one that is let go on the drawing opens in a tab of its own`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    page.on('request', (request) => void asked.push(request.url()))

    await openByKeys(page, 'bakery.mmd', BAKERY)
    await expect(said(page, shell, 'bakery.mmd')).toContainText(`Opened “bakery.mmd” ${OPENED} Left out: 3 hints for the layout; 1 other shape, now a plain box. ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    // Read until what is read stands still at what the file draws.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(bakery)
    const before = await tabs(page)

    // Let go on the drawing, a file with the other ending opens the same way, in a tab of its own.
    await letGo(page, [{ name: 'shop.mermaid', text: SHOP }])
    await expect(said(page, shell, 'shop.mermaid')).toContainText(`Opened “shop.mermaid” ${OPENED} Left out: 1 hint for the layout. ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(shop)
    expect(await tabs(page)).toEqual([...before.map((tab) => tab.replace(/\*$/, '')), 'shop*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}
