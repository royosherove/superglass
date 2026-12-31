import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { keeping } from '../src/ui/chrome/keeping.ts'
import { SETTINGS_TABS } from '../src/ui/settings/tabs.ts'

/** Opens the app with the given query string and waits until the scene is ready to be driven. */
export async function openApp(page: Page, query = 'sample=tiny&mode=2d'): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // What the console said in red is kept for one thing only: to say why the app did not come up.
  const said: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') said.push(m.text().split('\n')[0])
  })
  // The person of every test has used the app before: each choice laid here is a key of the app, kept before the page
  // loads. So no test's page is a first run, which starts in the simple UI (src/store/shellChoice.ts): it opens in the
  // advanced UI unless its address or a choice that the test kept names the simple one, and nothing is kept of that.
  // A test of a first run opens its page without this helper (e2e/first-run.spec.ts, whose last case holds this).
  // The examples wear start and end flags by themselves (src/scene/startEnd): they are kept off, so that no test's stage
  // changes by them, unless the test kept a choice of its own under the key before it opened the app.
  await page.addInitScript(() => {
    if (window === window.top && window.localStorage.getItem('superglass.startEnd') === null) window.localStorage.setItem('superglass.startEnd', '{"shown":"never"}')
  })
  // The marker on what is selected (src/scene/hereMarker) is kept off, so that every other test's stage stays as it is,
  // unless the test kept a choice of its own under the key before it opened the app.
  await page.addInitScript(() => {
    if (window === window.top && window.localStorage.getItem('superglass.marker') === null) window.localStorage.setItem('superglass.marker', '{"shown":"never"}')
  })
  // The person of every test has pulled a connection dot twice (src/scene/interaction/view/dotsLearned.ts), so that a
  // shape's card and the status line are what they were, unless the test kept a count of its own before it opened the app.
  await page.addInitScript(() => {
    if (window === window.top && window.localStorage.getItem('superglass.dotsPulled') === null) window.localStorage.setItem('superglass.dotsPulled', '2')
  })
  // The person of every test was in AI factory when they last used the simple UI (src/store/leanOpensIn.ts), so that a
  // page of the simple UI opens in the factory and a switch to it keeps the place, unless the test kept its own before
  // it opened the app. A test of the first coming to the simple UI, which is to Basic, opens its page without this.
  await page.addInitScript(() => {
    if (window === window.top && window.localStorage.getItem('superglass.lean.interface') === null) window.localStorage.setItem('superglass.lean.interface', 'factory')
  })
  // The card of a shape stands beside the shape, where it stood before it had a corner of the stage (src/ui/whatIs/corner.ts),
  // so that every other test's card is where it was, unless the test kept a choice of its own under the key before it opened the app.
  await page.addInitScript(() => {
    if (window === window.top && window.localStorage.getItem('superglass.cardAppears') === null) window.localStorage.setItem('superglass.cardAppears', '{"appears":"beside"}')
  })
  await page.goto(`/?${query}`)
  // A test that only runs out of time names nothing to put right: when the scene never mounts, the failure says
  // what the page said (a source file that does not load while someone is saving it, most often).
  await appIsUp(page, (error) => {
    const seen = [...errors, ...said].slice(0, 4)
    return new Error(`The app did not come up at /?${query}: ${seen.length > 0 ? seen.join(' | ') : 'the page reported no error'} (${error.message.split('\n')[0]})`)
  })
  return errors
}

/**
 * A page that has loaded, once its scene can be driven: the app is up, its fonts are in and half a second has
 * passed. A load may take 75 seconds on a busy machine. `whyNot` makes the failure of an app that never came up.
 */
export async function appIsUp(page: Page, whyNot: (error: Error) => Error = (error) => error): Promise<void> {
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 }).catch((error: Error) => {
    throw whyNot(error)
  })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
}

/**
 * Before `openApp`: the page as the Superglass server hands it out, with the mark that tells the app a server
 * stands behind it (server/static.ts, SERVER_MARK). A page on plain hosting asks for no server by itself
 * (`mayAskServer` of src/ui/agent/agent.ts), and a build under `vite preview` is such a page: with the mark a case
 * runs against a build as against the development server.
 */
export async function servedByTheServer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-server" content="1">') })
    },
  )
}

