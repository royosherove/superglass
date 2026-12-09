// The parts of the README's film (../record-readme-film.mjs) that are no storyboard: the hand at a film's pace,
// what is read of the page between two acts (where a shape and its name stand, which shapes are marked and what a
// shape holds inside, what the list leads with, whether the view rests and where it looks, what lies over the
// stage, what the flow has carried), the pictures and the GIF. It holds no name of a shape and no key of a scene.
// The film's form is ./readme-film-form.mjs.
import { inflateSync } from 'node:zlib'
import gifenc from 'gifenc'
import { FILM } from './readme-film-form.mjs'
import { keysFor, pressCommand } from './tutorials-keys.mjs'
import { holds, standsStill } from './tutorials-page.mjs'

const { GIFEncoder, quantize, applyPalette } = gifenc

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * The hand's pace, in milliseconds: the pointer's way to what it presses, one step of that way, and how long a
 * button or a key is held down. While a film is taken the page answers each act a little late, so on the film a
 * glide lasts about 0.4 s, a press 0.1 s and a key 0.15 s.
 */
const PACE = { glide: 300, step: 30, press: 40 }

/* ------------------------------------------------------------ read of the page */

/** How many frames running the view must be the same to be at rest: a fifth of a second at sixty a second. */
const FRAMES_AT_REST = 12

/** The view in numbers, read in the page: where the camera stands, which way it looks and how near it is. */
const VIEW = () => {
  const camera = window.__app.bridge.root.camera
  return [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.zoom]
}

/**
 * Waits until the view stands still: no diagram is on its way and the camera is where it was, `limit`
 * milliseconds at the most. A change of view glides for up to a second, and a place read before it has ended is
 * where the thing stood. Answers whether it came to rest.
 */
export const viewRests = (page, limit = 6000) =>
  standsStill(page, `() => (window.__app.useUI.getState().diagramTransition !== null ? String(performance.now()) : (${VIEW})().map((n) => n.toFixed(3)).join(' '))`, null, FRAMES_AT_REST, limit)

/** The view as the page holds it now, for `sameView`. */
export const viewStands = (page) => page.evaluate(VIEW)

/** Whether two readings of the view are of one view: none of its numbers differs by a hundredth. */
export const sameView = (one, other) => one.every((n, i) => Math.abs(n - other[i]) < 0.01)

/**
 * The drawing as the page holds it, of the diagram that is open: the view, the stage's place in the window, how
 * far apart the layers stand, the name of the layer in hand, the id of the diagram that is open inside a shape
 * (null at the top), each shape
 * with its name, its kind, its layer and how high that layer stands, where its middle stands on the page, the box
 * in which the page draws its name (null where it draws none) and how many shapes the diagram inside it holds
 * (null where it has none), each connector by the names of its two ends, and the names of the shapes that are
 * marked.
 */
export const drawingOn = (page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    const doc = useDoc.getState().doc
    const { camera, scene, gl } = bridge.root
    camera.updateMatrixWorld()
    const stage = gl.domElement.getBoundingClientRect()
    const onPage = (world) => {
      const at = world.project(camera)
      return { x: stage.left + ((at.x + 1) / 2) * stage.width, y: stage.top + ((1 - at.y) / 2) * stage.height }
    }
    const seen = (object) => {
      for (let one = object; one; one = one.parent) if (!one.visible) return false
      return true
    }
    /** A name is drawn by the shape's own words or, where those would be too small to read, by a plate of the page's size: `name:<id>`, whose box is in the stage's px. */
    const nameBox = (id, body) => {
      const plate = scene.getObjectByName(`name:${id}`)
      const box = plate && seen(plate) ? plate.userData.box : null
      if (box) return { left: stage.left + box.x, top: stage.top + box.y, right: stage.left + box.x + box.width, bottom: stage.top + box.y + box.height }
      let found = null
      body.traverse((words) => {
        if (typeof words.text !== 'string' || !seen(words) || words.fillOpacity === 0) return
        words.geometry.computeBoundingBox()
        const { min, max } = words.geometry.boundingBox
        for (const x of [min.x, max.x])
          for (const y of [min.y, max.y]) {
            const at = onPage(words.localToWorld(camera.position.clone().set(x, y, 0)))
            found = found ? { left: Math.min(found.left, at.x), top: Math.min(found.top, at.y), right: Math.max(found.right, at.x), bottom: Math.max(found.bottom, at.y) } : { left: at.x, top: at.y, right: at.x, bottom: at.y }
          }
      })
      return found
    }
    const shape = (node) => {
      const body = scene.getObjectByName(`node:${node.id}`)
      const stands = body?.getWorldPosition(camera.position.clone())
      const within = doc.diagrams?.[node.explodesTo]
      return {
        name: node.label,
        concept: node.concept ?? null,
        layer: doc.layers.find((layer) => layer.id === node.layerId)?.name ?? null,
        up: stands?.y ?? null,
        at: stands ? onPage(stands) : null,
        named: body ? nameBox(node.id, body) : null,
        holds: within ? Object.keys(within.nodes).length : null,
      }
    }
    return {
      view: useUI.getState().viewMode,
      stage: { x: stage.left, y: stage.top, width: stage.width, height: stage.height },
      spread: doc.settings.layerSpacing,
      inHand: doc.layers.find((layer) => layer.id === useUI.getState().activeLayerId)?.name ?? null,
      inside: doc.openDiagramId ?? null,
      shapes: Object.values(doc.nodes).map(shape),
      connectors: Object.values(doc.edges).map((edge) => `${doc.nodes[edge.source.nodeId]?.label} to ${doc.nodes[edge.target.nodeId]?.label}`),
      marked: [...useUI.getState().selection.nodeIds].map((id) => doc.nodes[id]?.label),
    }
  })

