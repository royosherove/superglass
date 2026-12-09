#!/usr/bin/env node
// Makes the animation at the head of the README: the real app, driven by a real pointer and real keys, in six
// scenes. A pull request, a webhook and a decision model are drawn flat, each from the list of shapes by the
// beginning of its name; a press on the button "3D" turns the view; there the decision model gets its two ways
// out, an AI agent and a person; the decision model is opened and a small diagram is drawn inside it, an LLM
// gateway and an AI model; the person goes down to a layer of their own; the data flow is played with a burst of
// packets, to the agent and down to the person, and meanwhile the view turns slowly lower, until the two layers
// are seen one above the other. It films the app of the checkout it stands in and writes one GIF (its path and
// its form: lib/readme-film-form.mjs).
//
//   node scripts/record-readme-film.mjs
//
// Run it again when the interface has changed. `--port <number>` serves the app on that port.
//
// The drawing is made twice, each time in a browser of its own. First a rehearsal, which is not filmed and does
// not rest: it finds the letters that the list needs for each shape and the place where the first shape comes to
// lie. Then the take. A film is true or it is not written: after each scene the page is asked whether the scene
// happened (the three shapes are drawn and joined, flat, and the view stood still; the view is 3D, at the angle
// that was prepared; both ways leave the decision model, and all five shapes stand in the stage, clear of what
// lies over it; a diagram was opened inside, got its two shapes, joined, and the outer drawing came back as it
// stood; the person stands alone on the lowest layer, with its name inside the stage, and the upper layer is in
// hand; the flow plays, both ways out have taken a packet, and the view has turned lower and rests, with every
// shape and name in the stage), and a run that missed one, in the rehearsal or in the take, or whose film is past
// a bound of its form, writes nothing and says in one sentence why.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { BOOT_TIMEOUT, CHROMIUM_ARGS, ROOT, startApp } from './lib/harness.mjs'
import { FILM } from './lib/readme-film-form.mjs'
import { barsOn, drawingOn, film, flowOn, gifOf, handOn, insideOpens, listLeadsWith, listOpens, listRows, nameOpens, sameView, viewLooks, viewRests, viewStands } from './lib/readme-film.mjs'
import { takeSlot } from './lib/slots.mjs'
import { overlay, OVERLAY_HOOKS } from './lib/tutorials-clip.mjs'
import { byPalette, pressCommand, titleOf } from './lib/tutorials-keys.mjs'
import { appIsUp } from './lib/tutorials-page.mjs'

/** What the script refuses to do: said to the person in its one sentence. A fault of its own keeps its trace. */
class Refusal extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** Waits for a moment of the clock; one that has passed is not waited for. */
const until = (moment) => sleep(Math.max(0, moment - Date.now()))
/** What the rehearsal does where the film rests. */
const noRest = async () => {}

/** The app's commands that the film runs, each by the key or the button that the page gives for it. */
const COMMANDS = { simple: 'view.shell.lean', fresh: 'file.new', spatial: 'view.3d', round: 'view.orbit.left', flat: 'view.2d', fullSize: 'view.zoomReset', closer: 'layer.spreadLess', list: 'help.palette', inside: 'diagram.open', down: 'layer.sendDown', above: 'layer.up', play: 'flow.toggle', burst: 'flow.burst' }
/** The command that lays a shape of a kind: its title is the kind's name in the list of shapes. */
const laying = (kind) => `insert.concept.${kind}`
/** The words on two buttons that the pointer presses, so that what turns the view and what leads out of a shape are seen: the status bar's button of the 3D view, and the button beside the words that say inside which shape a person is. */
const BUTTONS = { spatial: '3D', out: 'Out' }

/**
 * The film's drawing, by the kinds of its shapes in the app's list of shapes. Each shape keeps the name that the
 * list gives it: what stands under a shape is what the app wrote. `row`: drawn flat, each joined to the one
 * before it. `ways`: the two ways out of the row's last shape, drawn in 3D, each joined from it. `inside`: drawn
 * inside that same shape, each joined to the one before it. `lowered`: the way out that goes down to a layer of
 * its own.
 */
