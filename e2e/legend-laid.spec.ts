import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createServer } from 'vite'
import { openApp, pictureAtRest } from './helpers.ts'

/**
 * A legend of the connector styles of a drawing, as the operation addLegend lays it: a zone named Legend with a
 * sample of each line and its words beside it, all ordinary shapes, standing under the drawing.
 *
 * The operation is not sent to a server here: a browser under test has none. It goes through `applyOps` in this
 * test's own process, and the drawing that it leaves is laid on the page. First the same legend is laid by the
 * operations that a hand has (a zone, a picture and a text a row), from the rows and the places that the
 * operation reads: the two must stand alike. Sent again after a restyle, the operation leaves one legend, with
 * the new words.
 */

test.use({ viewport: { width: 1280, height: 720 } })

type Drawing = Record<string, unknown> & { nodes: Record<string, Shape> }
interface Shape {
  id: string
  kind: string
  label: string
  position: { x: number; z: number }
  size: { width: number; depth: number }
}
interface Row {
  words: string
  sample: string
}
interface Places {
  zone: { width: number; depth: number }
  rows: { sample: { x: number; z: number }; text: { x: number; z: number } }[]
}
/** What this file reads of the sources. Their own types are not read here: this file is checked outside Vite. */
interface Sources {
  applyOps: (doc: Drawing, ops: readonly unknown[]) => { doc: Drawing; results: Array<{ id?: string; ids?: string[]; say?: string }> }
  createDocument: () => Drawing
  lineLegendRows: (doc: Drawing) => { rows: Row[] }
  LEGEND_SAMPLE: { width: number; depth: number }
  LEGEND_TEXT_SIZE: number
  legendTextRoom: (letters: number) => { width: number; depth: number }
  legendPlaces: (rows: readonly { sample: { width: number; depth: number }; text: { width: number; depth: number } }[]) => Places
}

/**
 * The sources in this test's own process: Vite loads them, as it does for the server's build. It keeps what it
 * prepares in a folder of its own, so that the server of the page keeps its own.
 */
