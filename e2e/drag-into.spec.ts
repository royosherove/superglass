import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnInSoftware, openApp } from './helpers.ts'

/**
 * A shape dragged onto another shape and RESTED there is offered the diagram inside it. It works as on a
 * phone, where an app dragged onto another and held there a moment is offered a group of the two: drag, then
 * hover a little. Read from a film: one row at every frame the stage draws, while a real pointer drags.
 *
 * EACH DRAG IS A FEW MOVES AND ITS RESTS: the rest is what this file holds (a browser
 * test's drag is a few moves unless the count is what it holds; here the waits with the button down are).
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The rest before an offer, in ms (`DROP_HOLD_MS` of src/scene/dropInto/hold.ts), and a rest that is surely long enough. */
const HOLD_MS = 450
const REST_MS = 900
/** How long the store may hold an offer the stage has not drawn yet, on a graphics card: the frame or two the words take to be laid out. */
const UNDRAWN_MS = 120
/**
 * The same where the stage is drawn in software: three frames of about a tenth of a second each were measured there
 * (two of a sixtieth on a card), so it is held in frames, which a busy machine does not stretch, with one to spare.
 */
const UNDRAWN_FRAMES_IN_SOFTWARE = 4
/** How far outside its shape the frame stands once grown, in px (`FRAME_PX` of src/scene/dropInto/place.ts). */
const FRAME_PX = 8

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** One frame of the film. */
interface Row {
  /** The page's clock as the frame began, in ms. */
  t: number
  /** How long the pointer had been at its place when the frame was drawn, in ms. */
  still: number
  /** What is offered: the name of the shape held over, and whether it refuses. */
  offer: { target: string; refused: boolean } | null
  /** The frame round that shape as it is drawn, and how far outside the shape it stands, in px. */
  frame: Box | null
  reach: number | null
  mark: boolean
  plus: boolean
  /** The words over the shape and their box. */
  words: string | null
  wordsBox: Box | null
  /** How many lining-up guides are drawn. */
  guides: number
  shapes: number
  connectors: number
  diagrams: number
  undoSteps: number
}

/** Starts the film's reader in the page: one row at every frame the stage draws, kept while `window.__dropFilm.on` says so. */
const startReader = (page: Page) =>
  page.evaluate(async () => {
    const { bridge, useDoc } = window.__arch3d
    const { useVisuals } = await import(/* @vite-ignore */ '/src/scene/interaction/visuals.ts' as string)
    const film = { rows: [] as unknown[], on: false }
    ;(window as unknown as { __dropFilm: typeof film }).__dropFilm = film
    let pointer = { x: 0, y: 0 }
    let movedAt = 0
    window.addEventListener(
      'pointermove',
      (event) => {
        // The browser sends a move of its own, at whole px, where the page changes under a pointer that stands still: not a move of the hand.
        if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 1) return
        pointer = { x: event.clientX, y: event.clientY }
        // When the hand moved, not when this listener heard of it: the app's own listener draws the move first.
        movedAt = event.timeStamp
      },
      true,
    )
    let frameBegan = performance.now()
    const tick = () => {
      frameBegan = performance.now()
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    const read = () => {
      const { scene, gl, camera } = bridge.root
      const canvas = gl.domElement.getBoundingClientRect()
      const doc = useDoc.getState().doc
      const boxOf = (points: Array<{ x: number; y: number }>) => ({ left: Math.min(...points.map((p) => p.x)), right: Math.max(...points.map((p) => p.x)), top: Math.min(...points.map((p) => p.y)), bottom: Math.max(...points.map((p) => p.y)) })
      const frame = scene.getObjectByName('drop-into-frame')
      const drawn = !!frame && frame.visible && frame.parent.visible
      const corners = drawn
        ? [-1, 1].flatMap((x) =>
            [-1, 1].map((z) => {
              const p = camera.position.clone().set(x * frame.userData.half.x, 0, z * frame.userData.half.z).applyMatrix4(frame.matrixWorld).project(camera)
              return { x: canvas.left + ((p.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - p.y) / 2) * canvas.height }
            }),
          )
        : []
      const mark = scene.getObjectByName('drop-into-mark')
      const says = document.querySelector<HTMLElement>('[data-testid="drop-into-says"]')
      const box = says?.parentElement?.getBoundingClientRect()
      const shown = box !== undefined && box.width > 0 && box.right > 0 && box.bottom > 0
      const offer = window.__arch3d.dropInto.offer()
      return {
        t: frameBegan,
        still: performance.now() - movedAt,
        offer: offer && { target: doc.nodes[offer.targetId]?.label, refused: offer.refused },
        frame: drawn ? boxOf(corners) : null,
        reach: drawn ? frame.userData.reach : null,
        mark: !!mark && mark.parent.visible,
        plus: !!scene.getObjectByName('drop-into-plus') && !!mark && mark.parent.visible,
        words: shown ? says!.parentElement!.innerText.replace(/\s+/g, ' ').trim() : null,
        wordsBox: shown ? { left: box.left, right: box.right, top: box.top, bottom: box.bottom } : null,
        guides: useVisuals.getState().guides.length,
        shapes: Object.keys(doc.nodes).length,
        connectors: Object.keys(doc.edges).length,
        diagrams: Object.keys(doc.diagrams ?? {}).length,
        undoSteps: useDoc.getState().past.length,
      }
    }
    // A row is taken as the stage has drawn a frame: what that frame showed, not what a later one will.
    const { gl } = bridge.root
    const draw = gl.render.bind(gl)
    gl.render = (...args: unknown[]) => {
      draw(...args)
      if (film.on) film.rows.push(read())
    }
  })

