import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nodePosition, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { liftArrow, midway, onLine, stretchIn, ways } from './insideWays.ts'
import type { Box, LiftArrow } from './insideWays.ts'

/**
 * In a diagram inside a shape, a click on the link to a shape outside leaves that diagram and goes to the
 * shape in the diagram outside.
 *
 * Inside a shape, each connector that leads in or out stands at the edge as a rim arrow with a plate that names
 * the shape outside ("from Source control"). One press on the arrow, or on the underlined name on its plate,
 * leaves the diagram and stands at that shape, selected, with nothing written to the drawing; one "Go back"
 * (Ctrl+[, Cmd+[ on a Mac) returns inside. The plate's small ring keeps the list, whose first row goes too.
 * Here a person does it with a real pointer and real keys inside "CI pipeline" of the example "AI software
 * factory", in the flat view, in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The id of a shape of the open diagram, by the first line of its name. */
const idOf = (page: Page, name: string): Promise<string> =>
  page.evaluate((label) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label.split('\n')[0] === label)!.id, name)

/** Which diagram inside is open (null at the top one), and the names of the shapes that are selected. */
const stands = (page: Page): Promise<{ open: string | null; selected: string[] }> =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState()
    return { open: doc.openDiagramId ?? null, selected: window.__app.useUI.getState().selection.nodeIds.map((id: string) => doc.nodes[id]?.label.split('\n')[0] ?? id) }
  })

/**
 * The drawing as text, whichever diagram is open: every diagram by its id as it is now (the open one is the
 * document's top level, those under it lie in the trail), and how many steps Undo has.
 */
const written = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    interface Content {
      nodes: unknown
      edges: unknown
    }
    const part = (content: Content) => ({ nodes: content.nodes, edges: content.edges })
    const by: Record<string, unknown> = {}
    for (const [id, diagram] of Object.entries((doc.diagrams ?? {}) as Record<string, Content>)) by[id] = part(diagram)
    for (const frame of doc.trail ?? []) by[frame.diagramId ?? 'top'] = part(frame)
    by[doc.openDiagramId ?? 'top'] = part(doc)
    return JSON.stringify([past.length, Object.keys(by).sort().map((id) => [id, by[id]])])
  })

interface PlateOnPage {
  /** The middle of its words: the link. */
  words: { x: number; y: number }
  /** The middle of its ring's square: the list. */
  square: { x: number; y: number }
}

/** A plate begins with its ring's square and ends with a margin, in pixels: its words stand between the two. */
const PLATE_RING = 20
const PLATE_MARGIN = 7

/** How many frames in a row every plate has stood where it stood before the plates are said to be at rest. */
const PLATE_FRAMES_AT_REST = 30

/**
 * The plates at rest: the view at rest, then every plate of the rim in the same place for thirty frames in a row.
 * The stage's room stands each plate anew in every frame (clear of the bars and cards a plate gives way to), so a
 * place read while a bar is still on its way is where the plate stood, and the pointer then lands beside it.
 */
async function platesAtRest(page: Page): Promise<void> {
  await viewAtRest(page)
  await page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        const places = (): string => {
          const found: string[] = []
          window.__app.bridge.root!.scene.traverse((object: { name: string; visible: boolean; userData: { box?: unknown } }) => {
            if (object.name.startsWith('inside-rim-plate:') && object.visible) found.push(`${object.name} ${JSON.stringify(object.userData.box)}`)
          })
          return found.join('|')
        }
        let was = places()
        let stood = 0
        const look = () => {
          const now = places()
          stood = now === was ? stood + 1 : 0
          was = now
          if (stood >= frames) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    PLATE_FRAMES_AT_REST,
  )
}

/** Where a rim arrow's plate stands on the page, by its words, once the plates are at rest. */
async function plateOnPage(page: Page, words: string): Promise<PlateOnPage> {
  await platesAtRest(page)
  const box = await page.evaluate((said) => {
    const { bridge } = window.__app
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    let found: { x: number; y: number; width: number; height: number } | null = null
    bridge.root!.scene.traverse((object: { name: string; visible: boolean; userData: { words?: string; box?: unknown } }) => {
      if (object.name.startsWith('inside-rim-plate:') && object.visible && object.userData.words === said) found = object.userData.box as typeof found
    })
    const plate = found as { x: number; y: number; width: number; height: number } | null
    return plate && { x: rect.left + plate.x, y: rect.top + plate.y, width: plate.width, height: plate.height }
  }, words)
  if (!box) throw new Error(`No plate at the rim says “${words}”.`)
  const middle = box.y + box.height / 2
  return {
    words: { x: box.x + PLATE_RING + (box.width - PLATE_RING - PLATE_MARGIN) / 2, y: middle },
    square: { x: box.x + 11, y: middle },
  }
}

/** The words of a rim arrow's plate as a box of the page, once the plates are at rest: a press on them goes to the shape they name. */
async function wordsOnPage(page: Page, words: string): Promise<Box> {
  await platesAtRest(page)
  const way = (await ways(page)).find((one) => one.words === words)
  if (!way) throw new Error(`No plate at the rim says “${words}”.`)
  const { x, y, width, height } = way.name
  return { left: x + PLATE_RING, top: y, right: x + width - PLATE_MARGIN, bottom: y + height }
}

/** The arrow that lifts the selected shape, once the plates are at rest. */
async function liftArrowAtRest(page: Page): Promise<LiftArrow> {
  await platesAtRest(page)
  const arrow = await liftArrow(page)
  if (!arrow) throw new Error('No arrow that lifts a shape is drawn.')
  return arrow
}

/** One press of the pointer where it stands, with no travel. */
async function pressAt(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.up()
}

/** The keyboard is in a list that is open: the arrow walks its rows until it stands on the one that begins with `name`. */
async function walkTo(page: Page, list: Locator, name: string): Promise<void> {
  // The list's body is fetched when it is first opened: it is waited for before its rows are read.
  await expect(list).toBeVisible()
  const onRow = list.locator('[role="menuitem"][data-active]')
  for (let press = 0; press < 4 && !(await onRow.allTextContents()).some((row) => row.startsWith(name)); press++) await page.keyboard.press('ArrowDown')
  await expect(onRow).toHaveText(new RegExp(`^${name}`))
}