const DRAWING = { row: ['pull-request', 'webhook', 'decision-model'], ways: ['agent', 'person'], inside: ['llm-gateway', 'model'], lowered: 'person' }
/** The shape that gets the two ways out and is opened: the last of the row. */
const HUB = DRAWING.row.at(-1)
/** The connectors of a chain, by the kinds of their two ends: each kind joined to the one before it. */
const chain = (kinds) => kinds.slice(1).map((kind, i) => [kinds[i], kind])
/** The outer drawing whole: the row and, joined from its last shape, the two ways out. */
const OUTER = { kinds: [...DRAWING.row, ...DRAWING.ways], joins: [...chain(DRAWING.row), ...DRAWING.ways.map((kind) => [HUB, kind])] }

/** How many keys of a kind's name are typed at the least: four read as the beginning of a word, and the list then shows few rows where few begin so. */
const LETTERS = 4
/**
 * How many times the app's key turns the 3D view to the left before the first picture, 15 degrees each. The
 * button "3D" turns the view to the angle that the 3D view last had; from this one the row runs across the
 * window and a little away, and all five shapes stand in the stage at their full size.
 */
const TURNED = 3
/** How far apart the layers stand at the most, in the drawing's units: the lower layer then stands inside the stage, with the name of the shape on it. */
const SPREAD = 80
/**
 * The film's rests, in milliseconds: on the empty drawing before the first key; on the list once it leads with
 * the shape; with the first shape hanging at the pointer; on the drawing after a shape, while the pointer may
 * travel; on a button before it is pressed (the app shows a button's name plate after 450) and after; on the
 * marked shape before the chord that opens it, so that it is seen which shape is opened; on the app's words
 * inside the empty diagram; before the press that leaves the inside calm; on the whole outer drawing once it is
 * back; and after a chord, until the recorder's caps of it have gone, so that the next key is not read with it.
 */
const RESTS = { empty: 300, read: 350, hangs: 150, shape: 350, button: 400, pressed: 500, before: 800, inside: 500, calm: 350, back: 800, caps: 1300 }
/** How long the flow plays before the film ends, in milliseconds, and for how long before that end the view must have stood still. */
const FLOW = { lasts: 6000, still: 300 }
/**
 * The turn of the view while the flow plays, by one slow drag with the right button: how long it lasts, in
 * milliseconds, how far round and how much lower the view then looks, in degrees, and by how much either may
 * miss. The app turns the view once round for a drag as long as the stage is high. From so low the two layers
 * are seen one above the other, each with its name at its near edge, and the app stands the shapes' names up.
 */
const TURN = { lasts: 2500, round: 17, lower: 27, slack: 5 }
/** How near a shape's middle may stand to the stage's edges and to what lies over the stage, in the window's px. */
const CLEAR = 40
/** How far the app's cube reaches from the stage's top right corner, in px: it is drawn in the stage itself, 60 px across with its middle 68 px from both edges, and a turned cube is a little wider. */
const CUBE = 110
/** How much larger than on a tutorial's card the pointer and the caps are drawn: the film is watched in a page, beside nothing. */
const DRAWN_LARGER = 1.4

/**
 * Where the first shape is dropped until the rehearsal has seen where the app lays it (it lays a shape on its
 * grid): at the stage's upper left, left of the list of shapes. The row then runs to the right, and in 3D the
 * whole drawing stands in the stage. The pointer waits there from the first picture.
 */
const dropPlace = (stage) => ({ x: stage.x + stage.width * 0.13, y: stage.y + stage.height * 0.29 })
/**
 * Where the pointer rests while keys do the work, and where it presses to leave no shape marked: an empty place
 * at the lower right of the stage in every picture of the film, right of the list of shapes, under the cube,
 * clear of the caps at the middle of the stage's foot and of the flow's bar at its left.
 */
const aside = (stage) => ({ x: stage.x + stage.width * 0.96, y: stage.y + stage.height * 0.83 })
/** Where the first shape of the diagram inside is dropped: the stage's middle, where the app's words about the inside stood. */
const middle = (stage) => ({ x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 })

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
 * line then says nothing of the new diagram), the 3D view turned to the film's angle, then flat again, at its
 * full size, its layers brought closer. Answers the stage's place in the window and the angle that was prepared.
 */
