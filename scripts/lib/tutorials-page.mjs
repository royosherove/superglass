// What the walk of the tutorials (../walk-tutorials.mjs) READS of one page of the running app, and the states it
// waits for there, each with a limit; with the few tables of what the walk names on a page (the app's own
// commands, the browser's keys, the tutorials' hooks). Nothing here presses a key (./tutorials-keys.mjs does),
// writes a store or holds an expectation: a tutorial's tasks (./tutorials-task.mjs) and the steps beside the
// lessons (./tutorials-steps.mjs, ./tutorials-safe.mjs) do, with what these functions answer.
import { BOOT_TIMEOUT, browserKey } from './harness.mjs'

/** Every wait has a limit, in milliseconds. */
export const LIMITS = { opens: 60_000, task: 45_000, ring: 10_000, rests: 6_000, page: 30_000, small: 8_000, step: 300_000 }

/** The window a tutorial is walked and filmed in, one pixel a point: the walk's pictures and the films are of this size. */
export const TUTORIALS_VIEWPORT = { width: 1280, height: 720 }

/** The app's own commands the walk presses beside the lessons' own, by the keys the page gives for them. */
export const COMMANDS = {
  list: 'help.tutorials',
  palette: 'help.palette',
  next: 'select.next',
  add: 'select.add',
  menus: 'help.menuBar',
  bars: 'focus.next',
  fresh: 'file.new',
  copy: 'edit.duplicate',
  box: 'insert.roundedBox',
  present: 'factory.present',
  chrome: 'view.ui',
  play: 'run.toggle',
  flat: 'view.2d',
  spatial: 'view.3d',
  /** The command that opens a view of AI factory, and the one that starts a tutorial from the palette. */
  view: (id) => `factory.view.${id}`,
  tutorial: (id) => `help.tutorial.${id}`,
}

/**
 * The keys of the browser's storage the walk names, as the app writes them. A script cannot import them, so each
 * key's own part stands here a second time, ONCE, until the page hands its table of keys over; what a key begins
 * with is the declaration's (`browserKey`).
 */
export const KEPT = {
  theme: browserKey('theme'),
  autosave: browserKey('autosave.v1'),
  recent: browserKey('recent.v1'),
  welcome: browserKey('factoryWelcome'),
  tutorials: browserKey('tutorials'),
  interface: browserKey('interface'),
  view: browserKey('factoryView'),
  docks: browserKey('dock.2'),
  signs: browserKey('waits'),
  singleKeys: browserKey('singleKeys'),
}

/** What the tutorials' own parts are found by on the page: the card, the ring, the offer, the list and its rows. */
export const HOOKS = {
  card: '[data-tutorial-card]',
  // Placed, and for the task in hand: a card whose place is still to come says so (PLACE_OWED of src/ui/tutorials/usePlace.ts).
  placedCard: '[data-tutorial-card][data-placed]:not([data-place-owed])',
  ring: '[data-tutorial-ring][data-shown]',
  anyRing: '[data-tutorial-ring]',
  offer: '[data-tutorial-offer]',
  list: '[data-testid="tutorial-list"]',
  rows: '[data-testid="tutorial-list"] a[data-tutorial]',
}

/** The cards on the stage, and what the ones the walk knows by their words begin with. */
const STAGE_CARDS = '.app__stage [data-stage-bar]:not([data-tutorial-row])'
export const BEGINS = { offer: /^Tutorials\s*(\S.* is \d+ small tasks on a practice drawing:|Each is a few small tasks)/, newcomer: /^Tutorials\s*\S.* is \d+ small tasks on a practice drawing:/, welcome: /^AI factory\s*\w+ views of this diagram:/, offerOrList: /^Tutorials/ }

/* ------------------------------------------------------------------ small helpers */

export const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

/** What was seen, as one line. */
export function say(seen) {
  let text
  if (typeof seen === 'string') text = seen
  else {
    try {
      text = JSON.stringify(seen)
    } catch {
      text = String(seen)
    }
  }
  text = flat(text ?? 'nothing')
  return text.length > 360 ? `${text.slice(0, 357)}…` : text
}

export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

/** Waits until something holds in the page, with a limit. True when it held; false at the limit, or when the page is gone. */
export async function holds(page, test, arg = null, limit = LIMITS.small) {
  try {
    await page.waitForFunction(test, arg, { timeout: limit })
    return true
  } catch {
    return false
  }
}

