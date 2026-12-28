// The parts of the recorder of the tutorials' clips (../record-tutorial-clips.mjs) that touch a page: what is
// drawn into it for a film (a pointer, key caps), the card as a person has it beside a film, the rehearsal that
// tells what a task changes, the hand at the film's pace and the pictures piped to Playwright's own ffmpeg. The
// film's form and the rule of which part of the window it shows are ./tutorials-clip-film.mjs. It holds no id,
// sentence or key of any lesson: the page's tables are its table. What it reads of a page and the keys it presses
// are the walk's (./tutorials-page.mjs, ./tutorials-keys.mjs).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FILM } from './tutorials-clip-film.mjs'
import { carryOut, keysFor } from './tutorials-keys.mjs'
import { COMMANDS, holds, HOOKS, LIMITS, ringRound, standsStill } from './tutorials-page.mjs'

/** The hand's pace for the walk's helpers: from one letter to the next so that any text is down within `FILM.typed`. */
const PACE = { letter: (text) => Math.min(130, FILM.typed / Math.max(1, text.length)), opened: 450, beforeEnter: 700 }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/* ------------------------------------------------------------ drawn into the page */

/**
 * Runs in the page before the app: a pointer that follows the mouse and flashes a ring as it presses, and a row
 * of key caps at the foot of the part that is filmed, shown when the next key goes down and for a second after
 * it is let go. Both are the recorder's alone and are sized by `place`, so that they read on the card.
 */
export function overlay(hooks) {
  if (window.__clip) return
  const css = `
  #clip-pointer,#clip-caps{position:fixed;left:0;top:0;pointer-events:none;--s:1}
  #clip-pointer{z-index:2147483647;transform:translate(-9999px,-9999px)}
  #clip-pointer svg{display:block;width:calc(15px*var(--s));height:calc(18px*var(--s));filter:drop-shadow(0 calc(1px*var(--s)) calc(1.5px*var(--s)) rgba(0,0,0,.7))}
  #clip-pointer i{position:absolute;left:calc(-11px*var(--s));top:calc(-11px*var(--s));width:calc(22px*var(--s));height:calc(22px*var(--s));box-sizing:border-box;border-radius:50%;border:calc(2.5px*var(--s)) solid #ffb020;opacity:0;transform:scale(.3);transition:opacity .35s,transform .35s}
  #clip-pointer[data-down] i{opacity:1;transform:scale(1);transition:none}
  #clip-caps{z-index:2147483646;display:flex;gap:calc(4px*var(--s));align-items:center;transform:translate(-50%,-100%);opacity:0;transition:opacity .2s}
  #clip-caps[data-on]{opacity:1}
  #clip-caps kbd{font:600 calc(12px*var(--s))/1 ui-sans-serif,system-ui,"Segoe UI",sans-serif;padding:calc(4px*var(--s)) calc(6px*var(--s));border-radius:calc(4px*var(--s));background:#16181d;color:#fff;border:calc(1px*var(--s)) solid rgba(255,255,255,.75);box-shadow:0 calc(2px*var(--s)) 0 rgba(0,0,0,.55);white-space:pre}
  [data-clip-hide] ${hooks.card},[data-clip-hide] ${hooks.anyRing}{opacity:0 !important}
  `
  let pointer = null
  let caps = null
  let next = null
  let down = 0
  let off = 0
  const build = () => {
    if (pointer || !document.body) return
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }))
    pointer = Object.assign(document.createElement('div'), { id: 'clip-pointer' })
    pointer.innerHTML = '<i></i><svg viewBox="0 0 22 26"><path d="M2 1.5v20.2l5.3-4.6 3.4 7.6 3.3-1.5-3.4-7.5h7.3z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    caps = Object.assign(document.createElement('div'), { id: 'clip-caps' })
    document.body.append(caps, pointer)
  }
  const move = (event) => {
    build()
    if (pointer) pointer.style.transform = `translate(${event.clientX}px,${event.clientY}px)`
  }
  for (const type of ['pointermove', 'mousemove']) window.addEventListener(type, move, true)
  window.addEventListener('pointerdown', (event) => (move(event), pointer?.setAttribute('data-down', '')), true)
  window.addEventListener('pointerup', () => pointer?.removeAttribute('data-down'), true)
  window.addEventListener(
    'keydown',
    () => {
      down++
      if (!next || !caps) return
      caps.replaceChildren(...next.map((cap) => Object.assign(document.createElement('kbd'), { textContent: cap })))
      caps.setAttribute('data-on', '')
      clearTimeout(off)
      next = null
    },
    true,
  )
  window.addEventListener(
    'keyup',
    () => {
      down = Math.max(0, down - 1)
      if (down > 0) return
      clearTimeout(off)
      off = setTimeout(() => caps?.removeAttribute('data-on'), 1000)
    },
    true,
  )
  window.__clip = {
    /** The part that is filmed: the caps stand at the middle of its foot, and both are drawn `scale` times larger. */
    place: (part, scale) => {
      build()
      for (const el of [pointer, caps]) el.style.setProperty('--s', String(scale))
      caps.style.left = `${part.x + part.width / 2}px`
      caps.style.top = `${part.y + part.height - 5 * scale}px`
    },
    /** The caps of the key that goes down next. Typed text is told as none: it is seen in the field that takes it. */
    expect: (names) => (next = names),
    /** Takes the caps down at once: the key that opened a list does not stand through what is typed into it. */
    clear: () => {
      clearTimeout(off)
      caps?.removeAttribute('data-on')
    },
    /**
     * Neither the card nor the ring is in a film: both are made see-through, and nothing else. The stage keeps the
     * drawing clear of the cards it finds on it, and a card that is hidden or not displayed it does not find
     * (`stageBars` of src/scene/factory/stageText.ts): it would give the card's room away, and the drawing would
     * stand where no person sees it.
     */
    hide: () => document.documentElement.setAttribute('data-clip-hide', ''),
  }
  document.addEventListener('DOMContentLoaded', build)
}

