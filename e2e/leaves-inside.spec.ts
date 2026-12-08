import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Lines that leave a diagram inside a shape fade into ghost lines, in the way that lines to layers which are
 * not shown do.
 *
 * Inside a shape, in Basic and in AI factory, each connector of the diagram above that comes through that shape
 * leaves a shape of the inside as the connector it is and fades to nothing toward its plate at the rim, as a
 * connector into a layer that is not shown does. That line is the connector's one arrow: the plate is its name, and
 * the rim draws no arrow and no line of its own beside it. Pointing at the fading line says where a press goes, and
 * a press without travel leaves the diagram for the shape outside, as a press on the plate's name does; "Go back" returns.
 * Here a person meets it with a real pointer and real keys in the example "AI software factory", in a window of
 * 1280 x 720 unless a case says another.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** How the scene names the group of a connector that leaves the open diagram: `edge:` and the stand-in's id (`leavingId`, src/scene/edges/leavesInside.ts), which ends with its rim arrow's key. */
const LEAVING = 'edge:\u0000leaves:'

/** The shape inside each way of the example is drawn from: the one the app chooses. */
const SHAPE_OF: Record<string, string> = {
  'from Source control': 'PR event',
  'to Coding agent · failed': 'Failed build',
  'to Unit tests': 'Ready for review',
  'from CI pipeline · failed': 'Trigger',
  'from Unit tests · failed': 'Trigger',
  'from Evals · failed': 'Trigger',
  'from Planning': 'Trigger',
  'to Developer · gave up': 'Artifact',
  'to RAG DB': 'Artifact',
  'to Pull request': 'Artifact',
}

interface Point {
  x: number
  y: number
}

/** A connector that leaves the open diagram, as the stage draws it. Places are pixels of the page; lengths are the diagram's units. */
interface Fading {
  /** Its rim arrow's key: the connector above and which of its ends is at the opened shape. */
  key: string
  /** Its plate's words: the name of its way (its key where no plate is drawn). */
  words: string
  /** It comes in (its head stands at its shape) or goes out (its head flies at its faded end). */
  way: 'in' | 'out'
  /** Its drawn line's end at its shape, and its faded end. */
  near: Point
  far: Point
  /** The middle of what is drawn of it. */
  middle: Point
  /** What is drawn of it on the page, from where it meets its shape to its faded end. */
  fromShape: Point[]
  /** The middle of the shape it is drawn from, at the height the line meets it: a place where the pointer is on that shape. */
  onShape: Point
  /** How far its near end lies from the box of the shape it leaves. */
  offShape: number
  /** How far its one head stands from its shape's end and from its faded end. */
  headOffNear: number | null
  headOffFar: number | null
  heads: number
}

/** What the stage draws of the ways in and out: the fading connectors, how many lines the rim draws of its own for each, and the plates' words. */
interface Ways {
  fading: Fading[]
  /** For each rim arrow that is drawn, by its plate's words: the lines the rim draws of its own for it (none where the connector itself is drawn). */
  rimLines: Record<string, number>
  plates: string[]
}