/** Runs in the page before the app, at every load: writes what the browser is to hold, only where it holds nothing there. */
export function seedIn(entries) {
  try {
    for (const [key, value] of Object.entries(entries)) if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value)
  } catch {
    // A page with no storage is not the app's.
  }
}

/** Everything the walk reads of a page. It runs in the page and writes nothing. */
function lookIn(hooks) {
  const app = window.__arch3d
  if (!app?.useUI || !app.useDoc) return null
  const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
  const boxOf = (el) => {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && window.getComputedStyle(el).visibility !== 'hidden'
  }
  // A sentence as the card draws it: its words, and each key as the caps it is drawn with.
  const pieces = (el) => {
    if (!el) return null
    const out = []
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) out.push({ text: child.textContent })
        else if (child.nodeType !== 1 || child.matches('svg')) continue
        else if (child.matches('kbd')) {
          const caps = [...child.querySelectorAll('kbd')].map((cap) => cap.textContent)
          out.push({ caps: caps.length > 0 ? caps : [child.textContent] })
        } else walk(child)
      }
    }
    walk(el)
    return out
  }
  const ui = app.useUI.getState()
  const store = app.useDoc.getState()
  const doc = store.doc
  const run = app.factory?.useRun ? app.factory.useRun.getState() : null
  const handle = app.tutorials
  const state = typeof handle?.state === 'function' ? handle.state() : null
  const card = document.querySelector(hooks.card)
  const ring = document.querySelector(hooks.ring)
  const stage = document.querySelector('.app__stage')
  // The card's own row (an empty box that keeps it for the stage's fit while the card stands beside a ring) is no bar.
  const bars = stage ? [...stage.querySelectorAll('[role="toolbar"], [data-stage-bar]:not([data-tutorial-row])')].filter((el) => el !== card && !(card && card.contains(el)) && shown(el)) : []
  const active = document.activeElement
  const inCard = !!card && !!active && card.contains(active)
  const part = (name) => card?.querySelector(`[data-tutorial-${name}]`) ?? null
  const legend = document.querySelector('[data-testid="legend"]')
  return {
    state,
    address: window.location.search,
    card: card
      ? {
          of: card.getAttribute('data-tutorial-card'),
          phase: card.getAttribute('data-phase'),
          box: boxOf(card),
          count: flat(part('count')?.textContent),
          say: pieces(part('say')),
          then: pieces(part('then')),
          end: pieces(part('end')),
          // At an end: the line that names the key which brings the keyboard to the card's buttons.
          keys: pieces(part('keys')),
          note: part('note') ? flat(part('note').textContent) : null,
          text: flat(card.textContent),
          buttons: [...card.querySelectorAll('button')].map((button) => ({ name: button.getAttribute('data-tutorial-button'), text: flat(button.textContent), waits: button.disabled })),
          keyboardOn: inCard ? (active.getAttribute('data-tutorial-button') ?? flat(active.textContent)) : null,
        }
      : null,
    ring: ring ? { of: ring.getAttribute('data-tutorial-ring'), box: boxOf(ring) } : null,
    rings: document.querySelectorAll(hooks.anyRing).length,
    stage: boxOf(stage),
    window: { width: window.innerWidth, height: window.innerHeight },
    bars: bars.map((el) => ({ what: el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? String(el.className).split(' ')[0], box: boxOf(el) })),
    // The legend, and whether all it has is shown (nothing of it is cut off by its own box). What it lays out
    // only to take a measure of (`inert`: never drawn, never reached) is nothing it has to say.
    legend: legend && shown(legend) ? { ...boxOf(legend), whole: [legend, ...legend.querySelectorAll('*')].every((el) => el.closest('[inert]') !== null || el.scrollHeight <= el.clientHeight + 1 || window.getComputedStyle(el).overflowY === 'visible') } : null,
    ui: {
      app: ui.appMode,
      view: ui.factoryView,
      mode: ui.viewMode,
      zoom: ui.zoomPercent,
      tool: ui.tool,
      dialog: ui.dialog,
      editing: ui.editing !== null && ui.editing !== undefined,
      shown: ui.showUI,
      waits: ui.waits,
      docks: Object.fromEntries(Object.entries(ui.dock ?? {}).map(([view, dock]) => [view, !!dock?.open])),
      selected: ui.selection.nodeIds.map((id) => doc.nodes[id]?.label ?? id),
      toasts: (ui.toasts ?? []).map((toast) => flat(toast.message)),
    },
    doc: { id: doc.id, name: doc.name, shapes: Object.values(doc.nodes).map((node) => node.label), connectors: Object.keys(doc.edges).length, past: store.past.length, future: store.future.length, dirty: !!store.dirty },
    run: run ? { status: run.status, beat: run.beat, playing: run.playing === true } : null,
    keyboard: !active || active === document.body ? 'the page' : active.closest('.app__stage') && !inCard ? 'the stage' : inCard ? 'the card' : (active.getAttribute('role') ?? active.tagName.toLowerCase()),
    // What exactly has the keyboard: the element's kind ("textarea" while a name is typed).
    holder: active && active !== document.body ? active.tagName.toLowerCase() : null,
    views: [...document.querySelectorAll('.factory-tabs [role="tab"]')].map((tab) => (tab.id.match(/-tab-([a-z]+)$/) ?? [])[1]).filter(Boolean),
  }
}

