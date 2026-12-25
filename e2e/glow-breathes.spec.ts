import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { CONNECTOR_HALO_NAME } from '../src/scene/look/names.ts'
import { rested } from './embedKit.ts'
import { bandStrength, connectorBands } from './glowKit.ts'
import { openApp } from './helpers.ts'

// The glow of a connector whose style says `animate: pulse` breathes while the drawing is open: its standing halo
// fades to a share of its strength and comes back (src/scene/look/ConnectorHalo.tsx), read here from what the
// bands of the halo are painted with. A halo that says no word stays whole, a line with no glow has no halo, and
// a dashed line keeps its dashes where the drawing lays them. It stands where less motion is asked, a picture
// that File makes shows it whole, and so does a page opened with no interface.

test.use({ viewport: { width: 1280, height: 720 } })

const SHAPES: Record<string, { label: string; x: number; z: number }> = {
  lantern: { label: 'Lantern', x: -340, z: -140 },
  gallery: { label: 'Gallery', x: 0, z: -140 },
  stair: { label: 'Stair', x: 340, z: -140 },
  cellar: { label: 'Cellar', x: -340, z: 160 },
  quay: { label: 'Quay', x: 340, z: 160 },
}

const shapeOf = ([id, { label, x, z }]: [string, (typeof SHAPES)[string]]) => [
  id,
  { id, layerId: 'l_tower', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: { fill: '#2f5d8c', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
]

/** A connector from one shape to another: its dashes, its glow where it has one and its word where it says one. */
const joins = (id: string, from: string, to: string, dash: 'solid' | 'dashed', glow: number | null, animate: string | null) => [
  id,
  { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'orthogonal', label: '', style: { color: '#ffd166', width: 2.5, dash, arrowStart: 'none', arrowEnd: 'arrow', opacity: 1, ...(glow ? { glow } : {}), ...(animate ? { animate } : {}) } },
]

/**
 * A lighthouse at night: `beam` glows and says the word, `lamp` glows and says no word, `rope` says the word and
 * has no glow, `chain` is dashed, glows and says the word.
 */
const lighthouse = (word: string | null = 'pulse') => ({
  format: 'superglass',
  version: 1,
  id: 'd_lighthouse',
  name: 'The lighthouse at night',
  settings: { background: '#10263f', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_tower', name: 'Tower', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_tower',
  views: [],
  nodes: Object.fromEntries(Object.entries(SHAPES).map(shapeOf)),
  edges: Object.fromEntries([joins('beam', 'lantern', 'gallery', 'solid', 0.8, word), joins('lamp', 'gallery', 'stair', 'solid', 0.8, null), joins('rope', 'lantern', 'cellar', 'solid', null, word), joins('chain', 'cellar', 'quay', 'dashed', 0.8, word)]),
})

const LINES = ['beam', 'lamp', 'rope', 'chain']

/** How strongly the first band of the halo of each connector is painted now (-1 where it wears none), in the order of LINES. */
async function strengths(page: Page): Promise<number[]> {
  const bands = await connectorBands(page)
  return LINES.map((id) => {
    const first = bands.find((band) => band.of === `edge:${id}`)
    return first?.visible ? Math.round(bandStrength(first) * 100) / 100 : -1
  })
}

/** Where the dashes of the dashed connector begin now. */
const dashesBegin = (page: Page): Promise<number> =>
  page.evaluate(() => (window.__app.bridge.root!.scene.getObjectByName('edge:chain')!.children.find((child: any) => child.isLineSegments2 && child.name === '') as any).material.dashOffset)

/**
 * Waits, looking in every frame, until the first band of the halo of `beam` is painted as near the colour behind
 * the scene as `share` of the whole strength (`under`), or as far from it again (`over`).
 */
const breathesTo = (page: Page, whole: number, share: number, side: 'under' | 'over') =>
  page.waitForFunction(
    ([name, whole, share, side]) => {
      const { scene } = window.__app.bridge.root!
      const band = scene.getObjectByName('edge:beam')?.children.find((child: any) => child.name === name) as any
      if (!band?.visible) return false
      const rgb = (color: { getHexString(): string }) => (color.getHexString().match(/../g) ?? []).map((pair: string) => Number.parseInt(pair, 16))
      const behind = rgb(scene.background as any)
      const strength = Math.hypot(...rgb(band.material.color).map((value: number, at: number) => value - behind[at]))
      return side === 'under' ? strength < whole * share : strength > whole * share
    },
    [CONNECTOR_HALO_NAME, whole, share, side] as const,
  )

async function opened(page: Page, doc: object = lighthouse(), more = ''): Promise<void> {
  await openApp(page, `sample=tiny&mode=2d&app=basic${more}`)
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), doc)
  await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('edge:chain') !== undefined)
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

test('the glow of a connector that says the word fades and comes back; one that says no word stays whole, a line with no glow has none and dashes stay where they lie', async ({ page }) => {
  await opened(page)
  const laid = await dashesBegin(page)
  // The halo that says no word is as strong as the one that breathes is at its height: the same glow and colour.
  const whole = (await strengths(page))[1]
  expect(whole).toBeGreaterThan(20)
  await breathesTo(page, whole, 0.6, 'under')
  const low = await strengths(page)
  expect([low[1], low[2]]).toEqual([whole, -1])
  // The dashed line that glows and says the word breathes with the first, and its dashes have not travelled.
  expect(low[3]).toBeLessThan(whole)
  expect(await dashesBegin(page)).toBe(laid)
  await breathesTo(page, whole, 0.95, 'over')
  const high = await strengths(page)
  expect([high[1], high[2]]).toEqual([whole, -1])
  expect(high[0]).toBeLessThanOrEqual(whole)
  expect(await dashesBegin(page)).toBe(laid)
})

test('it stands where less motion is asked and breathes again when it is asked no longer, with nothing pressed', async ({ page }) => {
  await opened(page)
  const whole = (await strengths(page))[1]
  await breathesTo(page, whole, 0.8, 'under')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const stood = await rested(() => strengths(page))
  expect(await rested(() => strengths(page))).toEqual(stood)
  expect(stood[1]).toBe(whole)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForFunction(
    ([name, was]) => {
      const { scene } = window.__app.bridge.root!
      const band = scene.getObjectByName('edge:beam')?.children.find((child: any) => child.name === name) as any
      return band.material.color.getHexString() !== was
    },
    [CONNECTOR_HALO_NAME, await page.evaluate((name) => (window.__app.bridge.root!.scene.getObjectByName('edge:beam')!.children.find((child: any) => child.name === name) as any).material.color.getHexString(), CONNECTOR_HALO_NAME)] as const,
  )
})

test('two pictures that File makes in a row are the same, and the same as with the word taken off', async ({ page }) => {
  await opened(page)
  const whole = (await strengths(page))[1]
  const first = await pictured(page)
  await breathesTo(page, whole, 0.6, 'under')
  expect(await pictured(page)).toBe(first)
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), lighthouse(null))
  await page.waitForFunction(() => window.__app.exportApi.stageHasArrived())
  expect(await pictured(page)).toBe(first)
})

test('on a page opened with no interface, as the page that a picture is made of, every halo is whole', async ({ page }) => {
  await opened(page, lighthouse(), '&ui=0')
  const stood = await rested(() => strengths(page))
  expect(stood[1]).toBeGreaterThan(20)
  expect(stood).toEqual([stood[1], stood[1], -1, stood[1]])
  expect(await rested(() => strengths(page))).toEqual(stood)
})
