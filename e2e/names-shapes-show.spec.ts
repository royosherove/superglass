import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, gridStep, lastNodeIds, nodeCount, nodePosition, onPage, openApp, shapeOnPage, stageKnowsOfPointer, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/*
 * A name keeps its place under its shape when "Shapes show" changes. Before, a change of "Shapes show" from
 * nothing to something made the names of some shapes, "AI Agent" among them, jump from under the shape to
 * over it. It took names drawn small and shapes close together: three
 * shapes dropped in one row by / and Return, the wheel to 54 per cent, then the key 9. Two names went 80 px up,
 * over their shapes, for a line of numbers that was then not even drawn, and stayed there at Nothing again.
 *
 * Now the names stand first and the lines after: with a choice on every name stands
 * where it stands with nothing chosen, and no line moves one: not a line the choice prints, not the line of a
 * shape pointed at or selected, not the line of a shape a run lights. A line hangs under its shape's name where
 * it has room among the names and the shapes, else over its shape where that place is free, and
 * waits where it has neither. A person who rests the pointer on a shape whose line waits gets its numbers at
 * once; a line that is drawn stays where it is.
 *
 * The names and the lines are read from the page's own record (`userData` of every name's plate and of their
 * group, src/scene/names/ShapeNames.tsx) in every frame: a name that went and came between two asks is seen.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The switch in the status bar: a real press on it turns the simple UI on. */
const SWITCH = 'button.chrome-status__shell'
/** A shape as it is picked in the list after "/", and the name typed over its own as it lands ('' types the name away; null leaves it). */
type Pick = readonly [words: string, name: string | null]
const SHAPES: readonly Pick[] = [
  ['AI agent', null],
  ['Step in code', null],
  ['Person', null],
]

/** What a stretch of frames showed: each readable name by its shape's name as `under@563,324`, how many lines were drawn, whose line waited, the choice. */
interface Seen {
  names: Record<string, string>
  whole: boolean
  drawn: number
  waiting: string[]
  lens: string
  frames: number
  since: number
  until: number
}

/** From now on the page keeps what every frame shows of the names and the lines (`window.shapesShowSeen`), stretch by stretch. */
const watchStage = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const seen: Seen[] = []
    ;(window as unknown as { shapesShowSeen: Seen[] }).shapesShowSeen = seen
    const look = () => {
      const { bridge, useDoc, useUI } = window.__app
      const group = bridge.root!.scene.getObjectByName('shape-names')
      const nodes = useDoc.getState().doc.nodes as Record<string, { label?: string }>
      const ui = useUI.getState()
      const names: Record<string, string> = {}
      let whole = true
      for (const plate of group?.children ?? []) {
        if (!plate.name.startsWith('name:') || !plate.visible || !plate.userData.box) continue
        if (plate.userData.shown < 1) whole = false
        else names[nodes[plate.name.slice(5)]?.label ?? plate.name] = `${plate.userData.place}@${Math.round(plate.userData.box.x)},${Math.round(plate.userData.box.y)}`
      }
      const waiting = ((group?.userData.waiting ?? []) as string[]).map((id) => nodes[id]?.label ?? id).sort()
      const now = { names, whole, drawn: ((group?.userData.lines ?? []) as unknown[]).length, waiting, lens: String(ui.lens[ui.factoryView]) }
      const last = seen.at(-1)
      const at = performance.now()
      if (last && JSON.stringify([last.names, last.whole, last.drawn, last.waiting, last.lens]) === JSON.stringify([now.names, now.whole, now.drawn, now.waiting, now.lens])) {
        last.until = at
        last.frames += 1
      } else seen.push({ ...now, frames: 1, since: at, until: at })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })

/** The stage once it shows `lens` at rest: every name whole and nothing changed for forty frames in a row and no less than 0.7 s. `ready`: and this holds of what it shows. */
async function atRest(page: Page, lens: string, ready: 'any' | { drawnWith: string } | { waitsWith: string } = 'any'): Promise<Seen> {
  const rested = await page.waitForFunction(
    ({ lens, ready }) => {
      const last = (window as unknown as { shapesShowSeen: Seen[] }).shapesShowSeen.at(-1)
      if (!last || last.lens !== lens || !last.whole || last.frames < 40 || last.until - last.since < 700) return null
      if (ready !== 'any' && 'drawnWith' in ready && last.waiting.includes(ready.drawnWith)) return null
      if (ready !== 'any' && 'waitsWith' in ready && !last.waiting.includes(ready.waitsWith)) return null
      return last
    },
    { lens, ready },
    { timeout: 20_000 },
  )
  return (await rested.jsonValue()) as Seen
}