const ways = (page: Page): Promise<Ways> =>
  page.evaluate(
    ([prefix, shapeOf]) => {
      const { bridge, useDoc } = window.__arch3d
      const { doc } = useDoc.getState()
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      type World = { x: number; y: number; z: number }
      const onPage = (at: World) => {
        const v = camera.position.clone().set(at.x, at.y, at.z).project(camera)
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
      }
      // oxlint-disable-next-line typescript/no-explicit-any
      const seen = (o: any): boolean => o.visible && (o.parent === null || seen(o.parent))
      /** The two ends of a drawn line, the point half way along it, and every point of it in the order it is drawn, in the world. */
      // oxlint-disable-next-line typescript/no-explicit-any
      const endsOf = (part: any): [World, World, World, World[]] | null => {
        const { instanceStart: a, instanceEnd: b } = part.geometry.attributes
        if (a.count === 0) return null
        part.updateWorldMatrix(true, false)
        const at = (from: typeof a, i: number) => camera.position.clone().set(from.getX(i), from.getY(i), from.getZ(i)).applyMatrix4(part.matrixWorld)
        // What is drawn of the buffer: a line that grew shorter keeps the room of the longer one.
        const drawn = Math.min(a.count, Number.isFinite(part.geometry.instanceCount) ? part.geometry.instanceCount : a.count)
        if (drawn === 0) return null
        const pieces = Array.from({ length: drawn }, (_, i) => [at(a, i), at(b, i)] as const)
        let left = pieces.reduce((sum, [from, to]) => sum + from.distanceTo(to), 0) / 2
        let half = pieces[0][0]
        for (const [from, to] of pieces) {
          const long = from.distanceTo(to)
          if (left <= long) {
            half = from.clone().lerp(to, long > 0 ? left / long : 0)
            break
          }
          left -= long
        }
        return [pieces[0][0], pieces[pieces.length - 1][1], half, [pieces[0][0], ...pieces.map(([, to]) => to)]]
      }
      const flatApart = (a: World, b: World) => Math.hypot(a.x - b.x, a.z - b.z)

      const words = new Map<string, string>()
      const plates: string[] = []
      const rimLines: Record<string, number> = {}
      // oxlint-disable-next-line typescript/no-explicit-any
      const scene = bridge.root!.scene as any
      // oxlint-disable-next-line typescript/no-explicit-any
      scene.traverse((o: any) => {
        if (o.name.startsWith('inside-rim-plate:') && seen(o)) {
          words.set(o.name.slice(17), o.userData.words)
          plates.push(o.userData.words)
        }
      })
      // oxlint-disable-next-line typescript/no-explicit-any
      scene.traverse((o: any) => {
        if (!o.name.startsWith('inside-rim-arrow:') || !seen(o)) return
        const key = o.name.slice(17)
        // oxlint-disable-next-line typescript/no-explicit-any
        const lines = o.children.filter((child: any) => child.isLine2 || child.isLineSegments2)
        rimLines[words.get(key) ?? key] = lines.length
      })

      const fading: Fading[] = []
      // oxlint-disable-next-line typescript/no-explicit-any
      scene.traverse((group: any) => {
        if (!group.name.startsWith(prefix) || !seen(group)) return
        const key = group.name.slice(prefix.length)
        const drawn: Array<[World, World, World, World[]]> = []
        const heads: World[] = []
        // oxlint-disable-next-line typescript/no-explicit-any
        group.traverse((part: any) => {
          if (part === group || !part.visible) return
          if (part.isLineSegments2) {
            const ends = part.name === '' && 'EDGE_RAMP' in part.material.defines ? endsOf(part) : null
            if (ends) drawn.push(ends)
          } else if (part.isMesh) heads.push(part.getWorldPosition(camera.position.clone()))
        })
        const [ends] = drawn
        if (!ends) return
        const way = key.endsWith('.target') ? 'in' : 'out'
        // A line is drawn from its source's side: one that comes in from its faded end to its shape.
        const [near, far] = way === 'in' ? [ends[1], ends[0]] : [ends[0], ends[1]]
        const name = shapeOf[words.get(key) ?? '']
        const shape = (Object.values(doc.nodes) as Array<{ label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>).find((node) => node.label.split('\n').join(' ') === name)
        const offShape = shape ? Math.hypot(Math.max(0, Math.abs(near.x - shape.position.x) - shape.size.width / 2), Math.max(0, Math.abs(near.z - shape.position.z) - shape.size.depth / 2)) : Infinity
        fading.push({
          key,
          words: words.get(key) ?? key,
          way,
          near: onPage(near),
          far: onPage(far),
          middle: onPage(ends[2]),
          // From the shape: a way in has its head's tip at the shape's side, a way out begins there.
          onShape: shape ? onPage({ x: shape.position.x, y: near.y, z: shape.position.z }) : { x: NaN, y: NaN },
          fromShape: way === 'in' ? [...(heads[0] ? [onPage(heads[0])] : []), ...ends[3].toReversed().map(onPage)] : ends[3].map(onPage),
          offShape,
          headOffNear: heads[0] ? flatApart(heads[0], near) : null,
          headOffFar: heads[0] ? flatApart(heads[0], far) : null,
          heads: heads.length,
        })
      })
      return { fading, rimLines, plates }
    },
    [LEAVING, SHAPE_OF] as const,
  )

const fadingOf = async (page: Page, words: string): Promise<Fading> => {
  const line = (await ways(page)).fading.find((one) => one.words === words)
  if (!line) throw new Error(`No connector fades toward the plate “${words}”.`)
  return line
}

/** The point so many pixels along a fading line from where it meets its shape. */
function along({ fromShape }: Fading, far: number): Point {
  let left = far
  for (let i = 1; i < fromShape.length; i++) {
    const step = Math.hypot(fromShape[i].x - fromShape[i - 1].x, fromShape[i].y - fromShape[i - 1].y)
    if (step >= left && step > 0) return { x: fromShape[i - 1].x + ((fromShape[i].x - fromShape[i - 1].x) * left) / step, y: fromShape[i - 1].y + ((fromShape[i].y - fromShape[i - 1].y) * left) / step }
    left -= step
  }
  return fromShape[fromShape.length - 1]
}

/** The id of a shape of the open diagram, by the first line of its name. */
const idOf = (page: Page, name: string): Promise<string> =>
  page.evaluate((label) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n')[0] === label)!.id, name)

/** Which diagram inside is open (null at the top one), and the names of the shapes that are selected. */
const stands = (page: Page): Promise<{ open: string | null; selected: string[] }> =>
  page.evaluate(() => {
    const { doc } = window.__arch3d.useDoc.getState()
    return { open: doc.openDiagramId ?? null, selected: window.__arch3d.useUI.getState().selection.nodeIds.map((id: string) => doc.nodes[id]?.label.split('\n')[0] ?? id) }
  })

/** The drawing as text, whichever diagram is open, and how many steps Undo has. */
const written = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { doc, past } = window.__arch3d.useDoc.getState()
    interface Content {
      nodes: unknown
      edges: unknown
    }
    const part = (content: Content) => ({ nodes: content.nodes, edges: content.edges })
    const by: Record<string, unknown> = {}
    for (const [id, diagram] of Object.entries((doc.diagrams ?? {}) as Record<string, Content>)) by[id] = part(diagram)
    for (const frame of doc.trail ?? []) by[frame.diagramId ?? 'top'] = part(frame)
    by[doc.openDiagramId ?? 'top'] = part(doc)
    return JSON.stringify([past.length, Object.keys(by).sort().map((id) => [id, by[id]])])
  })

