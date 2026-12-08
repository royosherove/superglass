import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RENDER_ORDER } from '../src/scene/interaction/view/screen.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { onLine, ways } from './insideWays.ts'
import type { Point } from './insideWays.ts'

/**
 * Inside a shape, each connector that reaches the shape from outside is ONE arrow: the connector itself, drawn
 * at the shape of the inside it belongs to and fading toward its name plate at the rim. While nobody has said
 * a shape, one that comes in stands at the first shape and one that goes out at a last one. A person takes the
 * arrow and drags it onto another shape of the inside, as the end of any connector is dragged: the connector
 * then goes in (or comes out) there, in one undo step. Let go over nothing, or Esc, and nothing changes. Let go
 * on a shape's outline, the arrow's end stays at that place of it, as the end of any connector does. An arrow a
 * person has put somewhere stands at its shape, faint from end to end, with its name at its tail: it is never
 * taken for a connector of the diagram.
 *
 * Here a person does it with a real pointer and real keys inside "CI pipeline" of the example "AI software
 * factory", in the flat view, in a window of 1280 x 720: in Basic and in AI factory, in the classic and in the
 * simple UI.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The way in that is dragged, and the diagram it is dragged in. */
const WAY_IN = 'from Source control'
const INSIDE_CI = 'g_inside_ci'
/** How far from the end of its line at its shape the arrow is taken, in pixels: on the line, clear of the shape. */
const TAKEN_AT = 4

/** The id of a shape of the open diagram, by the first line of its name. */
const idOf = (page: Page, name: string): Promise<string> =>
  page.evaluate((label) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n')[0] === label)!.id, name)

/** The shape of the inside that a way says in the document, or null while nobody has said one; and the diagram that is open. */
const saidBy = (page: Page, key: string): Promise<{ said: string | null; open: string | null }> =>
  page.evaluate((way) => {
    const { doc } = window.__arch3d.useDoc.getState()
    const cut = way.lastIndexOf('.')
    const end = way.slice(cut + 1) as 'source' | 'target'
    const above = (doc.trail ?? []).at(-1)?.edges[way.slice(0, cut)] as Record<'source' | 'target', { inside?: string }> | undefined
    return { said: above?.[end].inside ?? null, open: doc.openDiagramId ?? null }
  }, key)

/** Every connector of every diagram as text, and how many steps Undo has. */
const written = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { doc, past } = window.__arch3d.useDoc.getState()
    const above = (doc.trail ?? []).map((frame: { edges: unknown }) => frame.edges)
    return JSON.stringify([past.length, doc.edges, above])
  })

/** How many handles of a connector's end the stage draws for the rim under one name. */
const endDots = (page: Page, name: string): Promise<number> =>
  page.evaluate((named) => {
    let count = 0
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__arch3d.bridge.root!.scene.traverse((o: any) => {
      if (o.name === named && o.visible) count++
    })
    return count
  }, name)
/** The dot that goes with the pointer while an arrow's end is carried. */
const endsInHand = (page: Page): Promise<number> => endDots(page, 'inside-rim-carried-end')
/** The dot at an arrow's end at its shape while the pointer is on the arrow: it can be taken. */
const endsOffered = (page: Page): Promise<number> => endDots(page, 'inside-rim-end-dot')

/** How many connection dots of shapes the stage draws now: the dots a new connector is pulled out of. */
const shapeDots = (page: Page): Promise<number> =>
  page.evaluate((order) => {
    let count = 0
    // oxlint-disable-next-line typescript/no-explicit-any
    window.__arch3d.bridge.root!.scene.traverseVisible((thing: any) => {
      if (thing.renderOrder === order && thing.type === 'Mesh') count++
    })
    return count
  }, RENDER_ORDER.dot)

/** A place of the page where no shape of the open diagram stands: beyond the corner of the box round them all. */
const emptyPlace = (page: Page): Promise<Point> =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__arch3d
    const nodes = Object.values(useDoc.getState().doc.nodes) as Array<{ position: { x: number; z: number }; size: { width: number; depth: number } }>
    const west = Math.min(...nodes.map((node) => node.position.x - node.size.width / 2))
    const south = Math.max(...nodes.map((node) => node.position.z + node.size.depth / 2))
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(west - 40, 0, south + 90).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  })

