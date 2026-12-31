import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Object3D } from 'three'
import { drag, edgeCount, nodeCount, nodePosition, openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { RENDER_ORDER } from '../src/scene/interaction/view/screen.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * A connector's end stays where it is let go on a shape, and a connection dot takes an end let go on it: real
 * drags with a real pointer on the tiny example in the flat view (a box "Client" 160 x 80 around (-200, 0), a
 * diamond, and a round "Database" around (280, 0); "Client > Route" leaves the box at (-120, 0)).
 */

interface End {
  nodeId: string
  side: string
  offset?: number
}

/** Where a point of the drawing's plan is on the page, `y` units over its sheet. */
const onPage = (page: Page, x: number, z: number, y = 0) =>
  page.evaluate(
    ([x, z, y]) => {
      const root = window.__app.bridge.root
      const p = root.camera.position.clone().set(x, y, z).project(root.camera)
      const box = root.gl.domElement.getBoundingClientRect()
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    },
    [x, z, y],
  )

const sourceOf = (page: Page, edgeId: string) =>
  page.evaluate((id) => {
    const end = window.__app.useDoc.getState().doc.edges[id].source
    return { nodeId: end.nodeId, side: end.side, offset: end.offset }
  }, edgeId) as Promise<End>

/** How far the dots are drawn outside the middle of a side, in pixels (`DOT_OFFSET_PX`). */
const DOT_OUT = 14

test.describe('a connector joins a shape anywhere', () => {
  test('an end let go inside a shape, off the middle of a side, stands on the edge beside the pointer, through undo, redo and a reload', { tag: '@smoke' }, async ({ page }) => {
    // The tiny example, in a session the browser keeps: an example opened from a link is not kept, by the app's own rule.
    await openApp(page, 'app=basic&sample=tiny&mode=2d')
    const tiny = await page.evaluate(() => window.__app.useDoc.getState().doc)
    const errors = await openApp(page, 'app=basic&mode=2d')
    await page.evaluate((doc) => {
      window.__app.useDoc.getState().setDocument(doc)
      window.__app.runCommand('view.fit')
      window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ['e_ab'] })
    }, tiny)
    await page.waitForTimeout(1200)

    // From the end's handle to a point halfway between the middle of the box's north side and its corner, 20 px inside.
    const handle = await onPage(page, -120, 0)
    const edge = await onPage(page, -160.8, -40)
    await drag(page, handle, { x: edge.x, y: edge.y + 20 })
    const placed = await sourceOf(page, 'e_ab')
    expect(placed).toMatchObject({ nodeId: 'n_a', side: 'n' })
    expect(placed.offset).toBeGreaterThan(0.45)
    expect(placed.offset).toBeLessThan(0.55)

    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForTimeout(300)
    expect(await sourceOf(page, 'e_ab')).toMatchObject({ nodeId: 'n_a', side: 'auto' })
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await page.waitForTimeout(300)
    expect(await sourceOf(page, 'e_ab')).toEqual(placed)

    // What the browser kept comes back, through the reader of files.
    await page.waitForTimeout(1500)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    expect(await sourceOf(page, 'e_ab')).toEqual(placed)
    expect(errors).toEqual([])
  })

  test('5 mm from a dot the end stays where it is let go; nearer than 12 px the dot takes it', async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
    await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ['e_ab'] }))
    await page.waitForTimeout(400)
    const middle = await onPage(page, -200, -40)

    // 19 px along the edge from the middle of the north side (5 mm at 96 px an inch): a place of its own.
    await drag(page, await onPage(page, -120, 0), { x: middle.x + 19, y: middle.y })
    const stays = await sourceOf(page, 'e_ab')
    expect(stays).toMatchObject({ nodeId: 'n_a', side: 'n' })
    expect(stays.offset).toBeGreaterThan(0.1)
    const end = await onPage(page, -200 + stays.offset! * 0.98 * 80, -40)
    expect(Math.abs(end.x - (middle.x + 19))).toBeLessThan(1.5)

    // From there to 8 px from the middle: the dot takes it, and the end stands on the middle of the side.
    await drag(page, end, { x: middle.x + 8, y: middle.y })
    expect(await sourceOf(page, 'e_ab')).toEqual({ nodeId: 'n_a', side: 'n', offset: 0 })
    expect(errors).toEqual([])
  })

  for (const [view, mode] of [['flat', '2d'], ['3D', '3d']] as const) {
    test(`in the ${view} view an end let go beside a corner of a box stands on that end of its side, stays on its side round the corner, and further along the next side stands where it is let go`, async ({ page }) => {
      const errors = await openApp(page, `app=basic&sample=tiny&mode=${mode}`)
      await page.evaluate(() => {
        // "Client" with sharp corners, so that a side ends at the corner itself and not on a rounded one.
        window.__app.useDoc.getState().updateNode('n_a', { kind: 'box' })
        window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ['e_ab'] })
      })
      await viewAtRest(page)
      // The box is 28 tall: an end is let go on its top face, and its handle stands where the line leaves, 12 over the sheet.
      const [TOP, LEAVES] = [28, 12]
      /** Where the handle stands once the end is on the north end of the east side, a hair short of the corner (-120, -40). */
      const atCorner = () => onPage(page, -120, -0.98 * 40, LEAVES)

      // From the end's handle, on the middle of the east side, to 6 units under the north-east corner and 4 inside the east edge.
      await drag(page, await onPage(page, -120, 0, LEAVES), await onPage(page, -124, -34, TOP))
      expect(await sourceOf(page, 'e_ab')).toEqual({ nodeId: 'n_a', side: 'e', offset: -1 })

      // Round the corner, 5 units along the north side and 4 inside it: the corner has the end still, on the east side.
      await drag(page, await atCorner(), await onPage(page, -125, -36, TOP))
      expect(await sourceOf(page, 'e_ab')).toEqual({ nodeId: 'n_a', side: 'e', offset: -1 })

      // Half way along the north side, clear of the corner, it stands on the north side where it is let go.
      await drag(page, await atCorner(), await onPage(page, -160, -36, TOP))
      const along = await sourceOf(page, 'e_ab')
      expect(along).toMatchObject({ nodeId: 'n_a', side: 'n' })
      expect(along.offset).toBeGreaterThan(0.4)
      expect(along.offset).toBeLessThan(0.6)
      expect(errors).toEqual([])
    })
  }

  test('a new connector let go on a dot of another shape joins the middle of that side, and adds no shape', { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
    const depth = await page.evaluate(() => window.__app.useDoc.getState().doc.nodes.n_c.size.depth as number)
    // The pointer on the box brings its dots up; its north dot stands 14 px above the middle of its north side.
    const box = await onPage(page, -200, 0)
    await page.mouse.move(box.x, box.y, { steps: 4 })
    await page.waitForTimeout(300)
    const top = await onPage(page, -200, -40)
    const from = { x: top.x, y: top.y - DOT_OUT }
    await page.mouse.move(from.x, from.y, { steps: 6 })
    await page.waitForTimeout(200)
    // Straight to the north dot of the round shape as it is drawn, the pointer never on that shape.
    const there = await onPage(page, 280, -depth / 2)
    await drag(page, from, { x: there.x, y: there.y - DOT_OUT })

    expect(await nodeCount(page)).toBe(3)
    expect(await edgeCount(page)).toBe(3)
    const made = await page.evaluate(() => {
      const id = window.__app.useUI.getState().selection.edgeIds[0]
      const edge = window.__app.useDoc.getState().doc.edges[id]
      return edge ? { from: edge.source.nodeId, fromSide: edge.source.side, to: edge.target.nodeId, toSide: edge.target.side, toOffset: edge.target.offset } : null
    })
    expect(made).toEqual({ from: 'n_a', fromSide: 'n', to: 'n_c', toSide: 'n', toOffset: 0 })
    expect(errors).toEqual([])
  })
})

/**
 * Where the line of a connector begins on the page, as the stage draws it now (the first point of its first
 * piece), and how many lines the handles draw over everything (the outline of a shape an end is over; the
 * connector's plain line once more, over the shape at its other end, which would hide it).
 */