/** What changed while the stage was left alone for so long: nothing, on a stage that rests. */
async function changesIn(page: Page, ms: number): Promise<string[]> {
  const from = await page.evaluate(() => (window as unknown as { shapesShowSeen: Seen[] }).shapesShowSeen.length - 1)
  await page.waitForTimeout(ms)
  return page.evaluate(
    (first) =>
      (window as unknown as { shapesShowSeen: Seen[] }).shapesShowSeen
        .slice(first)
        .slice(1)
        .map((now) => `${JSON.stringify(now.names)}, ${now.drawn} lines drawn, waiting ${JSON.stringify(now.waiting)}`),
    from,
  )
}

/** The lines as drawn that lie on a readable name, each said as "the line at x,y on <name>": none, where the line gives way. */
const linesOnNames = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const group = bridge.root!.scene.getObjectByName('shape-names')
    const nodes = useDoc.getState().doc.nodes as Record<string, { label?: string }>
    type Box = { x: number; y: number; width: number; height: number }
    const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
    const on: string[] = []
    for (const line of (group?.userData.lines ?? []) as Box[]) {
      for (const plate of group?.children ?? []) {
        if (!plate.name.startsWith('name:') || !plate.visible || !plate.userData.box || !(plate.userData.shown > 0)) continue
        if (meet(line, plate.userData.box as Box)) on.push(`the line at ${line.x},${line.y} on ${nodes[plate.name.slice(5)]?.label ?? plate.name}`)
      }
    }
    return on
  })

/** The lines as drawn, each said as "x,y". */
const linesDrawn = (page: Page): Promise<string[]> =>
  page.evaluate(() => ((window.__app.bridge.root!.scene.getObjectByName('shape-names')?.userData.lines ?? []) as Array<{ x: number; y: number }>).map((line) => `${line.x},${line.y}`))

/**
 * The lines as drawn that lie on a shape's picture, each said as "the line at x,y on the shape at x,y": none,
 * where a line keeps off shapes as it keeps off names. Not on its own shape's box, which in a turned view reaches
 * lower than the pin its line hangs from: whose line a drawn one is, is read from where the names said each line
 * hangs (`hung`). `but`: the lines that are drawn with nothing chosen too (the person's own numbers: they stand as
 * they stand then).
 */
const linesOnShapes = (page: Page, but: readonly string[] = []): Promise<string[]> =>
  page.evaluate((own) => {
    const group = window.__app.bridge.root!.scene.getObjectByName('shape-names')
    type Box = { x: number; y: number; width: number; height: number }
    const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
    const hung = (group?.userData.hung ?? []) as Array<{ id: string; box: Box }>
    const on: string[] = []
    for (const line of (group?.userData.lines ?? []) as Box[]) {
      if (own.includes(`${line.x},${line.y}`)) continue
      const whose = hung.find(({ box }) => Math.abs(box.x - line.x) <= 1 && Math.abs(box.y - line.y) <= 1)?.id
      for (const { id, box } of (group?.userData.shapes ?? []) as Array<{ id: string; box: Box }>) if (id !== whose && meet(line, box)) on.push(`the line at ${line.x},${line.y} on the shape at ${Math.round(box.x)},${Math.round(box.y)}`)
    }
    return on
  }, but)

/** The shapes whose line hangs over them for want of room under their name, by the names they carry. */
const linesOver = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const nodes = window.__app.useDoc.getState().doc.nodes as Record<string, { label?: string }>
    return ((window.__app.bridge.root!.scene.getObjectByName('shape-names')?.userData.over ?? []) as string[]).map((id) => nodes[id]?.label ?? id).sort()
  })

/** The stretch of frames in hand: what the names do from here on is read from it (`movedSince`). */
const stretchInHand = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { shapesShowSeen: Seen[] }).shapesShowSeen.length - 1)

/**
 * The names that were seen elsewhere than `stood` in any frame since a stretch, each way said once: whole at
 * another place, or not on a stage whose names were all whole. None, where no name changes place.
 */
async function movedSince(page: Page, from: number, stood: Record<string, string>): Promise<string[]> {
  const stretches = await page.evaluate((first) => (window as unknown as { shapesShowSeen: Seen[] }).shapesShowSeen.slice(first), from)
  const moved = new Set<string>()
  for (const stretch of stretches) {
    for (const [name, at] of Object.entries(stood)) {
      const now = stretch.names[name]
      if (now !== undefined ? now !== at : stretch.whole) moved.add(`${name}: ${now ?? 'not shown'}, not ${at}`)
    }
  }
  return [...moved]
}

/** A shape of the drawing by the name it carries. */
const shapeNamed = (page: Page, label: string): Promise<string> =>
  page.evaluate((name) => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; label?: string }>).find((node) => node.label === name)!.id, label)

/** The pointer brought onto a shape: the page says it is pointed at. */
async function pointAt(page: Page, label: string): Promise<void> {
  const id = await shapeNamed(page, label)
  const at = await shapeOnPage(page, id)
  await page.mouse.move(at.x - 30, at.y - 20, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().hoveredNodeId)).toBe(id)
}