const filmOn = (page: Page) => page.evaluate(() => Object.assign((window as unknown as { __dropFilm: { rows: unknown[]; on: boolean } }).__dropFilm, { rows: [], on: true }))
/** The film's rows, one for each frame: the stage draws a frame in more than one pass, and the last pass is the picture. */
async function filmOff(page: Page): Promise<Row[]> {
  const rows = (await page.evaluate(() => Object.assign((window as unknown as { __dropFilm: { rows: unknown[]; on: boolean } }).__dropFilm, { on: false }).rows)) as Row[]
  return rows.filter((row, i) => row.t !== rows[i + 1]?.t)
}

/** A shape of the open diagram by its name: its middle on the page and the box round its body there. */
const shape = (page: Page, label: string) =>
  page.evaluate((name) => {
    const { useDoc, bridge } = window.__arch3d
    const doc = useDoc.getState().doc
    const node = Object.values(doc.nodes as Record<string, { id: string; label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>).find((one) => one.label.replace(/\s+/g, ' ').trim() === name)
    if (!node) throw new Error(`no shape named "${name}"`)
    const { camera, gl } = bridge.root
    camera.updateMatrixWorld()
    const canvas = gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number) => {
      const p = camera.position.clone().set(x, 0, z).project(camera)
      return { x: canvas.left + ((p.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - p.y) / 2) * canvas.height }
    }
    const a = onPage(node.position.x - node.size.width / 2, node.position.z - node.size.depth / 2)
    const b = onPage(node.position.x + node.size.width / 2, node.position.z + node.size.depth / 2)
    return { id: node.id, ...onPage(node.position.x, node.position.z), box: { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) } }
  }, label) as Promise<{ id: string; x: number; y: number; box: Box }>

const documentNow = (page: Page) => page.evaluate(() => JSON.stringify(window.__arch3d.useDoc.getState().doc))
const counts = (page: Page) =>
  page.evaluate(() => {
    const { doc, past } = window.__arch3d.useDoc.getState()
    return { shapes: Object.keys(doc.nodes).length, connectors: Object.keys(doc.edges).length, diagrams: Object.keys(doc.diagrams ?? {}).length, undoSteps: past.length }
  })
const selected = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__arch3d
    return (useUI.getState().selection.nodeIds as string[]).map((id) => useDoc.getState().doc.nodes[id]?.label)
  }) as Promise<string[]>
const messages = (page: Page) => page.evaluate(() => (window.__arch3d.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message))
const bar = (page: Page) => page.locator('.chrome-status__hint').innerText()

type Place = { x: number; y: number }

/** Presses on `from`, goes to `to` in a few moves by way of `via`, and keeps the button down. */
async function dragTo(page: Page, from: Place, to: Place, via: Place[] = []): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (const stop of [...via, to]) await page.mouse.move(stop.x, stop.y, { steps: 4 })
}