/* ------------------------------------------------------------ the card beside a film */

/** The film's box in the card, by the hook the card's clip wears (src/ui/tutorials/Clip.tsx). */
const FILM_BOX = `${HOOKS.card} [data-tutorial-clip]`

/**
 * Makes every page of a context draw the card as a person has it beside a film: with the film's box, which makes
 * the card one height at every task. The stage keeps the drawing clear of the card, so beside a card without the
 * box the drawing stands where no person sees it beside a film, and a checkout that is filmed for the first time
 * has no film yet. So the page's request for the record of the clips (src/tutorials/clipFiles.ts) is answered
 * here: every tutorial has been filmed, and every film is an empty file, so none plays under the hidden card.
 */
export const cardAsFilmed = (context) =>
  context.route('**/src/tutorials/clipFiles.ts*', (route) => route.fulfill({ contentType: 'text/javascript', body: 'export const clipAddress = () => "data:video/webm,"\nexport const hasClips = () => true\n' }))

/** Waits until the card on a page holds the film's box; false where it did not come. */
export const filmBoxComes = (page) => holds(page, (box) => document.querySelector(box) !== null, FILM_BOX)

/* ------------------------------------------------------------------ the rehearsal */

/** The stage as a rehearsal compares it, read from the page's own state. Runs in the page. */
function stageIn() {
  const { useDoc, useUI, factory } = window.__app
  const doc = useDoc.getState().doc
  const ui = useUI.getState()
  const run = factory?.useRun ? factory.useRun.getState() : null
  const shapes = Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, { label: node.label, at: [node.position.x, node.position.z, node.layerId].join(' '), place: [node.position.x, node.position.z].join(' ') }]))
  const reached = new Set(Object.values(doc.edges).map((edge) => edge.target.nodeId))
  const start = Object.values(doc.nodes).find((node) => !reached.has(node.id))
  const way = start ? Object.values(doc.edges).find((edge) => edge.source.nodeId === start.id) : undefined
  return {
    shapes,
    marked: [...ui.selection.nodeIds],
    /** Each connector: the names of the shapes at its ends, its kind of line, whether it is marked. */
    lines: Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, [doc.nodes[edge.source.nodeId]?.label, doc.nodes[edge.target.nodeId]?.label, edge.routing, ui.selection.edgeIds.includes(edge.id)]])),
    view: `${ui.viewMode} ${ui.zoomPercent}`,
    /** The layer the stage is cut at, held or pinned: the layers above it are off the stage. Null with no cut. */
    cut: ui.layerCutHeldId ?? ui.layerCutId ?? null,
    run: { playing: run?.playing === true, beat: run?.beat ?? null },
    /** Where work goes first: the first shape nothing leads to, and the shape its first connector leads to. */
    first: [start, way ? doc.nodes[way.target.nodeId] : undefined].filter(Boolean).map((node) => node.label),
  }
}

