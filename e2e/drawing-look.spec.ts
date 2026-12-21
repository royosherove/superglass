import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RESET } from '../src/ui/settings/words.ts'
import { lastNodeIds, nodeCount, openApp, openSettingsHeading, toSettingsTab, viewAtRest } from './helpers.ts'

/** The look of a whole drawing, by the list of commands: dark, neon, and back as it was drawn. */

/** The two looks, as the commands are named by them. */
const LOOKS = ['dark', 'neon']

/** What these cases read of a drawing as the page keeps it. */
interface Drawing {
  settings: { background: string; palette?: string; paletteOver?: string }
  nodes: Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }>
  diagrams?: Record<string, { edges: Record<string, { style: { color: string } }> }>
}

/** The colours of the connectors of the diagrams inside shapes, diagram by diagram. */
const inkInside = (doc: Drawing): string[][] => Object.values(doc.diagrams ?? {}).map((inner) => Object.values(inner.edges).map((edge) => edge.style.color))

const INTERFACES = { classic: 'mode=2d', simple: 'mode=2d&shell=lean' }
/** An example with diagrams inside shapes, whose way back from a look is whole. */
const EXAMPLE = 'sample=workflow-3d'
const NEON = 'look.drawing.neon'
const AS_DRAWN = 'look.drawing.none'

const drawing = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc as unknown) as Promise<Drawing>
/** A value as a text that does not depend on the order of its keys. */
const asText = (value: unknown): string =>
  JSON.stringify(value, (_key, one: unknown) => (one && typeof one === 'object' && !Array.isArray(one) ? Object.fromEntries(Object.entries(one).sort(([a], [b]) => a.localeCompare(b))) : one))
/** The whole drawing as the page keeps it, as one text. */
const savedText = async (page: Page) => asText(await drawing(page))
const steps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const messages = (page: Page) => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))
const titleOf = (page: Page, id: string) => page.evaluate((command) => window.__app.allCommands().find((one: { id: string }) => one.id === command).title as string, id)

/** Opens the list of commands, types the words and sees that the command's row leads. */
async function leadsByWords(page: Page, words: string, id: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(await titleOf(page, id))
}

/** Types the words into the list of commands and presses Enter on the row that leads, which is the command's. */
async function runByWords(page: Page, words: string, id: string): Promise<void> {
  await leadsByWords(page, words, id)
  await page.keyboard.press('Enter')
}

/** The colours of the page at places of the open diagram, each said in the units of the drawing. */
async function coloursAt(page: Page, places: Array<{ x: number; z: number }>): Promise<number[][]> {
  const points = await page.evaluate((at) => {
    const camera = window.__app.bridge.root.camera
    camera.updateMatrixWorld()
    const rect = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    return at.map(({ x, z }) => {
      const seen = camera.position.clone().set(x, 0, z).project(camera)
      return [Math.round(rect.left + ((seen.x + 1) / 2) * rect.width), Math.round(rect.top + ((1 - seen.y) / 2) * rect.height)]
    })
  }, places)
  const picture = (await page.screenshot()).toString('base64')
  return page.evaluate(
    async ({ base64, at }) => {
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      context.drawImage(bitmap, 0, 0)
      return at.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3)))
    },
    { base64: picture, at: points },
  )
}