/**
 * The boxes of what lies over the stage, in the window's px: the bars that the page floats on it, found as the
 * app itself finds them, and the recorder's caps where it has drawn any.
 */
export const barsOn = (page) =>
  page.evaluate(() => {
    const stage = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
    return [...document.querySelectorAll('[role="toolbar"], [data-stage-bar], #clip-caps')]
      .map((bar) => bar.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0 && box.left < stage.right && box.right > stage.left && box.top < stage.bottom && box.bottom > stage.top)
      .map((box) => ({ left: box.left, top: box.top, right: box.right, bottom: box.bottom }))
  })

/** Waits until a diagram stands open inside a shape and is no longer on its way there; false where none came. */
export const insideOpens = (page) => holds(page, () => window.__app.useUI.getState().diagramTransition === null && !!window.__app.useDoc.getState().doc.openDiagramId)

/** Waits until the list of commands and shapes is open; false where it did not open. */
export const listOpens = (page) => holds(page, () => window.__app.useUI.getState().dialog === 'palette')

/** How long the open list is given to lead with a row once a word is typed, in milliseconds. */
const LIST_SORTS = 600

/** Whether the open list leads with a command's row: the row that Enter would run. Waits `LIST_SORTS` for it at the most. */
export const listLeadsWith = (page, command) =>
  holds(page, (id) => document.querySelector('[role="dialog"] [role="option"][aria-selected="true"], [role="dialog"] [data-active][data-command]')?.getAttribute('data-command') === id, command, LIST_SORTS)

/** How many rows the open list shows: all it has found, or the first of them where it has found more than it shows. */
export const listRows = (page) => page.evaluate(() => document.querySelectorAll('[role="dialog"] [role="option"]').length)

/** Waits until a name is open for typing, and answers it as it stands in its field; null where none opened. */
export const nameOpens = async (page) => ((await holds(page, () => document.activeElement instanceof HTMLTextAreaElement)) ? page.evaluate(() => document.activeElement.value) : null)

/**
 * The data flow as the page holds it: whether it plays, how many packets were sent since it began, how many of
 * them made their whole way, and how many each shape has handled (sent or taken), by the shapes' names.
 */
export const flowOn = (page) =>
  page.evaluate(() => {
    const { useDoc, sim } = window.__app
    const { playing, stats } = sim.useSim.getState()
    return { playing, sent: stats.emitted, through: stats.delivered, handled: Object.fromEntries(Object.values(useDoc.getState().doc.nodes).map((node) => [node.label, stats.perNode[node.id] ?? 0])) }
  })

/** The way the view looks, in degrees: `round` the upright axis and `down` under the level. A turn of the view changes them, a pan or a zoom does not. */
export const viewLooks = (page) =>
  page.evaluate(() => {
    const { camera } = window.__app.bridge.root
    const way = camera.getWorldDirection(camera.position.clone())
    return { round: (Math.atan2(way.x, way.z) * 180) / Math.PI, down: (Math.asin(-way.y) * 180) / Math.PI }
  })

/* ------------------------------------------------------------------- the hand */