/** Before `openApp`: "The way back" kept as the arch of a loop in the 3D view (Settings, "Look"), for a case that holds the drawing with that choice. */
export async function wayBackAsArch(page: Page): Promise<void> {
  await page.addInitScript(() => window.localStorage.setItem('superglass.loopArch', '{"trip":"wayBack"}'))
}

/** Before `openApp`: the marker of a selection as a new person's browser has it. */
export async function markerOn(page: Page): Promise<void> {
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
}

/** What a pack that ships says of itself: the sentence `about` of the small file in its folder under builtin/. */
export const packSentence = (folder: string): string =>
  (JSON.parse(readFileSync(new URL(`../builtin/${folder}/superglass-pack.json`, import.meta.url), 'utf8')) as { about: string }).about

/** Before `openApp`: the Library groups its shapes by category, as in a browser that chose so and has not chosen again. */
export async function byCategory(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window === window.top && window.localStorage.getItem('superglass.shapeGrouping') === null) window.localStorage.setItem('superglass.shapeGrouping', 'category')
  })
}

/** How many frames in a row the view has stood as it stood before it is said to be at rest. */
const FRAMES_AT_REST = 12
/**
 * How often the rig looks whether a card of the interface came or went, in ms: the app's own figure, read from
 * its source (that file's own imports are written without their endings, so a browser file cannot import it).
 */
const FREE_WATCH = Number(/^export const FREE_WATCH = (\d+)$/m.exec(readFileSync(new URL('../src/scene/stage/constants.ts', import.meta.url), 'utf8'))![1])
/**
 * How many turns of that watch a view stands before it is at rest: a look that finds the stage between two sizes
 * passes the card over, and the next one frames for it (`watchFree` of the rig); a change of view changes both.
 */
const WATCH_TURNS = 2
/** A move that the rig's watch began shows in the camera's pose within this many frames of the watch's turn; a frame at sixty a second. */
const FRAMES_AFTER_WATCH = 3
const FRAME_MS = 1000 / 60

/**
 * The view at rest: for twelve frames in a row, and for two turns of the rig's watch, the camera's pose and the
 * stage's box are the same and no diagram is on its way, looked at in every frame. A fit, a change of view or of
 * interface and a going to a shape begin a frame after they are asked for and glide for up to a second: a place
 * read before that (`shapeOnPage`, a `boundingBox` of something on the stage) is where the thing stood, and the
 * pointer then lands beside it. A card that came or went is framed for later still: the rig looks for it once
 * in every `FREE_WATCH` ms, so a view that has stood for less than `WATCH_TURNS` such turns may yet be owed that move.
 */
