import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nodeCount, openApp, shapeOnPage, ui } from './helpers.ts'

/**
 * An item is found by a part of its name, in capitals or small letters, and by the kind of its shape, in a
 * list that goes to it. The list of commands is that list: it shows the items of the open diagram that match
 * in a colour of their own, so that nobody has to learn a new shortcut.
 *
 * The list of commands (Ctrl+K) lists the shapes of the open drawing that the typing finds, under the heading
 * "On this drawing", in a colour of their own; Enter goes to the shape: it is highlighted and brought into view,
 * and nothing is written to the drawing. Edit, "Go to anything on this drawing…" is the same finder as a dialog.
 * Here a person does it with real keys on the reference "Agent platform 2027" (51 shapes on eight layers), in a
 * window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=agent-platform-2027'
const HEADING = '[data-heading="on-drawing"]'

interface Shape {
  id: string
  label: string
}

/** The shape of the open diagram that goes by a name. */
const shapeNamed = (page: Page, name: string) =>
  page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[]).find((node) => node.label.replace(/\s+/g, ' ') === name)!.id, name)

/** The names of the shapes that are highlighted. */
const highlighted = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { nodeIds } = useUI.getState().selection as { nodeIds: string[] }
    return nodeIds.map((id) => (useDoc.getState().doc.nodes[id] as Shape).label.replace(/\s+/g, ' '))
  })

/** What going must leave as it was: the drawing itself, the length of Undo's list and the keeping mark. */
const written = (page: Page) =>
  page.evaluate(() => {
    const { doc, past, dirty } = window.__app.useDoc.getState() as { doc: unknown; past: unknown[]; dirty: boolean }
    return { drawing: JSON.stringify(doc), undo: past.length, dirty }
  })

/** Opens the list of commands with its key and types into it. */
async function typeInList(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(typed)
}

/** The rows of the list a person can choose, from the top: an item of the drawing by its name, a command by its id. */
const rows = (page: Page, most = 6) =>
  page.getByRole('listbox', { name: 'Commands' }).getByRole('option').evaluateAll((options, most) =>
    options.slice(0, most).map((option) => (option.hasAttribute('data-item') ? `item: ${option.querySelector('.palette__title')?.textContent}` : `command: ${option.getAttribute('data-command')}`)),
    most,
  )

/** Whether a shape stands whole inside the stage: its middle well within it. */
async function inTheWindow(page: Page, name: string): Promise<boolean> {
  const at = await shapeOnPage(page, await shapeNamed(page, name))
  const stage = (await page.getByTestId('stage').boundingBox())!
  return at.x > stage.x + 20 && at.x < stage.x + stage.width - 20 && at.y > stage.y + 20 && at.y < stage.y + stage.height - 20
}

/** Waits until the shape of that name is highlighted alone and stands in the window: the camera moves on its own clock. */
async function wentTo(page: Page, name: string): Promise<void> {
  await expect.poll(() => highlighted(page), { message: `${name} is highlighted alone` }).toEqual([name])
  await expect.poll(() => inTheWindow(page, name), { message: `${name} is in the window`, timeout: 15_000 }).toBe(true)
}

test('T1, a few letters of a name: “reco” leads with the shape under “On this drawing”, and Enter goes to it with nothing to undo', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const before = await written(page)
  await typeInList(page, 'reco')
  const first = page.getByRole('listbox', { name: 'Commands' }).getByRole('option').first()
  await expect(page.locator(HEADING)).toHaveText('On this drawing')
  await expect(first).toHaveAttribute('data-item', await shapeNamed(page, 'Reconcile'))
  await expect(first.locator('mark')).toHaveText('Reco')
  await expect(first).toContainText('Step in code · Workflows')
  await expect(first).toContainText('Go to')
  await expect(first.locator('svg, img').first()).toBeVisible()
  await expect(page.locator('.palette__foot')).toContainText('Go to')
  expect((await rows(page))[1]).toBe('command: run.open')
  await page.keyboard.press('Enter')
  await wentTo(page, 'Reconcile')
  expect(await written(page)).toEqual(before)

  // From the middle of the name and in capitals: the same row.
  for (const typed of ['RECO', 'conc']) {
    await typeInList(page, typed)
    expect((await rows(page))[0]).toBe('item: Reconcile')
    await page.keyboard.press('Escape')
  }

  // "partner" goes to the shape "Partner": no "AWS Partner Central" is added.
  const shapes = await nodeCount(page)
  await typeInList(page, 'partner')
  await page.keyboard.press('Enter')
  await wentTo(page, 'Partner')
  expect(await nodeCount(page)).toBe(shapes)
  expect(await ui(page, 'placing')).toBeNull()
  expect(await written(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('T2, a command still leads where its name is said as well: “rev” adds a Reviewer as it always did, and the shapes of that name are one Down away', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await typeInList(page, 'rev')
  expect(await rows(page)).toEqual(['command: insert.concept.reviewer', 'item: Reviewer', 'item: Review app', 'item: Reviewer approves', 'command: insert.concept.review-app', 'command: insert.concept.reviewer-agent'])
  await expect(page.locator('[data-item] mark')).toHaveText(['Rev', 'Rev', 'Rev'])
  await expect(page.locator('.palette__foot')).toContainText('Run')
  // Enter on the first row: a Reviewer is in hand to be placed, as before there were items in the list.
  await page.keyboard.press('Enter')
  expect(await ui<{ concept?: string } | null>(page, 'placing')).toMatchObject({ concept: 'reviewer' })
  await page.keyboard.press('Escape')

  const shapes = await nodeCount(page)
  await typeInList(page, 'rev')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.palette__foot')).toContainText('Go to')
  await page.keyboard.press('Enter')
  await wentTo(page, 'Reviewer')
  expect(await nodeCount(page)).toBe(shapes)
  expect(await ui(page, 'placing')).toBeNull()
  expect(errors).toEqual([])
})

test('T3, by the kind of shape: “workflow” still adds one and lists the workflow the drawing has; “find workflow” puts it first', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  await typeInList(page, 'workflow')
  expect((await rows(page)).slice(0, 2)).toEqual(['command: insert.concept.durable-workflow', 'item: Month-end close'])
  await expect(page.locator('[data-item]').first()).toContainText('also: Durable workflow')
  await page.keyboard.press('Escape')

  await typeInList(page, 'find workflow')
  expect((await rows(page))[0]).toBe('item: Month-end close')
  await page.keyboard.press('Enter')
  await wentTo(page, 'Month-end close')
  expect(errors).toEqual([])
})

test('T4, the dialog: Edit, “Go to anything on this drawing…” lists every shape, narrows by the same finder, and Enter goes there', { tag: '@smoke' }, async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'select.byName')!.title)
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await page.getByRole('menuitem', { name: title }).click()
  const dialog = page.getByRole('dialog', { name: 'Go to' })
  await expect(dialog.getByRole('option')).toHaveCount(51)
  await page.keyboard.type('rev')
  await expect(dialog.getByRole('option')).toHaveCount(3)
  await expect(dialog.locator('.pick__name mark')).toHaveText(['Rev', 'Rev', 'Rev'])
  // The row in hand rings its shape on the stage.
  await page.keyboard.press('ArrowDown')
  expect(await ui(page, 'hoveredNodeId')).toBe(await shapeNamed(page, 'Review app'))
  await page.keyboard.press('Enter')
  await wentTo(page, 'Review app')

  // From the list, a name after words that mean going: ONE Enter.
  await typeInList(page, 'go to partner')
  await page.keyboard.press('Enter')
  await wentTo(page, 'Partner')
  expect(errors).toEqual([])
})

