import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, toSettingsTab, viewAtRest } from './helpers.ts'

/**
 * The marker on what is selected (src/scene/hereMarker), with a real pointer and real keys: where it stands at
 * three zooms, flat and in 3D; that it stands AT ITS OWN SHAPE and the bar over a selection over it, clear of its
 * hop; that no readable name lies under the bar or under a marker that hides it; that
 * a breakpoint's mark, the marker and the bar stand clear of each other; that a marker switched off leaves the stage and the
 * bar as they were; and its part of Settings by keys alone. Places are read from the scene: the object
 * `here-marker` and what it leaves in `userData`, in pixels of the stage.
 */

const EXAMPLE = 'sample=agent-platform-2027'
const SHAPE = 'n_bedrock'
const KEY = 'superglass.marker'
/** The tip stands this far over its shape, or over the shape's own name (src/hereMarker/place.ts `TIP_GAP`). */
const TIP_GAP = 8
/** The bar over a selection stands this far over a shape that wears no marker (`TOOLBAR_GAP` of src/ui/inspector/placement.ts). */
const OVER_THE_SHAPE = 28
/** The marker's hop (`HOP_PX` of src/hereMarker/place.ts): a bar of the page hides what hops under it. */
const HOP = 8
/** The bar stands this far over the marker: clear of its hop and of the reach of the bar's own shadow (`HERE_CLEARANCE` of src/ui/inspector/useFollowSelection.ts). */
const OVER_THE_MARKER = HOP + 16
/** A marker stands at its own shape: its tip is never further than this from the shape's middle as drawn (measured on 19 shapes flat and 16 in 3D as the example opens: 38 px at the most). */
const AT_ITS_SHAPE = 50
/** A marker of the size "Large" on the screen (`SIZE_PX.large` of src/hereMarker/outline.ts). */
const LARGE = { width: 40, height: 52 }

/** Before the app opens: the browser has kept this choice of the marker, unless it keeps one already (after a reload, what the test chose since). */
const keeps = (page: Page, kept: string) =>
  page.addInitScript(([key, choice]) => {
    if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, choice)
  }, [KEY, kept])

/** `openApp` keeps the marker off for every other test: a test of the marker keeps its own choice first, as a new person's browser has it. */
const asANewPersonGetsIt = (page: Page) => keeps(page, '{"shown":"always"}')

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const lieOn = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

interface Read {
  /** The marker, where it is drawn. */
  marker: { box: Box; tip: { x: number; y: number }; side: string; count: number; through: boolean } | null
  /** The shape's own readable name, where one is drawn. */
  name: Box | null
  /** The readable names of the other shapes. */
  others: Box[]
  /** The shapes that are selected. */
  selected: string[]
  /** The stage's top left corner on the page. */
  stage: { left: number; top: number }
  /** The bar over the selection, in pixels of the stage as the marker is. */
  bar: Box | null
  /** The breakpoints' marks that are drawn. */
  marks: Box[]
  /** Pixels of the stage for a unit of the diagram, in the flat view. */
  zoom: number
  depth: number
}

const read = (page: Page, id: string): Promise<Read> =>
  page.evaluate((shape) => {
    const { bridge, useDoc, useUI } = window.__app
    const scene = bridge.root!.scene
    const mesh = scene.getObjectByName('here-marker')
    const names = (scene.getObjectByName('shape-names')?.children ?? []).filter((child: { visible: boolean; userData: { box?: unknown } }) => child.visible && child.userData.box)
    const name = names.find((child: { name: string }) => child.name === `name:${shape}`)
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const bar = document.querySelector('[data-testid="selection-toolbar"]')?.getBoundingClientRect()
    const node = useDoc.getState().doc.nodes[shape] as { size: { depth: number } }
    const marks: Box[] = []
    scene.traverse((object: { name: string; visible: boolean; userData: { box?: Box } }) => {
      if (/^break:/.test(object.name) && object.visible && object.userData.box) marks.push(object.userData.box)
    })
    return {
      marker: mesh?.visible ? { box: mesh.userData.box, tip: mesh.userData.tip, side: mesh.userData.side, count: mesh.userData.count, through: mesh.userData.through } : null,
      name: name?.userData.box ?? null,
      others: names.filter((child: { name: string }) => child !== name).map((child: { userData: { box: unknown } }) => child.userData.box),
      selected: useUI.getState().selection.nodeIds,
      stage: { left: stage.left, top: stage.top },
      bar: bar ? { x: bar.left - stage.left, y: bar.top - stage.top, width: bar.width, height: bar.height } : null,
      marks,
      zoom: (bridge.root!.camera as { zoom: number }).zoom,
      depth: node.size.depth,
    }
  }, id)

