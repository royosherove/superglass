import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import type { Object3D } from 'three'
import { TECH } from '../src/name.mjs'
import { BACK_EXCEPT_DRAWING, RESET } from '../src/ui/settings/words.ts'
import { openApp, openSettingsHeading, toSettingsTab, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'
import { openOptionsOfPressed } from './optionsOfPressed.ts'

/**
 * The size of the text on lines: a person sets it for one line in the options of that line and for every line
 * of the drawing in Settings, by real keys and a real pointer, in the classic and in the simple interface. Each
 * size is read from the stage: the text object of a line, once the view rests and the stage draws no more.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The example whose lines wear texts, seen from above. */
const EXAMPLE = 'sample=ai-software-factory&mode=2d'
/** A page that names no example keeps its drawing in the browser. */
const INTERFACES = { classic: 'mode=2d', simple: 'mode=2d&shell=lean' }
/** The text of the line that gets a size of its own. */
const LOADS = 'loads'
/** Where the browser keeps the drawing that is open. */
const KEPT_UNDER = `${TECH.browserPrefix.written}autosave.v1`
/** The size typed in Settings for every line that says none of its own. */
const OF_DRAWING = 20
/** The keys of Larger text, Smaller text and Undo, as the list of commands writes them. */
const LARGER = 'Shift+Mod+.'
const SMALLER = 'Shift+Mod+,'
const UNDO = 'Mod+Z'

interface Line {
  id: string
  label: string
  source: { nodeId: string }
  target: { nodeId: string }
  style: { fontSize?: number }
}
/** A text on the stage: the size it is set in, and how high its block came out, in units of the drawing. */
interface Drawn {
  size: number
  high: number
}

const lines = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.edges as Record<string, Line>)
const settings = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.settings as { connectorFontSize?: number })
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const keptNames = (page: Page) => page.evaluate(() => Object.keys(window.localStorage).sort())

