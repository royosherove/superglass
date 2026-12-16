import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { typeItsName } from '../src/factory/words/leanLines.ts'
import { ENTER_WORD, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A shape picked in the list of commands lands connected: after "/" and a choice of a shape, the shape that
 * was selected is joined to the new one by itself (the list has a way to leave the connector out).
 * These steps at 1280 x 720 with real keys and a real pointer, in the classic UI and in the simple one
 * (switched on by a press on the status bar's switch): "Product" pressed, the list's key, "database", Return.
 * And the same road in Basic, where the list offers outlines: "cylinder". And to a shape that is already on the
 * drawing: "developer", Down to its row, Option+Return. What the list says is read from the page; what landed,
 * from the app's drawing.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BUILD = 'sample=ai-software-factory&view=build&mode=2d'
const BASIC = 'sample=ai-software-factory&app=basic&mode=2d'
const SWITCH = 'button.chrome-status__shell'
const FIELD = '.palette input'
const SEARCH = '.palette .palette__search'
const LIST = '.palette .palette__list'
const LINE = '.palette .palette__joins'
const SAYS = `${LINE} .palette__joins-says`
/** The line's one button: the × while a pick connects, and in its place the way back once the connection was taken off. */
const BUTTON = `${LINE} button`
const LIT = '.palette [role="option"][aria-selected="true"]'
/** How tall the line is (src/commands/palette/palette.css). */
const LINE_HEIGHT = 28

interface Shape {
  id: string
  label: string
}

interface Way {
  source: { nodeId: string }
  target: { nodeId: string }
}

interface Drawn {
  shapes: number
  connectors: number
  layers: number
  selected: string[]
  /** The concept or outline in the hand; null with nothing in it. */
  inHand: string | null
  /** The name on the shape whose name is open. */
  nameOpenOn: string | null
  /** What is written on the shapes that connectors lead to from "Product". */
  fromProduct: string[]
}

const drawn = (page: Page): Promise<Drawn> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const doc = useDoc.getState().doc as { nodes: Record<string, Shape>; edges: Record<string, Way>; layers: unknown[] }
    const ui = useUI.getState()
    const name = (id: string): string => doc.nodes[id]?.label ?? ''
    const product = Object.values(doc.nodes).find((shape) => shape.label === 'Product')
    return {
      shapes: Object.keys(doc.nodes).length,
      connectors: Object.keys(doc.edges).length,
      layers: doc.layers.length,
      selected: ui.selection.nodeIds.map(name),
      inHand: ui.tool === 'place' ? (ui.placing?.concept ?? ui.placing?.kind ?? null) : null,
      nameOpenOn: ui.editing?.type === 'node' ? name(ui.editing.id) : null,
      fromProduct: Object.values(doc.edges)
        .filter((way) => way.source.nodeId === product?.id)
        .map((way) => name(way.target.nodeId))
        .sort(),
    }
  })

/** One press of the pointer: it travels to the place, as a hand's does, and presses where it rests. */
async function pressAt(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 30, at.y - 20, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
}

async function pressOn(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).boundingBox())!
  await pressAt(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
}

/** The sample in Build, in the classic UI or, by a press on the status bar's switch, in the simple one. */
async function open(page: Page, shell: 'classic' | 'simple', query = BUILD): Promise<void> {
  await openApp(page, query)
  if (shell === 'classic') return
  await pressOn(page, SWITCH)
  await expect(page.locator('.app--lean')).toHaveCount(1)
}

/** "Product" pressed, and nothing else selected: the drawing as it stands then. */
async function productPressed(page: Page): Promise<Drawn> {
  await viewAtRest(page)
  const id = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[]).find((shape) => shape.label === 'Product')!.id)
  await pressAt(page, await shapeOnPage(page, id))
  await expect.poll(async () => (await drawn(page)).selected).toEqual(['Product'])
  return drawn(page)
}

/** The list's key and a word: the row that is lit for it. */
async function listFor(page: Page, word: string): Promise<void> {
  await page.keyboard.press('/')
  await expect(page.locator(FIELD)).toBeFocused()
  await page.keyboard.type(word)
  await expect(page.locator(LIT)).toHaveCount(1)
}

const lit = (page: Page) => page.locator(LIT).getAttribute('data-command')

/** Down the list until the lit row is the row of the shape of the drawing that has this name. */
async function downToDrawn(page: Page, name: string): Promise<void> {
  const onIt = async (): Promise<boolean> => (await page.locator(LIT).getAttribute('data-item')) !== null && (await page.locator(`${LIT} .palette__title`).innerText()) === name
  for (let presses = 0; presses < 20 && !(await onIt()); presses++) await page.keyboard.press('ArrowDown')
  expect(await onIt()).toBe(true)
}