/** Waits until the camera stands still (`frames` frames running with the same view), `limit` milliseconds at the most. Answers whether it came to rest. */
const cameraRests = (page, limit, frames = 5) =>
  standsStill(
    page,
    () => {
      const camera = window.__app.bridge.root.camera
      return [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.zoom].map((n) => n.toFixed(3)).join(' ')
    },
    null,
    frames,
    limit,
  )

/**
 * The stage looks for the cards on it four times a second (`stageBars` of src/scene/factory/stageText.ts), so it
 * makes room for a card up to a quarter of a second after the card came or changed its size: a camera that stood
 * still for this many frames (two fifths of a second, at sixty a second) has made that room.
 */
const HEARD_OF_THE_CARD = 24

/**
 * Waits until the stage has come to rest under a task's card: what the page did to open the task is over, and the
 * camera has made the card's room. A rehearsal measures from there, and a film begins there: on a still picture
 * of the drawing where a person sees it. Answers whether it came to rest: a stage that never does (a run that
 * plays moves the camera by itself) is waited for no longer than the walk waits.
 */
const stageRests = (page) => cameraRests(page, LIMITS.rests, HEARD_OF_THE_CARD)

/** The boxes on the page of the shapes of these names, each as the walk finds it; a shape that is off the stage has none. */
async function boxesOf(page, names, tables) {
  const boxes = []
  for (const name of names) boxes.push(...((await ringRound(page, { shape: name }, tables)).target?.boxes ?? []))
  return boxes
}

/** A run of words by what it says and where it stands: the same words at another place are others. */
const wordAt = (words) => [words.text, Math.round(words.left), Math.round(words.top)].join(' ')

/** Whether a run of words stands on the line of another: its middle lies within the other's height. */
const onOneLine = (one, other) => one.top <= (other.top + other.bottom) / 2 && (other.top + other.bottom) / 2 <= one.bottom

/** The open view's card, where it says what a run came to. */
const VIEW_CARD = '[data-testid="stage-card"]'

/** In the page: what a part of the window says, each run of words with the box of the element that holds it; nothing where that part is not there. */
function saysIn(selector) {
  const part = selector ? document.querySelector(selector) : null
  const words = []
  const texts = part ? document.createTreeWalker(part, NodeFilter.SHOW_TEXT) : null
  for (let text = texts?.nextNode(); text; text = texts.nextNode()) {
    const box = text.parentElement.getBoundingClientRect()
    if (text.textContent.trim() !== '' && box.width > 0 && box.height > 0 && text.parentElement.checkVisibility({ visibilityProperty: true })) words.push({ text: text.textContent.trim(), left: box.left, top: box.top, right: box.right, bottom: box.bottom })
  }
  return words
}

/** In the page: of these parts of the window, the first that holds the middle of a box; null where none does or there is no box. */
function partHolding([box, selectors]) {
  if (!box) return null
  const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
  const holds = (at) => at && at.left <= middle.x && middle.x <= at.right && at.top <= middle.y && middle.y <= at.bottom
  return selectors.find((selector) => holds(document.querySelector(selector)?.getBoundingClientRect())) ?? null
}

/** In the page: the box of the list of commands as it stands open, its field and its rows together; null where it is not open. */
function listBox() {
  const boxes = [...document.querySelectorAll('[role="dialog"] [role="combobox"], [role="dialog"] [role="option"]')].map((part) => part.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0)
  if (boxes.length === 0) return null
  return { left: Math.min(...boxes.map((box) => box.left)), top: Math.min(...boxes.map((box) => box.top)), right: Math.max(...boxes.map((box) => box.right)), bottom: Math.max(...boxes.map((box) => box.bottom)) }
}

/** In the page: whether the list of commands stands open (`open`), or has closed. */
function listStands(open) {
  return (window.__app.useUI.getState().dialog === 'palette') === open
}

/** In the page: the box of a window that stands open over the app and is not the list of commands; null where none does. */
function windowBox() {
  const open = window.__app.useUI.getState().dialog
  const box = open !== null && open !== 'palette' ? document.querySelector('[role="dialog"]')?.getBoundingClientRect() : null
  return box && box.width > 0 && box.height > 0 ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null
}