test('going is a visit: after two goings “Go back” returns to the first', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  for (const [typed, name] of [['reco', 'Reconcile'], ['partner', 'Partner']] as const) {
    await typeInList(page, typed)
    await page.keyboard.press('Enter')
    await wentTo(page, name)
  }
  await page.keyboard.press('ControlOrMeta+BracketLeft')
  await wentTo(page, 'Reconcile')
  expect(errors).toEqual([])
})

for (const [theme, colour] of [
  ['dark', 'rgb(196, 167, 255)'],
  ['light', 'rgb(162, 28, 175)'],
] as const) {
  test(`the colour of what is on the drawing, in the ${theme} theme: the heading, the typed part and “Go to” wear the one token, and no command does`, async ({ page }) => {
    await openApp(page, `${SAMPLE}&theme=${theme}`)
    await typeInList(page, 'rev')
    const colourOf = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).color)
    expect(await colourOf(HEADING)).toBe(colour)
    expect(await colourOf('[data-item] mark')).toBe(colour)
    expect(await colourOf('[data-item] .find-row__go')).toBe(colour)
    expect(await colourOf('[data-command] mark')).not.toBe(colour)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--goto').trim())).not.toBe('')
  })
}

test('the band down the left edge is one: an item’s row has the heading’s square left corners, and a command’s row keeps its round ones', async ({ page }) => {
  await openApp(page, SAMPLE)
  await typeInList(page, 'rev')
  const leftCorners = (selector: string) =>
    page.locator(selector).first().evaluate((element) => [getComputedStyle(element).borderTopLeftRadius, getComputedStyle(element).borderBottomLeftRadius])
  expect(await leftCorners('[data-item]')).toEqual(['0px', '0px'])
  expect(await leftCorners(HEADING)).toEqual(['0px', '0px'])
  expect(await leftCorners('[data-command]')).not.toEqual(['0px', '0px'])
})

test('after “find” a name follows: where a shape to add says the words in its second line alone, Enter opens “Go to” with the name and adds nothing', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const shapes = await nodeCount(page)
  // “Dreaming” says “… to consolidate memory and find better ways”: it led, and Enter put one in hand.
  await typeInList(page, 'find memory')
  expect((await rows(page))[0]).toBe('command: select.byName')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Go to' }).getByRole('combobox')).toHaveValue('memory')
  expect(await ui(page, 'placing')).toBeNull()
  expect(await nodeCount(page)).toBe(shapes)
  expect(errors).toEqual([])
})

test('while presenting: Enter brings the shape into the window and rings it, and nothing is selected', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&present=1`)
  await expect.poll(() => ui(page, 'presenting')).toBe(true)
  await typeInList(page, 'reco')
  expect((await rows(page))[0]).toBe('item: Reconcile')
  await page.keyboard.press('Enter')
  const reconcile = await shapeNamed(page, 'Reconcile')
  await expect.poll(() => ui(page, 'hoveredNodeId')).toBe(reconcile)
  await expect.poll(() => inTheWindow(page, 'Reconcile'), { timeout: 15_000 }).toBe(true)
  expect(await highlighted(page)).toEqual([])
  // The ring is there after the camera has come to rest, and goes with the next key.
  expect(await ui(page, 'hoveredNodeId')).toBe(reconcile)
  await page.keyboard.press('Shift')
  expect(await ui(page, 'hoveredNodeId')).toBeNull()
  expect(errors).toEqual([])
})

/** The open card that says what the shape of that name is. */
const cardOf = (page: Page, name: string) => page.getByRole('dialog', { name: `What ${name} is` })

/** Whether the card of a shape stands whole on the stage and not on its shape's middle. */
async function standsAtItsShape(page: Page, name: string): Promise<boolean> {
  const card = await cardOf(page, name).locator('.whatis-open__card').boundingBox()
  const stage = (await page.getByTestId('stage').boundingBox())!
  const at = await shapeOnPage(page, await shapeNamed(page, name))
  if (!card) return false
  const whole = card.x >= stage.x && card.y >= stage.y && card.x + card.width <= stage.x + stage.width && card.y + card.height <= stage.y + stage.height
  const onItsShape = at.x > card.x && at.x < card.x + card.width && at.y > card.y && at.y < card.y + card.height
  return whole && !onItsShape
}

test('while presenting, for the room: Enter opens the card of the shape gone to, at the audience’s size, where the shape rests, and a press beside it lets it go', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&present=1`)
  await expect.poll(() => ui(page, 'presenting')).toBe(true)
  const before = await written(page)
  const stage = (await page.getByTestId('stage').boundingBox())!

  // A shape that is in the window already: its card comes at once, in a caption's letters.
  await typeInList(page, 'reco')
  await page.keyboard.press('Enter')
  await expect(cardOf(page, 'Reconcile')).toBeVisible()
  const face = cardOf(page, 'Reconcile').locator('.whatis-open__card')
  await expect(face).toHaveAttribute('data-audience', '')
  const letters = await face.evaluate((card: HTMLElement) => ({ said: card.style.getPropertyValue('--whatis-name'), drawn: getComputedStyle(card.querySelector('.whatis__name')!).fontSize }))
  expect(letters.drawn).toBe(letters.said)
  expect(Number.parseFloat(letters.drawn)).toBeGreaterThanOrEqual(18)
  await expect.poll(() => standsAtItsShape(page, 'Reconcile')).toBe(true)
  // A real press on an empty place beside the card lets it go; presenting goes on.
  await page.mouse.click(stage.x + 40, stage.y + stage.height / 2)
  await expect(cardOf(page, 'Reconcile')).toBeHidden()
  expect(await ui(page, 'presenting')).toBe(true)

  // A shape the camera travels to: a person zoomed in on the far side of the drawing with the real wheel.
  // The shape comes to rest in the stage's lower right corner, where a card placed before the camera moved
  // would lie on it.
  await page.mouse.move(stage.x + 60, stage.y + 60)
  for (let notch = 0; notch < 4; notch++) await page.mouse.wheel(0, -300)
  await expect.poll(() => inTheWindow(page, 'Filing system')).toBe(false)
  await page.mouse.move(stage.x + stage.width / 2, stage.y + 5)
  await typeInList(page, 'filing')
  expect((await rows(page))[0]).toBe('item: Filing system')
  await page.keyboard.press('Enter')
  await expect(cardOf(page, 'Filing system')).toBeVisible()
  await expect.poll(() => inTheWindow(page, 'Filing system'), { timeout: 15_000 }).toBe(true)
  // The card stands where the shape came to rest: whole on the stage, and not on the shape.
  await expect.poll(() => standsAtItsShape(page, 'Filing system')).toBe(true)
  expect(await highlighted(page)).toEqual([])
  expect(await written(page)).toEqual(before)
  // The next key lets it go too, and is the app's.
  await page.keyboard.press('Shift')
  await expect(cardOf(page, 'Filing system')).toBeHidden()
  expect(await ui(page, 'presenting')).toBe(true)
  expect(errors).toEqual([])
})