const rgb = (colour: string): number[] => [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
/** How far two colours are apart, over their three channels. */
const apart = (one: number[], other: number[]): number => one.reduce((sum, channel, index) => sum + Math.abs(channel - other[index]), 0)
/** Two colours that the eye tells apart at a glance: well over what a near black block is from a black canvas. */
const TOLD_APART = 90

/** A place of the bare canvas: left of every shape of the open diagram, level with the middle of them. */
function bareCanvas(doc: Drawing): { x: number; z: number } {
  const nodes = Object.values(doc.nodes)
  const left = Math.min(...nodes.map((node) => node.position.x - node.size.width / 2))
  const depths = nodes.map((node) => node.position.z)
  return { x: left - 30, z: (Math.min(...depths) + Math.max(...depths)) / 2 }
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`Drawing look: Neon from the list of commands turns every diagram of the drawing in one step of Undo and says what it did; As drawn gives the saved text back; a reload keeps the look (the ${name} interface)`, async ({ page }) => {
    // An example opened from a link is not kept by the browser: its drawing is laid into a page of the browser's own, which keeps it.
    await openApp(page, `${EXAMPLE}&${query}`)
    const example = await drawing(page)
    const errors = await openApp(page, query)
    await page.evaluate((doc) => {
      const store = window.__app.useDoc.getState()
      store.setDocument(doc)
      // No grid, so that a place of the bare canvas shows the canvas colour alone.
      store.updateSettings({ showGrid: false })
      window.__app.runCommand('view.fit')
    }, example as unknown)
    const start = await savedText(page)
    const before = await drawing(page)
    const stepsBefore = await steps(page)

    await runByWords(page, 'neon', NEON)
    const turned = await drawing(page)
    expect([turned.settings.palette, turned.settings.paletteOver]).toEqual(['neon', before.settings.background])
    expect(turned.settings.background).not.toBe(before.settings.background)
    // The diagrams inside shapes turned too: each has connectors, and none keeps the colours it had.
    expect(inkInside(before).every((inks) => inks.length > 0)).toBe(true)
    expect(inkInside(turned).filter((inks, index) => asText(inks) === asText(inkInside(before)[index]))).toEqual([])
    expect(await steps(page)).toBe(stepsBefore + 1)
    const neonSaid = `${await titleOf(page, NEON)}. `
    expect((await messages(page)).filter((message) => message.startsWith(neonSaid))).toHaveLength(1)
    const inNeon = await savedText(page)
    expect(inNeon).not.toBe(start)

    await viewAtRest(page)
    const [canvas] = await coloursAt(page, [bareCanvas(turned)])
    expect(apart(canvas, rgb(turned.settings.background))).toBeLessThan(24)

    // The row of the look that the drawing is in is ticked.
    await leadsByWords(page, 'neon', NEON)
    await expect(page.locator('.palette__row[aria-selected="true"] .palette__lead svg')).toHaveCount(1)
    await page.keyboard.press('Escape')

    // A reload: the look is kept with the drawing.
    await page.waitForTimeout(1500)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    expect(await savedText(page)).toBe(inNeon)
    await leadsByWords(page, 'neon', NEON)
    await expect(page.locator('.palette__row[aria-selected="true"] .palette__lead svg')).toHaveCount(1)
    await page.keyboard.press('Escape')

    await runByWords(page, 'drawing look as', AS_DRAWN)
    expect(await savedText(page)).toBe(start)

    // After the reload the page has the one step: Undo and Redo walk the two texts.
    await page.keyboard.press('ControlOrMeta+Z')
    expect(await savedText(page)).toBe(inNeon)
    await page.keyboard.press('ControlOrMeta+Shift+Z')
    expect(await savedText(page)).toBe(start)
    expect(errors).toEqual([])
  })
}

test('a sticky note is told from the canvas in the dark and in the neon look', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => {
    const store = () => window.__app.useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string; updateSettings(patch: unknown): void }
    store().newDocument('A note in a look')
    store().updateSettings({ showGrid: false })
    const layerId = store().doc.layers[0].id
    store().addNode({ id: 'note', layerId, kind: 'note', label: 'Call the vendor', x: -150, z: 0 })
    store().addNode({ id: 'white', layerId, kind: 'box', label: 'White box', x: 150, z: 0, style: { fill: '#ffffff' } })
  })
  for (const look of LOOKS) {
    await page.evaluate((id) => window.__app.runCommand(id), `look.drawing.${look}`)
    await page.evaluate(() => window.__app.runCommand('view.fit'))
    await viewAtRest(page)
    const note = (await drawing(page)).nodes.note
    // Inside the note, clear of its words, and on the bare canvas left of it.
    const [inside, beside] = await coloursAt(page, [
      { x: note.position.x, z: note.position.z - note.size.depth * 0.38 },
      { x: note.position.x - note.size.width / 2 - 30, z: note.position.z },
    ])
    expect(apart(beside, rgb((await drawing(page)).settings.background)), `the canvas beside the note, ${look}`).toBeLessThan(24)
    expect(apart(inside, beside), `the note against the canvas, ${look}`).toBeGreaterThan(TOLD_APART)
  }
  expect(errors).toEqual([])
})

