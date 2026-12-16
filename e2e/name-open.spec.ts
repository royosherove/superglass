import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { nodeCount, openApp, ui, viewAtRest } from './helpers.ts'
import { RENDER_ORDER } from '../src/scene/interaction/view/screen.ts'

/**
 * A new shape lands with its name open and selected. A person who does not want another name goes straight on:
 * Escape closes the name and keeps it, as Return does, and a connector is pulled out of one of the shape's dots
 * while the name is still open, with no key first. The tiny example at 1280 x 720 with real keys and a real
 * pointer, in the classic UI and in the simple one; what landed is read from the app's drawing.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SWITCH = 'button.chrome-status__shell'
const LIST_FIELD = '.palette input'
const LIT_ROW = '.palette [role="option"][aria-selected="true"]'
const NAME_FIELD = '.so-editor__input'

interface Spot {
  x: number
  y: number
}

interface Named {
  id: string
  label: string
}

const shapes = (page: Page) =>
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Named[]).map((node) => ({ id: node.id, label: node.label })))
const labelOf = async (page: Page, id: string) => (await shapes(page)).find((shape) => shape.id === id)?.label
const named = async (page: Page, label: string) => (await shapes(page)).find((shape) => shape.label === label)!.id
const nameOpenOn = async (page: Page) => (await ui<{ type: string; id: string } | null>(page, 'editing'))?.id ?? null
const selected = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds

/** How many connectors run from the one shape to the other. */
const joins = (page: Page, from: string, to: string) =>
  page.evaluate(
    ([from, to]) => {
      const edges = Object.values(window.__app.useDoc.getState().doc.edges) as { source: { nodeId: string }; target: { nodeId: string } }[]
      return edges.filter((edge) => edge.source.nodeId === from && edge.target.nodeId === to).length
    },
    [from, to],
  )

/** Where the middle of a shape's top face is seen on the page, in the flat view and in 3D alike. */
const faceOf = (page: Page, id: string): Promise<Spot> =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const doc = useDoc.getState().doc
    const node = doc.nodes[nodeId]
    const top = (doc.layers.find((layer: { id: string }) => layer.id === node.layerId)?.elevation ?? 0) + node.size.height
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const box = bridge.root!.gl.domElement.getBoundingClientRect()
    const p = camera.position.clone().set(node.position.x, top, node.position.z).project(camera)
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
  }, id)

/** Where the connection dots that are drawn at this moment are seen on the page. */
const dotsDrawn = (page: Page): Promise<Spot[]> =>
  page.evaluate((order) => {
    const root = window.__app.bridge.root!
    const box = root.gl.domElement.getBoundingClientRect()
    const drawn: { x: number; y: number }[] = []
    root.scene.traverseVisible((thing: Object3D) => {
      if (thing.renderOrder !== order || thing.type !== 'Mesh') return
      const p = thing.getWorldPosition(root.camera.position.clone()).project(root.camera)
      drawn.push({ x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height })
    })
    return drawn
  }, RENDER_ORDER.dot)

/** The place of the drawing that is farthest from every shape, where a press reaches the stage and nothing of the page lies over it. */
const emptyPlace = (page: Page): Promise<Spot> =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const canvas = bridge.root!.gl.domElement
    const box = canvas.getBoundingClientRect()
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const seen = (Object.values(useDoc.getState().doc.nodes) as { position: { x: number; z: number } }[]).map((node) => {
      const p = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    })
    let best = { x: 0, y: 0 }
    let room = -1
    for (let x = box.left + 100; x < box.right - 100; x += 60) {
      for (let y = box.top + 100; y < box.bottom - 100; y += 60) {
        if (document.elementFromPoint(x, y) !== canvas) continue
        const nearest = Math.min(...seen.map((shape) => Math.hypot(shape.x - x, shape.y - y)))
        if (nearest > room) [best, room] = [{ x, y }, nearest]
      }
    }
    return best
  })

