import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { glide } from './dotPull.ts'
import type { Spot } from './dotPull.ts'
import { edgeCount, nodeCount, openApp, ui, viewAtRest } from './helpers.ts'

/**
 * A connector pulled out of a shape's connection dot lands on a zone: real pulls with a real pointer, in the flat
 * view of both interfaces, on a drawing that the store lays in the page: a box "Client", and to its right a zone
 * "Team" with a box "Review" in it and free ground beside that box.
 */

const statusLine = (page: Page) => page.locator('.chrome-status__hint')

/** How far a connection dot is drawn outside the middle of its side, in pixels. */
const DOT_OUT = 14

async function layTheDrawing(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { useDoc, useUI, runCommand } = window.__app
    const store = useDoc.getState()
    store.removeNodes(Object.keys(store.doc.nodes))
    const layerId = store.doc.layers[0].id
    store.addNode({ id: 'n_client', kind: 'box', layerId, x: -300, z: 0, label: 'Client' })
    store.addNode({ id: 'n_team', kind: 'zone', layerId, x: 220, z: 0, size: { width: 560, depth: 340 }, label: 'Team' })
    store.addNode({ id: 'n_review', kind: 'box', layerId, x: 390, z: 90, size: { width: 120, depth: 70 }, label: 'Review' })
    useUI.getState().select({ nodeIds: [], edgeIds: [] })
    runCommand('view.fit')
  })
  await viewAtRest(page)
}

/** Where a point of the drawing's ground is seen on the page. */
const onPage = (page: Page, x: number, z: number): Promise<Spot> =>
  page.evaluate(
    ([px, pz]) => {
      const { bridge } = window.__app
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const box = bridge.root!.gl.domElement.getBoundingClientRect()
      const p = camera.position.clone().set(px, 0, pz).project(camera)
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    },
    [x, z],
  )

/** What the stage says a release would end the pulled connector on, and whose dots are up for it. */
const stageTarget = (page: Page) =>
  page.evaluate(async () => {
    const { useVisuals } = await import(/* @vite-ignore */ '/src/scene/interaction/visuals.ts' as string)
    const { connection, carriedTo } = useVisuals.getState()
    return { target: connection?.targetId ?? null, dotsUp: carriedTo?.nodeId ?? null }
  })

/** The connectors of the drawing as "from > to" by the ids of their shapes, and those that are in hand. */
const connectors = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const edges = Object.values(useDoc.getState().doc.edges) as { id: string; source: { nodeId: string }; target: { nodeId: string } }[]
    const inHand = useUI.getState().selection.edgeIds as string[]
    return { all: edges.map((edge) => `${edge.source.nodeId} > ${edge.target.nodeId}`), inHand: edges.filter((edge) => inHand.includes(edge.id)).length }
  })

/** Presses the dot of "Client" that faces the zone and carries the connector to a place of the drawing, where it rests. */
async function pullFromClientTo(page: Page, x: number, z: number): Promise<void> {
  const middle = await onPage(page, -300, 0)
  const side = await onPage(page, -220, 0)
  const dot = { x: side.x + DOT_OUT, y: side.y }
  await page.mouse.move(middle.x, middle.y, { steps: 6 })
  await page.waitForTimeout(400)
  await glide(page, middle, dot)
  await page.mouse.down()
  await glide(page, dot, await onPage(page, x, z), 20)
}

for (const [name, shell] of [['the advanced UI', ''], ['the simple UI', '&shell=lean']] as const) {
  test(`in ${name}, a connector pulled from a shape onto the empty ground of a zone ends on the zone, the status line names the zone before the release and Undo takes the connector back; pulled onto a shape in the zone it ends on that shape`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await openApp(page, `mode=2d&sample=tiny${shell}`)
    await viewAtRest(page)
    await layTheDrawing(page)
    expect(await nodeCount(page)).toBe(3)
    expect(await edgeCount(page)).toBe(0)

    await test.step('over the free ground of the zone the status line names the zone and the zone is the target', async () => {
      await pullFromClientTo(page, 150, -40)
      await expect(statusLine(page)).toHaveText('Release to connect to "Team". Esc cancels.')
      expect(await stageTarget(page)).toEqual({ target: 'n_team', dotsUp: 'n_team' })
    })

    await test.step('a release makes the connector from the shape to the zone and takes it in hand; no list of shapes opens', async () => {
      await page.mouse.up()
      await expect.poll(() => connectors(page)).toEqual({ all: ['n_client > n_team'], inHand: 1 })
      expect(await ui(page, 'dialog')).toBeNull()
      expect(await nodeCount(page)).toBe(3)
    })

    await test.step('Undo by its key takes the connector back and leaves the drawing as it was', async () => {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => edgeCount(page)).toBe(0)
      expect(await nodeCount(page)).toBe(3)
    })

    await test.step('the same pull let go on the shape in the zone ends on that shape, and none goes to the zone', async () => {
      await pullFromClientTo(page, 390, 90)
      await expect.poll(() => stageTarget(page)).toMatchObject({ target: 'n_review' })
      await page.mouse.up()
      await expect.poll(() => connectors(page)).toEqual({ all: ['n_client > n_review'], inHand: 1 })
    })
  })
}
