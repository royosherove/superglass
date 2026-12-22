import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid C4 diagram opens as a new diagram with the shapes of the C4 model: a person, a system, a container, a
 * database and a queue each as their shape, a boundary as a zone around its shapes, a relation as a connector with
 * its heads. The first is picked in File, Open diagram, the second let go on the drawing. Both files are made here.
 */

/** Under one header word and one ending: a person and a system, tied by one relation. */
const HIVES = ['C4Context', '  title The hives behind the barn', '  Person(keeper, "Keeper")', '  System(hives, "Hives", "Where the bees live")', '  Rel(keeper, hives, "tends")', ''].join('\n')

/** Under another header word and the other ending: a person, a boundary around a container, a database and a queue, a system outside, three relations and one look line. */
const ORCHARD = [
  'C4Container',
  '  title The cider orchard',
  '  Person(picker, "Picker", "Picks the fruit")',
  '  System_Boundary(farm, "Orchard") {',
  '    Container(press, "Press", "Steel", "Presses the fruit")',
  '    ContainerDb(cellar, "Cellar", "Oak")',
  '    ContainerQueue(crates, "Crates")',
  '  }',
  '  System_Ext(market, "Market")',
  '  Rel(picker, press, "fills", "by hand")',
  '  BiRel(press, cellar, "stores")',
  '  Rel_Back(crates, press, "feeds")',
  '  Rel(cellar, market, "sells to")',
  '  UpdateRelStyle(picker, press, $offsetY="-40")',
  '',
].join('\n')

const OPENED = 'as a new diagram, laid out by Superglass in its own colours.'
const STAYS = 'The Mermaid file stays as it is.'

/**
 * What the drawing in front holds, as the page tells it: its name, each shape with its concept in the order of the
 * letters, the shapes whose middle lies inside the outline of its zone, each connector by its ends, its words and
 * its heads, the count of its kept files, and whether it has unsaved changes.
 */
const onStage = (page: Page) =>
  page.evaluate(() => {
    interface Stood {
      id: string
      label: string
      concept?: string
      kind: string
      position: { x: number; z: number }
      size: { width: number; depth: number }
    }
    interface Line {
      source: { nodeId: string }
      target: { nodeId: string }
      label: string
      style: { arrowStart: string; arrowEnd: string }
    }
    const { doc, dirty } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, Stood>)
    const name = (id: string): string | undefined => nodes.find((one) => one.id === id)?.label.split('\n')[0]
    const zone = nodes.find((node) => node.kind === 'zone')
    const inside = (node: Stood): boolean =>
      zone !== undefined && node !== zone && Math.abs(node.position.x - zone.position.x) < zone.size.width / 2 && Math.abs(node.position.z - zone.position.z) < zone.size.depth / 2
    return {
      name: doc.name as string,
      shapes: nodes.map((node) => `${node.concept ?? node.kind}: ${node.label.split('\n').join(' / ')}`).sort(),
      inside: nodes.filter(inside).map((node) => node.label.split('\n')[0]).sort(),
      connectors: Object.values(doc.edges as Record<string, Line>).map(({ source, target, label, style }) => `${name(source.nodeId)} to ${name(target.nodeId)}: ${label.split('\n').join(' / ')}, ${style.arrowStart} and ${style.arrowEnd}`),
      files: Object.keys(doc.files ?? {}).length,
      unsaved: dirty as boolean,
    }
  })

const hives = {
  name: 'hives',
  shapes: ['c4-person: Keeper / [Person]', 'c4-software-system: Hives / [Software system] / Where the bees live'],
  inside: [],
  connectors: ['Keeper to Hives: tends, none and arrow'],
  files: 0,
  unsaved: true,
}

const orchard = {
  name: 'orchard',
  shapes: [
    'c4-boundary: Orchard / [Software system]',
    'c4-container: Press / [Container: Steel] / Presses the fruit',
    'c4-database: Cellar / [Container: Oak]',
    'c4-external-system: Market / [Software system]',
    'c4-person: Picker / [Person] / Picks the fruit',
    'c4-queue: Crates / [Container]',
  ],
  inside: ['Cellar', 'Crates', 'Press'],
  connectors: ['Picker to Press: fills / [by hand], none and arrow', 'Press to Cellar: stores, arrow and arrow', 'Crates to Press: feeds, arrow and none', 'Cellar to Market: sells to, none and arrow'],
  files: 0,
  unsaved: true,
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} File, Open diagram opens a Mermaid C4 diagram as a new diagram with the shapes of the C4 model, and one that is let go on the drawing opens in a tab of its own with a boundary around its shapes and each relation a connector`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    page.on('request', (request) => void asked.push(request.url()))

    await openByKeys(page, 'hives.mermaid', HIVES)
    await expect(said(page, shell, 'hives.mermaid')).toContainText(`Opened “hives.mermaid” ${OPENED} ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    // Read until what is read stands still at what the file draws.
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(hives)
    const before = await tabs(page)

    // Let go on the drawing, a file with the other ending and another header word opens the same way, in a tab of its own.
    await letGo(page, [{ name: 'orchard.mmd', text: ORCHARD }])
    await expect(said(page, shell, 'orchard.mmd')).toContainText(`Opened “orchard.mmd” ${OPENED} Left out: styles of 1 shape or label. ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(orchard)
    expect(await tabs(page)).toEqual([...before.map((tab) => tab.replace(/\*$/, '')), 'orchard*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}