export const viewAtRest = (page: Page): Promise<void> =>
  page.evaluate(
    ([frames, watch]) =>
      new Promise<void>((resolve) => {
        const seen = (): string | null => {
          const { bridge, useUI } = window.__app
          const pose = bridge.camera?.getPose()
          const stage = bridge.root?.gl.domElement.getBoundingClientRect()
          if (!pose || !stage || useUI.getState().diagramTransition !== null) return null
          return JSON.stringify([pose, stage.x, stage.y, stage.width, stage.height])
        }
        let was = seen()
        let stood = 0
        let since = performance.now()
        const look = () => {
          const now = seen()
          if (now === null || now !== was) since = performance.now()
          stood = now !== null && now === was ? stood + 1 : 0
          was = now
          if (stood >= frames && performance.now() - since > watch) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    [FRAMES_AT_REST, WATCH_TURNS * FREE_WATCH + FRAMES_AFTER_WATCH * FRAME_MS],
  )

/** Two frames: the window is laid out again after a part went or came, before the browser paints. */
export const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/** Whether nothing of the stage is still arriving, by the app's own rule (`stageHasArrived` of src/export/arrived.ts). */
const stageHasArrived = (page: Page): Promise<boolean> => page.evaluate(() => window.__app.exportApi.stageHasArrived())

/**
 * The page as it stands still: the view at rest, then two pictures in a row that are the same, taken while the
 * stage has arrived (it owes no drawing, no text is being laid out and no name is on its way) both before the
 * first and after the second. Before the two pictures the stage draws what it has once more: of two drawings in
 * two frames in a row a headless browser on a busy machine can go on showing the first, until the stage draws
 * again. Thirty seconds at the most.
 */
export async function pictureAtRest(page: Page): Promise<Buffer> {
  await viewAtRest(page)
  let picture!: Buffer
  await expect
    .poll(
      async () => {
        if (!(await stageHasArrived(page))) return false
        await page.evaluate(() => window.__app.bridge.root!.invalidate())
        await settled(page)
        const first = await page.screenshot()
        picture = await page.screenshot()
        return first.equals(picture) && (await stageHasArrived(page))
      },
      { timeout: 30_000 },
    )
    .toBe(true)
  return picture
}

/**
 * Waits until the kit has let go of what the pointer pressed last. It lets go a timer after every press of the
 * pointer, wherever the press was (docs/ui-kit.md, section 2, rule 1; `installFocusPolicy` of src/ui/kit/focus.ts),
 * and then takes the keyboard off the docked control that has it without a ring: off one that the case put it on
 * by script meanwhile, too, and the keys that follow are the drawing's. A timer set after the kit's runs after it.
 * A case waits here between a press of the pointer and a script's focus on a docked control that keys follow.
 */
export const pressIsOver = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((over) => void window.setTimeout(over, 0)))

/**
 * The list after "/" covers the pointer, and for a moment after it closes the stage still thinks the pointer has
 * left: a Return pressed then drops the picked shape mid-stage, not beside the shape under the pointer. A case
 * whose pointer is over the stage waits here before that Return; with the pointer anywhere else this never ends.
 */
export async function stageKnowsOfPointer(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__app.bridge.pointer.overStage)
}

/** Whether the page is in the simple interface. There a shape picked in the list after "/" lands on the drawing at once; in the classic one it waits in the hand. */
export const inSimpleInterface = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/** Where the page says where the drawing is kept: the badge of the classic top bar, the foot line's words in the simple UI. */
const WHERE_KEPT = '.chrome-keeping:visible, .lean-foot__kept:visible'

/**
 * The drawing lives in the workspace, in the page's own words where it says where the drawing is kept. A drawing
 * of the browser that the chat's key saves is opened from the workspace next, and until the server has answered
 * the page says that it is opening. Someone who goes on with the drawing has seen where it went: a case waits for
 * these words before its next key or press.
 */
export async function savedToTheWorkspace(page: Page): Promise<void> {
  await expect(page.locator(WHERE_KEPT).first()).toHaveText(keeping({ dirty: false, browserCopy: 'kept', hasFile: false, workspace: 'saved' }).label)
}

/** The key of a command, as the list of commands says it: a case presses the key that the app names, and types none. */
export const chordOf = (page: Page, command: string) =>
  page.evaluate((id) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === id)!.keys![0], command)

/**
 * The key that lands a kind of the list of shapes on its own, as the page says a chord: by the keyboard of the
 * machine its browser runs on, which is the machine of these cases.
 */
export const ALONE_KEY = process.platform === 'darwin' ? '⌥⏎' : 'Alt+Enter'
/** The Enter key as that keyboard names it in a sentence. */
export const ENTER_WORD = process.platform === 'darwin' ? 'Return' : 'Enter'

/** Centre of the stage in page coordinates. */
export async function stageCentre(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId('stage').boundingBox()
  expect(box).not.toBeNull()
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
}

/** Where the middle of a shape of the open diagram is on the page right now, by its id. */
export const shapeOnPage = (page: Page, id: string) =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId] as { position: { x: number; z: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

export const nodeCount = (page: Page) => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
export const edgeCount = (page: Page) => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)
/** The group of all the loops that the stage draws: the table of where each drawn loop stands, the lines that hold their pieces and the meshes of what travels on them. */
interface DrawnLoops {
  userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstPiece: number; pieces: number }> }
  children: { name: string; visible: boolean; count: number; instanceMatrix: { array: Float32Array } }[]
  getObjectByName(name: string): { geometry: { attributes: { instanceStart: { data: { array: Float32Array } } } } } | undefined
}
/** How many loops the stage draws right now: those whose pieces stand in a line of the scene, by the table of the group of all loops. */
export const homeLoopCount = (page: Page) =>
  page.evaluate(() => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    let drawn = 0
    for (const { sheaf, firstPiece, pieces } of loops?.userData.homeLoopsDrawn?.values() ?? []) {
      // A piece is six numbers: where it begins and where it ends.
      const held = loops?.getObjectByName(`home-loop-lines:${sheaf}`)?.geometry.attributes.instanceStart.data.array.length ?? 0
      if (held >= (firstPiece + pieces) * 6) drawn++
    }
    return drawn
  })