/** One press of the pointer: it travels to the place, as a hand's does, and presses where it rests. */
async function pressAt(page: Page, at: Spot): Promise<void> {
  await page.mouse.move(at.x - 30, at.y - 20, { steps: 4 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
}

/** The tiny example in the classic UI or, by a press on the status bar's switch, in the simple one; in AI factory unless Basic is asked for. */
async function open(page: Page, shell: 'classic' | 'simple', mode: '2d' | '3d' = '2d', app: 'factory' | 'basic' = 'factory'): Promise<string[]> {
  const errors = await openApp(page, `sample=tiny&mode=${mode}&theme=dark${app === 'basic' ? '&app=basic' : ''}`)
  if (shell === 'simple') {
    await page.locator(SWITCH).click()
    await expect(page.locator('.app--lean')).toHaveCount(1)
  }
  await viewAtRest(page)
  return errors
}

/** "Client" pressed, the list's key, "queue", Return: the queue lands joined from "Client", its name open. Its id. */
async function queueLaid(page: Page): Promise<string> {
  const before = (await shapes(page)).map((shape) => shape.id)
  const client = await named(page, 'Client')
  await pressAt(page, await faceOf(page, client))
  await expect.poll(() => selected(page)).toEqual([client])
  await page.keyboard.press('/')
  await expect(page.locator(LIST_FIELD)).toBeFocused()
  await page.keyboard.type('queue')
  await expect(page.locator(LIT_ROW)).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME_FIELD)).toBeFocused()
  await viewAtRest(page)
  const [queue] = (await shapes(page)).filter((shape) => !before.includes(shape.id))
  expect(await nameOpenOn(page)).toBe(queue.id)
  expect(queue.label).toBe('Queue')
  return queue.id
}

/**
 * A connector pulled by the pointer out of a dot of `from`, whose name is open, and let go on `onto`: the pointer
 * comes to rest on the shape, goes to the one of its dots that is nearest to where it is going, presses, travels
 * and lets go. No key is pressed.
 */
async function pullFromItsDot(page: Page, from: string, onto: string): Promise<void> {
  const face = await faceOf(page, from)
  await page.mouse.move(face.x, face.y, { steps: 6 })
  await expect.poll(async () => (await dotsDrawn(page)).length).toBeGreaterThan(0)
  const goal = await faceOf(page, onto)
  const away = (dot: Spot): number => Math.hypot(dot.x - goal.x, dot.y - goal.y)
  const [dot] = (await dotsDrawn(page)).sort((a, b) => away(a) - away(b))
  await page.mouse.move(dot.x, dot.y, { steps: 6 })
  await page.mouse.down()
  await expect.poll(() => ui<string | null>(page, 'gesture')).toBe('connect')
  await page.mouse.move((dot.x + goal.x) / 2, (dot.y + goal.y) / 2, { steps: 6 })
  await page.mouse.move(goal.x, goal.y, { steps: 6 })
  await page.mouse.up()
}

/**
 * From now on every frame is noted: whether the name's field is in the page, and the words that the stage has
 * laid out for the shape, each said as "in sight" or "out of sight". Words that the text renderer was handed and
 * has not laid out yet are not drawn, and are not noted.
 */
async function noteFrames(page: Page, id: string): Promise<void> {
  await page.evaluate(
    ([nodeId, field]) => {
      const frames: { field: boolean; laidOut: string[] }[] = []
      const kept = window as unknown as { nameFrames: typeof frames }
      kept.nameFrames = frames
      const look = (): void => {
        const laidOut: string[] = []
        window.__app.bridge.root!.scene.getObjectByName(`node:${nodeId}`)?.traverse((object: Object3D) => {
          const words = object as Object3D & { text?: unknown; textRenderInfo?: { parameters: { text: string } } | null }
          if (typeof words.text !== 'string' || words.textRenderInfo?.parameters.text !== words.text) return
          let inSight = true
          for (let at: Object3D | null = object; at; at = at.parent) inSight &&= at.visible
          laidOut.push(`${words.text}, ${inSight ? 'in sight' : 'out of sight'}`)
        })
        frames.push({ field: document.querySelector(field) !== null, laidOut })
        if (kept.nameFrames === frames) requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    },
    [id, NAME_FIELD] as const,
  )
}

/** The frame noted last: what the stage has laid out for the shape now. */
const laidOutNow = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { nameFrames: { laidOut: string[] }[] }).nameFrames.at(-1)?.laidOut ?? [])

/** The frames noted since the field left the page, once thirty of them have passed: what the stage had laid out in each. */
async function framesWithoutTheField(page: Page): Promise<string[][]> {
  const noted = await page.waitForFunction(() => {
    const frames = (window as unknown as { nameFrames: { field: boolean; laidOut: string[] }[] }).nameFrames
    const gone = frames.findIndex((frame) => !frame.field)
    return gone >= 0 && frames.length - gone >= 30 ? frames.slice(gone).map((frame) => frame.laidOut) : null
  })
  return (await noted.jsonValue()) as string[][]
}