/** Where the field's band ends and where the rows begin, on the page. */
async function fieldAndRows(page: Page): Promise<{ fieldEnds: number; rowsBegin: number }> {
  const search = (await page.locator(SEARCH).boundingBox())!
  const list = (await page.locator(LIST).boundingBox())!
  return { fieldEnds: search.y + search.height, rowsBegin: list.y }
}

for (const shell of ['classic', 'simple'] as const) {
  test.describe(`a shape picked in the list while “Product” is selected, in the ${shell} UI`, () => {
    test('the list says “Connects from Product” between its field and its rows, and Return lands the database at once, connected from Product, its name open; one Undo takes the shape, its connector and its name', { tag: '@smoke' }, async ({ page }) => {
      await open(page, shell)
      const before = await productPressed(page)
      await listFor(page, 'database')
      expect(await lit(page)).toBe('insert.concept.database')
      await expect(page.locator(SAYS)).toHaveText('Connects from Product')
      await expect(page.locator(BUTTON)).toHaveAccessibleName('Take the connection off')
      await expect(page.locator(`${LINE} kbd.k-kbd`)).toBeVisible()
      const line = (await page.locator(LINE).boundingBox())!
      const { fieldEnds, rowsBegin } = await fieldAndRows(page)
      expect([Math.round(line.y - fieldEnds), Math.round(rowsBegin - line.y)]).toEqual([0, LINE_HEIGHT])

      await page.keyboard.press('Enter')
      const landed = { ...before, shapes: before.shapes + 1, connectors: before.connectors + 1, selected: ['Database'], nameOpenOn: 'Database', fromProduct: [...before.fromProduct, 'Database'].sort() }
      await expect.poll(() => drawn(page)).toEqual(landed)

      await page.keyboard.type('Ledger')
      await page.keyboard.press('Enter')
      await expect.poll(() => drawn(page)).toEqual({ ...landed, selected: ['Ledger'], nameOpenOn: null, fromProduct: [...before.fromProduct, 'Ledger'].sort() })
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => [(await drawn(page)).shapes, (await drawn(page)).connectors]).toEqual([before.shapes, before.connectors])
    })

    test(`${shell === 'classic' ? 'the next Return keeps the name the shape came with and closes it' : 'the next Return is passed over once and the foot line says so, and the Return after it keeps the name the shape came with and closes it'}: the list’s key then opens the list again, and no letter of it goes into the name`, async ({ page }) => {
      await open(page, shell)
      const before = await productPressed(page)
      await listFor(page, 'queue')
      await page.keyboard.press('Enter')
      await expect.poll(async () => (await drawn(page)).nameOpenOn).toBe('Queue')
      await page.keyboard.press('Enter')
      if (shell === 'simple') {
        await expect(page.locator('.app__status .chrome-status__hint')).toHaveText(typeItsName(ENTER_WORD, 'Queue'))
        expect((await drawn(page)).nameOpenOn).toBe('Queue')
        await page.keyboard.press('Enter')
      }
      await expect.poll(async () => (await drawn(page)).nameOpenOn).toBeNull()

      await page.keyboard.press('/')
      await expect(page.locator(FIELD)).toBeFocused()
      await expect(page.locator(FIELD)).toHaveValue('')
      expect(await drawn(page)).toEqual({ ...before, shapes: before.shapes + 1, connectors: before.connectors + 1, selected: ['Queue'], fromProduct: [...before.fromProduct, 'Queue'].sort() })
    })

    test(`the × takes the connection off: the line reads “Lands on its own”, ${shell === 'classic' ? 'Return puts the database in the hand with Product let go, and the next Return lands it connected to nothing' : 'and Return lands the database at once, connected to nothing, its name open'}`, async ({ page }) => {
      await open(page, shell)
      const before = await productPressed(page)
      await listFor(page, 'database')
      await pressOn(page, BUTTON)
      await expect(page.locator(SAYS)).toHaveText('Lands on its own')
      await expect(page.locator(BUTTON)).toHaveAccessibleName('Put the connection back')
      await expect(page.locator(`${LINE} kbd.k-kbd`)).toBeHidden()
      await expect(page.locator(FIELD)).toBeFocused()

      await page.keyboard.press('Enter')
      if (shell === 'classic') {
        await expect.poll(() => drawn(page)).toEqual({ ...before, selected: [], inHand: 'database' })
        await page.keyboard.press('Enter')
      }
      await expect.poll(() => drawn(page)).toEqual({ ...before, shapes: before.shapes + 1, selected: ['Database'], nameOpenOn: 'Database' })
    })

    test('after the ×, a second press where the pointer rests puts the connection back: the line reads “Connects from Product” again, with its × and its key, and Return lands the database connected', async ({ page }) => {
      await open(page, shell)
      const before = await productPressed(page)
      await listFor(page, 'database')
      await pressOn(page, BUTTON)
      await expect(page.locator(BUTTON)).toHaveAccessibleName('Put the connection back')

      // The pointer has not moved: the button stands where the × stood.
      await page.mouse.down()
      await page.mouse.up()
      await expect(page.locator(SAYS)).toHaveText('Connects from Product')
      await expect(page.locator(BUTTON)).toHaveAccessibleName('Take the connection off')
      await expect(page.locator(`${LINE} kbd.k-kbd`)).toBeVisible()
      await expect(page.locator(FIELD)).toBeFocused()

      await page.keyboard.press('Enter')
      await expect
        .poll(() => drawn(page))
        .toEqual({ ...before, shapes: before.shapes + 1, connectors: before.connectors + 1, selected: ['Database'], nameOpenOn: 'Database', fromProduct: [...before.fromProduct, 'Database'].sort() })
    })

    test(`Option+Return picks without the connection, once: ${shell === 'classic' ? 'the database is in the hand and Product is let go' : 'the database lands at once, connected to nothing, its name open'}`, async ({ page }) => {
      await open(page, shell)
      const before = await productPressed(page)
      await listFor(page, 'database')
      await page.keyboard.press('Alt+Enter')
      await expect.poll(() => drawn(page)).toEqual(shell === 'classic' ? { ...before, selected: [], inHand: 'database' } : { ...before, shapes: before.shapes + 1, selected: ['Database'], nameOpenOn: 'Database' })
    })

    test('a press on the row does what Return does: the database lands connected from Product, its name open', async ({ page }) => {
      await open(page, shell)
      const before = await productPressed(page)
      await listFor(page, 'database')
      await pressOn(page, LIT)
      await expect
        .poll(() => drawn(page))
        .toEqual({ ...before, shapes: before.shapes + 1, connectors: before.connectors + 1, selected: ['Database'], nameOpenOn: 'Database', fromProduct: [...before.fromProduct, 'Database'].sort() })
    })

    test('Option+Return on the row of a shape that is already on the drawing connects Product to it: the line says so while the row is lit, one connector more leads from Product to Developer, Product is still selected and the list is closed; one Undo takes the connector; Return on the same row goes to Developer and draws nothing', async ({ page }) => {
      await open(page, shell)
      const before = await productPressed(page)
      expect(before.fromProduct).toEqual(['Chat message'])

      // A shape that Product leads to already: the line is there and says nothing.
      await listFor(page, 'chat')
      await downToDrawn(page, 'Chat message')
      await expect(page.locator(LINE)).toHaveCount(1)
      await expect(page.locator(LINE)).toHaveText('')
      const withNothingToConnect = await fieldAndRows(page)
      await page.keyboard.press('Escape')
      await expect(page.locator(FIELD)).toHaveCount(0)

      await listFor(page, 'developer')
      await downToDrawn(page, 'Developer')
      await expect(page.locator(`${LINE} kbd.k-kbd`)).toBeVisible()
      await expect(page.locator(`${LINE} kbd.k-kbd__key`)).toHaveCount(2)
      await expect(page.locator(SAYS)).toHaveText('connects Product to Developer')
      await expect(page.locator(BUTTON)).toHaveCount(0)
      expect(await fieldAndRows(page)).toEqual(withNothingToConnect)

      await page.keyboard.press('Alt+Enter')
      await expect(page.locator(FIELD)).toHaveCount(0)
      await expect.poll(() => drawn(page)).toEqual({ ...before, connectors: before.connectors + 1, fromProduct: ['Chat message', 'Developer'] })
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => drawn(page)).toEqual(before)

      await listFor(page, 'developer')
      await downToDrawn(page, 'Developer')
      await page.keyboard.press('Enter')
      await expect(page.locator(FIELD)).toHaveCount(0)
      await expect.poll(() => drawn(page)).toEqual({ ...before, selected: ['Developer'] })
    })
  })
}

