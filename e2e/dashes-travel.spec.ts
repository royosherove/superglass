import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'
import { rested, ROOT, viewerWith } from './embedKit.ts'
import { openApp } from './helpers.ts'

// The dashes of a dashed or dotted connector whose style says `animate: march` travel while the drawing is open
// (src/scene/edges/march.ts): read here from the offset that the stage hands the line of the connector. They
// stand on a solid line, where less motion is asked, while Play plays, on a page opened with no interface and
// in an embedded page of the same drawing, and the picture that File makes is the picture of the drawing with
// the word taken off.

test.use({ viewport: { width: 1280, height: 720 } })

const SHAPES: Record<string, { label: string; x: number; z: number }> = {
  well: { label: 'Well', x: -320, z: -120 },
  pump: { label: 'Pump', x: 0, z: -120 },
  tank: { label: 'Tank', x: 320, z: -120 },
  trough: { label: 'Trough', x: 0, z: 160 },
}

const shapeOf = ([id, { label, x, z }]: [string, (typeof SHAPES)[string]]) => [
  id,
  { id, layerId: 'l_orchard', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: { fill: '#3d6fb4', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
]

/** A connector from one shape to another with these dashes, which says the word where `animate` is given. */
const joins = (id: string, from: string, to: string, dash: 'solid' | 'dashed' | 'dotted', animate: string | null = null) => [
  id,
  { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'orthogonal', label: '', style: { color: 'auto', width: 2.5, dash, arrowStart: 'none', arrowEnd: 'arrow', opacity: 1, ...(animate ? { animate } : {}) } },
]

/** An orchard: a dashed pipe and a dotted drip that say the word, a solid main that says it, a dashed spare that does not. */
const orchard = (word: string | null = 'march') => ({
  format: 'superglass',
  version: 1,
  id: 'd_orchard',
  name: 'The orchard in May',
  settings: { background: '#10263f', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_orchard', name: 'Orchard', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_orchard',
  views: [],
  nodes: Object.fromEntries(Object.entries(SHAPES).map(shapeOf)),
  edges: Object.fromEntries([joins('pipe', 'well', 'pump', 'dashed', word), joins('drip', 'pump', 'tank', 'dotted', word), joins('main', 'tank', 'trough', 'solid', word), joins('spare', 'well', 'trough', 'dashed')]),
})

const LINES = ['pipe', 'drip', 'main', 'spare']

/** Where the dashes of each connector begin now, and how many frames the stage has drawn; read in the page or in a frame of it. */
const READ = `(ids) => {
  const { scene, gl } = (window.__app ? window.__app.bridge.root : window.__stage())
  const offset = (id) => scene.getObjectByName('edge:' + id).children.find((child) => child.isLineSegments2 && child.name === '').material.dashOffset
  return [...ids.map(offset), gl.info.render.frame]
}`
const read = (where: Page | Frame): Promise<number[]> => where.evaluate(`(${READ})(${JSON.stringify(LINES)})`)

/** Waits, looking in every frame, until the dashes of this connector begin elsewhere than at `from`. */
const travelsOn = (page: Page, id: string, from: number) =>
  page.waitForFunction(
    ([edge, was]) => {
      const line = window.__app.bridge.root!.scene.getObjectByName(`edge:${edge}`)!.children.find((child: any) => child.isLineSegments2 && child.name === '') as any
      return line.material.dashOffset !== was
    },
    [id, from] as const,
  )

async function opened(page: Page, doc: object = orchard(), more = ''): Promise<void> {
  await openApp(page, `sample=tiny&mode=2d&app=basic${more}`)
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), doc)
  await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('edge:spare') !== undefined)
}

/** The picture that File makes of the drawing, as text. */
const pictured = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const { blob } = await window.__app.exportApi.exportDiagram('png', { width: 800, height: 450, scale: 1, framing: 'whole' })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let text = ''
    for (const byte of bytes) text += String.fromCharCode(byte)
    return btoa(text)
  })

