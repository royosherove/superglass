import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { CATEGORIES } from '../src/samples/categories.ts'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * Every example of the examples browser, opened by its card as a person opens it in a window of 1280 by 720:
 * whether the names of its shapes and the pictures that its shapes wear can be read as it opens. One case a kind
 * of example. The cards of a kind are read from its tab, so an example that is added later is measured with no
 * line changed here. The examples of one list are read in a taller window too, where nothing is allowed.
 * Everything is asked of the page alone: the dialog, the stage and what the stage records of its names, so the
 * file runs against a built app as against the development server.
 */

/** A window by its size in px. */
interface Size {
  width: number
  height: number
}
/** The window that every example is read in, and the taller one that the examples of `READ_TALLER` are read in too. */
const WINDOW: Size = { width: 1280, height: 720 }
const TALLER: Size = { width: 1280, height: 800 }

test.use({ viewport: WINDOW })

/**
 * The least side of a picture that a shape wears, in px: the least side at which the app draws a sign of its own
 * (the smallest side of src/scene/aws/boundRules.ts).
 */
const SIGN_FLOOR = 14

/** A row: how many names of an example cannot be read as it opens, and how many of its signs stand under the floor. */
interface Allowed {
  names: number
  signs: number
}

/**
 * What is allowed today, by the kind and the name of the example. An example with no row shows no name that
 * cannot be read and no sign under the floor. A row allows no more than it says, and a row whose example shows
 * none of what it allows is taken out.
 */
const ALLOWED: Record<string, Record<string, Allowed>> = {
  'AI factories': {
    'Agent platform 2027': { names: 13, signs: 0 },
    'Shape pack': { names: 168, signs: 230 },
    'AI software factory': { names: 1, signs: 0 },
  },
  'Factory specs': {
    'One station, filled two ways': { names: 0, signs: 6 },
    "A handbook team's page line": { names: 1, signs: 2 },
  },
  C4: {
    'A bike share in layers': { names: 6, signs: 0 },
  },
  Security: {
    "Threats to a rider's app, in layers": { names: 1, signs: 0 },
  },
}

/**
 * The examples that are read in the taller window too, by the name of their tab and their own name. There an
 * example shows no name that cannot be read and no sign under the floor: the taller window has no rows.
 */
const READ_TALLER: Record<string, string[]> = {
  Security: ["A bike share's data flows, with trust boundaries"],
}

const DIALOG = '.ex-dialog'
const tabInFront = (page: Page) => page.locator(`${DIALOG} [role="tab"][aria-selected="true"]`)
const cardNames = (page: Page) => page.locator(`${DIALOG} .ex-card__name`).allTextContents()
const drawingName = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)

type Box = { x: number; y: number; width: number; height: number }
type WithReader = { boxSeen: (id: string) => Box | null }

/**
 * Lays a reader into the page: the box of a shape as the camera shows it, in px of the stage, reckoned from the
 * corners of its body. Null for a shape that is not in the scene.
 */
const layReader = (page: Page): Promise<void> =>
  page.evaluate(() => {
    ;(window as unknown as WithReader).boxSeen = (id) => {
      const { bridge, useDoc } = window.__app
      const { camera, scene, size } = bridge.root
      const body = (useDoc.getState().doc.nodes as Record<string, { size: { width: number; depth: number; height: number } }>)[id]?.size
      const shape = scene.getObjectByName(`node:${id}`)
      if (!body || !shape?.parent) return null
      const across: number[] = []
      const down: number[] = []
      for (const dx of [-body.width / 2, body.width / 2])
        for (const dz of [-body.depth / 2, body.depth / 2])
          for (const dy of [0, body.height]) {
            const corner = shape.parent.localToWorld(shape.position.clone().set(shape.position.x + dx, shape.position.y + dy, shape.position.z + dz)).project(camera)
            across.push(((corner.x + 1) / 2) * size.width)
            down.push(((1 - corner.y) / 2) * size.height)
          }
      return { x: Math.min(...across), y: Math.min(...down), width: Math.max(...across) - Math.min(...across), height: Math.max(...down) - Math.min(...down) }
    }
  })

/**
 * A place of the page over the stage that holds no control and no shape: of a grid of places where the canvas
 * itself is on top, the one farthest from every shape. A shape under the pointer would be named for the pointer.
 */
const freePlace = (page: Page): Promise<{ x: number; y: number } | null> =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const canvas = bridge.root.gl.domElement as HTMLCanvasElement
    const frame = canvas.getBoundingClientRect()
    const boxes = Object.keys(useDoc.getState().doc.nodes)
      .map((id) => (window as unknown as WithReader).boxSeen(id))
      .filter((box) => box !== null)
    /** How far a place of the stage is from a box: 0 inside it. */
    const apart = (x: number, y: number, box: Box) => Math.hypot(Math.max(box.x - x, 0, x - box.x - box.width), Math.max(box.y - y, 0, y - box.y - box.height))
    let best: { x: number; y: number } | null = null
    let farthest = 0
    for (let x = frame.left + 8; x < frame.right; x += 16)
      for (let y = frame.top + 8; y < frame.bottom; y += 16) {
        if (document.elementFromPoint(x, y) !== canvas) continue
        const far = Math.min(...boxes.map((box) => apart(x - frame.left, y - frame.top, box)))
        if (far <= farthest) continue
        farthest = far
        best = { x, y }
      }
    return best
  })