test('in Basic: the list finds what is on the drawing too, and Enter goes to it', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&app=basic`)
  const before = await written(page)
  // Letters from the middle of the name: in Basic "reco" begins the command Record, which then leads (`onDrawingRows.ts`).
  await typeInList(page, 'conc')
  await expect(page.locator(HEADING)).toHaveText('On this drawing')
  expect((await rows(page))[0]).toBe('item: Reconcile')
  await page.keyboard.press('Enter')
  await wentTo(page, 'Reconcile')
  expect(await written(page)).toEqual(before)
  expect(errors).toEqual([])
})

/*
 * A GOING FRAMES THE ITEM WITH ITS RELATED SURROUNDINGS, IN BOTH INTERFACES, FLAT AND IN 3D, FROM EVERY ZOOM
 * (an item that is searched for and found is zoomed to a little, with some of what is related to it around
 * it on the diagram, in the flat view and in 3D alike): goings that are
 * GENERATED, every named shape of two examples x both interfaces x flat and 3D x three zooms (far out, as the
 * drawing opens, close in), each by real keys in the list of commands (“find” and the shape's name; Enter on its
 * row where it leads, else a click on it). The zoom is set once before a round of goings; each going leaves the
 * camera where the next begins, as it does for a person.
 */

interface Sized extends Shape {
  size: { width: number; height: number; depth: number }
}

/** How far past the stage's edge a corner may be drawn and still be in the window, in pixels: the rig's own hold lets a slide end within one. */
const EDGE = 2

/** The named shapes of the open diagram, in the document's order. */
const namedShapes = (page: Page) =>
  page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Shape[]).filter((node) => node.label.trim() !== '').map((node) => ({ id: node.id, label: node.label.replace(/\s+/g, ' ').trim() })))

/** What a going left on the stage, as the scene draws it. */
interface Left {
  /** How far the shape's box stands outside the stage, in pixels; 0 where it is whole in the window; Infinity behind the lens or not drawn. */
  outside: number
  /** The shape's box as a share of the room a fit goes into (`FIT_ROOM`): how wide, how tall, and where its middle stands in it. */
  wide: number
  tall: number
  across: number
  down: number
  /** The height of the letters of the shape's name, in pixels, against the least a name is read at (11 px): 1 and more, it is read. */
  reads: number
  /** The shapes its connectors join it to that are drawn, and how many of them are whole in the window. */
  neighbours: number
  neighboursWhole: number
  /** Every shape that is drawn is whole in the window: the whole drawing was fitted. */
  wholeDrawing: boolean
}

/**
 * THE ROOM A FIT GOES INTO, where nothing but the bars floats over the stage (the Design tab as it opens, and
 * Basic): the stage less what it keeps free for the bars at its top and at its foot while the interface is
 * shown (`BAR_ROOM` of src/scene/stage/constants.ts). "The free stage" is this room.
 */
const FIT_ROOM = { bars: 56 }

const leftOnStage = (page: Page, id: string): Promise<Left> =>
  page.evaluate(
    ({ nodeId, edge, bars }) => {
      const { useDoc, useUI, bridge } = window.__app
      const root = bridge.root!
      const doc = useDoc.getState().doc as {
        nodes: Record<string, Sized & { style: { fontSize: number } }>
        edges: Record<string, { source: { nodeId: string }; target: { nodeId: string } }>
      }
      interface Drawn {
        name: string
        localToWorld: (point: unknown) => { project: (camera: unknown) => { x: number; y: number; z: number } }
        getWorldPosition: (into: unknown) => { sub: (other: unknown) => { dot: (other: unknown) => number } }
      }
      const drawn = new Map<string, Drawn>()
      root.scene.traverse((object: Drawn) => {
        if (object.name.startsWith('node:') && !drawn.has(object.name.slice(5))) drawn.set(object.name.slice(5), object)
      })
      root.camera.updateMatrixWorld()
      const stage = root.gl.domElement.getBoundingClientRect()
      /** The box of a shape on the stage, in its pixels; null behind the lens or where it is not drawn. */
      const boxOf = (shape: string) => {
        const object = drawn.get(shape)
        if (!object) return null
        const { size } = doc.nodes[shape]
        let left = Infinity
        let right = -Infinity
        let top = Infinity
        let bottom = -Infinity
        for (const x of [-size.width / 2, size.width / 2]) {
          for (const y of [0, size.height]) {
            for (const z of [-size.depth / 2, size.depth / 2]) {
              const at = object.localToWorld(root.camera.position.clone().set(x, y, z)).project(root.camera)
              if (at.z > 1) return null
              const across = ((at.x + 1) / 2) * stage.width
              const down = ((1 - at.y) / 2) * stage.height
              left = Math.min(left, across)
              right = Math.max(right, across)
              top = Math.min(top, down)
              bottom = Math.max(bottom, down)
            }
          }
        }
        return { left, right, top, bottom }
      }
      type OnStage = NonNullable<ReturnType<typeof boxOf>>
      const outsideOf = (box: OnStage | null) => (box ? Math.max(0, -box.left, box.right - stage.width, -box.top, box.bottom - stage.height) : Infinity)
      // The pixels of a unit of the drawing where the shape stands: the camera's zoom, or through a lens by how far off it is.
      const camera = root.camera as unknown as { isPerspectiveCamera?: boolean; fov: number; zoom: number; position: unknown; getWorldDirection: (into: unknown) => unknown }
      const depth = drawn.get(nodeId)?.getWorldPosition(root.camera.position.clone()).sub(camera.position).dot(camera.getWorldDirection(root.camera.position.clone())) ?? 0
      const pixels = camera.isPerspectiveCamera ? stage.height / (2 * depth * Math.tan((camera.fov * Math.PI) / 360)) : camera.zoom
      const box = boxOf(nodeId)
      const kept = (useUI.getState() as { showUI: boolean }).showUI ? bars : 0
      const room = { top: kept, width: stage.width, height: stage.height - 2 * kept }
      const joined = new Set<string>()
      for (const { source, target } of Object.values(doc.edges)) {
        if (source.nodeId === nodeId && target.nodeId !== nodeId) joined.add(target.nodeId)
        if (target.nodeId === nodeId && source.nodeId !== nodeId) joined.add(source.nodeId)
      }
      const neighbours = [...joined].filter((shape) => drawn.has(shape))
      return {
        outside: outsideOf(box),
        wide: box ? (box.right - box.left) / room.width : 0,
        tall: box ? (box.bottom - box.top) / room.height : 0,
        across: box ? (box.left + box.right) / 2 / room.width : 0,
        down: box ? ((box.top + box.bottom) / 2 - room.top) / room.height : 0,
        reads: (pixels * doc.nodes[nodeId].style.fontSize) / 11,
        neighbours: neighbours.length,
        neighboursWhole: neighbours.filter((shape) => outsideOf(boxOf(shape)) <= edge).length,
        wholeDrawing: [...drawn.keys()].every((shape) => outsideOf(boxOf(shape)) <= edge),
      }
    },
    { nodeId: id, edge: EDGE, bars: FIT_ROOM.bars },
  )

/** The camera as it stands: two readings that are the same are a camera at rest. */
const cameraNow = (page: Page) =>
  page.evaluate(() => {
    const { camera } = window.__app.bridge.root!
    return [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.zoom].map((n: number) => n.toFixed(3)).join(',')
  })

/**
 * Waits until the camera has stood still through twenty frames of the page and four tenths of a second. Frames,
 * because a page that draws slowly (a busy machine, a large drawing in 3D) stands still between two of them
 * while the camera is on its way: a clock alone takes that for rest.
 */
const cameraAtRest = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const now = (): string => {
          const { camera } = window.__app.bridge.root!
          return [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.zoom].map((n: number) => n.toFixed(3)).join(',')
        }
        let last = now()
        let still = 0
        let since = performance.now()
        const look = (): void => {
          const at = now()
          if (at === last) still++
          else {
            last = at
            still = 0
            since = performance.now()
          }
          if (still >= 20 && performance.now() - since >= 400) resolve()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )

/** Goes to a shape by the list of commands: “find” and its name, then Enter where its row leads, else a click on its row. */
async function goByTheList(page: Page, shape: Shape): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  const field = page.getByRole('combobox', { name: 'Find a command' })
  await expect(field).toBeFocused()
  await field.fill(`find ${shape.label}`)
  const row = page.locator(`[role="option"][data-item="${shape.id}"]`)
  await expect(row, `“${shape.label}” is listed`).toBeVisible()
  if ((await row.getAttribute('aria-selected')) === 'true') await page.keyboard.press('Enter')
  else await row.click()
  await expect(field).toBeHidden()
}

/** Turns the wheel over the stage with Ctrl held: notches above zero zoom in, below zero out. */
async function zoomByWheel(page: Page, notches: number): Promise<void> {
  const stage = (await page.getByTestId('stage').boundingBox())!
  await page.mouse.move(stage.x + stage.width * 0.4, stage.y + stage.height * 0.5)
  for (let notch = 0; notch < Math.abs(notches); notch++) {
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, notches > 0 ? -240 : 240)
    await page.keyboard.up('Control')
  }
  await cameraAtRest(page)
}

/**
 * THE FRAME, AS A PERSON SEES IT, measured in the scene's own picture against the room a fit goes
 * into (`FIT_ROOM`). In the flat view the frame is reckoned to the pixel, and each line has a hundredth for
 * the camera's last step. Through the 3D view's lens what stands nearer the eye is drawn larger and lower than
 * the frame reckons without one: each line has the air that takes, and no more.
 */
const FRAME = {
  /** NEVER SO CLOSE: the shape is no wider and no taller than a third of the room. */
  largest: { '2d': 1 / 3 + 0.01, '3d': 1 / 3 + 0.05 },
  /** IN THE MIDDLE THIRD of the room: by this much of the room outside it, at the most. */
  middle: { '2d': 0.01, '3d': 0.1 },
  /**
   * SOME SURROUNDINGS, AND STILL READ: the name's letters are 11 px tall or more (1: read). Through the lens the
   * fit holds that size at the middle of what it frames, and a shape that stands further from the eye than that
   * middle is drawn smaller: a tenth ("RAG DB" of the AI software factory in Basic's 3D view: 10.4 px).
   */
  reads: { '2d': 0.99, '3d': 0.9 },
  /**
   * A shape so large that its name cannot be read at its largest: it then takes this share of the room at the
   * least, across or down (the frame's third holds the shape WITH the name under it, so the shape itself is less).
   */
  large: 0.22,
  /**
   * WHERE THE VIEW HELD THE FRAME ALREADY NOTHING MOVED, and the view may be a tenth off: of the room for the
   * shape's place, of its size for how large it is and how tall its name's letters are. ONLY a going that left
   * the camera where it stood has this tenth.
   */
  held: 0.1,
  /**
   * WITH SOME OF WHAT IS RELATED TO IT AROUND IT: of the shapes that are joined to another, this share at the least
   * ends with a neighbour whole in the window (on these two drawings seven to eight of ten in the flat view,
   * six to seven in 3D: a shape whose one connector leads to a far layer stands by itself).
   */
  withANeighbour: { '2d': 0.65, '3d': 0.55 },
} as const

/** What is wrong with what a going left, in words; nothing where the frame holds. `moved`: the camera went somewhere for the going. */
function faults(left: Left, mode: '2d' | '3d', moved: boolean): string[] {
  if (left.outside > EDGE) return [left.outside === Infinity ? 'not drawn in front of the lens' : `${Math.round(left.outside)} px outside the window`]
  const out: string[] = []
  const tenth = moved ? 0 : FRAME.held
  const how = moved ? 'after the camera’s move' : 'in the view that was left as it was'
  // The view comes a little nearer to the item: its name is read, unless the shape is so large that it stands at its largest.
  const atItsLargest = left.wide >= FRAME.large / (1 + tenth) || left.tall >= FRAME.large / (1 + tenth)
  if (left.reads < FRAME.reads[mode] / (1 + tenth) && !atItsLargest) out.push(`its name ${(left.reads * 11).toFixed(1)} px tall with ${left.neighboursWhole} of ${left.neighbours} neighbours whole in the window ${how}: not read, and the shape not at its largest`)
  // NEVER FURTHER OUT THAN THE WHOLE DRAWING: where it was fitted, that is the frame, wherever the shape stands in it and however large.
  if (left.wholeDrawing) return out
  const largest = FRAME.largest[mode] * (1 + tenth)
  if (left.wide > largest || left.tall > largest) out.push(`${Math.round(left.wide * 100)}% of the free stage wide and ${Math.round(left.tall * 100)}% of it tall ${how}: more than a third`)
  const off = FRAME.middle[mode] + tenth
  const inMiddleThird = (at: number): boolean => at >= 1 / 3 - off && at <= 2 / 3 + off
  if (!inMiddleThird(left.across) || !inMiddleThird(left.down)) out.push(`its middle at ${(left.across * 100).toFixed(1)}%, ${(left.down * 100).toFixed(1)}% of the free stage ${how}: not in the middle third`)
  return out
}

const EXAMPLES = ['agent-platform-2027', 'ai-software-factory']
const ZOOMS = [
  { zoom: 'far out', notches: -4 },
  { zoom: 'as it opens', notches: 0 },
  { zoom: 'close in', notches: 8 },
]
const GOINGS = EXAMPLES.flatMap((sample) => (['factory', 'basic'] as const).flatMap((app) => (['2d', '3d'] as const).flatMap((mode) => ZOOMS.map((zoom) => ({ sample, app, mode, ...zoom })))))

for (const { sample, app, mode, zoom, notches } of GOINGS) {
  test(`generated goings: every named shape of “${sample}”, ${app}, ${mode}, from ${zoom}, ends framed with its surroundings`, async ({ page }) => {
    test.setTimeout(300_000)
    const errors = await openApp(page, `sample=${sample}&app=${app}&mode=${mode}`)
    await zoomByWheel(page, notches)
    const before = await written(page)
    const shapes = await namedShapes(page)
    expect(shapes.length).toBeGreaterThan(30)
    const out: string[] = []
    let withNeighbours = 0
    let withOneInTheWindow = 0
    for (const shape of shapes) {
      const from = await cameraNow(page)
      await goByTheList(page, shape)
      await cameraAtRest(page)
      const left = await leftOnStage(page, shape.id)
      out.push(...faults(left, mode, (await cameraNow(page)) !== from).map((fault) => `${shape.label}: ${fault}`))
      if (left.neighbours > 0) withNeighbours++
      if (left.neighboursWhole > 0) withOneInTheWindow++
    }
    expect(out, 'the shapes that a going did not leave framed').toEqual([])
    expect(withOneInTheWindow / withNeighbours, `${withOneInTheWindow} of the ${withNeighbours} shapes that have a neighbour ended with one whole in the window`).toBeGreaterThan(FRAME.withANeighbour[mode])
    expect(await written(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

for (const [app, mode] of [
  ['factory', '2d'],
  ['basic', '3d'],
] as const) {
  test(`the view that holds the frame already is left as it is: a second going to the same shape moves nothing (${app}, ${mode})`, async ({ page }) => {
    await openApp(page, `${SAMPLE}&app=${app}&mode=${mode}`)
    const shape = { id: await shapeNamed(page, 'Reconcile'), label: 'Reconcile' }
    await cameraAtRest(page)
    const opened = await cameraNow(page)
    await goByTheList(page, shape)
    await expect.poll(() => cameraNow(page), { message: 'the first going moves the camera' }).not.toBe(opened)
    await cameraAtRest(page)
    const framed = await cameraNow(page)
    await goByTheList(page, shape)
    // Longer than the fit's own move takes: a camera that had set out would be elsewhere by now.
    await page.waitForTimeout(700)
    expect(await cameraNow(page)).toBe(framed)
  })
}

/** The named shapes on the layers the zoom has faded now: still drawn, and out of hand. */
const onFadedLayers = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { ghostLayerIds } = useUI.getState() as { ghostLayerIds: string[] }
    return (Object.values(useDoc.getState().doc.nodes) as (Shape & { layerId: string })[])
      .filter((node) => node.label.trim() !== '' && ghostLayerIds.includes(node.layerId))
      .map((node) => ({ id: node.id, label: node.label.replace(/\s+/g, ' ') }))
  })

/** Turns the wheel far in over a corner of the stage, a corner after another until the zoom has faded a layer: closer than a going's own frame. */
async function zoomInUntilALayerFades(page: Page): Promise<Shape[]> {
  const stage = (await page.getByTestId('stage').boundingBox())!
  for (const [across, down] of [[0.88, 0.8], [0.12, 0.8], [0.88, 0.2], [0.12, 0.2]]) {
    await page.mouse.move(stage.x + stage.width * across, stage.y + stage.height * down)
    for (let notch = 0; notch < 14; notch++) await page.mouse.wheel(0, -400)
    await cameraAtRest(page)
    const faded = await onFadedLayers(page)
    if (faded.length > 0) return faded
  }
  return []
}

for (const going of [0, 1, 2, 3, 4]) {
  test(`in 3D, from a zoom closer than a going’s own frame: the going’s move brings the faded layer back, so the shape is selected and nothing says it is out of hand (going ${going + 1} of 5)`, async ({ page }) => {
    test.setTimeout(120_000)
    const errors = await openApp(page, `${SAMPLE}&mode=3d`)
    const faded = await zoomInUntilALayerFades(page)
    expect(faded.length, 'the zoom has faded layers that have five named shapes').toBeGreaterThanOrEqual(5)
    const shape = faded[Math.floor((going * faded.length) / 5)]
    await goByTheList(page, shape)
    await cameraAtRest(page)
    expect(await highlighted(page), `“${shape.label}” is selected after the going`).toEqual([shape.label])
    await expect(page.getByTestId('stage-status'), 'the status line says it is selected').toContainText('selected')
    await expect(page.getByText('Zoom out to reach it'), 'no sentence says the shape is out of hand').toHaveCount(0)
    expect(errors).toEqual([])
  })
}

/**
 * What is typed after "/" also searches the diagrams inside shapes, by the names of their shapes, and searches
 * the explanations of shapes. The list after "/" finds a shape of the open drawing by a word of the
 * explanation it shows: the row says the run of words round the typed one, and Return goes to the shape. On "AI
 * software factory", in the classic UI and in the simple UI (the switch in the status bar, by a real press).
 */
const FACTORY = 'sample=ai-software-factory'
const SHELL_SWITCH = 'button.chrome-status__shell'

/** Presses the switch in the status bar, where the simple UI is asked for. */
async function inShell(page: Page, shell: 'classic' | 'simple'): Promise<void> {
  if (shell === 'simple') await page.locator(SHELL_SWITCH).click()
  await expect(page.locator('.app')).toHaveClass(shell === 'simple' ? /(^| )app--lean( |$)/ : /^(?!.*app--lean)/)
}

/** Gives the shape of that name an explanation of one paragraph, by the app's own writer. */
const explain = (page: Page, name: string, text: string) =>
  page.evaluate(
    ({ name, text }) => {
      const { doc, explain } = window.__app.useDoc.getState() as { doc: { nodes: Record<string, Shape> }; explain: (nodeIds: string[], edgeIds: string[], what: unknown) => void }
      const shape = Object.values(doc.nodes).find((node) => node.label.replace(/\s+/g, ' ') === name)!
      explain([shape.id], [], { id: `about-${shape.id}`, blocks: [{ block: 'text', runs: [{ text }] }] })
    },
    { name, text },
  )

/** Opens the list with "/", as a person does, and types into it. */
async function typeAfterSlash(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('/')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(typed)
}

for (const shell of ['classic', 'simple'] as const) {
  test(`by a word of its explanation, in the ${shell} UI: “/”, “quokka” lists “Product” with the run of words round the word, whole in the row, and Return goes to it with nothing written`, async ({ page }) => {
    const errors = await openApp(page, FACTORY)
    await inShell(page, shell)
    await explain(page, 'Product', 'Holds the quokka ledger of every order')
    const before = await written(page)
    await typeAfterSlash(page, 'quokka')
    await expect(page.locator(HEADING)).toHaveText('On this drawing')
    const row = page.locator('[data-item]')
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('aria-selected', 'true')
    await expect(row.locator('.palette__title')).toHaveText('Product')
    const run = row.locator('.find-row__explained')
    await expect(run).toHaveText('explanation: “Holds the quokka ledger of every…”')
    await expect(run.locator('mark')).toHaveText('quokka')
    expect(await run.evaluate((box) => box.scrollWidth <= box.clientWidth), 'the run of words is whole in the row at 1280 x 720').toBe(true)
    await page.keyboard.press('Enter')
    await wentTo(page, 'Product')
    expect(await written(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

/**
 * A word that a shape of the drawing holds whole and a command's name holds only scattered: “falcon”, a word of
 * the Webhook's explanation, also finds the AWS shape “AWS Fault Injection Service”, whose name has those six
 * letters in that order, and Return once put such a shape in the hand. The
 * shape of the drawing leads, by a word of its explanation as by a word of its name; an AWS shape stands under it
 * as a command; Return goes to the shape of the drawing.
 */
const options = (page: Page) => page.getByRole('listbox', { name: 'Commands' }).getByRole('option')

/** “/”, “falcon”: the shape of that name is the lit first row with an AWS shape's row under it, and Return goes to it with nothing written and nothing in the hand. */
async function falconGoesTo(page: Page, name: string): Promise<void> {
  const before = await written(page)
  await typeAfterSlash(page, 'falcon')
  await expect(options(page).first()).toHaveAttribute('data-item', await shapeNamed(page, name))
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'true')
  await expect(options(page).nth(1)).toHaveAttribute('data-command', /^insert\.concept\.aws-/)
  await page.keyboard.press('Enter')
  await wentTo(page, name)
  expect(await ui<string>(page, 'tool')).toBe('select')
  expect(await written(page)).toEqual(before)
}

for (const shell of ['classic', 'simple'] as const) {
  test(`a word of an explanation leads over a command that holds its letters only scattered, in the ${shell} UI: “/”, “falcon” lights “Webhook” above an AWS shape, and Return goes to the Webhook`, async ({ page }) => {
    const errors = await openApp(page, FACTORY)
    await inShell(page, shell)
    await explain(page, 'Webhook', 'Brings falcon alerts from the billing system.')
    await falconGoesTo(page, 'Webhook')
    expect(errors).toEqual([])
  })
}

test('a whole word of a shape’s name leads over that AWS shape too: “Webhook” renamed “Falcon feed” is the row Return takes', async ({ page }) => {
  const errors = await openApp(page, FACTORY)
  const webhook = await shapeNamed(page, 'Webhook')
  await page.evaluate((id) => window.__app.useDoc.getState().updateNode(id, { label: 'Falcon feed' }), webhook)
  await falconGoesTo(page, 'Falcon feed')
  expect(errors).toEqual([])
})

/**
 * The other half of that search: the list after "/" reads the WHOLE DOCUMENT from wherever one stands. On
 * "AI software factory" several shapes hold the diagram "Inside an agent" (a "Guardrail" stands in it, and none
 * on the top drawing): its shapes are listed under "Inside shapes", each saying which drawing it is in, and
 * Return opens that diagram and goes to the shape. From inside, the shapes of the other drawings stand under
 * "In other drawings". Entering a diagram that way writes nothing to the drawing.
 */
const ELSEWHERE = '[data-heading="elsewhere"]'

/** Presses Down until that row of the list is in hand: a find stands under the commands that say the typed word. */
async function downTo(page: Page, row: Locator): Promise<void> {
  for (let presses = 0; presses < 12 && (await row.getAttribute('aria-selected')) !== 'true'; presses++) await page.keyboard.press('ArrowDown')
  await expect(row).toHaveAttribute('aria-selected', 'true')
}

/** The name of the diagram inside that is open on the stage; null on the top drawing. */
const openDiagram = (page: Page) =>
  page.evaluate(() => {
    const { doc } = window.__app.useDoc.getState() as { doc: { openDiagramId?: string | null; diagrams?: Record<string, { name: string }> } }
    return doc.openDiagramId ? doc.diagrams![doc.openDiagramId].name : null
  })

/** What a going into another drawing must leave as it was: the drawing as it is kept (which diagram is open is no part of it), the length of Undo's list and the keeping mark. */
const kept = (page: Page) =>
  page.evaluate(() => {
    const { doc, past, dirty } = window.__app.useDoc.getState() as { doc: Record<string, unknown>; past: unknown[]; dirty: boolean }
    const { trail: _trail, openDiagramId: _open, ...drawing } = doc
    return { drawing: JSON.stringify(drawing), undo: past.length, dirty }
  })

/** The words by which a command that places a shape of the pack Abstract bindings is found beside its id, as the file of the shape keeps them; none for any other row. */
function wordsOf(row: string): string {
  const file = new URL(`../builtin/abstract/shapes/${row.replace('command: insert.concept.', '')}.json`, import.meta.url)
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { words: string }).words : ''
}

for (const shell of ['classic', 'simple'] as const) {
  test(`inside a shape, in the ${shell} UI: “/”, “guardrail” lists “Guardrail · in Inside an agent” under “Inside shapes” below the commands that say the word; Down to it, Return opens that diagram and selects it, nothing is written, and “Go back” returns`, { tag: '@smoke' }, async ({ page }) => {
    const errors = await openApp(page, FACTORY)
    await inShell(page, shell)
    // A place to come back to: the person stands on "Webhook".
    await typeInList(page, 'go to webhook')
    await page.keyboard.press('Enter')
    await wentTo(page, 'Webhook')
    const before = await kept(page)

    await typeAfterSlash(page, 'guardrail')
    await expect(page.locator(ELSEWHERE)).toHaveText(/^Inside shapes(: \d of \d+)?$/)
    await expect(page.locator(HEADING), 'nothing on the top drawing is called so').toHaveCount(0)
    const listed = await rows(page, 20)
    const found = listed.indexOf('item: Guardrail')
    expect(found, 'the shape inside is listed').toBeGreaterThan(0)
    expect(listed.slice(0, found).filter((row) => !row.startsWith('command: ') || !/guardrail/.test(`${row} ${wordsOf(row)}`)), 'every row above it is a command that says “guardrail”, where it stood: Return still adds a guardrail').toEqual([])
    expect(listed.slice(found + 1).filter((row) => /guardrail/.test(row)), 'no such command stands under it').toEqual([])
    const first = page.locator('[data-item]').first()
    await expect(first.locator('.palette__hint')).toContainText('in Inside an agent')
    expect(await page.locator('[data-item]').count(), 'three rows at the most for what is elsewhere').toBeLessThanOrEqual(3)
    await expect(page.locator('.palette__count')).toHaveText(/^\d+ commands?, \d+ inside (a shape|shapes)$/)
    await downTo(page, first)
    await page.keyboard.press('Enter')

    await expect.poll(() => openDiagram(page), { message: 'the diagram inside is open', timeout: 15_000 }).toBe('Inside an agent')
    await wentTo(page, 'Guardrail')
    const inside = await kept(page)
    expect({ undo: inside.undo, dirty: inside.dirty }, 'entering made no undo step and marked nothing to keep').toEqual({ undo: before.undo, dirty: before.dirty })

    await page.keyboard.press('ControlOrMeta+BracketLeft')
    await expect.poll(() => openDiagram(page), { message: '“Go back” returns to the top drawing', timeout: 15_000 }).toBeNull()
    await wentTo(page, 'Webhook')
    expect(await kept(page), 'the drawing is as it was').toEqual(before)
    expect(errors).toEqual([])
  })
}

test('from inside a shape: “/”, “webhook” lists the shape of the top drawing under “In other drawings”, by that drawing’s name, and Return goes back up to it', async ({ page }) => {
  const errors = await openApp(page, FACTORY)
  await typeAfterSlash(page, 'guardrail')
  await downTo(page, page.locator('[data-item]').first())
  await page.keyboard.press('Enter')
  await expect.poll(() => openDiagram(page), { timeout: 15_000 }).toBe('Inside an agent')
  await wentTo(page, 'Guardrail')
  const before = await kept(page)

  await typeAfterSlash(page, 'webhook')
  await expect(page.locator(ELSEWHERE)).toHaveText(/^In other drawings(: \d of \d+)?$/)
  const webhook = page.locator('[data-item]').filter({ has: page.locator('.palette__title', { hasText: /^Webhook$/ }) }).first()
  await expect(webhook.locator('.palette__hint')).toContainText('in AI software factory')
  await expect(page.locator('.palette__count')).toHaveText(/ in (another drawing|other drawings)$/)
  await webhook.click()
  await expect.poll(() => openDiagram(page), { message: 'the top drawing is open again', timeout: 15_000 }).toBeNull()
  await wentTo(page, 'Webhook')
  const after = await kept(page)
  expect({ undo: after.undo, dirty: after.dirty }).toEqual({ undo: before.undo, dirty: before.dirty })
  expect(errors).toEqual([])
})

/**
 * Where the list finds more shapes inside other shapes than the three it lists, a last row under them lists
 * them all, in the same list. On "AI software factory" “tests” finds more than three; “guardrail” finds one.
 */
const ALL_HERE = '[data-item="all-here"]'
/** The finds under the heading of the other drawings, as far as they are on the page: the list draws the rows near what is in sight. */
const insideFinds = (page: Page) => page.locator(`${ELSEWHERE} ~ [data-item]:not([data-item^="all"])`)
const top = async (row: Locator): Promise<number> => Math.round((await row.boundingBox())!.y)

/** Presses Down until that row is in hand, however far down the list it stands. */
async function walkDownTo(page: Page, row: Locator): Promise<void> {
  for (let presses = 0; presses < 60 && (await row.getAttribute('aria-selected')) !== 'true'; presses++) await page.keyboard.press('ArrowDown')
  await expect(row).toHaveAttribute('aria-selected', 'true')
}

/** “/”, “tests”: the heading says three of N, three finds stand under it and the last row says N, which is answered. */
async function threeOfThem(page: Page): Promise<number> {
  await typeAfterSlash(page, 'tests')
  await expect(page.locator(ELSEWHERE)).toHaveText(/^Inside shapes: 3 of \d+$/)
  const found = Number((await page.locator(ELSEWHERE).textContent())!.split(' of ')[1])
  expect(found, 'more are found than are listed').toBeGreaterThan(3)
  await expect(insideFinds(page)).toHaveCount(3)
  await expect(page.locator(ALL_HERE)).toHaveText(`All ${found}…`)
  await expect(page.locator(`${ALL_HERE} + *`), 'the row is the last of its block: the commands follow under their heading').toHaveAttribute('data-heading', 'more-commands')
  return found
}

/** Every one is listed, in the same list: it is open with what was typed and the keyboard, the heading has no count and the row is gone. */
async function allOfThemListed(page: Page, found: number): Promise<void> {
  await expect(page.locator(ELSEWHERE)).toHaveText('Inside shapes')
  await expect(insideFinds(page)).toHaveCount(found)
  await expect(page.locator(ALL_HERE)).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toHaveValue('tests')
}

for (const shell of ['classic', 'simple'] as const) {
  test(`inside shapes, in the ${shell} UI: where more are found than the three listed, the last row lists them all in the same list, and Return on one of them goes to it with nothing written`, async ({ page }) => {
    const errors = await openApp(page, FACTORY)
    await inShell(page, shell)
    // A place to come back to: the person stands on "Webhook".
    await typeInList(page, 'go to webhook')
    await page.keyboard.press('Enter')
    await wentTo(page, 'Webhook')
    const before = await kept(page)

    const found = await threeOfThem(page)
    const row = page.locator(ALL_HERE)
    await walkDownTo(page, row)
    await expect(page.locator('.palette__about')).toHaveText('Lists every one of them here')
    await expect(page.locator('.palette__legend').nth(1)).toHaveText(/Show all$/)
    const stood = await Promise.all([0, 1, 2].map((at) => top(insideFinds(page).nth(at))))
    const rowStood = await top(row)

    await page.keyboard.press('Enter')
    await allOfThemListed(page, found)
    const fourth = insideFinds(page).nth(3)
    await expect(fourth, 'the first that was not listed is in hand').toHaveAttribute('aria-selected', 'true')
    await expect(fourth).toBeInViewport({ ratio: 1 })
    expect(await Promise.all([0, 1, 2].map((at) => top(insideFinds(page).nth(at)))), 'the three stand where they stood').toEqual(stood)
    expect(await top(fourth), 'the highlight is where the row stood').toBe(rowStood)
    await expect(page.locator('.palette__legend').nth(1)).toHaveText(/Go to$/)
    expect(await kept(page), 'listing them wrote nothing').toEqual(before)

    // Down walks on through them: Return on the last goes to it.
    const last = insideFinds(page).nth(found - 1)
    await walkDownTo(page, last)
    const name = (await last.locator('.palette__title').textContent())!
    const drawing = (await last.locator('.palette__hint').textContent())!.replace(/^in /, '').split(' · ')[0]
    await page.keyboard.press('Enter')
    await expect.poll(() => openDiagram(page), { message: 'its diagram is open', timeout: 15_000 }).toBe(drawing)
    await wentTo(page, name)
    const inside = await kept(page)
    expect({ undo: inside.undo, dirty: inside.dirty }, 'going made no undo step and marked nothing to keep').toEqual({ undo: before.undo, dirty: before.dirty })
    await page.keyboard.press('ControlOrMeta+BracketLeft')
    await expect.poll(() => openDiagram(page), { message: '“Go back” returns to the top drawing', timeout: 15_000 }).toBeNull()
    await wentTo(page, 'Webhook')

    // A list that is opened again begins with three; a typing that finds three or fewer has no such row.
    expect(await threeOfThem(page)).toBe(found)
    await page.keyboard.press('Escape')
    await typeAfterSlash(page, 'guardrail')
    await expect(page.locator(ELSEWHERE)).toHaveText('Inside shapes')
    await expect(page.locator(ALL_HERE)).toHaveCount(0)
    await page.keyboard.press('Escape')

    // A press on the row lists them alike, and the keyboard stays in the field.
    if (shell === 'classic') {
      await threeOfThem(page)
      await row.click()
      await allOfThemListed(page, found)
      await page.keyboard.press('Escape')
    }
    expect(await kept(page), 'the drawing is as it was').toEqual(before)
    expect(errors).toEqual([])
  })
}