/**
 * How far the line that the stage draws of a loop reaches right now, in the diagram's units: from west to east
 * (`width`) and from north to south (`depth`). Null where the stage draws no line for the loop.
 */
export const homeLoopReach = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
    const line = stands && loops?.getObjectByName(`home-loop-lines:${stands.sheaf}`)
    if (!stands || !line || stands.pieces === 0) return null
    // The loop's own pieces in the line of its sheaf, each six numbers: where it begins and where it ends.
    const pieces = Array.from(line.geometry.attributes.instanceStart.data.array.slice(stands.firstPiece * 6, (stands.firstPiece + stands.pieces) * 6))
    const east = pieces.filter((_, at) => at % 3 === 0)
    const south = pieces.filter((_, at) => at % 3 === 2)
    return { width: Math.max(...east) - Math.min(...east), depth: Math.max(...south) - Math.min(...south) }
  }, id)
/**
 * Where the lines that the stage draws of its loops run right now, in the diagram's units: for each loop, by its
 * id, the place where each of its pieces begins. A loop of which the stage draws no line has no place.
 */
export const homeLoopPlaces = (page: Page) =>
  page.evaluate(() => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    const places: Record<string, { x: number; z: number }[]> = {}
    for (const [id, { sheaf, firstPiece, pieces }] of loops?.userData.homeLoopsDrawn ?? []) {
      // A piece is six numbers: where it begins and where it ends, each east, height, south.
      const held = loops?.getObjectByName(`home-loop-lines:${sheaf}`)?.geometry.attributes.instanceStart.data.array ?? new Float32Array()
      places[id] = Array.from({ length: pieces }, (_, piece) => ({ x: held[(firstPiece + piece) * 6], z: held[(firstPiece + piece) * 6 + 2] }))
    }
    return places
  })
/**
 * How high the line that the stage draws of a loop stands right now, in the diagram's units: its lowest and its
 * highest point, and where the highest is on the page. Null where the stage draws no line for the loop.
 */
export const homeLoopHeights = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    const { bridge } = window.__app
    const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
    const line = stands && loops?.getObjectByName(`home-loop-lines:${stands.sheaf}`)
    if (!stands || !line || stands.pieces === 0) return null
    // The loop's own pieces, each six numbers: the height of a point is the second of its three.
    const pieces = line.geometry.attributes.instanceStart.data.array.slice(stands.firstPiece * 6, (stands.firstPiece + stands.pieces) * 6)
    let [low, top] = [1, 1]
    for (let at = 1; at < pieces.length; at += 3) {
      if (pieces[at] < pieces[low]) low = at
      if (pieces[at] > pieces[top]) top = at
    }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(pieces[top - 1], pieces[top], pieces[top + 1]).project(camera)
    return { lowest: pieces[low], highest: pieces[top], highestOnPage: { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height } }
  }, id)
/** The two rows of a loop's menu that are ticked rows; every other row of it is a plain one. */
export const LOOP_MENU_TICKED = ['Hide the arch', 'Hide the shadow']
/**
 * The eight rows of a loop's menu from top to bottom, each by the words that lead it. Every browser file that
 * opens that menu holds it to this list, so a row that is added or moved turns one line.
 */
export const LOOP_MENU_ROWS = ['Text', 'Colour', 'Reverse', ...LOOP_MENU_TICKED, 'Add a point', 'Put back to its plain shape', 'Delete'].map((words) => new RegExp(`^${words}`))

/**
 * A point of the line that the stage draws of a loop, on the page: where the piece about the middle of its way
 * out begins. Null where the stage draws no line for the loop.
 */
export const homeLoopPoint = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    const { bridge } = window.__app
    const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
    const line = stands && loops?.getObjectByName(`home-loop-lines:${stands.sheaf}`)
    if (!stands || !line || stands.pieces === 0) return null
    // The pieces run from the home out to the end and then back: a quarter of the way along them is about the middle of the way out.
    const first = (stands.firstPiece + Math.floor(stands.pieces / 4)) * 6
    const [x, y, z] = line.geometry.attributes.instanceStart.data.array.slice(first, first + 3)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, y, z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)