/**
 * A hand on a page: a pointer that glides and presses, and keys whose caps the page shows (the tutorials'
 * recorder draws both into a page: `overlay` of ./tutorials-clip.mjs). `from`: where the pointer waits first.
 */
export function handOn(page, from) {
  let at = from
  /** The pointer's way to a place lasts `lasts` by the clock, however long the page takes over each step: a busy machine gives fewer steps, not a longer film. */
  const move = async (to, lasts = PACE.glide) => {
    if (to.x === at.x && to.y === at.y) return
    const start = at
    const from = Date.now()
    for (let t = 0; t < 1; ) {
      await sleep(PACE.step)
      t = Math.min(1, (Date.now() - from) / lasts)
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      await page.mouse.move(start.x + (to.x - start.x) * eased, start.y + (to.y - start.y) * eased)
    }
    at = to
  }
  /** The single key that the page gives for a command, asked once for each: a film presses one key many times, and each question costs the film a moment. */
  const alone = new Map()
  const keyAlone = async (command) => {
    if (!alone.has(command)) alone.set(command, (await keysFor(page, command)).find((chord) => chord.length === 1))
    return alone.get(command)
  }
  /** The caps of a chord as the app writes them, told to the page before the key goes down. */
  const caps = (chord) => page.evaluate((key) => window.__clip.expect(window.__app.tutorials.caps(key)), chord)
  return {
    waits: () => page.mouse.move(at.x, at.y),
    /** The pointer glides to a place and presses nothing. */
    goes: (to) => move(to),
    /** The pointer glides to a place and presses there; where it stands there already, it presses at once. */
    press: async (to) => {
      await move(to)
      await page.mouse.down()
      await sleep(PACE.press)
      await page.mouse.up()
    },
    /** A drag of `by` with the right button, from where the pointer is, in `lasts` milliseconds. */
    dragRight: async (by, lasts) => {
      await page.mouse.down({ button: 'right' })
      await move({ x: at.x + by.x, y: at.y + by.y }, lasts)
      await page.mouse.up({ button: 'right' })
    },
    /** A command by the single key the page gives for it, with that key's cap: one key reads in a film where a chord does not. False where the page gives none. */
    runs: async (command) => {
      const key = await keyAlone(command)
      if (key === undefined) return false
      await caps(key)
      await page.keyboard.press(key.toLowerCase(), { delay: PACE.press })
      return true
    },
    /** A command that has no single key, by the first chord the page gives for it, with its caps. False where the page gives none. */
    chords: async (command) => {
      const [chord] = await keysFor(page, command)
      if (chord === undefined) return false
      await caps(chord)
      return (await pressCommand(page, command)) !== null
    },
    key: async (chord) => {
      await caps(chord)
      await page.keyboard.press(chord, { delay: PACE.press })
    },
    /** Typed text has no cap: it is seen in the field that takes it. A word is typed in one burst, as fast as the page takes its keys. */
    type: (text) => page.keyboard.type(text),
  }
}

/* ------------------------------------------------------------------ the pictures */

/**
 * Films the window while `doing` runs: a picture at each tenth of a second that the browser can give, with the
 * moment it was asked for, so that the film keeps the clock's time. Answers what `doing` answered, the pictures
 * and how long it lasted.
 */
export async function film(page, doing) {
  let over = false
  let failure = null
  const answer = doing()
    .catch((error) => void (failure = error))
    .finally(() => (over = true))
  const from = Date.now()
  const pictures = []
  for (let slot = 0; !over; slot = Math.floor(((Date.now() - from) * FILM.fps) / 1000) + 1) {
    const due = from + (slot * 1000) / FILM.fps
    if (Date.now() < due) await sleep(due - Date.now())
    const at = Date.now() - from
    pictures.push({ at, png: await page.screenshot({ type: 'png', scale: 'device', caret: 'initial' }) })
  }
  const did = await answer
  if (failure) throw failure
  return { did, pictures, lasted: Date.now() - from }
}

/** What a byte of a PNG's row is stored against: the byte to its left, the one above, their mean, or whichever of the three is nearest to left + above - both. */
function storedAgainst(filter, left, up, upLeft) {
  if (filter === 1) return left
  if (filter === 2) return up
  if (filter === 3) return (left + up) >> 1
  if (filter !== 4) return 0
  const guess = left + up - upLeft
  const toLeft = Math.abs(guess - left)
  const toUp = Math.abs(guess - up)
  const toUpLeft = Math.abs(guess - upLeft)
  return toLeft <= toUp && toLeft <= toUpLeft ? left : toUp <= toUpLeft ? up : upLeft
}

