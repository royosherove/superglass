import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnInSoftware, openApp } from './helpers.ts'

/**
 * How a carry FEELS, read from a film: one row at every frame the page draws, while a real pointer carries "API
 * gateway" of "Layered system" (bottom to top Data, Services and Experience; the shape stands on Services) slowly
 * up the stack, back, and down it: the dragging motion has to feel continuous, never choppy, whether the shape
 * goes up or down.
 *
 * THE COUNT OF MOVES IS WHAT THIS FILE HOLDS: 2 px a move, so that no frame can hide a jump behind the pointer's
 * own step (a browser test's drag is a few moves unless the count of moves is what it holds).
 * At 1280 x 720 the sheet of Experience stands 72 px up the page from the shape and that of Data 65 px down; the
 * shape comes free at 44 px and at 120 px on the way up (41 and 104 down), and the give past the end of the
 * stack is used up at 211 px up and 185 px down, so a walk of 200 px stays inside the feel on the way up and
 * meets the end on the way down.
 *
 * AND ITS CONNECTORS GO WITH IT (every connector the shape has follows it): in every frame
 * each of the five ends at the shape as that frame draws it, read from the lines as they are drawn.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=layered-system&mode=3d'
const SHAPE = 'API gateway'
/** How far the slow walk goes each way, and by how much a move, in px. */
const WALK_PX = 200
const MOVE_PX = 2

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** One frame of the film. */
interface Row {
  /** The page's clock as the frame began, in ms: the moment the frame is a picture of. */
  t: number
  /** Where the pointer is, in px down the page; null before its first move. */
  pointer: number | null
  /** Where the foot of the shape is drawn, in px down the page, and the box its body takes up. */
  foot: number
  body: Box
  /** `window.__arch3d.layerMotion.active()`: a release, or a course back, runs. */
  active: boolean
  /** `window.__arch3d.layerCarry.pull()`. */
  pull: { toward: 1 | -1; share: number; pastEnd: boolean; rung: number } | null
  /** Each `carry-plate`: a layer to be, or the layer whose sheet it lies on, and how strongly it is drawn, 0 to 1. */
  plates: Array<{ toBe: boolean; layer: string; strength: number }>
  /** The plates that have let go and are still drawn (`carry-leaving`), and those of the layer the pull is toward (`carry-ahead`), as `plates`. */
  leaving: Array<{ toBe: boolean; layer: string; strength: number }>
  ahead: Array<{ toBe: boolean; layer: string; strength: number }>
  outlines: number
  /** The outlines of a place left that are drawn (the travel's mark, which a carry never shows). */
  placesLeft: number
  /** The large words and their box; null while they are not on the stage. */
  words: string | null
  wordsBox: Box | null
  /**
   * For each connector of the shape: how far its line's end at the shape is drawn from where the shape as drawn
   * has it, in px down the page (the document's route's end, raised as far as the body is over its place).
   */
  connectorsOff: number[]
  /** The document is the one the film began with, and how many undo steps there are. */
  sameDocument: boolean
  undoSteps: number
}

/** Where the middle of the shape's body is on the page, or where it would be so many layers up. */
const middleOf = (page: Page, layersUp = 0) =>
  page.evaluate(
    ([label, layersUp]) => {
      const { bridge, useDoc } = window.__arch3d
      const doc = useDoc.getState().doc
      const node = Object.values(doc.nodes as Record<string, { id: string; label: string; size: { height: number } }>).find((one) => one.label === label)!
      const { camera, gl, scene } = bridge.root
      const p = scene.getObjectByName(`node:${node.id}`).getWorldPosition(camera.position.clone())
      p.y += node.size.height / 2 + layersUp * doc.settings.layerSpacing
      p.project(camera)
      const box = gl.domElement.getBoundingClientRect()
      return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height }
    },
    [SHAPE, layersUp] as const,
  ) as Promise<{ x: number; y: number }>