/** Where the camera stands and what it looks at, as numbers. */
const poseOf = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const pose = window.__arch3d.bridge.camera!.getPose()
    return [...pose.position, ...pose.target, pose.zoom]
  })

type WithPlaces = Window & { __leavesPlaces?: () => string }

/**
 * Lays, on every page loaded from now on, the reader of what the stage holds still at rest: every plate's box and
 * every fading line's two ends, as one line of text. It is read in the page in every frame, so it lives there.
 */
async function layPlaces(page: Page): Promise<void> {
  await page.addInitScript((prefix) => {
    ;(window as WithPlaces).__leavesPlaces = () => {
      const found: string[] = []
      const root = window.__arch3d.bridge.root!
      // oxlint-disable-next-line typescript/no-explicit-any
      const seen = (o: any): boolean => o.visible && (o.parent === null || seen(o.parent))
      // oxlint-disable-next-line typescript/no-explicit-any
      root.scene.traverse((o: any) => {
        if (o.name.startsWith('inside-rim-plate:') && seen(o)) found.push(`${o.name} ${JSON.stringify(o.userData.box)}`)
        if (!o.name.startsWith(prefix) || !seen(o)) return
        // oxlint-disable-next-line typescript/no-explicit-any
        o.traverse((part: any) => {
          if (!part.isLineSegments2 || part.name !== '' || !part.visible) return
          const { instanceStart: a, instanceEnd: b } = part.geometry.attributes
          const drawn = Math.min(a.count, Number.isFinite(part.geometry.instanceCount) ? part.geometry.instanceCount : a.count)
          if (drawn === 0) return
          part.updateWorldMatrix(true, false)
          const at = (from: typeof a, i: number) => root.camera.position.clone().set(from.getX(i), from.getY(i), from.getZ(i)).applyMatrix4(part.matrixWorld).project(root.camera)
          const first = at(a, 0)
          const last = at(b, drawn - 1)
          found.push(`${o.name} ${[first.x, first.y, last.x, last.y].map((n) => n.toFixed(5)).join(',')}`)
        })
      })
      return found.join('|')
    }
  }, LEAVING)
}

/** The view at rest, then every plate and every fading line where it stood for thirty frames in a row: the stage's room stands each plate anew in every frame. */
async function allAtRest(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const read = (window as WithPlaces).__leavesPlaces!
        let was = read()
        let stood = 0
        const look = () => {
          const now = read()
          stood = now === was ? stood + 1 : 0
          was = now
          if (stood >= 30) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )
}

/** One press of the pointer where it stands, with no travel. */
async function pressAt(page: Page, at: Point): Promise<void> {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.up()
}

/** The example with the diagram inside one of its shapes open, nothing selected, everything at rest. */
async function insideOf(page: Page, shape: string, mode: '2d' | '3d'): Promise<void> {
  await layPlaces(page)
  expect(await openApp(page, `sample=ai-software-factory&mode=${mode}`)).toEqual([])
  const outside = await idOf(page, shape)
  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), outside)
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => !!window.__arch3d.useDoc.getState().doc.openDiagramId)
  await viewAtRest(page)
  await page.evaluate(() => window.__arch3d.useUI.getState().clearSelection())
  await allAtRest(page)
}

const insideCi = (page: Page, mode: '2d' | '3d' = '2d'): Promise<void> => insideOf(page, 'CI pipeline', mode)

/** The person stands at a shape of the top diagram, selected alone. */
async function standsOutsideAt(page: Page, name: string): Promise<void> {
  await expect.poll(() => stands(page)).toEqual({ open: null, selected: [name] })
  await viewAtRest(page)
}