/**
 * The points of what the stage draws of a loop that are seen clear of every shape, on the page: of its line
 * (`line`) or of its dashed line (`dashes`), the middle of each piece whose line of sight meets no shape, each
 * shape taken as a box that is 4 wider on every side; the piece nearest the middle of them first. A press where a
 * shape is seen is that shape's, so a loop is clicked where it is seen clear. None where the stage draws no such piece.
 */
export const homeLoopSeenClear = (page: Page, id: string, of: 'line' | 'dashes') =>
  page.evaluate(
    ([loopId, part]) => {
      const { bridge, useDoc } = window.__app
      type Table = Map<string, { sheaf: string; firstPiece: number; pieces: number; firstShadow: number; shadows: number }>
      const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): (Omit<DrawnLoops, 'userData'> & { userData: { homeLoopsDrawn?: Table } }) | undefined }).getObjectByName('home-loops')
      const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
      const clear: { x: number; y: number }[] = []
      if (!stands) return clear
      const [name, first, count] = part === 'line' ? ['home-loop-lines', stands.firstPiece, stands.pieces] : ['home-loop-shadows', stands.firstShadow, stands.shadows]
      const all = loops?.getObjectByName(`${name}:${stands.sheaf}`)?.geometry.attributes.instanceStart.data.array
      if (!all) return clear
      const camera = bridge.root!.camera
      camera.updateMatrixWorld()
      const rect = bridge.root!.gl.domElement.getBoundingClientRect()
      const nodes = Object.values(useDoc.getState().doc.nodes) as { position: { x: number; z: number }; size: { width: number; depth: number; height: number }; lift?: number }[]
      const boxes = nodes.map(({ position, size, lift }) => ({
        least: [position.x - size.width / 2 - 4, (lift ?? 0) - 4, position.z - size.depth / 2 - 4],
        most: [position.x + size.width / 2 + 4, (lift ?? 0) + size.height + 4, position.z + size.depth / 2 + 4],
      }))
      // From the middle piece outwards: one, then the piece after it, then the piece before it, and so on.
      for (let step = 0; step < count; step++) {
        const piece = first + Math.floor(count / 2) + (step % 2 === 0 ? step / 2 : -(step + 1) / 2)
        if (piece < first || piece >= first + count) continue
        const middle = [0, 1, 2].map((axis) => (all[piece * 6 + axis] + all[piece * 6 + 3 + axis]) / 2)
        const seen = camera.position.clone().set(middle[0], middle[1], middle[2]).project(camera)
        // The sight through the point, from the near side of what the camera sees to the far side.
        const [from, to] = [-1, 1].map((depth) => seen.clone().setZ(depth).unproject(camera).toArray())
        const meetsNone = boxes.every(({ least, most }) => {
          let [enters, leaves] = [0, 1]
          for (let axis = 0; axis < 3; axis++) {
            const run = to[axis] - from[axis]
            const [one, other] = [(least[axis] - from[axis]) / run, (most[axis] - from[axis]) / run]
            enters = Math.max(enters, Math.min(one, other))
            leaves = Math.min(leaves, Math.max(one, other))
          }
          return enters > leaves
        })
        if (meetsNone) clear.push({ x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height })
      }
      return clear
    },
    [id, of] as const,
  )
/**
 * The small arrowheads that the stage draws on its loops right now, which travel along them while it plays: how
 * many there are, where the tip of the first of them stands, and the tip of each with its height, in the diagram's
 * units. None while nothing plays.
 */
export const homeLoopTravellers = (page: Page) =>
  page.evaluate(() => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    const tips: { x: number; y: number; z: number }[] = []
    for (const mesh of loops?.children ?? []) {
      if (!mesh.name.startsWith('home-loop-travellers:') || !mesh.visible) continue
      const placed = mesh.instanceMatrix.array
      // A traveller is the sixteen numbers of a matrix: one that has no place on its loop now has no length, whichever way it points.
      for (let first = 0; first < mesh.count * 16; first += 16) {
        if (Math.hypot(placed[first + 4], placed[first + 5], placed[first + 6]) > 0) tips.push({ x: placed[first + 12], y: placed[first + 13], z: placed[first + 14] })
      }
    }
    return { count: tips.length, first: tips[0] ?? null, tips }
  })
