import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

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