/** A marker's box with the room its hop takes, away from its item. */
const withHop = ({ box, side }: NonNullable<Read['marker']>): Box => ({ ...box, y: side === 'down' ? box.y - HOP : box.y, height: box.height + HOP })

/** Waits until the marker has hopped and the stage has come to rest: two readings a moment apart are the same. */
async function atRest(page: Page, id: string = SHAPE): Promise<Read> {
  await page.waitForTimeout(2600)
  await expect.poll(async () => JSON.stringify(await read(page, id)) === JSON.stringify(await read(page, id))).toBe(true)
  return read(page, id)
}

/**
 * The bar over a selection takes a place across another shape's picture only where none is clear of them,
 * and main's place over "AWS Bedrock" lies across the shapes behind it: with the marker on the bar stands
 * up to this much higher than `OVER_THE_MARKER` (30 px as the example opens at 1600 x 1000).
 */
const CLEAR_OF_PICTURES = 32

/** How many of the other shapes' pictures, as the room was handed them, lie under the place it gave the bar over the selection. */
const picturesUnderTheBar = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const last = window.__app.stageRoom
    const bar = last?.places.get('selection-bar')?.box
    if (!last?.input || !bar) return -1
    return last.input.drawing.shapes.filter((picture: Box) => bar.x < picture.x + picture.width && bar.x + bar.width > picture.x && bar.y < picture.y + picture.height && bar.y + bar.height > picture.y).length
  })

async function clickShape(page: Page): Promise<void> {
  const at = await shapeOnPage(page, SHAPE)
  await page.mouse.click(at.x, at.y)
}

/** The ids of the shapes that bear these names. */
const idsOf = (page: Page, labels: string[]): Promise<string[]> =>
  page.evaluate((asked) => {
    const nodes = Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    return asked.map((label) => nodes.find((node) => node.label === label)?.id ?? `no shape "${label}"`)
  }, labels)

/** The marker's part of Settings: its heading, which opens and closes its rows, and the switch beside it, which shows or hides the marker. */
function markerPart(page: Page) {
  const part = page.locator('section[data-settings-part="marker"]')
  return { heading: part.getByRole('button', { name: 'Marker on what is selected', exact: true }), shown: part.getByRole('switch', { name: 'Marker on what is selected: shown' }) }
}