async function emptyFlatDrawing(page) {
  const done = [await byPalette(page, COMMANDS.simple), await pressCommand(page, COMMANDS.fresh)]
  await page.reload({ timeout: BOOT_TIMEOUT })
  const up = await appIsUp(page)
  done.push(await pressCommand(page, COMMANDS.spatial))
  for (let presses = 0; presses < TURNED; presses++) done.push(await pressCommand(page, COMMANDS.round))
  await viewRests(page)
  const angle = await viewLooks(page)
  done.push(await pressCommand(page, COMMANDS.flat), await pressCommand(page, COMMANDS.fullSize))
  for (let presses = 0; presses < 20 && (await drawingOn(page)).spread > SPREAD; presses++) done.push(await pressCommand(page, COMMANDS.closer))
  await viewRests(page)
  const drawing = await drawingOn(page)
  if (!up || done.includes(null) || drawing.shapes.length > 0 || drawing.view !== '2d' || drawing.spread > SPREAD) throw new Refusal('The film begins on an empty drawing in the 2D view of the simple interface, and the keys did not bring one.')
  return { stage: drawing.stage, angle }
}

/**
 * One making of the drawing, in a browser of its own, of the film's size, with the recorder's pointer and caps
 * drawn into its page: the app with its own typefaces, at the empty drawing, the pointer waiting where the first
 * shape is dropped. `plan`: that place, where it is known; `letters`, what is typed for each kind, which the
 * making adds to where it finds a kind's letters itself; and whether the making is `filmed`, and so rests where
 * the film rests. The scenes write what they find into it: the names that the list gave, the place where the
 * first shape came to lie, the view in 3D and the outer drawing's places, which later scenes are held against,
 * and the second at which each scene ended.
 */
async function makingOn(browser, url, { drop, letters, filmed }) {
  const context = await browser.newContext({ viewport: { width: FILM.width, height: FILM.height }, deviceScaleFactor: 1 })
  await context.addInitScript(overlay, OVERLAY_HOOKS)
  const page = await context.newPage()
  await page.goto(url, { timeout: BOOT_TIMEOUT })
  if (!(await appIsUp(page))) throw new Refusal('The app did not come up.')
  const lost = await typefacesLost(page)
  if (lost.length > 0) throw new Refusal(`The app’s own typefaces did not load (${lost.join(', ')}): a film would show the app’s words in another, so none is made.`)
  const { stage, angle } = await emptyFlatDrawing(page)
  await page.evaluate(([part, scale]) => window.__clip.place(part, scale), [stage, DRAWN_LARGER])
  const from = drop ?? dropPlace(stage)
  const hand = handOn(page, from)
  await hand.waits()
  return { page, hand, stage, angle, drop: from, letters, filmed, rest: filmed ? sleep : noRest, until: filmed ? until : noRest, names: new Map(), began: 0, ended: [], pressed: null, dropped: null, spatial: null, outer: null, flow: null }
}

/** The film's second now, to a tenth. */
const second = (run) => ((Date.now() - run.began) / 1000).toFixed(1)

/** What a diagram holds, in words: its shapes in the order they were drawn, by name and kind, and its connectors by the names of their ends. */
const holding = (shapes, connectors) => `${shapes.map((shape) => `${shape.name} (${shape.concept})`).join(', ') || 'no shape'}, and the connectors ${connectors.join(', ') || 'none'}`
/** The same words for what the film means to have drawn: `kinds` under the names that the list gave them, and `joins`, each by the kinds of its two ends. */
const meant = (run, kinds, joins) =>
  holding(
    kinds.map((kind) => ({ name: run.names.get(kind), concept: kind })),
    joins.map(([from, to]) => `${run.names.get(from)} to ${run.names.get(to)}`),
  )