/** Starts the film's reader in the page: one row at every frame the stage draws, kept while `window.__feelFilm.on` says so. */
const startReader = (page: Page) =>
  page.evaluate(async (label) => {
    const { bridge, useDoc } = window.__arch3d
    const { layerElevation } = await import(/* @vite-ignore */ '/src/model/layers.ts' as string)
    const { nodeBaseY } = await import(/* @vite-ignore */ '/src/model/geometry.ts' as string)
    const { getRoutes } = await import(/* @vite-ignore */ '/src/geometry/routing.ts' as string)
    const began = useDoc.getState().doc
    const id = Object.values(began.nodes as Record<string, { id: string; label: string }>).find((one) => one.label === label)!.id
    const film = { rows: [] as unknown[], on: false }
    ;(window as unknown as { __feelFilm: typeof film }).__feelFilm = film
    let pointer: number | null = null
    window.addEventListener('pointermove', (event) => (pointer = event.clientY), true)
    // When the frame in hand began: a frame that takes long to draw (a plate's first) is still a picture of that moment.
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
      const node = doc.nodes[id]
      const onPage = (x: number, y: number, z: number) => {
        const p = camera.position.clone().set(x, y, z).project(camera)
        return { x: canvas.left + ((p.x + 1) / 2) * canvas.width, y: canvas.top + ((1 - p.y) / 2) * canvas.height }
      }
      const at = scene.getObjectByName(`node:${id}`).getWorldPosition(camera.position.clone())
      const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [0, node.size.height].map((up: number) => onPage(at.x + (x * node.size.width) / 2, at.y + up, at.z + (z * node.size.depth) / 2))))
      const sheets = doc.layers.map((layer: { id: string; name: string }) => ({ name: layer.name, height: layerElevation(doc, layer.id) as number }))
      const plates: Array<{ toBe: boolean; layer: string; strength: number }> = []
      const ahead: typeof plates = []
      const leaving: typeof plates = []
      let outlines = 0
      let placesLeft = 0
      type Drawn = { name: string; visible: boolean; position: { y: number }; userData: { toBe?: boolean }; parent: { visible: boolean } | null; children: Array<{ name: string; material: { opacity: number } }> }
      scene.traverse((o: Drawn) => {
        if (o.name === 'carry-plate' || ((o.name === 'carry-ahead' || o.name === 'carry-leaving') && o.visible))
          (o.name === 'carry-plate' ? plates : o.name === 'carry-ahead' ? ahead : leaving).push({
            toBe: o.userData.toBe === true,
            layer: sheets.reduce((best: (typeof sheets)[number], sheet: (typeof sheets)[number]) => (Math.abs(sheet.height - o.position.y) < Math.abs(best.height - o.position.y) ? sheet : best)).name,
            // The frame's line is drawn at the plate's strength; the wash at that share of its own.
            strength: o.children.find((part) => part.name === 'carry-frame')?.material.opacity ?? 0,
          })
        if (o.name === 'carry-outline') outlines += 1
        if (o.name === 'travel-outline' && o.parent?.visible) placesLeft += 1
      })
      // The connectors as they are DRAWN: of each line's pieces, the end that stands nearest on the plan to where the
      // document's route meets the shape (a carried shape moves only up and down, so that place on the plan stays).
      const rise = at.y - (nodeBaseY(doc, node) as number)
      const routes = getRoutes(doc) as Map<string, { points: Array<{ x: number; y: number; z: number }> }>
      type Line = { visible: boolean; name: string; matrixWorld: unknown; geometry?: { instanceCount?: number; getAttribute?: (name: string) => { count: number } | undefined } }
      const connectorsOff = Object.values(doc.edges as Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }>)
        .filter((edge) => edge.source.nodeId === id || edge.target.nodeId === id)
        .map((edge) => {
          const points = routes.get(edge.id)!.points
          const end = edge.source.nodeId === id ? points[0] : points[points.length - 1]
          let nearest = { away: Infinity, height: end.y }
          const vertex = camera.position.clone()
          scene.getObjectByName(`edge:${edge.id}`)?.traverse((o: Line) => {
            if (!o.visible || o.name.startsWith('tie')) return
            for (const ends of [o.geometry?.getAttribute?.('instanceStart'), o.geometry?.getAttribute?.('instanceEnd')]) {
              for (let piece = 0; ends && piece < Math.min(ends.count, o.geometry?.instanceCount ?? ends.count); piece++) {
                vertex.fromBufferAttribute(ends, piece).applyMatrix4(o.matrixWorld)
                const away = Math.hypot(vertex.x - end.x, vertex.z - end.z)
                if (away < nearest.away) nearest = { away, height: vertex.y }
              }
            }
          })
          return onPage(end.x, nearest.height, end.z).y - onPage(end.x, end.y + rise, end.z).y
        })
      const pull = window.__arch3d.layerCarry.pull()
      const says = document.querySelector<HTMLElement>('[data-testid="layer-carry-says"]')
      const box = says?.parentElement?.getBoundingClientRect()
      const shown = box !== undefined && box.width > 0 && box.right > 0 && box.bottom > 0
      return {
        t: frameBegan,
        pointer,
        foot: onPage(at.x, at.y, at.z).y,
        body: { left: Math.min(...corners.map((c) => c.x)), right: Math.max(...corners.map((c) => c.x)), top: Math.min(...corners.map((c) => c.y)), bottom: Math.max(...corners.map((c) => c.y)) },
        active: window.__arch3d.layerMotion.active(),
        // Without the plan ahead: a row keeps what it checks.
        pull: pull && { toward: pull.toward, share: pull.share, pastEnd: pull.pastEnd, rung: pull.rung },
        plates,
        leaving,
        ahead,
        outlines,
        placesLeft,
        words: shown ? says!.innerText.replace(/\s+/g, ' ').trim() : null,
        wordsBox: shown ? { left: box.left, right: box.right, top: box.top, bottom: box.bottom } : null,
        connectorsOff,
        sameDocument: doc === began,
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
  }, SHAPE)