export const layerCount = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.layers.length)
export const ui = <T>(page: Page, key: string) => page.evaluate((k) => window.__app.useUI.getState()[k], key) as Promise<T>

/**
 * A tab of the side panel, by the name on it. It is looked for in the panel's own row of tabs, because every open
 * diagram has a tab as well and may be named like one of the panel's: "Agent platform 2027" beside "Agent".
 */
export const sideTab = (page: Page, name: string) => page.getByRole('tablist', { name: 'Side panel', exact: true }).getByRole('tab', { name })

/**
 * With Settings open, shows one of its tabs by keys alone, as a person without a pointer does: Shift+Tab goes back
 * from the row that holds the keyboard to the strip of tabs, and Right goes along the strip. The keyboard is left
 * on the tab: the next Tab is on the first row under it.
 */
export async function toSettingsTab(page: Page, name: string): Promise<void> {
  const settings = page.locator('.k-dialog.settings')
  const tab = settings.getByRole('tab', { name, exact: true })
  // The dialog takes the keyboard as it opens: a key pressed before that would go to the page behind it.
  await expect.poll(() => settings.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true)
  const onTheStrip = () => page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab')
  for (let back = 0; back < 40 && !(await onTheStrip()); back++) await page.keyboard.press('Shift+Tab')
  for (let along = 0; along < 3 && (await tab.getAttribute('aria-selected')) !== 'true'; along++) await page.keyboard.press('ArrowRight')
  await expect(tab).toBeFocused()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
}

/**
 * Opens a heading of Settings that holds parts behind it, on the tab that shows, by keys alone: Tab goes to the
 * heading's line and Enter presses it. The keyboard is left on that line once the parts show: the next Tab is on
 * the first of them.
 */
export async function openSettingsHeading(page: Page, name: string): Promise<void> {
  const line = page.locator('.k-dialog.settings').getByRole('button', { name, exact: true })
  const onTheLine = () => line.evaluate((button) => button === document.activeElement)
  for (let tabs = 0; tabs < 40 && !(await onTheLine()); tabs++) await page.keyboard.press('Tab')
  await expect(line).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(line).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator(`[id="${await line.getAttribute('aria-controls')}"]`)).toBeVisible()
}

/** The parts of Settings that stand behind a heading, top to bottom, by the table that the dialog draws. */
export const partsBehind = (heading: string): readonly string[] =>
  SETTINGS_TABS.flatMap((tab) => tab.lines).flatMap((line) => (typeof line !== 'string' && line.heading === heading ? line.parts : []))

/** A place on the page. */
export interface OnPage {
  x: number
  y: number
}

/** The handles are drawn by the scene, so the app lists where each one is on the page (src/scene/handles/registry.ts). */
export interface Handles {
  list(): Array<OnPage & { id: string }>
}

/** Where a handle of the selection is on the page right now, by its id; null while it is not drawn. */
export const handle = (page: Page, id: string) =>
  page.evaluate((id) => (window as unknown as { __appHandles: Handles }).__appHandles.list().find((one) => one.id === id) ?? null, id)

/** Ids of the most recently added shapes, oldest first. */
export const lastNodeIds = (page: Page, n: number) =>
  page.evaluate((count) => Object.keys(window.__app.useDoc.getState().doc.nodes).slice(-count), n)

export const nodePosition = (page: Page, id: string) =>
  page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].position as { x: number; z: number }, id)

/** Where the stage draws the body of a shape, on whole units of the drawing: not where the file has it, under a phase from which on it stands elsewhere. Null where the stage draws none. */
export const drawnAt = (page: Page, id: string): Promise<{ x: number; z: number } | null> =>
  page.evaluate((nodeId) => {
    const scene = window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { position: { x: number; z: number } } | undefined }
    const body = scene.getObjectByName(`node:${nodeId}`)
    return body ? { x: Math.round(body.position.x), z: Math.round(body.position.z) } : null
  }, id)

/** One step of the drawing's grid, in the drawing's own units: a shape that lands is snapped to it. */
export const gridStep = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.gridSize as number)