/** In the page: the box of the field that holds the keyboard, where it takes text and is not the field of the list of commands; else null. */
function typedField() {
  const field = document.activeElement
  if (!field?.matches('input, textarea, [contenteditable]:not([contenteditable="false"])') || field.matches('[role="dialog"] [role="combobox"]')) return null
  const box = field.getBoundingClientRect()
  return box.width > 0 && box.height > 0 ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null
}

/** In the page: the words that stand inside a box of the window, as one line; none where there is no box. */
function wordsIn(box) {
  if (!box) return ''
  const words = []
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    const at = text.parentElement.getBoundingClientRect()
    const inside = at.width > 0 && at.height > 0 && at.left >= box.left - 1 && at.top >= box.top - 1 && at.right <= box.right + 1 && at.bottom <= box.bottom + 1
    if (inside && text.textContent.trim() !== '' && text.parentElement.checkVisibility({ visibilityProperty: true })) words.push(text.textContent.trim())
  }
  return words.join(' ')
}

/**
 * Carries a task out once, from a stage at rest, in a page with nothing drawn over it, and answers what `filmShows` (./tutorials-clip-film.mjs) needs: what the
 * ring stood round, where the shape in hand stood as the task began, which shapes the task changed (they came,
 * moved, were renamed or were marked) with their
 * boxes as the task ends, every shape's box before and after, the words that the open view's card says and did
 * not say as the task began, where the shape in hand stands as the task ends, the words that came to the part of
 * the window the ring stood in (a part round the stage: on the stage the shapes say what changed), whether the
 * view or a run changed, for a task whose acts run one command by its key over and over the shapes the mark
 * stood on after each (none where it did not move to another shape each time), for a task that named, moved or
 * made no shape the shapes at the ends of every connector that came or that is another in its ends, its kind of
 * line or its mark, where a window that an act opened over the app stood if it is gone as the task ends (the list
 * of commands is no such window), for shapes that are others in their layer alone on a flat stage the words that
 * turned in the first part round the stage, other than the ring's, in which words turned, with the words on
 * their lines, whether the stage was cut at another layer between two acts than as the task began (layers were
 * off it for a while) where the cut is as it began as the task ends, whether the words inside what the ring stood
 * round are others as the task ends, the field that held the keyboard as an act last typed a text into one (a
 * word typed into the list of commands is typed into none), and, where an act went through the list of
 * commands, the list's box as it stood open with the command's title typed, or with the word that an act of the
 * lesson typed into it. Null where
 * the keys did not do the task: `done()` answers whether the engine then has the next task in hand.
 */