test('the dashes of a dashed and of a dotted connector that say the word travel; a solid line and a line without the word stand', async ({ page }) => {
  await opened(page)
  const [pipe, drip, main, spare] = await read(page)
  await travelsOn(page, 'pipe', pipe)
  await travelsOn(page, 'drip', drip)
  const later = await read(page)
  expect([later[2], later[3]]).toEqual([main, spare])
})

test('they stand where less motion is asked and travel again when it is asked no longer, with nothing pressed', async ({ page }) => {
  await opened(page)
  await travelsOn(page, 'pipe', (await read(page))[0])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const stood = await rested(() => read(page))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await travelsOn(page, 'pipe', stood[0])
})

test('they stand while Play plays and travel again after Stop, with nothing else pressed', async ({ page }) => {
  await opened(page)
  await travelsOn(page, 'pipe', (await read(page))[0])
  await page.evaluate(() => window.__app.sim.useSim.setState({ playing: true }))
  // Play draws its own frames: the dashes begin where they stood in every one of them.
  const [pipe, drip] = await read(page)
  await page.waitForFunction((frame) => window.__app.bridge.root!.gl.info.render.frame > frame + 10, (await read(page))[4])
  expect((await read(page)).slice(0, 2)).toEqual([pipe, drip])
  await page.evaluate(() => window.__app.sim.useSim.getState().stop())
  await travelsOn(page, 'pipe', pipe)
})

test('two pictures that File makes in a row are the same, and the same as with the word taken off', async ({ page }) => {
  await opened(page)
  const first = await pictured(page)
  await travelsOn(page, 'pipe', (await read(page))[0])
  await travelsOn(page, 'drip', (await read(page))[1])
  expect(await pictured(page)).toBe(first)
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), orchard(null))
  await page.waitForFunction(() => window.__app.exportApi.stageHasArrived())
  expect(await pictured(page)).toBe(first)
})

test('on a page opened with no interface, as the page that a picture is made of, the dashes stand', async ({ page }) => {
  await opened(page, orchard(), '&ui=0')
  const stood = (await rested(() => read(page))).slice(0, LINES.length)
  expect(stood).toEqual([0, 0, 0, 0])
  expect((await rested(() => read(page))).slice(0, LINES.length)).toEqual(stood)
})

test('in an embedded page of the same drawing the dashes stand', async ({ page }) => {
  test.setTimeout(300_000)
  const folder = join(ROOT, 'test-results', 'dashes-travel')
  const handle = `import { bridge } from ${JSON.stringify(join(ROOT, 'src/scene/bridge'))}\nObject.assign(window, { __stage: () => bridge.store.getState() })\n`
  const { blockOf } = await viewerWith(folder, handle)
  writeFileSync(join(folder, 'orchard.html'), `<!doctype html><meta charset="utf-8"><title>The orchard in May</title><body style="margin: 0"><div style="width: 760px">${blockOf(orchard(), { view: '2d', height: 480 }).div}</div><script async src="${VIEWER_FILE}"></script>`)
  await page.goto(`${pathToFileURL(`${folder}/`).href}orchard.html`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator(`div.${BLOCK_CLASS.written}`)).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const stage = (await (await page.locator(`div.${BLOCK_CLASS.written} iframe[${FRAME_ATTRIBUTE}]`).elementHandle())!.contentFrame())!
  await stage.waitForFunction(() => (window as unknown as { __stage?: () => { scene: { getObjectByName: (name: string) => unknown } } }).__stage?.().scene.getObjectByName('edge:spare') !== undefined)
  // At rest twice, each longer than many steps of the march: every line begins where its drawing lays it.
  const stood = (await rested(() => read(stage))).slice(0, LINES.length)
  expect(stood).toEqual([0, 0, 0, 0])
  expect((await rested(() => read(stage))).slice(0, LINES.length)).toEqual(stood)
})
