import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { openApp, viewAtRest } from './helpers.ts'

/** What this case reads and turns of a drawing. */
interface Drawing {
  nodes: Record<string, { id: string; label: string; style: { fontSize: number } }>
  settings: { labelMode: string }
}

/** The height of a line of a name, as a multiple of the size of its letters. */
const LINE_HEIGHT = 1.2

/** A word of 61 letters: one more than a word that stays whole. */
const MADE = String.fromCodePoint(0x61).repeat(61)

/** The room that each name wraps at: under a person, in the corner of a zone 200 wide, and on a box 100 wide or on its tag. */
const ROOM: Record<string, number> = { compliance: 140, orchestration: 140, zone: 176, box: 84 }

/** Four shapes that each hold one long word and a fifth whose name is no word, made by the store of the page. */
const firstDrawing = (page: Page): Promise<Drawing> =>
  page.evaluate((made) => {
    const store = () => window.__app.useDoc.getState()
    const empty = JSON.parse(JSON.stringify(store().doc))
    empty.nodes = {}
    empty.edges = {}
    store().setDocument(empty)
    const layerId = store().doc.layers[0].id
    store().addNode({ id: 'compliance', layerId, kind: 'person', label: 'Compliance', x: -260, z: -160 })
    store().addNode({ id: 'orchestration', layerId, kind: 'person', label: 'Orchestration', x: 60, z: -160 })
    store().addNode({ id: 'zone', layerId, kind: 'zone', label: 'Internationalization', x: -200, z: 120, size: { width: 200, depth: 140, height: 2 } })
    store().addNode({ id: 'box', layerId, kind: 'box', label: 'Compliance', x: 160, z: 120, size: { width: 100, depth: 80, height: 40 } })
    store().addNode({ id: 'made', layerId, kind: 'person', label: made, x: 420, z: -160 })
    return JSON.parse(JSON.stringify(store().doc))
  }, MADE)

/** The drawing with every name at one size of text, the names lying or facing the camera. */
function drawing(first: Drawing, fontSize: number, facing: boolean): Drawing {
  const doc = structuredClone(first)
  for (const node of Object.values(doc.nodes)) node.style.fontSize = fontSize
  doc.settings.labelMode = facing ? 'billboard' : 'flat'
  return doc
}

interface Drawn {
  width: number
  height: number
  fontSize: number
}

/** The block of the name of a shape as the stage has laid it out, in the units of the drawing; null until it has. */
const nameDrawn = (page: Page, id: string, label: string): Promise<Drawn | null> =>
  page.evaluate(
    ([id, label]) => {
      let drawn: { width: number; height: number; fontSize: number } | null = null
      window.__app.bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; fontSize?: number; textRenderInfo?: { parameters: { text: string }; blockBounds: number[] } | null }
        if (words.text !== label || words.textRenderInfo?.parameters.text !== label) return
        const [left, bottom, right, top] = words.textRenderInfo.blockBounds
        drawn = { width: right - left, height: top - bottom, fontSize: words.fontSize ?? 0 }
      })
      return drawn
    },
    [id, label] as const,
  )

/** Whether every corner of the block of a name, as the stage has laid it out, is on the canvas as the camera shows it now. */
const nameOnCanvas = (page: Page, id: string, label: string): Promise<boolean> =>
  page.evaluate(
    ([id, label]) => {
      const { camera, scene, size } = window.__app.bridge.root!
      let whole = false
      scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; textRenderInfo?: { parameters: { text: string }; blockBounds: number[] } | null }
        if (words.text !== label || words.textRenderInfo?.parameters.text !== label) return
        const [left, bottom, right, top] = words.textRenderInfo.blockBounds
        whole = [
          [left, bottom],
          [left, top],
          [right, bottom],
          [right, top],
        ].every(([x, y]) => {
          const corner = object.localToWorld(camera.position.clone().set(x, y, 0)).project(camera)
          const across = ((corner.x + 1) / 2) * size.width
          const down = ((1 - corner.y) / 2) * size.height
          return across >= 0 && across <= size.width && down >= 0 && down <= size.height
        })
      })
      return whole
    },
    [id, label] as const,
  )

const lay = (page: Page, doc: Drawing) => page.evaluate((doc) => window.__app.useDoc.getState().setDocument(doc), doc)

/**
 * Holds that a name stands on one line that is as wide as its word, and says whether that is wider than its room.
 * `across` is how wide the word is for each unit of the size of its letters: read where the word has room, at 15.
 */
async function wholeOnOneLine(page: Page, node: Drawing['nodes'][string], across: number, where: string): Promise<boolean> {
  let drawn: Drawn | null = null
  await expect
    .poll(async () => {
      drawn = await nameDrawn(page, node.id, node.label)
      return drawn === null ? null : Math.round(drawn.height / (LINE_HEIGHT * drawn.fontSize))
    }, where)
    .toBe(1)
  const word = across * drawn!.fontSize
  expect(Math.abs(drawn!.width - word), `${where}: ${drawn!.width} drawn, the word is ${word}`).toBeLessThanOrEqual(1)
  return drawn!.width > ROOM[node.id]
}

test('a long word in the name of a shape is whole on the stage at three text sizes, in 2D and in 3D: under a shape, on its tag, in the title of a zone and on a face; a word of more than 60 letters is cut', async ({ page }) => {
  test.slow()
  const four = ['compliance', 'orchestration', 'zone', 'box']
  /** The names that are wider than their room, so that nothing here is held over a word that fits. */
  const wider: Record<number, string[]> = { 15: [], 26: ['orchestration', 'zone'], 36: four }
  /** How wide each word is for each unit of the size of its letters. */
  const across: Record<string, number> = {}

  for (const mode of ['2d', '3d']) {
    expect(await openApp(page, `sample=tiny&mode=${mode}`)).toEqual([])
    const first = await firstDrawing(page)
    for (const fontSize of [15, 26, 36]) {
      const doc = drawing(first, fontSize, false)
      await lay(page, doc)
      await viewAtRest(page)
      if (fontSize === 15) for (const id of four) await expect.poll(async () => (across[id] = ((await nameDrawn(page, id, doc.nodes[id].label))?.width ?? 0) / 15), `${mode}: ${id} at 15`).toBeGreaterThan(0)
      const past: string[] = []
      for (const id of four) if (await wholeOnOneLine(page, doc.nodes[id], across[id], `${mode}, ${fontSize}, ${id}`)) past.push(id)
      expect(past, `${mode}, ${fontSize}: the names wider than their room`).toEqual(wider[fontSize])
      // A word of 61 letters is cut where its line ends.
      await expect.poll(async () => ((await nameDrawn(page, 'made', MADE))?.height ?? 0) / (LINE_HEIGHT * fontSize), `${mode}, ${fontSize}: the made word`).toBeGreaterThan(1.5)
    }
  }

  // With the names facing the camera the name of the box stands on a tag and the title stands up.
  const first = await firstDrawing(page)
  const facing = drawing(first, 36, true)
  await lay(page, facing)
  await viewAtRest(page)
  for (const id of ['box', 'zone']) expect(await wholeOnOneLine(page, facing.nodes[id], across[id], `facing the camera, ${id}`), `facing the camera, ${id}: wider than its room`).toBe(true)

  // After Fit the whole of each name under a shape is on the stage: every corner of its block as it is drawn.
  await lay(page, drawing(first, 36, false))
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
  for (const [id, label] of [['compliance', 'Compliance'], ['orchestration', 'Orchestration']] as const) await expect.poll(() => nameOnCanvas(page, id, label), `${id}: its name after Fit`).toBe(true)
})