/** What every frame until the button is up must hold: nothing of the document or the undo stack has changed. */
function nothingWritten(rows: Row[], before: { shapes: number; connectors: number; diagrams: number; undoSteps: number }): void {
  for (const row of rows) expect({ shapes: row.shapes, connectors: row.connectors, diagrams: row.diagrams, undoSteps: row.undoSteps }).toEqual(before)
}

/** The rows from the offer's first frame on, after holding that no frame before it showed anything and that the pointer had rested. */
async function fromTheOffer(page: Page, rows: Row[]): Promise<Row[]> {
  const software = await drawnInSoftware(page)
  const first = rows.findIndex((row) => row.frame !== null || row.words !== null)
  expect(first, 'the offer came').toBeGreaterThan(0)
  // Nothing is drawn before; the store holds the offer for the frame or two the words take to be laid out, and no longer.
  rows.slice(0, first).forEach((row, i) => {
    expect([row.frame, row.words, row.mark]).toEqual([null, null, false])
    if (!row.offer) return
    if (software) expect(first - i, 'frames drawn in software from the offer in the store to the offer on the stage').toBeLessThanOrEqual(UNDRAWN_FRAMES_IN_SOFTWARE)
    else expect(rows[first].t - row.t, 'ms from the offer in the store to the offer on the stage').toBeLessThan(UNDRAWN_MS)
  })
  expect(rows[first].still, 'the pointer had been still 450 ms').toBeGreaterThanOrEqual(HOLD_MS)
  return rows.slice(first)
}

test('T1: "Evals" rested on "CI pipeline", which has a diagram inside, is offered it; let go, it is inside as one undo step', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  await startReader(page)
  const evals = await shape(page, 'Evals')
  const target = await shape(page, 'CI pipeline')
  const before = await documentNow(page)
  const was = await counts(page)
  const ends = await page.evaluate((id) => Object.values(window.__arch3d.useDoc.getState().doc.edges as Record<string, { source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => edge.source.nodeId === id || edge.target.nodeId === id).length, evals.id)
  expect(ends).toBe(3)

  await filmOn(page)
  await dragTo(page, evals, target)
  await page.waitForTimeout(REST_MS)
  expect(await bar(page)).toBe('Let go to put Evals inside CI pipeline. Move away to keep moving it, hold Ctrl to lay it on top. Esc cancels.')
  const held = await filmOff(page)
  nothingWritten(held, was)
  const offered = await fromTheOffer(page, held)
  // From its first frame to the button up: the frame, the mark and the words, of one shape, the words where they stood.
  for (const row of offered) {
    expect(row.offer).toEqual({ target: 'CI pipeline', refused: false })
    expect([row.frame !== null, row.mark, row.plus, row.guides]).toEqual([true, true, false, 0])
    expect(row.words).toBe('Put in the diagram inside CI pipeline')
    expect(row.wordsBox).toEqual(offered[0].wordsBox)
  }
  const grown = offered[offered.length - 1]
  expect(grown.reach).toBe(FRAME_PX)
  for (const side of ['left', 'top'] as const) expect(grown.frame![side]).toBeCloseTo(target.box[side] - FRAME_PX, 0)
  for (const side of ['right', 'bottom'] as const) expect(grown.frame![side]).toBeCloseTo(target.box[side] + FRAME_PX, 0)
  // The words stand over the frame and clear of it, never on it.
  expect(grown.wordsBox!.bottom).toBeLessThanOrEqual(grown.frame!.top - FRAME_PX + 0.5)

  await filmOn(page)
  await page.mouse.up()
  await page.waitForTimeout(900)
  const after = await filmOff(page)
  expect(await counts(page)).toEqual({ ...was, shapes: was.shapes - 1, undoSteps: was.undoSteps + 1 })
  expect(await selected(page)).toEqual(['CI pipeline'])
  expect(await page.evaluate(() => window.__arch3d.useDoc.getState().doc.openDiagramId ?? null)).toBeNull()
  const said = (await messages(page)).join(' ')
  expect(said).toContain('3 connectors now end at CI pipeline.')
  // The keys as the registry prints them (Enter is drawn as its cap).
  expect(said).toMatch(/Ctrl\+(Enter|⏎) opens it, Ctrl\+Z puts everything back\.$/)
  // Where it went: the frame closes onto the shape, the mark stays lit a moment longer, then both are gone.
  const closing = after.filter((row) => row.frame !== null)
  expect(closing.length).toBeGreaterThan(0)
  expect(closing[closing.length - 1].reach!).toBeLessThan(closing[0].reach! + 0.001)
  expect(closing[closing.length - 1].t - closing[0].t).toBeLessThan(400)
  expect(after.some((row) => row.mark && row.frame === null)).toBe(true)
  expect(await page.evaluate(() => !!window.__arch3d.bridge.root.scene.getObjectByName('drop-into'))).toBe(false)

  await page.keyboard.press('Control+z')
  expect(await documentNow(page)).toBe(before)
})