/** The shapes whose middle stands nearer than `CLEAR` to an edge of the stage, or outside it. */
const nearEdge = (shapes, stage) => shapes.filter(({ at }) => at.x < stage.x + CLEAR || at.x > stage.x + stage.width - CLEAR || at.y < stage.y + CLEAR || at.y > stage.y + stage.height - CLEAR)
/** What stands at the stage's edge or out of it, in words, or null: a shape by its middle, as `nearEdge` says, and a shape's name by its box. */
function outOfStage(shapes, stage) {
  const out = nearEdge(shapes, stage)
  if (out.length > 0) return `${out.map((shape) => shape.name).join(', ')} stand at the edge of the stage or out of it`
  const cut = shapes.filter(({ named }) => !named || named.left < stage.x || named.right > stage.x + stage.width || named.top < stage.y || named.bottom > stage.y + stage.height)
  return cut.length === 0 ? null : `the names of ${cut.map((shape) => shape.name).join(', ')} do not stand whole inside the stage`
}
/** The shapes whose middle stands in one of the boxes or nearer than `CLEAR` to it. */
const under = (shapes, boxes) => shapes.filter(({ at }) => boxes.some((box) => at.x > box.left - CLEAR && at.x < box.right + CLEAR && at.y > box.top - CLEAR && at.y < box.bottom + CLEAR))
/** The corner of the stage that the app's cube takes. */
const cubeOn = (stage) => ({ left: stage.x + stage.width - CUBE, top: stage.y, right: stage.x + stage.width, bottom: stage.y + CUBE })
/** A shape of a drawing by its kind, under the name that the list gave it. */
const shapeOf = (run, shapes, kind) => shapes.find((shape) => shape.name === run.names.get(kind))

/**
 * Types the beginning of a kind's name into the open list and answers whether the list then leads with that
 * kind. Where the kind's letters are known, they are typed in one burst and the list is looked at once. Where
 * they are not, they are found and kept: the shortest beginning of `LETTERS` keys or more with which the list
 * leads with the kind, a key at a time, with the count of rows that the list then shows.
 */
async function leadsFor(run, kind, name) {
  const { page, hand, letters } = run
  const known = letters.get(kind)
  let typed = known?.typed ?? name.slice(0, LETTERS)
  await hand.type(typed)
  while (!(await listLeadsWith(page, laying(kind)))) {
    if (known || typed === name) return false
    await hand.type(name[typed.length])
    typed = name.slice(0, typed.length + 1)
  }
  if (!known) letters.set(kind, { typed, rows: await listRows(page) })
  return true
}

/**
 * One shape by the list of shapes: the list's key, the beginning of the kind's name, a rest on the row that the
 * list leads with, Return; `lands`, where the shape does not land by itself; then its name, as the list gives
 * it, kept by Return. Answers what was missed, or null.
 */
async function picked(run, kind, lands = null) {
  const { page, hand } = run
  const name = await titleOf(page, laying(kind))
  if (name === null) return `the app has no shape of the kind ${kind}`
  if (!(await hand.runs(COMMANDS.list)) || !(await listOpens(page))) return 'the list of shapes did not open by a single key'
  if (!(await leadsFor(run, kind, name))) return `the list of shapes does not lead with ${name} for ${run.letters.get(kind)?.typed ?? 'any beginning of its name'}`
  await run.rest(RESTS.read)
  await hand.key('Enter')
  if (lands) await lands()
  const given = await nameOpens(page)
  if (given === null) return `the shape ${name} did not land with its name open`
  run.names.set(kind, given)
  await hand.key('Enter')
  return null
}

/** The pointer goes to a button, rests on it and presses it. */
async function pressesButton(run, button) {
  await run.hand.goes(button)
  await run.rest(RESTS.button)
  await run.hand.press(button)
}

/**
 * Scene 1: the row is drawn flat. The first shape hangs at the pointer, which has not moved, and is dropped
 * there; each next one lands beside the shape before it, joined to it. The drawing is seen after each shape,
 * and a press beside it leaves none marked.
 */
async function drawnFlat(run) {
  const { page, hand, stage } = run
  const stood = await viewStands(page)
  await run.rest(RESTS.empty)
  for (const kind of DRAWING.row) {
    const first = kind === DRAWING.row[0]
    const missed = await picked(run, kind, first ? () => run.rest(RESTS.hangs).then(() => hand.press(run.drop)) : null)
    if (missed) return missed
    const named = Date.now()
    // The pointer leaves the first shape while its name is read: its way is no rest of its own.
    if (first) await hand.goes(aside(stage))
    if (kind !== DRAWING.row.at(-1)) await run.until(named + RESTS.shape)
  }
  await hand.press(aside(stage))
  const { view, shapes, connectors, marked } = await drawingOn(page)
  const wanted = meant(run, DRAWING.row, chain(DRAWING.row))
  if (view !== '2d' || holding(shapes, connectors) !== wanted) return `the flat drawing holds ${holding(shapes, connectors)}, not ${wanted}`
  if (marked.length > 0) return `a press beside the flat drawing left ${marked.join(', ')} marked`
  if (!sameView(stood, await viewStands(page))) return 'the view moved while the row was drawn flat'
  run.dropped = shapes[0].at
  // The take drops the first shape where the rehearsal saw it come to lie, so that it does not jump as it lands.
  return !run.filmed || Math.hypot(run.dropped.x - run.drop.x, run.dropped.y - run.drop.y) <= 1 ? null : `the first shape was dropped at ${Math.round(run.drop.x)},${Math.round(run.drop.y)} and came to lie at ${Math.round(run.dropped.x)},${Math.round(run.dropped.y)}`
}