/** One "Go back": inside "CI pipeline" again (or the diagram named), one shape of it selected alone. */
async function goesBackInsideTo(page: Page, name: string, inside = 'g_inside_ci'): Promise<void> {
  await page.keyboard.press('ControlOrMeta+BracketLeft')
  await expect.poll(() => stands(page)).toEqual({ open: inside, selected: [name] })
  await viewAtRest(page)
}

/** The least a head is long and the furthest a way in's drawn line begins from its shape, in the diagram's units: its arrowhead lies between. */
const HEAD_ROOM = 16
/** How far past a line's faded end the bare stage is pressed, in pixels: more than the line's reach. */
const PAST_FADED = 14

/** How far under its shape a way begins that stands on the shape's south side, where the shape's name is written, in the diagram's units: the name and the arrowhead lie between. */
const NAME_ROOM = 48

/**
 * Each line begins at its shape and has one head, and the rim draws no line of its own for it. `underName`: the
 * ways that stand on the south side of their shape, under its name: in the 3D view the one way the app sends to
 * a shape, on a side of it that faces away from the camera, comes to a side that faces it.
 */
function holdsOneTelling({ fading, rimLines }: Ways, underName: readonly string[] = []): void {
  for (const line of fading) {
    expect(line.offShape, `“${line.words}” begins at ${SHAPE_OF[line.words]}`).toBeLessThanOrEqual(underName.includes(line.words) ? NAME_ROOM : HEAD_ROOM)
    expect(line.heads, `“${line.words}” has one head`).toBe(1)
    expect(rimLines[line.words], `the rim draws no line of its own for “${line.words}”`).toBe(0)
  }
}

for (const mode of ['2d', '3d'] as const) {
  test(`inside “CI pipeline”, ${mode === '2d' ? 'flat' : 'in 3D'}: each of the three ways leaves its shape as one fading line with one head toward its plate, and the rim draws no arrow of its own`, async ({ page }) => {
    await insideCi(page, mode)
    const seen = await ways(page)
    expect(seen.plates.toSorted()).toEqual(['from Source control', 'to Coding agent · failed', 'to Unit tests'])
    expect(seen.fading.map((line) => line.words).toSorted()).toEqual(seen.plates.toSorted())
    // In 3D the west side of “PR event”, toward the rim, faces away from the camera: the way in stands on its south side.
    holdsOneTelling(seen, mode === '3d' ? ['from Source control'] : [])
  })
}

test('inside “Coding agent” at 1440 x 820 in 3D: seven ways, seven fading lines, four at “Trigger” and three at “Artifact”', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await insideOf(page, 'Coding agent', '3d')
  const seen = await ways(page)
  expect(seen.plates).toHaveLength(7)
  expect(seen.fading.map((line) => line.words).toSorted()).toEqual(seen.plates.toSorted())
  expect(seen.fading.filter((line) => SHAPE_OF[line.words] === 'Trigger')).toHaveLength(4)
  expect(seen.fading.filter((line) => SHAPE_OF[line.words] === 'Artifact')).toHaveLength(3)
  holdsOneTelling(seen)
})

test('pointing at the fading line of “PR event” says where a press goes, and that the app chose the shape', async ({ page }) => {
  await insideCi(page)
  const line = await fadingOf(page, 'from Source control')
  await page.mouse.move(line.middle.x, line.middle.y)
  const canvas = page.locator('canvas').first()
  await expect(canvas).toHaveAttribute('title', 'Go to Source control, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.')
  // The hand: the arrow is taken hold of to carry its end, and pressed it is the link.
  await expect(canvas).toHaveCSS('cursor', 'grab')
})

test('a press on the fading line leaves the diagram for the shape outside, nothing is written, and one “Go back” returns to “PR event” in the view that was left', async ({ page }) => {
  await insideCi(page)
  const before = await written(page)
  const left = await poseOf(page)
  await pressAt(page, (await fadingOf(page, 'from Source control')).middle)
  await standsOutsideAt(page, 'Source control')
  expect(await written(page)).toBe(before)
  await goesBackInsideTo(page, 'PR event')
  expect(await written(page)).toBe(before)
  const back = await poseOf(page)
  back.forEach((n, i) => expect(n, `the camera's pose, number ${i}`).toBeCloseTo(left[i], 4))
})

for (const apart of [150, 300]) {
  test(`two presses on the fading line ${apart} ms apart: the second reaches nothing, and one “Go back” returns inside`, async ({ page }) => {
    await insideCi(page)
    const before = await written(page)
    const { middle } = await fadingOf(page, 'from Source control')
    await pressAt(page, middle)
    await page.waitForTimeout(apart)
    await pressAt(page, middle)
    await standsOutsideAt(page, 'Source control')
    expect(await written(page)).toBe(before)
    await goesBackInsideTo(page, 'PR event')
  })
}