/** The pixels of a PNG as a browser writes a screenshot (eight bits a channel, with or without alpha, not interlaced), as RGBA. */
function pixelsOf(png) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const packed = []
  let width = 0
  let height = 0
  let channels = 0
  for (let at = 8; at < png.length; at += 12 + view.getUint32(at)) {
    const type = png.toString('latin1', at + 4, at + 8)
    if (type === 'IDAT') packed.push(png.subarray(at + 8, at + 8 + view.getUint32(at)))
    if (type !== 'IHDR') continue
    width = view.getUint32(at + 8)
    height = view.getUint32(at + 12)
    const [depth, colour, , , interlaced] = png.subarray(at + 16, at + 21)
    if (depth !== 8 || (colour !== 2 && colour !== 6) || interlaced !== 0) throw new Error(`A screenshot came as a PNG of another kind (depth ${depth}, colour type ${colour}, interlaced ${interlaced}).`)
    channels = colour === 6 ? 4 : 3
  }
  const rows = inflateSync(Buffer.concat(packed))
  const stride = width * channels
  const rgba = new Uint8Array(width * height * 4).fill(255)
  let above = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const filter = rows[y * (stride + 1)]
    const row = rows.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) row[x] += storedAgainst(filter, x >= channels ? row[x - channels] : 0, above[x], x >= channels ? above[x - channels] : 0)
    for (let x = 0; x < width; x++) rgba.set(row.subarray(x * channels, x * channels + 3), (y * width + x) * 4)
    above = row
  }
  return { width, height, rgba }
}

/** How many pixels the palette is found from: enough for every colour of a window, few enough to be quick. */
const SAMPLED = 1_500_000

/**
 * A film's pictures as one GIF that plays for ever. A picture that equals the one before it lengthens that one's
 * delay and adds no frame, so a still moment costs no bytes; a picture that differs carries its changed pixels
 * alone, see-through elsewhere. One palette for the whole film, found from all its pictures, so that a pixel that
 * does not change keeps its colour. Answers the file's bytes, its frames and its seconds; throws where a picture
 * is not of the film's size.
 */
export function gifOf(pictures, lasted) {
  // Two screenshots of a window that did not change are the same bytes: only the others are read.
  const changed = pictures.filter((one, i) => i === 0 || !one.png.equals(pictures[i - 1].png)).map((one) => ({ at: one.at, ...pixelsOf(one.png) }))
  const wrong = changed.find((one) => one.width !== FILM.width || one.height !== FILM.height)
  if (wrong) throw new Error(`A picture is ${wrong.width} x ${wrong.height}, and the film is ${FILM.width} x ${FILM.height}.`)

  const every = Math.max(1, Math.ceil((changed.length * FILM.width * FILM.height) / SAMPLED))
  const sample = new Uint8Array(Math.ceil((FILM.width * FILM.height) / every) * changed.length * 4)
  let filled = 0
  for (const { rgba } of changed) for (let p = 0; p < rgba.length; p += 4 * every, filled += 4) sample.set(rgba.subarray(p, p + 4), filled)
  const colours = quantize(sample.subarray(0, filled), 255, { format: 'rgb565' })
  // One more entry than the pictures use: the see-through one.
  const seeThrough = colours.length
  const palette = [...colours, [0, 0, 0]]

  const gif = GIFEncoder()
  const hundredths = (ms) => Math.round(ms / 10)
  let shown = null
  let frames = 0
  let waiting = null
  const write = (until) => {
    if (!waiting) return
    const first = frames === 0
    gif.writeFrame(waiting.pixels, FILM.width, FILM.height, { ...(first ? { palette, repeat: 0 } : { transparent: true, transparentIndex: seeThrough }), delay: (hundredths(until) - hundredths(waiting.at)) * 10, dispose: 1 })
    frames++
  }
  for (const { at, rgba } of changed) {
    const now = applyPalette(rgba, colours, 'rgb565')
    if (shown && now.every((colour, i) => colour === shown[i])) continue
    write(at)
    waiting = { at, pixels: shown ? now.map((colour, i) => (colour === shown[i] ? seeThrough : colour)) : now }
    shown = now
  }
  write(lasted)
  gif.finish()
  return { bytes: gif.bytes(), frames, seconds: hundredths(lasted) / 100 }
}