/** The view at rest, then every plate of the rim in the same place for thirty frames in a row: the stage stands each plate anew in every frame. */
async function rimAtRest(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const places = (): string => {
          const found: string[] = []
          // oxlint-disable-next-line typescript/no-explicit-any
          window.__arch3d.bridge.root!.scene.traverse((o: any) => {
            if (o.name.startsWith('inside-rim-plate:') && o.visible) found.push(`${o.name} ${JSON.stringify(o.userData.box)}`)
          })
          return found.join('|')
        }
        let was = places()
        let stood = 0
        const look = () => {
          const now = places()
          stood = now === was && now !== '' ? stood + 1 : 0
          was = now
          if (stood >= 30) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )
}

/** The example with the diagram inside "CI pipeline" open, nothing selected, everything at rest. */
async function insideCi(page: Page, query: string, mode: '2d' | '3d' = '2d'): Promise<void> {
  expect(await openApp(page, `sample=ai-software-factory&mode=${mode}&${query}`)).toEqual([])
  const outside = await idOf(page, 'CI pipeline')
  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), outside)
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => !!window.__arch3d.useDoc.getState().doc.openDiagramId)
  await viewAtRest(page)
  await page.evaluate(() => window.__arch3d.useUI.getState().clearSelection())
  await rimAtRest(page)
}

/**
 * A drawing of a person's own, made through the page's store: A to S to B, and inside S the shapes X to Y to Z in
 * a row, a quarter of their width apart. The diagram inside S is open, nothing is selected, everything is at rest.
 */
async function closeNeighbours(page: Page, query: string, mode: '2d' | '3d'): Promise<void> {
  expect(await openApp(page, `mode=${mode}&${query}`)).toEqual([])
  await page.evaluate(() => {
    const now = () => window.__arch3d.useDoc.getState()
    now().newDocument()
    const layerId = now().doc.layers[0].id
    const [a, s, b] = ['A', 'S', 'B'].map((label, i) => now().addNode({ layerId, x: (i - 1) * 300, z: 0, label }))
    now().addEdge({ source: a, target: s })
    now().addEdge({ source: s, target: b })
    window.__arch3d.useUI.getState().select({ nodeIds: [s], edgeIds: [] })
  })
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => !!window.__arch3d.useDoc.getState().doc.openDiagramId)
  await viewAtRest(page)
  await page.evaluate(() => {
    const now = () => window.__arch3d.useDoc.getState()
    const layerId = now().doc.layers[0].id
    const x = now().addNode({ layerId, x: 0, z: 0, label: 'X' })
    const apart = now().doc.nodes[x].size.width * 1.25
    const y = now().addNode({ layerId, x: apart, z: 0, label: 'Y' })
    const z = now().addNode({ layerId, x: 2 * apart, z: 0, label: 'Z' })
    now().addEdge({ source: x, target: y })
    now().addEdge({ source: y, target: z })
    window.__arch3d.useUI.getState().clearSelection()
    window.__arch3d.runCommand('view.fit')
  })
  await viewAtRest(page)
  await rimAtRest(page)
}

type Box = { x: number; y: number; width: number; height: number }

/**
 * What stands round the west side of a shape, on the page: the box round every shape of the open diagram (its
 * footprint at its base and at its top), how far the east side of the shape to its west is from that side at
 * one place along it (a share of the half depth, north of the middle below zero), and the two ends of the
 * arrowhead of a connector that ends on the middle of that side.
 */