test.describe('a shape picked in the list while “Product” is selected, in Basic', () => {
  test('the list says “Connects from Product” and Return lands the cylinder at once, connected from Product, its name open; one Undo takes the shape and its connector', async ({ page }) => {
    await open(page, 'classic', BASIC)
    const before = await productPressed(page)
    await listFor(page, 'cylinder')
    expect(await lit(page)).toMatch(/^insert\./)
    await expect(page.locator(SAYS)).toHaveText('Connects from Product')
    await expect(page.locator(BUTTON)).toHaveAccessibleName('Take the connection off')
    await expect(page.locator(`${LINE} kbd.k-kbd`)).toBeVisible()

    await page.keyboard.press('Enter')
    await expect.poll(async () => (await drawn(page)).shapes).toBe(before.shapes + 1)
    const landed = await drawn(page)
    // The cylinder comes with the name Basic gives it: read from the drawing, not typed here.
    const [cylinder] = landed.selected
    expect(landed).toEqual({ ...before, shapes: before.shapes + 1, connectors: before.connectors + 1, selected: [cylinder], nameOpenOn: cylinder, fromProduct: [...before.fromProduct, cylinder].sort() })

    // Escape keeps the name it came with. (A name typed for it would be a step of its own, as for every new shape in Basic.)
    await page.keyboard.press('Escape')
    await expect.poll(() => drawn(page)).toEqual({ ...landed, nameOpenOn: null })
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(async () => [(await drawn(page)).shapes, (await drawn(page)).connectors]).toEqual([before.shapes, before.connectors])
  })
})