const filmOn = (page: Page) => page.evaluate(() => Object.assign((window as unknown as { __feelFilm: { rows: unknown[]; on: boolean } }).__feelFilm, { rows: [], on: true }))
/** The film's rows, one for each frame: the stage draws a frame in more than one pass, and the last pass is the picture. */
async function filmOff(page: Page): Promise<Row[]> {
  const rows = (await page.evaluate(() => Object.assign((window as unknown as { __feelFilm: { rows: unknown[]; on: boolean } }).__feelFilm, { on: false }).rows)) as Row[]
  return rows.filter((row, i) => row.t !== rows[i + 1]?.t)
}

/** How long a release takes, in ms, and the greatest share of a jump it covers in one ms (the app's own numbers, served by the page's dev server). */
const releaseOf = (page: Page) =>
  page.evaluate(async () => {
    const { RELEASE_MS, RELEASE_SPEED_MOST } = await import(/* @vite-ignore */ '/src/scene/layerCarry/feel.ts' as string)
    return { ms: RELEASE_MS, speedMost: RELEASE_SPEED_MOST }
  }) as Promise<{ ms: number; speedMost: number }>

const layerNames = (page: Page) => page.evaluate(() => window.__arch3d.useDoc.getState().doc.layers.map((layer: { name: string }) => layer.name)) as Promise<string[]>
const layerOfShape = (page: Page) =>
  page.evaluate((label) => {
    const doc = window.__arch3d.useDoc.getState().doc
    const node = Object.values(doc.nodes as Record<string, { label: string; layerId: string }>).find((one) => one.label === label)!
    return doc.layers.find((layer: { id: string }) => layer.id === node.layerId).name
  }, SHAPE) as Promise<string>
const atRest = (page: Page) => page.waitForFunction(() => !window.__arch3d.layerMotion.active())

/** Selects the shape with a click, then presses it with Shift held. The button and Shift stay down. */
async function press(page: Page): Promise<{ x: number; y: number }> {
  const at = await middleOf(page)
  await page.mouse.click(at.x, at.y)
  await page.waitForTimeout(300)
  await page.keyboard.down('Shift')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  return at
}

/** Walks the pointer from so many px up the page to so many, `MOVE_PX` a move, letting the page draw between two moves. */
async function walk(page: Page, at: { x: number; y: number }, from: number, to: number): Promise<void> {
  const way = to > from ? 1 : -1
  for (let up = from + way * MOVE_PX; way * (to - up) >= 0; up += way * MOVE_PX) {
    await page.mouse.move(at.x, at.y - up)
    await page.evaluate(() => new Promise((next) => requestAnimationFrame(next)))
  }
}

const overlap = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/**
 * The frames of a film in which a connector of the shape did not end at the shape as drawn. The connectors are
 * drawn again by the frame after the one that moved the shape, so an end may stand the body's last step behind
 * it; 1.5 px more for a line that the stage keeps clear of a sheet it would lie on, and a twentieth of the way
 * the shape has come: a line stops an arrowhead short of the shape, and where it slopes that end is a little lower.
 */