const drawnLine = (page: Page, edgeId: string) =>
  page.evaluate((id) => {
    const root = window.__app.bridge.root
    const box = root.gl.domElement.getBoundingClientRect()
    let from: { x: number; y: number } | null = null
    let handleLines = 0
    root.scene.traverse((o: any) => {
      const starts = o.geometry?.attributes?.instanceStart
      if (!starts) return
      let own = false
      let shown = true
      for (let p = o; p; p = p.parent) {
        if (p.name === `edge:${id}`) own = true
        if (!p.visible) shown = false
      }
      if (!shown) return
      if (!own) {
        if (o.material?.depthTest === false) handleLines++
        return
      }
      if (from) return
      const numbers = starts.data ? starts.data.array : starts.array
      const p = o.localToWorld(root.camera.position.clone().set(numbers[0], numbers[1], numbers[2])).project(root.camera)
      from = { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    })
    return { from, handleLines }
  }, edgeId) as Promise<{ from: { x: number; y: number } | null; handleLines: number }>

/** Where the line of a connector ends on the page, as the stage draws it now: the last point of its last piece, which stops an arrowhead short of the end itself. */
const drawnEnd = (page: Page, edgeId: string) =>
  page.evaluate((id) => {
    const root = window.__app.bridge.root
    const box = root.gl.domElement.getBoundingClientRect()
    let end: { x: number; y: number } | null = null
    root.scene.getObjectByName(`edge:${id}`)?.traverse((o: any) => {
      const pieces = o.geometry?.attributes?.instanceStart?.data?.array
      if (end || !pieces || pieces.length < 6 || !o.visible) return
      const last = pieces.length - 3
      const p = o.localToWorld(root.camera.position.clone().set(pieces[last], pieces[last + 1], pieces[last + 2])).project(root.camera)
      end = { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    })
    return end
  }, edgeId) as Promise<{ x: number; y: number } | null>

const apart = (p: { x: number; y: number } | null, q: { x: number; y: number }) => (p ? Math.hypot(p.x - q.x, p.y - q.y) : Infinity)

/** An arrowhead is no longer than this on the page as the tiny example opens: the drawn line stops that short of its end. */
const HEAD = 24

test.describe('one line while an end is carried', () => {
  test('over empty stage the connector itself is drawn to the pointer and nothing is left where it was; Escape and a drop on nothing put it back', async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
    await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ['e_ab'] }))
    await page.waitForTimeout(400)
    const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
    const before = await steps()
    // "Client > Route" leaves the box at (-120, 0); 110 units under the box there is nothing.
    const handle = await onPage(page, -120, 0)
    const nothing = await onPage(page, -200, 150)
    expect(apart((await drawnLine(page, 'e_ab')).from, handle)).toBeLessThan(2)

    await page.mouse.move(handle.x, handle.y)
    await page.mouse.down()
    await page.mouse.move((handle.x + nothing.x) / 2, (handle.y + nothing.y) / 2, { steps: 6 })
    await page.mouse.move(nothing.x, nothing.y, { steps: 6 })
    // ONE line, the connector's own, from the pointer: none stays on the box and the handles draw none beside it.
    await expect.poll(async () => apart((await drawnLine(page, 'e_ab')).from, nothing)).toBeLessThan(2)
    expect((await drawnLine(page, 'e_ab')).handleLines).toBe(0)
    // The document is not written over nothing.
    expect(await sourceOf(page, 'e_ab')).toMatchObject({ nodeId: 'n_a', side: 'auto' })

    // Escape, the button still down: everything as it was, and nothing to undo.
    await page.keyboard.press('Escape')
    await expect.poll(async () => apart((await drawnLine(page, 'e_ab')).from, handle)).toBeLessThan(2)
    await page.mouse.up()
    expect(await steps()).toBe(before)

    // Let go over nothing: the end goes back, and the app says so.
    await drag(page, handle, nothing)
    await expect.poll(async () => apart((await drawnLine(page, 'e_ab')).from, handle)).toBeLessThan(2)
    await expect(page.getByText('An end needs a shape: it went back to where it was.')).toBeVisible()
    expect(await sourceOf(page, 'e_ab')).toMatchObject({ nodeId: 'n_a', side: 'auto' })
    expect(await steps()).toBe(before)
    expect(errors).toEqual([])
  })

  test('over the shape at its other end the connector is one line to the pointer, never the line as it was; let go there, it goes back and says why', async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=tiny&mode=2d')
    await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: ['e_ab'] }))
    await page.waitForTimeout(400)
    const connector = () => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc.edges.e_ab))
    const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
    const before = await connector()
    const undone = await steps()
    // "Client > Route" runs level from the box at (-120, 0) to the west tip of the diamond at (-35, 0).
    const leaves = await onPage(page, -120, 0)
    const handle = await onPage(page, -35, 0)
    const inClient = await onPage(page, -200, 10)
    expect(apart(await drawnEnd(page, 'e_ab'), handle)).toBeLessThan(HEAD)

    await page.mouse.move(handle.x, handle.y)
    await page.mouse.down()
    await page.mouse.move((handle.x + inClient.x) / 2, handle.y + 60, { steps: 6 })
    await page.mouse.move(inClient.x, inClient.y, { steps: 8 })
    // ONE line of the connector, from where it leaves Client to the pointer inside Client: nothing of the line
    // as it was, and the document as it was. Client would hide that line, as a shape hides every line: the
    // handles draw it once more, over the shape (one line of theirs, where over nothing they draw none).
    await expect.poll(async () => apart(await drawnEnd(page, 'e_ab'), inClient)).toBeLessThan(HEAD)
    expect(apart((await drawnLine(page, 'e_ab')).from, leaves)).toBeLessThan(2)
    expect((await drawnLine(page, 'e_ab')).handleLines).toBe(1)
    expect(await connector()).toBe(before)

    await page.mouse.up()
    await expect(page.getByText("The connector's other end is on that shape: this end went back to where it was.")).toBeVisible()
    await expect.poll(async () => apart(await drawnEnd(page, 'e_ab'), handle)).toBeLessThan(HEAD)
    expect(await connector()).toBe(before)
    expect(await steps()).toBe(undone)
    expect(errors).toEqual([])
  })
})

/**
 * A connection dot stands 14 px outside its shape, and where shapes stand close and small on the screen that is on
 * the neighbour's face: "AI software factory" as it opens at 1280 x 720 with the dock open (the view at 16 per
 * cent). On its delivery row the wide "CI pipeline" stands left of "Unit tests", and "Production" under "Deploy
 * pipeline". A press on the face of a shape is that shape's, whatever dot of a neighbour is lit beside the pointer.
 */