/**
 * Scene 2: the pointer goes to the status bar's button, rests on it and presses it, and the view turns into 3D,
 * to the angle that was prepared. The turn is filmed to its rest.
 */
async function turned(run) {
  const { page } = run
  const button = await buttonNamed(page, BUTTONS.spatial)
  if (!button) return `the page shows no button ${BUTTONS.spatial}`
  await pressesButton(run, button)
  run.pressed = second(run)
  const pressed = Date.now()
  const rested = await viewRests(page)
  await run.until(pressed + RESTS.pressed)
  const { view, marked } = await drawingOn(page)
  if (!rested || view !== '3d') return 'the view did not turn into 3D and come to rest'
  const looks = await viewLooks(page)
  if (turnedBy(run.angle.round, looks.round) > 1 || Math.abs(looks.down - run.angle.down) > 1) return `the button ${BUTTONS.spatial} turned the view to ${looks.round.toFixed(0)} degrees round and ${looks.down.toFixed(0)} down, not to the ${run.angle.round.toFixed(0)} and ${run.angle.down.toFixed(0)} that were prepared`
  run.spatial = await viewStands(page)
  return marked.length === 0 ? null : `the turn into 3D found ${marked.join(', ')} marked`
}

/**
 * Scene 3: the row's last shape gets its two ways out. It is pressed, so that the next shape lands joined from
 * it; the shape is picked from the list; and the pointer is back on the row's last shape and presses it once the
 * new shape has been seen. After the second way out that press leaves the shape marked for the chord that opens
 * it.
 */
async function forked(run) {
  const { page, hand, stage } = run
  const { at } = shapeOf(run, (await drawingOn(page)).shapes, HUB)
  /** The pointer goes to the shape that forks, which stands where it stood, and presses it, no sooner than a rest after `since`. */
  const pressesHub = async (since) => {
    await hand.goes(at)
    await run.until(since + RESTS.shape)
    await hand.press(at)
  }
  await pressesHub(0)
  for (const kind of DRAWING.ways) {
    await hand.goes(aside(stage))
    const missed = await picked(run, kind)
    if (missed) return missed
    await pressesHub(Date.now())
  }
  const { shapes, connectors, marked } = await drawingOn(page)
  const wanted = meant(run, OUTER.kinds, OUTER.joins)
  if (holding(shapes, connectors) !== wanted) return `the drawing holds ${holding(shapes, connectors)}, not ${wanted}`
  if (marked.join() !== run.names.get(HUB)) return `a press on ${run.names.get(HUB)} left ${marked.join(', ') || 'no shape'} marked`
  const crowded = [...new Set([...nearEdge(shapes, stage), ...under(shapes, [cubeOn(stage), ...(await barsOn(page))])])]
  if (crowded.length > 0) return `${crowded.map((shape) => shape.name).join(', ')} stand at the edge of the stage, or under the cube, a bar or the caps`
  if (!sameView(run.spatial, await viewStands(page))) return 'the view moved while the two ways out were drawn'
  run.outer = shapes
  return null
}

/**
 * Scene 4: the marked shape is opened by its chord, and the app's own words say where a person now is. A small
 * diagram is drawn there: the first shape is dropped at the stage's middle, each next one lands beside it,
 * joined; a press beside them leaves the inside calm; and the pointer goes to the button that leads out, rests
 * on it and presses it. The outer drawing comes back as it stood.
 */