for (const shell of ['classic', 'simple'] as const) {
  test.describe(`the name of a new shape is still open, in the ${shell} UI`, () => {
    test('Escape closes the name and the shape keeps the name it landed with, still selected: the next key is the app’s again', async ({ page }) => {
      const errors = await open(page, shell)
      const queue = await queueLaid(page)
      const count = await nodeCount(page)

      await page.keyboard.press('Escape')
      await expect(page.locator(NAME_FIELD)).toHaveCount(0)
      expect(await nameOpenOn(page)).toBeNull()
      expect(await labelOf(page, queue)).toBe('Queue')
      expect(await selected(page)).toEqual([queue])
      expect(await nodeCount(page)).toBe(count)

      await page.keyboard.press('/')
      await expect(page.locator(LIST_FIELD)).toBeFocused()
      expect(await labelOf(page, queue)).toBe('Queue')
      expect(errors).toEqual([])
    })

    for (const mode of shell === 'classic' ? (['2d', '3d'] as const) : (['2d'] as const)) {
      test(`${mode}: its dots are up, and a connector pulled out of one onto “Database” joins the two with no key pressed: the name closes and stays`, async ({ page }) => {
        const errors = await open(page, shell, mode)
        const queue = await queueLaid(page)
        const database = await named(page, 'Database')
        const count = await nodeCount(page)

        await pullFromItsDot(page, queue, database)
        await expect.poll(() => joins(page, queue, database)).toBe(1)
        expect(await nameOpenOn(page)).toBeNull()
        await expect(page.locator(NAME_FIELD)).toHaveCount(0)
        expect(await labelOf(page, queue)).toBe('Queue')
        expect(await nodeCount(page)).toBe(count)
        expect(errors).toEqual([])
      })
    }

    test('three letters typed and then the pull: the connector joins the two and the name is the three letters', async ({ page }) => {
      const errors = await open(page, shell)
      const queue = await queueLaid(page)
      const database = await named(page, 'Database')
      await page.keyboard.type('Bus')
      await expect(page.locator(NAME_FIELD)).toHaveValue('Bus')

      await pullFromItsDot(page, queue, database)
      await expect.poll(() => joins(page, queue, database)).toBe(1)
      expect(await nameOpenOn(page)).toBeNull()
      expect(await labelOf(page, queue)).toBe('Bus')
      expect(errors).toEqual([])
    })

    test('a press on one of its dots that does not travel adds a shape beside it, joined, as on any shape: the name closes and stays', async ({ page }) => {
      const errors = await open(page, shell)
      const queue = await queueLaid(page)
      const count = await nodeCount(page)
      const face = await faceOf(page, queue)
      await page.mouse.move(face.x, face.y, { steps: 6 })
      await expect.poll(async () => (await dotsDrawn(page)).length).toBeGreaterThan(0)
      // The dot that stands farthest from "Client", which the queue is joined from: there is room beside it.
      const client = await faceOf(page, await named(page, 'Client'))
      const [dot] = (await dotsDrawn(page)).sort((a, b) => Math.hypot(b.x - client.x, b.y - client.y) - Math.hypot(a.x - client.x, a.y - client.y))
      await page.mouse.move(dot.x, dot.y, { steps: 6 })
      await page.mouse.down()
      await page.mouse.up()

      await expect.poll(() => nodeCount(page)).toBe(count + 1)
      const beside = (await shapes(page)).at(-1)!.id
      expect(await joins(page, queue, beside)).toBe(1)
      expect(await labelOf(page, queue)).toBe('Queue')
      expect(await nameOpenOn(page)).toBe(beside)
      expect(errors).toEqual([])
    })

    test('the name of an older shape, opened by “Rename”: emptied and closed with Escape it stands as it was; a letter typed and Escape keeps the letter, as Return does', async ({ page }) => {
      const errors = await open(page, shell)
      const route = await named(page, 'Route')
      await pressAt(page, await faceOf(page, route))
      await expect.poll(() => selected(page)).toEqual([route])

      await page.keyboard.press('Shift+Enter')
      await expect(page.locator(NAME_FIELD)).toBeFocused()
      await expect(page.locator(NAME_FIELD)).toHaveValue('Route')
      await page.keyboard.press('Backspace')
      await expect(page.locator(NAME_FIELD)).toHaveValue('')
      await page.keyboard.press('Escape')
      await expect(page.locator(NAME_FIELD)).toHaveCount(0)
      expect(await labelOf(page, route)).toBe('Route')

      await page.keyboard.press('Shift+Enter')
      await expect(page.locator(NAME_FIELD)).toBeFocused()
      await page.keyboard.type('R')
      await page.keyboard.press('Escape')
      await expect(page.locator(NAME_FIELD)).toHaveCount(0)
      expect(await labelOf(page, route)).toBe('R')
      expect(errors).toEqual([])
    })

    test('a name typed and Return, then a second name typed over it by “Rename” and Return: the stage lays the name out, out of sight, while it is typed, and from each Return on every frame without the field draws the name as typed', async ({ page }) => {
      const errors = await open(page, shell)
      const queue = await queueLaid(page)
      for (const name of ['Orders', 'Orders of the day']) {
        if ((await nameOpenOn(page)) === null) {
          await page.keyboard.press('Shift+Enter')
          await expect(page.locator(NAME_FIELD)).toBeFocused()
        }
        await noteFrames(page, queue)
        await page.keyboard.type(name)
        await expect(page.locator(NAME_FIELD)).toHaveValue(name)
        // The text renderer lays words out a few frames after it is handed them, and later after a font's first
        // use: a person who types a name is slower than that, and so the case goes on once the words are laid out.
        await expect.poll(() => laidOutNow(page)).toEqual([`${name}, out of sight`])
        await page.keyboard.press('Enter')

        const frames = await framesWithoutTheField(page)
        expect(frames.filter((laidOut) => laidOut.join() !== `${name}, in sight`), `frames of ${frames.length} after the field went that do not draw the name`).toEqual([])
        expect(await labelOf(page, queue)).toBe(name)
      }
      expect(errors).toEqual([])
    })
  })
}