const westOf = (page: Page, id: string, west: string, along: number): Promise<{ boxes: Box[]; room: number; head: Point[] }> =>
  page.evaluate(
    ([nodeId, westId, share]) => {
      const { bridge, useDoc } = window.__arch3d
      type Shape = { position: { x: number; z: number }; size: { width: number; depth: number; height: number } }
      const nodes = useDoc.getState().doc.nodes as Record<string, Shape>
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const on = (x: number, y: number, z: number) => {
        const v = camera.position.clone().set(x, y, z).project(camera)
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
      }
      const boxes = Object.values(nodes).map(({ position, size }) => {
        const corners = [-1, 1].flatMap((east) => [-1, 1].flatMap((south) => [0, size.height].map((y) => on(position.x + (east * size.width) / 2, y, position.z + (south * size.depth) / 2))))
        const [xs, ys] = [corners.map((corner) => corner.x), corners.map((corner) => corner.y)]
        return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
      })
      const [shape, other] = [nodes[nodeId as string], nodes[westId as string]]
      const side = shape.position.x - shape.size.width / 2
      const z = shape.position.z + ((share as number) * shape.size.depth) / 2
      const [from, to] = [on(side, 0, z), on(other.position.x + other.size.width / 2, 0, z)]
      return { boxes, room: Math.hypot(to.x - from.x, to.y - from.y), head: [on(side, 0, shape.position.z), on(side - 12, 0, shape.position.z)] }
    },
    [id, west, along] as const,
  )

/** True where two boxes of the page share a point. */
const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

/** The way in as the stage draws it now, and the places where a person takes it: on its line, and on the words of its name. */
async function wayIn(page: Page): Promise<{ key: string; at: string; hold: Point; name: Point }> {
  await rimAtRest(page)
  const way = (await ways(page)).find((one) => one.words === WAY_IN)!
  const { at, fromShape } = way.arrow!
  return { key: way.key, at, hold: onLine(fromShape, TAKEN_AT), name: { x: way.name.x + way.name.width * 0.6, y: way.name.y + way.name.height / 2 } }
}

/** The pointer takes the arrow where it is held and carries it to a place, a few moves on the way; it does not let go. */
async function carry(page: Page, from: Point, to: Point): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 4 })
}

/** The pairs of shapes of the open diagram that a connector joins from due west to east, by name: its tail stands on the middle of the first one's east side, its head on the middle of the second one's west side. */
const joinedFromTheWest = (page: Page): Promise<Array<[string, string]>> =>
  page.evaluate(() => {
    const { doc } = window.__arch3d.useDoc.getState()
    type Shape = { label: string; position: { x: number; z: number }; size: { width: number; depth: number } }
    const nodes = doc.nodes as Record<string, Shape>
    const edges = Object.values(doc.edges) as Array<{ source: { nodeId: string }; target: { nodeId: string } }>
    return edges
      .filter(({ source, target }) => {
        const [from, to] = [nodes[source.nodeId], nodes[target.nodeId]]
        return from && to && from.position.x < to.position.x - to.size.width / 2 && Math.abs(from.position.z - to.position.z) < 1
      })
      .map(({ source, target }): [string, string] => [nodes[source.nodeId].label.split('\n')[0], nodes[target.nodeId].label.split('\n')[0]])
  })

/** A place of the page on the top face of a shape: shares of its half width to the east and of its half depth to the south of its middle (0, 0: its middle; 0.6, -0.96: just inside its top side, east of the middle). */
const onTop = (page: Page, id: string, east: number, south: number): Promise<Point> =>
  page.evaluate(
    ([nodeId, along, down]) => {
      const { bridge, useDoc } = window.__arch3d
      const node = useDoc.getState().doc.nodes[nodeId as string] as { position: { x: number; z: number }; size: { width: number; depth: number; height: number } }
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const v = camera.position
        .clone()
        .set(node.position.x + ((along as number) * node.size.width) / 2, node.size.height, node.position.z + ((down as number) * node.size.depth) / 2)
        .project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    },
    [id, east, south] as const,
  )

/** The place half way along a line of the page. */
function halfWay(points: readonly Point[]): Point {
  const length = points.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - points[i].x, point.y - points[i].y), 0)
  return onLine(points, length / 2)
}

/** How far a place of the page is from a box of it: 0 inside. */
function awayFrom(box: { x: number; y: number; width: number; height: number }, at: Point): number {
  return Math.hypot(Math.max(box.x - at.x, 0, at.x - box.x - box.width), Math.max(box.y - at.y, 0, at.y - box.y - box.height))
}

/**
 * How strongly an arrow at rest is drawn: seen from above as a connector that is out of focus (`DIMMED_OPACITY` of
 * src/scene/edges/look.ts), in 3D a little stronger, so that it is found on its sheet (`GHOST_IN_3D` there).
 */