export async function look(page) {
  try {
    return await page.evaluate(lookIn, HOOKS)
  } catch {
    return null
  }
}

/**
 * Where what a task points at is on the page, found without the app's own finder, and the ring as it stands in
 * that same look (a card that grows moves both, a frame apart). `{ every: 'shape' }` in the place of a task's
 * point answers the boxes of all the shapes on the stage. Runs in the page.
 */
function targetIn({ point, places, regions, ring }) {
  const app = window.__arch3d
  const boxOf = (el) => {
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
  }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const ringed = document.querySelector(ring)
  /** A shape's box on the page: the corners of its box in space, through the live camera, cut to the stage. Null where nothing of it is on the stage. */
  const shapeBox = (doc, root, node) => {
    const ground = doc.layers.findIndex((layer) => layer.id === doc.groundLayerId)
    const at = doc.layers.findIndex((layer) => layer.id === node.layerId)
    const base = (at - Math.max(0, ground)) * doc.settings.layerSpacing + (node.lift ?? 0)
    const canvas = root.gl.domElement.getBoundingClientRect()
    const turn = ((node.rotation ?? 0) * Math.PI) / 180
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    const hw = node.size.width / 2
    const hd = node.size.depth / 2
    root.camera.updateMatrixWorld()
    const xs = []
    const ys = []
    for (const [dx, dz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      for (const y of [base, base + node.size.height]) {
        const v = root.camera.position.clone().set(node.position.x + dx * cos - dz * sin, y, node.position.z + dx * sin + dz * cos).project(root.camera)
        xs.push(canvas.left + ((v.x + 1) / 2) * canvas.width)
        ys.push(canvas.top + ((1 - v.y) / 2) * canvas.height)
      }
    }
    const stage = document.querySelector('.app__stage')?.getBoundingClientRect() ?? canvas
    const box = { left: Math.max(Math.min(...xs), stage.left), top: Math.max(Math.min(...ys), stage.top), right: Math.min(Math.max(...xs), stage.right), bottom: Math.min(Math.max(...ys), stage.bottom) }
    return box.right - box.left > 0 && box.bottom - box.top > 0 ? box : null
  }
  const find = () => {
    if ('command' in point) {
      // The ONE control the ring is due round: the first on the stage (a sentence says "the button under the
      // drawing", and the top bar has one too), else the first in the rest of the window that is no row of a list.
      const controls = [...document.querySelectorAll(`button[data-command="${CSS.escape(point.command)}"]`)].filter(shown)
      const onStage = controls.filter((el) => el.closest('.app__stage') !== null)
      const elsewhere = controls.filter((el) => el.closest('[role="dialog"], [role="menu"], [role="listbox"]') === null)
      const control = onStage[0] ?? elsewhere[0] ?? null
      return { what: `the control of ${point.command} ${onStage.length > 0 ? 'on the stage' : 'in the window'}`, boxes: control ? [boxOf(control)] : [], margin: 3 }
    }
    if ('place' in point || 'region' in point) {
      const selector = 'region' in point ? regions[point.region] : places[point.place]
      const what = 'region' in point ? `the ${point.region}` : `the place ${point.place}`
      if (!selector) return { what, boxes: [], unknown: true, margin: 3 }
      const found = [...document.querySelectorAll(selector)].filter(shown)
      return { what, boxes: found.slice(0, 1).map(boxOf), margin: 'region' in point ? -3 : 3 }
    }
    if ('menu' in point) {
      // The row that runs the command where an open menu shows it; else the row of the submenu that holds it, until
      // that opens; else the menu's own button on the bar (in a narrow window, the one button the bar folds into).
      const rows = [...document.querySelectorAll(`[role="menu"] [data-menu-command~="${CSS.escape(point.row)}"]`)].filter(shown)
      const row = rows.find((el) => !el.hasAttribute('aria-haspopup')) ?? rows.filter((el) => el.getAttribute('aria-expanded') !== 'true').at(-1) ?? null
      const found = row ?? [...document.querySelectorAll(`[data-menu~="${CSS.escape(point.menu)}"]`)].filter(shown)[0] ?? null
      return { what: row ? `the row of ${point.row} in the open menu` : `the button of the menu ${point.menu}`, boxes: found ? [boxOf(found)] : [], margin: 3 }
    }
    const doc = app.useDoc.getState().doc
    const root = app.bridge?.root
    if ('every' in point) return { what: 'the shapes on the stage', boxes: root ? Object.values(doc.nodes).map((node) => shapeBox(doc, root, node)).filter(Boolean) : [] }
    const wanted = String(point.shape).trim().toLowerCase()
    const node = Object.values(doc.nodes).find((one) => one.label.trim().toLowerCase() === wanted)
    const box = node && root ? shapeBox(doc, root, node) : null
    return { what: `the shape ${point.shape}`, boxes: box ? [box] : [], shape: true, margin: 3 }
  }
  return { ...find(), ring: ringed ? boxOf(ringed) : null }
}

/** Whether a ring stands round a box: each edge where the box's is, a few pixels out; round a shape, with room for the name under it. */
function isRound(ring, box, { margin, shape }) {
  if (!ring || !box) return false
  if (shape) {
    const inside = ring.left <= box.left + 4 && ring.top <= box.top + 4 && ring.right >= box.right - 4 && ring.bottom >= box.bottom - 4
    const close = ring.left >= box.left - 70 && ring.top >= box.top - 70 && ring.right <= box.right + 70 && ring.bottom <= box.bottom + 70
    return inside && close
  }
  const near = (a, b) => Math.abs(a - b) <= 3
  return near(ring.left, box.left - margin) && near(ring.top, box.top - margin) && near(ring.right, box.right + margin) && near(ring.bottom, box.bottom + margin)
}

export const round = (box) => (box ? `${Math.round(box.left)},${Math.round(box.top)} to ${Math.round(box.right)},${Math.round(box.bottom)}` : 'nothing')
export const overlaps = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1

/** The open view's card among the bars a look answers, by the name it wears on the page. */
const VIEW_CARD = 'stage-card'

/**
 * The bars and cards of the stage the tutorial's card lies over and may not, from what a look answered. It lies
 * over no bar, ever. It may lie over the open view's card where a shape is in hand and the ring is not on that
 * card: it stands on the view's card before it stands on the shape the task is about (see
 * src/ui/tutorials/placeByRing.ts).
 */
export function liesOver(seen) {
  const card = seen?.card ?? null
  if (!card || !seen.stage) return []
  const inHand = seen.ui.selected.length > 0
  const allowed = (bar) => bar.what === VIEW_CARD && inHand && !(seen.ring && overlaps(seen.ring.box, bar.box))
  return seen.bars.filter((bar) => overlaps(card.box, bar.box) && !allowed(bar)).map((bar) => bar.what)
}
export const within = (inner, outer, slack = 1) => inner.left >= outer.left - slack && inner.top >= outer.top - slack && inner.right <= outer.right + slack && inner.bottom <= outer.bottom + slack

/** A sentence of the card as one line, its keys as their caps joined. */
export const cardText = (pieces) => flat((pieces ?? []).map((piece) => ('text' in piece ? piece.text : piece.caps.join('+'))).join(''))

/**
 * Whether the card says a sentence of the table. The table gives a key in words ("Ctrl+Right arrow") and the
 * card draws it as caps ("Ctrl", "→"): the words outside the keys must be the same, in order, and every cap that
 * is a word or a letter must stand in the table's key at that place.
 */
export function saysTheSame(pieces, text) {
  if (!pieces || text === null || text === undefined) return false
  const escape = (piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const mark = '\u0001'
  const drawn = flat(pieces.map((piece) => ('text' in piece ? piece.text : mark)).join(''))
  const caps = pieces.filter((piece) => 'caps' in piece).map((piece) => piece.caps)
  const found = new RegExp(`^${drawn.split(mark).map(escape).join('(.+?)')}$`).exec(flat(text))
  if (!found) return false
  return caps.every((group, i) => group.every((cap) => !/^[\x20-\x7e]+$/.test(cap) || found[i + 1].toLowerCase().includes(cap.toLowerCase())))
}

/**
 * In the page: answers true once `read(given)` was the same for `frames` frames running, false after `limit`
 * milliseconds. A reading that throws ends the wait (it is rejected): inside a frame nobody would hear it.
 */
const untilTheSame = (read, given, frames, limit) =>
  new Promise((resolve, reject) => {
    const from = Date.now()
    let last = null
    let same = 0
    const tick = () => {
      try {
        const now = read(given)
        same = now === last ? same + 1 : 0
        last = now
      } catch (error) {
        reject(error)
        return
      }
      if (same >= frames || Date.now() - from > limit) resolve(same >= frames)
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })

/**
 * Waits until something of the page stands still: what `read` answers there is the same for `frames` frames
 * running, `limit` milliseconds at the most. Answers whether it came to rest. `read` runs in the page, as a
 * function handed to `page.evaluate` does: it sees `given` (plain data) and nothing else of the script.
 */
export const standsStill = (page, read, given, frames, limit) => page.evaluate(`(${untilTheSame})(${read}, ${JSON.stringify(given)}, ${frames}, ${limit})`).catch(() => false)

/** Waits until the camera and the ring stand still: three frames running with the same zoom and the same ring. */
export const rests = (page) =>
  standsStill(
    page,
    (hook) => {
      const ring = document.querySelector(hook)?.getBoundingClientRect()
      return `${window.__arch3d.useUI.getState().zoomPercent} ${ring ? [ring.left, ring.top, ring.width, ring.height].map(Math.round).join(',') : ''}`
    },
    HOOKS.ring,
    3,
    LIMITS.rests,
  )

/** Waits until the engine says a task is in hand (by its id), or that the tutorial has ended ('ended'). */
export const taskInHand = (page, tutorial, task, limit = LIMITS.task) =>
  holds(
    page,
    ([id, wanted]) => {
      const now = window.__arch3d?.tutorials?.state?.()
      if (!now || now.tutorial !== id) return false
      return wanted === null ? now.ended === true : now.phase === 'task' && now.task === wanted
    },
    [tutorial, task],
    limit,
  )

/** Waits until the engine says that a task of a tutorial is in hand, whichever. */
export const someTaskInHand = (page, tutorial, limit = LIMITS.opens) =>
  holds(
    page,
    (id) => {
      const now = window.__arch3d?.tutorials?.state?.()
      return !!now && now.tutorial === id && now.phase === 'task'
    },
    tutorial,
    limit,
  )

/** Whether a lesson loaded in a page whose app is up: its table is in the page's list. Null where the page does not answer. */
export const lessonLoaded = (page, tutorial) => page.evaluate((id) => window.__arch3d.tutorials.list().some((one) => one.id === id), tutorial).catch(() => null)

/** Waits until the ring that is shown is the ring of a task. */
export const ringIsOf = (page, task) => holds(page, ([ring, id]) => document.querySelector(ring)?.getAttribute('data-tutorial-ring') === id, [HOOKS.ring, task], LIMITS.ring)

/**
 * Waits until the card stands where the page has placed it FOR GOOD. The page places the card as the ring comes
 * to rest, and where a task's keys make the view glide it places it AGAIN when the card's own look at the drawing
 * (four times a second) finds the drawing at rest: about a second after the keys, with a first frame that can lie
 * over a bar or past the stage's edge (measured). A walk that read the card after the first
 * placing met that frame when it ran a quarter of a second late: red in a whole pass, green alone. So the card is
 * read once the camera AND the card's box (place and size) have been the same for 24 frames running and for 700 ms:
 * two looks of the card's own and a little more. No more than the limit of every rest is waited. The page says
 * while the card's place for the task in hand is still to come (`HOOKS.placedCard`): a card that says so is not
 * read, and its stillness is counted from the moment it says so no longer.
 */
export const cardIsPlaced = async (page) =>
  (await holds(page, (card) => document.querySelector(card) !== null, HOOKS.placedCard)) &&
  page
    .evaluate(
      ([card, frames, span, limit]) =>
        new Promise((resolve) => {
          const read = () => {
            const box = document.querySelector(card)?.getBoundingClientRect()
            return `${JSON.stringify(window.__arch3d?.bridge?.camera?.getPose?.() ?? null)} ${box ? [box.left, box.top, box.width, box.height].map(Math.round).join(',') : ''}`
          }
          const began = performance.now()
          let was = read()
          let since = began
          let same = 0
          const tick = () => {
            const now = performance.now()
            const is = read()
            if (is === was) same++
            else {
              was = is
              since = now
              same = 0
            }
            if (same >= frames && now - since >= span) return resolve(true)
            if (now - began > limit) return resolve(false)
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        }),
      [HOOKS.placedCard, 24, 700, LIMITS.rests],
    )
    .catch(() => false)

/**
 * Watches in the page, at every frame from now on, where the tutorial's card is DRAWN: a card that is on the page
 * with no place is not drawn (its sheet hides it), and is no reading. `cardDrawnAt` ends the watch and answers
 * each place the card was drawn in, in order, as "left,top" in whole pixels.
 */
export const watchCardDrawn = (page) =>
  page.evaluate((hook) => {
    const places = []
    const watch = { places, frame: 0 }
    const read = () => {
      const card = document.querySelector(hook)
      if (card && window.getComputedStyle(card).visibility !== 'hidden') {
        const box = card.getBoundingClientRect()
        const at = `${Math.round(box.left)},${Math.round(box.top)}`
        if (places.at(-1) !== at) places.push(at)
      }
      watch.frame = requestAnimationFrame(read)
    }
    watch.frame = requestAnimationFrame(read)
    window.__walkCardDrawn = watch
  }, HOOKS.card)

export const cardDrawnAt = (page) =>
  page.evaluate(() => {
    cancelAnimationFrame(window.__walkCardDrawn.frame)
    return window.__walkCardDrawn.places
  })

/** Waits until the app and the tutorials' whole handle are on the page. */
export async function appIsUp(page) {
  try {
    await page.waitForFunction(() => !!window.__arch3d?.bridge?.root && !!window.__arch3d.tutorials, null, { timeout: BOOT_TIMEOUT })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => window.__arch3d.tutorials.ready())
    return true
  } catch {
    return false
  }
}

/** Every key of the browser's `localStorage`, as the page reads it. */
export const storageOf = (page) => page.evaluate(() => Object.fromEntries(Object.keys(window.localStorage).sort().map((key) => [key, window.localStorage.getItem(key)])))

/** The keys in which two readings of a browser's storage differ, but the ones named. */
export function differs(before, after, but = []) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].filter((key) => !but.includes(key) && before[key] !== after[key]).sort()
}

/** Two frames of the page: what is drawn a frame behind something else has followed by then. */
export const twoFrames = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))).catch(() => {})

