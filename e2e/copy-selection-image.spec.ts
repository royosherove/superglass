import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MORE } from '../src/factory/words/leanLines.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/*
 * "Copy selection as image": a picture of the selected shapes, and of the connectors between them, on the
 * clipboard, by its key, by its row under "More" of a right click and, in the simple UI, by its row in "More" at
 * the end of the tool line. The picture is read back from the browser's clipboard and drawn on a canvas of the
 * page, so that its size and its pixels can be seen.
 */

const COPY = 'file.copyImage.selection'
const ROW = /^Copy selection as image/
const SHAPES = ['n_ticket', 'n_agent', 'n_pull']

const INTERFACES = [
  { name: 'the advanced UI', shell: '' },
  { name: 'the simple UI', shell: '&shell=lean' },
]

/** Three shapes in a row, each connected to the next, fitted to the view. */
async function layTheDrawing(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { useDoc, useUI, runCommand } = window.__app
    const store = useDoc.getState()
    store.removeNodes(Object.keys(store.doc.nodes))
    const layerId = store.doc.layers[0].id
    store.addNode({ id: 'n_ticket', kind: 'box', layerId, x: -260, z: 0, label: 'Ticket' })
    store.addNode({ id: 'n_agent', kind: 'box', layerId, x: 0, z: 0, label: 'Agent' })
    store.addNode({ id: 'n_pull', kind: 'box', layerId, x: 260, z: 0, label: 'Pull request' })
    store.addEdge({ source: 'n_ticket', target: 'n_agent' })
    store.addEdge({ source: 'n_agent', target: 'n_pull' })
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    runCommand('view.fit')
  })
  await viewAtRest(page)
}

/** What a copy must leave as it was: the selection, the camera, what "Show only" shows, the mark of unsaved changes and the steps of Undo. */
const left = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const ui = useUI.getState()
    const doc = useDoc.getState()
    return JSON.stringify([ui.selection, bridge.camera?.getPose(), ui.shownNodeIds, ui.shownBy, doc.dirty, doc.past.length])
  })

/** The shapes pressed where they stand, the second and those after it with Shift held: they are then what is selected. */
async function pressShapes(page: Page, ids: string[]): Promise<void> {
  await page.keyboard.press('Escape')
  for (const [index, id] of ids.entries()) {
    const at = await shapeOnPage(page, id)
    if (index > 0) await page.keyboard.down('Shift')
    await page.mouse.click(at.x, at.y)
    if (index > 0) await page.keyboard.up('Shift')
  }
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual(ids)
  await viewAtRest(page)
}

/** Takes what was said and what the clipboard held away, so that the next copy is seen to say and to write its own. */
async function before(page: Page): Promise<string> {
  await page.evaluate(async () => {
    window.__app.useUI.setState({ toasts: [] })
    await navigator.clipboard.writeText('nothing copied yet')
  })
  return left(page)
}

interface Picture {
  width: number
  height: number
  /** How solid the picture is at each asked point, 0 (see-through) to 255. */
  solid: number[]
  /** The most solid pixel of each asked column. */
  columns: number[]
  /** What is left free on the left, at the top, on the right and at the bottom of what is drawn, in pixels. */
  free: number[]
}

/** The PNG on the clipboard, once it is there: its size, and how solid it is at points and in columns, each given as parts of its width and height. */
async function copied(page: Page, points: Array<[number, number]>, columns: number[] = []): Promise<Picture> {
  await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.read())[0]?.types ?? [])).toEqual(['image/png'])
  return page.evaluate(
    async ([at, across]) => {
      const [item] = await navigator.clipboard.read()
      const picture = await createImageBitmap(await item.getType('image/png'))
      const canvas = document.createElement('canvas')
      canvas.width = picture.width
      canvas.height = picture.height
      const pen = canvas.getContext('2d')!
      pen.drawImage(picture, 0, 0)
      const { data } = pen.getImageData(0, 0, picture.width, picture.height)
      const x = (part: number) => Math.min(picture.width - 1, Math.round(part * picture.width))
      const y = (part: number) => Math.min(picture.height - 1, Math.round(part * picture.height))
      const solidAt = (px: number, py: number) => data[(py * picture.width + px) * 4 + 3]
      const column = (px: number) => Math.max(...Array.from({ length: picture.height }, (_, py) => solidAt(px, py)))
      const drawn = { left: picture.width, top: picture.height, right: -1, bottom: -1 }
      for (let py = 0; py < picture.height; py++) {
        for (let px = 0; px < picture.width; px++) {
          if (solidAt(px, py) < 8) continue
          drawn.left = Math.min(drawn.left, px)
          drawn.right = Math.max(drawn.right, px)
          drawn.top = Math.min(drawn.top, py)
          drawn.bottom = Math.max(drawn.bottom, py)
        }
      }
      return {
        free: [drawn.left, drawn.top, picture.width - 1 - drawn.right, picture.height - 1 - drawn.bottom],
        width: picture.width,
        height: picture.height,
        solid: (at as Array<[number, number]>).map(([px, py]) => solidAt(x(px), y(py))),
        columns: (across as number[]).map((px) => column(x(px))),
      }
    },
    [points, columns] as const,
  )
}