const FAINT = { '2d': 0.22, '3d': 0.4 } as const

/** The place on the shape inside that a way keeps in the document: its side and where along it; null while it keeps none. */
const placeBy = (page: Page, key: string): Promise<{ side: string; offset: number } | null> =>
  page.evaluate((way) => {
    const { doc } = window.__arch3d.useDoc.getState()
    const cut = way.lastIndexOf('.')
    const end = way.slice(cut + 1) as 'source' | 'target'
    const above = (doc.trail ?? []).at(-1)?.edges[way.slice(0, cut)] as Record<'source' | 'target', { insideAt?: { side: string; offset: number } }> | undefined
    return above?.[end].insideAt ?? null
  }, key)

for (const [name, app] of [
  ['AI factory', 'factory'],
  ['Basic', 'basic'],
] as const) {
  for (const mode of ['2d', '3d'] as const) {
    for (const part of ['line', 'name'] as const) {
      test(`${name}, ${mode}: the arrow taken by its ${part} and let go on the top of a shape whose west side holds a connector's head stays there; the bar says that it can be dragged and teaches the carry; Undo puts it back`, async ({ page }) => {
        await insideCi(page, `app=${app}&shell=full`, mode)
        const [[, busy]] = await joinedFromTheWest(page)
        const shape = await idOf(page, busy)
        const before = await written(page)
        const taken = await wayIn(page)
        expect(await placeBy(page, taken.key)).toBeNull()
        const takenAt = part === 'line' ? taken.hold : taken.name

        // The pointer rests on the arrow: the bar says that it can be dragged.
        await page.mouse.move(takenAt.x, takenAt.y)
        await expect(page.locator('.chrome-status__hint')).toHaveText('Drag the arrow onto a shape, or along its edge, to put it there.')

        // Carried to the top of the shape, well to the east of its middle: the arrow itself stands there already, and the bar says how an end is placed.
        const top = await onTop(page, shape, 0.6, -0.96)
        await carry(page, takenAt, top)
        await expect.poll(() => endsInHand(page)).toBe(1)
        await expect(page.locator('.chrome-status__hint')).toContainText("Drag along a shape's edge to choose where the end attaches")
        expect((await wayIn(page)).at).toBe(busy)
        expect(await written(page)).toBe(before)
        await page.mouse.up()

        // Let go: the connector goes in at that shape, and its end keeps the place: the top side, east of the middle.
        await expect.poll(() => saidBy(page, taken.key)).toEqual({ said: shape, open: INSIDE_CI })
        const kept = await placeBy(page, taken.key)
        expect(kept?.side).toBe('n')
        expect(kept!.offset).toBeGreaterThan(0.3)
        expect(kept!.offset).toBeLessThan(0.9)
        // The page's own drawing: the arrow meets the shape where it was let go, not on the side its connector's head is on.
        await rimAtRest(page)
        const drawn = (await ways(page)).find((way) => way.key === taken.key)!.arrow!
        expect(drawn.at).toBe(busy)
        const middle = await shapeOnPage(page, shape)
        if (mode === '2d') {
          expect(Math.abs(drawn.fromShape[0].x - top.x)).toBeLessThan(10)
          expect(drawn.fromShape[0].y).toBeLessThan(middle.y)
        }
        expect(drawn.fromShape[0].x).toBeGreaterThan(middle.x)

        // One step of Undo: nothing is said, no place is kept, and the arrow stands where it stood.
        await page.keyboard.press('ControlOrMeta+z')
        await expect.poll(() => written(page)).toBe(before)
        expect([(await wayIn(page)).at, await placeBy(page, taken.key)]).toEqual([taken.at, null])
      })
    }

    test(`${name}, ${mode}: carried onto two shapes that a connector joins, each arrow is faint from end to end, stands where no connector is, and has its name at its tail; pointing at it says it can be dragged`, async ({ page }) => {
      await insideCi(page, `app=${app}&shell=full`, mode)
      const [[feeder, fed]] = await joinedFromTheWest(page)
      const [from, to] = [await idOf(page, feeder), await idOf(page, fed)]
      const first = await ways(page)
      const comesIn = first.find((way) => way.words === WAY_IN)!
      const goesOut = first.find((way) => way.key.endsWith('.source'))!

      // A person's two drags, each let go on the middle of a shape: what comes in onto the shape the connector feeds, what goes out onto the shape it starts from.
      await carry(page, onLine(comesIn.arrow!.fromShape, TAKEN_AT), await onTop(page, to, 0, 0))
      await page.mouse.up()
      await expect.poll(() => saidBy(page, comesIn.key)).toEqual({ said: to, open: INSIDE_CI })
      await rimAtRest(page)
      const out = (await ways(page)).find((way) => way.key === goesOut.key)!
      await carry(page, halfWay(out.arrow!.fromShape), await onTop(page, from, 0, 0))
      await page.mouse.up()
      await expect.poll(() => saidBy(page, goesOut.key)).toEqual({ said: from, open: INSIDE_CI })
      expect([await placeBy(page, comesIn.key), await placeBy(page, goesOut.key)]).toEqual([null, null])
      const away = await emptyPlace(page)
      await page.mouse.move(away.x, away.y)
      await rimAtRest(page)

      const now = await ways(page)
      for (const [key, at, id] of [
        [comesIn.key, fed, to],
        [goesOut.key, feeder, from],
      ] as const) {
        const way = now.find((one) => one.key === key)!
        const arrow = way.arrow!
        expect(arrow.at).toBe(at)
        // A ghost along its whole length: its line and its head are drawn as a connector that is out of focus, never as one of this diagram.
        expect(arrow.strengths.length).toBeGreaterThan(1)
        expect(Math.max(...arrow.strengths)).toBe(FAINT[mode])
        // Its name goes with it: the plate stands at the line's faded end (a step or two further where another name is in its way).
        const tail = arrow.fromShape.at(-1)!
        expect(awayFrom(way.name, tail)).toBeLessThan(56)
        if (mode === '2d') {
          // It runs straight up out of the top, a side the connector between the two shapes is not on: nothing of it lies along that connector, and its name stands above its tail.
          const middle = await shapeOnPage(page, id)
          for (const point of arrow.fromShape) expect(Math.abs(point.x - middle.x)).toBeLessThan(8)
          expect(tail.y).toBeLessThan(arrow.fromShape[0].y)
          expect(way.name.y + way.name.height).toBeLessThanOrEqual(tail.y + 1)
        }
      }

      // Pointed at, the arrow says that it can be dragged, and is drawn at full strength while the pointer has it.
      const pointed = now.find((one) => one.key === comesIn.key)!
      const hold = onLine(pointed.arrow!.fromShape, TAKEN_AT)
      await page.mouse.move(hold.x, hold.y)
      await expect(page.locator('canvas').first()).toHaveAttribute('title', /Drag the arrow onto a shape, or along its edge, to put it there\.$/)
      await expect.poll(async () => Math.max(...(await ways(page)).find((one) => one.key === comesIn.key)!.arrow!.strengths)).toBe(1)
    })
  }
}

