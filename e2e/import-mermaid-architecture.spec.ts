import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid architecture diagram opens as a new diagram of zones, shapes and connectors: the first let go on the
 * drawing, the second picked in File, Open diagram. Both files are made here.
 */

const GEOMETRY = '/src/model/geometry.ts'

/**
 * Two groups, one in the other, both with an icon; five services, one with an icon word that is no shape; one
 * junction; four edges: two that set one thing beside another, one of them with a head, one that sets one thing
 * under another, and one out of a group.
 */
const HARBOUR = [
  'architecture-beta',
  '  group yard(cloud)[Harbour yard]',
  '  group shed(server)[Shed] in yard',
  '  service gate(cloud)[Gate]',
  '  service quay(server)[Quay] in yard',
  '  service crane(anchor)[Crane] in yard',
  '  service ledger(database)[Ledger] in shed',
  '  service store(disk)[Store] in shed',
  '  junction fork in yard',
  '  gate:R --> L:quay',
  '  quay:R -- L:fork',
  '  fork:B -- T:crane',
  '  crane:R -- L:ledger{group}',
  '',
].join('\n')

/** Under the other header word: one group, two services and one edge with a head. */
const PIER = ['architecture', '  group pier[Pier]', '  service berth(database)[Berth] in pier', '  service tug[Tug]', '  tug:R --> L:berth', ''].join('\n')

const OPENED = 'as a new diagram, laid out by Superglass in its own colours.'
const STAYS = 'The Mermaid file stays as it is.'

/** A pair of labels: a thing and the zone that it is asked of. The junction has no words: ''. */
type Pair = readonly [inner: string, outer: string]

/**
 * What the drawing in front holds, as the page tells it: its name, its shapes by their kinds and words in the order
 * of the letters, each connector by the words, the side and the head of each end, the count of its kept files,
 * whether it has unsaved changes, whether each thing of the pairs stands inside the outline of its zone, whether
 * the dot is smaller than every service, and the outline of the dot.
 */
const onStage = (page: Page, pairs: readonly Pair[]) =>
  page.evaluate(
    async ([geometry, asked]) => {
      const { footprintBounds } = await import(geometry)
      interface Shape {
        id: string
        label: string
        kind: string
        size: { width: number; depth: number }
        style: { strokeWidth: number }
      }
      interface End {
        nodeId: string
        side: string
      }
      interface Line {
        source: End
        target: End
        style: { arrowStart: string; arrowEnd: string }
      }
      interface Bounds {
        minX: number
        maxX: number
        minZ: number
        maxZ: number
      }
      const { doc, dirty } = window.__app.useDoc.getState()
      const shapes = Object.values(doc.nodes as Record<string, Shape>)
      const words = (id: string): string => shapes.find((one) => one.id === id)?.label || 'dot'
      const boundsOf = (label: string): Bounds => footprintBounds(shapes.find((one) => one.label === label))
      const within = (inner: Bounds, outer: Bounds): boolean => inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
      const area = (one: Shape): number => one.size.width * one.size.depth
      const services = shapes.filter((one) => one.kind !== 'zone' && one.label !== '')
      const dots = shapes.filter((one) => one.label === '')
      return {
        name: doc.name as string,
        shapes: shapes.map((one) => `${one.kind} ${one.label}`.trim()).sort(),
        connectors: Object.values(doc.edges as Record<string, Line>).map(({ source, target, style }) => `${words(source.nodeId)} ${source.side} ${style.arrowStart} to ${words(target.nodeId)} ${target.side} ${style.arrowEnd}`),
        files: Object.keys(doc.files ?? {}).length,
        unsaved: dirty as boolean,
        inside: asked.map(([inner, outer]) => within(boundsOf(inner), boundsOf(outer))),
        dotIsSmaller: dots.every((dot) => services.every((service) => area(dot) < area(service))),
        dotOutlines: dots.map((dot) => dot.style.strokeWidth),
      }
    },
    [GEOMETRY, pairs] as const,
  )

/** Every thing with the zone that it is declared in, the inner zone with the outer one, and last the service that stands in no group. */
const IN_THE_YARD: readonly Pair[] = [['Quay', 'Harbour yard'], ['Crane', 'Harbour yard'], ['', 'Harbour yard'], ['Ledger', 'Shed'], ['Store', 'Shed'], ['Shed', 'Harbour yard'], ['Gate', 'Harbour yard']] // prettier-ignore

/**
 * The diagram that the first file opens as. The drawing runs to the right, so the three edges that set one thing
 * beside another keep their sides, and the one that sets the crane under the junction is left to the app.
 */
const harbour = {
  name: 'harbour',
  shapes: ['box Crane', 'box Quay', 'cloud Gate', 'cylinder Ledger', 'cylinder Store', 'ellipse', 'zone Harbour yard', 'zone Shed'],
  connectors: ['Gate e none to Quay w arrow', 'Quay e none to dot w none', 'dot auto none to Crane auto none', 'Crane e none to Shed w none'],
  files: 0,
  unsaved: true,
  inside: [true, true, true, true, true, true, false],
  dotIsSmaller: true,
  dotOutlines: [0],
}

const pier = {
  name: 'pier',
  shapes: ['box Tug', 'cylinder Berth', 'zone Pier'],
  connectors: ['Tug e none to Berth w arrow'],
  files: 0,
  unsaved: true,
  inside: [true],
  dotIsSmaller: true,
  dotOutlines: [],
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Mermaid architecture diagram that is let go on the drawing opens as a new diagram in a tab of its own with each group a zone, each service a shape by its icon and each edge a connector on its sides, and File, Open diagram opens one the same way`, async ({ page }) => {
    const asked: string[] = []
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
    page.on('request', (request) => void asked.push(request.url()))

    await letGo(page, [{ name: 'harbour.mmd', text: HARBOUR }])
    await expect(said(page, shell, 'harbour.mmd')).toContainText(`Opened “harbour.mmd” ${OPENED} Left out: the icons of 2 groups; 1 icon, now a plain box; 1 hint for the layout. ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    // Read until what is read stands still at what the file draws.
    await expect.poll(() => onStage(page, IN_THE_YARD), { timeout: 60_000 }).toEqual(harbour)
    expect(await tabs(page)).toEqual([first, 'harbour*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, a file under the other header word and the other ending opens the same way.
    await openByKeys(page, 'pier.mermaid', PIER)
    await expect(said(page, shell, 'pier.mermaid')).toContainText(`Opened “pier.mermaid” ${OPENED} ${STAYS}`, { timeout: 60_000 })
    await viewAtRest(page)
    await expect.poll(() => onStage(page, [['Berth', 'Pier']]), { timeout: 60_000 }).toEqual(pier)
    expect(asked.filter((url) => !url.startsWith(new URL(page.url()).origin))).toEqual([])
    expect(errors).toEqual([])
  })
}