/** The text of every line that the stage draws, by the id of its line, once the view rests and the count of what a frame draws stands still. */
async function textsOnStage(page: Page): Promise<Record<string, Drawn>> {
  await viewAtRest(page)
  return page.evaluate(async () => {
    const { bridge, useDoc } = window.__app
    const root = bridge.root!
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const counts: number[] = []
    while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((calls) => calls === counts.at(-1)))) {
      root.invalidate()
      await frame()
      await frame()
      counts.push(root.gl.info.render.calls)
    }
    const drawn: Record<string, { size: number; high: number }> = {}
    for (const id of Object.keys(useDoc.getState().doc.edges)) {
      root.scene.getObjectByName(`edge:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; fontSize?: unknown; textRenderInfo?: { blockBounds: number[] } | null }
        if (typeof words.text !== 'string' || typeof words.fontSize !== 'number' || !words.textRenderInfo) return
        const [, bottom, , top] = words.textRenderInfo.blockBounds
        drawn[id] = { size: words.fontSize, high: Math.round((top - bottom) * 100) / 100 }
      })
    }
    return drawn
  })
}

/** Types a number into a field by keys and leaves the field by Tab, which lays the number. */
async function typeInto(page: Page, field: Locator, size: number): Promise<void> {
  await field.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(String(size))
  await page.keyboard.press('Tab')
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('the text on one line takes the size typed in its options, the text on every other line the size typed in Settings, and a reload keeps both', async ({ page }) => {
      // The app is loaded three times: the example, the page that keeps its drawing, and that page again.
      test.slow()
      // A page whose address names an example keeps nothing: the example goes to a page that does.
      await openApp(page, EXAMPLE)
      const example = await page.evaluate(() => window.__app.useDoc.getState().doc)
      await openApp(page, query)
      await page.evaluate((doc) => window.__app.useDoc.getState().setDocument(doc), example)
      const id = Object.values(await lines(page)).find((line) => line.label === LOADS)!.id

      // As it opens: every text on a line at the usual size.
      await expect.poll(async () => Object.keys(await textsOnStage(page)).length).toBeGreaterThan(3)
      const asOpened = await textsOnStage(page)
      expect(Object.keys(asOpened)).toContain(id)
      const usual = asOpened[id].size
      expect([...new Set(Object.values(asOpened).map((text) => text.size))]).toEqual([usual])
      // The size typed in the options of the one line: twice the usual one.
      const own = usual * 2

      // One line: its options, the tab "Look", the field "Text size".
      await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), id)
      await openOptionsOfPressed(page, name === 'simple')
      const options = page.getByRole('dialog')
      await expect(options.getByTestId('shape-options')).toBeVisible()
      await options.getByRole('tab', { name: 'Look' }).click()
      const ownSize = options.locator('input[aria-label="Text size"]')
      await expect(ownSize).toHaveValue(String(usual))
      const steps = await undoSteps(page)
      await typeInto(page, ownSize, own)
      await expect.poll(async () => (await lines(page))[id].style.fontSize).toBe(own)
      expect(await undoSteps(page)).toBe(steps + 1)
      expect(Object.values(await lines(page)).filter((line) => 'fontSize' in line.style).map((line) => line.id)).toEqual([id])
      await page.keyboard.press('Escape')
      await expect(options).toBeHidden()

      // That text is drawn twice as large, and no other text changed.
      const others = (drawn: Record<string, Drawn>) => Object.fromEntries(Object.entries(drawn).filter(([line]) => line !== id))
      await expect.poll(async () => (await textsOnStage(page))[id]?.size).toBe(own)
      const withOwn = await textsOnStage(page)
      expect(withOwn[id].high / asOpened[id].high).toBeCloseTo(own / usual, 1)
      expect(others(withOwn)).toEqual(others(asOpened))

      // Every other line: Settings by its key, the tab "Look", the field of the drawing.
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await openSettingsHeading(page, 'This drawing')
      const ofDrawing = page.locator('.k-dialog.settings [data-settings-part="lineTextSize"] input')
      await expect(ofDrawing).toHaveValue(String(usual))
      const kept = await keptNames(page)
      await typeInto(page, ofDrawing, OF_DRAWING)
      await expect.poll(async () => (await settings(page)).connectorFontSize).toBe(OF_DRAWING)
      expect(await keptNames(page)).toEqual(kept)
      await page.keyboard.press('Escape')
      await expect(page.locator('.k-dialog.settings')).toBeHidden()
      const sizes = async () => Object.fromEntries(Object.entries(await textsOnStage(page)).map(([line, text]) => [line, text.size]))
      const both = Object.fromEntries(Object.keys(asOpened).map((line) => [line, line === id ? own : OF_DRAWING]))
      await expect.poll(sizes).toEqual(both)

      // A reload of the drawing that the browser keeps: both sizes stand.
      await expect.poll(() => page.evaluate((key) => (JSON.parse(window.localStorage.getItem(key) ?? '{}') as { settings?: { connectorFontSize?: number } }).settings?.connectorFontSize, KEPT_UNDER)).toBe(OF_DRAWING)
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root)
      expect([(await lines(page))[id].style.fontSize, (await settings(page)).connectorFontSize]).toEqual([own, OF_DRAWING])
      await expect.poll(sizes).toEqual(both)
    })

    test('a line that is copied and pasted keeps its text size, and Reset this tab to defaults on Look leaves the text size of the drawing alone', async ({ page }) => {
      // The app is loaded twice: the example, and the page that keeps its drawing.
      test.slow()
      await openApp(page, EXAMPLE)
      const example = await page.evaluate(() => window.__app.useDoc.getState().doc)
      await openApp(page, query)
      await page.evaluate((doc) => window.__app.useDoc.getState().setDocument(doc), example)
      const line = Object.values(await lines(page)).find((one) => one.label === LOADS)!
      await expect.poll(async () => Object.keys(await textsOnStage(page)).length).toBeGreaterThan(3)
      const asOpened = await textsOnStage(page)
      const own = asOpened[line.id].size * 2

      // The line gets a size of its own: its options, the tab "Look", the field "Text size".
      await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), line.id)
      await openOptionsOfPressed(page, name === 'simple')
      const options = page.getByRole('dialog')
      await expect(options.getByTestId('shape-options')).toBeVisible()
      await options.getByRole('tab', { name: 'Look' }).click()
      await typeInto(page, options.locator('input[aria-label="Text size"]'), own)
      await expect.poll(async () => (await lines(page))[line.id].style.fontSize).toBe(own)
      await page.keyboard.press('Escape')
      await expect(options).toBeHidden()

      // Its two shapes, copied and pasted by the keys: one line more, which says that size and is drawn at it.
      await page.evaluate((ends) => window.__app.useUI.getState().select({ nodeIds: ends, edgeIds: [] }), [line.source.nodeId, line.target.nodeId])
      const before = Object.keys(await lines(page))
      const steps = await undoSteps(page)
      await page.keyboard.press('ControlOrMeta+c')
      await page.keyboard.press('ControlOrMeta+v')
      await expect.poll(async () => Object.keys(await lines(page)).length).toBe(before.length + 1)
      const pasted = Object.keys(await lines(page)).find((id) => !before.includes(id))!
      expect((await lines(page))[pasted].style.fontSize).toBe(own)
      await expect.poll(async () => (await textsOnStage(page))[pasted]?.size).toBe(own)
      // One press of Undo takes the paste away.
      expect(await undoSteps(page)).toBe(steps + 1)
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => Object.keys(await lines(page))).toEqual(before)

      // Settings by its key, the tab "Look": the drawing says a size for every line that says none.
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await openSettingsHeading(page, 'This drawing')
      await typeInto(page, page.locator('.k-dialog.settings [data-settings-part="lineTextSize"] input'), OF_DRAWING)
      await expect.poll(async () => (await settings(page)).connectorFontSize).toBe(OF_DRAWING)

      // Another choice of "Look" is turned, and the reset pressed: that choice is back and the drawing is as it was.
      const reset = page.locator('.k-dialog__foot').getByRole('button', { name: RESET })
      const wallsKept = () => page.evaluate(() => window.localStorage.getItem('superglass.zoneWalls'))
      await page.locator('.k-dialog.settings [data-settings-part="zoneWalls"]').getByRole('switch').focus()
      await page.keyboard.press('Space')
      await expect.poll(wallsKept).not.toBeNull()
      await expect(reset).not.toHaveAttribute('aria-disabled', 'true')
      const stepsAtReset = await undoSteps(page)
      await reset.click()
      await expect(page.locator('.settings__defaults')).toHaveText(BACK_EXCEPT_DRAWING)
      expect([await wallsKept(), (await settings(page)).connectorFontSize, await undoSteps(page)]).toEqual([null, OF_DRAWING, stepsAtReset])
      await page.keyboard.press('Escape')
      await expect(page.locator('.k-dialog.settings')).toBeHidden()
      const sizes = async () => Object.fromEntries(Object.entries(await textsOnStage(page)).map(([id, text]) => [id, text.size]))
      await expect.poll(sizes).toEqual(Object.fromEntries(Object.keys(asOpened).map((id) => [id, id === line.id ? own : OF_DRAWING])))
    })

    test('Larger text and Smaller text step the text of a selected line on the stage, the line keeps the size as its own, and one Undo takes a press back', async ({ page }) => {
      // The app is loaded twice: the example, and the page that keeps its drawing.
      test.slow()
      await openApp(page, EXAMPLE)
      const example = await page.evaluate(() => window.__app.useDoc.getState().doc)
      const errors = await openApp(page, query)
      await page.evaluate((doc) => window.__app.useDoc.getState().setDocument(doc), example)
      const id = Object.values(await lines(page)).find((line) => line.label === LOADS)!.id
      const sizes = async () => Object.fromEntries(Object.entries(await textsOnStage(page)).map(([line, text]) => [line, text.size]))
      const ownSize = async () => (await lines(page))[id].style.fontSize

      // As it opens: the line follows its drawing, which says no size, so its text is drawn at the usual one.
      await expect.poll(async () => Object.keys(await sizes()).length).toBeGreaterThan(3)
      const asOpened = await sizes()
      expect([asOpened[id], await ownSize()]).toEqual([13, undefined])

      // One press of Larger text: this line alone, one step up, as its own size and as one step of Undo.
      await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), id)
      const steps = await undoSteps(page)
      await pressChord(page, LARGER, 'windows')
      await expect.poll(sizes).toEqual({ ...asOpened, [id]: 14 })
      expect([await ownSize(), (await settings(page)).connectorFontSize, await undoSteps(page)]).toEqual([14, undefined, steps + 1])

      await pressChord(page, SMALLER, 'windows')
      await pressChord(page, SMALLER, 'windows')
      await expect.poll(sizes).toEqual({ ...asOpened, [id]: 12 })

      // Undo by its key, as often as steps were made: the line follows its drawing again.
      while ((await undoSteps(page)) > steps) await pressChord(page, UNDO, 'windows')
      await expect.poll(sizes).toEqual(asOpened)
      expect(await ownSize()).toBeUndefined()
      expect(errors).toEqual([])
    })
  })
}

/** A 3D model file measures in metres: one centimetre for a unit of the drawing. */
const METRES = 0.01
/** The room that the plate of a line keeps above and below its text, in units of the drawing. */
const PLATE_ROOM = 1.5 * 2
/** The size of the text of a line where neither the line nor its drawing says one. */
const USUAL = 13
/** The picture of a text is painted in whole pixels, four to a unit of the drawing. */
const ROUNDED = 1 / 4

/** A text in a 3D model file: the name of its node, and how wide, how high and how deep the file says its quad is, in metres. */
interface Quad {
  name: string
  box: number[]
}
/** The texts of a 3D model file by what wears them, and the count of its nodes. */
interface ModelTexts {
  ofLines: Quad[]
  ofShapes: Quad[]
  ofLayers: Quad[]
  nodes: number
}

/** The 3D model file of the open drawing as the export answers it, read from the JSON part of the file. */
function textsOfModel(page: Page): Promise<ModelTexts> {
  return page.evaluate(async () => {
    interface Node {
      name?: string
      mesh?: number
      children?: number[]
    }
    interface Model {
      nodes: Node[]
      meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>
      accessors: Array<{ min: number[]; max: number[] }>
    }
    const { blob } = await window.__app.exportApi.exportDiagram('glb', {})
    const bytes: ArrayBuffer = await blob.arrayBuffer()
    // A binary glTF file: twelve bytes of head, the length and the kind of its JSON part, then that part.
    const model = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, new DataView(bytes).getUint32(12, true)))) as Model
    const quad = (node: Node) => {
      const { min, max } = model.accessors[model.meshes[node.mesh!].primitives[0].attributes.POSITION]
      return { name: node.name!, box: max.map((most, axis) => most - min[axis]) }
    }
    const worn = (end: RegExp) => model.nodes.filter((node) => node.mesh !== undefined && end.test(node.name ?? ''))
    const lines = (model.nodes.find((node) => node.name === 'Connectors')?.children ?? []).map((line) => model.nodes[line])
    const onLines = new Set(lines.flatMap((line) => line.children ?? []).map((text) => model.nodes[text]))
    const labels = worn(/ label( \(back\))?$/)
    return {
      ofLines: labels.filter((node) => onLines.has(node)).map(quad),
      ofShapes: labels.filter((node) => !onLines.has(node)).map(quad),
      ofLayers: worn(/ name$/).map(quad),
      nodes: model.nodes.length,
    }
  })
}

test('a 3D model file draws the text of one line at its own size and the text of every other line at the size of its drawing, and the names of shapes as before', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  const line = Object.values(await lines(page)).find((one) => one.label === LOADS)!
  const ends = await page.evaluate(([from, to]) => {
    const { nodes } = window.__app.useDoc.getState().doc
    return [nodes[from].label as string, nodes[to].label as string]
  }, [line.source.nodeId, line.target.nodeId])
  const itsText = `${ends[0]} to ${ends[1]} label`

  // As the drawing opens no line says a size and the drawing says none.
  const asOpened = await textsOfModel(page)
  expect(asOpened.ofLines.length).toBeGreaterThan(3)
  expect(asOpened.ofLines.filter((quad) => quad.name === itsText)).toHaveLength(1)
  expect([asOpened.ofShapes.length, asOpened.ofLayers.length].every((count) => count > 0)).toBe(true)

  const own = OF_DRAWING * 2
  await page.evaluate(
    ([id, size, ofDrawing]) => {
      const { updateSettings, updateEdge } = window.__app.useDoc.getState()
      updateSettings({ connectorFontSize: ofDrawing })
      updateEdge(id, { style: { fontSize: size } })
    },
    [line.id, own, OF_DRAWING] as const,
  )
  const resized = await textsOfModel(page)

  // A text of a line lies flat and breaks only where it says so: under its plate's room it is as deep as its size makes it.
  const textDeep = (quad: Quad) => quad.box[2] / METRES - PLATE_ROOM
  expect(resized.ofLines.map((quad) => quad.name)).toEqual(asOpened.ofLines.map((quad) => quad.name))
  for (const [at, quad] of resized.ofLines.entries()) {
    const times = (quad.name === itsText ? own : OF_DRAWING) / USUAL
    expect(Math.abs(textDeep(quad) - textDeep(asOpened.ofLines[at]) * times), quad.name).toBeLessThanOrEqual(ROUNDED * (1 + times))
  }
  // The names of shapes and of layers are the quads of the first file, and the file holds as many nodes.
  expect([resized.ofShapes, resized.ofLayers, resized.nodes]).toEqual([asOpened.ofShapes, asOpened.ofLayers, asOpened.nodes])
  expect(errors).toEqual([])
})