for (const [name, app] of [
  ['AI factory', 'factory'],
  ['Basic', 'basic'],
] as const) {
  for (const mode of ['2d', '3d'] as const) {
    test(`${name}, ${mode}: put on a side that faces a close neighbour, the arrow ends before the neighbour, and its name lies on no shape and on no connector's head`, async ({ page }) => {
      await closeNeighbours(page, `app=${app}&shell=full`, mode)
      const [x, y] = [await idOf(page, 'X'), await idOf(page, 'Y')]
      const comesIn = (await ways(page)).find((way) => way.key.endsWith('.target'))!

      // A person's drag onto the west side of Y, which faces X a quarter of a shape away, above the head of the connector from X.
      await carry(page, halfWay(comesIn.arrow!.fromShape), await onTop(page, y, -0.98, -0.6))
      await page.mouse.up()
      await expect.poll(async () => (await placeBy(page, comesIn.key))?.side).toBe('w')
      const kept = (await placeBy(page, comesIn.key))!
      const away = await emptyPlace(page)
      await page.mouse.move(away.x, away.y)
      await rimAtRest(page)

      const way = (await ways(page)).find((one) => one.key === comesIn.key)!
      const drawn = way.arrow!.fromShape
      const { boxes, room, head } = await westOf(page, y, x, kept.offset)
      expect(way.arrow!.at).toBe('Y')
      // The arrow is no longer than the room it has: what is drawn of it ends before X, and it still shows its head and a stretch of line.
      const length = drawn.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - drawn[i].x, point.y - drawn[i].y), 0)
      expect(length).toBeLessThan(room - 2)
      expect(length).toBeGreaterThan(room / 3)
      expect(way.arrow!.heads).toBe(1)
      // Its name lies on no shape, and not on the head of the connector that ends on that side.
      for (const box of boxes) expect(meet(way.name, box)).toBe(false)
      for (const point of head) expect(meet(way.name, { x: point.x, y: point.y, width: 0, height: 0 })).toBe(false)
    })
  }
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  for (const [name, app] of [
    ['AI factory', 'factory'],
    ['Basic', 'basic'],
  ] as const) {
    test(`${name}, ${ui}: each connector from outside is one fading arrow with one head, and the rim draws no arrow of its own beside its plate`, async ({ page }) => {
      await insideCi(page, `app=${app}&shell=${shell}`)
      const seen = await ways(page)
      expect(seen.map((way) => [way.words, way.rim, way.arrow && [way.arrow.lines, way.arrow.heads, way.arrow.at]])).toEqual([
        ['from Source control', { lines: 0, heads: 0 }, [1, 1, 'PR event']],
        ['to Coding agent · failed', { lines: 0, heads: 0 }, [1, 1, 'Failed build']],
        ['to Unit tests', { lines: 0, heads: 0 }, [1, 1, 'Ready for review']],
      ])
    })

    test(`${name}, ${ui}: the arrow of a way in is dragged onto another shape and the connector goes in there; Undo puts it back; let go over nothing, or Esc, and nothing changes`, async ({ page }) => {
      await insideCi(page, `app=${app}&shell=${shell}`)
      const lint = await idOf(page, 'Lint')
      const before = await written(page)
      const taken = await wayIn(page)
      expect([taken.at, await saidBy(page, taken.key)]).toEqual(['PR event', { said: null, open: INSIDE_CI }])

      // Pointed at, the arrow shows that it can be taken: the pointer is the hand, and its end at "PR event" wears a connector's end's dot.
      expect(await endsOffered(page)).toBe(0)
      await page.mouse.move(taken.hold.x, taken.hold.y)
      await expect(page.locator('canvas').first()).toHaveCSS('cursor', 'grab')
      await expect.poll(() => endsOffered(page)).toBe(1)

      // Carried onto "Lint": the handle of a connector's end goes with the pointer, and nothing is written yet.
      await carry(page, taken.hold, await shapeOnPage(page, lint))
      await expect.poll(() => endsInHand(page)).toBe(1)
      expect([await endsOffered(page), await written(page)]).toEqual([0, before])
      await page.mouse.up()
      await expect.poll(() => saidBy(page, taken.key)).toEqual({ said: lint, open: INSIDE_CI })
      expect(await endsInHand(page)).toBe(0)
      expect((await wayIn(page)).at).toBe('Lint')

      // One step of Undo: nothing is said again, and the arrow stands where it stood.
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => written(page)).toBe(before)
      const again = await wayIn(page)
      expect(again.at).toBe('PR event')

      // Let go over nothing.
      await carry(page, again.hold, await emptyPlace(page))
      await expect.poll(() => endsInHand(page)).toBe(1)
      await page.mouse.up()
      await expect.poll(() => endsInHand(page)).toBe(0)
      expect(await written(page)).toBe(before)

      // Esc while it is carried over a shape that would take it.
      await carry(page, (await wayIn(page)).hold, await shapeOnPage(page, lint))
      await expect.poll(() => endsInHand(page)).toBe(1)
      await page.keyboard.press('Escape')
      await expect.poll(() => endsInHand(page)).toBe(0)
      await page.mouse.up()
      expect([await written(page), await saidBy(page, taken.key)]).toEqual([before, { said: null, open: INSIDE_CI }])
    })
  }
}