/** Opens Settings and walks by Tab to the heading of the marker's part, known by its name: whatever rows stand before it. */
async function toMarker(page: Page): Promise<void> {
  await page.keyboard.press('Control+Comma')
  await toSettingsTab(page, 'Look')
  const { heading } = markerPart(page)
  for (let tabs = 0; tabs < 40 && !(await heading.evaluate((row) => row === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(heading).toBeFocused()
}

/** Settings, by keys alone: the switch beside the heading takes the marker off, and the dialog closed. */
async function keepNever(page: Page): Promise<void> {
  await toMarker(page)
  for (const key of ['Tab', 'Space']) await page.keyboard.press(key)
  await expect(markerPart(page).shown).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog')).toHaveCount(0)
}

const run = (page: Page, id: string) => page.evaluate((command) => window.__app.runCommand(command), id)

/** Where the middle of the shape is on the page as the stage draws it: in 3D a shape stands on its layer, over the ground `shapeOnPage` measures on. */
const shapeAsDrawn = (page: Page, id: string = SHAPE) =>
  page.evaluate((shape) => {
    const root = window.__app.bridge.root!
    const object = root.scene.getObjectByName(`node:${shape}`)!
    const seen = object.getWorldPosition(root.camera.position.clone()).project(root.camera)
    const stage = root.gl.domElement.getBoundingClientRect()
    return { x: stage.left + ((seen.x + 1) / 2) * stage.width, y: stage.top + ((1 - seen.y) / 2) * stage.height }
  }, id)

test('flat: a drop of 32 x 42 px stands over the clicked shape, its tip 8 px over the shape or over its name, far out, as the example opens and close in', async ({ page }) => {
  await asANewPersonGetsIt(page)
  const errors = await openApp(page, EXAMPLE)
  await clickShape(page)
  const zooms: number[] = []
  for (const go of ['', 'view.zoomOut', 'view.zoomOut', 'view.fitSelection']) {
    if (go) await run(page, go)
    const { marker, name, stage, zoom, depth } = await atRest(page)
    if (!marker) throw new Error(`no marker is drawn at a zoom of ${zoom}`)
    zooms.push(zoom)
    const centre = await shapeOnPage(page, SHAPE)
    const top = centre.y - stage.top - (depth / 2) * zoom
    const over = name && name.y < top ? name.y : top
    expect([marker.box.width, marker.box.height, marker.side, marker.count]).toEqual([32, 42, 'down', 1])
    expect(Math.abs(marker.tip.x - (centre.x - stage.left))).toBeLessThan(1.5)
    expect(Math.abs(marker.tip.y - (over - TIP_GAP))).toBeLessThan(1.5)
    expect(Math.abs(marker.box.y + marker.box.height - marker.tip.y)).toBeLessThan(0.01)
  }
  expect(Math.max(...zooms) / Math.min(...zooms)).toBeGreaterThan(3)
  expect(errors).toEqual([])
})

test('in 3D: the same drop, one size at every zoom, over the shape and 8 px over its name where the name stands over it', async ({ page }) => {
  await asANewPersonGetsIt(page)
  const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
  const at = await shapeAsDrawn(page)
  await page.mouse.click(at.x, at.y)
  for (const go of ['', 'view.zoomOut', 'view.fitSelection']) {
    if (go) await run(page, go)
    const { marker, name, stage } = await atRest(page)
    if (!marker) throw new Error(`no marker is drawn after ${go || 'the click'}`)
    const centre = await shapeAsDrawn(page)
    expect([marker.box.width, marker.box.height, marker.side]).toEqual([32, 42, 'down'])
    expect(marker.tip.y).toBeLessThan(centre.y - stage.top)
    if (name && name.y + name.height <= centre.y - stage.top) expect(Math.abs(marker.tip.y - (name.y - TIP_GAP))).toBeLessThan(1.5)
  }
  expect(errors).toEqual([])
})

/** Shapes whose name in hand stands beside them or over them in 3D as the example opens (a line took its place under the shape), and the case that was reported. */
const NAMED = ['Client app', 'Wait for\ndocuments', 'Classify\ndocuments', 'AWS Bedrock']

test('in 3D the marker lies on no pixel of its own shape\'s name, wherever that name stands, and is seen through where it lies on another shape\'s name', async ({ page }) => {
  await asANewPersonGetsIt(page)
  const errors = await openApp(page, `${EXAMPLE}&mode=3d`)
  const ids = await idsOf(page, NAMED)
  for (const id of ids) {
    // The bar over the last selection may lie on the next shape: nothing is selected before the click.
    await page.keyboard.press('Escape')
    const at = await shapeAsDrawn(page, id)
    await page.mouse.click(at.x, at.y)
    const { marker, name, others, selected } = await atRest(page, id)
    expect(selected).toEqual([id])
    if (!marker) throw new Error(`no marker is drawn on ${id}`)
    expect(name, `${id} has a readable name while it is selected`).not.toBeNull()
    if (name) expect(lieOn(marker.box, name), `the marker on ${id} lies on its own name`).toBe(false)
    if (others.some((other) => lieOn(marker.box, other))) expect(marker.through, `the marker on ${id} lies on another name`).toBe(true)
  }
  expect(errors).toEqual([])
})

const BAR = '[data-testid="selection-toolbar"]'

/** What one drawing showed of the bar over the selection: whether it was in sight, where it stood on the stage, and how many things it held. */
interface BarDrawn {
  shown: boolean
  box: Box
  holds: number
}

/**
 * Keeps what every drawing from now on shows of the bar over the selection, until the answer is called. Each is read
 * in a task the frame itself posts, after the frame's own callbacks: what that drawing showed, however long it took.
 * (A clock reads the bar before it is shown where a drawing takes longer than the wait: in software, under load.)
 */
async function barInEveryDrawing(page: Page): Promise<() => Promise<BarDrawn[]>> {
  await page.evaluate((selector) => {
    const kept: { drawings: BarDrawn[]; on: boolean } = { drawings: [], on: true }
    Object.assign(window, { barDrawn: kept })
    const stage = window.__app.bridge.root!.gl.domElement
    const drawn = new MessageChannel()
    drawn.port1.onmessage = () => {
      const bar = document.querySelector(selector)
      if (!bar) return
      const at = bar.getBoundingClientRect()
      const origin = stage.getBoundingClientRect()
      kept.drawings.push({ shown: getComputedStyle(bar).visibility === 'visible', box: { x: at.left - origin.left, y: at.top - origin.top, width: at.width, height: at.height }, holds: bar.querySelectorAll('*').length })
    }
    const frame = () => {
      if (!kept.on) return
      drawn.port2.postMessage(null)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }, BAR)
  return () =>
    page.evaluate(() => {
      const { barDrawn } = window as unknown as { barDrawn: { drawings: BarDrawn[]; on: boolean } }
      barDrawn.on = false
      return barDrawn.drawings
    })
}

test('the bar over the selection stands over the marker, clear of its hop and of its own shadow\'s reach; it does not move while the marker hops, its buttons can be pressed, and with the marker switched off it stands nearer its shape', async ({ page }) => {
  await asANewPersonGetsIt(page)
  await openApp(page, EXAMPLE)
  const drawings = await barInEveryDrawing(page)
  await clickShape(page)
  const { marker, bar } = await atRest(page)
  const shown = (await drawings()).filter((drawing) => drawing.shown)
  if (!marker || !bar) throw new Error('the marker or the bar is not drawn')
  expect(marker.side).toBe('down')
  const overTheMarker = marker.box.y - (bar.y + bar.height)
  expect(overTheMarker).toBeGreaterThan(OVER_THE_MARKER - 1.5)
  expect(overTheMarker).toBeLessThan(OVER_THE_MARKER + CLEAR_OF_PICTURES)
  expect(await picturesUnderTheBar(page)).toBe(0)
  // One drawing cannot show a move.
  expect(shown.length, 'drawings that show the bar from the press until the marker stands').toBeGreaterThan(1)
  // The bar is placed anew only for what is new in it (a view that brings its controls while the app comes up):
  // holding what it held in the drawing before, it stands where it stood, and at the last where it rests.
  const moved = shown.filter((drawing, nth) => nth > 0 && drawing.holds === shown[nth - 1].holds && JSON.stringify(drawing.box) !== JSON.stringify(shown[nth - 1].box))
  expect(moved, 'drawings in which the bar moved while the marker hopped, with nothing new in the bar').toEqual([])
  expect(shown.at(-1)?.box).toEqual(bar)
  await page.locator(`${BAR} button`).first().click({ trial: true })
  await keepNever(page)
  await page.keyboard.press('Escape')
  await clickShape(page)
  const never = await atRest(page)
  expect(never.marker).toBeNull()
  expect(never.bar?.y).toBeGreaterThan(bar.y)
})

/** Eight shapes all over the example: names beside, over and under their shapes, at the drawing's edges and in its middle. */
const LOT = [...NAMED, 'Local computer', 'Swarm', 'Kill switch', 'Budget']

/** Clicks the shape with nothing selected before (the bar over the last selection may lie on the next shape) and reads the stage at rest. */
async function selectAlone(page: Page, id: string): Promise<Read> {
  await page.keyboard.press('Escape')
  const at = await shapeAsDrawn(page, id)
  await page.mouse.click(at.x, at.y)
  const seen = await atRest(page, id)
  expect(seen.selected).toEqual([id])
  return seen
}

for (const [view, query] of [['flat', EXAMPLE], ['in 3D', `${EXAMPLE}&mode=3d`]]) {
  test(`${view}: at each of eight selections the marker stands at its own shape, whole under the bar, and no readable name lies under the bar or under a marker that is not seen through`, async ({ page }) => {
    test.slow()
    await asANewPersonGetsIt(page)
    const errors = await openApp(page, query)
    for (const id of await idsOf(page, LOT)) {
      const { marker, name, others, bar, stage } = await selectAlone(page, id)
      if (!marker || !bar) throw new Error(`no marker or no bar is drawn on ${id}`)
      const shape = await shapeAsDrawn(page, id)
      expect(Math.hypot(stage.left + marker.tip.x - shape.x, stage.top + marker.tip.y - shape.y), `the marker of ${id} stands away from its shape`).toBeLessThan(AT_ITS_SHAPE)
      expect(lieOn(withHop(marker), bar), `the bar lies on the marker of ${id} or on its hop`).toBe(false)
      expect([...others, ...(name ? [name] : [])].filter((box) => lieOn(box, bar)), `readable names under the bar over ${id}`).toEqual([])
      if (name) expect(lieOn(marker.box, name), `the marker of ${id} lies on its own name`).toBe(false)
      if (others.some((other) => lieOn(marker.box, other))) expect(marker.through, `the marker of ${id} hides another shape's name`).toBe(true)
    }
    expect(errors).toEqual([])
  })
}

for (const [view, query, label] of [['flat', EXAMPLE, 'Swarm'], ['in 3D', `${EXAMPLE}&mode=3d`, 'Kill switch']]) {
  test(`${view}: with a breakpoint on the selected shape the marker is whole in sight: off the breakpoint's mark, and the bar clear of the mark, of the marker and of its hop`, async ({ page }) => {
    await asANewPersonGetsIt(page)
    const errors = await openApp(page, query)
    const [id] = await idsOf(page, [label])
    await selectAlone(page, id)
    await page.keyboard.press('F9')
    const { marker, marks, bar } = await atRest(page, id)
    if (!marker || !bar) throw new Error(`no marker or no bar is drawn on ${id}`)
    expect(marks).toHaveLength(1)
    expect(lieOn(marker.box, marks[0]), 'the marker lies on the breakpoint\'s mark').toBe(false)
    expect(lieOn(withHop(marker), bar), 'the bar lies on the marker or on its hop').toBe(false)
    expect(lieOn(marks[0], bar), 'the bar lies on the breakpoint\'s mark').toBe(false)
    expect(errors).toEqual([])
  })
}

test('with the marker kept switched off no marker is drawn and the bar stands as on main, 28 px over the shape, but for what keeps it off the other shapes’ pictures', async ({ page }) => {
  const errors = await openApp(page, EXAMPLE)
  await clickShape(page)
  const { marker, bar, stage, zoom, depth } = await atRest(page)
  const centre = await shapeOnPage(page, SHAPE)
  expect(await page.evaluate((key) => window.localStorage.getItem(key), KEY)).toBe('{"shown":"never"}')
  expect(marker).toBeNull()
  // Main's place over "AWS Bedrock" lies across four shapes behind it: the bar stands 8 px nearer the shape, across none
  // (5 px nearer before the row of the diagrams' tabs, when the stage was 30 px taller and the drawing a little larger on it).
  expect(Math.abs(centre.y - stage.top - (depth / 2) * zoom - OVER_THE_SHAPE - (bar ? bar.y + bar.height : 0))).toBeLessThan(9)
  expect(await picturesUnderTheBar(page)).toBe(0)
  expect(stage.top).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('Settings, by keys alone: the switch beside the heading turns the marker off, a large pink arrow that never pulses is drawn at once and kept after a reload, "Reset the marker" brings the amber drop back', async ({ page }) => {
  await asANewPersonGetsIt(page)
  await openApp(page, EXAMPLE)
  const kept = () => page.evaluate((key) => window.localStorage.getItem(key), KEY)
  await keepNever(page)
  await clickShape(page)
  expect((await atRest(page)).marker).toBeNull()
  expect(JSON.parse((await kept()) ?? '{}')).toMatchObject({ shown: 'never' })

  await toMarker(page)
  // Enter on the heading opens the rows and the switch shows the marker again; then "Shape" to "Arrow" and "Colour" to pink.
  for (const key of ['Enter', 'Tab', 'Space', 'Tab', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Tab', 'Enter', 'ArrowRight', 'Enter']) await page.keyboard.press(key)
  await expect.poll(async () => JSON.parse((await kept()) ?? '{}')).toMatchObject({ shown: 'always', shape: 'arrow', colour: '#cc79a7' })
  // The two rows behind "Colour": "Pulses" to "Never", "Size" to "Large".
  for (const key of ['Tab', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'Tab', 'Enter', 'ArrowDown', 'Enter']) await page.keyboard.press(key)
  await expect.poll(async () => JSON.parse((await kept()) ?? '{}')).toMatchObject({ pulses: 'off', size: 'large' })
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog')).toHaveCount(0)
  const large = (await atRest(page)).marker?.box
  expect([large?.width, large?.height]).toEqual([LARGE.width, LARGE.height])

  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  expect(JSON.parse((await kept()) ?? '{}')).toMatchObject({ shape: 'arrow', colour: '#cc79a7', pulses: 'off', size: 'large' })

  await toMarker(page)
  // Enter opens the rows; the reset is the seventh stop behind the heading: the switch, the five rows, then the reset.
  for (const key of ['Enter', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab']) await page.keyboard.press(key)
  await expect(page.getByRole('button', { name: 'Reset the marker' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(kept).toBeNull()
  await expect(markerPart(page).shown).toBeChecked()
  await expect(page.locator('section[data-settings-part="marker"] .k-select__value')).toHaveText(['Drop', 'When it arrives', 'Medium', 'On every selection'])
})

/** How far the picture of the marker is lifted over its place now, in pixels: the plate's shift against where the marker stands, read from the scene. */
const liftNow = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { scene, camera, size } = window.__app.bridge.root!
    const mesh = scene.getObjectByName('here-marker')!
    const { anchor, shiftPixels } = mesh.material.uniforms
    const seen = anchor.value.clone().applyMatrix4(mesh.parent.matrixWorld).project(camera)
    const away = mesh.userData.side === 'down' ? 1 : -1
    return away * (shiftPixels.value.y - ((0.5 - seen.y * 0.5) * size.height - mesh.userData.tip.y))
  })

/** Three readings of the lift and of the bar over the selection, within half a second. */
async function threeReadings(page: Page): Promise<{ lifts: number[]; bars: string[] }> {
  const lifts: number[] = []
  const bars: string[] = []
  for (let reading = 0; reading < 3; reading++) {
    if (reading > 0) await page.waitForTimeout(150)
    lifts.push(Math.round((await liftNow(page)) * 10) / 10)
    bars.push(JSON.stringify((await read(page, SHAPE)).bar))
  }
  return { lifts, bars }
}

test('with Pulses kept at Always the marker still hops ten seconds after it came to a shape, the bar over the selection does not move, and where less motion is asked it stands', async ({ page }) => {
  await keeps(page, '{"shown":"always","pulses":"showing"}')
  const errors = await openApp(page, EXAMPLE)
  await clickShape(page)
  await expect.poll(async () => (await read(page, SHAPE)).marker).not.toBeNull()
  await page.waitForTimeout(10_000)
  const hopping = await threeReadings(page)
  expect(new Set(hopping.lifts).size, `the lifts ${hopping.lifts.join(', ')} are one height: the marker stands`).toBeGreaterThan(1)
  for (const lift of hopping.lifts) expect(lift).toBeGreaterThanOrEqual(0)
  for (const lift of hopping.lifts) expect(lift).toBeLessThanOrEqual(HOP)
  expect(hopping.bars[0]).not.toBe('null')
  expect(new Set(hopping.bars).size).toBe(1)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const [other] = await idsOf(page, ['Client app'])
  const at = await shapeOnPage(page, other)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await read(page, other)).selected).toEqual([other])
  expect((await threeReadings(page)).lifts).toEqual([0, 0, 0])
  expect(errors).toEqual([])
})

/** The marker has come to the shape and stands at it, once it has hopped. */
async function standsAt(page: Page, id: string): Promise<void> {
  await expect.poll(async () => (await read(page, id)).marker, `a marker is drawn on ${id}`).not.toBeNull()
  const { marker, stage, selected } = await atRest(page, id)
  expect(selected).toEqual([id])
  const shape = await shapeAsDrawn(page, id)
  expect(Math.hypot(stage.left + marker!.tip.x - shape.x, stage.top + marker!.tip.y - shape.y), `the marker of ${id} stands away from its shape`).toBeLessThan(AT_ITS_SHAPE)
}

test('with Appears kept at After going to an item a click on a shape draws no marker and the bar stands as with the marker off; Go to and the key that selects the next shape each draw the marker on the shape gone to; a click on another shape takes it away', async ({ page }) => {
  await keeps(page, '{"shown":"always","appears":"going"}')
  const errors = await openApp(page, EXAMPLE)
  await clickShape(page)
  await expect.poll(async () => (await read(page, SHAPE)).selected).toEqual([SHAPE])
  await expect.poll(async () => (await read(page, SHAPE)).bar).not.toBeNull()
  const { marker, bar, stage, zoom, depth } = await atRest(page)
  const centre = await shapeOnPage(page, SHAPE)
  expect(marker).toBeNull()
  expect(Math.abs(centre.y - stage.top - (depth / 2) * zoom - OVER_THE_SHAPE - (bar ? bar.y + bar.height : 0))).toBeLessThan(9)
  expect(await picturesUnderTheBar(page)).toBe(0)

  // The dialog "Go to", from the menu Edit: a name typed, and Enter goes there.
  const [goneTo] = await idsOf(page, ['Client app'])
  const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'select.byName')!.title)
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('menuitem', { name: title }).click()
  await expect(page.getByRole('dialog', { name: 'Go to' })).toBeVisible()
  await page.keyboard.type('Client app')
  await page.keyboard.press('Enter')
  await standsAt(page, goneTo)

  await page.keyboard.press('Tab')
  await expect.poll(async () => (await read(page, goneTo)).selected[0]).not.toBe(goneTo)
  const [next] = (await read(page, goneTo)).selected
  await standsAt(page, next)

  const another = next === SHAPE ? goneTo : SHAPE
  const at = await shapeOnPage(page, another)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await read(page, another)).selected).toEqual([another])
  await expect.poll(async () => (await read(page, another)).marker).toBeNull()
  expect(errors).toEqual([])
})

/** Two new shapes under the drawing that send work round for ever, the first fed by `from`: one thing to fix in Build. */
const addRound = (page: Page, from: string) =>
  page.evaluate((source) => {
    const store = window.__app.useDoc.getState()
    const nodes = Object.values(store.doc.nodes) as Array<{ id: string; layerId: string; position: { x: number; z: number } }>
    const { layerId } = nodes.find((node) => node.id === source)!
    const x = Math.min(...nodes.map((node) => node.position.x))
    const z = Math.max(...nodes.map((node) => node.position.z)) + 240
    store.addNode({ id: 'n_round_a', label: 'Round A', layerId, x, z })
    store.addNode({ id: 'n_round_b', label: 'Round B', layerId, x: x + 320, z })
    for (const [start, end] of [[source, 'n_round_a'], ['n_round_a', 'n_round_b'], ['n_round_b', 'n_round_a']]) store.addEdge({ source: start, target: end })
  }, from)

/** Gives the shape a diagram inside that holds two shapes. The stage stays at the top. */
const addDiagramInside = (page: Page, id: string) =>
  page.evaluate((shape) => {
    const store = () => window.__app.useDoc.getState()
    store().createSubDiagram(shape)
    store().enterDiagram(shape)
    const layerId = store().doc.layers[0].id as string
    store().addNode({ layerId, label: 'Reads', x: 0, z: 0 })
    store().addNode({ layerId, label: 'Writes', x: 420, z: 180 })
    store().exitDiagram()
  }, id)

const openDiagram = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.openDiagramId ?? null) as string | null)

test('with Appears kept at After going to an item the marker stands on the shape of a thing to fix gone to in Build and on the shape that a closed diagram folded back into; a click on another shape takes it away', async ({ page }) => {
  await keeps(page, '{"shown":"always","appears":"going"}')
  const errors = await openApp(page, EXAMPLE)
  await addRound(page, SHAPE)

  // Build: a press on the sentence of the first row of the list of what to fix goes to what it is about (a press on a fix would apply it).
  await expect(page.locator('.bc-check .bc-note')).toContainText('1 to fix')
  await run(page, 'build.findings')
  await page.locator('[data-testid="build-fixlist"] [data-finding] .build-fix__say').first().click()
  await expect.poll(async () => (await read(page, SHAPE)).selected).toHaveLength(1)
  const [toFix] = (await read(page, SHAPE)).selected
  await standsAt(page, toFix)

  // A click on the other shape of the round takes the marker away; the diagram inside it is opened and Escape closes it.
  const holds = toFix === 'n_round_a' ? 'n_round_b' : 'n_round_a'
  await addDiagramInside(page, holds)
  await viewAtRest(page)
  const inside = await shapeOnPage(page, holds)
  await page.mouse.click(inside.x, inside.y)
  await expect.poll(async () => (await read(page, holds)).selected).toEqual([holds])
  await expect.poll(async () => (await read(page, holds)).marker).toBeNull()
  await page.keyboard.press('Control+Enter')
  await expect.poll(() => openDiagram(page)).not.toBeNull()
  await viewAtRest(page)
  await page.keyboard.press('Escape')
  await expect.poll(() => openDiagram(page)).toBeNull()
  await standsAt(page, holds)

  const at = await shapeOnPage(page, toFix)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await read(page, toFix)).selected).toEqual([toFix])
  await expect.poll(async () => (await read(page, toFix)).marker).toBeNull()
  expect(errors).toEqual([])
})

test('with Appears kept at After going to an item the marker stands on the shape whose name is pressed in the panel of Simulate and on the shape that a Show of Observe goes to; a click on another shape takes it away', async ({ page }) => {
  await keeps(page, '{"shown":"always","appears":"going"}')
  // A scenario that sends a stream: the part Load of Simulate's panel then lists the shapes that send work by their names.
  const errors = await openApp(page, `${EXAMPLE}&view=simulate&scenario=s_mail`)
  const clickAway = async (): Promise<void> => {
    await clickShape(page)
    await expect.poll(async () => (await read(page, SHAPE)).selected).toEqual([SHAPE])
    await expect.poll(async () => (await read(page, SHAPE)).marker).toBeNull()
  }

  const load = page.locator('[data-testid="simulate-panel"] .k-section__toggle', { hasText: 'Load' })
  if ((await load.getAttribute('aria-expanded')) === 'false') await load.click()
  await page.locator('.sim-panel-name').first().click()
  await expect.poll(async () => (await read(page, SHAPE)).selected).toHaveLength(1)
  const [sends] = (await read(page, SHAPE)).selected
  expect(sends).not.toBe(SHAPE)
  await expect.poll(async () => (await read(page, sends)).marker, 'a marker is drawn on the shape that Simulate went to').not.toBeNull()
  // Simulate frames the one shape; `AT_ITS_SHAPE` is measured with the whole drawing in sight, where the other shape can be clicked too.
  await run(page, 'view.fit')
  await viewAtRest(page)
  await standsAt(page, sends)
  await clickAway()

  // Observe lists the things worth a look while nothing is selected: "Show" on work that waited at one shape selects that shape.
  await run(page, 'select.none')
  await run(page, 'factory.view.observe')
  await page.locator('button[aria-label^="Show: Work waited"]').first().click()
  await expect.poll(async () => (await read(page, SHAPE)).selected).not.toEqual([SHAPE])
  const [waits] = (await read(page, SHAPE)).selected
  await standsAt(page, waits)
  await clickAway()
  expect(errors).toEqual([])
})