async function opened(run) {
  const { page, hand, stage } = run
  const hub = run.names.get(HUB)
  await run.rest(RESTS.before)
  if (!(await hand.chords(COMMANDS.inside))) return 'the page gives no key that opens the diagram inside a shape'
  await hand.goes(aside(stage))
  if (!(await insideOpens(page))) return `no diagram opened inside ${hub}`
  const empty = (await drawingOn(page)).shapes.length
  if (empty > 0) return `the diagram that opened inside ${hub} holds ${empty} shapes before any is drawn`
  await run.rest(RESTS.inside)
  for (const kind of DRAWING.inside) {
    const first = kind === DRAWING.inside[0]
    const missed = await picked(run, kind, first ? () => hand.press(middle(stage)) : null)
    if (missed) return missed
    const named = Date.now()
    if (first) await hand.goes(aside(stage))
    await run.until(named + (kind === DRAWING.inside.at(-1) ? RESTS.calm : RESTS.shape))
  }
  await hand.press(aside(stage))
  const within = await drawingOn(page)
  const wanted = meant(run, DRAWING.inside, chain(DRAWING.inside))
  if (within.inside === null) return `a press beside the shapes inside ${hub} led out of it`
  if (holding(within.shapes, within.connectors) !== wanted) return `the diagram inside ${hub} holds ${holding(within.shapes, within.connectors)}, not ${wanted}`
  if (within.marked.length > 0) return `a press beside the shapes inside ${hub} left ${within.marked.join(', ')} marked`
  const button = await buttonNamed(page, BUTTONS.out)
  if (!button) return `the page shows no button ${BUTTONS.out}`
  await pressesButton(run, button)
  await viewRests(page)
  await run.rest(RESTS.back)
  const back = await drawingOn(page)
  if (back.inside !== null) return `the button ${BUTTONS.out} did not lead out of ${hub}`
  const holds = shapeOf(run, back.shapes, HUB)?.holds
  if (holds !== DRAWING.inside.length) return `${hub} holds ${holds === null ? 'no diagram' : `a diagram of ${holds} shapes`} after the visit, not one of ${DRAWING.inside.length}`
  const moved = run.outer.filter((shape) => {
    const now = back.shapes.find((other) => other.name === shape.name)
    return !now || Math.hypot(now.at.x - shape.at.x, now.at.y - shape.at.y) > 1
  })
  return moved.length === 0 ? null : `${moved.map((shape) => shape.name).join(', ')} did not come back to where they stood before ${hub} was opened`
}

/**
 * Scene 5: one way out is pressed and goes down by the app's chord: the app makes a layer under the drawing for
 * it and says so. A press beside the drawing leaves nothing marked. Once the caps of the chord have gone, the
 * app's key takes the layer above in hand: the shape below is then seen through that layer's sheet.
 */
async function lowered(run) {
  const { page, hand, stage } = run
  const name = run.names.get(DRAWING.lowered)
  await hand.press(shapeOf(run, (await drawingOn(page)).shapes, DRAWING.lowered).at)
  if (!(await hand.chords(COMMANDS.down))) return 'the page gives no key that moves a shape to the layer below'
  const moved = Date.now()
  await hand.press(aside(stage))
  await run.until(moved + RESTS.caps)
  if (!(await hand.runs(COMMANDS.above))) return 'the page gives no single key that takes the layer above in hand'
  const { shapes, marked, inHand } = await drawingOn(page)
  const low = shapeOf(run, shapes, DRAWING.lowered)
  if (shapes.some((shape) => shape !== low && (shape.layer === low.layer || shape.up <= low.up))) return `${name} does not stand alone on a layer under all the others`
  if (inHand !== shapeOf(run, shapes, HUB).layer) return `the layer in hand is ${inHand}, not the upper one`
  if (marked.length > 0) return `a press beside the drawing left ${marked.join(', ')} marked`
  return outOfStage(shapes, stage)
}

/**
 * Scene 6: the pointer goes to Play, rests on it and presses it, presses the button beside it that sends a burst
 * of packets, and leaves for its resting place. From there one slow drag with the right button turns the view
 * lower and a little round. Nothing is touched after that: the film ends once the flow has played for
 * `FLOW.lasts`, the rehearsal's too, which so tells that both ways out take a packet in that time.
 */