/**
 * An arrow ends at a side of its shape, just where that side's connection dot stands once the pointer has been on
 * the shape. On its own line and head the arrow is what a person takes hold of: it lights, the bar says that it
 * can be dragged, no connection dot is drawn there, and a press carries the arrow and pulls no connector out of
 * the shape. This far west of the side, in pixels: on the arrowhead, within the reach of the side's dot.
 */
const ON_THE_HEAD = 9

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  for (const [name, app] of [
    ['AI factory', 'factory'],
    ['Basic', 'basic'],
  ] as const) {
    test(`${name}, ${ui}: the pointer comes across a shape onto the head of its arrow: the arrow lights, the bar says that it can be dragged, no connection dot is drawn, and a press there carries the arrow`, async ({ page }) => {
      await closeNeighbours(page, `app=${app}&shell=${shell}`, '2d')
      const x = await idOf(page, 'X')
      const before = await written(page)
      const comesIn = (await ways(page)).find((way) => way.key.endsWith('.target'))!
      expect([comesIn.arrow!.at, comesIn.arrow!.strengths]).toEqual(['X', [FAINT['2d'], FAINT['2d']]])
      const side = await onTop(page, x, -1, 0)
      const onHead = { x: side.x - ON_THE_HEAD, y: comesIn.arrow!.fromShape[0].y }

      // The pointer rests on the shape: its connection dots stand round it, one of them on the arrow.
      const middle = await shapeOnPage(page, x)
      await page.mouse.move(middle.x, middle.y)
      await expect.poll(() => shapeDots(page)).toBeGreaterThan(0)

      // It leaves the shape by that side, along the arrow: the arrow has the pointer, and says so.
      await page.mouse.move(onHead.x, onHead.y, { steps: 6 })
      await expect(page.locator('canvas').first()).toHaveCSS('cursor', 'grab')
      await expect(page.locator('.chrome-status__hint')).toHaveText('Drag the arrow onto a shape, or along its edge, to put it there.')
      await expect.poll(async () => (await ways(page)).find((way) => way.key === comesIn.key)!.arrow!.strengths).toEqual([1, 1])
      await expect.poll(() => shapeDots(page)).toBe(0)

      // A press there carries the arrow; Esc leaves everything as it was.
      await page.mouse.down()
      await page.mouse.move(onHead.x - 30, onHead.y - 60, { steps: 4 })
      await expect.poll(() => endsInHand(page)).toBe(1)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      expect(await written(page)).toBe(before)

      // On the shape again, its dots are offered as ever.
      await page.mouse.move(middle.x, middle.y, { steps: 4 })
      await expect.poll(() => shapeDots(page)).toBeGreaterThan(0)
    })
  }
}

