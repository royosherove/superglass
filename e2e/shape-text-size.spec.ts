import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import type { Object3D } from 'three'
import { TECH } from '../src/name.mjs'
import { lastNodeIds, nodeCount, openApp, openSettingsHeading, stageCentre, toSettingsTab, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/**
 * The size of the text on the shapes of a drawing: a person sets one number in Settings, by real keys and a
 * real pointer, in the classic and in the simple interface, and every text on every shape changes by the same
 * share. The sizes are read from the drawing, and one name from the stage once the view rests and the stage
 * draws no more.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** An example with pictures, zones and headings, and with diagrams inside its shapes, seen from above. */
const EXAMPLE = 'sample=ai-software-factory&mode=2d'
/** A page that names no example keeps its drawing in the browser. */
const INTERFACES = { classic: 'mode=2d', simple: 'mode=2d&shell=lean' }
/** Where the browser keeps the drawing that is open. */
const KEPT_UNDER = `${TECH.browserPrefix.written}autosave.v1`
/** The number typed in Settings: a third over the usual one. */
const LARGER = 20
/** The usual number, which the field shows where a drawing says none. */
const SHAPE_TEXT_SIZE = 15
/** A free text, which is made at 20, in the share of the number typed: a new one comes no smaller. */
const FREE_TEXT_LARGER = 26.67

/** A shape as far as this case reads it. */
interface Shape {
  id: string
  kind: string
  label: string
  style: { fontSize: number }
}
/** A drawing as far as this case reads it: the open diagram, the diagrams inside shapes and those under the open one. */
interface Drawing {
  nodes: Record<string, Shape>
  diagrams?: Record<string, { nodes: Record<string, Shape> }>
  trail?: Array<{ nodes: Record<string, Shape> }>
  settings: { shapeFontSize?: number }
}

const drawing = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc as unknown) as Promise<Drawing>
/** The open drawing as the app's own store sets it at another number: read in the page, and taken back by Undo before the case goes on. */
const atSize = (page: Page, size: number) =>
  page.evaluate((size) => {
    const { setShapeTextSize, undo } = window.__app.useDoc.getState()
    setShapeTextSize(size)
    const set = window.__app.useDoc.getState().doc as unknown
    undo()
    return set
  }, size) as Promise<Drawing>
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const keptNames = (page: Page) => page.evaluate(() => Object.keys(window.localStorage).sort())

/** The shapes of every diagram of a document: of the open one, of each one inside a shape and of each one under the open one. */
function shapesOf(doc: Drawing): Shape[] {
  const tables = [doc.nodes, ...Object.values(doc.diagrams ?? {}).map((inner) => inner.nodes), ...(doc.trail ?? []).map((under) => under.nodes)]
  return tables.flatMap((nodes) => Object.values(nodes))
}

/** The size that every shape of a document says, by the id of the shape, and what the drawing says for them all. */
function said(doc: Drawing): { sizes: Record<string, number>; ofDrawing: number | undefined } {
  return { sizes: Object.fromEntries(shapesOf(doc).map((node) => [node.id, node.style.fontSize])), ofDrawing: doc.settings.shapeFontSize }
}

/** The size at which the stage sets the name of one shape, once the view rests and the count of what a frame draws stands still. */
async function nameOnStage(page: Page, id: string, name: string): Promise<number | undefined> {
  await viewAtRest(page)
  return page.evaluate(
    async ([id, name]) => {
      const root = window.__app.bridge.root!
      const frame = () => new Promise((done) => requestAnimationFrame(done))
      const counts: number[] = []
      while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((calls) => calls === counts.at(-1)))) {
        root.invalidate()
        await frame()
        await frame()
        counts.push(root.gl.info.render.calls)
      }
      let size: number | undefined
      root.scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; fontSize?: unknown; textRenderInfo?: unknown }
        if (words.text === name && typeof words.fontSize === 'number' && words.textRenderInfo) size = words.fontSize
      })
      return size
    },
    [id, name] as const,
  )
}