/** The example with the diagram inside one of its shapes open, nothing selected, the view at rest. */
async function insideOf(page: Page, shape: string, mode: '2d' | '3d'): Promise<void> {
  expect(await openApp(page, `sample=ai-software-factory&mode=${mode}`)).toEqual([])
  const outside = await idOf(page, shape)
  await page.evaluate((id) => window.__app.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), outside)
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => !!window.__app.useDoc.getState().doc.openDiagramId)
  await viewAtRest(page)
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await viewAtRest(page)
}

/** The same inside "CI pipeline", flat unless said otherwise. */
const insideCi = (page: Page, mode: '2d' | '3d' = '2d'): Promise<void> => insideOf(page, 'CI pipeline', mode)

/** The person stands at a shape of the top diagram, selected alone. */
async function standsOutsideAt(page: Page, name: string): Promise<void> {
  await expect.poll(() => stands(page)).toEqual({ open: null, selected: [name] })
  await viewAtRest(page)
}

/** One "Go back": the inside is open again (that of “CI pipeline” unless another is named) and one shape of it is selected alone. */
async function goesBackInsideTo(page: Page, name: string, diagram = 'g_inside_ci'): Promise<void> {
  await page.keyboard.press('ControlOrMeta+BracketLeft')
  await expect.poll(() => stands(page)).toEqual({ open: diagram, selected: [name] })
  await viewAtRest(page)
}

/** A shape of the open diagram is selected as a program selects it, by the first line of its name. */
async function select(page: Page, name: string): Promise<void> {
  const id = await idOf(page, name)
  await page.evaluate((nodeId) => window.__app.useUI.getState().select({ nodeIds: [nodeId], edgeIds: [] }), id)
}

/** A connector that reaches a shape of an inside from outside, as a person meets it in that inside's opening 3D view. */
interface Link {
  /** The shape whose inside it is, and that diagram's id. */
  inside: string
  diagram: string
  /** What the connector's plate says, and the shape outside that it names. */
  words: string
  outside: string
  /** The shape of the inside that “Go back” selects once the plate's name was pressed. */
  shape: string
  /** A place of the stage from which a pull of the right button turns the view. */
  pullFrom: { x: number; y: number }
}

const FROM_SOURCE_CONTROL: Link = { inside: 'CI pipeline', diagram: 'g_inside_ci', words: 'from Source control', outside: 'Source control', shape: 'PR event', pullFrom: { x: 700, y: 500 } }

/**
 * The app sends “Trigger” several connectors, so in 3D their names stay at the rim beside it: where the arrow
 * that lifts “Trigger” rises once “Go back” has selected it.
 */
const FROM_FAILED_CI: Link = { inside: 'Coding agent', diagram: 'g_inside_agent', words: 'from CI pipeline · failed', outside: 'CI pipeline', shape: 'Trigger', pullFrom: { x: 200, y: 560 } }

/** Where the camera stands and what it looks at, as numbers. */
const poseOf = (page: Page): Promise<number[]> =>
  page.evaluate(() => {
    const pose = window.__app.bridge.camera!.getPose()
    return [...pose.position, ...pose.target, pose.zoom]
  })

test('a press on the name on a plate leaves the diagram for that shape, nothing is written, and one “Go back” returns inside', { tag: '@smoke' }, async ({ page }) => {
  await insideCi(page)
  const before = await written(page)
  await pressAt(page, (await plateOnPage(page, 'from Source control')).words)
  // The way back is said once, with the chord the command has. The message goes by itself after three seconds, so
  // it is read first: the view may take longer than that to come to rest.
  await expect(page.getByText(/^At Source control\. Go back returns inside \(.+\)\.$/)).toBeVisible()
  await standsOutsideAt(page, 'Source control')
  expect(await written(page)).toBe(before)
  await expect(page.getByTestId('inside-left-status')).toHaveText('Left “Inside CI”. At Source control, in “AI software factory”. Go back returns.')

  // Back inside, at the shape the app sends that work to; forward goes out again.
  await goesBackInsideTo(page, 'PR event')
  expect(await written(page)).toBe(before)
  await page.keyboard.press('ControlOrMeta+BracketRight')
  await standsOutsideAt(page, 'Source control')
})

test('with a shape of the inside in hand, “Go back” returns to that shape', async ({ page }) => {
  await insideCi(page)
  await pressAt(page, await shapeOnPage(page, await idOf(page, 'Build')))
  await expect.poll(() => stands(page)).toEqual({ open: 'g_inside_ci', selected: ['Build'] })
  await pressAt(page, (await plateOnPage(page, 'from Source control')).words)
  await standsOutsideAt(page, 'Source control')
  await goesBackInsideTo(page, 'Build')
})