/** Two frames of the page: what the stage makes of a move of the pointer is drawn. */
const twoFrames = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

/**
 * A press on a shape as a person makes it: the pointer comes onto the shape (while another may still be
 * selected: for that moment two shapes are in hand), then the press: it is the one selected. Then the pointer
 * is parked.
 */
async function pressShape(page: Page, label: string): Promise<void> {
  await pointAt(page, label)
  await twoFrames(page)
  await page.mouse.down()
  await page.mouse.up()
  const id = await shapeNamed(page, label)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([id])
  await park(page)
}

/**
 * One slow sweep of the pointer along a row of shapes, from the first one's middle to the last one's: forty
 * moves, two frames after each. The pace is what the case holds: the pointer passes from each shape onto the
 * next while the one it left is still in hand (0.3 s), so for a moment two shapes are.
 */
async function sweepRow(page: Page, labels: readonly string[]): Promise<void> {
  const from = await shapeOnPage(page, await shapeNamed(page, labels[0]))
  const to = await shapeOnPage(page, await shapeNamed(page, labels.at(-1)!))
  await page.mouse.move(from.x, from.y, { steps: 4 })
  for (let move = 1; move <= 40; move++) {
    await page.mouse.move(from.x + ((to.x - from.x) * move) / 40, from.y + ((to.y - from.y) * move) / 40)
    await twoFrames(page)
  }
}

/** The stage's box on the page. */
async function stageBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.getByTestId('stage').boundingBox()
  expect(box).not.toBeNull()
  return box!
}

/** The list after "/" with these words typed, once its first row says them. */
async function listAfterSlash(page: Page, words: string): Promise<void> {
  await page.keyboard.press('Slash')
  await page.locator('[role="option"]').first().waitFor()
  await page.keyboard.type(words)
  await expect(page.locator('[role="option"]').first()).toContainText(new RegExp(words, 'i'))
}

/** Nothing is typed and nothing selected: Esc until the page says so. */
async function handsOff(page: Page): Promise<void> {
  const free = () =>
    page.evaluate(() => {
      const ui = window.__app.useUI.getState()
      return ui.editing === null && ui.selection.nodeIds.length === 0
    })
  for (let press = 0; press < 4 && !(await free()); press++) await page.keyboard.press('Escape')
  await expect.poll(free).toBe(true)
}

/**
 * A run on the stage, at its start, with the card that steps a piece of work beside it. A run that is played
 * brings that card, and the drawing is framed clear of it: at once while the drawing has only just arrived, with
 * a glide after that. With the card brought before anything is read, the view stands through the whole of a run
 * that is played next, and what a name does in it is the name's own doing.
 */
async function runAtItsStartWithItsCard(page: Page): Promise<void> {
  const card = page.getByTestId('run-debug-card')
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true)
  // Back at its start the run has no card: the card's own key brings it to the run that stands there.
  await page.keyboard.press('Shift+P')
  await expect(card).toHaveCount(0)
  await page.keyboard.press('Alt+KeyL')
  await expect(card).toBeVisible()
}

/** The pointer where it rests on nothing: on the bare stage, far from every shape. */
async function park(page: Page): Promise<void> {
  const at = await page.evaluate(() => {
    const { bridge } = window.__app
    const canvas = bridge.root!.gl.domElement
    const rect = canvas.getBoundingClientRect()
    const shapes = (bridge.root!.scene.getObjectByName('shape-names')?.userData.shapes ?? []) as Array<{ box: { x: number; y: number; width: number; height: number } }>
    for (const [fx, fy] of [
      [0.5, 0.86],
      [0.72, 0.86],
      [0.28, 0.86],
      [0.86, 0.5],
      [0.5, 0.14],
    ]) {
      const x = rect.left + rect.width * fx
      const y = rect.top + rect.height * fy
      if (document.elementFromPoint(x, y) !== canvas) continue
      const far = shapes.every(({ box }) => Math.hypot(Math.max(box.x - (x - rect.left), 0, x - rect.left - (box.x + box.width)), Math.max(box.y - (y - rect.top), 0, y - rect.top - (box.y + box.height))) > 60)
      if (far) return { x, y }
    }
    return null
  })
  expect(at, 'a bare place of the stage for the pointer').not.toBeNull()
  await page.mouse.move(at!.x, at!.y, { steps: 4 })
}

/** How wide a shape is, in the drawing's own units. */
const widthOf = (page: Page, id: string): Promise<number> => page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].size.width as number, id)

/**
 * The place of the second or the third shape of a close row, in the drawing's own units: beside the row's first
 * shape, one step of the grid clear of it, on the grid, the second to its left and the third to its right. It is
 * where a shape dropped under a resting pointer comes to stand in the classic interface.
 */