/**
 * Shape after shape with no key between: the list's key, a word, Return, a press on the drawing, and at once the
 * list's key again, while the name of the shape that has just landed is still open, whole and selected. That key
 * is no letter of a name nobody has touched: the name stays and the list opens for the next shape.
 */
const ROADS = [
  { where: 'the classic UI’s AI factory', shell: 'classic', app: 'factory' },
  { where: 'the classic UI’s Basic', shell: 'classic', app: 'basic' },
  { where: 'the simple UI', shell: 'simple', app: 'factory' },
] as const

for (const { where, shell, app } of ROADS) {
  test(`in ${where} the list’s key pressed in the untouched name of a shape just laid opens the list: two shapes come, and the first keeps the name it landed with`, async ({ page }) => {
    const errors = await open(page, shell, '2d', app)
    const count = await nodeCount(page)

    await page.keyboard.press('/')
    await expect(page.locator(LIST_FIELD)).toBeFocused()
    await page.keyboard.type('labs')
    await expect(page.locator(LIT_ROW)).toContainText('Strands Labs')
    await page.keyboard.press('Enter')
    // In the simple UI that Return has put the shape on the drawing; in the classic UI it waits in the hand for this press.
    if (shell === 'classic') await pressAt(page, await emptyPlace(page))
    await expect(page.locator(NAME_FIELD)).toBeFocused()
    await expect(page.locator(NAME_FIELD)).toHaveValue('Strands Labs')
    await expect.poll(() => page.locator(NAME_FIELD).evaluate((field: HTMLTextAreaElement) => field.selectionEnd - field.selectionStart)).toBe('Strands Labs'.length)
    const labs = (await nameOpenOn(page))!

    await page.keyboard.press('/')
    await expect(page.locator(LIST_FIELD)).toBeFocused()
    await expect(page.locator(LIST_FIELD)).toHaveValue('')
    expect(await labelOf(page, labs)).toBe('Strands Labs')
    await page.keyboard.type('strands factory')
    await expect(page.locator(LIT_ROW)).toContainText('Strands Factory')
    await page.keyboard.press('Enter')
    // The pick has landed by now beside the shape that is selected, or waits in the hand for this press.
    await viewAtRest(page)
    await pressAt(page, await emptyPlace(page))

    await expect.poll(() => nodeCount(page)).toBe(count + 2)
    const names = (await shapes(page)).map((shape) => shape.label)
    expect(names.filter((name) => name === 'Strands Labs')).toHaveLength(1)
    expect(names.filter((name) => name === 'Strands Factory')).toHaveLength(1)
    expect(await labelOf(page, labs)).toBe('Strands Labs')
    expect(errors).toEqual([])
  })
}
