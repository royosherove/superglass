import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { openApp, settled, viewAtRest } from './helpers.ts'

/** What this case reads and turns of a drawing. */
interface Drawing {
  nodes: Record<string, { id: string; label: string; style: { fontSize: number; font?: string } }>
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

/** A name of Japanese: a writing without spaces, cut where a line ends. */
const JAPANESE = String.fromCodePoint(0x30aa, 0x30fc, 0x30b1, 0x30b9, 0x30c8, 0x30ec, 0x30fc, 0x30b7, 0x30e7, 0x30f3, 0x306e, 0x8a2d, 0x8a08, 0x3068, 0x904b, 0x7528, 0x306e, 0x624b, 0x9806)

/** A name on the page: the left edge and the top of each of its letters, the count of its lines and the size of its letters. */
interface OnPage {
  letters: [across: number, down: number][]
  lines: number
  size: number
}

/** The name in the open field as the page lays it: a copy of the field in the field's place and styles, each letter read by a range. Null until the field is placed. */
const nameTyped = (page: Page): Promise<OnPage | null> =>
  page.evaluate(() => {
    const field = document.querySelector<HTMLTextAreaElement>('.so-editor__input')
    if (!field || getComputedStyle(field.parentElement!).opacity !== '1') return null
    const styles = getComputedStyle(field)
    const place = field.getBoundingClientRect()
    const copy = document.createElement('div')
    for (const property of ['font', 'letter-spacing', 'text-align', 'white-space', 'overflow-wrap', 'line-height', 'padding', 'text-rendering']) copy.style.setProperty(property, styles.getPropertyValue(property))
    Object.assign(copy.style, { position: 'fixed', left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px`, boxSizing: 'border-box', margin: '0', visibility: 'hidden' })
    copy.textContent = field.value
    document.body.append(copy)
    const range = document.createRange()
    const letters: [number, number][] = []
    for (let at = 0; at < field.value.length; at++) {
      range.setStart(copy.firstChild!, at)
      range.setEnd(copy.firstChild!, at + 1)
      const box = range.getBoundingClientRect()
      letters.push([box.left, box.top])
    }
    copy.remove()
    return { letters, lines: new Set(letters.map(([, down]) => Math.round(down))).size, size: parseFloat(styles.fontSize) }
  })

/** The name of a shape as the stage has laid it out with its own font, on the page; null until it has. */
const nameOnPage = (page: Page, id: string, label: string): Promise<OnPage | null> =>
  page.evaluate(
    ([id, label, lineHeight]) => {
      const { camera, scene, gl } = window.__app.bridge.root!
      const stage = gl.domElement.getBoundingClientRect()
      let drawn: { letters: [number, number][]; lines: number; size: number } | null = null
      scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; fontSize?: number; textRenderInfo?: { parameters: { text: string }; blockBounds: number[]; caretPositions: ArrayLike<number> } | null }
        if (words.text !== label || words.textRenderInfo?.parameters.text !== label) return
        const { blockBounds, caretPositions } = words.textRenderInfo
        const fontSize = words.fontSize ?? 0
        const onPage = (x: number, y: number): [number, number] => {
          const spot = object.localToWorld(camera.position.clone().set(x, y, 0)).project(camera)
          return [stage.left + ((spot.x + 1) / 2) * stage.width, stage.top + ((1 - spot.y) / 2) * stage.height]
        }
        const letters: [number, number][] = []
        // Four figures a letter: its left and right edges, its foot and its top.
        for (let at = 0; at < label.length; at++) letters.push(onPage(caretPositions[at * 4], caretPositions[at * 4 + 3]))
        drawn = { letters, lines: Math.round((blockBounds[3] - blockBounds[1]) / (lineHeight * fontSize)), size: Math.abs(onPage(0, fontSize)[1] - onPage(0, 0)[1]) }
      })
      return drawn
    },
    [id, label, LINE_HEIGHT] as const,
  )

/** The count of the lines of a name that the stage paints with the fonts of the system, by the height of its picture; 0 until it is painted. */
const paintedLines = (page: Page, id: string, fontSize: number): Promise<number> =>
  page.evaluate(
    ([id, fontSize, lineHeight]) => {
      let lines = 0
      window.__app.bridge.root!.scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const picture = object as Object3D & { material?: { map?: { isCanvasTexture?: boolean } | null } }
        if (picture.material?.map?.isCanvasTexture) lines = Math.round(object.scale.y / (lineHeight * fontSize))
      })
      return lines
    },
    [id, fontSize, LINE_HEIGHT] as const,
  )

/** Opens the name of a shape for typing and reads it in the field once the field stands still on it. */
async function typing(page: Page, id: string): Promise<OnPage> {
  await page.evaluate((id) => window.__app.useUI.getState().setEditing({ type: 'node', id }), id)
  await expect.poll(() => nameTyped(page), `${id}: its name is open`).not.toBeNull()
  await settled(page)
  return (await nameTyped(page))!
}

/** Ends the typing with Return. */
async function typed(page: Page): Promise<void> {
  await page.locator('.so-editor__input').press('Enter')
  await expect(page.locator('.so-editor')).toHaveCount(0)
}

/**
 * Holds that each letter of a name stood, while the name was open for typing, where the stage draws it after Return:
 * on as many lines, in the same size, and no further from its place than `apart` allows for the size of the letters.
 */
async function standsWhereTyped(page: Page, node: Drawing['nodes'][string], apart: (size: number) => number, where: string): Promise<void> {
  const field = await typing(page, node.id)
  await typed(page)
  await expect
    .poll(async () => {
      const drawn = await nameOnPage(page, node.id, node.label)
      if (!drawn) return 'no name on the stage'
      if (drawn.lines !== field.lines) return `${field.lines} lines typed, ${drawn.lines} drawn`
      if (Math.abs(drawn.size - field.size) > 0.5) return `letters of ${field.size} px typed, of ${drawn.size} px drawn`
      const far = Math.max(...drawn.letters.map(([across, down], at) => Math.max(Math.abs(across - field.letters[at][0]), Math.abs(down - field.letters[at][1]))))
      return far <= apart(field.size) ? 'in place' : `a letter is ${far} px from where it was typed`
    }, where)
    .toBe('in place')
}

/** Lays a drawing and shows the whole of it, large enough to type in. */
async function shown(page: Page, doc: Drawing): Promise<void> {
  await lay(page, doc)
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
}

test('a long word stands, while a name is typed, where the stage draws it after Return: under a shape at two text sizes, in the title of a zone, on a face and on a tag; a word of more than 60 letters and a name of Japanese are cut in the field as on the stage', async ({ page }) => {
  test.slow()
  /** A pixel or two: letters of the plain weight, which the page and the stage space alike. */
  const two = () => 2
  /** A tenth of the size of the letters: the page spaces bold letters a little wider than the stage does, a word that has room too. */
  const tenth = (size: number) => size / 10

  expect(await openApp(page, 'sample=tiny&mode=2d')).toEqual([])
  const first = await firstDrawing(page)
  first.nodes.compliance.label = JAPANESE
  for (const fontSize of [36, 15]) {
    const doc = drawing(first, fontSize, false)
    await shown(page, doc)
    await standsWhereTyped(page, doc.nodes.orchestration, two, `under a shape, ${fontSize}`)
    if (fontSize !== 36) continue
    await standsWhereTyped(page, doc.nodes.zone, tenth, 'the title of a zone, 36')
    await standsWhereTyped(page, doc.nodes.box, tenth, 'on a face, 36')
    // A word of 61 letters is cut in the field where the stage cuts it: line for line, letter for letter.
    const made = await typing(page, 'made')
    expect(made.lines, 'the made word in the field').toBeGreaterThan(1)
    await typed(page)
    await standsWhereTyped(page, doc.nodes.made, two, 'the made word, 36')
    // A name of Japanese is painted by the stage: the field cuts it into as many lines.
    const japanese = await typing(page, 'compliance')
    expect(japanese.lines, 'the name of Japanese in the field').toBeGreaterThan(1)
    await typed(page)
    await expect.poll(() => paintedLines(page, 'compliance', fontSize), 'the name of Japanese on the stage').toBe(japanese.lines)
  }

  // With the names facing the camera the name of the box stands on a tag, which is as wide as its word.
  expect(await openApp(page, 'sample=tiny&mode=3d')).toEqual([])
  const facing = drawing(await firstDrawing(page), 36, true)
  await shown(page, facing)
  await standsWhereTyped(page, facing.nodes.box, tenth, 'on a tag, 36')
})

test('the short words beside a word that is wider than the room of a name break, while the name is typed, where the stage breaks them after Return, in a name set from the left: the title of a zone and a monospace name under a shape, whose letters stand as high in the field as on the stage', async ({ page }) => {
  expect(await openApp(page, 'sample=tiny&mode=2d')).toEqual([])
  const doc = drawing(await firstDrawing(page), 36, false)
  // The long word widens the box of the field: the words after it still stand a line each where the room ends.
  doc.nodes.zone.label = 'Internationalization of the pages'
  doc.nodes.orchestration.label = 'Orchestration service for teams'
  doc.nodes.orchestration.style.font = 'mono'
  await shown(page, doc)
  await standsWhereTyped(page, doc.nodes.zone, (size) => size / 10, 'the title of a zone')
  await standsWhereTyped(page, doc.nodes.orchestration, () => 2, 'a monospace name under a shape')
})
