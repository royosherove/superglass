import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { NAME_LINES_WHOLE } from '../src/scene/names/firstLine.ts'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/*
 * Six boxes side by side whose labels have 1, 2, 4, 8, 12 and 18 typed lines (a name over its rows), the whole
 * drawing in the window: a line of a label is then a few pixels high. A label of more lines than a readable
 * name says whole is named by its first line alone: the name stands beside its box, and the box keeps its whole
 * label drawn. A shorter label is named whole and gives way to its name, as ever.
 *
 * The drawing is made by the case. A readable name is read from the page's own record of it (`userData` of its
 * plate and of the group `shape-names`, src/scene/names/ShapeNames.tsx); a box's own label from the text that
 * the scene draws in it.
 */

const LINES = [1, 2, 4, 8, 12, 18]
const FIRST = ['Orders', 'Invoices', 'Payments', 'Shipments', 'Customers', 'Catalogue']
/** Boxes of one width, each as deep as its lines need at the usual size of text, far enough apart for a name between two. */
const WIDE = 220
const APART = 420
const A_LINE = 18

interface Boxed {
  id: string
  label: string
  /** The label is named whole; false: by its first line alone. */
  whole: boolean
}
const BOXES: Boxed[] = LINES.map((lines, at) => ({
  id: `n_lines_${lines}`,
  label: [FIRST[at], ...Array.from({ length: lines - 1 }, (_, row) => `+ field${row + 1}: text`)].join('\n'),
  whole: lines <= NAME_LINES_WHOLE,
}))

/** A new diagram of the six boxes, the view fitted to it. */
async function drawBoxes(page: Page): Promise<void> {
  await page.evaluate(() => window.__app.runCommand('file.new'))
  await expect.poll(() => nodeCount(page)).toBe(0)
  await page.evaluate(
    ({ boxes, wide, apart, aLine }) => {
      const store = window.__app.useDoc.getState()
      const layerId = store.doc.layers[0].id
      boxes.forEach(({ id, label }, at) => store.addNode({ id, kind: 'box', layerId, x: at * apart, z: 0, label, size: { width: wide, depth: 12 + aLine * label.split('\n').length } }))
      window.__app.runCommand('view.fit')
    },
    { boxes: BOXES, wide: WIDE, apart: APART, aLine: A_LINE },
  )
  await viewAtRest(page)
}

interface Seen {
  /** The readable name once it is whole: its lines, its place and how much of it lies on its own box, in square pixels; null until then. */
  name: { lines: string[]; place: string; onItsBox: number } | null
  /** How strongly the box's own label is drawn: 1 whole, 0 gone. */
  label: number
}

const seen = (page: Page, boxes: readonly Boxed[]): Promise<Seen[]> =>
  page.evaluate((asked) => {
    const { scene } = window.__app.bridge.root!
    const names = scene.getObjectByName('shape-names')
    const shapes = (names?.userData.shapes ?? []) as Array<{ id: string; box: { x: number; y: number; width: number; height: number } }>
    return asked.map(({ id, label }) => {
      const plate = names?.getObjectByName(`name:${id}`)
      const box = plate?.visible && plate.userData.shown >= 1 ? (plate.userData.box as { x: number; y: number; width: number; height: number } | undefined) : undefined
      const own = shapes.find((shape) => shape.id === id)?.box
      const across = box && own ? Math.min(box.x + box.width, own.x + own.width) - Math.max(box.x, own.x) : 0
      const down = box && own ? Math.min(box.y + box.height, own.y + own.height) - Math.max(box.y, own.y) : 0
      let drawn = 0
      scene.getObjectByName(`node:${id}`)?.traverse((object: unknown) => {
        const text = object as { text?: string; fillOpacity?: number; visible: boolean; parent: { visible: boolean; parent: unknown } | null }
        if (text.text !== label || typeof text.fillOpacity !== 'number') return
        let inSight = true
        for (let at: { visible: boolean; parent: unknown } | null = text; at; at = at.parent as typeof at) inSight &&= at.visible
        drawn = inSight ? text.fillOpacity : 0
      })
      return { name: box && plate ? { lines: [...(plate.userData.lines as string[])], place: plate.userData.place as string, onItsBox: Math.max(0, across) * Math.max(0, down) } : null, label: drawn }
    })
  }, boxes)

const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
]
const VIEWS = [
  { how: 'flat', mode: '2d' },
  { how: 'in 3D', mode: '3d' },
]

for (const viewport of WINDOWS) {
  for (const { how, mode } of VIEWS) {
    test.describe(`${viewport.width} by ${viewport.height}, ${how}`, () => {
      test.use({ viewport })

      test('a label of many lines is named by its first line beside its box, and the box keeps its label', async ({ page }) => {
        const errors = await openApp(page, `sample=tiny&mode=${mode}&theme=dark`)
        await drawBoxes(page)
        const many = BOXES.filter((box) => !box.whole)
        await expect.poll(async () => (await seen(page, many)).map(({ name }) => name?.lines)).toEqual(many.map(({ label }) => [label.split('\n')[0]]))
        for (const { name, label } of await seen(page, many)) {
          expect(name!.place).not.toBe('face')
          expect(name!.onItsBox).toBe(0)
          expect(label).toBe(1)
        }
        expect(errors).toEqual([])
      })

      test('a label that its name says whole gives way to its name', async ({ page }) => {
        const errors = await openApp(page, `sample=tiny&mode=${mode}&theme=dark`)
        await drawBoxes(page)
        const whole = BOXES.filter((box) => box.whole)
        await expect.poll(async () => (await seen(page, whole)).map(({ name }) => name?.lines)).toEqual(whole.map(({ label }) => label.split('\n')))
        await expect.poll(async () => (await seen(page, whole)).map(({ label }) => label)).toEqual(whole.map(() => 0))
        expect(errors).toEqual([])
      })
    })
  }
}
