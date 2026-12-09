#!/usr/bin/env node
// Makes the animation at the head of the README: the real app, driven by a real pointer and real keys, in four
// scenes. A small diagram is drawn flat; the view turns into 3D; two shapes are carried down to a new layer; the
// data flow is played while the view turns a little. It films the app of the checkout it stands in and writes one
// GIF (its path and its form: lib/readme-film-form.mjs).
//
//   node scripts/record-readme-film.mjs
//
// Run it again when the interface has changed. `--port <number>` serves the app on that port.
//
// A film is true or it is not written: after each scene the page is asked whether the scene happened (the shapes
// and connectors are on the drawing and none is marked, the view is 3D, the carried shapes stand on one lower
// layer, packets have arrived and the view has turned), and a run that missed one, or whose film is past a bound
// of its form, writes nothing and says in one sentence why.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { BOOT_TIMEOUT, CHROMIUM_ARGS, ROOT, startApp } from './lib/harness.mjs'
import { FILM } from './lib/readme-film-form.mjs'
import { drawingOn, film, flowDelivers, flowOn, gifOf, handOn, listLeadsWith, listOpens, nameOpens, viewLooks, viewRests } from './lib/readme-film.mjs'
import { takeSlot } from './lib/slots.mjs'
import { overlay, OVERLAY_HOOKS } from './lib/tutorials-clip.mjs'
import { byPalette, pressCommand, titleOf } from './lib/tutorials-keys.mjs'
import { appIsUp } from './lib/tutorials-page.mjs'

/** What the script refuses to do: said to the person in its one sentence. A fault of its own keeps its trace. */
class Refusal extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** Waits for a moment of the clock; one that has passed is not waited for. */
const until = (moment) => sleep(Math.max(0, moment - Date.now()))

/** The app's commands that the film runs, each by the key or the button that the page gives for it. */
const COMMANDS = { simple: 'view.shell.lean', fresh: 'file.new', flat: 'view.2d', fullSize: 'view.zoomReset', closer: 'layer.spreadLess', list: 'help.palette', further: 'view.zoomOut', play: 'flow.toggle' }
/** The command that lays a shape of a kind: its title is what the list of shapes is asked for. */
const laying = (concept) => `insert.concept.${concept}`
/** The word on the status bar's button that turns the view into 3D: the pointer presses it, so that what turns the view is seen. */
const SPATIAL_BUTTON = '3D'

/** The shapes of the film, in the order they are drawn: a kind of the app's list of shapes, and a name that every stranger knows. */
const SHAPES = [
  { concept: 'app', name: 'Web app' },
  { concept: 'service', name: 'API' },
  { concept: 'database', name: 'Database' },
]
/** The shapes that are carried down, in this order: the first to a new layer under the drawing, the next onto that same layer. A layer under the others leaves the picture calm; one above them would cover it. */
const CARRIED = [SHAPES[0].name, SHAPES[1].name]
/** How far the first carried shape is dragged down, in the window's px: past the place of a layer under the lowest, where the app makes a new one. */
const CARRY = 150
/** How far apart the layers stand at the most, in the drawing's units: at the film's size the lower layer then stands in the window. */
const SPREAD = 150
/**
 * The film's rests, in milliseconds: on the empty drawing before the first key, on the open list once its word
 * is typed, on a shape that has its name, on the finished flat drawing, on the 3D view, and after a carry.
 */
const RESTS = { empty: 1000, read: 500, named: 700, flat: 1200, spatial: 1200, carried: 800 }
/** The flow at the film's end: how long it plays at the least, in milliseconds, how many packets must have made the whole way by then, and how long the film waits for them. */
const FLOW = { least: 6500, through: 2, patience: 8000 }
/**
 * The turn of the view while the flow plays, by a drag with the right button: when after Play it begins and how
 * long it lasts, in milliseconds, and how far it goes, in degrees. The app turns the view once round for a drag as
 * long as the stage is high. Things at different heights slide against each other: two levels, not a slanted drawing.
 */