async function played(run) {
  const { page, hand, stage } = run
  const play = await buttonNamed(page, await titleOf(page, COMMANDS.play))
  const burst = await buttonNamed(page, await titleOf(page, COMMANDS.burst))
  if (!play || !burst) return `the page shows no button that ${play ? 'sends a burst of packets' : 'plays the flow'}`
  const looked = await viewLooks(page)
  await pressesButton(run, play)
  const began = Date.now()
  await run.rest(RESTS.pressed)
  await hand.press(burst)
  await hand.goes(aside(stage))
  await hand.dragRight({ x: (stage.height * TURN.round) / 360, y: (-stage.height * TURN.lower) / 360 }, TURN.lasts)
  await until(began + FLOW.lasts - FLOW.still)
  const stood = await viewStands(page)
  await until(began + FLOW.lasts)
  run.flow = await flowOn(page)
  if (!run.flow.playing) return 'the flow does not play'
  const dry = DRAWING.ways.map((kind) => run.names.get(kind)).filter((way) => !(run.flow.handled[way] > 0))
  if (dry.length > 0) return `${dry.join(' and ')} took no packet in ${FLOW.lasts / 1000} seconds of the flow (${run.flow.sent} were sent)`
  if (!sameView(stood, await viewStands(page))) return 'the view does not rest at the film’s end'
  const looks = await viewLooks(page)
  const round = turnedBy(looked.round, looks.round)
  const lower = looked.down - looks.down
  if (Math.abs(round - TURN.round) > TURN.slack || Math.abs(lower - TURN.lower) > TURN.slack) return `the view turned by ${round.toFixed(1)} degrees and looks ${lower.toFixed(1)} lower, not by about ${TURN.round} and ${TURN.lower}`
  return outOfStage((await drawingOn(page)).shapes, stage)
}

/** Makes the drawing, scene after scene, and notes the second at which each ended. Answers what the first scene that did not happen missed, or null. */
async function made(run) {
  run.began = Date.now()
  for (const scene of [drawnFlat, turned, forked, opened, lowered, played]) {
    const missed = await scene(run)
    if (missed) return missed
    run.ended.push(second(run))
  }
  return null
}

/** A take's scenes in one sentence, each with the second at which it ended: said with the film, so that its proportions are seen without playing it. */
function scenesOf(take) {
  const names = (kinds) => kinds.map((kind) => take.names.get(kind))
  const [flat, spatial, ways, inside, down] = take.ended
  const took = names(DRAWING.ways).map((name) => `${name} took ${take.flow.handled[name]}`)
  return `${names(DRAWING.row).join(', ')} drawn flat by ${flat}, the button ${BUTTONS.spatial} pressed at ${take.pressed}, in 3D by ${spatial}, ${names(DRAWING.ways).join(' and ')} joined from ${take.names.get(HUB)} by ${ways}, ${names(DRAWING.inside).join(' and ')} drawn inside it and the way out by ${inside}, ${take.names.get(DRAWING.lowered)} on a layer below by ${down}, then the flow and the turn of the view: ${took.join(' and ')} of ${take.flow.sent} packets`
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

  const rehearsal = await makingOn(browser, app.url, { letters: new Map(), filmed: false })
  const tripped = await made(rehearsal)
  if (tripped) throw new Refusal(`No film is made: the rehearsal did not get through, because ${tripped}.`)
  await rehearsal.page.context().close()

  const take = await makingOn(browser, app.url, { drop: rehearsal.dropped, letters: rehearsal.letters, filmed: true })
  const shot = await film(take.page, () => made(take))
  if (shot.did) throw new Refusal(`No film is written: ${shot.did}.`)
  const gif = gifOf(shot.pictures, shot.lasted)
  const said = `${gif.seconds} seconds (${scenesOf(take)}), ${gif.frames} frames, ${gif.bytes.length} bytes, ${FILM.width} x ${FILM.height}`
  if (gif.seconds > FILM.most.seconds || gif.bytes.length > FILM.most.bytes) throw new Refusal(`No film is written: the README takes at most ${FILM.most.seconds} seconds and ${FILM.most.bytes} bytes, and the film came to ${said}.`)
  fs.writeFileSync(path.join(ROOT, FILM.file), gif.bytes)
  console.log(`${FILM.file}: ${said}. Typed, with the rows that the list then showed: ${[...take.letters.values()].map(({ typed, rows }) => `${typed} (${rows})`).join(', ')}.`)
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