/**
 * Looks at the ring and at what a task points at until the ring is round it. The ring follows what it rings a
 * frame behind (a view's card that fills in, a shape that glides): both are read in one look, and looked at again
 * two frames on, thirty looks at the most. `tables` are the page's own (`readTables`). Answers the last look
 * (null where the page gave none) and whether the ring was round it.
 */
export async function ringRound(page, point, { places, regions }) {
  let target = null
  let roundIt = false
  for (let looks = 0; looks < 30 && !roundIt; looks++) {
    try {
      target = await page.evaluate(targetIn, { point, places, regions, ring: HOOKS.ring })
    } catch {
      target = null
    }
    const ringNow = target?.ring ?? null
    roundIt = ringNow !== null && (target?.boxes ?? []).some((box) => isRound(ringNow, box, target))
    if (!roundIt) await twoFrames(page)
  }
  return { target, roundIt }
}

/** The address of a tutorial's own page. */
export const tutorialAddress = (id) => `/?tutorial=${encodeURIComponent(id)}`

/** The boxes on the page of every shape on the stage, through the live camera. */
const shapeBoxes = (page) => page.evaluate(targetIn, { point: { every: 'shape' }, places: {}, regions: {}, ring: HOOKS.ring }).then((found) => found.boxes, () => [])