async function besideFirst(page: Page, first: string, id: string, index: number): Promise<{ x: number; z: number }> {
  const [at, step] = [await nodePosition(page, first), await gridStep(page)]
  const reach = Math.ceil(((await widthOf(page, first)) + (await widthOf(page, id))) / 2 / step + 1) * step
  return { x: at.x + (index === 1 ? -reach : reach), z: at.z }
}

/** A shape dragged to a place of the drawing: the place is reckoned onto the page as the view stands now, and the shape is left unselected. */
async function draggedTo(page: Page, id: string, place: { x: number; z: number }): Promise<void> {
  await viewAtRest(page)
  await drag(page, await shapeOnPage(page, id), await onPage(page, place))
  await viewAtRest(page)
  const stands = await nodePosition(page, id)
  expect(Math.hypot(stands.x - place.x, stands.z - place.z), 'how far the shape stands from its place').toBe(0)
  await handsOff(page)
}

/**
 * A new diagram with these shapes, each picked by "/" and Return, seen in 3D by the key 3 where asked, the wheel
 * until the zoom reads 55 per cent or less, the pointer parked. Answers the stage at rest with nothing chosen.
 *
 * In the classic interface the shape is then in the hand, and a second Return drops it under the pointer, which
 * lies on the stage: the shapes stand close together. In the simple interface the one Return lands the shape
 * where the app finds room, with its name open; `closeRow` has the second and the third dragged from there to
 * their places beside the first, so that the row is the classic one.
 */
async function shapesDropped(page: Page, shell: 'classic' | 'simple', picks: readonly Pick[], in3d = false, inRow = false): Promise<Seen> {
  await openApp(page, 'mode=2d')
  if (shell === 'simple') {
    await page.locator(SWITCH).click()
    await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  }
  await listAfterSlash(page, 'New diagram')
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(0)
  const stage = await stageBox(page)
  await page.mouse.move(stage.x + stage.width * 0.45, stage.y + stage.height * 0.45, { steps: 4 })
  const typing = () => page.evaluate(() => window.__app.useUI.getState().editing !== null)
  for (const [index, [words, name]] of picks.entries()) {
    await listAfterSlash(page, words)
    await page.keyboard.press('Enter')
    await expect(page.locator('[role="option"]').first()).toBeHidden()
    if (shell === 'classic') {
      await stageKnowsOfPointer(page)
      await page.keyboard.press('Enter')
    }
    await expect.poll(() => nodeCount(page)).toBe(index + 1)
    // In the simple interface the name is open as the shape lands: it is waited for, so that it is ended before the next key.
    if (shell === 'simple') await expect.poll(typing).toBe(true)
    if (name !== null) {
      // Its name is in the editor as it lands: another is typed over it, or it is typed away.
      await expect.poll(typing).toBe(true)
      await page.keyboard.press('ControlOrMeta+a')
      if (name === '') await page.keyboard.press('Backspace')
      else await page.keyboard.type(name)
      await page.keyboard.press('Enter')
      await expect.poll(typing).toBe(false)
    }
    await handsOff(page)
    if (shell === 'simple' && inRow && index > 0) {
      const [first, ...rest] = await lastNodeIds(page, index + 1)
      await draggedTo(page, rest.at(-1)!, await besideFirst(page, first, rest.at(-1)!, index))
    }
  }
  if (in3d) {
    await page.keyboard.press('3')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('3d')
    await viewAtRest(page)
  }
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height * 0.75, { steps: 4 })
  const zoom = () => page.evaluate(() => window.__app.useUI.getState().zoomPercent)
  for (let turn = 0; turn < 60 && (await zoom()) > 55; turn++) {
    await page.mouse.wheel(0, 60)
    await viewAtRest(page)
  }
  expect(await zoom()).toBeLessThanOrEqual(55)
  await park(page)
  await watchStage(page)
  return atRest(page, 'none')
}

/** The readers' steps: three shapes in one row, close together, each readable name under its shape (`shapesDropped`). */
async function closeRow(page: Page, shell: 'classic' | 'simple', in3d = false): Promise<Seen> {
  const nothing = await shapesDropped(page, shell, SHAPES, in3d, true)
  // What that moment needs: the names are the readable ones (drawn small), each under its shape (in 3D over it where the next shape stands there), and the shapes stand close.
  expect(Object.keys(nothing.names).sort()).toEqual(['Agent', 'Person', 'Step in code'])
  for (const at of Object.values(nothing.names)) expect(at).toMatch(in3d ? /^(under|over)@/ : /^under@/)
  const gaps = await page.evaluate(() => {
    const shapes = (window.__app.bridge.root!.scene.getObjectByName('shape-names')!.userData.shapes as Array<{ box: { x: number; width: number } }>).map(({ box }) => box).sort((a, b) => a.x - b.x)
    return shapes.slice(1).map((box, index) => Math.round(box.x - (shapes[index].x + shapes[index].width)))
  })
  for (const gap of gaps) expect(gap, 'the shapes stand close together').toBeLessThan(24)
  return nothing
}