const DARK = 'look.drawing.dark'
/** The look that each command lays, as the drawing keeps it. */
const KEPT_AS: Record<string, string> = { [DARK]: 'dark', [NEON]: 'neon', [AS_DRAWN]: 'none' }
/** The words that lead to each command in the list. */
const WORDS: Record<string, string> = { [DARK]: 'drawing look dark', [NEON]: 'neon', [AS_DRAWN]: 'drawing look as' }
/** An example with border and text colours of its own that do not read on a dark canvas. */
const OWN_COLOURS = 'sample=whiteboard-workflow'
/** The key under which the app keeps the open drawing by itself, and opens it again (`AUTOSAVE_KEY` of src/persistence/storage.ts). */
const KEPT_UNDER = 'superglass.autosave.v1'

/** The page loaded again, once the browser keeps the drawing in the look that a command laid. */
async function reloadedAfter(page: Page, command: string): Promise<void> {
  await page.waitForFunction(({ key, look }) => (/"palette":\s*"(\w+)"/.exec(localStorage.getItem(key) ?? '')?.[1] ?? 'none') === look, { key: KEPT_UNDER, look: KEPT_AS[command] })
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
}

test('Drawing look: Dark, a reload, then As drawn gives the saved text of the drawing back to the letter, colours of its own too; the same after Neon and after Dark then Neon', async ({ page }) => {
  await openApp(page, `${OWN_COLOURS}&mode=2d`)
  const example = await drawing(page)
  const errors = await openApp(page, 'mode=2d')
  await page.evaluate((doc) => window.__app.useDoc.getState().setDocument(doc), example as unknown)
  const start = await savedText(page)

  for (const way of [[DARK], [NEON], [DARK, NEON]]) {
    for (const look of way) {
      await runByWords(page, WORDS[look], look)
      const said = (await messages(page)).at(-1) ?? ''
      expect(said.startsWith(`${await titleOf(page, look)}. `), said).toBe(true)
      // The colours of the example's own that Dark makes automatic, as a plain figure, with the way back.
      if (look === DARK && way.length === 1) expect(said).toContain(` 14 border, text or connector colours of your own are automatic now: “${(await titleOf(page, AS_DRAWN)).split(': ')[1]}” brings them back.`)
      await reloadedAfter(page, look)
    }
    const inLook = await savedText(page)
    expect(inLook).not.toBe(start)

    await runByWords(page, WORDS[AS_DRAWN], AS_DRAWN)
    expect(await savedText(page)).toBe(start)
    // After the reload the page has the one step: Undo and Redo walk the two texts.
    await page.keyboard.press('ControlOrMeta+Z')
    expect(await savedText(page)).toBe(inLook)
    await page.keyboard.press('ControlOrMeta+Shift+Z')
    expect(await savedText(page)).toBe(start)
    await reloadedAfter(page, AS_DRAWN)
    expect(await savedText(page)).toBe(start)
  }
  expect(errors).toEqual([])
})

const settings = (page: Page) => page.locator('.k-dialog.settings')
/** The line of the look of the drawing in Settings, and the choice that is made on it. */
const lookLine = (page: Page) => settings(page).locator('[data-settings-part="drawingLook"]')
const lookChosen = (page: Page) => lookLine(page).locator('[role="radio"][aria-checked="true"]')
/** How far the rows of the tab that shows are higher than their panel: nought where the tab shows whole. */
const toScroll = (page: Page) => settings(page).locator('.settings__panel:not([hidden])').evaluate((panel) => panel.scrollHeight - panel.clientHeight)
/** Whether the line stands whole among the rows of its tab as they show: behind an open heading the rows may scroll. */
const lineInSight = (page: Page) =>
  lookLine(page).evaluate((line) => {
    const [rows, own] = [line.closest('.settings__panel')!, line].map((one) => one.getBoundingClientRect())
    return rows.top <= own.top && own.bottom <= rows.bottom
  })