test.describe('a press on a shape beside a lit dot of its neighbour', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  interface Spot {
    x: number
    y: number
  }

  /** An example (the software factory unless another is named) with the dock open and the marker of a selection on, as a new person's browser has it. */
  async function openDelivery(page: Page, mode: '2d' | '3d' = '2d', sample = 'ai-software-factory'): Promise<string[]> {
    await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
    const errors = await openApp(page, `sample=${sample}&mode=${mode}&theme=dark`)
    await viewAtRest(page)
    await page.keyboard.press('y')
    await page.waitForTimeout(600)
    await viewAtRest(page)
    return errors
  }

  const shapeNamed = (page: Page, label: string) =>
    page.evaluate((text) => {
      const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; label: string }[]
      const found = nodes.filter((node) => node.label === text)
      if (found.length !== 1) throw new Error(`${found.length} shapes are named "${text}".`)
      return found[0].id
    }, label)

  /** The way out of a shape's middle to each of its sides, on the plan. */
  const OUT = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] } as const

  /**
   * Where the middle of a shape's top face is seen on the page, and where its dot of `side` is drawn: 14 px
   * outside the middle of that side as the camera sees it, in the flat view and in 3D alike.
   */
  async function seenOnPage(page: Page, id: string, side: keyof typeof OUT): Promise<{ middle: Spot; dot: Spot }> {
    const [outX, outZ] = OUT[side]
    const seen = await page.evaluate(
      ([nodeId, outX, outZ]) => {
        const { useDoc, bridge } = window.__app
        const doc = useDoc.getState().doc
        const node = doc.nodes[nodeId]
        const top = (doc.layers.find((layer: { id: string }) => layer.id === node.layerId)?.elevation ?? 0) + node.size.height
        const camera = bridge.root!.camera
        camera.updateMatrixWorld()
        const box = bridge.root!.gl.domElement.getBoundingClientRect()
        const at = (x: number, z: number) => {
          const p = camera.position.clone().set(x, top, z).project(camera)
          return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
        }
        return {
          middle: at(node.position.x, node.position.z),
          edge: at(node.position.x + (outX * node.size.width) / 2, node.position.z + (outZ * node.size.depth) / 2),
        }
      },
      [id, outX, outZ] as const,
    )
    const out = Math.hypot(seen.edge.x - seen.middle.x, seen.edge.y - seen.middle.y)
    return {
      middle: seen.middle,
      dot: {
        x: seen.edge.x + (DOT_OUT * (seen.edge.x - seen.middle.x)) / out,
        y: seen.edge.y + (DOT_OUT * (seen.edge.y - seen.middle.y)) / out,
      },
    }
  }

  /** One press and its letting go where the pointer stands, and the time the page takes to answer it. */
  async function pressThere(page: Page): Promise<void> {
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForTimeout(250)
  }

  /** The pointer as a hand moves it, a step every 12 ms: the road over the neighbour is what these cases hold. */
  async function glide(page: Page, from: Spot, to: Spot, ms = 400): Promise<void> {
    const steps = Math.max(2, Math.round(ms / 12))
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
      await page.waitForTimeout(12)
    }
  }

  const selected = async (page: Page) => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds
  const counts = async (page: Page) => [await nodeCount(page), await edgeCount(page)]
  /** How many connectors run from the one shape to the other. */
  const joins = (page: Page, from: string, to: string) =>
    page.evaluate(
      ([from, to]) => {
        const edges = Object.values(window.__app.useDoc.getState().doc.edges) as { source: End; target: End }[]
        return edges.filter((edge) => edge.source.nodeId === from && edge.target.nodeId === to).length
      },
      [from, to],
    )

  /** The hand's road along the delivery row: from left of "CI pipeline", over it without a stop, to "Unit tests" beside the lit dot. */
  async function alongTheRow(page: Page): Promise<{ unit: string; onUnit: Spot }> {
    const ci = await shapeNamed(page, 'CI pipeline')
    const unit = await shapeNamed(page, 'Unit tests')
    const onCi = await shapeOnPage(page, ci)
    const middle = await shapeOnPage(page, unit)
    // What the cases stand on: a place of "Unit tests" within the reach of that dot (10 px) and off its disc (6 px).
    // The middle of "Unit tests" is within the reach, and at a small zoom on the disc: the place is 8 px from the
    // dot, on the line from the dot through that middle.
    const { dot } = await seenOnPage(page, ci, 'e')
    const away = Math.hypot(middle.x - dot.x, middle.y - dot.y)
    expect(away).toBeGreaterThan(0)
    expect(away).toBeLessThan(10)
    const onUnit = { x: dot.x + ((middle.x - dot.x) * 8) / away, y: dot.y + ((middle.y - dot.y) * 8) / away }
    const start = { x: onCi.x - 120, y: onCi.y }
    await page.mouse.move(start.x, start.y)
    await glide(page, start, onUnit)
    return { unit, onUnit }
  }

  test('a click on "Unit tests" after the pointer crossed "CI pipeline" selects it and adds no shape', async ({ page }) => {
    const errors = await openDelivery(page)
    const before = await counts(page)
    const { unit } = await alongTheRow(page)
    await pressThere(page)

    expect(await counts(page)).toEqual(before)
    expect(await selected(page)).toEqual([unit])
    expect(errors).toEqual([])
  })

  test('a drag of "Unit tests" after the same road moves it and pulls no connector out of "CI pipeline"', async ({ page }) => {
    const errors = await openDelivery(page)
    const before = await counts(page)
    const { unit, onUnit } = await alongTheRow(page)
    const stood = await nodePosition(page, unit)
    await page.mouse.down()
    await page.mouse.move(onUnit.x, onUnit.y + 60, { steps: 4 })
    await page.mouse.up()
    await page.waitForTimeout(250)

    expect(await counts(page)).toEqual(before)
    expect((await nodePosition(page, unit)).z).toBeGreaterThan(stood.z)
    expect(errors).toEqual([])
  })

  test('a click on "Production" after the pointer rested on "Deploy pipeline" above it selects it and adds no shape', async ({ page }) => {
    const errors = await openDelivery(page)
    const before = await counts(page)
    const production = await shapeNamed(page, 'Production')
    const onDeploy = await shapeOnPage(page, await shapeNamed(page, 'Deploy pipeline'))
    await page.mouse.move(onDeploy.x, onDeploy.y, { steps: 6 })
    await page.waitForTimeout(400)
    await glide(page, onDeploy, await shapeOnPage(page, production), 150)
    await pressThere(page)

    expect(await counts(page)).toEqual(before)
    expect(await selected(page)).toEqual([production])
    expect(errors).toEqual([])
  })

  test('a click on a dot that stands clear of every shape still adds a connected shape', async ({ page }) => {
    const errors = await openDelivery(page)
    const [shapes, lines] = await counts(page)
    const onCi = await seenOnPage(page, await shapeNamed(page, 'CI pipeline'), 'n')
    await page.mouse.move(onCi.middle.x, onCi.middle.y, { steps: 6 })
    await page.waitForTimeout(400)
    await glide(page, onCi.middle, onCi.dot, 150)
    await pressThere(page)

    expect(await counts(page)).toEqual([shapes + 1, lines + 1])
    expect(errors).toEqual([])
  })

  /** Where the connection dots that are drawn at this moment are seen on the page: the discs of ConnectionDots.tsx. */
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

  test.describe('where its middle is seen on the face of another shape the dot is not offered', () => {
    /** "Dev" in hand, as a press on it leaves it, the pointer still on it: its dots are up, and "Staging" stands close under it. */
    async function devInHand(page: Page): Promise<{ dev: string; onDev: Spot; onStaging: Spot }> {
      const dev = await shapeNamed(page, 'Dev')
      const onDev = (await seenOnPage(page, dev, 'n')).middle
      const onStaging = (await seenOnPage(page, await shapeNamed(page, 'Staging'), 'n')).middle
      await page.mouse.move(onDev.x, onDev.y, { steps: 6 })
      await pressThere(page)
      expect(await selected(page)).toEqual([dev])
      return { dev, onDev, onStaging }
    }

    test('with "Dev" in hand no dot is drawn on "Staging" under it or on "Deploy pipeline" beside it, nor on its own name: the dot that stands clear is', async ({ page }) => {
      const errors = await openDelivery(page)
      const { onDev, onStaging } = await devInHand(page)
      const dots = await dotsDrawn(page)

      expect(dots.filter((dot) => apart(dot, onStaging) < 10)).toEqual([])
      // North of it nothing stands close. Its name is read to the right of it, where the east dot would lie: a dot under a name is not shown until the person zooms in.
      expect(dots.map((dot) => (dot.y < onDev.y - 10 ? 'n' : dot.x > onDev.x + 10 ? 'e' : 'another')).sort()).toEqual(['n'])
      expect(errors).toEqual([])
    })

    test('a click on the middle of "Staging" with "Dev" over it in hand selects "Staging" and adds no shape', async ({ page }) => {
      const errors = await openDelivery(page)
      const before = await counts(page)
      const { onDev, onStaging } = await devInHand(page)
      await glide(page, onDev, onStaging, 200)
      await pressThere(page)

      expect(await counts(page)).toEqual(before)
      expect(await selected(page)).toEqual([await shapeNamed(page, 'Staging')])
      expect(errors).toEqual([])
    })

    test('in the 3D view a click on the middle of "Unit tests" after the pointer rested on "CI pipeline" selects it and adds no shape', async ({ page }) => {
      const errors = await openDelivery(page, '3d')
      const before = await counts(page)
      const unit = await shapeNamed(page, 'Unit tests')
      const onCi = await seenOnPage(page, await shapeNamed(page, 'CI pipeline'), 'e')
      const onUnit = (await seenOnPage(page, unit, 'w')).middle
      // What the case stands on: the middle of "Unit tests" is on what would be drawn of the east dot of "CI pipeline".
      expect(apart(onCi.dot, onUnit)).toBeLessThan(6)
      await page.mouse.move(onCi.middle.x, onCi.middle.y, { steps: 6 })
      await page.waitForTimeout(400)
      await glide(page, onCi.middle, onUnit, 300)
      await pressThere(page)

      expect(await counts(page)).toEqual(before)
      expect(await selected(page)).toEqual([unit])
      expect(errors).toEqual([])
    })

    test('the shape is still connected from another of its dots', async ({ page }) => {
      const errors = await openDelivery(page)
      const [shapes, lines] = await counts(page)
      const { dev } = await devInHand(page)
      const north = await seenOnPage(page, dev, 'n')
      await glide(page, north.middle, north.dot, 150)
      await pressThere(page)

      expect(await counts(page)).toEqual([shapes + 1, lines + 1])
      expect(errors).toEqual([])
    })

    test('the dot is back once a zoom in has its middle stand clear of the neighbour: it is drawn again and a click on it adds a connected shape', async ({ page }) => {
      const errors = await openDelivery(page)
      const [shapes, lines] = await counts(page)
      const gateway = await shapeNamed(page, 'LLM gateway')
      /** The pointer comes to rest on "LLM gateway", which stands close over "OpenRouter": its middle, and its south dot where one is drawn. */
      const underGateway = async () => {
        const { middle } = await seenOnPage(page, gateway, 'n')
        await page.mouse.move(middle.x, middle.y, { steps: 6 })
        await page.waitForTimeout(400)
        const dots = await dotsDrawn(page)
        return { middle, dots, dot: dots.find((dot) => Math.abs(dot.x - middle.x) < 3 && dot.y > middle.y + 10) }
      }
      expect((await underGateway()).dot).toBeUndefined()

      // Seven notches of the wheel, about the pointer: "LLM gateway" stays under it and the gap to "OpenRouter" grows
      // more than threefold, wide enough for the dot wherever the name under the shape has it stand.
      for (let notch = 0; notch < 7; notch++) {
        await page.mouse.wheel(0, -240)
        await page.waitForTimeout(80)
      }
      await page.waitForTimeout(600)
      await viewAtRest(page)
      const { middle, dots, dot } = await underGateway()
      expect(dot, `the dots drawn round ${JSON.stringify(middle)}: ${JSON.stringify(dots)}`).toBeDefined()
      await glide(page, middle, dot!, 150)
      await pressThere(page)

      expect(await counts(page)).toEqual([shapes + 1, lines + 1])
      expect(errors).toEqual([])
    })
  })

  test.describe('at rest a dot takes nothing on the face of another shape', () => {
    interface Face {
      id: string
      label: string
      mid: Spot
      left: Spot
      right: Spot
      /** Where the middle of its east dot stands when that dot is drawn, to a fraction of a pixel. */
      eastDot: Spot
    }

    /**
     * Where the top face of the shape named `label`, and of every shape of its row when `row` is set, is seen on
     * the page, from the left to the right: its middle and the middles of its outer thirds, in whole pixels, and
     * its east dot, read where the scene draws the shape (in the 3D view a layer stands where the scene lifts it).
     */
    const facesOf = (page: Page, label: string, row = false): Promise<Face[]> =>
      page.evaluate(
        ([label, row, dotOut]) => {
          const { useDoc, bridge } = window.__app
          interface Shape {
            id: string
            label: string
            kind: string
            layerId: string
            position: { x: number; z: number }
            size: { width: number; height: number }
          }
          const nodes = Object.values(useDoc.getState().doc.nodes) as Shape[]
          const named = nodes.filter((node) => node.label === label)
          if (named.length !== 1) throw new Error(`${named.length} shapes are named "${label}".`)
          const of = row
            ? nodes.filter((node) => node.kind !== 'zone' && node.layerId === named[0].layerId && node.position.z === named[0].position.z)
            : named
          const root = bridge.root!
          const camera = root.camera
          camera.updateMatrixWorld()
          const box = root.gl.domElement.getBoundingClientRect()
          return of
            .sort((a, b) => a.position.x - b.position.x)
            .map((node) => {
              const [x, y, z] = root.scene.getObjectByName(`node:${node.id}`)!.matrixWorld.elements.slice(12, 15)
              const seen = (dx: number) => {
                const p = camera.position.clone().set(x + dx, y + node.size.height, z).project(camera)
                return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
              }
              const at = (dx: number) => ({ x: Math.round(seen(dx).x), y: Math.round(seen(dx).y) })
              const [middle, side] = [seen(0), seen(node.size.width / 2)]
              const out = dotOut / Math.hypot(side.x - middle.x, side.y - middle.y)
              return {
                id: node.id,
                label: node.label,
                mid: at(0),
                left: at(-node.size.width / 3),
                right: at(node.size.width / 3),
                eastDot: { x: side.x + out * (side.x - middle.x), y: side.y + out * (side.y - middle.y) },
              }
            })
        },
        [label, row, DOT_OUT] as const,
      )

    /** The pointer travels as a hand does, about 6 px a step, and comes to rest. */
    async function travel(page: Page, from: Spot, to: Spot, rest = 120): Promise<void> {
      await glide(page, from, to, Math.max(40, 2 * Math.hypot(to.x - from.x, to.y - from.y)))
      await page.waitForTimeout(rest)
    }

    /** True where the stage itself is under the pointer: no bar or card of the page lies there. */
    const onStage = (page: Page, at: Spot) => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', at)

    /** A person who made a shape they did not ask for: Escape leaves its name, one undo takes it. */
    async function takeBack(page: Page, before: number[]): Promise<void> {
      for (let tries = 0; tries < 3 && String(await counts(page)) !== String(before); tries++) {
        await page.keyboard.press('Escape')
        await page.keyboard.press('Control+z')
        await page.waitForTimeout(250)
      }
    }

    test('along the delivery row, from the left and from the right, a click on the middle or on an outer third of every shape selects that shape and adds nothing', async ({ page }) => {
      test.setTimeout(150_000)
      const errors = await openDelivery(page)
      const before = await counts(page)
      const row = await facesOf(page, 'CI pipeline', true)
      expect(row.length).toBeGreaterThan(5)
      const amiss: string[] = []

      for (const third of ['mid', 'left', 'right'] as const) {
        for (const faces of [row, [...row].reverse()]) {
          await page.keyboard.press('Escape')
          // The road begins 50 px before the row's first shape, on the row's own line.
          let from = { x: faces[0].mid.x + (faces[0].mid.x < faces[1].mid.x ? -50 : 50), y: faces[0].mid.y }
          await page.mouse.move(from.x, from.y)
          for (const face of faces) {
            const at = face[third]
            const where = `"${face.label}" at its ${third} (${at.x},${at.y}), coming from the ${faces === row ? 'left' : 'right'}`
            await travel(page, from, at)
            from = at
            if (!(await onStage(page, at))) {
              // The bar of the shape pressed before lies on this one: a person lets go of it and comes back.
              await page.keyboard.press('Escape')
              await page.mouse.move(at.x + 1, at.y)
              await page.mouse.move(at.x, at.y)
              await page.waitForTimeout(120)
            }
            if (!(await onStage(page, at))) {
              amiss.push(`${where}: the page covers it`)
              continue
            }
            await pressThere(page)
            const after = await counts(page)
            if (String(after) !== String(before)) {
              amiss.push(`${where}: ${before} became ${after}`)
              await takeBack(page, before)
            } else if (String(await selected(page)) !== face.id) amiss.push(`${where}: selected ${await selected(page)}`)
          }
        }
      }

      expect(amiss).toEqual([])
      expect(await counts(page)).toEqual(before)
      expect(errors).toEqual([])
    })

    for (const road of [
      { over: ['Slack', 'Teams'], to: 'Email' },
      { over: ['Skills'], to: 'Kiro Power' },
    ]) {
      const told = `in the 3D view, after the pointer travelled over ${road.over.map((label) => `"${label}"`).join(' and ')}, `

      /** The row from before its first shape over each shape's middle, nothing pressed, to rest on the middle of the last. */
      async function alongTo(page: Page): Promise<Face> {
        const over: Face[] = []
        for (const label of road.over) over.push(...(await facesOf(page, label)))
        const [to] = await facesOf(page, road.to)
        let from = { x: over[0].mid.x - 0.8 * (to.mid.x - over[0].mid.x), y: over[0].mid.y - 0.8 * (to.mid.y - over[0].mid.y) }
        await page.mouse.move(from.x, from.y)
        for (const face of over) {
          await travel(page, from, face.mid)
          from = face.mid
        }
        await travel(page, from, to.mid, 350)
        expect(await onStage(page, to.mid)).toBe(true)
        return to
      }

      test(`${told}a click on the middle of "${road.to}" selects it and adds nothing`, async ({ page }) => {
        const errors = await openDelivery(page, '3d')
        const before = await counts(page)
        const to = await alongTo(page)
        await pressThere(page)

        expect(await counts(page)).toEqual(before)
        expect(await selected(page)).toEqual([to.id])
        expect(errors).toEqual([])
      })

      test(`${told}a short drag from the middle of "${road.to}" moves it and pulls no connector`, async ({ page }) => {
        const errors = await openDelivery(page, '3d')
        const before = await counts(page)
        const to = await alongTo(page)
        const stood = await nodePosition(page, to.id)
        await page.mouse.down()
        await page.mouse.move(to.mid.x + 9, to.mid.y + 12, { steps: 6 })
        await page.waitForTimeout(60)
        await page.mouse.up()
        await page.waitForTimeout(250)

        expect(await counts(page)).toEqual(before)
        expect(await nodePosition(page, to.id)).not.toEqual(stood)
        expect(errors).toEqual([])
      })

      test(`${told}a press twice on the middle of "${road.to}" opens its own options and adds nothing`, async ({ page }) => {
        const errors = await openDelivery(page, '3d')
        const before = await counts(page)
        const to = await alongTo(page)
        await page.mouse.dblclick(to.mid.x, to.mid.y)
        await page.waitForTimeout(250)

        expect(await counts(page)).toEqual(before)
        expect(await selected(page)).toEqual([to.id])
        await expect(page.getByRole('dialog')).toContainText(`${road.to}: options`)
        expect(errors).toEqual([])
      })
    }

    test.describe('a dot is offered only where its whole drawn disc lies on no other shape\'s face', () => {
      /** What is drawn of a dot, in pixels from its middle: its disc and the pixel a pointer stands in. */
      const DRAWN = 5.5

      for (const pull of [
        { from: 'Skills', onto: 'Kiro Power', to: 'Short-term\nmemory' },
        { from: 'Teams', onto: 'Email', to: 'Developer' },
      ]) {
        test(`in the 3D view the east dot of "${pull.from}" would lie on "${pull.onto}" and is not drawn: a press there selects "${pull.onto}", and a drag from there to "${pull.to.replace('\n', ' ')}" moves it and pulls no connector`, async ({ page }) => {
          const errors = await openDelivery(page, '3d')
          const before = await counts(page)
          const [from] = await facesOf(page, pull.from)
          const [onto] = await facesOf(page, pull.onto)
          const [to] = await facesOf(page, pull.to)
          // The pointer comes to rest on the shape: the dots it offers are up.
          const start = { x: from.mid.x - 14, y: from.mid.y - 22 }
          await page.mouse.move(start.x, start.y)
          await travel(page, start, from.mid, 260)
          expect(await ui<string | null>(page, 'hoveredNodeId')).toBe(from.id)
          expect((await dotsDrawn(page)).filter((dot) => apart(dot, from.eastDot) < DRAWN)).toEqual([])

          // Where the middle of that dot would be, a pixel towards the neighbour's middle: on the neighbour's tile.
          const away = Math.hypot(onto.mid.x - from.eastDot.x, onto.mid.y - from.eastDot.y)
          const there = { x: from.eastDot.x + (onto.mid.x - from.eastDot.x) / away, y: from.eastDot.y + (onto.mid.y - from.eastDot.y) / away }
          await travel(page, from.mid, there)
          const stood = await nodePosition(page, onto.id)
          await page.mouse.down()
          await travel(page, there, to.mid)
          await page.mouse.up()
          await page.waitForTimeout(250)

          expect(await counts(page)).toEqual(before)
          expect(await selected(page)).toEqual([onto.id])
          expect(await nodePosition(page, onto.id)).not.toEqual(stood)
          expect(errors).toEqual([])
        })
      }
    })
  })

  test.describe('the word that zooming in brings the dots a shape holds back: at the foot of the shape’s card, and in the status line at rest with nothing selected', () => {
    const SOME = 'Zoom in to connect from the other sides.'
    const ALL = 'Zoom in to connect from this shape.'
    const hint = (page: Page) => page.locator('.chrome-status__hint')
    const cardLine = (page: Page) => page.locator('.whatis .whatis__dots')

    /** The pointer comes to rest on the middle of a shape, the last of its road as a hand moves it. */
    async function restOn(page: Page, id: string): Promise<void> {
      await comeToRestAt(page, (await seenOnPage(page, id, 'n')).middle)
      expect(await ui<string | null>(page, 'hoveredNodeId')).toBe(id)
    }

    /** The pointer comes to that place of the page by a few moves and rests there. */
    async function comeToRestAt(page: Page, middle: Spot): Promise<void> {
      const from = { x: middle.x - 3, y: middle.y - 3 }
      await page.mouse.move(from.x, from.y, { steps: 6 })
      await glide(page, from, middle, 100)
      await page.waitForTimeout(300)
    }

    /**
     * The pointer rests on the shape after a reload. The opening view may come a moment after the stage does, and
     * the shape then moves away from under a pointer that went to where it stood: the pointer goes again until the
     * shape stands where the pointer rests.
     */
    async function restOnAfterReload(page: Page, id: string): Promise<void> {
      for (;;) {
        await viewAtRest(page)
        const { middle } = await seenOnPage(page, id, 'n')
        await comeToRestAt(page, middle)
        const now = (await seenOnPage(page, id, 'n')).middle
        if (now.x === middle.x && now.y === middle.y) break
      }
      expect(await ui<string | null>(page, 'hoveredNodeId')).toBe(id)
    }

    /** The pointer leaves for a place of the stage where it rests on no shape and no dot is drawn. */
    async function leaveTheShape(page: Page): Promise<void> {
      const stage = (await page.getByTestId('stage').boundingBox())!
      for (const [across, down] of [[0.5, 0.12], [0.12, 0.5], [0.88, 0.5], [0.2, 0.2], [0.8, 0.2], [0.5, 0.88]]) {
        await page.mouse.move(stage.x + stage.width * across, stage.y + stage.height * down, { steps: 8 })
        await page.waitForTimeout(300)
        if ((await ui<string | null>(page, 'hoveredNodeId')) === null && (await dotsDrawn(page)).length === 0) return
      }
      throw new Error('The pointer found no place of the stage where it rests on no shape.')
    }

    /** The wheel turns about the pointer, a notch at a time (away from the hand zooms in), until the dots that the shape under it shows are `enough`. */
    async function wheelUntil(page: Page, id: string, notch: number, enough: (dots: number) => boolean): Promise<void> {
      for (let turn = 0; turn < 10 && !enough((await dotsDrawn(page)).length); turn++) {
        await page.mouse.wheel(0, notch)
        await page.waitForTimeout(400)
        await viewAtRest(page)
        await restOn(page, id)
      }
      expect(enough((await dotsDrawn(page)).length), `the dots drawn after the wheel: ${(await dotsDrawn(page)).length}`).toBe(true)
    }

    test('"CI pipeline" offers some of its dots in the flat view: its card’s foot and the status line say the sentence while the pointer rests on it, it leaves with the pointer, and is gone from both when the wheel has brought every dot', async ({ page }) => {
      const errors = await openDelivery(page)
      const pipeline = await shapeNamed(page, 'CI pipeline')
      await restOn(page, pipeline)
      expect([1, 2, 3]).toContain((await dotsDrawn(page)).length)
      await expect(cardLine(page)).toHaveText(SOME)
      await expect(hint(page)).toHaveText(SOME)

      await leaveTheShape(page)
      await expect(hint(page)).not.toContainText('Zoom in to connect')

      await restOn(page, pipeline)
      await expect(hint(page)).toHaveText(SOME)
      await wheelUntil(page, pipeline, -100, (dots) => dots === 4)
      await expect(hint(page)).not.toContainText('Zoom in to connect')
      // A turn of the wheel lets the card go: the hand comes back to the shape, and its card has no line of dots.
      await leaveTheShape(page)
      await restOn(page, pipeline)
      expect((await dotsDrawn(page)).length).toBe(4)
      await expect(page.locator('.whatis')).toBeVisible()
      await expect(cardLine(page)).toHaveCount(0)
      await expect(hint(page)).not.toContainText('Zoom in to connect')
      expect(errors).toEqual([])
    })

    test('"Deploy pipeline" offers no dot in the flat view, three lying on its neighbours and one under its own name: its card’s foot and the status line say to zoom in to connect from the shape, and a turn of the wheel brings its dots', async ({ page }) => {
      const errors = await openDelivery(page)
      const pipeline = await shapeNamed(page, 'Deploy pipeline')
      await restOn(page, pipeline)
      expect(await dotsDrawn(page)).toEqual([])
      await expect(cardLine(page)).toHaveText(ALL)
      await expect(hint(page)).toHaveText(ALL)

      await wheelUntil(page, pipeline, -100, (dots) => dots > 0)
      await expect(hint(page)).not.toHaveText(ALL)
      expect(errors).toEqual([])
    })

    test('"Task board" of "Agent platform 2027" offers no dot in the flat view as it opens: the sentence says to zoom in to connect from the shape, and names the other sides once the wheel has brought its first dots', async ({ page }) => {
      const errors = await openDelivery(page, '2d', 'agent-platform-2027')
      const board = await shapeNamed(page, 'Task board')
      await restOn(page, board)
      expect(await dotsDrawn(page)).toEqual([])
      await expect(cardLine(page)).toHaveText(ALL)
      await expect(hint(page)).toHaveText(ALL)

      await wheelUntil(page, board, -100, (dots) => dots > 0)
      expect((await dotsDrawn(page)).length).toBeLessThan(4)
      await expect(hint(page)).toHaveText(SOME)
      expect(errors).toEqual([])
    })

    /** A click where the pointer rests, and the pointer stays on the shape for longer than the rest that brings the word. */
    async function clickAndStay(page: Page, id: string): Promise<void> {
      await page.mouse.down()
      await page.mouse.up()
      await page.waitForTimeout(700)
      expect(await ui<string | null>(page, 'hoveredNodeId')).toBe(id)
      expect((await dotsDrawn(page)).length).toBeLessThan(4)
    }

    test('after a click on "Deploy pipeline", the pointer still on it, the status line says what it says of a selected shape, to the letter, in AI factory and in Basic', async ({ page }) => {
      const errors = await openDelivery(page)
      const pipeline = await shapeNamed(page, 'Deploy pipeline')
      await restOn(page, pipeline)
      await expect(hint(page)).toHaveText(ALL)
      await clickAndStay(page, pipeline)
      await expect(hint(page)).toHaveText('/ adds the next shape, joined to this one. Enter opens its options. Shift+Q edits what it does in a run.')

      errors.push(...(await openApp(page, 'app=basic&sample=ai-software-factory&mode=2d&theme=dark')))
      await viewAtRest(page)
      await restOn(page, pipeline)
      await expect(hint(page)).toHaveText(SOME)
      await clickAndStay(page, pipeline)
      // "Deploy pipeline" holds a diagram inside: Basic's sentence of such a shape, as main says it.
      await expect(hint(page)).toHaveText('Press Ctrl+Enter to open the diagram inside it. Drag to move it, press Enter for its options.')
      expect(errors).toEqual([])
    })

    test('in Simulate, while a run plays, the status line keeps Simulate’s own sentence with the pointer at rest on "Deploy pipeline"', async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
      const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&theme=dark&view=simulate')
      await viewAtRest(page)
      await page.keyboard.press(PLAY_KEY)
      await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true)
      await page.waitForTimeout(600)
      await viewAtRest(page)
      const pipeline = await shapeNamed(page, 'Deploy pipeline')
      await restOn(page, pipeline)
      await page.waitForTimeout(700)
      expect(await page.evaluate(() => window.__app.factory.useRun.getState().playing)).toBe(true)
      expect((await dotsDrawn(page)).length).toBeLessThan(4)
      await expect(hint(page)).toHaveText('Select a shape and press Shift+Q to try a change on it. Shift+6 lists what-ifs.')
      expect(errors).toEqual([])
    })

    /**
     * How long a shape's dots are up before the status line says the word, in milliseconds: `HOVER_DELAY` of
     * src/ui/kit/Tooltip.tsx, which `useRestedHost` of dotsHeldBack.ts waits. Said a second time here because the type
     * check of the browser cases reads no file of the page's own kind (.tsx).
     */
    const REST_MS = 450

    /** How long the crossing takes where the page keeps up, in milliseconds: each shape has the pointer for a third of it. */
    const CROSSED_IN = 300

    /** How often the crossing is made before the case says that it cannot be made in time. */
    const GOINGS = 6

    /** What the page saw of one crossing, the times by its own clock, in milliseconds. */
    interface Crossing {
      /** Every sentence of the status line, one for each drawing. */
      said: string[]
      /** The shapes the pointer came onto, in their order. */
      on: string[]
      /** The longest that one shape had the pointer. */
      longestOnOne: number
      took: number
    }

    /**
     * The pointer goes along `road` while the page watches itself. A shape has the pointer from the moment the pointer
     * comes onto it until it comes onto another, or the watch ends: its dots may stand for all of that time
     * (`refreshDotHost` keeps them up on the way to a dot), and the word waits for nothing else. One move for each shape,
     * each at its time of the crossing or as soon after as the page took the one before: where software draws beside
     * other browsers a move waits for a drawing, and a road of many steps holds the pointer on a shape for a rest.
     */
    async function cross(page: Page, road: Spot[]): Promise<Crossing> {
      await page.evaluate(() => {
        const said = new Set<string>()
        const on: string[] = []
        const began = performance.now()
        let since = began
        let longestOnOne = 0
        let watching = true
        /** The shape that has had the pointer until now has had it for this long. */
        const count = (): void => {
          if (on.length > 0) longestOnOne = Math.max(longestOnOne, performance.now() - since)
          since = performance.now()
        }
        const unsubscribe = window.__app.useUI.subscribe((ui: { hoveredNodeId: string | null }) => {
          if (ui.hoveredNodeId === null || ui.hoveredNodeId === on.at(-1)) return
          count()
          on.push(ui.hoveredNodeId)
        })
        const look = (): void => {
          said.add(document.querySelector('.chrome-status__hint')?.textContent ?? '')
          if (watching) requestAnimationFrame(look)
        }
        look()
        ;(window as unknown as { __crossing: () => Crossing }).__crossing = () => {
          watching = false
          unsubscribe()
          count()
          look()
          return { said: [...said], on, longestOnOne, took: performance.now() - began }
        }
      })
      const began = Date.now()
      for (const [moved, spot] of road.entries()) {
        await page.mouse.move(spot.x, spot.y)
        const early = began + ((moved + 1) * CROSSED_IN) / road.length - Date.now()
        if (early > 0) await page.waitForTimeout(early)
      }
      return page.evaluate(() => (window as unknown as { __crossing: () => Crossing }).__crossing())
    }

    // A gesture in real time: the case measures on the page's clock whether it was one. A going in which a shape had the
    // pointer for a rest holds nothing (the page then rightly says the word) and is made again.
    test('the pointer crosses three shapes in 300 ms: the status line’s sentence is the same in every drawing', async ({ page }) => {
      const errors = await openDelivery(page)
      const crossed = [await shapeNamed(page, 'Deploy pipeline'), await shapeNamed(page, 'Dev'), await shapeNamed(page, 'LLM gateway')]
      const road: Spot[] = []
      for (const id of crossed) road.push((await seenOnPage(page, id, 'n')).middle)
      await leaveTheShape(page)
      const atRest = (await hint(page).textContent()) ?? ''
      const tooSlow: number[] = []
      let seen = await cross(page, road)
      while (seen.longestOnOne >= REST_MS) {
        tooSlow.push(Math.round(seen.longestOnOne))
        if (tooSlow.length === GOINGS) {
          throw new Error(
            `The pointer did not cross in time in ${GOINGS} goings: one shape had it for ${tooSlow.join(', ')} ms, and the word comes after a rest of ${REST_MS} ms. The gesture was too slow: a fault of this case or of the machine, not of the page.`,
          )
        }
        await leaveTheShape(page)
        await expect(hint(page)).toHaveText(atRest)
        seen = await cross(page, road)
      }
      test.info().annotations.push({
        type: 'the crossing',
        description: `going ${tooSlow.length + 1}: ${Math.round(seen.took)} ms, one shape had the pointer for ${Math.round(seen.longestOnOne)} ms at the most`,
      })
      // That it was a crossing: the pointer came onto two of the three at the least. Not onto each: the lit dot of a
      // shape may hold the pointer where it would come onto the next.
      expect(crossed.filter((id) => seen.on.includes(id)).length).toBeGreaterThanOrEqual(2)
      expect(seen.said).toEqual([atRest])
      // At rest on the first the word comes, as that shape offers no dot: the watch was of a crossing, not of shapes with nothing to say.
      await restOn(page, crossed[0])
      await expect(hint(page)).toHaveText(ALL)
      expect(errors).toEqual([])
    })

    test('Basic says it too: over "LLM gateway" while a dot of it is held back, and its bar is to the letter what it was once the wheel has brought every dot', async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
      const errors = await openApp(page, 'app=basic&sample=ai-software-factory&mode=2d&theme=dark')
      await viewAtRest(page)
      const gateway = await shapeNamed(page, 'LLM gateway')
      await restOn(page, gateway)
      // A farther view where this one offers all four: "OpenRouter" stands close under it.
      await wheelUntil(page, gateway, 100, (dots) => dots < 4)
      await expect(hint(page)).toContainText('Zoom in to connect from')

      await wheelUntil(page, gateway, -100, (dots) => dots === 4)
      await expect(hint(page)).toHaveText('Ctrl-drag on empty space to select several. Double-click to add a box.')
      expect(errors).toEqual([])
    })

    // The dots come round a shape the moment the pointer is on it, selected or not, and nothing said so: a line
    // can be drawn from a shape quickly, with no click on the shape first.
    test.describe('where a shape offers every dot, its card and Build’s line say how a line is pulled from one, until the person has pulled a dot twice', () => {
      const DRAG = 'Drag a dot to another shape to connect them.'
      const BUILD_RESTS = 'Press / to add a shape by its name, or double-click the stage and type.'
      const SWITCH = 'button.chrome-status__shell'
      const pulls = (page: Page) => page.evaluate(() => window.localStorage.getItem('superglass.dotsPulled'))

      /** Before the app opens: a person who has pulled no dot yet in this browser, also over a reload. */
      const asANewPerson = (page: Page) =>
        page.addInitScript(() => {
          if (window.localStorage.getItem('superglass.dotsPulled') === null) window.localStorage.setItem('superglass.dotsPulled', '0')
        })

      /** A connector pulled out of the north dot of one shape and let go on the middle of another, by a real drag. */
      async function pull(page: Page, from: string, to: string): Promise<void> {
        const before = await edgeCount(page)
        await restOn(page, from)
        const { dot } = await seenOnPage(page, from, 'n')
        await page.mouse.move(dot.x, dot.y, { steps: 6 })
        await page.mouse.down()
        await expect.poll(() => ui<string | null>(page, 'gesture')).toBe('connect')
        const onTo = await shapeOnPage(page, to)
        await page.mouse.move(onTo.x, onTo.y, { steps: 10 })
        await page.mouse.up()
        await expect.poll(() => edgeCount(page)).toBe(before + 1)
        // The new connector is what is selected: the stage is put at rest again, nothing selected.
        await page.keyboard.press('Escape')
        await expect.poll(async () => (await ui<{ edgeIds: string[] }>(page, 'selection')).edgeIds).toEqual([])
      }

      for (const mode of ['2d', '3d'] as const) {
        test(`the classic UI, ${mode}: a new person rests on "Client": the card’s foot and Build’s line say it; a selected shape says nothing of it; after the second pull both are silent, and stay so over a reload`, async ({ page }) => {
          await asANewPerson(page)
          const errors = await openDelivery(page, mode, 'tiny')
          const client = await shapeNamed(page, 'Client')
          const database = await shapeNamed(page, 'Database')
          await expect(hint(page)).toHaveText(BUILD_RESTS)
          await restOn(page, client)
          expect((await dotsDrawn(page)).length).toBe(4)
          await expect(cardLine(page)).toHaveText(DRAG)
          await expect(hint(page)).toHaveText(DRAG)
          await leaveTheShape(page)
          await expect(hint(page)).toHaveText(BUILD_RESTS)

          // A press on the shape: the line says what it says of a selected shape, and its card has no line of dots.
          await restOn(page, client)
          await page.mouse.down()
          await page.mouse.up()
          await expect.poll(() => selected(page)).toEqual([client])
          await expect(hint(page)).not.toContainText('Drag a dot')
          await expect(cardLine(page)).toHaveCount(0)
          await page.keyboard.press('Escape')
          await expect.poll(() => selected(page)).toEqual([])

          await pull(page, client, database)
          expect(await pulls(page)).toBe('1')
          await leaveTheShape(page)
          await restOn(page, client)
          await expect(cardLine(page)).toHaveText(DRAG)

          await pull(page, client, database)
          expect(await pulls(page)).toBe('2')
          await leaveTheShape(page)
          await restOn(page, client)
          await expect(page.locator('.whatis')).toBeVisible()
          await expect(cardLine(page)).toHaveCount(0)
          await expect(hint(page)).toHaveText(BUILD_RESTS)

          await page.reload()
          await page.waitForFunction(() => !!window.__app?.bridge?.root)
          await restOnAfterReload(page, await shapeNamed(page, 'Client'))
          await expect(page.locator('.whatis')).toBeVisible()
          await expect(cardLine(page)).toHaveCount(0)
          await expect(hint(page)).toHaveText(BUILD_RESTS)
          expect(errors).toEqual([])
        })
      }

      test('the simple UI: a new person rests on "Client": the card’s foot and the foot line say it', async ({ page }) => {
        await asANewPerson(page)
        const errors = await openDelivery(page, '2d', 'tiny')
        await page.locator(SWITCH).click()
        await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
        await viewAtRest(page)
        await leaveTheShape(page)
        const foot = page.locator('[data-testid="lean-foot"] .chrome-status__hint')
        // At rest on a drawing that holds a shape the simple UI's foot names the two drags, where the classic line says Build's sentence.
        await expect(foot).toHaveText(/^(Cmd|Ctrl)-drag on empty space selects several; drag on empty space moves the view\.$/)
        await restOn(page, await shapeNamed(page, 'Client'))
        expect((await dotsDrawn(page)).length).toBe(4)
        await expect(cardLine(page)).toHaveText(DRAG)
        await expect(foot).toHaveText(DRAG)
        expect(errors).toEqual([])
      })

      // Observe has a sentence of rest of its own, and the bar of Basic is what it was: the card says the drag in both.
      for (const [where, query] of [['Observe', 'sample=tiny&mode=2d&theme=dark&view=observe'], ['Basic', 'app=basic&sample=tiny&mode=2d&theme=dark']] as const) {
        test(`${where}: a new person rests on "Client": the card says it, and the line keeps its own sentence`, async ({ page }) => {
          await asANewPerson(page)
          const errors = await openApp(page, query)
          await viewAtRest(page)
          await leaveTheShape(page)
          const own = (await hint(page).textContent()) ?? ''
          expect(own).not.toBe('')
          await restOn(page, await shapeNamed(page, 'Client'))
          expect((await dotsDrawn(page)).length).toBe(4)
          // Longer than the rest that brings the card, and the dots' voice to a line that hears it.
          await page.waitForTimeout(700)
          await expect(cardLine(page)).toHaveText(DRAG)
          await expect(hint(page)).toHaveText(own)
          expect(errors).toEqual([])
        })
      }
    })
  })

  // The name of a shape opens the moment the shape is dropped. A person who goes straight on to an older shape
  // to pull a line from it had to press that shape first: its dots did not come while the name was open.
  test.describe('a line is pulled from a shape that is not selected while the name of another is still open', () => {
    const SWITCH = 'button.chrome-status__shell'
    type Named = { id: string; label: string }

    const shapes = (page: Page) =>
      page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Named[]).map((node) => ({ id: node.id, label: node.label })))
    const pointerLook = (page: Page, at: Spot) => page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y) ?? document.body).cursor, at)

    /** A place of the stage under the row of the tiny example where the pointer is on the drawing's bare ground: no shape, and nothing of the window over it. */
    async function bareGround(page: Page): Promise<Spot> {
      const stage = (await page.getByTestId('stage').boundingBox())!
      for (const [across, down] of [[0.5, 0.76], [0.42, 0.72], [0.58, 0.72], [0.5, 0.68]]) {
        const at = { x: stage.x + stage.width * across, y: stage.y + stage.height * down }
        await page.mouse.move(at.x - 30, at.y - 20)
        await page.mouse.move(at.x, at.y, { steps: 4 })
        const onCanvas = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', at)
        if (onCanvas && (await ui<string | null>(page, 'hoveredNodeId')) === null) return at
      }
      throw new Error('The pointer found no bare ground under the row of shapes.')
    }

    /** A box dropped by a double press on bare ground, its name typed and its field left open: the box's id. */
    async function dropAndName(page: Page, name: string): Promise<string> {
      const before = (await shapes(page)).map((shape) => shape.id)
      const bare = await bareGround(page)
      await page.mouse.dblclick(bare.x, bare.y)
      await expect.poll(async () => (await ui<{ type: string } | null>(page, 'editing'))?.type).toBe('node')
      await page.keyboard.type(name)
      const [dropped] = (await shapes(page)).filter((shape) => !before.includes(shape.id))
      expect(await ui<{ id: string }>(page, 'editing')).toMatchObject({ id: dropped.id })
      return dropped.id
    }

    for (const [shell, mode] of [['classic', '2d'], ['simple', '2d'], ['classic', '3d']] as const) {
      test(`the ${shell} UI, ${mode}: with the name of a box just dropped still open, the pointer on "Client" brings its four dots, and a drag from one to the box joins them and keeps the name as typed`, async ({ page }) => {
        const errors = await openApp(page, `sample=tiny&mode=${mode}&theme=dark`)
        await viewAtRest(page)
        if (shell === 'simple') {
          await page.locator(SWITCH).click()
          await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
          await viewAtRest(page)
        }
        const client = await shapeNamed(page, 'Client')
        const box = await dropAndName(page, 'Planner')
        // A box that arrives low on the stage is kept in view by the camera's least move, a glide of under a second, and a
        // dot is taken from under a pointer that the view moves past: what follows reads the stage once the view rests.
        await viewAtRest(page)
        // The box being named keeps its own dots, each that stands clear where it landed: a line is pulled from it
        // too (name-open.spec.ts).
        await expect.poll(async () => (await dotsDrawn(page)).length).toBeGreaterThan(0)
        const own = (await dotsDrawn(page)).length

        const { middle, dot } = await seenOnPage(page, client, 'n')
        await page.mouse.move(middle.x, middle.y, { steps: 8 })
        // The pointer on "Client" brings its four beside those of the box in hand.
        await expect.poll(async () => (await dotsDrawn(page)).length).toBe(own + 4)
        expect(await ui<{ id: string } | null>(page, 'editing')).toMatchObject({ id: box })
        expect(await selected(page)).toEqual([box])

        await page.mouse.move(dot.x, dot.y, { steps: 6 })
        await expect.poll(() => pointerLook(page, dot)).toBe('crosshair')
        await page.mouse.down()
        await expect.poll(() => ui<string | null>(page, 'gesture')).toBe('connect')
        expect(await ui<unknown>(page, 'editing')).toBeNull()
        const onBox = await shapeOnPage(page, box)
        await page.mouse.move(onBox.x, onBox.y, { steps: 10 })
        await page.mouse.up()

        await expect.poll(() => joins(page, client, box)).toBe(1)
        expect((await shapes(page)).find((shape) => shape.id === box)?.label).toBe('Planner')
        // "Client" was never pressed: it is not selected, and no shape was added for the pull.
        expect(await selected(page)).not.toContain(client)
        expect(await nodeCount(page)).toBe(4)
        expect(errors).toEqual([])
      })
    }
  })
  test.describe('a shape that stands tall has the dots of its sides in sight at the foot of the wall, where a line leaves it', () => {
    /** How far the nearest of the dots that are drawn is from a place of the page. */
    const nearest = (drawn: Spot[], place: Spot) => Math.min(...drawn.map((dot) => apart(dot, place)))

    /** How far over the sheet a line leaves a shape this tall, in units of the drawing (`EDGE_ATTACH_HEIGHT`). */
    const LEAVES_AT = 12

    /**
     * On the sheet a shape stands on: where the dot of `side` is drawn when that side's wall faces the eye, 14 px
     * outside the middle of the wall's foot as it is seen, and where a line leaves that side.
     */
    async function atFoot(page: Page, id: string, side: keyof typeof OUT): Promise<{ dot: Spot; leaves: Spot }> {
      const [outX, outZ] = OUT[side]
      const seen = await page.evaluate(
        ([nodeId, outX, outZ, leavesAt]) => {
          const { useDoc, bridge } = window.__app
          const doc = useDoc.getState().doc
          const node = doc.nodes[nodeId]
          const sheet = doc.layers.find((layer: { id: string }) => layer.id === node.layerId)?.elevation ?? 0
          const camera = bridge.root!.camera
          camera.updateMatrixWorld()
          const box = bridge.root!.gl.domElement.getBoundingClientRect()
          const at = (x: number, y: number, z: number) => {
            const p = camera.position.clone().set(x, y, z).project(camera)
            return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
          }
          const [edgeX, edgeZ] = [node.position.x + (outX * node.size.width) / 2, node.position.z + (outZ * node.size.depth) / 2]
          return { middle: at(node.position.x, sheet, node.position.z), edge: at(edgeX, sheet, edgeZ), leaves: at(edgeX, sheet + leavesAt, edgeZ) }
        },
        [id, outX, outZ, LEAVES_AT] as const,
      )
      const out = Math.hypot(seen.edge.x - seen.middle.x, seen.edge.y - seen.middle.y)
      return {
        dot: {
          x: seen.edge.x + (DOT_OUT * (seen.edge.x - seen.middle.x)) / out,
          y: seen.edge.y + (DOT_OUT * (seen.edge.y - seen.middle.y)) / out,
        },
        leaves: seen.leaves,
      }
    }

    test('in the 3D view as it opens, "Database" has its east and south dots on the sheet before those walls and its north and west dots at its top; the south one, pressed and pulled to the flat box before that wall, joins the two', async ({ page }) => {
      const errors = await openApp(page, 'sample=tiny&mode=3d&theme=dark')
      await viewAtRest(page)
      const database = await shapeNamed(page, 'Database')
      // A flat box before the south wall of the database: in the view as it opens that wall and the east one face the eye.
      const shelf = await page.evaluate(() => {
        const { doc, addNode } = window.__app.useDoc.getState()
        return addNode({ kind: 'box', layerId: doc.layers[0].id, label: 'Shelf', x: 280, z: 200 })
      })
      await viewAtRest(page)
      const [shapes, lines] = await counts(page)

      // The pointer comes to rest on the database: its four dots are up.
      const onTop = (await seenOnPage(page, database, 'n')).middle
      await page.mouse.move(onTop.x, onTop.y, { steps: 6 })
      await expect.poll(async () => (await dotsDrawn(page)).length).toBe(4)
      const drawn = await dotsDrawn(page)
      for (const far of ['n', 'w'] as const) {
        expect(nearest(drawn, (await seenOnPage(page, database, far)).dot), `the ${far} dot, at the top`).toBeLessThan(3)
      }
      for (const near of ['e', 's'] as const) {
        expect(nearest(drawn, (await atFoot(page, database, near)).dot), `the ${near} dot, at the foot`).toBeLessThan(3)
        expect(nearest(drawn, (await seenOnPage(page, database, near)).dot), `the ${near} dot, no longer at the top`).toBeGreaterThan(20)
      }

      // The dot stands beside where its line leaves the shape: at the top it stood more than twice as far.
      const south = await atFoot(page, database, 's')
      const fromDotToLine = apart(south.dot, south.leaves)
      test.info().annotations.push({ type: 'px from the south dot to where its line leaves', description: fromDotToLine.toFixed(1) })
      expect(fromDotToLine).toBeLessThan(30)
      expect(apart((await seenOnPage(page, database, 's')).dot, south.leaves)).toBeGreaterThan(2 * fromDotToLine)

      await page.mouse.move(south.dot.x, south.dot.y, { steps: 8 })
      await page.mouse.down()
      await expect.poll(() => ui<string | null>(page, 'gesture')).toBe('connect')
      const onShelf = await shapeOnPage(page, shelf)
      await page.mouse.move(onShelf.x, onShelf.y, { steps: 10 })
      await page.mouse.up()

      await expect.poll(() => joins(page, database, shelf)).toBe(1)
      expect(await counts(page)).toEqual([shapes, lines + 1])
      expect(errors).toEqual([])
    })
  })
})