test('T2: "Pull request" rested on "CI pipeline", which has none: a diagram will be made, and the words say what becomes of the connector between them', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await startReader(page)
  const inHand = await shape(page, 'Pull request')
  const target = await shape(page, 'CI pipeline')
  const before = await documentNow(page)
  const was = await counts(page)

  await filmOn(page)
  await dragTo(page, inHand, target)
  await page.waitForTimeout(REST_MS)
  const held = await filmOff(page)
  nothingWritten(held, was)
  const offered = await fromTheOffer(page, held)
  for (const row of offered) {
    expect([row.frame !== null, row.mark, row.plus]).toEqual([true, true, true])
    expect(row.words).toContain('Make a diagram inside CI pipeline with Pull request')
    // What the drop warns of, said before the letting go in the rule's own sentences: the connector between the two, and, in AI factory, what a run loses.
    expect(row.words).toMatch(/1 connector between them will be removed, and \d story steps will lose it\./)
    expect(row.words).toContain('2 connectors that leave CI pipeline will carry no work: nothing inside ends “passed” or “failed” yet.')
    expect(row.wordsBox).toEqual(offered[0].wordsBox)
  }

  await page.mouse.up()
  await page.waitForTimeout(300)
  const now = await counts(page)
  expect([now.shapes, now.diagrams, now.undoSteps]).toEqual([was.shapes - 1, was.diagrams + 1, was.undoSteps + 1])
  expect(now.connectors).toBe(was.connectors - 1)
  expect((await messages(page)).join(' ')).toContain('1 connector between them was removed')
  await page.keyboard.press('Control+z')
  expect(await documentNow(page)).toBe(before)
})

test('T4: a drag that passes over shapes, and one let go on a shape at once, are offered nothing in any frame', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await startReader(page)
  const inHand = await shape(page, 'Coding agent')
  const first = await shape(page, 'Pull request')
  const second = await shape(page, 'CI pipeline')
  const empty = { x: second.x + 40, y: second.y + 170 }
  const before = await documentNow(page)
  const was = await counts(page)

  await filmOn(page)
  await dragTo(page, inHand, empty, [first, second])
  await page.mouse.up()
  await page.waitForTimeout(REST_MS)
  // And once more from where it lies, let go ON the shape at once.
  const lies = await shape(page, 'Coding agent')
  await dragTo(page, lies, await shape(page, 'CI pipeline'))
  await page.mouse.up()
  await page.waitForTimeout(REST_MS)
  const rows = await filmOff(page)
  expect(rows.length).toBeGreaterThan(4)
  for (const row of rows) expect([row.offer, row.frame, row.words, row.mark]).toEqual([null, null, null, false])
  // Two ordinary moves: a step each, every shape still on this drawing, no diagram made.
  expect(await counts(page)).toEqual({ ...was, undoSteps: was.undoSteps + 2 })
  // What a move writes and no more: the shape in hand at another place, no other shape touched, and each step undone by its own Ctrl+Z.
  type Shapes = { nodes: Record<string, { position: unknown }> }
  const then = (JSON.parse(before) as Shapes).nodes
  const now = (JSON.parse(await documentNow(page)) as Shapes).nodes
  expect(now[inHand.id].position).not.toEqual(then[inHand.id].position)
  expect({ ...now, [inHand.id]: { ...now[inHand.id], position: then[inHand.id].position } }).toEqual(then)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  expect(await documentNow(page)).toBe(before)
})