/** The name of a look as its row of the list of commands says it after the name of the thing. */
const lookName = async (page: Page, id: string) => (await titleOf(page, id)).split(': ')[1]

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in Settings, Look, the line Drawing look shows the look of the drawing; a press of Neon turns the stage behind the dialog in one step of Undo and says the message of the row; Reset this tab to defaults leaves the look; the tab shows whole until the heading opens, and the line stays in sight at the largest text size (the ${name} interface)`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&${query}`)
    const before = await drawing(page)
    const stepsBefore = await steps(page)
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(settings(page)).toBeVisible()
    await toSettingsTab(page, 'Look')
    await expect(lookChosen(page)).toHaveText(await lookName(page, AS_DRAWN))
    expect(await toScroll(page)).toBe(0)

    // The line stands behind the heading "This drawing". From the heading, Tab reaches the three choices as one stop;
    // from the first, the Left arrow goes round to the last and chooses it.
    await openSettingsHeading(page, 'This drawing')
    for (let tabs = 0; tabs < 40 && !(await lookLine(page).evaluate((line) => line.contains(document.activeElement))); tabs++) await page.keyboard.press('Tab')
    await expect(lookChosen(page)).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(lookChosen(page)).toHaveText(await lookName(page, NEON))
    await expect(lookChosen(page)).toBeFocused()
    const turned = await drawing(page)
    expect([turned.settings.palette, turned.settings.paletteOver]).toEqual(['neon', before.settings.background])
    expect(turned.settings.background).not.toBe(before.settings.background)
    expect(await steps(page)).toBe(stepsBefore + 1)
    const neonSaid = `${await titleOf(page, NEON)}. `
    expect((await messages(page)).filter((message) => message.startsWith(neonSaid))).toHaveLength(1)

    // At the largest text size the three choices still stand on the line of the heading, and the line is still in sight.
    for (let larger = 0; larger < 3; larger++) await page.evaluate(() => window.__app.runCommand('settings.textLarger'))
    const [heading, choices] = await lookLine(page).evaluate((line) => [line.querySelector('.settings__part-head'), line.querySelector('[role="radiogroup"]')].map((one) => one!.getBoundingClientRect()).map((box) => ({ top: box.top, bottom: box.bottom })))
    expect(choices.top < heading.bottom && heading.top < choices.bottom, 'the choices beside the heading').toBe(true)
    expect(await lineInSight(page), 'the line in sight').toBe(true)

    // The reset brings the text size of this browser back and leaves the look, which the drawing keeps.
    await settings(page).getByRole('button', { name: RESET }).click()
    await expect(lookChosen(page)).toHaveText(await lookName(page, NEON))
    expect((await drawing(page)).settings.palette).toBe('neon')
    expect(errors).toEqual([])
  })
}