/** The room the shapes take on the page, in pixels: the box of their footprints as the flat view shows them. */
const roomOf = (page: Page, ids: string[]): Promise<{ width: number; height: number }> =>
  page.evaluate((nodeIds) => {
    const { useDoc, bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const xs: number[] = []
    const ys: number[] = []
    for (const id of nodeIds) {
      const node = useDoc.getState().doc.nodes[id] as { position: { x: number; z: number }; size: { width: number; depth: number } }
      for (const dx of [-0.5, 0.5]) {
        for (const dz of [-0.5, 0.5]) {
          const p = camera.position.clone().set(node.position.x + dx * node.size.width, 0, node.position.z + dz * node.size.depth).project(camera)
          xs.push(((p.x + 1) / 2) * stage.width)
          ys.push(((1 - p.y) / 2) * stage.height)
        }
      }
    }
    return { width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
  }, ids)

const CORNERS: Array<[number, number]> = [[0, 0], [1, 0], [0, 1], [1, 1]]
const says = (page: Page, sentence: string) => expect(page.getByText(sentence, { exact: true }).first()).toBeVisible()

for (const { name, shell } of INTERFACES) {
  test(`Copy selection as image puts a picture of the selected shapes and of the connector between them on the clipboard, and nothing of a shape that is not selected, in ${name}`, async ({ page, context }) => {
    test.setTimeout(120_000)
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const errors = await openApp(page, `sample=tiny&mode=2d${shell}`)
    await layTheDrawing(page)
    const [ticket, agent, pull] = SHAPES

    // By its key: the first and the third shape. The middle one and its two connectors are not in the picture.
    await pressShapes(page, [ticket, pull])
    let was = await before(page)
    await pressChord(page, 'Alt+Shift+Mod+C', 'windows')
    await says(page, 'Copied 2 shapes as an image')
    const between: Array<[number, number]> = [0.3, 0.4, 0.5, 0.6, 0.7].map((part) => [part, 0.5])
    const apart = await copied(page, [...CORNERS, ...between, [0.1, 0.5], [0.9, 0.5]])
    expect(Math.max(apart.width, apart.height), 'the longer side of the picture').toBeGreaterThanOrEqual(1200)
    // The picture has the shape of the two shapes, with the same small margin on its four sides.
    const room = await roomOf(page, [ticket, pull])
    const [onLeft, onTop, onRight, onBottom] = apart.free
    const shape = (apart.width - onLeft - onRight) / (apart.height - onTop - onBottom)
    expect(Math.abs(shape / (room.width / room.height) - 1), `the picture is ${apart.width} × ${apart.height} for shapes that take ${room.width} × ${room.height} on the page`).toBeLessThan(0.03)
    const longer = Math.max(apart.width, apart.height)
    for (const free of apart.free) {
      expect(Math.abs(free - onLeft), `the margins ${apart.free} are the same`).toBeLessThanOrEqual(2)
      expect(free / longer, `a margin of ${free} pixels of ${longer}`).toBeGreaterThanOrEqual(0.03)
      expect(free / longer, `a margin of ${free} pixels of ${longer}`).toBeLessThanOrEqual(0.08)
    }
    expect(apart.solid.slice(0, 4), 'the four corners are see-through').toEqual([0, 0, 0, 0])
    expect(apart.solid.slice(4, 9), 'where the middle shape and its connectors stand is see-through').toEqual([0, 0, 0, 0, 0])
    expect(apart.solid.slice(9), 'the two shapes are drawn').toEqual([255, 255])
    expect(await left(page), 'what the copy leaves as it was').toBe(was)

    // By its row under "More" of a right click: the first and the second shape, with the connector between them.
    await pressShapes(page, [ticket, agent])
    was = await before(page)
    const on = await shapeOnPage(page, ticket)
    await page.mouse.click(on.x, on.y, { button: 'right' })
    await expect(shapeMenu(page)).toBeVisible()
    await (await openUnder(page, 'More')).getByRole('menuitem', { name: ROW }).click()
    await says(page, 'Copied 2 shapes as an image')
    // Between the two shapes the connector crosses every column of the picture.
    const joined = await copied(page, CORNERS, [0.47, 0.5, 0.53])
    expect(joined.solid, 'the four corners are see-through').toEqual([0, 0, 0, 0])
    expect(Math.min(...joined.columns), 'the connector between the two shapes is drawn').toBeGreaterThan(200)
    expect(await left(page), 'what the copy leaves as it was').toBe(was)

    // In the simple UI also by its row in "More" at the end of the tool line.
    if (shell !== '') {
      was = await before(page)
      await page.locator('[data-testid="lean-pressed"]').getByRole('button', { name: MORE, exact: true }).click()
      await page.locator(`.k-menu [data-menu-command="${COPY}"]`).click()
      await says(page, 'Copied 2 shapes as an image')
      const again = await copied(page, CORNERS, [0.5])
      expect([again.width, again.height], 'the same picture as by the right click').toEqual([joined.width, joined.height])
      expect(again.columns[0]).toBeGreaterThan(200)
      expect(await left(page), 'what the copy leaves as it was').toBe(was)
    }

    // In 3D: one shape, from the angle of the view.
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.__app.runCommand('view.3d'))
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('3d')
    await viewAtRest(page)
    await pressShapes(page, [agent])
    was = await before(page)
    await pressChord(page, 'Alt+Shift+Mod+C', 'windows')
    await says(page, 'Copied 1 shape as an image')
    const one = await copied(page, [...CORNERS, [0.5, 0.5]])
    expect(one.solid.slice(0, 4), 'the four corners are see-through').toEqual([0, 0, 0, 0])
    expect(one.solid[4], 'the shape is drawn in the middle').toBe(255)
    expect(Math.max(one.width, one.height), 'the longer side of the picture').toBeGreaterThanOrEqual(1200)
    expect(await left(page), 'what the copy leaves as it was').toBe(was)
    expect(errors).toEqual([])
  })
}