export async function rehearse(page, task, tables, done) {
  await stageRests(page)
  const every = async () => (await ringRound(page, { every: 'shape' }, tables)).target?.boxes ?? []
  const ringed = (await ringRound(page, task.point, tables)).target
  const before = await page.evaluate(stageIn)
  const all = await every()
  const saidBefore = new Set((await page.evaluate(saysIn, VIEW_CARD)).map((words) => words.text))
  const inHand = (await boxesOf(page, before.marked.map((id) => before.shapes[id].label), tables))[0] ?? null
  const ringBox = ringed?.boxes[0] ?? null
  const roundStage = Object.entries(tables.regions ?? {}).filter(([name]) => name !== 'stage').map(([, selector]) => selector)
  const ringPart = await page.evaluate(partHolding, [ringBox, roundStage])
  const besideBefore = new Set((await page.evaluate(saysIn, ringPart)).map((words) => words.text))
  const ringSaid = await page.evaluate(wordsIn, ringBox)
  // What the other parts round the stage say as the task begins: a task may be answered there alone.
  const far = roundStage.filter((selector) => selector !== ringPart)
  const farBefore = new Set()
  for (const selector of far) for (const words of await page.evaluate(saysIn, selector)) farBefore.add(wordAt(words))
  let list = null
  // The walk's helper says when it has typed a title into the list of commands: no act is asked for by its name.
  const watched = { whenTyped: async () => (list = await page.evaluate(listBox)) }
  let typed = null
  let opened = null
  const oneKey = task.keys.length > 1 && task.keys.every((act) => 'run' in act && act.run === task.keys[0].run)
  const marks = []
  let away = false
  for (const [at, act] of task.keys.entries()) {
    if ((await carryOut(page, act, watched)) === null) return null
    if (oneKey) marks.push((await page.evaluate(stageIn)).marked)
    // Between two acts the stage may be cut at a layer: the layers above it are off it until the task takes the cut away.
    if (at < task.keys.length - 1) away ||= (await page.evaluate(stageIn)).cut !== before.cut
    // A window that the act opened comes with a short glide: it is measured once it has had the rest that a watched hand gives it.
    if (await page.evaluate(windowBox)) {
      await sleep(PACE.opened)
      opened = await page.evaluate(windowBox)
    }
    if (!('type' in act)) continue
    // A lesson may go through the list by acts of its own: its key, a word, Enter. The word is then typed into the list.
    if (!(await page.evaluate(listStands, true))) typed = (await page.evaluate(typedField)) ?? typed
    else {
      // The list opens with a short glide: it is measured once it has had the rest that a watched hand gives it.
      await sleep(PACE.opened)
      await watched.whenTyped()
    }
  }
  if (!(await done())) return null
  await cameraRests(page, FILM.answer)
  const after = await page.evaluate(stageIn)
  const changed = Object.entries(after.shapes)
    .filter(([id, shape]) => before.shapes[id]?.label !== shape.label || before.shapes[id]?.at !== shape.at || before.marked.includes(id) !== after.marked.includes(id))
    .map(([, shape]) => shape.label)
  // A run the task began or stepped: one that played already as the task began moves on by itself.
  const run = !before.run.playing && (after.run.playing || after.run.beat !== before.run.beat)
  const stillInHand = after.shapes[before.marked[0]]
  // The connectors that came or are others, where every shape kept its name and its place: on such a stage they are what the task did.
  const sameShapes = Object.entries(after.shapes).every(([id, shape]) => before.shapes[id]?.label === shape.label && before.shapes[id]?.at === shape.at)
  const ends = sameShapes ? Object.entries(after.lines).filter(([id, line]) => JSON.stringify(before.lines[id]) !== JSON.stringify(line)).flatMap(([, [from, to]]) => [from, to]) : []
  // Shapes that are others in their layer alone look the same on a flat stage: the first part round the stage in which words turned says it.
  const shapesNow = Object.entries(after.shapes)
  const lifted = after.view.startsWith('2d') && shapesNow.some(([id, shape]) => before.shapes[id]?.at !== shape.at) && shapesNow.every(([id, shape]) => before.shapes[id]?.label === shape.label && before.shapes[id]?.place === shape.place && before.marked.includes(id) === after.marked.includes(id))
  let turned = []
  // A part of the window may be scrolled: words under the window's foot are in no picture.
  const view = page.viewportSize()
  const inWindow = (words) => words.left >= 0 && words.top >= 0 && words.right <= view.width && words.bottom <= view.height
  for (const selector of lifted ? far : []) {
    const says = await page.evaluate(saysIn, selector)
    const fresh = says.filter((words) => !farBefore.has(wordAt(words)) && inWindow(words))
    if (fresh.length === 0) continue
    // With the words on their lines, so that a figure that turned is read with its row.
    turned = says.filter((words) => fresh.some((one) => onOneLine(one, words)))
    break
  }
  const walked = marks.every((marked, i) => marked.length === 1 && marked[0] !== marks[i - 1]?.[0]) ? marks.map(([id]) => after.shapes[id].label) : []
  return {
    window: page.viewportSize(),
    ringed: { shape: ringed?.shape === true, box: ringBox },
    inHand,
    inHandAfter: stillInHand ? ((await boxesOf(page, [stillInHand.label], tables))[0] ?? null) : null,
    changed: await boxesOf(page, changed, tables),
    first: run ? await boxesOf(page, after.first, tables) : [],
    all: [...all, ...(await every())],
    said: (await page.evaluate(saysIn, VIEW_CARD)).filter((words) => !saidBefore.has(words.text)),
    beside: (await page.evaluate(saysIn, ringPart)).filter((words) => !besideBefore.has(words.text)),
    walked: await boxesOf(page, walked, tables),
    joined: await boxesOf(page, [...new Set(ends)], tables),
    opened: (await page.evaluate(windowBox)) === null ? opened : null,
    turned,
    away: away && after.cut === before.cut,
    list,
    typed,
    view: before.view !== after.view,
    run,
    ringTurned: (await page.evaluate(wordsIn, ringBox)) !== ringSaid,
  }
}

/* ------------------------------------------------------------------- the hand */