for (const [words, outside] of [
  ['from CI pipeline · failed', 'CI pipeline'],
  ['from Unit tests · failed', 'Unit tests'],
  ['from Evals · failed', 'Evals'],
] as const) {
  test(`flat at 1440 x 820, of the three lines that arrive at “Trigger” side by side, a press twelve pixels along “${words}” leaves for ${outside}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 820 })
    await insideOf(page, 'Coding agent', '2d')
    const twelveAlong = along(await fadingOf(page, words), 12)
    await page.mouse.move(twelveAlong.x, twelveAlong.y)
    await expect(page.locator('canvas').first()).toHaveAttribute('title', `Go to ${outside}, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.`)
    await pressAt(page, twelveAlong)
    await standsOutsideAt(page, outside)
  })

  /**
   * WHERE LINES THAT LEAVE RUN TOGETHER THE NEAREST ANSWERS. In 3D at this size each of
   * the three lines is its own for some twelve pixels from "Trigger", then all three run down one stretch, and
   * the line laid first passes the corners of the two others within the rim's reach of five pixels.
   */
  test(`in 3D at 1280 x 720, of the three lines that arrive at “Trigger” and run together, a press twelve pixels along “${words}” leaves for ${outside}`, async ({ page }) => {
    await insideOf(page, 'Coding agent', '3d')
    const twelveAlong = along(await fadingOf(page, words), 12)
    await page.mouse.move(twelveAlong.x, twelveAlong.y)
    await expect(page.locator('canvas').first()).toHaveAttribute('title', `Go to ${outside}, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.`)
    await pressAt(page, twelveAlong)
    await standsOutsideAt(page, outside)
  })
}

/**
 * A LINE'S FIRST SIX PIXELS AT ITS OWN SHAPE ARE THE SHAPE'S FOR EVERY LINE OF THE RIM.
 * In 3D at this size the three lines at "Trigger" stand three pixels apart at a side that slants: on a line's
 * first pixels, which take no press of its own, the line beside it lay nearer than the line's own stretch that
 * answers, and the canvas named the neighbour's shape there.
 */
for (const [words, outside] of [
  ['from Unit tests · failed', 'Unit tests'],
  ['from Evals · failed', 'Evals'],
] as const) {
  test(`in 3D at 1280 x 720, a pixel and a half along “${words}” from “Trigger” the canvas says no going, and a press without travel leaves nobody`, async ({ page }) => {
    await insideOf(page, 'Coding agent', '3d')
    const line = await fadingOf(page, words)
    const canvas = page.locator('canvas').first()
    // First where the line answers: the rim has spoken before it must fall silent.
    const twelveAlong = along(line, 12)
    await page.mouse.move(twelveAlong.x, twelveAlong.y)
    await expect(canvas).toHaveAttribute('title', `Go to ${outside}, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.`)
    const atItsShape = along(line, 1.5)
    await page.mouse.move(atItsShape.x, atItsShape.y)
    await expect(canvas).not.toHaveAttribute('title', /outside this diagram/)
    await pressAt(page, atItsShape)
    await viewAtRest(page)
    expect((await stands(page)).open).toBe('g_inside_agent')
  })
}

/**
 * ON ITS OWN LINE THE ARROW HAS THE POINTER AND THE PRESS, WHETHER OR NOT ITS SHAPE'S DOTS WERE UP. Once a shape has
 * had the pointer or is selected, its four dots stand round it (the app's own way to add a joined shape), and the
 * west dot of "Trigger" stands on the lines that arrive there. The dots step aside for a line that leaves: no dot
 * is hit there, the canvas says the line's going, and a press leaves for it. So many pixels along "from CI pipeline
 * · failed": under that dot.
 */
for (const [mode, width, height, far] of [
  ['2d', 1440, 820, 14],
  ['3d', 1280, 720, 14],
] as const) {
  const where = `${mode === '2d' ? 'flat' : 'in 3D'} at ${width} x ${height}`
  /** The canvas says the line's going, the cursor is the hand that takes it, and a press there leaves for "CI pipeline". */
  const theLineHasIt = async (page: Page, point: Point) => {
    const canvas = page.locator('canvas').first()
    await expect(canvas).toHaveAttribute('title', 'Go to CI pipeline, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.')
    await expect(canvas).toHaveCSS('cursor', 'grab')
    await pressAt(page, point)
    await standsOutsideAt(page, 'CI pipeline')
  }

  test(`${where}, one point of a line at “Trigger” says its going before and after the shape’s dot stood on it: a press there leaves for “CI pipeline”`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await insideOf(page, 'Coding agent', mode)
    const line = await fadingOf(page, 'from CI pipeline · failed')
    const point = along(line, far)
    const canvas = page.locator('canvas').first()
    await page.mouse.move(point.x, point.y)
    await expect(canvas).toHaveAttribute('title', 'Go to CI pipeline, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.')
    await expect(canvas).toHaveCSS('cursor', 'grab')
    // The pointer comes again, across the shape as a hand does: its dots stand round it now.
    await page.mouse.move(line.onShape.x, line.onShape.y, { steps: 6 })
    await expect.poll(async () => page.evaluate(() => window.__arch3d.useUI.getState().hoveredNodeId)).toBe(await idOf(page, 'Trigger'))
    await page.mouse.move(point.x, point.y, { steps: 6 })
    await theLineHasIt(page, point)
  })

  test(`${where}, after a going by “from Planning” and “Go back”, “Trigger” is selected and its dot stands on the lines: the canvas says the going of the line under it, and a press there leaves for “CI pipeline”`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await insideOf(page, 'Coding agent', mode)
    await pressAt(page, (await fadingOf(page, 'from Planning')).middle)
    await standsOutsideAt(page, 'Planning')
    await goesBackInsideTo(page, 'Trigger', 'g_inside_agent')
    await allAtRest(page)
    // Straight to the neighbouring line, never over the shape.
    const point = along(await fadingOf(page, 'from CI pipeline · failed'), far)
    await page.mouse.move(point.x, point.y)
    await theLineHasIt(page, point)
  })
}

/**
 * WHEN THE VIEW HAS COME TO REST AFTER IT MOVED UNDER A POINTER AT REST, THE RIM IS WHAT A PRESS THERE WOULD FIND.
 * The road that showed it: in 3D with "Trigger" selected its handles stand a pixel from the
 * pale end of "from CI pipeline · failed"; one notch of the wheel lays the edge of a handle's reach on the pointer,
 * which has not moved. Whoever has the press there, the canvas says so: a going where a press leaves for it, nothing
 * of a line where a handle has it. And with nothing selected at 1440 x 820, two notches in: what is drawn of the line
 * is laid anew some frames after the camera rests and ends short of the pointer: nothing is said where nothing is.
 * That pale end lies on the stretch the three lines at "Trigger" share, where "from Evals · failed" runs on under it
 * and has come the shortest way from the shape: the going said and made there is to "Evals".
 */
/** The view at rest and every line laid where it stays, and the scene's look at rest made: it is the next frame's, so two frames more, counted in the page. */
async function restsAndHasLooked(page: Page): Promise<void> {
  await allAtRest(page)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
}

for (const [selected, width, height, notches, deltaY] of [
  ['“Trigger” selected', 1280, 720, 'one notch of the wheel in', [-100]],
  ['“Trigger” selected', 1280, 720, 'one notch of the wheel out', [100]],
  ['nothing selected', 1440, 820, 'two notches of the wheel in', [-100, -100]],
] as const) {
  test(`in 3D at ${width} x ${height} with ${selected}, the pointer at rest on the pale end of “from CI pipeline · failed” and ${notches}: once the view rests the canvas says a going only where a press without travel leaves for it`, async ({ page }) => {
    const going = 'Go to Evals, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.'
    await page.setViewportSize({ width, height })
    await insideOf(page, 'Coding agent', '3d')
    if (selected !== 'nothing selected') await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), await idOf(page, 'Trigger'))
    await allAtRest(page)
    const { fromShape } = await fadingOf(page, 'from CI pipeline · failed')
    const end = fromShape[fromShape.length - 1]
    const canvas = page.locator('canvas').first()
    await page.mouse.move(end.x, end.y)
    await expect(canvas).toHaveAttribute('title', going)
    for (const notch of deltaY) {
      const before = await poseOf(page)
      await page.mouse.wheel(0, notch)
      await expect.poll(() => poseOf(page)).not.toEqual(before)
    }
    await restsAndHasLooked(page)
    const says = await canvas.getAttribute('title')
    await page.mouse.down()
    await page.mouse.up()
    if (says === going) {
      await standsOutsideAt(page, 'Evals')
      return
    }
    expect(says ?? '').not.toMatch(/outside this diagram/)
    await restsAndHasLooked(page)
    expect((await stands(page)).open).toBe('g_inside_agent')
    // The press's end has the scene look again, and a click is heard in whole pixels: a second press is the handle's still.
    expect((await canvas.getAttribute('title')) ?? '').not.toMatch(/outside this diagram/)
  })
}

/**
 * Whenever a button rises over the stage, and when a thing of the page that stood over it goes.
 * A turn or a pan of the view by the right button gives the canvas no move of a free pointer, and a menu
 * takes the pointer's moves from the canvas: the pointer comes to rest on a line with no move to say so. At rest
 * the canvas says the going there all the same, and a press without travel leaves for it.
 */
/** With no move of the pointer since: at rest the canvas says the going to `shape`, and a press without travel leaves for it. */
async function saysAndGoes(page: Page, shape: string): Promise<void> {
  await restsAndHasLooked(page)
  await expect(page.locator('canvas').first()).toHaveAttribute('title', `Go to ${shape}, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.`)
  await page.mouse.down()
  await page.mouse.up()
  await standsOutsideAt(page, shape)
}

/** A drag by the right button from `from` by `by` as a hand makes it: a few moves, and the button let go where the last one ended. */
async function rightDrag(page: Page, from: Point, by: Point): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button: 'right' })
  for (let step = 1; step <= 4; step++) await page.mouse.move(from.x + (by.x * step) / 4, from.y + (by.y * step) / 4)
  await page.mouse.up({ button: 'right' })
}

test('in 3D, a turn of the view by the right button that begins on the empty stage and ends with the pointer on “from Planning”: at rest the canvas says the going, and a press without travel leaves for “Planning”', async ({ page }) => {
  await insideOf(page, 'Coding agent', '3d')
  const turn = { x: -80, y: 25 }
  const bare = { x: 700, y: 560 }
  // Where the line stands once the view is turned so: turned, read, and turned back.
  await rightDrag(page, bare, turn)
  await allAtRest(page)
  const end = along(await fadingOf(page, 'from Planning'), 30)
  await rightDrag(page, bare, { x: -turn.x, y: -turn.y })
  await allAtRest(page)
  await rightDrag(page, { x: end.x - turn.x, y: end.y - turn.y }, turn)
  await allAtRest(page)
  const under = along(await fadingOf(page, 'from Planning'), 30)
  expect(Math.hypot(under.x - end.x, under.y - end.y), 'the same turn lays the line under the pointer').toBeLessThan(1.5)
  await saysAndGoes(page, 'Planning')
})

test('flat at 1440 x 820, a pan of the view by the right button that begins and ends on “from Planning”: at rest the canvas says the going, and a press without travel leaves for “Planning”', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await insideOf(page, 'Coding agent', '2d')
  await rightDrag(page, along(await fadingOf(page, 'from Planning'), 40), { x: 70, y: 45 })
  await saysAndGoes(page, 'Planning')
})

test('flat at 1440 x 820, the stage’s menu opened beside “from Planning”, the pointer gone onto the menu to where the line runs under it, and Escape: at rest the canvas says the going, and a press without travel leaves for “Planning”', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await insideOf(page, 'Coding agent', '2d')
  const line = along(await fadingOf(page, 'from Planning'), 40)
  await page.mouse.click(line.x - 120, line.y - 150, { button: 'right' })
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  await page.mouse.move(line.x, line.y, { steps: 4 })
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[role="menu"]') != null, line), 'the menu has the pointer').toBe(true)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await saysAndGoes(page, 'Planning')
})

test('flat at 1440 x 820, the pointer at rest on “from Planning”, the list of commands opened by its keys over it and closed by Escape: at rest the canvas says the going, and a press without travel leaves for “Planning”', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 820 })
  await insideOf(page, 'Coding agent', '2d')
  const line = along(await fadingOf(page, 'from Planning'), 40)
  await page.mouse.move(line.x, line.y)
  await page.keyboard.press('ControlOrMeta+k')
  const list = page.getByRole('dialog')
  await expect(list).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  await saysAndGoes(page, 'Planning')
})

test('a press on the bare stage past a line’s faded end, on the way to its plate and more than five pixels from the line, leaves nobody', async ({ page }) => {
  await insideCi(page)
  const line = await fadingOf(page, 'to Coding agent · failed')
  // On from the faded end the way the line was running: clear of it by more than the line's reach, and short of its plate.
  const before = line.fromShape.at(-2)!
  const run = Math.hypot(line.far.x - before.x, line.far.y - before.y)
  const between = { x: line.far.x + ((line.far.x - before.x) * PAST_FADED) / run, y: line.far.y + ((line.far.y - before.y) * PAST_FADED) / run }
  expect(Math.hypot(between.x - line.far.x, between.y - line.far.y)).toBeGreaterThan(8)
  await page.mouse.move(between.x, between.y)
  await expect(page.locator('canvas').first()).not.toHaveAttribute('title', /outside this diagram/)
  await pressAt(page, between)
  await viewAtRest(page)
  expect((await stands(page)).open).toBe('g_inside_ci')
})

test('a way out carries its arrowhead in flight at its faded end; a way in has its head at its shape and none in flight', async ({ page }) => {
  await insideCi(page)
  // A head in flight is told by where its mesh stands in the scene: at the line's faded end, not at the shape.
  const out = await fadingOf(page, 'to Coding agent · failed')
  expect(out.way).toBe('out')
  expect(out.heads).toBe(1)
  expect(out.headOffFar!).toBeLessThan(1)
  expect(out.headOffNear!).toBeGreaterThan(HEAD_ROOM)
  const into = await fadingOf(page, 'from Source control')
  expect(into.way).toBe('in')
  expect(into.heads).toBe(1)
  expect(into.headOffNear!).toBeLessThanOrEqual(HEAD_ROOM)
  expect(into.headOffFar!).toBeGreaterThan(into.headOffNear!)
})

test('with the layer of its shape hidden there is no fading line and no plate; shown again, both are back', async ({ page }) => {
  await insideCi(page)
  const layerId = await page.evaluate((id) => window.__arch3d.useDoc.getState().doc.nodes[id].layerId as string, await idOf(page, 'PR event'))
  await page.evaluate((id) => window.__arch3d.useDoc.getState().updateLayer(id, { visible: false }), layerId)
  await viewAtRest(page)
  await expect.poll(async () => (await ways(page)).fading.map((line) => line.words)).not.toContain('from Source control')
  expect((await ways(page)).plates).not.toContain('from Source control')
  await page.evaluate((id) => window.__arch3d.useDoc.getState().updateLayer(id, { visible: true }), layerId)
  await allAtRest(page)
  const seen = await ways(page)
  expect(seen.fading.map((line) => line.words)).toContain('from Source control')
  expect(seen.plates).toContain('from Source control')
})

test('while presenting the lines are drawn, no plate is, and a press on a line leaves nobody', async ({ page }) => {
  await insideCi(page)
  await page.evaluate(() => window.__arch3d.runCommand('factory.present'))
  await page.waitForFunction(() => window.__arch3d.useUI.getState().presenting)
  // The presenting bar is fetched when presenting first begins: waited for before the stage is read.
  await expect(page.locator('.modes-note')).toHaveCount(1)
  await allAtRest(page)
  const seen = await ways(page)
  // No plate names them before a room: each by the connector above and its end.
  expect(seen.fading.map((line) => line.key).toSorted()).toEqual(['e_ci_pipeline_to_coding_agent.source', 'e_ci_pipeline_to_unit_tests.source', 'e_source_control_to_ci_pipeline.target'])
  expect(seen.plates).toEqual([])
  const line = seen.fading.find((one) => one.key === 'e_source_control_to_ci_pipeline.target')!
  await page.mouse.move(line.middle.x, line.middle.y)
  await expect(page.locator('canvas').first()).not.toHaveAttribute('title', /outside this diagram/)
  await pressAt(page, line.middle)
  await viewAtRest(page)
  expect((await stands(page)).open).toBe('g_inside_ci')
})

test('in Basic, with a shape said for the way in: every way has its plate and leaves its shape as one fading line, as in AI factory', async ({ page }) => {
  // Said through the store before the diagram is opened.
  await layPlaces(page)
  expect(await openApp(page, 'sample=ai-software-factory&mode=2d&app=basic')).toEqual([])
  await page.evaluate(() => {
    const { useDoc } = window.__arch3d
    const { doc, apply } = useDoc.getState()
    const named = (nodes: Record<string, { id: string; label: string }>, label: string) => Object.values(nodes).find((node) => node.label.split('\n')[0] === label)!.id
    const from = named(doc.nodes, 'Source control')
    const to = named(doc.nodes, 'CI pipeline')
    const edge = (Object.values(doc.edges) as Array<{ id: string; source: { nodeId: string }; target: { nodeId: string } }>).find((one) => one.source.nodeId === from && one.target.nodeId === to)!
    const inside = named(doc.diagrams.g_inside_ci.nodes, 'PR event')
    apply((draft: { edges: Record<string, { target: { inside?: string } }> }) => {
      draft.edges[edge.id].target.inside = inside
    })
  })
  await page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), await idOf(page, 'CI pipeline'))
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => !!window.__arch3d.useDoc.getState().doc.openDiagramId)
  await viewAtRest(page)
  await page.evaluate(() => window.__arch3d.useUI.getState().clearSelection())
  await allAtRest(page)
  const seen = await ways(page)
  expect(seen.plates.toSorted()).toEqual(['from Source control', 'to Coding agent · failed', 'to Unit tests'])
  expect(seen.fading.map((line) => line.words).toSorted()).toEqual(seen.plates.toSorted())
  holdsOneTelling(seen)
})

test('at rest nothing moves: for three seconds every plate and every fading line stands where it stood, looked at in the page in every frame', async ({ page }) => {
  await insideOf(page, 'Coding agent', '3d')
  const frames = await page.evaluate(
    () =>
      new Promise<{ frames: number; moved: number; lines: number }>((resolve) => {
        const read = (window as WithPlaces).__leavesPlaces!
        const began = performance.now()
        let was = read()
        let frames = 0
        let moved = 0
        const look = () => {
          const now = read()
          frames++
          if (now !== was) moved++
          was = now
          if (performance.now() - began >= 3000) resolve({ frames, moved, lines: now.split('|').filter((one) => one.includes('leaves:')).length })
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )
  expect(frames.lines).toBe(7)
  expect(frames.frames).toBeGreaterThan(4)
  expect(frames.moved, `of ${frames.frames} frames`).toBe(0)
})