/** Where a spot of the page is on the drawing's ground, in the drawing's own units. */
export const onDrawing = (page: Page, spot: { x: number; y: number }): Promise<{ x: number; z: number }> =>
  page.evaluate(({ x, y }) => {
    const camera = window.__app.bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    const through = camera.position.clone().set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2, 0.5).unproject(camera)
    const flat = 'isOrthographicCamera' in camera
    const from = flat ? through : camera.position.clone()
    const along = flat ? camera.getWorldDirection(camera.position.clone()) : through.clone().sub(from)
    const reach = -from.y / along.y
    return { x: from.x + along.x * reach, z: from.z + along.z * reach }
  }, spot)

/** Where a place of the drawing's ground is on the page right now: the way back from `onDrawing`. */
export const onPage = (page: Page, ground: { x: number; z: number }): Promise<{ x: number; y: number }> =>
  page.evaluate(({ x, z }) => {
    const camera = window.__app.bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    const at = camera.position.clone().set(x, 0, z).project(camera)
    return { x: rect.left + ((at.x + 1) / 2) * rect.width, y: rect.top + ((1 - at.y) / 2) * rect.height }
  }, ground)

/**
 * Whether a shape's body is whole on the stage as the camera shows it now: every corner of its box inside the
 * canvas. `raised` asks it of the same body that many units higher: where it would stand on a layer above.
 */
export const wholeOnStage = (page: Page, id: string, raised = 0) =>
  page.evaluate(
    ([id, raised]) => {
      const { bridge, useDoc } = window.__app
      const { camera, scene, size } = bridge.root
      const { size: body } = (useDoc.getState().doc as { nodes: Record<string, { size: { width: number; depth: number; height: number } }> }).nodes[id]
      const at = scene.getObjectByName(`node:${id}`).position
      for (const dx of [-body.width / 2, body.width / 2])
        for (const dz of [-body.depth / 2, body.depth / 2])
          for (const dy of [0, body.height]) {
            const corner = camera.position.clone().set(at.x + dx, at.y + raised + dy, at.z + dz).project(camera)
            const x = ((corner.x + 1) / 2) * size.width
            const y = ((1 - corner.y) / 2) * size.height
            if (x < 0 || x > size.width || y < 0 || y > size.height) return false
          }
      return true
    },
    [id, raised] as const,
  ) as Promise<boolean>

/** Drags with the given mouse button from one page point to another, in small steps like a hand would. */
export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  button: 'left' | 'right' | 'middle' = 'left',
): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button })
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 })
  await page.mouse.move(to.x, to.y, { steps: 6 })
  await page.mouse.up({ button })
  await page.waitForTimeout(250)
}

/**
 * Whether the stage is drawn in software, as the page itself says (no graphics card: Chromium's SwiftShader, Mesa's
 * llvmpipe). A frame of the stage then costs about a tenth of a second where a card takes a sixtieth, so a bound that
 * is a time between two frames is said by what draws. It widens a bound for software alone and skips no test.
 */
export const drawnInSoftware = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const gl = window.__app.bridge.root!.gl.getContext() as WebGL2RenderingContext
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))
  })

/**
 * The texts that the stage draws on its loops right now: for each, the id of its loop, the trip that says it, its
 * words, where it stands in the diagram's units and where that is on the page. None where no loop says a text.
 */
export const homeLoopLabelsDrawn = (page: Page) =>
  page.evaluate(() => {
    type Said = { id: string; trip: 'out' | 'back'; text: string; at: { x: number; y: number; z: number } }
    type Drawn = { userData: { homeLoopLabel?: Said }; traverse(visit: (one: Drawn) => void): void }
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const texts: (Said & { onPage: { x: number; y: number } })[] = []
    ;(bridge.root!.scene as unknown as { getObjectByName(name: string): Drawn | undefined }).getObjectByName('home-loops')?.traverse((one) => {
      const said = one.userData.homeLoopLabel
      if (!said) return
      const seen = camera.position.clone().set(said.at.x, said.at.y, said.at.z).project(camera)
      texts.push({ ...said, onPage: { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height } })
    })
    return texts
  })

/** A box on the page, in its pixels. */
export interface PageBox {
  left: number
  right: number
  top: number
  bottom: number
}