test.describe('where the line stands, measured', () => {
  test('with nothing selected the list has no line and its rows begin right under the field, as they always did', async ({ page }) => {
    await open(page, 'classic')
    await listFor(page, 'database')
    await expect(page.locator(LINE)).toHaveCount(0)
    expect(await fieldAndRows(page).then(({ fieldEnds, rowsBegin }) => Math.round(rowsBegin - fieldEnds))).toBe(0)
  })

  test('with one shape selected the rows stand still while the highlight passes from a shape’s row to a command’s: the line keeps its room and says nothing there', async ({ page }) => {
    await open(page, 'classic')
    await productPressed(page)
    await listFor(page, 'database')
    await expect(page.locator(SAYS)).toHaveText('Connects from Product')
    const onAShape = await fieldAndRows(page)

    // Down the list to the first row that is no shape.
    for (let presses = 0; presses < 40 && (await lit(page))?.startsWith('insert.'); presses++) await page.keyboard.press('ArrowDown')
    expect(await lit(page)).not.toMatch(/^insert\./)
    await expect(page.locator(SAYS)).toHaveCount(0)
    await expect(page.locator(LINE)).toHaveCount(1)
    expect(await fieldAndRows(page)).toEqual(onAShape)
    expect(Math.round(onAShape.rowsBegin - onAShape.fieldEnds)).toBe(LINE_HEIGHT)
  })
})

const flowPlays = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.sim.useSim.getState().playing as boolean)
const firstCommand = (page: Page) => page.locator('.palette [data-command]').first().getAttribute('data-command')

test.describe('the beginning of a shape’s name after “/”, on a new diagram in the simple UI', () => {
  test('“/”, “data” and Return give a Database and play no data flow; the list that Ctrl+K opens still leads with “Play data flow” for “data”; “/” and “open” light the command whose first word that is', async ({ page }) => {
    // Basic, where the simple UI opens a first drawing and where the data flow's commands can run.
    await open(page, 'simple', BASIC)
    await page.keyboard.press('Alt+ControlOrMeta+n')
    await expect.poll(async () => (await drawn(page)).shapes).toBe(0)

    await listFor(page, 'data')
    expect(await lit(page)).toBe('insert.concept.database')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await drawn(page)).shapes).toBe(1)
    expect([(await drawn(page)).nameOpenOn, await flowPlays(page)]).toEqual(['Database', false])
    await page.keyboard.press('Escape')

    // Any other door: the list is for anything, and “data” may mean the flow.
    await page.keyboard.press('ControlOrMeta+k')
    await expect(page.locator(FIELD)).toBeFocused()
    await page.keyboard.type('data')
    await expect(page.locator(LIT)).toHaveCount(1)
    expect(await firstCommand(page)).toBe('flow.toggle')
    await page.keyboard.press('Escape')
    await expect(page.locator(FIELD)).toHaveCount(0)

    // A command's first word typed to its end is the command: no Return here, it would ask for a file to open.
    // “open”, not “use”: the way back to the advanced UI was “Use the classic UI” and reads “Change to advanced UI” now, so “use” lights the shape User.
    await listFor(page, 'open')
    expect(await lit(page)).toBe('file.open')
  })
})