/** The pointer from one point to another as a hand moves it: eased, over `FILM.glide`. */
async function glide(page, from, to) {
  const steps = Math.round(FILM.glide / 30)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
    await page.mouse.move(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased)
    await sleep(30)
  }
}

/** Tells the page the caps of the key that goes down next: asked of the page, so that they are the ones the digest holds. */
const expectCaps = (page, chord) => page.evaluate((key) => window.__clip.expect(key === null ? null : window.__app.tutorials.caps(key)), chord)

/** Lays the pointer and the caps for a part: the caps at its foot, both sized so that they read on the card. */
const lay = (page, part) => page.evaluate(([box, scale]) => window.__clip.place(box, scale), [part, part.width / FILM.shown])

/**
 * The parts a film shows in turn (`filmShows` of ./tutorials-clip-film.mjs) and the one that is shown now: the
 * pictures are taken of it, and the pointer and the caps are laid for it.
 */
export function showing(page, parts) {
  let now = 0
  return {
    part: () => parts[now],
    /** The list of commands has closed: the film cuts to the part that shows the answer, where it has one. */
    async listClosed() {
      if (now === parts.length - 1) return
      now++
      await lay(page, parts[now])
    },
  }
}

/** In the page: the names of the shapes that are marked. */
function namesMarked() {
  const nodes = window.__app.useDoc.getState().doc.nodes
  return window.__app.useUI.getState().selection.nodeIds.map((id) => nodes[id]?.label)
}

/**
 * One act of a task's `keys` at the film's pace. A command and a key by the walk's helpers, their caps told to
 * the page first; a typed text with no cap. A command that has no key of its own is done by the list of commands:
 * the caps of the list's key are told, they are taken down as the title is typed (a typed letter is no cap), and
 * Enter is a cap; a lesson whose own acts open the list, type a word into it and press Enter is shown the same
 * way. THE RECORDER'S OWN HAND: one shape is selected by the pointer, which
 * glides from the corner of the part to the shape and presses it (the walk's `carryOut` marks it by Tab). Of
 * several shapes that an act selects, each that is not marked yet is pressed in turn, with Shift held and its
 * cap shown once one of them is marked.
 * Answers what it did; null where it could not.
 */
async function act(page, one, shown, tables) {
  if ('select' in one) {
    const names = [one.select].flat()
    const several = names.length > 1
    let from = cornerOf(shown.part())
    for (const name of names) {
      // Of several, a shape that is marked already is left alone and each further one is pressed with Shift held, so that the others keep their mark.
      const marked = await page.evaluate(namesMarked)
      const adds = several && marked.length > 0 && marked.every((other) => names.includes(other))
      if (adds && marked.includes(name)) continue
      const box = (await ringRound(page, { shape: name }, tables)).target?.boxes[0]
      if (!box) return null
      const to = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
      await glide(page, from, to)
      if (adds) {
        await expectCaps(page, 'Shift')
        await page.keyboard.down('Shift')
      }
      await page.mouse.down()
      await sleep(FILM.press)
      await page.mouse.up()
      if (adds) await page.keyboard.up('Shift')
      from = to
    }
    return `the pointer on ${names.join(', then with Shift on ')}`
  }
  if ('run' in one) {
    await expectCaps(page, (await keysFor(page, one.run))[0] ?? (await keysFor(page, COMMANDS.palette))[0] ?? null)
    let closed = null
    const did = await carryOut(page, one, {
      ...PACE,
      whenOpened: async () => {
        await page.evaluate(() => window.__clip.clear())
        // The page says the moment the list closes: the press of Enter comes back later, once the app has begun its answer.
        closed = holds(page, listStands, false, LIMITS.task).then(() => shown.listClosed())
      },
      whenTyped: () => expectCaps(page, 'Enter'),
    })
    await closed
    return did
  }
  // The list that an act of the lesson opened by its key: the cap comes down as a word is typed into it, and the
  // film cuts to the answer once a key of the lesson has closed it; a key that leaves it open cuts nothing.
  if ('type' in one && (await page.evaluate(listStands, true))) await page.evaluate(() => window.__clip.clear())
  if (!('press' in one)) return carryOut(page, one, PACE)
  await expectCaps(page, one.press)
  const closes = (await page.evaluate(listStands, true)) ? holds(page, listStands, false, FILM.answer).then((closed) => closed && shown.listClosed()) : null
  const did = await carryOut(page, one, PACE)
  await closes
  return did
}