/**
 * How far an arrow's line stands out from what it is drawn on, on the page as it is seen: at each whole pixel of a
 * stretch along the line, the brightest of the pixels across it (two to either side) less the darker of the two
 * pixels eight to either side; the mean of those, of 255.
 */
async function standsOut(page: Page, points: readonly Point[], from: number, to: number): Promise<number> {
  const picture = (await page.screenshot()).toString('base64')
  const places = Array.from({ length: to - from + 1 }, (_, i) => [-8, -2, -1, 0, 1, 2, 8].map((off) => onLine(points, from + i, off)))
  return page.evaluate(
    async ([png, at]) => {
      const image = new Image()
      image.src = `data:image/png;base64,${png}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, image.width, image.height)
      const grey = (place: { x: number; y: number }): number => {
        const i = 4 * (Math.round(place.y) * image.width + Math.round(place.x))
        return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      }
      const out = at.map((across) => {
        const seen = across.map(grey)
        return Math.max(...seen.slice(1, -1)) - Math.min(seen[0], seen[seen.length - 1])
      })
      return out.reduce((sum, one) => sum + one, 0) / out.length
    },
    [picture, places] as const,
  )
}

for (const [name, app] of [
  ['AI factory', 'factory'],
  ['Basic', 'basic'],
] as const) {
  test(`${name}, 3d: an arrow nobody placed stands on a side of its shape that faces the camera: its first stretch is seen in front of the shapes as plainly as the other arrow's, and its name stands at its tail`, async ({ page }) => {
    await closeNeighbours(page, `app=${app}&shell=full`, '3d')
    const away = await emptyPlace(page)
    await page.mouse.move(away.x, away.y)
    await rimAtRest(page)
    const now = await ways(page)
    const comesIn = now.find((way) => way.key.endsWith('.target'))!
    const goesOut = now.find((way) => way.key.endsWith('.source'))!
    // The view opens from the south-east. The side of X toward the rim, its west, faces away from the camera and its
    // east holds a connector: the arrow stands on its south. Z's east faces the camera: its arrow stays toward the rim.
    expect([comesIn.arrow!.at, comesIn.arrow!.side, goesOut.arrow!.at, goesOut.arrow!.side]).toEqual(['X', 's', 'Z', 'e'])
    // Its name goes with it: the plate stands at the line's faded end.
    expect(awayFrom(comesIn.name, comesIn.arrow!.fromShape.at(-1)!)).toBeLessThan(56)
    // The page's own pixels, past the foot of the shape's side: the line stands out from the board, more than half as much as the other arrow's.
    const [mine, other] = [await standsOut(page, comesIn.arrow!.fromShape, 12, 24), await standsOut(page, goesOut.arrow!.fromShape, 12, 24)]
    expect(other).toBeGreaterThan(30)
    expect(mine).toBeGreaterThan(0.6 * other)
  })
}