function connectorsLeftBehind(rows: Row[], comeOf: (row: Row) => number): string[] {
  const behind: string[] = []
  // The first frame too: a film begins with the shape at rest in a hand, so it has no step behind it (the frame
  // of a letting go is the one in which the document changes under the shape).
  for (let i = 0; i < rows.length; i++) {
    const allowed = Math.abs(rows[i].foot - (rows[i - 1] ?? rows[i]).foot) + 1.5 + Math.abs(comeOf(rows[i])) * 0.05
    const off = Math.max(...rows[i].connectorsOff.map(Math.abs))
    if (off > allowed) behind.push(`frame ${i}: an end stands ${off.toFixed(1)} px from the shape (${allowed.toFixed(1)} px allowed)`)
  }
  return behind
}

type Sheet = Row['plates'][number]
const sameSheet = (a: Sheet, b: Sheet): boolean => (a.toBe ? b.toBe : !b.toBe && a.layer === b.layer)

/**
 * The frames of a hint (every row with its one `carry-plate`) in which a sheet of the carry changed at once, and
 * how often another layer took the shape. No plate comes on whole in one frame. THE LAYER AHEAD WARMS with the
 * pull (`carry-ahead`), so the layer that takes the shape shows before the layer in hand lets go; and the plate's
 * change is spread over the time of the flight: in the frame in which another layer takes
 * the shape the plate that let go is still drawn, and the new one comes on from where it was warmed to by no more
 * than the time gone allows (a frame is drawn between the moment it began and the moment the next one began).
 * AND NO SHEET GOES AT ONCE: whatever was drawn in a frame is drawn in the next no fainter than the time gone, or
 * a pull of that many px, allows (the sheet a shape comes BACK to is warm, and must not fall to come on again).
 */
function sheetsChangedAtOnce(hint: Row[], releaseMs: number, where: (i: number) => string): { sudden: string[]; taken: number } {
  const sudden: string[] = []
  let taken = 0
  for (let i = 1; i < hint.length - 1; i++) {
    const [plate] = hint[i].plates
    const [before] = hint[i - 1].plates
    const takes = !sameSheet(plate, before)
    const gone = hint[i + 1].t - hint[i - 1].t
    const warmedTo = hint[i - 1].ahead.find((one) => sameSheet(one, plate))?.strength ?? 0
    if (takes) taken += 1
    if (takes && warmedTo < 0.5) sudden.push(`${where(i)}: the layer that takes the shape was warmed to ${warmedTo.toFixed(2)} only before it did`)
    if (takes && hint[i].leaving.length === 0 && gone < releaseMs) sudden.push(`${where(i)}: the plate that let go is not drawn`)
    const came = plate.strength - (takes ? warmedTo : before.strength)
    if (came > gone / releaseMs + 0.02) sudden.push(`${where(i)}: the plate came on by ${came.toFixed(2)} in ${gone.toFixed(0)} ms`)
    // And the layer ahead itself warms with the hand: by no more in a frame than a pull of that many px could.
    for (const warm of hint[i].ahead) {
      const was = [...hint[i - 1].ahead, ...hint[i - 1].leaving, before].find((one) => sameSheet(one, warm))?.strength ?? 0
      if (warm.strength - was > 0.35) sudden.push(`${where(i)}: the layer ahead came on by ${(warm.strength - was).toFixed(2)} in one frame`)
    }
    const drawn = [...hint[i].plates, ...hint[i].ahead, ...hint[i].leaving]
    for (const was of [...hint[i - 1].plates, ...hint[i - 1].ahead, ...hint[i - 1].leaving]) {
      const fell = was.strength - (drawn.find((one) => sameSheet(one, was))?.strength ?? 0)
      if (fell > Math.max(gone / releaseMs, 0.35) + 0.02) sudden.push(`${where(i)}: the sheet of ${was.toBe ? 'a layer to be' : was.layer} fell by ${fell.toFixed(2)} in ${gone.toFixed(0)} ms`)
    }
  }
  return { sudden, taken }
}