/**
 * What lies under a card of the stage: looked at until no shape does, with a limit (a view that makes room for a
 * card backs off a moment after the card is there), and read once the view rests. Answers the card's box, how
 * many shapes are on the stage and how many of them lie under the card.
 */
export async function roomUnder(page, card) {
  const read = async () => {
    const box = await page
      .evaluate((selector) => {
        const r = document.querySelector(selector)?.getBoundingClientRect()
        return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null
      }, card)
      .catch(() => null)
    const shapes = await shapeBoxes(page)
    return { card: box ? round(box) : null, shapes: shapes.length, under: box ? shapes.filter((shape) => overlaps(shape, box)).length : null }
  }
  const until = Date.now() + LIMITS.small
  while ((await read()).under !== 0 && Date.now() < until) await twoFrames(page)
  // A view on its way passes through "none under it" too: what counts is the view at rest.
  await rests(page)
  return read()
}

/* ------------------------------------------------------------ the page's own tables */

/**
 * What the page answers of its tutorials: the table of the listed ones, every row with why it is out, and the two
 * tables a ring is held against, each name with its selector: the places a task may name and the parts of the
 * window. Null for a table the handle does not answer.
 */
export async function readTables(page) {
  // A tutorial about a view is listed once that view is on the strip: the strip first, then the table.
  await holds(page, () => document.querySelectorAll('.factory-tabs [role="tab"]').length >= 4, null, LIMITS.small)
  await page.evaluate(() => window.__arch3d.tutorials.ready())
  return page.evaluate(() => {
    const handle = window.__arch3d.tutorials
    const answered = (name) => (typeof handle[name] === 'function' ? handle[name]() : null)
    return { list: handle.list(), doors: handle.doors(), places: answered('places'), regions: answered('regions') }
  })
}