/** The key 9: the next choice of "Shapes show". Answers the stage at rest under it. */
async function nextChoice(page: Page): Promise<Seen> {
  const was = await page.evaluate(() => {
    const ui = window.__app.useUI.getState()
    return String(ui.lens[ui.factoryView])
  })
  await page.keyboard.press('9')
  const now = await page.waitForFunction((before) => {
    const ui = window.__app.useUI.getState()
    return String(ui.lens[ui.factoryView]) !== before ? String(ui.lens[ui.factoryView]) : null
  }, was)
  return atRest(page, (await now.jsonValue()) as string)
}

for (const shell of ['classic', 'simple'] as const) {
  for (const in3d of [false, true]) {
    test(`"Shapes show" changed round to Nothing again moves no name of three close shapes: the ${shell} UI, ${in3d ? 'in 3D' : 'flat'}`, async ({ page }) => {
      const nothing = await closeRow(page, shell, in3d)
      const numbers = await nextChoice(page)
      expect(numbers.lens).toBe('setup')
      await expect(page.getByTestId('legend')).toContainText('Shapes show: Numbers')
      // No name has moved; the numbers have come where they have room, and a line with none waits: none lies on a name.
      expect(numbers.names).toEqual(nothing.names)
      expect(numbers.drawn).toBeGreaterThan(0)
      expect(numbers.drawn + numbers.waiting.length).toBe(SHAPES.length)
      expect(await linesOnNames(page)).toEqual([])
      // And the stage rests: no name and no line comes or goes while it is left alone.
      expect(await changesIn(page, 3000)).toEqual([])
      // Every other choice, and Nothing again.
      for (let press = 0, now = numbers; now.lens !== 'none'; press++) {
        expect(press, 'the key 9 comes round to Nothing').toBeLessThan(16)
        now = await nextChoice(page)
        expect(now.names, `under "${now.lens}"`).toEqual(nothing.names)
      }
    })
  }
}

test('the five choices that need a run move no name either: the classic UI, flat, after P', async ({ page }) => {
  await closeRow(page, 'classic')
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(() => {
    const run = window.__app.factory.useRun.getState()
    return run.status === 'ready' && run.run !== null
  })
  if (await page.evaluate(() => window.__app.factory.useRun.getState().playing)) await page.keyboard.press(PLAY_KEY)
  await expect.poll(() => page.evaluate(() => window.__app.factory.useRun.getState().playing)).toBe(false)
  const nothing = await atRest(page, 'none')
  const met: string[] = []
  for (let now = await nextChoice(page); now.lens !== 'none'; now = await nextChoice(page)) {
    expect(met.length, 'the key 9 comes round to Nothing').toBeLessThan(16)
    met.push(now.lens)
    expect(now.names, `under "${now.lens}"`).toEqual(nothing.names)
    expect(await linesOnNames(page), `under "${now.lens}"`).toEqual([])
  }
  expect(met).toEqual(expect.arrayContaining(['setup', 'waiting', 'load', 'cost', 'time', 'outcomes']))
})

test('the pointer rested on a shape whose line hangs over it moves neither its name nor its line from over the shape; pressed, its line comes under its name: the simple UI, flat', async ({ page }) => {
  const nothing = await closeRow(page, 'simple')
  const numbers = await nextChoice(page)
  // All three lines are drawn: two under their names, and the one with no room there over its shape.
  expect(numbers.drawn).toBe(SHAPES.length)
  const over = await linesOver(page)
  expect(over).toHaveLength(1)
  await pointAt(page, over[0])
  const pointed = await atRest(page, 'setup')
  expect(pointed.names).toEqual(nothing.names)
  expect(pointed.drawn).toBe(SHAPES.length)
  expect(await linesOver(page)).toEqual(over)
  await park(page)
  const left = await atRest(page, 'setup')
  expect(left.names).toEqual(nothing.names)
  expect(await linesOver(page)).toEqual(over)
  // Selected, the shape wears its marker over it: the line comes under the shape's name, and goes back over the shape when the selection is dropped. No name moves.
  await pressShape(page, over[0])
  expect((await atRest(page, 'setup')).names).toEqual(nothing.names)
  expect(await linesOver(page)).toEqual([])
  await handsOff(page)
  expect((await atRest(page, 'setup')).names).toEqual(nothing.names)
  expect(await linesOver(page)).toEqual(over)
})

