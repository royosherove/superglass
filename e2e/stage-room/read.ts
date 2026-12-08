import type { Page } from '@playwright/test'
import type { Moves } from '../../src/stageRoom/ranks.ts'
import { RANKS, READ_AS_FIXED } from '../../src/stageRoom/ranks.ts'
import type { Box, Room, Said, Shape, Thing } from '../../src/stageRoom/tries/room.ts'

/*
 * THE ONE READER of every floating thing's box: the things of the page by the
 * selectors of src/stageRoom/ranks.ts, the things the scene draws by the boxes it says itself (`userData.box`),
 * the shapes in sight, and what the page puts on the stage that no list names. It reads to SEE and changes
 * nothing. Five looks each wrote a reader of their own in the night of the eight faults; this is the one the
 * table of tries, its rest and its reach all read by.
 */

/** A thing of the page: where its box is read and what the lists say of it. */
interface PageRow {
  id: string
  name: string
  selector: string
  pressable: boolean
  moves: Moves
}

/** The things of `RANKS` that stand on the page and have no row of `READ_AS_FIXED`: placed by the one function, or by their own rule. */
const PLACED: readonly PageRow[] = [
  { id: 'selection-bar', name: 'the bar over a selection', selector: '[data-testid="selection-toolbar"][data-placed="true"]', pressable: true, moves: 'hops' },
  // A message's body lets the pointer through (`.chrome-toast` of src/ui/chrome/chrome.css; seen on main: a press on its middle meets the drawing). Its cross and its Copy button take a press: they are its controls.
  { id: 'messages', name: 'a message', selector: '.chrome-toast', pressable: false, moves: 'comesAndGoes' },
  // The sign of what the app hears at a desk: its place, which the room puts (src/ui/voice/VoiceOnStage.tsx). The place itself takes no press.
  { id: 'voice-sign', name: 'the sign of what the app hears', selector: '.voice-place[data-room="voice-sign"]', pressable: false, moves: 'comesAndGoes' },
]

const PAGE_ROWS: readonly PageRow[] = [
  ...PLACED,
  ...READ_AS_FIXED.flatMap((row) => ('selector' in row.read ? [{ id: row.id, name: row.name, selector: row.read.selector, pressable: row.pressable, moves: row.moves }] : [])),
]

/** A thing the scene draws: every object whose name begins so is that thing, and says its own box (`userData.box`, px of the stage). */
interface SceneRow {
  id: string
  name: string
  begins: string
  pressable: boolean
  moves: Moves
}

const SCENE_ROWS: readonly SceneRow[] = [
  // A link's plate: the scene says its box on the object it names so (src/scene/inside/RimArrows.tsx), with the plate's words and, where the stage's room stood it, what the room gave it; the name after `begins` is its key in the room's last pass.
  { id: 'rim-plate', name: "a link's plate", begins: 'inside-rim-plate:', pressable: true, moves: 'hops' },
  ...READ_AS_FIXED.flatMap((row) => ('scene' in row.read ? [{ id: row.id, name: row.name, begins: row.read.scene, pressable: row.pressable, moves: row.moves }] : [])),
]

/** The ids a thing of the room says on the page (`data-room`): other parts of the page use that word for their own. */
const ROOM_IDS: readonly string[] = [...RANKS, ...READ_AS_FIXED].map((row) => row.id)

/** What main's bar over a selection keeps off (`OTHER_BARS` of src/ui/inspector/useFollowSelection.ts): a thing that says one of these and is no row is read as `unlisted:`. */
const SAYS_IT_FLOATS = '[role="toolbar"], [data-stage-bar]'

/** The first thing of the page that came under a pointer after it pressed, and how many ms after; null where the drawing stayed under it. */
type Met = { after: number; met: string } | null

/** What the reader lays on the window. */
export type WithReader = Window & {
  __roomTries?: {
    /** The room as it stands in this frame. */
    read(): Room
    /** What of the page a press at a point would meet: null for the drawing. */
    metAt(x: number, y: number): string | null
    /** From the next press on, looks at the point in every frame for so long; `held` answers what it met. */
    watchPress(x: number, y: number, ms: number): void
    held(): Promise<Met>
  }
}