const TURN = { after: 2000, lasts: 2000, degrees: 15, atLeast: 10, atMost: 20 }
/** How much larger than on a tutorial's card the pointer and the caps are drawn: the film is watched in a page, beside nothing. */
const DRAWN_LARGER = 1.4

/** Where the pointer waits before the first key: at the left of the stage, clear of the list of shapes, a short way from where the first shape is dropped. */
const startPlace = (stage) => ({ x: stage.x + stage.width * 0.08, y: stage.y + stage.height * 0.48 })
/** Where the first shape is dropped: the next ones land to its right by themselves. */
const dropPlace = (stage) => ({ x: stage.x + stage.width * 0.26, y: stage.y + stage.height * 0.48 })
/**
 * Where the pointer rests while keys do the work, and where it presses to leave no shape marked: an empty place
 * at the right of the stage, in the flat view and in 3D, clear of the list of shapes and of the caps at the middle
 * of the stage's foot.
 */
const aside = (stage) => ({ x: stage.x + stage.width * 0.92, y: stage.y + stage.height * 0.42 })

/** The port asked for with `--port`, or none. */
function portAsked(argv) {
  if (argv.length === 0) return undefined
  const port = Number(argv[1])
  if (argv[0] !== '--port' || argv.length !== 2 || !Number.isInteger(port) || port < 1) throw new Refusal('The script takes one flag: --port <number>.')
  return port
}

/** The typefaces the page asked for and did not get, by their names. */
const typefacesLost = (page) => page.evaluate(() => document.fonts.ready.then(() => [...new Set([...document.fonts].filter((face) => face.status === 'error').map((face) => face.family))]))