async function fromTheSources<T>(ask: (sources: Sources) => T): Promise<T> {
  const vite = await createServer({ cacheDir: join(tmpdir(), 'legend-laid-sources'), appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
  try {
    const parts = await Promise.all(['/src/api/ops.ts', '/src/model/defaults.ts', '/src/api/lineLegendRows.ts', '/src/api/legendLaid.ts'].map((file) => vite.ssrLoadModule(file)))
    return ask(Object.assign({}, ...parts) as Sources)
  } finally {
    await vite.close()
  }
}

const SHAPES = ['Kiln', 'Glaze', 'Wheel', 'Shelf', 'Crate', 'Cart']
const BRICK = { color: '#b0452c', width: 3, dash: 'dashed', arrowStart: 'none', arrowEnd: 'none' }
const INK = { color: 'auto', dash: 'dotted', arrowStart: 'dot', arrowEnd: 'arrow' }
/** Twelve connectors in four styles: five usual ones, four in brick, two dotted in the ink of the canvas, one that says who trusts whom. */
const LINES: Array<[from: string, to: string, more?: Record<string, unknown>]> = [
  ['Kiln', 'Glaze'],
  ['Glaze', 'Wheel'],
  ['Wheel', 'Shelf'],
  ['Shelf', 'Crate'],
  ['Crate', 'Cart'],
  ['Kiln', 'Wheel', { style: BRICK }],
  ['Glaze', 'Shelf', { style: BRICK }],
  ['Wheel', 'Crate', { style: BRICK }],
  ['Shelf', 'Cart', { style: BRICK }],
  ['Kiln', 'Shelf', { style: INK }],
  ['Glaze', 'Crate', { style: INK }],
  ['Cart', 'Kiln', { means: 'trusts' }],
]

/** The drawing, on a light canvas: the ink of the canvas is dark there, and light under the look Dark. */
const made = (sources: Sources): Drawing =>
  sources.applyOps(sources.createDocument(), [
    { op: 'setSettings', background: '#f6f7f9' },
    ...SHAPES.map((label, at) => ({ op: 'addShape', kind: 'box', label, position: { x: (at % 3) * 260, z: Math.floor(at / 3) * 220 } })),
    ...LINES.map(([from, to, more]) => ({ op: 'connect', from, to, ...more })),
  ]).doc

/** The legend by the operations that a hand has: the zone under the drawing at its left edge, then a picture and a text a row. */
function laidByHand(sources: Sources, doc: Drawing): Drawing {
  const { rows } = sources.lineLegendRows(doc)
  const texts = rows.map((row) => sources.legendTextRoom(row.words.length))
  const places = sources.legendPlaces(texts.map((text) => ({ sample: sources.LEGEND_SAMPLE, text })))
  const frames = Object.values(doc.nodes).map((node) => ({ left: node.position.x - node.size.width / 2, foot: node.position.z + node.size.depth / 2 }))
  const corner = { x: Math.min(...frames.map((frame) => frame.left)), z: Math.max(...frames.map((frame) => frame.foot)) + 80 }
  const at = (place: { x: number; z: number }) => ({ x: corner.x + place.x, z: corner.z + place.z })
  return sources.applyOps(doc, [
    { op: 'addShape', id: 'legend', kind: 'zone', label: 'Legend', size: places.zone, position: at({ x: places.zone.width / 2, z: places.zone.depth / 2 }) },
    ...rows.flatMap((row, i) => [
      { op: 'addShape', artSvg: row.sample, position: at(places.rows[i].sample) },
      { op: 'addShape', kind: 'text', label: row.words, position: at(places.rows[i].text), size: texts[i], style: { fontSize: sources.LEGEND_TEXT_SIZE, bold: false } },
    ]),
  ]).doc
}

/** The shapes of a legend, each by what places it: its kind, its words, where it stands and how large it is. */
const legendOf = (doc: Drawing, before: Drawing) =>
  Object.values(doc.nodes)
    .filter((node) => !Object.hasOwn(before.nodes, node.id))
    .map((node) => ({ kind: node.kind, label: node.label, position: node.position, width: node.size.width, depth: node.size.depth }))

async function shown(page: Page, query: string, doc: Drawing, name: string): Promise<void> {
  const errors = await openApp(page, query)
  await page.evaluate((drawing) => {
    window.__app.useDoc.getState().setDocument(drawing as never)
    window.__app.runCommand('view.fit')
  }, doc as unknown)
  const picture = await pictureAtRest(page)
  // The pictures of the look are kept only where a folder for them is named.
  if (process.env.LEGEND_LOOK_OUT) writeFileSync(`${process.env.LEGEND_LOOK_OUT}/${name}.png`, picture)
  expect(errors).toEqual([])
}

test('a legend that addLegend lays stands under the drawing as one laid by hand from the same rows does, flat and in 3D under the look Dark', async ({ page }) => {
  // Four drawings are made from the sources and opened one after another: where the development server is still
  // warming up this case ran past the usual bound of a test.
  test.slow()
  const { plain, dark, byHand, byHandDark } = await fromTheSources((sources) => {
    const plain = made(sources)
    const dark = sources.applyOps(plain, [{ op: 'setSettings', palette: 'dark' }]).doc
    return { plain, dark, byHand: laidByHand(sources, plain), byHandDark: laidByHand(sources, dark) }
  })
  await shown(page, 'app=basic&mode=2d', byHand, 'by-hand-flat')
  await shown(page, 'app=basic&mode=3d', byHandDark, 'by-hand-3d-dark')

  const { laid, laidDark, answer } = await fromTheSources((sources) => {
    const asked = sources.applyOps(plain, [{ op: 'addLegend' }])
    return { laid: asked.doc, laidDark: sources.applyOps(dark, [{ op: 'addLegend' }]).doc, answer: asked.results[0] }
  })
  // One zone and two shapes a row, the zone first; each where the hand laid it.
  expect(answer.ids).toHaveLength(1 + 2 * 4)
  expect(legendOf(laid, plain)).toEqual(legendOf(byHand, plain))
  expect(legendOf(laidDark, dark)).toEqual(legendOf(byHandDark, dark))

  await shown(page, 'app=basic&mode=2d', laid, 'laid-flat')
  await shown(page, 'app=basic&mode=3d', laidDark, 'laid-3d-dark')
  const onPage = await page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { kind: string; label: string }>).filter((node) => node.kind === 'zone').map((node) => node.label))
  expect(onPage).toEqual(['Legend'])

  const again = await fromTheSources((sources) => sources.applyOps(laid, [{ op: 'updateWhere', connectors: { dash: 'dashed' }, set: { style: { dash: 'dotted' } } }, { op: 'addLegend' }]).doc)
  const legends = Object.values(again.nodes).filter((node) => !Object.hasOwn(plain.nodes, node.id))
  expect(legends.filter((node) => node.kind === 'zone').map((node) => node.label)).toEqual(['Legend'])
  expect(legends.map((node) => node.label)).toContain('dotted, no arrowheads (4 connectors)')
  expect(legends).toHaveLength(1 + 2 * 4)
})