test('the ring’s square of a plate keeps the list: its first row is “Go to” the shape outside, Enter on it goes, Esc leaves the person inside', async ({ page }) => {
  await insideCi(page)
  await pressAt(page, (await plateOnPage(page, 'from Source control')).square)
  const list = page.getByRole('menu', { name: 'from Source control' })
  await expect(list.getByRole('menuitem').first()).toHaveText('Go to Source control')
  await expect(list.getByRole('menuitemcheckbox', { name: 'Where the app chooses' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  expect(await stands(page)).toEqual({ open: 'g_inside_ci', selected: [] })

  await pressAt(page, (await plateOnPage(page, 'from Source control')).square)
  await walkTo(page, list, 'Go to Source control')
  await page.keyboard.press('Enter')
  await standsOutsideAt(page, 'Source control')
})

test('a drag of the name onto a shape still says where the connector goes in: one Undo step, and nobody leaves', async ({ page }) => {
  await insideCi(page)
  const steps = () => page.evaluate(() => window.__app.useDoc.getState().past.length)
  const before = await steps()
  const from = (await plateOnPage(page, 'from Source control')).words
  const to = await shapeOnPage(page, await idOf(page, 'Lint'))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let step = 1; step <= 4; step++) await page.mouse.move(from.x + ((to.x - from.x) * step) / 4, from.y + ((to.y - from.y) * step) / 4)
  await page.mouse.up()
  const said = () =>
    page.evaluate(() => {
      const { doc } = window.__app.useDoc.getState()
      const above = doc.trail![doc.trail!.length - 1]
      const into = (Object.values(above.edges) as Array<{ target: { nodeId: string; inside?: string } }>).find((edge) => edge.target.nodeId === above.viaNodeId)
      return doc.nodes[into?.target.inside ?? '']?.label ?? null
    })
  await expect.poll(said).toBe('Lint')
  expect(await steps()).toBe(before + 1)
  expect((await stands(page)).open).toBe('g_inside_ci')
})

test('a press on the arrow itself, three pixels off its line, goes as the name does; pointing says so', async ({ page }) => {
  await insideCi(page)
  await platesAtRest(page)
  // The arrow is the connector itself, drawn fading at "PR event": taken twenty pixels along it from that shape.
  const arrow = (await ways(page)).find((way) => way.words === 'from Source control')!.arrow!
  const onArrow = onLine(arrow.fromShape, 20, 3)
  await page.mouse.move(onArrow.x, onArrow.y)
  const canvas = page.locator('canvas').first()
  await expect(canvas).toHaveAttribute('title', 'Go to Source control, outside this diagram. The app chooses. Drag the arrow onto a shape, or along its edge, to put it there.')
  // The hand: the arrow is taken hold of to carry its end, and pressed it is the link.
  await expect(canvas).toHaveCSS('cursor', 'grab')
  await pressAt(page, onArrow)
  await standsOutsideAt(page, 'Source control')
  await goesBackInsideTo(page, 'PR event')
})

for (const gap of [150, 300]) {
  test(`a double press on the name, ${gap} ms apart: the second press reaches nothing, and ONE “Go back” returns inside`, async ({ page }) => {
    await insideCi(page)
    const before = await written(page)
    const { words } = await plateOnPage(page, 'from Source control')
    await page.mouse.move(words.x, words.y)
    // The second press is SENT `gap` ms after the first, whatever the page is busy with: a press that is
    // awaited comes back only when the page has heard it, and the swap of diagrams holds the page meanwhile.
    const first = page.mouse.down().then(() => page.mouse.up())
    const second = new Promise((resolve) => setTimeout(resolve, gap)).then(() => page.mouse.down()).then(() => page.mouse.up())
    await Promise.all([first, second])
    await standsOutsideAt(page, 'Source control')
    // Past the time of a double click: what a second press would have cleared or changed has happened by now.
    await page.waitForTimeout(600)
    expect(await stands(page)).toEqual({ open: null, selected: ['Source control'] })
    expect(await written(page)).toBe(before)
    await goesBackInsideTo(page, 'PR event')
  })
}

test('a selection nobody visited (Undo left it) is still where “Go back” returns to', async ({ page }) => {
  await insideCi(page)
  const tests = await idOf(page, 'Unit tests')
  // An edit and its Undo, during which the shape is selected: a step of history is no visit.
  await page.evaluate((id) => {
    const { useDoc, useUI } = window.__app
    useDoc.getState().updateNode(id, { label: 'Unit tests, renamed' })
    const stop = useDoc.subscribe(() => useUI.getState().select({ nodeIds: [id], edgeIds: [] }))
    useDoc.getState().undo()
    stop()
  }, tests)
  await expect.poll(() => stands(page)).toEqual({ open: 'g_inside_ci', selected: ['Unit tests'] })
  await viewAtRest(page)
  await pressAt(page, (await plateOnPage(page, 'from Source control')).words)
  await standsOutsideAt(page, 'Source control')
  await goesBackInsideTo(page, 'Unit tests')
})

test('by keys: the command lists the shapes outside where there are several, Enter goes; with one shape of the inside selected and one way it goes at once', async ({ page }) => {
  await insideCi(page)
  const title = await page.evaluate(() => window.__app.allCommands().find((command: { id: string }) => command.id === 'diagram.goOutside')!.title as string)
  // The list of commands, the command by the words a person would type.
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('go outside')
  await expect(page.getByRole('option', { name: title }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  const list = page.getByRole('menu', { name: 'Go to a shape outside · 3' })
  await expect(list.getByRole('menuitem')).toHaveText([/^Source control\s*from$/, /^Coding agent\s*to$/, /^Unit tests\s*to$/])
  // The list stands on its first row: Enter again goes, with no other key.
  await page.keyboard.press('Enter')
  await standsOutsideAt(page, 'Source control')
  await goesBackInsideTo(page, 'PR event')

  // Another row of the list, by the arrow keys.
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('go outside')
  await expect(page.getByRole('option', { name: title }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await walkTo(page, list, 'Coding agent')
  await page.keyboard.press('Enter')
  await standsOutsideAt(page, 'Coding agent')
  // "to Coding agent · failed" is the app's to tie: work that fails ends at "Failed build".
  await goesBackInsideTo(page, 'Failed build')

  // One shape selected that one way leads from: no list, the going.
  await page.evaluate(() => window.__app.runCommand('diagram.goOutside'))
  await standsOutsideAt(page, 'Coding agent')
  await goesBackInsideTo(page, 'Failed build')
})

for (const mode of ['2d', '3d'] as const) {
  test(`Option+Cmd+Enter with one shape of the inside selected leaves by its one way, and “Go back” lands in the view that was left (${mode})`, async ({ page }) => {
    await insideCi(page, mode)
    const fitted = await poseOf(page)
    // A view of the person's own: the wheel, over "PR event".
    const at = await shapeOnPage(page, await idOf(page, 'PR event'))
    await page.mouse.move(at.x, at.y)
    await page.mouse.wheel(0, -360)
    await viewAtRest(page)
    await select(page, 'PR event')
    await viewAtRest(page)
    const left = await poseOf(page)
    expect(left).not.toEqual(fitted)

    // One press out, one press back: inside again, in the view that was left and not with everything in frame.
    await page.keyboard.press('Alt+ControlOrMeta+Enter')
    await standsOutsideAt(page, 'Source control')
    await goesBackInsideTo(page, 'PR event')
    const back = await poseOf(page)
    for (const [index, value] of left.entries()) expect(back[index], `the pose's number ${index}`).toBeCloseTo(value, 2)

    // Opened from outside by its own chord, the diagram has everything in frame, as always.
    await page.keyboard.press('Shift+ControlOrMeta+Enter')
    await standsOutsideAt(page, 'CI pipeline')
    await page.keyboard.press('ControlOrMeta+Enter')
    await page.waitForFunction(() => !!window.__app.useDoc.getState().doc.openDiagramId)
    await viewAtRest(page)
    const opened = await poseOf(page)
    for (const [index, value] of fitted.entries()) expect(opened[index], `the pose's number ${index}`).toBeCloseTo(value, 2)
  })
}

test('through a lens, a view nobody moved: after “Go back” the zoom reads what it read, and the eye stands where it stood', async ({ page }) => {
  await insideCi(page, '3d')
  const readOut = (): Promise<number> => page.evaluate(() => window.__app.bridge.camera!.getZoomPercent())
  const [fitted, read] = [await poseOf(page), await readOut()]
  await select(page, 'PR event')
  await viewAtRest(page)

  await page.keyboard.press('Alt+ControlOrMeta+Enter')
  await standsOutsideAt(page, 'Source control')
  await goesBackInsideTo(page, 'PR event')
  await viewAtRest(page)
  expect(await readOut()).toBeCloseTo(read, 2)
  const back = await poseOf(page)
  // The eye and the zoom: the point the camera turns about slides along the line of sight by the rig's own rule.
  for (const index of [0, 1, 2, 6]) expect(back[index], `the pose's number ${index}`).toBeCloseTo(fitted[index], 2)
})

test('the menu: View, Diagram inside has the row with its chord, and it goes; at the top diagram it is greyed and says why', { tag: '@smoke' }, async ({ page }) => {
  await insideCi(page)
  await select(page, 'PR event')
  const command = await page.evaluate(() => {
    const found = window.__app.allCommands().find((one: { id: string }) => one.id === 'diagram.goOutside')!
    return { title: found.title as string }
  })
  const row = page.getByRole('menuitem', { name: new RegExp(`^${command.title}`) })
  const openSubmenu = async () => {
    await page.locator('button[aria-haspopup="menu"]', { hasText: /^View$/ }).click()
    await page.getByRole('menuitem', { name: /^Diagram inside/ }).hover()
    await expect(row).toBeVisible()
  }
  await openSubmenu()
  // The chord is shown on the row: the Enter key with its two modifiers.
  await expect(row.locator('.k-kbd__key').last()).toHaveText(/^(⏎|Enter)$/)
  await expect(row).not.toHaveAttribute('aria-disabled', 'true')
  await row.click()
  await standsOutsideAt(page, 'Source control')

  // At the top diagram the row is there, greyed for the reason the row above it is: the menu prints one reason
  // once, under the first of the rows greyed for it, and this row stands directly under that one.
  await openSubmenu()
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  const rows = await page.getByRole('menu').last().getByRole('menuitem').allInnerTexts()
  const above = rows.findIndex((words) => words.startsWith('Back to the diagram above'))
  expect(rows[above].split('\n')[1]).toMatch(/\S/)
  expect(rows[above + 1].startsWith(command.title)).toBe(true)
})

test('in 3D, further off by four turns of the wheel: the words on a plate go a second time, though the shaft of the arrow that lifts the shape “Go back” selected stands on them; that arrow still lifts by the part the plate leaves free', async ({ page }) => {
  const { inside, diagram, words, outside, shape } = FROM_FAILED_CI
  await insideOf(page, inside, '3d')
  // Further off, the corner of the shape and the plate beside it draw together: after four turns with the pointer
  // beside the shape, the arrow's shaft stands 12 px inside the plate's last word (one turn leaves it on the plate's margin).
  await page.mouse.move(300, 220)
  for (let turn = 0; turn < 4; turn++) {
    await page.mouse.wheel(0, 120)
    await viewAtRest(page)
  }
  await pressAt(page, (await plateOnPage(page, words)).words)
  await standsOutsideAt(page, outside)

  // Back in the view that was left, at the shape the app sends that work to: the shaft of its lift arrow stands on the plate's words.
  await goesBackInsideTo(page, shape, diagram)
  const cursorAt = async (at: { x: number; y: number }): Promise<string> => {
    await page.mouse.move(at.x, at.y)
    return page.evaluate(() => getComputedStyle(window.__app.bridge.root!.gl.domElement).cursor)
  }
  const arrow = await liftArrowAtRest(page)
  const shaftOnWords = stretchIn(arrow.foot, arrow.neck, await wordsOnPage(page, words))
  expect(shaftOnWords, `the shaft of the arrow that lifts “${shape}” stands on no word of the plate`).not.toBeNull()
  const onBoth = midway(...shaftOnWords!)
  expect(await cursorAt(onBoth)).toBe('pointer')
  await pressAt(page, onBoth)
  await standsOutsideAt(page, outside)

  // The arrow is still there to lift by: taken hold of where the plate leaves it free, looked for from its tip down.
  await goesBackInsideTo(page, shape, diagram)
  const { tip, foot } = await liftArrowAtRest(page)
  let free: { x: number; y: number } | null = null
  for (let far = 4; far < Math.hypot(tip.x - foot.x, tip.y - foot.y) && !free; far += 4) {
    const at = onLine([tip, foot], far)
    if ((await cursorAt(at)) === 'ns-resize') free = at
  }
  expect(free, 'no part of the lift arrow is free of the plate').not.toBeNull()
  const liftOf = async (): Promise<number> => {
    const id = await idOf(page, shape)
    return page.evaluate((nodeId) => (window.__app.useDoc.getState().doc.nodes[nodeId] as { lift: number }).lift, id)
  }
  const before = await liftOf()
  await page.mouse.move(free!.x, free!.y)
  await page.mouse.down()
  await page.mouse.move(free!.x, free!.y - 20, { steps: 2 })
  await page.mouse.move(free!.x, free!.y - 40, { steps: 2 })
  await page.mouse.up()
  expect(await liftOf()).toBeGreaterThan(before)
  expect((await stands(page)).open).toBe(diagram)
})

/** The windows these cases run in: the usual one and two of a laptop, flat; the usual one in 3D. */
const WINDOWS = [
  { mode: '2d', width: 1280, height: 720 },
  { mode: '2d', width: 1440, height: 820 },
  { mode: '2d', width: 1512, height: 860 },
  { mode: '3d', width: 1280, height: 720 },
] as const

for (const { mode, width, height } of WINDOWS) {
  for (const road of ['after “Go back”', 'selected by a plain click'] as const) {
    test(`${mode === '2d' ? 'flat' : 'in 3D'} at ${width} x ${height}, with the marker a person has, “Failed build” ${road}: the bar over it lies on no link, so the name beside it goes and the drawing gains no step of Undo`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      // The marker over a selection lifts the bar by its own height: only with it is the bar's usual place on this plate.
      await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
      await insideCi(page, mode)
      const link = 'to Coding agent · failed'
      if (road === 'after “Go back”') {
        await pressAt(page, (await plateOnPage(page, link)).words)
        await standsOutsideAt(page, 'Coding agent')
        await goesBackInsideTo(page, 'Failed build')
      } else {
        await pressAt(page, await shapeOnPage(page, await idOf(page, 'Failed build')))
        await expect.poll(() => stands(page)).toEqual({ open: 'g_inside_ci', selected: ['Failed build'] })
      }
      await expect(page.getByTestId('selection-toolbar')).toHaveAttribute('data-placed', 'true')
      await viewAtRest(page)
      const steps = (): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length)
      const before = await steps()
      const plate = await plateOnPage(page, link)
      for (const at of [plate.words, plate.square]) expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, at)).toBe('CANVAS')
      await pressAt(page, plate.words)
      await standsOutsideAt(page, 'Coding agent')
      expect(await steps()).toBe(before)
    })
  }
}

/** Every 4 px of a plate's three rows: what of the page lies on the first such place (a plate whole under a bar, or with a button on its middle, is found), or null where the plate stands on the stage itself. */
const underThePage = (page: Page, plate: { left: number; top: number; right: number; bottom: number }): Promise<string | null> =>
  page.evaluate(({ left, top, right, bottom }) => {
    for (let x = left + 1; x < right; x += 4) {
      for (const y of [top + 1, (top + bottom) / 2, bottom - 1]) {
        const there = document.elementFromPoint(x, y)
        if (there?.tagName !== 'CANVAS') return `${Math.round(x)},${Math.round(y)}: ${there?.getAttribute('aria-label') ?? there?.textContent ?? there?.tagName}`
      }
    }
    return null
  }, plate)

/** The plates of the rim that are drawn, as boxes of the page, once they are at rest. */
async function platesOnPage(page: Page): Promise<Array<{ words: string; left: number; top: number; right: number; bottom: number }>> {
  await platesAtRest(page)
  return page.evaluate(() => {
    const { bridge } = window.__app
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const found: Array<{ words: string; left: number; top: number; right: number; bottom: number }> = []
    bridge.root!.scene.traverse((object: { name: string; visible: boolean; userData: { words?: string; box?: { x: number; y: number; width: number; height: number } } }) => {
      const box = object.userData.box
      if (object.name.startsWith('inside-rim-plate:') && object.visible && box) found.push({ words: object.userData.words ?? '', left: rect.left + box.x, top: rect.top + box.y, right: rect.left + box.x + box.width, bottom: rect.top + box.y + box.height })
    })
    return found
  })
}

/** The view turned with the right button, from the middle of the stage, and at rest again. */
async function turnView(page: Page, dx: number, dy: number): Promise<void> {
  const stage = (await page.locator('canvas').first().boundingBox())!
  const from = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 })
  await page.mouse.up({ button: 'right' })
  await viewAtRest(page)
}