/** The middle of the button that the page shows under a name; null where it shows none. */
async function buttonNamed(page, name) {
  const box = name === null ? null : await page.getByRole('button', { name, exact: true }).boundingBox({ timeout: 5000 }).catch(() => null)
  return box && { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** How far the view has turned from `before` to `after`, in degrees. */
const turnedBy = (before, after) => Math.abs(((after - before + 540) % 360) - 180)

/**
 * Before the first picture, by keys alone: the simple interface, a new diagram, the page loaded again (the app's
 * line then says nothing of the new diagram), flat, at its full size, its layers brought closer. Answers the
 * stage's place in the window.
 */
async function emptyFlatDrawing(page) {
  const done = [await byPalette(page, COMMANDS.simple), await pressCommand(page, COMMANDS.fresh)]
  await page.reload({ timeout: BOOT_TIMEOUT })
  const up = await appIsUp(page)
  done.push(await pressCommand(page, COMMANDS.flat), await pressCommand(page, COMMANDS.fullSize))
  for (let presses = 0; presses < 20 && (await drawingOn(page)).spread > SPREAD; presses++) done.push(await pressCommand(page, COMMANDS.closer))
  await viewRests(page)
  const drawing = await drawingOn(page)
  if (!up || done.includes(null) || drawing.shapes.length > 0 || drawing.view !== '2d' || drawing.spread > SPREAD) throw new Refusal('The film begins on an empty drawing in the 2D view of the simple interface, and the keys did not bring one.')
  return drawing.stage
}

/** Types a kind's name into the open list and stops at the first letter with which the list leads with that kind, so that the list stands as briefly as it can. False where the whole name does not bring it. */
async function typedUntilFirst(page, hand, kind, command) {
  for (const letter of kind) {
    await hand.type(letter)
    if (await listLeadsWith(page, command)) return true
  }
  return false
}

/**
 * Scene 1: the shapes are drawn flat, each from the list of shapes by the first letters of its kind's name. The
 * first hangs at the pointer until it is dropped; each next one lands beside the shape before it, joined to it.
 * A name that stands already is not typed again. The drawing rests after each shape, and at the end with no
 * shape marked.
 */
async function drawn(page, hand, stage) {
  await sleep(RESTS.empty)
  for (const [i, shape] of SHAPES.entries()) {
    const kind = await titleOf(page, laying(shape.concept))
    if (kind === null) return `the app has no shape of the kind ${shape.concept}`
    if (!(await hand.runs(COMMANDS.list)) || !(await listOpens(page))) return 'the list of shapes did not open by a single key'
    if (!(await typedUntilFirst(page, hand, kind, laying(shape.concept)))) return `the list of shapes does not lead with ${kind} for its own name`
    await sleep(RESTS.read)
    await hand.key('Enter')
    if (i === 0) await hand.press(dropPlace(stage))
    const named = await nameOpens(page)
    if (named === null) return `the shape for ${shape.name} did not land with its name open`
    await hand.goes(aside(stage))
    if (named !== shape.name) await hand.type(shape.name)
    await hand.key('Enter')
    if (i < SHAPES.length - 1) await sleep(RESTS.named)
  }
  await hand.press(aside(stage))
  await viewRests(page)
  await sleep(RESTS.flat)
  const { view, shapes, connectors, marked } = await drawingOn(page)
  const wanted = SHAPES.map((shape) => `${shape.name} (${shape.concept})`)
  const there = shapes.map((shape) => `${shape.name} (${shape.concept})`)
  const joined = SHAPES.slice(1).map((shape, i) => `${SHAPES[i].name} to ${shape.name}`)
  if (view !== '2d' || wanted.join() !== there.join() || joined.join() !== connectors.join()) return `the drawing holds ${there.join(', ') || 'no shape'} and the connectors ${connectors.join(', ') || 'none'}, not ${wanted.join(', ')} joined in that order`
  return marked.length === 0 ? null : `a press beside the flat drawing left ${marked.join(', ')} marked`
}

/** Scene 2: the pointer presses the status bar's button, the view turns into 3D, and the turn is filmed to its rest. */
async function turned(page, hand, stage) {
  const button = await buttonNamed(page, SPATIAL_BUTTON)
  if (!button) return `the page shows no button ${SPATIAL_BUTTON}`
  await hand.press(button)
  await hand.goes(aside(stage))
  const rested = await viewRests(page)
  await sleep(RESTS.spatial)
  return rested && (await drawingOn(page)).view === '3d' ? null : 'the view did not turn into 3D and come to rest'
}

/**
 * Scene 3: the view steps back once, so that a layer under the drawing stands in the window; then each shape of
 * `CARRIED` is dragged down with Shift held, from the moment it is pressed, and a press beside the drawing leaves
 * the result plain. The second is dragged as far as the first fell, onto the same layer.
 */
async function carried(page, hand, stage) {
  if (!(await hand.runs(COMMANDS.further))) return 'the page gives no single key that zooms out'
  await viewRests(page)
  let down = CARRY
  for (const name of CARRIED) {
    const before = (await drawingOn(page)).shapes.find((shape) => shape.name === name)
    if (!before?.at) return `the shape ${name} is not on the stage`
    await hand.goes(before.at)
    await hand.dragHolding('Shift', { x: 0, y: down })
    await hand.press(aside(stage))
    await viewRests(page)
    await sleep(RESTS.carried)
    const { shapes, marked } = await drawingOn(page)
    const after = shapes.find((shape) => shape.name === name)
    if (after.layer === before.layer || after.at.y <= before.at.y) return `the shape ${name} did not go down to another layer`
    if (marked.length > 0) return `a press beside the drawing left ${marked.join(', ')} marked`
    down = after.at.y - before.at.y
  }
  const layers = new Set((await drawingOn(page)).shapes.filter((shape) => CARRIED.includes(shape.name)).map((shape) => shape.layer))
  return layers.size === 1 ? null : `the carried shapes stand on ${[...layers].join(' and ')}, not on one layer`
}

/**
 * Scene 4: Play is pressed and the pointer leaves its bar at once. While packets travel, a short drag with the
 * right button turns the view. The film ends once the flow has played long enough and enough packets have made
 * the whole way.
 */
async function played(page, hand, stage) {
  const button = await buttonNamed(page, await titleOf(page, COMMANDS.play))
  if (!button) return 'the page shows no button that plays the flow'
  await hand.press(button)
  const began = Date.now()
  await hand.goes(aside(stage))
  const looked = await viewLooks(page)
  await until(began + TURN.after)
  await hand.dragRight({ x: (stage.height * TURN.degrees) / 360, y: 0 }, TURN.lasts)
  await until(began + FLOW.least)
  const arrived = await flowDelivers(page, FLOW.through, FLOW.patience)
  await viewRests(page)
  const flow = await flowOn(page)
  if (!flow.playing || !arrived) return `the flow ${flow.playing ? 'plays' : 'does not play'}, and ${flow.through} of ${flow.sent} packets made the whole way, not ${FLOW.through}`
  const turn = turnedBy(looked, await viewLooks(page))
  if (turn < TURN.atLeast || turn > TURN.atMost) return `the view turned by ${turn.toFixed(1)} degrees, not by about ${TURN.degrees}`
  const out = (await drawingOn(page)).shapes.filter(({ at }) => at.x < stage.x || at.x > stage.x + stage.width || at.y < stage.y || at.y > stage.y + stage.height)
  return out.length === 0 ? null : `the turn of the view put ${out.map((shape) => shape.name).join(', ')} out of the stage`
}

let slot = null
let browser = null
let app = null
let failed = false
try {
  const port = portAsked(process.argv.slice(2))
  slot = await takeSlot('browser', 'record-readme-film')
  app = await startApp(port === undefined ? {} : { port })
  browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS })
  const context = await browser.newContext({ viewport: { width: FILM.width, height: FILM.height }, deviceScaleFactor: 1 })
  await context.addInitScript(overlay, OVERLAY_HOOKS)
  const page = await context.newPage()
  await page.goto(app.url, { timeout: BOOT_TIMEOUT })
  if (!(await appIsUp(page))) throw new Refusal('The app did not come up.')
  const lost = await typefacesLost(page)
  if (lost.length > 0) throw new Refusal(`The app’s own typefaces did not load (${lost.join(', ')}): a film would show the app’s words in another, so none is made.`)

  const stage = await emptyFlatDrawing(page)
  await page.evaluate(([part, scale]) => window.__clip.place(part, scale), [stage, DRAWN_LARGER])
  const hand = handOn(page, startPlace(stage))
  await hand.waits()

  /** The second at which each scene ended: said with the film, so that its proportions are seen without playing it. */
  const ended = []
  const made = await film(page, async () => {
    const began = Date.now()
    for (const scene of [() => drawn(page, hand, stage), () => turned(page, hand, stage), () => carried(page, hand, stage), () => played(page, hand, stage)]) {
      const missed = await scene()
      if (missed) return missed
      ended.push(((Date.now() - began) / 1000).toFixed(1))
    }
    return null
  })
  if (made.did) throw new Refusal(`No film is written: ${made.did}.`)
  const gif = gifOf(made.pictures, made.lasted)
  if (gif.seconds > FILM.most.seconds || gif.bytes.length > FILM.most.bytes) throw new Refusal(`No film is written: it came to ${gif.seconds} seconds and ${gif.bytes.length} bytes, and the README takes at most ${FILM.most.seconds} seconds and ${FILM.most.bytes} bytes.`)
  fs.writeFileSync(path.join(ROOT, FILM.file), gif.bytes)
  console.log(`${FILM.file}: ${gif.seconds} seconds (drawn flat by ${ended[0]}, in 3D by ${ended[1]}, on two layers by ${ended[2]}, then the flow), ${gif.frames} frames, ${gif.bytes.length} bytes, ${FILM.width} x ${FILM.height}.`)
} catch (error) {
  if (!(error instanceof Refusal)) throw error
  console.error(error.message)
  failed = true
} finally {
  await browser?.close()
  await app?.close()
  slot?.()
}
process.exit(failed ? 1 : 0)