/** How long the names have to stand whole and unchanged before they are read: longer than a name takes to come or to go. */
const STAND = { frames: 40, ms: 700, bound: 20_000 }

/**
 * Whether the names stand: the opening is over, every name in sight is whole and where it stood, and the camera
 * and what the stage records of the names are unchanged, for forty frames in a row and no less than 0.7 s.
 * Looked at in every frame; false where they do not come to rest within the bound.
 */
const namesStand = (page: Page): Promise<boolean> =>
  page.evaluate(
    ({ frames, ms, bound }) =>
      new Promise<boolean>((resolve) => {
        const began = performance.now()
        let was = ''
        let since = began
        let stood = 0
        const look = () => {
          const { bridge } = window.__app
          const group = bridge.root.scene.getObjectByName('shape-names')
          let whole = group?.userData.fresh === false
          const plates: string[] = []
          for (const plate of group?.children ?? []) {
            if (!plate.name.startsWith('name:') || !plate.visible || !plate.userData.box) continue
            if (plate.userData.shown < 1) whole = false
            plates.push(`${plate.name}@${Math.round(plate.userData.box.x)},${Math.round(plate.userData.box.y)}`)
          }
          const now = JSON.stringify([plates, group?.userData.small, group?.userData.shown, bridge.camera?.getPose()])
          const at = performance.now()
          if (whole && now === was) stood += 1
          else {
            stood = 0
            since = at
          }
          was = now
          if (stood >= frames && at - since >= ms) resolve(true)
          else if (at - began > bound) resolve(false)
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    STAND,
  )

/** What an example shows as it has opened. */
interface Read {
  /** The view mode it opened in, the zoom that the view bar shows and the size of the stage in px: said, not held. */
  mode: string
  zoom: number
  stage: string
  /** The shapes on the stage that bear a name, texts and notes apart. */
  named: number
  /** The names that are under the least size of read words, and how many of them stand whole as a readable name. */
  small: number
  whole: number
  /** The small names that do not show, each by its label with what kept it from its places. */
  unread: string[]
  /** The readable names that stand for the pointer or a selection: none, on a stage that nothing points at. */
  inHand: number
  /** The shorter side in px of every shape on the stage that wears a picture, the smallest first. */
  sides: number[]
}

const read = (page: Page): Promise<Read> =>
  page.evaluate(() => {
    const { bridge, useDoc, useUI } = window.__app
    const root = bridge.root
    const group = root.scene.getObjectByName('shape-names')
    const record = group?.userData ?? {}
    const nodes = useDoc.getState().doc.nodes as Record<string, { kind: string; label?: string }>
    const recorded = new Map<string, Box>(((record.shapes ?? []) as Array<{ id: string; box: Box }>).map((shape) => [shape.id, shape.box]))
    const boxOf = (id: string) => recorded.get(id) ?? (window as unknown as WithReader).boxSeen(id)
    let whole = 0
    let inHand = 0
    for (const plate of group?.children ?? []) {
      if (!plate.name.startsWith('name:') || !plate.visible || !plate.userData.box || plate.userData.shown < 1) continue
      whole += 1
      if (plate.userData.hand) inHand += 1
    }
    // What kept a name from its places is a Map of the page: its entries are read here, a Map does not leave the page.
    const unread = [...((record.why ?? new Map()) as Map<string, string>)].map(([id, why]) => `${(nodes[id]?.label ?? id).replace(/\s+/g, ' ')} (${why})`)
    const ui = useUI.getState()
    const stage = root.gl.domElement.getBoundingClientRect()
    return {
      mode: ui.viewMode as string,
      zoom: Math.round(ui.zoomPercent * 10) / 10,
      stage: `${Math.round(stage.width)} by ${Math.round(stage.height)}`,
      named: Object.entries(nodes).filter(([id, node]) => node.kind !== 'text' && node.kind !== 'note' && (node.label ?? '').trim() !== '' && boxOf(id) !== null).length,
      small: Number(record.small ?? 0),
      whole,
      unread,
      inHand,
      sides: Object.entries(nodes)
        .filter(([, node]) => node.kind === 'art' || node.kind === 'image')
        .map(([id]) => boxOf(id))
        .filter((box) => box !== null)
        .map((box) => Math.round(Math.min(box.width, box.height) * 10) / 10)
        .sort((a, b) => a - b),
    }
  })

/** How many names of an example cannot be read: its small names less those that stand whole. */
const namesUnread = (seen: Read) => Math.max(0, seen.small - seen.whole)
const signsUnder = (seen: Read) => seen.sides.filter((side) => side < SIGN_FLOOR)

/** What an example shows beside what its row allows, in sentences: none where the two agree. */
function apart(example: string, seen: Read, row: Allowed | undefined): string[] {
  const names = namesUnread(seen)
  const signs = signsUnder(seen)
  const says: string[] = []
  if (names > (row?.names ?? 0)) says.push(`${example}: ${names} names cannot be read where ${row?.names ?? 0} are allowed (${seen.small} small, ${seen.whole} whole): ${seen.unread.join('; ')}`)
  if (signs.length > (row?.signs ?? 0)) says.push(`${example}: ${signs.length} signs stand under ${SIGN_FLOOR} px where ${row?.signs ?? 0} are allowed: their shorter sides in px are ${signs.join(', ')}`)
  if (row && ((row.names > 0 && names === 0) || (row.signs > 0 && signs.length === 0) || row.names + row.signs === 0))
    says.push(`${example}: its row allows ${row.names} names and ${row.signs} signs, and it shows ${names} and ${signs.length}: a row allows only what its example shows`)
  return says
}

/** A card of a tab as its example has opened: the cards that the tab held at that opening, the name of the example and what it shows. */
interface Opened {
  cards: string[]
  example: string
  seen: Read
}

/**
 * Opens the examples browser in a window of the size said, in a context of its own, and reads the example of one
 * card of a tab as it has opened: the card at a place of the tab, or the card of a name. Only the cards where the
 * tab holds no such card.
 */
async function openedByCard(browser: Browser, tab: string, which: number | string, size: Size): Promise<Opened | { cards: string[] }> {
  // A new context for each card: nothing that one example leaves (a view, a tab in front, what the page keeps) reaches the next.
  const context = await browser.newContext({ viewport: size })
  const page = await context.newPage()
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.keyboard.press('ControlOrMeta+Alt+o')
  await page.locator(DIALOG).getByRole('tab', { name: tab, exact: true }).click()
  await expect(tabInFront(page)).toHaveText(tab)
  const cards = await cardNames(page)
  expect(cards.length, `the tab ${tab} holds no card`).toBeGreaterThan(0)
  const at = typeof which === 'number' ? which : cards.indexOf(which)
  if (at < 0 || at >= cards.length) {
    await context.close()
    return { cards }
  }
  const example = cards[at]

  // The card by its place in the tab: the words of a name may stand in another card's picture too.
  const card = page.locator(`${DIALOG} .ex-card`).nth(at)
  await expect(card.locator('.ex-card__name')).toHaveText(example)
  await card.click()
  await expect(page.locator(DIALOG)).toHaveCount(0)
  await expect.poll(() => drawingName(page)).toBe(example)
  await viewAtRest(page)
  // The pointer rests where the card was, over the stage: it goes to a place that holds nothing before the names are read.
  await layReader(page)
  const free = await freePlace(page)
  expect(free, `${example}: no place of the stage is free for the pointer`).not.toBeNull()
  await page.mouse.move(free!.x, free!.y)
  await viewAtRest(page)
  expect(await namesStand(page), `${example}: its names do not come to rest`).toBe(true)

  const seen = await read(page)
  test.info().annotations.push({ type: 'read', description: JSON.stringify({ kind: tab, example, window: `${size.width} by ${size.height}`, ...seen }) })
  expect(await page.evaluate(() => [window.innerWidth, window.innerHeight]), `${example}: the size of the window`).toEqual([size.width, size.height])
  expect(seen.inHand, `${example}: a name stands for the pointer, which rests at ${free!.x}, ${free!.y}`).toBe(0)
  expect(errors, `${example}: the errors of the page`).toEqual([])
  await context.close()
  return { cards, example, seen }
}

for (const kind of CATEGORIES) {
  test(`${kind.name}: each example of the tab, opened by its card in a window of 1280 by 720, shows no more names that cannot be read and no more signs under ${SIGN_FLOOR} px than its row allows`, async ({ browser }) => {
    // One page opened anew for every card of the tab: three times the time of a short case.
    test.slow()
    const rows = ALLOWED[kind.name] ?? {}
    const says: string[] = []
    let cards: string[] | null = null
    for (let at = 0; cards === null || at < cards.length; at++) {
      const opened = await openedByCard(browser, kind.name, at, WINDOW)
      cards ??= opened.cards
      expect(opened.cards, `the cards of the tab ${kind.name}, at every opening`).toEqual(cards)
      if ('seen' in opened) says.push(...apart(opened.example, opened.seen, rows[opened.example]))
    }
    for (const example of Object.keys(rows)) if (!cards.includes(example)) says.push(`the row “${example}” names no card of the tab ${kind.name}`)
    expect(says).toEqual([])
  })
}

for (const [tab, examples] of Object.entries(READ_TALLER)) {
  test(`${tab}: each example of the list of the taller window, opened by its card in a window of 1280 by 800, shows no name that cannot be read and no sign under ${SIGN_FLOOR} px`, async ({ browser }) => {
    test.slow()
    const says: string[] = []
    for (const example of examples) {
      const opened = await openedByCard(browser, tab, example, TALLER)
      if ('seen' in opened) says.push(...apart(example, opened.seen, undefined))
      else says.push(`the list of the taller window names “${example}”, which is no card of the tab ${tab}`)
    }
    expect(says).toEqual([])
  })
}