/* --------------------------------------------------------- what two looks are held by */

/** A drawing as the steps compare it: its shapes, its connectors, what is marked, flat or 3D. */
export const drawingOf = (now) => (now ? { shapes: now.doc.shapes, connectors: now.doc.connectors, selected: now.ui.selected, mode: now.ui.mode } : null)
export const alike = (a, b) => a !== null && b !== null && b !== undefined && JSON.stringify(a) === JSON.stringify(b)

/** The words of the cards on the stage that begin as `begins` says. `beside`: a selector of what else is looked in (the app's dialogs). */
export const cardsOnStage = (page, begins, beside = null) =>
  page.evaluate(([selector, source]) => [...document.querySelectorAll(selector)].map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()).filter((text) => new RegExp(source).test(text)), [beside ? `${STAGE_CARDS}, ${beside}` : STAGE_CARDS, begins.source])

/** Looks for a card that begins so until one is on the stage, with a limit (a card is a part of the app that loads when it is due). */
export async function cardComes(page, begins) {
  const until = Date.now() + LIMITS.small
  while ((await cardsOnStage(page, begins).catch(() => [])).length === 0 && Date.now() < until) await twoFrames(page)
}

/** The offers of a first tutorial on the stage (to a newcomer and on a person's own drawing, both titled "Tutorials"), by their words. */
export const offersOnStage = (page) => cardsOnStage(page, BEGINS.offer)

/**
 * The welcome card of a browser that holds a drawing: how many stand on the stage (one that lies inside another
 * is counted once), whether the keyboard is on the first button of the only one, and what has the keyboard.
 */
export const welcomeCard = (page) =>
  page.evaluate(
    ([selector, begins]) => {
      const flat = (text) => (text ?? '').replace(/\s+/g, ' ').trim()
      const all = [...document.querySelectorAll(selector)].filter((el) => new RegExp(begins).test(flat(el.textContent)))
      const outer = all.filter((el) => !all.some((other) => other !== el && other.contains(el)))
      const active = document.activeElement
      return { count: outer.length, firstButton: outer.length === 1 && outer[0].querySelector('button') === active, focus: flat(active?.textContent) }
    },
    [`${STAGE_CARDS}, .app__stage [role="dialog"]`, BEGINS.welcome.source],
  )