/** A task's whole hand, as a film shows it (`shown`: `showing`): a rest, each act, what the app does in answer, a rest. False where an act could not be done. */
export async function hand(page, task, shown, tables) {
  await sleep(FILM.rest)
  for (const [i, one] of task.keys.entries()) {
    if (i > 0) await sleep(FILM.between)
    if ((await act(page, one, shown, tables)) === null) return false
  }
  await cameraRests(page, FILM.answer)
  await sleep(FILM.end)
  return true
}

/** Where the pointer comes from: a corner of the part, so that it is in the first picture and its way lies inside the part. */
const cornerOf = (part) => ({ x: part.x + part.width * 0.12, y: part.y + part.height * 0.85 })

/**
 * Lays the pointer and the caps for the part a film shows first, sized so that on the card a cap's letters are 11 px or more and the
 * pointer 16, and hides the card and the ring. `pointed`: the hand is the pointer, which then waits in its corner.
 * Answers once the stage rests, so that the film begins on a still picture: whether it came to rest.
 */
export async function setFor(page, part, pointed) {
  await lay(page, part)
  await page.evaluate(() => window.__clip.hide())
  if (pointed) await page.mouse.move(cornerOf(part).x, cornerOf(part).y)
  return stageRests(page)
}

/* ------------------------------------------------------------------ the pictures */

/** Playwright's own ffmpeg, under the folder its browsers are kept in; null where there is none. */
export function ffmpegPath() {
  const home = os.homedir()
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(home, '.cache/ms-playwright'), path.join(home, 'Library/Caches/ms-playwright'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'ms-playwright')].filter(Boolean)
  for (const root of roots) {
    if (!fs.existsSync(root)) continue
    for (const folder of fs.readdirSync(root).filter((name) => name.startsWith('ffmpeg-')).sort().reverse()) {
      const found = fs.readdirSync(path.join(root, folder)).find((name) => /^ffmpeg-(linux|mac|win64)/.test(name))
      if (found) return path.join(root, folder, found)
    }
  }
  return null
}

/**
 * Films the page while `doing` runs: a picture every tenth of a second of the part that is shown at that moment
 * (`part()`: a film cuts where it changes), piped to ffmpeg, which writes VP9 in WebM at the film's size. A picture that came late stands for the moments it missed, so the film keeps
 * the clock's time. Answers what `doing` answered and three of the pictures (the first, the middle, the last).
 */
export async function film(page, part, file, ffmpeg, doing) {
  const encoder = spawn(ffmpeg, [
    '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FILM.fps), '-i', 'pipe:0',
    '-vf', `scale=${FILM.width}:${FILM.height}:flags=lanczos`,
    '-c:v', 'libvpx-vp9', '-crf', '32', '-b:v', '0', '-deadline', 'good', '-cpu-used', '1', '-threads', '1', '-g', '300', '-pix_fmt', 'yuv420p', '-an',
    '-fflags', '+bitexact', '-flags:v', '+bitexact', '-y', file,
  ], { stdio: ['pipe', 'ignore', 'inherit'] })
  const written = new Promise((resolve) => encoder.on('close', (code) => resolve(code === 0)))
  encoder.stdin.on('error', () => {})
  let over = false
  const answer = doing().finally(() => (over = true))
  const from = Date.now()
  const pictures = []
  let slots = 0
  while (!over) {
    const due = from + (slots * 1000) / FILM.fps
    if (Date.now() < due) await sleep(due - Date.now())
    const asked = part()
    const picture = await page.screenshot({ type: 'jpeg', quality: 95, clip: asked, scale: 'device', caret: 'initial' })
    // The film cut while this picture was on its way: it is of the part that is shown no longer, and the next one stands for its moments.
    if (asked !== part()) continue
    const upTo = Math.floor(((Date.now() - from) * FILM.fps) / 1000)
    for (; slots <= upTo; slots++) encoder.stdin.write(picture)
    pictures.push(picture)
  }
  encoder.stdin.end()
  const ok = (await written) && fs.existsSync(file)
  return { did: await answer, ok, seconds: slots / FILM.fps, pictures: [pictures[0], pictures[Math.floor(pictures.length / 2)], pictures[pictures.length - 1]] }
}

/** What the tutorials' own parts are found by, for the page's script. */
export const OVERLAY_HOOKS = { card: HOOKS.card, anyRing: HOOKS.anyRing }