/** Types a number into a field by keys, over what stands there. */
async function typeInto(page: Page, field: Locator, size: number): Promise<void> {
  await field.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(String(size))
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test.describe(`in the ${name} interface`, () => {
    test('a number typed in Settings makes every text on every shape larger by the same share, an arrow key writes nothing until the field is left, one Undo brings every size back, and a reload keeps the number', async ({ page }) => {
      // The app is loaded three times: the example, the page that keeps its drawing, and that page again.
      test.slow()
      // A page whose address names an example keeps nothing: the example goes to a page that does.
      await openApp(page, EXAMPLE)
      const example = await drawing(page)
      const errors = await openApp(page, query)
      await page.evaluate((doc) => window.__app.useDoc.getState().setDocument(doc), example as unknown)
      const first = await drawing(page)
      const atFirst = said(first)
      // The drawing of this case: shapes of more than one size, some of them in diagrams inside shapes, and no number of its own.
      expect(new Set(Object.values(atFirst.sizes)).size).toBeGreaterThan(1)
      expect(Object.values(first.diagrams ?? {}).flatMap((inner) => Object.keys(inner.nodes)).length).toBeGreaterThan(0)
      expect(atFirst.ofDrawing).toBeUndefined()
      // What the one function answers for that drawing at the number typed.
      const larger = said(await atSize(page, LARGER))
      expect(said(await drawing(page))).toEqual(atFirst)
      const picture = Object.values(first.nodes).find((node) => node.kind === 'art' && node.label.trim() !== '')!
      await expect.poll(() => nameOnStage(page, picture.id, picture.label)).toBe(picture.style.fontSize)

      // Settings by its key, the tab "Look": the field of the part shows the usual number.
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await openSettingsHeading(page, 'Text sizes in this drawing')
      const settings = page.locator('.k-dialog.settings')
      const field = settings.locator('[data-settings-part="shapeTextSize"] input')
      await expect(field).toHaveValue(String(SHAPE_TEXT_SIZE))
      const [steps, kept] = [await undoSteps(page), await keptNames(page)]

      // An arrow key: the number in the field changes, the drawing says nothing and no step of Undo is made.
      await field.click()
      await page.keyboard.press('ArrowUp')
      await expect(field).toHaveValue(String(SHAPE_TEXT_SIZE + 1))
      expect([said(await drawing(page)), await undoSteps(page)]).toEqual([atFirst, steps])

      // 20 typed and the field left by Tab: every size of every shape in the one share, as one step of Undo.
      await typeInto(page, field, LARGER)
      expect([said(await drawing(page)), await undoSteps(page)]).toEqual([atFirst, steps])
      await page.keyboard.press('Tab')
      await expect.poll(async () => said(await drawing(page))).toEqual(larger)
      expect(larger.ofDrawing).toBe(LARGER)
      expect([await undoSteps(page), await keptNames(page)]).toEqual([steps + 1, kept])

      // The dialog closed: the name of one picture stands on the stage larger by that share.
      await page.keyboard.press('Escape')
      await expect(settings).toBeHidden()
      await expect.poll(() => nameOnStage(page, picture.id, picture.label)).toBe(larger.sizes[picture.id])
      expect(larger.sizes[picture.id] / picture.style.fontSize).toBeCloseTo(LARGER / SHAPE_TEXT_SIZE, 2)

      // Undo by its key: every size and the settings as at first.
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(async () => said(await drawing(page))).toEqual(atFirst)
      expect('shapeFontSize' in (await drawing(page)).settings).toBe(false)

      // 20 again, and the dialog closed by its button while the number still stands unwritten in the field: it is written.
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await openSettingsHeading(page, 'Text sizes in this drawing')
      await typeInto(page, field, LARGER)
      await settings.locator('.k-dialog__foot').getByRole('button', { name: 'Done' }).click()
      await expect(settings).toBeHidden()
      await expect.poll(async () => said(await drawing(page))).toEqual(larger)

      // A reload of the drawing that the browser keeps: the number and the sizes stand.
      await expect.poll(() => page.evaluate((key) => (JSON.parse(window.localStorage.getItem(key) ?? '{}') as { settings?: { shapeFontSize?: number } }).settings?.shapeFontSize, KEPT_UNDER)).toBe(LARGER)
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root)
      expect(said(await drawing(page))).toEqual(larger)
      await expect.poll(() => nameOnStage(page, picture.id, picture.label)).toBe(larger.sizes[picture.id])

      // The usual number typed: every size as at first, and the drawing keeps no such property.
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Look')
      await openSettingsHeading(page, 'Text sizes in this drawing')
      await expect(field).toHaveValue(String(LARGER))
      await typeInto(page, field, SHAPE_TEXT_SIZE)
      await page.keyboard.press('Enter')
      await expect.poll(async () => said(await drawing(page))).toEqual(atFirst)
      expect('shapeFontSize' in (await drawing(page)).settings).toBe(false)
      expect(errors).toEqual([])
    })

    test('after 20 is typed in Settings a shape dropped by a press and a shape dropped by Enter come at 20 and a free text comes larger than they; 15 typed makes them 15', async ({ page }) => {
      const errors = await openApp(page, query)
      const settings = page.locator('.k-dialog.settings')
      const field = settings.locator('[data-settings-part="shapeTextSize"] input')
      /** Types a number into the field of Settings, leaves the field and closes the dialog. */
      const typeInSettings = async (size: number) => {
        await page.keyboard.press('ControlOrMeta+Comma')
        await toSettingsTab(page, 'Look')
        await openSettingsHeading(page, 'Text sizes in this drawing')
        await typeInto(page, field, size)
        await page.keyboard.press('Tab')
        await expect.poll(async () => (await drawing(page)).settings.shapeFontSize ?? SHAPE_TEXT_SIZE).toBe(size)
        await page.keyboard.press('Escape')
        await expect(settings).toBeHidden()
      }
      const inHand = () => page.evaluate(() => window.__app.useUI.getState().placing?.kind ?? null)
      const sizeOf = async (id: string) => (await drawing(page)).nodes[id]?.style.fontSize
      /** Takes a box by "/" and its name, with nothing selected: in the classic interface it waits in the hand; in the simple one the list's Return has put it on the drawing, and it is answered. */
      const takeBox = async (): Promise<string | null> => {
        await page.evaluate(() => window.__app.useUI.getState().clearSelection())
        const before = await nodeCount(page)
        await page.keyboard.press('/')
        await page.keyboard.type('box')
        await expect(page.locator('[role="dialog"] [role="option"][aria-selected="true"]')).toContainText('Box')
        await page.keyboard.press('Enter')
        if (name === 'classic') {
          await expect.poll(inHand).toBe('box')
          return null
        }
        await expect.poll(() => nodeCount(page)).toBe(before + 1)
        return (await lastNodeIds(page, 1))[0]
      }
      /** The shape that a drop adds, once the drawing holds it. */
      const dropped = async (drop: () => Promise<void>): Promise<string> => {
        const before = await nodeCount(page)
        await drop()
        await expect.poll(() => nodeCount(page)).toBe(before + 1)
        return (await lastNodeIds(page, 1))[0]
      }

      await typeInSettings(LARGER)
      const centre = await stageCentre(page)
      // A box taken by "/" and its name and dropped by a press on an empty spot; its open name is left as it is.
      const pressed = (await takeBox()) ?? (await dropped(() => page.mouse.click(centre.x - 320, centre.y - 150)))
      await page.keyboard.press('Escape')
      // The same box taken again and dropped by Enter, with nothing selected. In the simple interface the list's Return drops both.
      const entered = (await takeBox()) ?? (await dropped(() => page.keyboard.press('Enter')))
      await page.keyboard.press('Escape')
      // A free text taken by its command and dropped by a press.
      await page.evaluate(() => window.__app.useUI.getState().clearSelection())
      await pressOrRun(page, 'insert.text')
      await expect.poll(inHand).toBe('text')
      const text = await dropped(() => page.mouse.click(centre.x + 250, centre.y + 150))
      await expect.poll(() => sizeOf(text)).toBeGreaterThanOrEqual(FREE_TEXT_LARGER)
      await page.keyboard.press('Escape')

      await expect.poll(async () => [await sizeOf(pressed), await sizeOf(entered)]).toEqual([LARGER, LARGER])
      await expect.poll(() => nameOnStage(page, pressed, 'Box')).toBe(LARGER)

      // The usual number typed: the two boxes go back with the rest.
      await typeInSettings(SHAPE_TEXT_SIZE)
      await expect.poll(async () => [await sizeOf(pressed), await sizeOf(entered)]).toEqual([SHAPE_TEXT_SIZE, SHAPE_TEXT_SIZE])
      expect(errors).toEqual([])
    })
  })
}