test('the pointer rested on a shape whose line waits brings its numbers at once, and no name moves: the reference, flat', async ({ page }) => {
  await openApp(page, 'sample=agent-platform-2027&mode=2d')
  await viewAtRest(page)
  await park(page)
  await watchStage(page)
  await atRest(page, 'none')
  const numbers = await nextChoice(page)
  // A shape whose name stands under it and whose line has no room, under its name or over the shape.
  const waits = numbers.waiting.find((label) => numbers.names[label]?.startsWith('under@'))
  expect(waits, 'a line that waits on the crowded stage').toBeDefined()
  await pointAt(page, waits!)
  // Its numbers come under its name, over whatever stands there; no name gives way to them (with nothing chosen the line that comes for the hand still takes its neighbours' names).
  const pointed = await atRest(page, 'setup', { drawnWith: waits! })
  expect(pointed.names).toEqual(numbers.names)
  await park(page)
  const left = await atRest(page, 'setup', { waitsWith: waits! })
  expect(left.names).toEqual(numbers.names)
  expect(left.waiting).toEqual(numbers.waiting)
})

/** The row as the pointer crosses it, from the left. */
const ROW = ['Person', 'Agent', 'Step in code'] as const

for (const shell of ['classic', 'simple'] as const) {
  for (const in3d of [false, true]) {
    test(`with Numbers chosen the pointer moves no name of three close shapes, at rest on each or on its way across the row: the ${shell} UI, ${in3d ? 'in 3D' : 'flat'}`, async ({ page }) => {
      const nothing = await closeRow(page, shell, in3d)
      const numbers = await nextChoice(page)
      expect(numbers.names).toEqual(nothing.names)
      const from = await stretchInHand(page)
      for (const label of ROW) {
        await pointAt(page, label)
        // Its numbers are read at once: the line of a shape in a person's hand never waits.
        const pointed = await atRest(page, 'setup', { drawnWith: label })
        expect(pointed.names, `the pointer on "${label}"`).toEqual(nothing.names)
        await park(page)
        expect((await atRest(page, 'setup')).waiting, `the pointer has left "${label}"`).toEqual(numbers.waiting)
      }
      await sweepRow(page, ROW)
      await park(page)
      await atRest(page, 'setup')
      // In every frame of it: no name was anywhere but under its shape, for a moment either.
      expect(await movedSince(page, from, nothing.names)).toEqual([])
    })
  }

  test(`a press on one shape while its neighbour is selected moves no name, nor does Tab, and at Nothing again every name stands where it stood: the ${shell} UI, flat`, async ({ page }) => {
    const nothing = await closeRow(page, shell)
    // A person leaves a shape selected and changes the choice.
    await pressShape(page, 'Person')
    const numbers = await nextChoice(page)
    expect(numbers.names).toEqual(nothing.names)
    const from = await stretchInHand(page)
    for (const label of ['Agent', 'Step in code', 'Person']) {
      await pressShape(page, label)
      expect((await atRest(page, 'setup')).names, `"${label}" pressed`).toEqual(nothing.names)
    }
    // Tab walks the selection on to the next shape, twice.
    for (let walk = 0; walk < 2; walk++) {
      await page.keyboard.press('Tab')
      expect((await atRest(page, 'setup')).names, 'after Tab').toEqual(nothing.names)
    }
    await handsOff(page)
    expect((await atRest(page, 'setup')).names, 'nothing selected').toEqual(nothing.names)
    expect(await movedSince(page, from, nothing.names)).toEqual([])
    for (let press = 0, now = numbers; now.lens !== 'none'; press++) {
      expect(press, 'the key 9 comes round to Nothing').toBeLessThan(16)
      now = await nextChoice(page)
      expect(now.names, `under "${now.lens}"`).toEqual(nothing.names)
    }
  })
}

test('a long name beside a nameless shape keeps its place at Numbers: the nameless shape\'s numbers hang over it: the simple UI, flat', async ({ page }) => {
  // A shape with no name beside one with a long name: the nameless shape's line would hang right under its picture, where the neighbour's name stands.
  const nothing = await shapesDropped(page, 'simple', [
    ['Person', ''],
    ['AI agent', 'Agent of the review'],
    ['Step in code', null],
  ])
  expect(nothing.names['Agent of the review']).toMatch(/^under@/)
  const numbers = await nextChoice(page)
  expect(numbers.names).toEqual(nothing.names)
  // The line of the shape that carries no name has no room under it, on the long name: it hangs over its shape.
  expect(await linesOver(page)).toContain('')
  expect(numbers.waiting).toEqual([])
  expect(await linesOnNames(page)).toEqual([])
  for (let press = 0, now = numbers; now.lens !== 'none'; press++) {
    expect(press, 'the key 9 comes round to Nothing').toBeLessThan(16)
    now = await nextChoice(page)
    expect(now.names, `under "${now.lens}"`).toEqual(nothing.names)
  }
})

