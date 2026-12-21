import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid mind map opens as a new diagram: a tree of shapes from its root, each tied to its parent by a line
 * with no head. The first is let go on the drawing, the second picked in File, Open diagram. Both files are made here.
 */

const GEOMETRY = '/src/model/geometry.ts'

/** Three levels: a root, two children and four grandchildren, in each of the six forms and as words alone; one icon line. */
const VOYAGE = [
  'mindmap',
  '  root((Harbour))',
  '    quay[Quay]',
  '    ::icon(fa fa-anchor)',
  '      Crane',
  '      winch{{Winch}}',
  '    ledger(Ledger)',
  '      tide)Tide table(',
  '      flare))Flare((',
  '',
].join('\n')

/** Under the other ending: a root with two children. */
const PIER = ['mindmap', 'Pier', '\tberth[Berth]', '\tTug', ''].join('\n')

const OPENED = 'as a new diagram, laid out by Superglass in its own colours.'
const STAYS = 'The Mermaid file stays as it is.'

/**
 * What the drawing in front holds, as the page tells it: its name, its shapes by their kinds and words in the order
 * of the letters, each connector by the words and the head of each end, the count of its kept files, whether it has
 * unsaved changes, and whether every child stands to the right of its parent.
 */
const onStage = (page: Page) =>
  page.evaluate(async (geometry) => {
    const { footprintBounds } = await import(geometry)
    interface Shape {
      id: string
      label: string
      kind: string
    }
    interface Line {
      source: { nodeId: string }
      target: { nodeId: string }
      style: { arrowStart: string; arrowEnd: string }
    }
    const { doc, dirty } = window.__app.useDoc.getState()
    const shapes = Object.values(doc.nodes as Record<string, Shape>)
    const lines = Object.values(doc.edges as Record<string, Line>)
    const shape = (id: string): Shape | undefined => shapes.find((one) => one.id === id)
    const middle = (id: string): number => {
      const { minX, maxX } = footprintBounds(shape(id))
      return (minX + maxX) / 2
    }
    return {
      name: doc.name as string,
      shapes: shapes.map((one) => `${one.kind} ${one.label}`).sort(),
      connectors: lines.map(({ source, target, style }) => `${shape(source.nodeId)?.label} ${style.arrowStart} to ${shape(target.nodeId)?.label} ${style.arrowEnd}`),
      files: Object.keys(doc.files ?? {}).length,
      unsaved: dirty as boolean,
      childrenToTheRight: lines.every(({ source, target }) => middle(target.nodeId) > middle(source.nodeId)),
    }
  }, GEOMETRY)

const voyage = {
  name: 'voyage',
  shapes: ['box Flare', 'box Quay', 'cloud Tide table', 'ellipse Harbour', 'hexagon Winch', 'roundedBox Crane', 'roundedBox Ledger'],
  connectors: ['Harbour none to Quay none', 'Quay none to Crane none', 'Quay none to Winch none', 'Harbour none to Ledger none', 'Ledger none to Tide table none', 'Ledger none to Flare none'],
  files: 0,
  unsaved: true,
  childrenToTheRight: true,
}

const pier = {
  name: 'pier',
  shapes: ['box Berth', 'roundedBox Pier', 'roundedBox Tug'],
  connectors: ['Pier none to Berth none', 'Pier none to Tug none'],
  files: 0,
  unsaved: true,
  childrenToTheRight: true,
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Mermaid mind map that is let go on the drawing opens as a new diagram in a tab of its own, each node a shape by its form and tied to its parent by a line with no head, and File, Open diagram opens one the same way`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    page.on('request', (request) => void asked.push(request.url()))

    await letGo(page, [{ name: 'voyage.mmd', text: VOYAGE }])
    await expect(said(page, shell, 'voyage.mmd')).toContainText(`Opened “voyage.mmd” ${OPENED} Left out: 1 other shape, now a plain box; the icon of 1 node. ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    // Read until what is read stands still at what the file draws.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(voyage)
    expect(await tabs(page)).toEqual([first, 'voyage*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, a file with the other ending, set in by tabs, opens the same way.
    await openByKeys(page, 'pier.mermaid', PIER)
    await expect(said(page, shell, 'pier.mermaid')).toContainText(`Opened “pier.mermaid” ${OPENED} ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(pier)
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}