// The last three: the name would stand under the view buttons' row (300,40; -300,50) and under the layer's eye (0,-70).
for (const [dx, dy] of [[160, 0], [-200, 0], [0, 70], [300, 40], [-300, 50], [0, -70]] as const) {
  test(`in 3D, the view turned by ${dx},${dy} px with the right button: every plate of the rim stands on the stage itself, under nothing of the page, and its name goes`, async ({ page }) => {
    await insideCi(page, '3d')
    await turnView(page, dx, dy)
    const plates = await platesOnPage(page)
    expect(plates.length).toBeGreaterThan(0)
    for (const plate of plates) {
      expect(await underThePage(page, plate), plate.words).toBeNull()
    }
    await pressAt(page, (await plateOnPage(page, 'from Source control')).words)
    await standsOutsideAt(page, 'Source control')
  })
}

for (const [dx, dy] of [[160, 0], [250, 60]] as const) {
  test(`in 3D, the view turned by ${dx},${dy} px: after “Go back” into the diagram a press one second on, where a link stood, goes, and two seconds on the view is the view that was left, to the digit`, async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
    await insideCi(page, '3d')
    await turnView(page, dx, dy)
    const left = await poseOf(page)
    const link = (await plateOnPage(page, 'from Source control')).words
    await pressAt(page, link)
    await standsOutsideAt(page, 'Source control')

    // The hand goes for the link where it stood in the view left: the lighting of “PR event” moves nothing under it.
    await page.keyboard.press('ControlOrMeta+BracketLeft')
    await page.waitForTimeout(1000)
    await expect.poll(() => stands(page)).toEqual({ open: 'g_inside_ci', selected: ['PR event'] })
    await pressAt(page, link)
    await standsOutsideAt(page, 'Source control')

    await page.keyboard.press('ControlOrMeta+BracketLeft')
    await page.waitForTimeout(2000)
    expect(await stands(page)).toEqual({ open: 'g_inside_ci', selected: ['PR event'] })
    const back = await poseOf(page)
    // To the sixth decimal: the last digits of a double are the arithmetic's own, not the view's.
    for (const [index, value] of left.entries()) expect(back[index], `the pose's number ${index}`).toBeCloseTo(value, 6)
  })
}