test('with Numbers chosen a run moves no name that it does not move with nothing chosen, and leaves none elsewhere: "AI software factory", flat', async ({ page }) => {
  test.setTimeout(240_000)
  /** The example with its run at the start and the stepping card on the stage, and that run played to the end: where each name stands after it, and every way a name was seen elsewhere than before it while it played. */
  const played = async (numbers: boolean): Promise<{ after: Record<string, string>; moved: string[] }> => {
    await openApp(page, 'sample=ai-software-factory&mode=2d')
    await viewAtRest(page)
    await park(page)
    await runAtItsStartWithItsCard(page)
    await watchStage(page)
    const nothing = await atRest(page, 'none')
    const before = numbers ? await nextChoice(page) : nothing
    expect(before.names).toEqual(nothing.names)
    const from = await stretchInHand(page)
    await page.keyboard.press(PLAY_KEY)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true)
    await page.waitForFunction(
      () => {
        const run = window.__app.factory.useRun.getState()
        return run.status === 'ready' && run.run !== null && !run.playing
      },
      null,
      { timeout: 90_000 },
    )
    const after = await atRest(page, before.lens)
    return { after: after.names, moved: await movedSince(page, from, before.names) }
  }
  // A run moves names by itself: the work at a shape's door, the sign of what it waits for and the sign's words
  // take their places, and a name gives way to them. What it moves with nothing chosen is the measure: with
  // Numbers chosen no name does more, for a line of numbers or for words that a line of numbers has moved.
  const plain = await played(false)
  const numbers = await played(true)
  expect(numbers.after).toEqual(plain.after)
  for (const way of numbers.moved) expect(plain.moved, 'what a name does with Numbers chosen it does with nothing chosen').toContain(way)
})

test('Observe opens with a choice that reads a run and is about its lines: there the names and the lines are laid out as they always were: "AI software factory", flat', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d&view=observe')
  await page.waitForFunction(() => {
    const run = window.__app.factory.useRun.getState()
    return run.status === 'ready' && run.run !== null
  })
  await viewAtRest(page)
  await park(page)
  await watchStage(page)
  const time = await atRest(page, 'time')
  // The names say nothing to the lines here: none waits for a name, and none hangs over its shape.
  expect(time.waiting).toEqual([])
  expect(await linesOver(page)).toEqual([])
  // What the view shows as it opens at this size: the time of fourteen shapes of twenty-three, and twenty-two
  // readable names: "AWS Bedrock" gives way here, where its shape wears a line and a name on two lines is not
  // stacked over a line. (With the names first it showed the time of three. Until the row of the diagrams' tabs
  // made the stage 30 px lower, and the drawing smaller on it, it showed the time of seventeen.)
  expect(time.drawn).toBe(14)
  const named = await page.evaluate(() => {
    let whole = 0
    for (const plate of window.__app.bridge.root!.scene.getObjectByName('shape-names')?.children ?? []) if (plate.name.startsWith('name:') && plate.visible && plate.userData.shown >= 1) whole++
    return whole
  })
  expect(named).toBe(22)
})

for (const mode of ['2d', '3d'] as const) {
  test(`on the crowded reference no name stands elsewhere than with nothing chosen at any choice, and no line of numbers lies on a name or a shape: ${mode === '3d' ? 'in 3D' : 'flat'}`, async ({ page }) => {
    await openApp(page, `sample=agent-platform-2027&mode=${mode}`)
    await viewAtRest(page)
    await park(page)
    await watchStage(page)
    await atRest(page, 'none')
    // A stage at rest draws nothing, and the layers' tabs are looked for every half second of drawings: forty
    // drawings more, so that what the opening still owes the names (a tab that a name gives way to) has come.
    for (let drawing = 0; drawing < 40; drawing++) {
      await page.evaluate(() => window.__app.bridge.root!.invalidate())
      await twoFrames(page)
    }
    const nothing = await atRest(page, 'none')
    expect(Object.keys(nothing.names).length).toBeGreaterThan(25)
    // The person's own numbers are drawn with nothing chosen too: under Numbers they hang as they hang now.
    const own = await linesDrawn(page)
    let now = await nextChoice(page)
    expect(now.lens).toBe('setup')
    // Numbers prints a line for every shape and lights none: the names are those of nothing chosen, each where it stood, none more and none fewer.
    expect(now.names).toEqual(nothing.names)
    expect(now.drawn).toBeGreaterThan(own.length)
    expect(await linesDrawn(page)).toEqual(expect.arrayContaining(own))
    expect(await linesOnNames(page)).toEqual([])
    expect(await linesOnShapes(page, own)).toEqual([])
    for (let press = 0; now.lens !== 'none'; press++) {
      expect(press, 'the key 9 comes round to Nothing').toBeLessThan(16)
      now = await nextChoice(page)
      // No name that showed at first stands elsewhere. From "What runs by itself" on the legend lists more and
      // its panel stands taller: a name gives way to it, as to every card of the page, so the names are held
      // again at Nothing; a line lies on none of them at any choice.
      if (now.lens === 'by' || now.lens === 'memory') expect(now.names, `under "${now.lens}"`).toMatchObject(nothing.names)
      expect(await linesOnNames(page), `under "${now.lens}"`).toEqual([])
    }
    // And at Nothing again the stage is as it was.
    expect(now.names).toEqual(nothing.names)
  })
}