test.describe('a shape carried to another layer comes with the hand, held by its layer as in jelly', () => {
  test('follows a slow hand in every frame, up and down, with no jump but the release; the held layer is lit and named throughout; nothing is written', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const layers = await layerNames(page)
    const release = await releaseOf(page)
    await startReader(page)

    const at = await press(page)
    await filmOn(page)
    await walk(page, at, 0, WALK_PX)
    await walk(page, at, WALK_PX, 0)
    await walk(page, at, 0, -WALK_PX)
    await page.waitForTimeout(300)
    const rows = await filmOff(page)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.keyboard.up('Shift')

    /** How far up the page the pointer is from the press, and the shape from where it stood. */
    const hand = (row: Row): number => at.y - (row.pointer ?? at.y)
    const shape = (row: Row): number => rows[0].foot - row.foot
    const begun = rows.findIndex((row) => Math.abs(hand(row)) >= 3)
    // A frame for every move of the pointer, or nearly: 300 moves.
    expect(rows.length).toBeGreaterThan(250)

    // (i) From 3 px on: wherever the pointer went along the stack the shape went the same way, in that frame or the
    // next (a move of the pointer that came while a frame was drawn is in the next), unless a release ran or the
    // hand is past an end of the stack, where the shape slows to a stop but never goes the other way.
    const stood: string[] = []
    for (let i = begun + 1; i < rows.length - 1; i++) {
      const handWent = hand(rows[i]) - hand(rows[i - 1])
      if (handWent === 0) continue
      const way = Math.sign(handWent)
      const went = (shape(rows[i]) - shape(rows[i - 1])) * way
      const wentNext = (shape(rows[i + 1]) - shape(rows[i])) * way
      const released = rows[i - 1].active || rows[i].active || rows[i + 1].active
      const pastEnd = rows[i].pull?.pastEnd === true || rows[i - 1].pull?.pastEnd === true
      if (pastEnd ? went < -0.01 : !released && went <= 0.001 && wentNext <= 0.001) stood.push(`frame ${i} at ${hand(rows[i])} px: the hand went ${handWent} px, the shape ${went.toFixed(3)} then ${wentNext.toFixed(3)}`)
    }
    expect(stood, 'frames in which the hand moved and the shape did not come').toEqual([])
    // And it did come: a good part of the way, both ways.
    expect(Math.max(...rows.map(shape))).toBeGreaterThan(100)
    expect(Math.min(...rows.map(shape))).toBeLessThan(-100)

    // (ii) No step of the shape greater than the pointer's own in that frame and the one before, and 1 px; while
    // a release runs, that and the release's greatest speed over the frame's time, of the jump that release made.
    const releases: Array<{ from: number; to: number }> = []
    rows.forEach((row, i) => {
      if (row.active && !rows[i - 1]?.active) releases.push({ from: i, to: rows.length })
      if (!row.active && rows[i - 1]?.active) releases[releases.length - 1].to = i
    })
    const jumpOf = (i: number): number => {
      const run = releases.find((one) => i >= one.from && i <= one.to)
      return run ? Math.abs(shape(rows[Math.min(run.to, rows.length - 1)]) - shape(rows[Math.max(run.from - 1, 0)])) : 0
    }
    const jumped: string[] = []
    for (let i = 2; i < rows.length; i++) {
      const step = Math.abs(shape(rows[i]) - shape(rows[i - 1]))
      const handStep = Math.abs(hand(rows[i]) - hand(rows[i - 1])) + Math.abs(hand(rows[i - 1]) - hand(rows[i - 2]))
      const frameMs = Math.max(rows[i].t - rows[i - 1].t, rows[i - 1].t - rows[i - 2].t)
      // A release's jump is read from the rows, which the hand moved in meanwhile: a seventh more than they say.
      const flown = rows[i].active || rows[i - 1].active ? release.speedMost * frameMs * jumpOf(i) * 1.15 : 0
      if (step > handStep + 1 + flown) jumped.push(`frame ${i} at ${hand(rows[i])} px: a step of ${step.toFixed(1)} px (the hand ${handStep} px, a release ${flown.toFixed(1)} px, ${frameMs.toFixed(0)} ms)`)
    }
    expect(jumped, 'frames in which the shape jumped').toEqual([])
    // Every release from one layer to the next is seen: three frames or more, and four of them in this walk at the least.
    const hops = releases.filter((run) => rows[run.from - 1]?.pull && rows[run.from - 1].pull?.rung !== rows[Math.min(run.from + 1, rows.length - 1)].pull?.rung)
    expect(hops.length).toBeGreaterThanOrEqual(4)
    for (const run of hops) expect(run.to - run.from, `the release at ${hand(rows[run.from])} px`).toBeGreaterThanOrEqual(3)

    // (iii) From the choice to the end every frame has one plate, on the layer that holds the shape, and one
    // outline; the words never name another layer than the plate's, never lie over the shape, and stay where they stand.
    const chosen = rows.findIndex((row) => row.plates.length > 0)
    expect(Math.abs(hand(rows[chosen]))).toBeLessThanOrEqual(14)
    const hint = rows.slice(chosen)
    const wrong: string[] = []
    hint.forEach((row, i) => {
      const where = `frame ${chosen + i} at ${hand(row)} px`
      if (row.plates.length !== 1 || row.outlines !== 1) return wrong.push(`${where}: ${row.plates.length} plates, ${row.outlines} outlines`)
      const [plate] = row.plates
      const rung = row.pull?.rung ?? -1
      const held = rung === 0 || rung === layers.length + 1 ? 'a layer to be' : layers[rung - 1]
      const lit = plate.toBe ? 'a layer to be' : plate.layer
      if (lit !== held) wrong.push(`${where}: the plate is on ${lit}, the shape is held by ${held}`)
      if (row.words !== null && !row.words.includes(plate.toBe ? 'new layer' : plate.layer)) wrong.push(`${where}: the plate is on ${lit}, the words say "${row.words}"`)
      if (row.wordsBox && overlap(row.wordsBox, row.body)) wrong.push(`${where}: the words lie over the shape`)
    })
    expect(wrong, 'frames in which the hint was not whole or not true').toEqual([])
    const worded = hint.filter((row) => row.wordsBox !== null)
    expect(worded.length).toBeGreaterThan(hint.length - 12)
    const besideTheShape = worded.map((row) => (row.wordsBox!.right <= row.body.left ? row.wordsBox!.right : row.wordsBox!.left))
    expect(Math.max(...besideTheShape) - Math.min(...besideTheShape)).toBeLessThanOrEqual(8)
    expect(new Set(worded.map((row) => row.wordsBox!.right <= row.body.left)).size).toBe(1)
    // No sheet of the carry comes on or goes whole in one frame, and the layer that takes the shape was warm before it did.
    const { sudden, taken } = sheetsChangedAtOnce(hint, release.ms, (i) => `frame ${chosen + i} at ${hand(hint[i])} px`)
    expect(sudden, 'frames in which a sheet came on or went at once').toEqual([])
    expect(taken).toBeGreaterThanOrEqual(6)
    // Once the last flight is over the held layer's plate is whole and the one that let go is gone.
    expect([hint[hint.length - 1].plates[0].strength, hint[hint.length - 1].leaving]).toEqual([1, []])
    // Each layer of the walk was named: its own, the one above, the one below, and a layer to be at both ends.
    expect([...new Set(worded.map((row) => row.words))].sort()).toEqual(['A new layer will be created here', 'Moves to Data', 'Moves to Experience', 'Stays on Services'])

    // (iv) THE CONNECTORS GO WITH THE SHAPE: in every frame each of its five ends at the shape as drawn.
    expect(rows[0].connectorsOff).toHaveLength(5)
    expect(connectorsLeftBehind(rows, shape), 'frames in which a connector did not end at the shape').toEqual([])

    // (v) Nothing was written while the button was down.
    expect(rows.every((row) => row.sameDocument && row.undoSteps === 0)).toBe(true)
    expect(errors).toEqual([])
  })

  test('there and back over one edge, twice: the sheet the shape comes back to comes on from where it was warmed to, and none goes at once', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const release = await releaseOf(page)
    await startReader(page)

    // The layer above takes the shape at 44 px on the way up; its own takes it back at 28 px on the way down.
    const at = await press(page)
    await filmOn(page)
    await walk(page, at, 0, 60)
    for (let time = 0; time < 2; time++) {
      await walk(page, at, 60, 10)
      await walk(page, at, 10, 60)
    }
    await page.waitForTimeout(300)
    const rows = await filmOff(page)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.keyboard.up('Shift')

    const chosen = rows.findIndex((row) => row.plates.length > 0)
    const hint = rows.slice(chosen)
    expect(hint.every((row) => row.plates.length === 1)).toBe(true)
    const { sudden, taken } = sheetsChangedAtOnce(hint, release.ms, (i) => `frame ${chosen + i} at ${at.y - (hint[i].pointer ?? at.y)} px`)
    expect(sudden, 'frames in which a sheet came on or went at once').toEqual([])
    expect(taken).toBe(5)
    expect(connectorsLeftBehind(rows, (row) => rows[0].foot - row.foot), 'frames in which a connector did not end at the shape').toEqual([])
    expect(errors).toEqual([])
  })

  test('after the letting go nothing is seen twice: on the layer it stays, a little short it settles, and Escape springs it back', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    await startReader(page)
    const letGo = async (): Promise<Row[]> => {
      await filmOn(page)
      await page.mouse.up()
      await page.keyboard.up('Shift')
      await page.waitForTimeout(700)
      return filmOff(page)
    }
    /** How far over the place it ends at the shape is drawn in each frame, in px up the page (below 0: under it). */
    const over = (rows: Row[]): number[] => rows.map((row) => rows[rows.length - 1].foot - row.foot)

    // Let go on the sheet of the layer above: the shape stays where it stands, with no mark of a place left.
    let at = await press(page)
    const sheet = await middleOf(page, 1)
    await page.mouse.move(at.x, at.y - 30, { steps: 3 })
    await page.mouse.move(sheet.x, sheet.y, { steps: 4 })
    await atRest(page)
    const onTheLayer = await letGo()
    expect(await layerOfShape(page)).toBe('Experience')
    expect(Math.max(...over(onTheLayer).map(Math.abs))).toBeLessThanOrEqual(2)
    expect(onTheLayer.every((row) => row.placesLeft === 0)).toBe(true)
    // Its connectors stay with it: from the first frame of the new document they end at the shape where it stands.
    expect(connectorsLeftBehind(onTheLayer, () => 0), 'frames after the letting go in which a connector did not end at the shape').toEqual([])
    // Within half a second nothing is on its way any more (a stage at rest draws no frame, so the page is asked too).
    // Drawn in software the film's first frame is one the stage drew about 0.3 s before the page heard of the letting
    // go: there the half second is counted from the first frame that shows something on its way.
    const onItsWay = onTheLayer.filter((row) => row.active)
    const began = (await drawnInSoftware(page)) ? onItsWay[0] : onTheLayer[0]
    expect(onItsWay.every((row) => row.t - began.t <= 500)).toBe(true)
    expect(await page.evaluate(() => window.__arch3d.layerMotion.active())).toBe(false)
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => layerOfShape(page)).toBe('Services')
    await atRest(page)

    // Let go at 50 px, held by the layer above and short of it: it settles the rest, toward the layer in every step.
    at = await press(page)
    await page.mouse.move(at.x, at.y - 30, { steps: 3 })
    await page.mouse.move(at.x, at.y - 50, { steps: 2 })
    await atRest(page)
    const short = await letGo()
    expect(await layerOfShape(page)).toBe('Experience')
    const toGo = over(short).map((px) => -px)
    expect(toGo[0]).toBeGreaterThan(4)
    expect(toGo[0]).toBeLessThan(20)
    toGo.slice(1).forEach((left, i) => expect(left, `frame ${i + 1}`).toBeLessThanOrEqual(toGo[i] + 0.05))
    expect(short.every((row) => row.placesLeft === 0)).toBe(true)
    // Its connectors settle with it: the document's new routes, lowered as far as the shape is still short of its layer.
    expect(connectorsLeftBehind(short, () => 0), 'frames of the settling in which a connector did not end at the shape').toEqual([])
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => layerOfShape(page)).toBe('Services')
    await atRest(page)

    // Escape at 100 px: the shape springs back to its place in the document and passes it by an eighth of the way
    // (so that a room sees it settle), and by 12 px at the most.
    const undoSteps = () => page.evaluate(() => window.__arch3d.useDoc.getState().past.length as number)
    const stepsBefore = await undoSteps()
    at = await press(page)
    await page.mouse.move(at.x, at.y - 30, { steps: 3 })
    await page.mouse.move(at.x, at.y - 100, { steps: 4 })
    await atRest(page)
    await filmOn(page)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(700)
    const escaped = await filmOff(page)
    await page.mouse.up()
    await page.keyboard.up('Shift')
    const back = over(escaped)
    expect(back[0]).toBeGreaterThan(40)
    expect(Math.min(...back)).toBeGreaterThanOrEqual(-Math.min(back[0] * 0.14, 12.5))
    expect(Math.min(...back)).toBeLessThan(-back[0] * 0.05)
    expect(escaped[escaped.length - 1].plates).toEqual([])
    expect(escaped[escaped.length - 1].active).toBe(false)
    expect([await layerOfShape(page), await undoSteps()]).toEqual(['Services', stepsBefore])
    expect(errors).toEqual([])
  })
})