/**
 * What the stage draws of one loop that says which way it runs and what it says: the box on the page of each of
 * its arrowheads, in the order of its table, from the mesh that draws them as large as it draws them; and the
 * box on the page of the plate of each of its texts, with its trip, from the plate that is drawn.
 */
export const homeLoopHeadsAndPlates = (page: Page, id: string) =>
  page.evaluate((loopId) => {
    type Corner = { x: number; y: number; z: number }
    type Point = Corner & { set(x: number, y: number, z: number): Point; applyMatrix4(matrix: unknown): Point; project(camera: unknown): Point }
    type Matrix = { clone(): Matrix; fromArray(array: ArrayLike<number>, offset: number): Matrix }
    type Shaped = { type: string; boundingBox: { min: Corner; max: Corner } | null; computeBoundingBox(): void }
    type Drawn = {
      userData: { homeLoopsDrawn?: Map<string, { sheaf: string; firstHead: number; heads: number }>; homeLoopLabel?: { id: string; trip: 'out' | 'back' } }
      geometry?: Shaped
      instanceMatrix?: { array: Float32Array }
      matrixWorld: Matrix
      updateWorldMatrix(parents: boolean, children: boolean): void
      traverse(visit: (one: Drawn) => void): void
      getObjectByName(name: string): Drawn | undefined
    }
    const { bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const point = camera.position.clone() as unknown as Point
    /** The box on the page of the corners of the box of a geometry, taken through these matrices one after another. */
    const onPage = (geometry: Shaped, through: Matrix[]) => {
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      const { min, max } = geometry.boundingBox!
      const [across, down]: number[][] = [[], []]
      for (const x of [min.x, max.x]) {
        for (const y of [min.y, max.y]) {
          for (const z of [min.z, max.z]) {
            point.set(x, y, z)
            for (const matrix of through) point.applyMatrix4(matrix)
            point.project(camera)
            across.push(rect.left + ((point.x + 1) / 2) * rect.width)
            down.push(rect.top + ((1 - point.y) / 2) * rect.height)
          }
        }
      }
      return { left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) }
    }
    const loops = (bridge.root!.scene as unknown as { getObjectByName(name: string): Drawn | undefined }).getObjectByName('home-loops')
    const stands = loops?.userData.homeLoopsDrawn?.get(loopId)
    const heads: { left: number; right: number; top: number; bottom: number }[] = []
    const mesh = stands && loops?.getObjectByName(`home-loop-heads:${stands.sheaf}`)
    if (stands && mesh?.geometry && mesh.instanceMatrix) {
      mesh.updateWorldMatrix(true, false)
      // An arrowhead is the mesh's one cone through its own matrix, sixteen numbers, and then through the mesh's.
      for (let head = stands.firstHead; head < stands.firstHead + stands.heads; head++) heads.push(onPage(mesh.geometry, [mesh.matrixWorld.clone().fromArray(mesh.instanceMatrix.array, head * 16), mesh.matrixWorld]))
    }
    const plates: { trip: 'out' | 'back'; left: number; right: number; top: number; bottom: number }[] = []
    loops?.traverse((one) => {
      const said = one.userData.homeLoopLabel
      if (!said || said.id !== loopId) return
      one.traverse((part) => {
        if (part.geometry?.type !== 'ShapeGeometry') return
        part.updateWorldMatrix(true, false)
        plates.push({ trip: said.trip, ...onPage(part.geometry, [part.matrixWorld]) })
      })
    })
    return { heads, plates }
  }, id)

/**
 * What a file that is no diagram is told: every ending under which a diagram's file is read, then the formats
 * that open besides, draw.io first. The names after draw.io are whatever the list of import formats holds on the
 * day, each of one word or of several ("factory definition"): a unit row holds the sentence to the letter, this
 * holds its form. The list itself cannot be read here: its file names its neighbours without their endings, which
 * the type check of the browser files refuses.
 */
export function saysNoDiagram(endings: readonly string[]): RegExp {
  const letters = endings.join(' or ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const name = '[A-Za-z0-9]+(?: [A-Za-z0-9]+)*'
  return new RegExp(`\\(its name ends in ${letters}\\), or a draw\\.io(?:, ${name})*(?: or ${name})? file\\.`)
}