/** Runs in the page before it loads: lays the reader on the window, so that one frame's reading and two seconds' are the same reading. */
function layReader({ rows, scenes, ids, saysItFloats }: { rows: readonly PageRow[]; scenes: readonly SceneRow[]; ids: readonly string[]; saysItFloats: string }): void {
  const boxOf = (el: Element): Box => {
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height }
  }
  const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  const inSight = (el: Element): boolean => el.getClientRects().length > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const called = (el: Element): string => (el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('data-testid') || el.textContent || String(el.className)).trim().replace(/\s+/g, ' ').slice(0, 40)
  const CONTROLS = 'button, [role="tab"], [role="button"], [role="radio"], a[href], input, textarea, select, summary'
  const metAt = (x: number, y: number): string | null => {
    const top = document.elementFromPoint(x, y)
    if (top === null) return 'nothing of the window'
    return top.tagName === 'CANVAS' ? null : `"${called(top.closest(CONTROLS) ?? top)}"`
  }
  /** The read thing of the page a press at a point would meet, by its row's id: null for the drawing, and for what no row reads. */
  const thingAt = (x: number, y: number): string | null => {
    const top = document.elementFromPoint(x, y)
    return top === null || top.tagName === 'CANVAS' ? null : (rows.find((row) => top.closest(row.selector))?.id ?? null)
  }

  const pageThings = (stage: Box): Thing[] => {
    const found: { el: Element; row: PageRow }[] = []
    for (const row of rows) for (const el of document.querySelectorAll(row.selector)) found.push({ el, row })
    for (const el of document.querySelectorAll(saysItFloats)) {
      if (found.some((other) => other.el === el || other.el.contains(el) || el.contains(other.el))) continue
      const id = `unlisted:${el.getAttribute('data-testid') || String(el.className).split(' ')[0] || el.tagName.toLowerCase()}`
      found.push({ el, row: { id, name: `"${called(el)}"`, selector: '', pressable: getComputedStyle(el).pointerEvents !== 'none', moves: 'never' } })
    }
    const things: Thing[] = []
    for (const { el, row } of found) {
      if (!inSight(el)) continue
      const box = boxOf(el)
      if (!meet(box, stage)) continue
      // A control that lets the pointer through takes no press: it is not counted.
      const controls = [el, ...el.querySelectorAll(CONTROLS)].filter((control) => control.matches(CONTROLS) && inSight(control) && getComputedStyle(control).pointerEvents !== 'none')
      const missed = controls.flatMap((control) => {
        const at = boxOf(control)
        const top = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)
        return top !== null && (top === control || control.contains(top)) ? [] : [`"${called(control)}" under ${top === null ? 'nothing of the window' : top.tagName === 'CANVAS' ? 'the drawing' : `"${called(top.closest(CONTROLS) ?? top)}"`}`]
      })
      const words = row.id === 'messages' ? { words: el.textContent ?? '' } : {}
      things.push({ id: row.id, name: row.name, of: 'page', box, pressable: row.pressable, moves: row.moves, controls: controls.length, reached: controls.length - missed.length, notReached: missed[0] ?? null, ...words })
    }
    return things
  }

  interface Drawn {
    name: string
    visible: boolean
    parent: Drawn | null
    userData: { box?: Partial<Box> & { left?: number; top?: number; right?: number; bottom?: number }; words?: string; gave?: string }
    matrixWorld: { elements: number[] }
    traverse(visit: (o: Drawn) => void): void
  }
  const shown = (o: Drawn): boolean => o.visible && (o.parent === null || shown(o.parent))
  const within = (o: Drawn, group: string): boolean => o.name === group || (o.parent !== null && within(o.parent, group))

  /** What the scene draws and says the box of: the marker's pin, a link's plate, the icons on a line, the drawing's words. */
  const sceneThings = (scene: Drawn, stage: Box): Thing[] => {
    const things: Thing[] = []
    scene.traverse((o) => {
      const said = o.userData.box
      if (!said || !shown(o)) return
      const x = said.x ?? said.left ?? 0
      const y = said.y ?? said.top ?? 0
      const box = { x: stage.x + x, y: stage.y + y, width: said.width ?? (said.right ?? x) - x, height: said.height ?? (said.bottom ?? y) - y }
      const row = scenes.find((one) => o.name.startsWith(one.begins))
      const id = row ? row.id : within(o, 'shape-names') ? 'shape-names' : o.name || 'unlisted:drawn'
      const name = row ? row.name : id === 'here-marker' ? "the marker's pin" : id === 'shape-names' ? "a shape's name" : `"${id}" of the drawing`
      // A readable name is a mesh `name:<shape id>` (src/scene/names/ShapeNames.tsx).
      const whose = id === 'shape-names' && o.name.startsWith('name:') ? { shape: o.name.slice(5) } : {}
      const words = typeof o.userData.words === 'string' ? { words: o.userData.words } : {}
      // A thing of a row is one of several: its key is its name after the row's beginning; the scene says what the room gave it.
      const keyed = row ? { key: o.name.slice(row.begins.length) } : {}
      const gave = row && typeof o.userData.gave === 'string' ? { gave: o.userData.gave } : {}
      things.push({ id, name, of: 'drawing', box, pressable: row?.pressable ?? false, moves: row?.moves ?? 'hops', controls: 0, reached: 0, notReached: null, ...whose, ...words, ...keyed, ...gave })
    })
    return things
  }

  const shapes = (scene: Drawn, stage: Box): Shape[] => {
    const { useDoc, useUI, bridge } = window.__arch3d
    const nodes = useDoc.getState().doc.nodes
    const selected: string[] = useUI.getState().selection.nodeIds
    const camera = bridge.root.camera
    camera.updateMatrixWorld()
    const onPage = (x: number, y: number, z: number): { x: number; y: number } => {
      const v = camera.position.clone().set(x, y, z).project(camera)
      return { x: stage.x + ((v.x + 1) / 2) * stage.width, y: stage.y + ((1 - v.y) / 2) * stage.height }
    }
    const out: Shape[] = []
    scene.traverse((o) => {
      const node = o.name.startsWith('node:') ? nodes[o.name.slice(5)] : undefined
      if (!node || !shown(o)) return
      const [wx, wy, wz] = o.matrixWorld.elements.slice(12, 15)
      const { width, depth, height = 0 } = node.size
      const middle = onPage(wx, wy + height / 2, wz)
      if (!meet({ ...middle, width: 0.1, height: 0.1 }, stage)) return
      const corners = [-0.5, 0.5].flatMap((dx) => [-0.5, 0.5].flatMap((dz) => [0, 1].map((dy) => onPage(wx + dx * width, wy + dy * height, wz + dz * depth))))
      const xs = corners.map((p) => p.x)
      const ys = corners.map((p) => p.y)
      out.push({
        id: node.id,
        name: String(node.label).split('\n')[0],
        middle,
        box: { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) },
        zone: node.kind === 'zone',
        selected: selected.includes(node.id),
        textSize: node.style.fontSize,
        under: metAt(middle.x, middle.y),
        underThing: thingAt(middle.x, middle.y),
      })
    })
    return out
  }

  /** What the page says the room gave each thing it placed, beside the room's last pass (both in px of the stage; answered in px of the window). */
  const roomSays = (stage: Box, drawn: readonly Thing[]): Said[] => {
    const onWindow = ({ x, y, width, height }: Box): Box => ({ x: stage.x + x, y: stage.y + y, width, height })
    const places: ReadonlyMap<string, { box: Box; gave: string; hidden: boolean }> | undefined = window.__arch3d.stageRoom?.places
    const placed = [...document.querySelectorAll<HTMLElement>('[data-room]')].filter((el) => ids.includes(el.dataset.room!))
    const doorOf = (key: string): Said['door'] => {
      const place = places?.get(key)
      return place ? { at: place.hidden ? null : onWindow(place.box), gave: place.gave } : null
    }
    const ofThePage = placed.map((el) => {
      const [x, y, width, height] = (el.dataset.roomAt ?? '').split(',').map(Number)
      return {
        id: el.dataset.room!,
        at: el.dataset.roomAt ? onWindow({ x, y, width, height }) : null,
        gave: el.dataset.roomGave ?? null,
        folded: el.dataset.folded === 'true',
        door: doorOf(el.dataset.room!),
      }
    })
    // A drawn thing the room stood says so in the scene (a link's plate): it stands where it is drawn, and the last pass holds it under its id and key.
    const ofTheDrawing = drawn.flatMap((thing) => (thing.gave === undefined || thing.key === undefined ? [] : [{ id: thing.id, key: thing.key, at: thing.box, gave: thing.gave, folded: false, door: doorOf(`${thing.id}:${thing.key}`) }]))
    return [...ofThePage, ...ofTheDrawing]
  }

  /** The things that told the room a fit keeps no room for them, in the room's last pass. */
  const noRoomKept = (): string[] => {
    const declared: readonly { id: string; room?: 'none' }[] = window.__arch3d.stageRoom?.input.things ?? []
    return declared.filter((thing) => thing.room === 'none').map((thing) => thing.id)
  }

  let held: Promise<Met> = Promise.resolve(null)
  const watchPress = (x: number, y: number, ms: number): void => {
    held = new Promise<Met>((resolve) => {
      const fromThePress = () => {
        const began = performance.now()
        const look = () => {
          const met = metAt(x, y)
          if (met !== null) resolve({ after: performance.now() - began, met })
          else if (performance.now() - began < ms) requestAnimationFrame(look)
          else resolve(null)
        }
        requestAnimationFrame(look)
      }
      window.addEventListener('pointerdown', fromThePress, { capture: true, once: true })
    })
  }

  ;(window as WithReader).__roomTries = {
    metAt,
    watchPress,
    held: () => held,
    read(): Room {
      const { bridge, useUI } = window.__arch3d
      const stage = boxOf(bridge.root.gl.domElement)
      const scene = bridge.root.scene as Drawn
      const drawn = sceneThings(scene, stage)
      return {
        window: { width: window.innerWidth, height: window.innerHeight },
        stage,
        flat: useUI.getState().viewMode === '2d',
        things: [...pageThings(stage), ...drawn],
        shapes: shapes(scene, stage),
        said: roomSays(stage, drawn),
        noRoomKept: noRoomKept(),
        statusLine: document.querySelector('.chrome-status')?.textContent ?? '',
      }
    },
  }
}

/** Lays the reader on every page this one loads from now on: before `openApp`. */
export async function withReader(page: Page): Promise<void> {
  await page.addInitScript(layReader, { rows: PAGE_ROWS, scenes: SCENE_ROWS, ids: ROOM_IDS, saysItFloats: SAYS_IT_FLOATS })
}

/** Every floating thing's box and every shape in sight, as they stand in this frame. */
export const readRoom = (page: Page): Promise<Room> => page.evaluate(() => (window as WithReader).__roomTries!.read())