test('AI factory, 3d: an arrow keeps its side while a hand turns the view, and changes sides once, when the view has come to rest past the quarter', async ({ page }) => {
  await closeNeighbours(page, 'app=factory&shell=full', '3d')
  const side = async () => (await ways(page)).find((way) => way.key.endsWith('.target'))!.arrow!.side
  /** Where round the drawing the camera stands, as an angle. */
  const stands = () =>
    page.evaluate(() => {
      const { position, target } = window.__arch3d.bridge.camera!.getPose()
      return Math.atan2(position[0] - target[0], position[2] - target[2])
    })
  expect(await side()).toBe('s')
  const from = await stands()
  const turned = async () => {
    const now = await stands()
    return Math.abs(Math.atan2(Math.sin(now - from), Math.cos(now - from)))
  }
  // A right drag on an empty place turns the view: on, a little at a time, until it has turned a quarter and a half.
  const at = await emptyPlace(page)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down({ button: 'right' })
  for (let x = at.x + 6; (await turned()) < (3 * Math.PI) / 4 && x < at.x + 500; x += 6) await page.mouse.move(x, at.y)
  expect(await turned()).toBeGreaterThanOrEqual((3 * Math.PI) / 4)
  // The view stands, the button still held: the arrow has not moved.
  await viewAtRest(page)
  expect(await side()).toBe('s')
  // Let go: the arrow comes to a side that faces the camera now, and stays there.
  await page.mouse.up({ button: 'right' })
  await expect.poll(side).not.toBe('s')
  const after = await side()
  await rimAtRest(page)
  expect(await side()).toBe(after)
})

test('AI factory, 3d: an arrow a person put on a side that faces away from the camera stays there', async ({ page }) => {
  await closeNeighbours(page, 'app=factory&shell=full', '2d')
  const y = await idOf(page, 'Y')
  const comesIn = (await ways(page)).find((way) => way.key.endsWith('.target'))!
  // A person's drag, seen from above, onto the west side of Y.
  await carry(page, halfWay(comesIn.arrow!.fromShape), await onTop(page, y, -0.98, -0.6))
  await page.mouse.up()
  await expect.poll(async () => (await placeBy(page, comesIn.key))?.side).toBe('w')
  // In 3D that side faces away from the camera: the arrow stands where it was put.
  await page.evaluate(() => window.__arch3d.runCommand('view.3d'))
  await viewAtRest(page)
  await rimAtRest(page)
  const arrow = (await ways(page)).find((way) => way.key === comesIn.key)!.arrow!
  expect([arrow.at, arrow.side]).toEqual(['Y', 'w'])
})