test('T5: the offer stays while the pointer is on the shape, goes when it moves off, comes again after a new rest, and Escape puts all back', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  await startReader(page)
  const evals = await shape(page, 'Evals')
  const target = await shape(page, 'CI pipeline')
  const before = await documentNow(page)
  const was = await counts(page)

  await filmOn(page)
  await dragTo(page, evals, target)
  await page.waitForTimeout(REST_MS)
  // Within the shape: it stays, and its words stand still.
  await page.mouse.move(target.x + 6, target.y + 3, { steps: 2 })
  await page.waitForTimeout(200)
  const within = await fromTheOffer(page, await filmOff(page))
  for (const row of within) expect([row.offer?.target, row.frame !== null, row.wordsBox]).toEqual(['CI pipeline', true, within[0].wordsBox])

  // Off it: gone in that frame.
  await filmOn(page)
  await page.mouse.move(target.x + 40, target.y + 170, { steps: 2 })
  await page.waitForTimeout(REST_MS)
  const off = await filmOff(page)
  const left = off.findIndex((row) => row.offer === null)
  expect(left).toBeGreaterThanOrEqual(0)
  for (const row of off.slice(left)) expect([row.offer, row.frame, row.words]).toEqual([null, null, null])

  // Back, and rested: it comes again, after 450 ms.
  await filmOn(page)
  await page.mouse.move(target.x, target.y, { steps: 2 })
  await page.waitForTimeout(REST_MS)
  const again = await filmOff(page)
  nothingWritten(again, was)
  expect((await fromTheOffer(page, again))[0].offer?.target).toBe('CI pipeline')

  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await page.evaluate(() => window.__arch3d.dropInto.offer())).toBeNull()
  expect(await documentNow(page)).toBe(before)
  expect(await counts(page)).toEqual(was)
})

test('T6: rested on a text that has no diagram, a shape is told why not, with no frame, and let go it is laid there as any drag', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  const inHand = await shape(page, 'Pull request')
  // A text on an empty place under the shape, on the shape's own layer.
  await page.evaluate((id) => {
    const { useDoc } = window.__arch3d
    const node = useDoc.getState().doc.nodes[id]
    useDoc.getState().addNode({ kind: 'text', layerId: node.layerId, x: node.position.x + 40, z: node.position.z + 220, label: 'Notes on the review' })
  }, inHand.id)
  await page.waitForTimeout(200)
  await startReader(page)
  const text = await shape(page, 'Notes on the review')
  const was = await counts(page)

  await filmOn(page)
  await dragTo(page, inHand, text)
  await page.waitForTimeout(REST_MS)
  const held = await filmOff(page)
  nothingWritten(held, was)
  const told = await fromTheOffer(page, held)
  for (const row of told) {
    expect(row.offer).toEqual({ target: 'Notes on the review', refused: true })
    expect([row.frame, row.mark]).toEqual([null, false])
    expect(row.words).toMatch(/^A drop makes no diagram inside a text: Ctrl\+(Enter|⏎) does\.$/)
  }
  expect(await bar(page)).toBe(`${told[0].words} Let go to lay it here.`)

  await page.mouse.up()
  expect(await counts(page)).toEqual({ ...was, undoSteps: was.undoSteps + 1 })
})


test('by keys, "Move into the diagram inside…" says before Enter what the offer says before the letting go', async ({ page }) => {
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  const going = await shape(page, 'Pull request')
  const before = await documentNow(page)
  const was = await counts(page)
  await page.mouse.click(going.x, going.y)
  expect(await selected(page)).toEqual(['Pull request'])

  await page.evaluate(() => window.__arch3d.runCommand('diagram.moveInto'))
  const warns = page.locator('[data-move-into-warns]')
  await page.locator('[data-move-into] [role="combobox"]').fill('CI pipeline')
  // The same sentences as the offer's second line (T2), from the same source, under the list for the highlighted row.
  await expect(warns).toContainText(/1 connector between them will be removed, and \d story steps will lose it\./)
  await expect(warns).toContainText('2 connectors that leave CI pipeline will carry no work: nothing inside ends “passed” or “failed” yet.')
  expect(await documentNow(page)).toBe(before)

  await page.keyboard.press('Enter')
  await expect.poll(() => counts(page)).toEqual({ shapes: was.shapes - 1, connectors: was.connectors - 1, diagrams: was.diagrams + 1, undoSteps: was.undoSteps + 1 })
  await page.keyboard.press('Control+z')
  expect(await documentNow(page)).toBe(before)
})