for (const how of ['five notches of the wheel over “Integration”', 'six presses on “Zoom in”'] as const) {
  test(`in 3D, nearer by ${how}: every plate of the rim stands under nothing of the page, the camera’s bar least of all, and the name “to Unit tests” goes`, async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
    await insideCi(page, '3d')
    if (how.startsWith('five')) {
      const at = await shapeOnPage(page, await idOf(page, 'Integration'))
      await page.mouse.move(at.x, at.y - 30)
      for (let notch = 0; notch < 5; notch++) {
        await page.mouse.wheel(0, -120)
        await viewAtRest(page)
      }
    } else {
      const nearer = page.getByRole('button', { name: /^Zoom in/ }).first()
      for (let press = 0; press < 6; press++) {
        await nearer.click()
        await viewAtRest(page)
      }
    }
    await page.mouse.move(300, 420)
    await viewAtRest(page)
    const plates = await platesOnPage(page)
    expect(plates.map((plate) => plate.words)).toContain('to Unit tests')
    for (const plate of plates) expect(await underThePage(page, plate), plate.words).toBeNull()
    await pressAt(page, (await plateOnPage(page, 'to Unit tests')).words)
    await standsOutsideAt(page, 'Unit tests')
  })
}

test('in 3D, a low view (the right button pulled 70 px): no plate stands under the eye of a sheet, a press on the first word of “from Source control” goes and hides no layer', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await insideCi(page, '3d')
  const { width, height } = page.viewportSize()!
  const from = { x: Math.round(width * 0.55), y: Math.round(height * 0.69) }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(from.x, from.y - 70, { steps: 8 })
  await page.mouse.up({ button: 'right' })
  await page.mouse.move(from.x, height - 110)
  await viewAtRest(page)
  const plates = await platesOnPage(page)
  for (const plate of plates) expect(await underThePage(page, plate), plate.words).toBeNull()
  const link = plates.find((plate) => plate.words === 'from Source control')!
  // Its first word, where the eye of the sheet "Checks" stood (31 to 51 px from the plate's left end).
  await pressAt(page, { x: link.left + 40, y: (link.top + link.bottom) / 2 })
  await standsOutsideAt(page, 'Source control')
  expect(await page.evaluate(() => window.__app.useDoc.getState().past.length)).toBe(0)
})