test('a box and a database added while the drawing is in Neon stand in the look at once, the look set again turns nothing, and As drawn gives the shapes that the same keys add with no look', async ({ page }) => {
  const errors = await openApp(page, INTERFACES.classic)
  const styleOf = async (id: string) => ((await drawing(page)).nodes[id] as unknown as { style: Record<string, unknown> }).style
  /** A shape taken by "/" and its name with nothing selected and dropped by Enter: its id, once the drawing holds it. */
  const added = async (name: string, leads: string): Promise<string> => {
    const before = await nodeCount(page)
    await page.evaluate(() => window.__app.useUI.getState().clearSelection())
    await page.keyboard.press('/')
    await page.keyboard.type(name)
    await expect(page.locator('[role="dialog"] [role="option"][aria-selected="true"]')).toContainText(leads)
    await page.keyboard.press('Enter')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().placing !== null)).toBe(true)
    await page.keyboard.press('Enter')
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
    const [id] = await lastNodeIds(page, 1)
    await page.keyboard.press('Escape')
    return id
  }

  // With no look: the two shapes as their keys add them, and the box is the neighbour of the next one.
  const neighbour = await added('box', 'Box')
  const plainBox = await styleOf(neighbour)
  const plainDatabase = await styleOf(await added('database', 'Database'))

  await runByWords(page, WORDS[NEON], NEON)
  await expect.poll(async () => (await drawing(page)).settings.palette).toBe('neon')
  const box = await added('box', 'Box')
  const database = await added('database', 'Database')
  const worn = await styleOf(neighbour)
  expect(worn.fill).not.toBe(plainBox.fill)
  expect(await styleOf(box)).toEqual(worn)
  expect(await styleOf(database)).toEqual(plainDatabase)

  // The look set again finds nothing to turn: no step of Undo, and the message says so.
  const before = await steps(page)
  await runByWords(page, WORDS[NEON], NEON)
  await expect.poll(async () => (await messages(page)).at(-1)).toContain('already')
  expect(await steps(page)).toBe(before)

  await runByWords(page, WORDS[AS_DRAWN], AS_DRAWN)
  await expect.poll(async () => (await drawing(page)).settings.palette).toBeUndefined()
  expect([await styleOf(box), await styleOf(database), await styleOf(neighbour)]).toEqual([plainBox, plainDatabase, plainBox])
  expect(errors).toEqual([])
})

test('the block Review inserted on a connector while the drawing is in Neon comes in the look at once, the look set again turns nothing, and As drawn gives the connectors that the same keys insert with no look', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  interface Line {
    id: string
    source: { nodeId: string }
    target: { nodeId: string }
    style: Record<string, unknown>
    factory?: { on?: string }
  }
  const read = () => page.evaluate(() => window.__app.useDoc.getState().doc as unknown) as Promise<{ nodes: Record<string, { id: string; label: string }>; edges: Record<string, Line> }>
  const opened = await read()
  const last = Object.values(opened.nodes).find((node) => node.label === 'Main branch')
  const cut = Object.values(opened.edges).find((line) => line.target.nodeId === last?.id) as Line
  /** What the block brought: the style of each new connector, by the names of the shapes at its ends and the outcome that it waits for. */
  const brought = async (): Promise<Record<string, string>> => {
    const now = await read()
    const named = (id: string): string => now.nodes[id].label
    const lines = Object.values(now.edges).filter((line) => !opened.edges[line.id])
    return Object.fromEntries(lines.map((line) => [`${named(line.source.nodeId)} to ${named(line.target.nodeId)} ${line.factory?.on ?? ''}`, asText(line.style)]))
  }
  /** Review, by the list of commands and the keys of its dialog, with the connector into the last shape selected. */
  const insertReview = async (): Promise<void> => {
    await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [id] }), cut.id)
    await runByWords(page, 'insert a block', 'insert.block')
    await expect(page.getByRole('combobox', { name: 'Search the blocks' })).toBeFocused()
    await page.keyboard.type('review')
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveAttribute('data-block', 'review')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect.poll(() => nodeCount(page)).toBe(Object.keys(opened.nodes).length + 3)
  }

  // With no look: the connectors that the block brings, as the keys insert them.
  await insertReview()
  const plain = await brought()
  expect(Object.keys(plain)).toHaveLength(6)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => nodeCount(page)).toBe(Object.keys(opened.nodes).length)

  await runByWords(page, WORDS[NEON], NEON)
  await expect.poll(async () => (await drawing(page)).settings.palette).toBe('neon')
  await insertReview()
  const worn = await brought()
  expect(Object.keys(worn).sort()).toEqual(Object.keys(plain).sort())
  // The two connectors of the block and the two wires that go on wear the colour of the look; the two that send work back keep theirs.
  expect(Object.keys(worn).filter((ends) => worn[ends] !== plain[ends])).toHaveLength(4)

  // The look set again finds nothing to turn: no step of Undo, and the message says so.
  const before = await steps(page)
  await runByWords(page, WORDS[NEON], NEON)
  await expect.poll(async () => (await messages(page)).at(-1)).toContain('already')
  expect(await steps(page)).toBe(before)

  await runByWords(page, WORDS[AS_DRAWN], AS_DRAWN)
  await expect.poll(async () => (await drawing(page)).settings.palette).toBeUndefined()
  expect(await brought()).toEqual(plain)
  expect(errors).toEqual([])
})