/** The names' group says that its next drawing keeps what this one laid out: a stage that opened anew has arrived. */
const openingOver = (page: Page) =>
  page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('shape-names')?.userData.fresh === false, null, { timeout: 15_000 })

/** Another view by its key, the view at rest there. */
async function toView(page: Page, view: 'build' | 'observe', chord: string): Promise<void> {
  await page.keyboard.press(chord)
  await page.waitForFunction((wanted) => window.__app.useUI.getState().factoryView === wanted, view)
  if (view !== 'build') {
    await page.waitForFunction(() => {
      const run = window.__app.factory.useRun.getState()
      return run.status === 'ready' && run.run !== null
    })
  }
  await viewAtRest(page)
}

/**
 * The names of the shapes at which work of a run rests. Once a run has been read (a visit to Observe reads one)
 * Build draws that run's first work where it starts: a ring round the shape and the work's tile at its north edge.
 * A name that stood over such a shape steps aside for them, as for anything drawn at its shape, and a line of
 * numbers may then hang where the name stood: that is the run on the stage, and no trace of the visit.
 */
const whereWorkRests = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    type Box = { x: number; y: number; width: number; height: number }
    const { bridge, useDoc } = window.__app
    const said = bridge.root!.scene.getObjectByName('shape-names')?.userData ?? {}
    const nodes = useDoc.getState().doc.nodes as Record<string, { label?: string }>
    const shapes = (said.shapes ?? []) as Array<{ id: string; box: Box }>
    const away = (box: Box, x: number, y: number): number => Math.hypot(Math.max(box.x - x, 0, x - box.x - box.width), Math.max(box.y - y, 0, y - box.y - box.height))
    const names = new Set<string>()
    for (const work of (said.piles ?? []) as Box[]) {
      const x = work.x + work.width / 2
      const y = work.y + work.height / 2
      const nearest = shapes.reduce<{ id: string; box: Box } | null>((best, shape) => (best === null || away(shape.box, x, y) < away(best.box, x, y) ? shape : best), null)
      if (nearest) names.add(nodes[nearest.id]?.label ?? nearest.id)
    }
    return [...names].sort()
  })

/** The names a stretch showed, without those of `shapes`. */
const leftOut = (names: Record<string, string>, shapes: readonly string[]): Record<string, string> => Object.fromEntries(Object.entries(names).filter(([name]) => !shapes.includes(name)))

// The legend's panel is taller once a run is read (Observe reads one) and lies over two names' places from "Who
// does the work" on. With the camera where it stood the stage goes back to the places it kept as the choice left
// Nothing; a visit to another view takes those with it, and the two names were not back at Nothing again
// ("Schedule" not shown, the group's name "Loaded on demand" above its group).
test('at Nothing again after Observe was visited with Numbers on every name stands where it stood as the drawing opened, but for a shape at which the run’s work now rests: "AI software factory", the classic UI, flat', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  await viewAtRest(page)
  await park(page)
  await watchStage(page)
  const opened = await atRest(page, 'none')
  expect(Object.keys(opened.names).length).toBeGreaterThan(35)
  expect((await nextChoice(page)).lens).toBe('setup')
  await toView(page, 'observe', 'Shift+Digit4')
  await toView(page, 'build', 'Shift+Digit1')
  await park(page)
  const again = await atRest(page, 'setup')
  const working = await whereWorkRests(page)
  const first = leftOut(opened.names, working)
  expect(leftOut(again.names, working), 'Build again, Numbers still on').toEqual(first)
  const pushed: string[] = []
  let now = await nextChoice(page)
  for (let press = 0; now.lens !== 'none'; press++) {
    expect(press, 'the key 9 comes round to Nothing').toBeLessThan(16)
    if (JSON.stringify(leftOut(now.names, working)) !== JSON.stringify(first)) pushed.push(now.lens)
    now = await nextChoice(page)
  }
  // The road is the one that left a trace: on the way the taller panel did take names from their places.
  expect(pushed.length, 'the choices under which the legend\'s taller panel holds a name\'s place').toBeGreaterThan(0)
  await openingOver(page)
  expect(leftOut((await atRest(page, 'none')).names, working), 'at Nothing again').toEqual(first)
})