test('in 3D with the marker a person has, seven shapes of the inside selected in turn by a plain click: the bar over the selection lies on no link and not on the selection’s own pin', async ({ page }) => {
  test.slow()
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await insideCi(page, '3d')
  type Sides = { left: number; top: number; right: number; bottom: number }
  const meet = (a: Sides, b: Sides): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  for (const name of ['PR event', 'Lint', 'Unit tests', 'Integration', 'Security scan', 'All green?', 'Failed build']) {
    await page.evaluate(() => window.__app.useUI.getState().clearSelection())
    await viewAtRest(page)
    await pressAt(page, await shapeOnPage(page, await idOf(page, name)))
    await expect.poll(() => stands(page)).toEqual({ open: 'g_inside_ci', selected: [name] })
    await expect(page.getByTestId('selection-toolbar')).toHaveAttribute('data-placed', 'true')
    await viewAtRest(page)
    const { bar, pin } = await page.evaluate(() => {
      const { bridge } = window.__app
      const stage = bridge.root!.gl.domElement.getBoundingClientRect()
      const at = document.querySelector('[data-testid="selection-toolbar"]')!.getBoundingClientRect()
      const box = bridge.root!.scene.getObjectByName('here-marker')?.userData.box as { x: number; y: number; width: number; height: number } | undefined
      return {
        bar: { left: at.left, top: at.top, right: at.right, bottom: at.bottom },
        pin: box ? { left: stage.left + box.x, top: stage.top + box.y, right: stage.left + box.x + box.width, bottom: stage.top + box.y + box.height } : null,
      }
    })
    expect(pin, `the pin over ${name}`).not.toBeNull()
    expect(meet(bar, pin!), `the bar on the pin of ${name}`).toBe(false)
    expect((await platesOnPage(page)).filter((plate) => meet(bar, plate)).map((plate) => plate.words), `links under the bar of ${name}`).toEqual([])
  }
})

/** The bar over the selection and the selection's pin: how often each changed its place in sixty looks over two seconds. */
const movesOfBarAndPin = (page: Page): Promise<{ bar: number; pin: number }> =>
  page.evaluate(
    () =>
      new Promise<{ bar: number; pin: number }>((resolve) => {
        const places = (): { bar: string; pin: string } => {
          const at = document.querySelector('[data-testid="selection-toolbar"]')!.getBoundingClientRect()
          const box = window.__app.bridge.root!.scene.getObjectByName('here-marker')?.userData.box as { x: number; y: number } | undefined
          return { bar: `${at.left},${at.top}`, pin: box ? `${box.x},${box.y}` : 'none' }
        }
        const moves = { bar: 0, pin: 0 }
        let was = places()
        let looks = 0
        const timer = window.setInterval(() => {
          const now = places()
          if (now.bar !== was.bar) moves.bar += 1
          if (now.pin !== was.pin) moves.pin += 1
          was = now
          looks += 1
          if (looks < 60) return
          window.clearInterval(timer)
          resolve(moves)
        }, 33)
      }),
  )