/** The example that comes in a look, by its id and by the name on its card. */
const NIGHT = { id: 'bike-share-at-night', name: 'A bike share at night' }
/** What the open drawing is named, the view that it is in, each font that a shape says with the kind of the shape, and each way that a shape says to draw its icon. */
const shownOf = (page: Page) =>
  page.evaluate(() => {
    const doc = window.__app.useDoc.getState().doc as { name: string; nodes: Record<string, { kind: string; style: { font?: string; iconMode?: string } }> }
    const shapes = Object.values(doc.nodes)
    return {
      name: doc.name,
      view: window.__app.useUI.getState().viewMode as string,
      fonts: shapes.flatMap((shape) => (shape.style.font === undefined ? [] : [`${shape.kind} ${shape.style.font}`])),
      iconModes: [...new Set(shapes.flatMap((shape) => (shape.style.iconMode === undefined ? [] : [shape.style.iconMode])))],
    }
  })

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`the example A bike share at night opens in the look Dark with a title in the monospace font and its icons in one colour; As drawn brings the light drawing back in one step of Undo and leaves the title and the icons as they are; Undo gives the dark drawing back to the letter (the ${name} interface)`, async ({ page }) => {
    const errors = await openApp(page, `sample=${NIGHT.id}&${query}`)
    // No grid, so that a place of the bare canvas shows the canvas colour alone: laid before a step of Undo is counted and before the opening is read.
    await page.evaluate(() => window.__app.useDoc.getState().updateSettings({ showGrid: false }))
    await viewAtRest(page)
    const opening = await savedText(page)
    const opened = await drawing(page)
    const stepsBefore = await steps(page)
    const place = bareCanvas(opened)
    const colourThere = async () => (await coloursAt(page, [place]))[0]

    // One title in the monospace font, and every shape that says how its icon is drawn says one colour.
    const said = { name: NIGHT.name, view: '2d', fonts: ['text mono'], iconModes: ['mono'] }
    await expect.poll(() => shownOf(page)).toEqual(said)
    expect(opened.settings.palette).toBe('dark')
    await expect.poll(async () => apart(await colourThere(), rgb(opened.settings.background))).toBeLessThan(TOLD_APART)
    const dark = await colourThere()

    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(settings(page)).toBeVisible()
    await toSettingsTab(page, 'Look')
    await expect(lookChosen(page)).toHaveText(await lookName(page, DARK))
    await page.keyboard.press('Escape')
    await expect(settings(page)).toHaveCount(0)

    await runByWords(page, WORDS[AS_DRAWN], AS_DRAWN)
    await expect.poll(() => steps(page)).toBe(stepsBefore + 1)
    const message = `${await titleOf(page, AS_DRAWN)}. `
    await expect.poll(async () => (await messages(page)).filter((one) => one.startsWith(message))).toHaveLength(1)
    await expect.poll(async () => (await drawing(page)).settings.palette).toBeUndefined()
    await viewAtRest(page)
    await expect.poll(async () => apart(await colourThere(), dark)).toBeGreaterThan(TOLD_APART)
    expect(await shownOf(page)).toEqual(said)

    await page.keyboard.press('ControlOrMeta+Z')
    await expect.poll(() => savedText(page)).toBe(opening)
    expect(errors).toEqual([])
  })
}