/** The middle of a shape's top face on the page, as high as its layer stands: where a person presses the shape in 3D. */
const topOnPage = (page: Page, id: string): Promise<{ x: number; y: number }> =>
  page.evaluate((nodeId) => {
    const { useDoc, bridge } = window.__app
    const node = useDoc.getState().doc.nodes[nodeId] as { size: { height: number } }
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const drawn = bridge.root!.scene.getObjectByName(`node:${nodeId}`)!
    drawn.updateWorldMatrix(true, false)
    const [x, y, z] = drawn.matrixWorld.elements.slice(12, 15)
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(x, y + node.size.height, z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, id)

/**
 * The pointer is taken off the stage, to the status line. From one second on the bar over the one selected shape
 * and its pin stand still, and a press on the bar's "Bold" is taken: the shape is written anew and stays selected.
 * Undo takes the press back.
 */
async function barAtRestTakesBold(page: Page, name: string): Promise<void> {
  await page.mouse.move(640, 712)
  await expect(page.getByTestId('selection-toolbar')).toHaveAttribute('data-placed', 'true')
  await page.waitForTimeout(1000)
  expect(await movesOfBarAndPin(page), `the moves of the bar and of the pin of ${name}`).toEqual({ bar: 0, pin: 0 })
  const id = await idOf(page, name)
  const asWritten = (): Promise<string> => page.evaluate((nodeId) => JSON.stringify(window.__app.useDoc.getState().doc.nodes[nodeId]), id)
  const before = await asWritten()
  const bold = (await page.getByTestId('selection-toolbar').locator('button[aria-label^="Bold"]').boundingBox())!
  await pressAt(page, { x: bold.x + bold.width / 2, y: bold.y + bold.height / 2 })
  await expect.poll(asWritten, `“Bold” pressed for ${name}`).not.toBe(before)
  expect((await stands(page)).selected).toEqual([name])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(asWritten).toBe(before)
}

test('in 3D inside “Coding agent” with the marker a person has, each of its seventeen shapes selected by a plain click: the bar over the selection and its pin come to rest and stay, and “Bold” is taken', async ({ page }) => {
  test.setTimeout(300_000)
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await insideOf(page, 'Coding agent', '3d')
  const names = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ label: string }>).map((node) => node.label.split('\n')[0]))
  expect(names).toHaveLength(17)
  for (const name of names) {
    await page.evaluate(() => window.__app.useUI.getState().clearSelection())
    await viewAtRest(page)
    await pressAt(page, await topOnPage(page, await idOf(page, name)))
    await expect.poll(async () => (await stands(page)).selected).toEqual([name])
    await barAtRestTakesBold(page, name)
  }
})

test('in 3D inside “Coding agent” with the marker a person has, by these steps: a link out of “Artifact”, then “Go back”: with “Artifact” selected again the bar and its pin stand still, and “Bold” is taken', async ({ page }) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await insideOf(page, 'Coding agent', '3d')
  for (const link of ['to Pull request', 'to RAG DB']) {
    await pressAt(page, (await plateOnPage(page, link)).words)
    await expect.poll(async () => (await stands(page)).open).toBeNull()
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+BracketLeft')
    await expect.poll(() => stands(page)).toEqual({ open: expect.any(String), selected: ['Artifact'] })
    await viewAtRest(page)
    await barAtRestTakesBold(page, 'Artifact')
  }
})

/** What a press where the pointer stands would take, as the stage's cursor says it. */
const cursorOfStage = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const canvas = window.__app.bridge.root!.gl.domElement
    return canvas.style.cursor || getComputedStyle(canvas).cursor
  })

/** The shape a link's work goes to, selected by “Go back” from that link, in 3D, then the view turned by the right button. */
async function selectedByGoBack(page: Page, link: Link, dx: number, dy: number): Promise<void> {
  await insideOf(page, link.inside, '3d')
  await pressAt(page, (await plateOnPage(page, link.words)).words)
  await standsOutsideAt(page, link.outside)
  await goesBackInsideTo(page, link.shape, link.diagram)
  await page.mouse.move(link.pullFrom.x, link.pullFrom.y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(link.pullFrom.x + dx, link.pullFrom.y + dy, { steps: 6 })
  await page.mouse.up({ button: 'right' })
  await viewAtRest(page)
}

/** “PR event” selected by “Go back” from the link beside it, in 3D, then the view turned by the right button. */
const besidePrEvent = (page: Page, dx: number, dy: number): Promise<void> => selectedByGoBack(page, FROM_SOURCE_CONTROL, dx, dy)

test('in 3D, a low view: the head of an arrow that moves “PR event” along its sheet lies on the first word of the plate beside it and is taken there: a pull moves the shape and nobody leaves', async ({ page }) => {
  // Turned down by 116 px: from 108 px on the camera is as far under the sheets as it goes, the plate stands still and a
  // head lies on its first word. Up to 100 px the plate keeps off the layer's name, which stands in a low view, and no
  // head reaches its first word.
  await besidePrEvent(page, 0, -116)
  const plate = (await platesOnPage(page)).find((one) => one.words === 'from Source control')!
  // The plate's first word stands between the ring's square (20 px) and the name: looked at every 3 px.
  let head: { x: number; y: number } | null = null
  for (let y = plate.top + 2; y < plate.bottom && !head; y += 3) {
    for (let x = plate.left + 21; x < plate.left + 46 && !head; x += 3) {
      await page.mouse.move(x, y)
      if ((await cursorOfStage(page)).endsWith('-resize')) head = { x, y }
    }
  }
  expect(head, 'no place of the plate’s first word is an arrow’s').not.toBeNull()
  const shape = await idOf(page, 'PR event')
  const before = await nodePosition(page, shape)
  await page.mouse.move(head!.x, head!.y)
  await page.mouse.down()
  await page.mouse.move(head!.x + 30, head!.y, { steps: 4 })
  await page.mouse.up()
  expect(await nodePosition(page, shape)).not.toEqual(before)
  expect(await stands(page)).toEqual({ open: 'g_inside_ci', selected: ['PR event'] })
})

test('in 3D, the view turned so that the head of the arrow that lifts “Trigger” lies on the name of a link beside it: the arrow is drawn faint, and the name goes', async ({ page }) => {
  // Turned by a pull to the left, the rim comes to stand behind the shape, and the arrow's head on the plate's name.
  // By trial: at a pull of 89 px the head is still clear of the plate; from 92 px to 110 px it lies on the name.
  await selectedByGoBack(page, FROM_FAILED_CI, -102, 0)
  /** How many parts of an arrow are drawn at the strength of one that gives way to a name (FAINT_ARROW of scene/inside/rimState.ts). */
  const faint = (): Promise<number> =>
    page.evaluate(() => {
      let parts = 0
      window.__app.bridge.root!.scene.traverse((object: { material?: { transparent?: boolean; opacity?: number } }) => {
        if (object.material?.transparent && Math.abs((object.material.opacity ?? 1) - 0.3) < 1e-6) parts++
      })
      return parts
    })
  await expect.poll(faint).toBeGreaterThan(0)
  const arrow = await liftArrowAtRest(page)
  expect(arrow.strength, 'the arrow that lifts the shape is not the one drawn faint').toBeLessThan(1)
  const headOnWords = stretchIn(arrow.neck, arrow.tip, await wordsOnPage(page, FROM_FAILED_CI.words))
  expect(headOnWords, 'the head of the arrow that lifts the shape lies on no word of the plate').not.toBeNull()
  const name = midway(...headOnWords!)
  await page.mouse.move(name.x, name.y)
  expect(await cursorOfStage(page)).toBe('pointer')
  await pressAt(page, name)
  await standsOutsideAt(page, FROM_FAILED_CI.outside)
  // Outside no link stands under an arrow: none is drawn faint.
  await expect.poll(faint).toBe(0)
})

test('flat at 1280 x 720, with the marker a person has, the first going of a page: the message that says where one is and the shape arrived at do not meet (the messages’ own rule, held here)', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('superglass.marker', '{"shown":"always"}'))
  await insideCi(page)
  /**
   * THE LOOKING IS DONE IN THE PAGE, in every frame it draws, AND IT BEGINS BEFORE THE PRESS: for each frame, when it
   * was, whether the message is there, whether a message's box meets the box of the shape's body, whether one stands
   * outside, and whether the camera stood as in the frame before. A look from the test costs a trip to the browser
   * and back, and drawn in software on the development server the trips before the first look alone outlast most of
   * the message (seen there: 2, 2, 3 and 4 looks from the test, then 3 frames looked at in the page once the test had
   * come to it, where more than four were asked; no meeting in any). It ends when the message has come and gone,
   * and by itself after thirty seconds.
   */
  await page.evaluate((name) => {
    type Frame = { t: number; there: boolean; meets: boolean; outside: boolean; still: boolean }
    const kept = window as unknown as { __arrival?: Promise<Frame[]> }
    kept.__arrival = new Promise<Frame[]>((resolve) => {
      const { useDoc, bridge } = window.__app
      const meets = (): boolean => {
        // The shape outside is of the drawing in hand only once one stands outside: until then nothing can meet it.
        const node = (Object.values(useDoc.getState().doc.nodes) as Array<{ label: string; position: { x: number; z: number }; size: { width: number; depth: number } }>).find((one) => one.label.split('\n')[0] === name)
        if (!node) return false
        const camera = bridge.root!.camera
        camera.updateMatrixWorld()
        const rect = bridge.root!.gl.domElement.getBoundingClientRect()
        const corners = [-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => {
            const v = camera.position.clone().set(node.position.x + (sx * node.size.width) / 2, 0, node.position.z + (sz * node.size.depth) / 2).project(camera)
            return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
          }),
        )
        const shape = { left: Math.min(...corners.map((c) => c.x)), right: Math.max(...corners.map((c) => c.x)), top: Math.min(...corners.map((c) => c.y)), bottom: Math.max(...corners.map((c) => c.y)) }
        return [...document.querySelectorAll('.chrome-toast')].some((toast) => {
          const box = toast.getBoundingClientRect()
          return box.left < shape.right && box.right > shape.left && box.top < shape.bottom && box.bottom > shape.top
        })
      }
      const there = (): boolean => [...document.querySelectorAll('.chrome-toast')].some((toast) => (toast.textContent ?? '').includes('At Source control'))
      const frames: Frame[] = []
      const began = performance.now()
      let came = false
      let was = ''
      const look = (): void => {
        const now = performance.now()
        const shown = there()
        came ||= shown
        if ((came && !shown) || now - began > 30_000) return resolve(frames)
        const pose = JSON.stringify(bridge.camera?.getPose() ?? null)
        frames.push({ t: now, there: shown, meets: shown && meets(), outside: (useDoc.getState().doc.openDiagramId ?? null) === null, still: pose === was })
        was = pose
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
  }, 'Source control')
  await pressAt(page, (await plateOnPage(page, 'from Source control')).words)
  const message = page.locator('.chrome-toast', { hasText: 'At Source control' })
  await expect(message).toBeVisible()
  await standsOutsideAt(page, 'Source control')
  const frames = await page.evaluate(() => (window as unknown as { __arrival: Promise<Array<{ t: number; there: boolean; meets: boolean; outside: boolean; still: boolean }>> }).__arrival)
  const shown = frames.filter((frame) => frame.there)
  // The message was looked at for as long as it stayed: in every frame, not by a count of trips.
  expect(shown.length, 'frames in which the message was there').toBeGreaterThan(4)
  // One has arrived at the first frame of twelve in a row in which one stands outside and the camera stands still.
  const arrived = frames.findIndex((_, index) => index + 12 <= frames.length && frames.slice(index, index + 12).every((frame) => frame.outside && frame.still))
  // The messages look at the page four times a second: one such look after the arrival, then for as long as the message stays.
  const held = arrived < 0 ? [] : shown.filter((frame) => frame.t >= frames[arrived].t + 300)
  const met = held.filter((frame) => frame.meets)
  expect(met.length, `the message lay on the shape arrived at in ${met.length} of the ${held.length} frames from 300 ms after the arrival (of ${shown.length} with the message there)`).toBe(0)
})
