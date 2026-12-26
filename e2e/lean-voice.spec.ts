import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { deletedSays } from '../src/factory/words/deleted.ts'
import { CONTINUE, EXAMPLE_IN_FRONT, FIND, FIT, LAYER_SHEETS, NOT_READ_YET, notShown, PLACE_SAYS, SAID_EARLIER, SEE_ALL, typeItsName } from '../src/factory/words/leanLines.ts'
import { SIGN_SAYS } from '../src/ui/agentSign/words.ts'
import { NOW_CLASSIC, NOW_SIMPLE, NOW_SIMPLE_AGAIN, TO_CLASSIC, TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { ENTER_WORD, openApp, settled, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { madeMicrophone, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'

/*
 * ONE VOICE, in the simple UI, UI-v2 (an interface that gets out of a person's way): what the
 * app says stands at the right of the place line, as one sentence with the picture of its tone and at most one
 * button, "Undo", and no message pops over the drawing where that line stands; "Said earlier" keeps every
 * sentence of the page; two chips say what stands for a while (shapes not shown, a run at a breakpoint), and
 * the sign over the diagram says an agent at work; Delete says what went. Where the place line is not on the screen (the interface hidden, the
 * distraction-free build, presenting) and while a dialog is open a message is a pop-up, as in the classic UI,
 * which is what it was. By real keys and a real pointer, at 1280 x 720. The words are read from their files and
 * from the registry; a message that a case needs by itself is said through the page's handle. No case pins a
 * place in px, but the stage's width and height, which are the room's.
 *
 * THE FOOT LINE, in the status bar's cell: the sentence of where the keys go, the facts of a state, and what
 * never gives way: "Sheets" (in 3D alone, in the room that the sentence gives it), the layer's button, "Fit" with
 * the zoom, "3D", "Find", where the work is kept, "Classic UI" and the pair.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KEY = 'superglass.shell'
const BUILD = 'sample=ai-software-factory&mode=2d'
const LEAN = `${BUILD}&shell=lean`
const OBSERVE = 'sample=ai-software-factory&view=observe&mode=2d'
const PLACE = '[data-testid="lean-place"]'
const SAID = `${PLACE} [data-testid="lean-said"]`
const WORDS = `${SAID} .lean-said__words`
const UNDO = `${SAID} button[data-command="edit.undo"]`
const EARLIER = `${PLACE} [data-testid="lean-said-earlier"]`
const LIST = '.lean-said-list'
const ROWS = `${LIST} .lean-said-list__row`
const POPUP = '.chrome-toast'
const SWITCH = 'button.chrome-status__shell'
const BAR = '[data-testid="show-only-bar"]'
const FOOT = '[data-testid="lean-foot"]'
const HINT = `${FOOT} .chrome-status__hint`
const KEPT = `${FOOT} .lean-foot__kept`
const STAGE = '[data-testid="stage"]'
const TOP = '[data-testid="lean-top"]'
const chip = (name: 'stop' | 'not-shown') => `${PLACE} [data-testid="lean-chip-${name}"]`
/** The sign of an agent at work over the diagram, and the button of its card that stops the agent of this tab. */
const AGENT_SIGN = '[data-testid="agent-sign"]'
const AGENT_STOP = `${AGENT_SIGN} .agent-sign__stop button`
/** Where the way back stands: the last sentence of what is said at a switch to the simple UI. */
const WAY_BACK = NOW_SIMPLE_AGAIN.slice(NOW_SIMPLE.length + 1)
/** The stop of step 1's road: the run's second pause at “Review agent”. */
const STOP = /^Paused at Review agent: pull request 10\./

const root = (page: Page) => page.locator('.app')
const inSimpleUI = (page: Page) => expect(root(page)).toHaveClass(/(^| )app--lean( |$)/)
const inClassicUI = (page: Page) => expect(root(page)).not.toHaveClass(/(^| )app--lean( |$)/)
/** A pop-up that says the words; one that is on its way out is no longer said. */
const popup = (page: Page, words: string | RegExp) => page.locator(`${POPUP}:not([data-leaving])`, { hasText: words })
const box = async (locator: Locator): Promise<[number, number, number, number]> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return [x, y, width, height].map((n) => Math.round(n * 10) / 10) as [number, number, number, number]
}

/** Every view has said what it puts in its places: the views' files arrive after the page has started, later on the development server than on a built copy. */
const viewsHaveSaid = (page: Page) =>
  page.waitForFunction(() => {
    const ids = (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })

async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await viewsHaveSaid(page)
  await viewAtRest(page)
  return errors
}

/** One press of the pointer on what the locator finds: it travels there, as a hand's does, and presses where it rests. */
async function press(page: Page, on: Locator): Promise<void> {
  const [x, y, width, height] = await box(on)
  const at = { x: x + width / 2, y: y + height / 2 }
  await page.mouse.move(at.x - 50, Math.max(4, at.y + 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

/** "Said earlier" where nothing waits to be read: its button is not in the line then, and the list is a row of "More", which ends the line: two presses. */
async function saidEarlierByMore(page: Page): Promise<void> {
  await press(page, page.locator(`${PLACE} [data-testid="lean-more"] button`))
  await press(page, page.locator('.k-menu [data-menu-command="help.messages"]'))
  await expect(page.locator(LIST)).toBeVisible()
}

/** The switch by the foot's button: to the simple UI, where the place line then stands, or back. */
async function switchTo(page: Page, shell: 'simple' | 'classic'): Promise<void> {
  await expect(page.locator(SWITCH)).toHaveText(shell === 'simple' ? TO_SIMPLE : TO_CLASSIC)
  await press(page, page.locator(SWITCH))
  if (shell === 'simple') {
    await inSimpleUI(page)
    await expect(page.locator(PLACE)).toBeVisible()
  } else await inClassicUI(page)
  await viewAtRest(page)
}

/** A shape of the drawing by its name: its id, and how many connectors go with it. */
const shapeCalled = (page: Page, label: string) =>
  page.evaluate((name) => {
    const { nodes, edges } = window.__app.useDoc.getState().doc
    const shape = (Object.values(nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!
    const lines = (Object.values(edges) as Array<{ source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => edge.source.nodeId === shape.id || edge.target.nodeId === shape.id)
    return { id: shape.id, connectors: lines.length }
  }, label)
const shapes = (page: Page): Promise<number> => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
const connectors = (page: Page): Promise<number> => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.edges).length)
/** A shape pressed where it stands, as a person presses it. */
async function pressShape(page: Page, label: string): Promise<void> {
  await viewAtRest(page)
  const at = await shapeOnPage(page, (await shapeCalled(page, label)).id)
  await page.mouse.move(at.x - 40, at.y - 30, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForFunction((name) => {
    const { useDoc, useUI } = window.__app
    const [id] = useUI.getState().selection.nodeIds
    return useUI.getState().selection.nodeIds.length === 1 && useDoc.getState().doc.nodes[id]?.label === name
  }, label)
}
/** A message said through the page's handle, as a sayer of the app says one. */
const say = (page: Page, words: string, tone: 'info' | 'success' | 'error' = 'info') => page.evaluate(([message, as]) => window.__app.useUI.getState().toast(message, as), [words, tone] as const)
/** What the store holds as said, by its words. */
const held = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((one) => one.message))
/** Delete's sentence with Undo's key as this machine prints it: one of the two. */
const selectShape = (page: Page, id: string) => page.evaluate((shape) => window.__app.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), id)

/** The shapes that stand on the layer of a name, and the drawing's counts. */
const onLayer = (page: Page, name: string): Promise<{ on: { id: string; label: string }[]; shapes: number; connectors: number; layers: number }> =>
  page.evaluate((called) => {
    const { doc } = window.__app.useDoc.getState() as { doc: { layers: { id: string; name: string }[]; nodes: Record<string, { id: string; label: string; layerId: string }>; edges: object } }
    const layer = doc.layers.find((one) => one.name === called)
    const on = Object.values(doc.nodes).filter((node) => node.layerId === layer?.id).map((node) => ({ id: node.id, label: node.label }))
    return { on, shapes: Object.keys(doc.nodes).length, connectors: Object.keys(doc.edges).length, layers: doc.layers.length }
  }, name)

/** The layer's own words of its going, without the way back, as Delete's one sentence holds them (src/model/layersLeft.ts). */
const layerWent = (name: string): string => `The layer “${name}” had nothing left on it and was removed.`

const deleted = (went: Parameters<typeof deletedSays>[0], leftEmpty = ''): RegExp => new RegExp(`^(${[deletedSays(went, '⌘Z', leftEmpty), deletedSays(went, 'Ctrl+Z', leftEmpty)].map((one) => one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`)
/** A deletion's sentence as the line prints it beside its own "Undo": without its last sentence, the way back, which the button says. */
const deletedBesideUndo = (went: Parameters<typeof deletedSays>[0], leftEmpty = ''): string => deletedSays(went, '⌘Z', leftEmpty).replace(/ ⌘Z brings (?:it|them) back\.$/, '')
/** The rows of "Said earlier", as the list shows them, top to bottom: each row's words. */
const rowsSaid = (page: Page): Promise<string[]> => page.locator(`${ROWS} .lean-said-list__words`).allInnerTexts()

/**
 * Laid before the page loads: from the page's first node on, every pop-up's node that was ever in the page (its
 * words), and what each live region of the page was told (the region's own name, and the words).
 */
function watchWhatIsSaid(): void {
  const seen = { popups: [] as string[], told: [] as { region: string; words: string }[] }
  ;(window as unknown as { __said: typeof seen }).__said = seen
  const regionOf = (node: Node): Element | null => (node instanceof Element ? node : node.parentElement)?.closest('[role="alert"], [role="status"], [role="log"], [aria-live]') ?? null
  const nameOf = (region: Element): string => region.getAttribute('data-testid') ?? `${region.getAttribute('role') ?? 'live'}.${String(region.className).split(' ')[0]}`
  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) {
        const words = (node.textContent ?? '').trim()
        const element = node instanceof Element ? node : null
        for (const toast of element ? [...(element.matches('.chrome-toast') ? [element] : []), ...element.querySelectorAll('.chrome-toast')] : []) seen.popups.push((toast.textContent ?? '').trim())
        const region = regionOf(node)
        // A region that comes with words in it, or words that come into a region.
        if (region && words !== '') seen.told.push({ region: nameOf(region), words })
      }
      if (change.type === 'characterData') {
        const region = regionOf(change.target)
        const words = (change.target.textContent ?? '').trim()
        if (region && words !== '') seen.told.push({ region: nameOf(region), words })
      }
    }
  }).observe(document, { childList: true, characterData: true, subtree: true })
}
const whatWasSaid = (page: Page) => page.evaluate(() => (window as unknown as { __said: { popups: string[]; told: { region: string; words: string }[] } }).__said)
/** In which regions a saying was told, each time it was. */
const toldOf = async (page: Page, words: string | RegExp): Promise<string[]> => (await whatWasSaid(page)).told.filter((one) => (typeof words === 'string' ? one.words === words : words.test(one.words))).map((one) => one.region)

const runIsReady = (page: Page) =>
  page.waitForFunction(
    () => {
      const run = window.__app?.factory?.useRun?.getState()
      return run?.status === 'ready' && run.run !== null
    },
    null,
    { timeout: 100_000 },
  )
/** A key that moves the playhead, and then the moment the run stands again somewhere else: looked for in every frame. */
async function toNextStop(page: Page, key: string): Promise<void> {
  const from = await page.evaluate(() => window.__app.factory.useRun.getState().time as number)
  await page.keyboard.press(key)
  await page.waitForFunction(
    (was) => {
      const state = window.__app.factory.useRun.getState()
      return !state.playing && state.time !== was
    },
    from,
    { timeout: 100_000 },
  )
}
/** With Observe open: a breakpoint set by its key on “Review agent”, and the run played to its second pause there (step 1's own road). */
async function playToTheStop(page: Page): Promise<void> {
  await runIsReady(page)
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const shape = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((one) => one.label === 'Review agent')!
    useUI.getState().select({ nodeIds: [shape.id], edgeIds: [] })
  })
  await page.keyboard.press('Alt+p')
  await toNextStop(page, PLAY_KEY)
  await toNextStop(page, PLAY_KEY)
  await expect(page.getByText(STOP).first()).toBeVisible()
  await viewAtRest(page)
}

test('Delete says what went, at the right of the place line, with the tick and “Undo”: no pop-up is in the page; “Undo” brings the shape and its connectors back and the right part is empty; the sentence stays when the history moves on, without its button; two shapes of one name are each said, each with its “Undo”; and where a delete took the last thing off a layer, one sentence says the shape and the layer, and “Undo” brings both back', { tag: '@smoke' }, async ({ page }) => {
  await page.addInitScript(watchWhatIsSaid)
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  await expect(page.locator(SAID)).toHaveCount(0)
  await expect(page.locator(EARLIER)).toHaveCount(0)
  const was = { shapes: await shapes(page), connectors: await connectors(page), with: (await shapeCalled(page, 'Dreaming')).connectors }
  await pressShape(page, 'Dreaming')
  await page.keyboard.press('Delete')
  const says = deleted({ name: 'Dreaming', shapes: 1, connectors: was.with })
  await expect(page.locator(WORDS)).toHaveText(deletedBesideUndo({ name: 'Dreaming', shapes: 1, connectors: was.with }))
  await expect(page.locator(SAID)).toHaveAttribute('data-tone', 'success')
  await expect(page.locator(`${SAID} > svg`)).toBeVisible()
  await expect(page.locator(UNDO)).toBeVisible()
  await expect(page.locator(POPUP)).toHaveCount(0)
  expect([await shapes(page), await connectors(page)]).toEqual([was.shapes - 1, was.connectors - was.with])
  await press(page, page.locator(UNDO))
  await expect(page.locator(SAID)).toHaveCount(0)
  expect([await shapes(page), await connectors(page)]).toEqual([was.shapes, was.connectors])
  // After the press the keyboard is on the drawing, as after the key.
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  await saidEarlierByMore(page)
  await expect(page.locator(ROWS)).toHaveCount(1)
  expect((await rowsSaid(page))[0]).toMatch(says)
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  // Delete again, then one arrow key on another shape: the sentence stands, and its button is gone.
  await pressShape(page, 'Dreaming')
  await page.keyboard.press('Delete')
  await expect(page.locator(UNDO)).toBeVisible()
  await pressShape(page, 'Review agent')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator(UNDO)).toHaveCount(0)
  await expect(page.locator(WORDS)).toHaveText(says)

  // Two shapes of one name, deleted one after the other: each is said, and each has its "Undo".
  const [first, second, alone] = await page.evaluate(() => {
    const { useDoc } = window.__app
    const layerId = useDoc.getState().doc.layers[0].id
    const twins = [0, 1].map(() => useDoc.getState().addNode({ layerId, kind: 'box', label: 'Twin' }) as string)
    const own = useDoc.getState().addLayer({ name: 'Only one' }) as string
    return [...twins, useDoc.getState().addNode({ layerId: own, kind: 'box', label: 'The one shape of a layer' }) as string]
  })
  const select = (id: string) => selectShape(page, id)
  const twin = deletedBesideUndo({ name: 'Twin', shapes: 1, connectors: 0 })
  await select(first)
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(twin)
  await expect(page.locator(UNDO)).toBeVisible()
  await select(second)
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(twin)
  await expect(page.locator(UNDO)).toBeVisible()
  expect(await shapes(page)).toBe(was.shapes)

  // The one shape of a layer: one sentence says the shape and the layer that went with it, and "Undo" beside it brings both back.
  const own = await onLayer(page, 'Only one')
  expect(own.on.map((shape) => shape.id)).toEqual([alone])
  await select(alone)
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(deletedBesideUndo({ name: 'The one shape of a layer', shapes: 1, connectors: 0 }, layerWent('Only one')))
  expect(await onLayer(page, 'Only one')).toEqual({ on: [], shapes: own.shapes - 1, connectors: own.connectors, layers: own.layers - 1 })
  await press(page, page.locator(UNDO))
  expect(await onLayer(page, 'Only one')).toEqual(own)
  await expect(page.locator(SAID)).toHaveCount(0)
  expect((await whatWasSaid(page)).popups, 'no pop-up’s node was ever in the page').toEqual([])
  expect(errors).toEqual([])
})

test('the last shape of a layer goes with its layer in one sentence and comes back with it by one “Undo”: the shapes of “People and channels” deleted one by one, each said with its “Undo”; the last one’s sentence says the shape and the layer; “Said earlier” holds one row of it and none of the layer alone; one press of “Undo” brings back the shape, its connectors and the layer, and so does Undo’s key, which the sentence names', async ({ page }) => {
  await page.addInitScript(watchWhatIsSaid)
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  const LAYER = 'People and channels'
  const was = await onLayer(page, LAYER)
  expect(was.on.length).toBeGreaterThan(1)
  const linesOf = (id: string) =>
    page.evaluate((shape) => (Object.values(window.__app.useDoc.getState().doc.edges) as Array<{ source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => edge.source.nodeId === shape || edge.target.nodeId === shape).length, id)
  for (const shape of was.on.slice(0, -1)) {
    const lines = await linesOf(shape.id)
    await selectShape(page, shape.id)
    await page.keyboard.press('Delete')
    await expect(page.locator(WORDS)).toHaveText(deletedBesideUndo({ name: shape.label, shapes: 1, connectors: lines }))
    await expect(page.locator(UNDO)).toBeVisible()
  }
  const [last] = was.on.slice(-1)
  const before = await onLayer(page, LAYER)
  expect([before.on, before.layers]).toEqual([[last], was.layers])
  const lines = await linesOf(last.id)
  const says = deleted({ name: last.label, shapes: 1, connectors: lines }, layerWent(LAYER))
  const besideUndo = deletedBesideUndo({ name: last.label, shapes: 1, connectors: lines }, layerWent(LAYER))
  const gone = { on: [], shapes: before.shapes - 1, connectors: before.connectors - lines, layers: before.layers - 1 }
  await selectShape(page, last.id)
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(besideUndo)
  await expect(page.locator(SAID)).toHaveAttribute('data-tone', 'success')
  await expect(page.locator(UNDO)).toBeVisible()
  await expect(page.locator(POPUP)).toHaveCount(0)
  expect(await onLayer(page, LAYER)).toEqual(gone)

  // "Said earlier": one row says the shape and the layer, and no row says the layer alone.
  await saidEarlierByMore(page)
  const rows = await rowsSaid(page)
  expect(rows).toHaveLength(was.on.length)
  expect(rows.filter((row) => row.includes(LAYER))).toEqual([expect.stringMatching(says)])
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  // One press brings back the shape, its connectors and the layer: both steps of the history.
  await press(page, page.locator(UNDO))
  await expect(page.locator(SAID)).toHaveCount(0)
  expect(await onLayer(page, LAYER)).toEqual(before)

  // Undo's key does what the press does.
  await selectShape(page, last.id)
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(besideUndo)
  expect(await onLayer(page, LAYER)).toEqual(gone)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.locator(SAID)).toHaveCount(0)
  expect(await onLayer(page, LAYER)).toEqual(before)
  expect((await whatWasSaid(page)).popups, 'no pop-up’s node was ever in the page').toEqual([])
  expect(errors).toEqual([])
})

test('four files that cannot be opened and then a save: the right part reads the fifth, “Said earlier” wears 4; opened, “Not read yet” leads with the four, then the save, each whole; “Copy” puts a row’s words on the clipboard; closed and opened again the number and the heading are gone and five rows stand', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  for (const n of [1, 2, 3, 4]) {
    const chooser = page.waitForEvent('filechooser')
    // A scripted browser closes a dialog by itself until the page has had the word to hand it over: the page answers the view's rest after it.
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+o')
    await (await chooser).setFiles({ name: `notes-${n}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`These are notes, number ${n}.`) })
    await expect(page.locator(WORDS)).toHaveText(new RegExp(`^“notes-${n}\\.txt” is not a Superglass diagram\\.`))
    await expect(page.locator(SAID)).toHaveAttribute('data-tone', 'error')
  }
  await expect(page.locator(EARLIER)).toHaveText(`${SAID_EARLIER} 3`)
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('ControlOrMeta+s')])
  expect(download.suggestedFilename()).toMatch(/\.superglass\.json$/)
  await expect(page.locator(WORDS)).toHaveText(/^Downloaded “.+\.superglass\.json”\.$/)
  await expect(page.locator(EARLIER)).toHaveText(`${SAID_EARLIER} 4`)
  await expect(page.locator(EARLIER)).toHaveAttribute('data-unread', 'error')
  await expect(page.locator(POPUP)).toHaveCount(0)
  await press(page, page.locator(EARLIER))
  await expect(page.locator(`${LIST} h3`)).toHaveText(NOT_READ_YET)
  await expect(page.locator(ROWS)).toHaveCount(5)
  const rows = await rowsSaid(page)
  expect(rows.slice(0, 4).map((row) => row.split(' ')[0])).toEqual(['“notes-4.txt”', '“notes-3.txt”', '“notes-2.txt”', '“notes-1.txt”'])
  expect(rows[4]).toMatch(/^Downloaded “.+\.superglass\.json”\.$/)
  // Whole: a row's words are not cut, on as many lines as they need.
  for (const row of await page.locator(`${ROWS} .lean-said-list__words`).all()) expect(await row.evaluate((words) => words.scrollWidth <= words.clientWidth + 1)).toBe(true)
  await press(page, page.locator(ROWS).nth(1).locator('button'))
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(rows[1])
  await press(page, page.locator(EARLIER))
  await expect(page.locator(LIST)).toHaveCount(0)
  await expect(page.locator(EARLIER)).toHaveText(SAID_EARLIER)
  await saidEarlierByMore(page)
  await expect(page.locator(`${LIST} h3`)).toHaveCount(0)
  await expect(page.locator(ROWS)).toHaveCount(5)
  expect((await rowsSaid(page))[0]).toMatch(/^Downloaded /)
  expect(errors).toEqual([])
})

test('where the place line is not on the screen a message is a pop-up, as in the classic UI: “The interface is hidden…” for as long as the interface is hidden, and back at the line no pop-up stays and the right part says what it said before; in the distraction-free build a message pops, and the mode’s end is said at the right in the simple UI’s words; the keys of presenting pop, and after Escape the lines stand with no pop-up', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  await say(page, 'Text size: large.')
  await expect(page.locator(WORDS)).toHaveText('Text size: large.')
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(PLACE)).toHaveCount(0)
  // It waits for the interface to come back: it is the one thing on the screen that says how.
  await expect(popup(page, /^The interface is hidden/)).toHaveAttribute('data-sticky', '')
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(PLACE)).toBeVisible()
  await expect(page.locator(`${POPUP}:not([data-leaving])`)).toHaveCount(0)
  await expect(page.locator(WORDS)).toHaveText('Text size: large.')

  // The distraction-free build has the two lines of words away: a message pops there.
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(PLACE)).toHaveCount(0)
  await say(page, 'Copied to the clipboard.')
  await expect(popup(page, 'Copied to the clipboard.')).toBeVisible()
  // Another view's key ends the mode: its sentence is the line's, in the simple UI's words.
  await page.keyboard.press('Shift+4')
  await expect(page.locator(PLACE)).toBeVisible()
  await expect(page.locator(WORDS)).toHaveText('Distraction-free build has ended.')
  await expect(page.locator(`${POPUP}:not([data-leaving])`)).toHaveCount(0)

  // Presenting shows the stage alone: its keys are a pop-up; Escape brings the lines back and leaves no pop-up.
  await viewAtRest(page)
  await page.keyboard.press('Shift+5')
  await expect(popup(page, /^Presenting\./)).toBeVisible()
  await expect(page.locator(PLACE)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator(PLACE)).toBeVisible()
  await expect(page.locator(`${POPUP}:not([data-leaving])`)).toHaveCount(0)
  await expect(page.locator(WORDS)).toHaveText('Distraction-free build has ended.')
  expect(errors).toEqual([])
})

test('what the page’s live regions were told holds each saying once for each time it was said: a delete by the line; a refusal said twice, told twice; the first switch in a page by the pop-ups’ list and a later one by the line; “The interface is hidden…” by the pop-ups’ list', async ({ page }) => {
  await page.addInitScript(watchWhatIsSaid)
  const errors = await opened(page, BUILD)
  // The first switch in a page: the folder is fetched at the press, and for that time the sentence is a pop-up.
  await switchTo(page, 'simple')
  await expect(page.locator(WORDS)).toHaveText(new RegExp(`^${NOW_SIMPLE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
  const whole = (await page.locator(WORDS).textContent())!
  expect((await toldOf(page, whole)).length, 'what is said at the first switch is told once').toBe(1)
  await switchTo(page, 'classic')
  await expect(popup(page, NOW_CLASSIC)).toBeVisible()
  await switchTo(page, 'simple')
  await expect(page.locator(WORDS)).toHaveText(NOW_SIMPLE_AGAIN)
  await expect.poll(() => toldOf(page, NOW_SIMPLE_AGAIN)).toEqual(['lean-said-status'])
  expect(await toldOf(page, NOW_CLASSIC)).toEqual(['log.chrome-toasts'])

  await pressShape(page, 'Dreaming')
  const went = (await shapeCalled(page, 'Dreaming')).connectors
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(deletedBesideUndo({ name: 'Dreaming', shapes: 1, connectors: went }))
  await expect.poll(() => toldOf(page, deleted({ name: 'Dreaming', shapes: 1, connectors: went }))).toEqual(['lean-said-status'])

  // A refusal said twice, the second time once the store has let go of the first: told twice, and an error interrupts.
  const refusal = 'No work arrives at a breakpoint after this moment.'
  await say(page, refusal, 'error')
  await expect.poll(() => toldOf(page, refusal)).toEqual(['lean-said-alert'])
  await page.waitForFunction((words) => !(window.__app.useUI.getState().toasts as Array<{ message: string }>).some((one) => one.message === words), refusal, { timeout: 20_000 })
  await say(page, refusal, 'error')
  await expect.poll(() => toldOf(page, refusal)).toEqual(['lean-said-alert', 'lean-said-alert'])

  // The interface hidden: the pop-ups' list says it, and the line never does.
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(popup(page, /^The interface is hidden/)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(page.locator(PLACE)).toBeVisible()
  expect(await toldOf(page, /^The interface is hidden/)).toEqual(['log.chrome-toasts'])
  // Nothing is told more often than it was said.
  const told = (await whatWasSaid(page)).told.filter((one) => /^(lean-said-|log\.|alert\.)/.test(one.region))
  const counts = new Map<string, number>()
  for (const one of told) counts.set(one.words, (counts.get(one.words) ?? 0) + 1)
  expect([...counts.entries()].filter(([words, times]) => times > (words === refusal ? 2 : 1))).toEqual([])
  expect(errors).toEqual([])
})

test('at a breakpoint a chip of the place line says the stop’s own sentence, with how the values are found and “Continue”, and no message is said; a refusal there stands at the right and the chip stands; with the interface hidden the stop is a pop-up, and back at the line the chip alone; “Continue” plays on and the chip goes; in the classic UI the same road says the stop as a pop-up', async ({ page }) => {
  const errors = await opened(page, `${OBSERVE}&shell=lean`)
  await expect(page.locator(PLACE)).toBeVisible()
  await playToTheStop(page)
  const stop = page.locator(chip('stop'))
  await expect(stop.locator('.lean-chip__words')).toHaveText(STOP)
  // Until the values of a stop were seen once, how they are found follows the stop's sentence.
  await expect(stop.locator('.lean-chip__more')).toHaveText(/^\S+ .+\.$/)
  const chipSays = `${await stop.locator('.lean-chip__words').innerText()} ${await stop.locator('.lean-chip__more').innerText()}`
  await expect(stop.locator('button')).toHaveText(CONTINUE)
  await expect(page.locator(POPUP)).toHaveCount(0)
  expect((await held(page)).filter((message) => STOP.test(message))).toEqual([])
  // A deed that is refused there: the refusal stands at the right, and the stop stays in sight.
  await say(page, 'No work arrives at a breakpoint after this moment.')
  await expect(page.locator(WORDS)).toHaveText('No work arrives at a breakpoint after this moment.')
  await expect(stop.locator('.lean-chip__words')).toHaveText(STOP)
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(popup(page, STOP)).toBeVisible()
  // The chip said the stop's own message, to the letter of what the app says where no line stands.
  expect(await popup(page, STOP).locator('.chrome-toast__text').innerText()).toBe(chipSays)
  await page.keyboard.press('ControlOrMeta+\\')
  await expect(stop.locator('.lean-chip__words')).toHaveText(STOP)
  await expect(page.locator(`${POPUP}:not([data-leaving])`)).toHaveCount(0)
  expect((await held(page)).filter((message) => STOP.test(message))).toEqual([])
  // "Continue" plays on: watched in the page from before the press, the chip is gone while the run plays.
  await page.evaluate((selector) => {
    const seen = { gone: false }
    ;(window as unknown as { __chip: typeof seen }).__chip = seen
    new MutationObserver(() => {
      if (document.querySelector(selector) === null) seen.gone = true
    }).observe(document.body, { childList: true, subtree: true })
  }, chip('stop'))
  await press(page, stop.locator('button'))
  await expect.poll(() => page.evaluate(() => (window as unknown as { __chip: { gone: boolean } }).__chip.gone)).toBe(true)
  expect(errors).toEqual([])

  // The classic UI, in a browser that kept nothing: the stop is a message over the drawing, as it was.
  await page.evaluate((key) => window.localStorage.removeItem(key), KEY)
  await page.goto(`/?${OBSERVE}`)
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await viewsHaveSaid(page)
  await inClassicUI(page)
  await playToTheStop(page)
  await expect(popup(page, STOP)).toBeVisible()
  await expect(page.locator(PLACE)).toHaveCount(0)
})

test('“show only” is said by a chip of the place line and not by a bar on the drawing: three shapes kept, the chip counts the rest and the right part says the deed’s sentence; “See all” shows every shape and the chip goes; in the classic UI the same road shows the bar on the drawing', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  const total = await shapes(page)
  const keepThree = () =>
    page.evaluate(() => {
      const { useDoc, useUI } = window.__app
      useUI.getState().select({ nodeIds: Object.keys(useDoc.getState().doc.nodes).slice(0, 3), edgeIds: [] })
    })
  await keepThree()
  await page.keyboard.press('Alt+q')
  const notShownChip = page.locator(chip('not-shown'))
  await expect(notShownChip.locator('.lean-chip__words')).toHaveText(notShown(3, total, 0))
  await expect(notShownChip.locator('button')).toHaveText(SEE_ALL)
  await expect(page.locator(BAR)).toHaveCount(0)
  await expect(page.locator(POPUP)).toHaveCount(0)
  // What the deed said stands at the right, in the app's own words.
  const [said] = await held(page)
  expect(said).toBeTruthy()
  await expect(page.locator(WORDS)).toHaveText(said)
  await press(page, notShownChip.locator('button'))
  await expect(notShownChip).toHaveCount(0)
  expect(await page.evaluate(() => window.__app.useUI.getState().shownNodeIds)).toBeNull()
  expect(errors).toEqual([])

  await switchTo(page, 'classic')
  await keepThree()
  await page.keyboard.press('Alt+q')
  await expect(page.locator(BAR)).toBeVisible()
  await expect(page.locator(chip('not-shown'))).toHaveCount(0)
})

test('the switch says where the person is at the right of the place line: whole at the first switch in a page, with no pop-up left once the lines have come, and whole at a rest of the pointer; the way back says its sentence as a pop-up; a later switch says its two sentences at the right at once, and no pop-up of them is in the page in any frame; an error that stood at the right goes back with the person, as a pop-up of the classic UI', async ({ page }) => {
  await page.addInitScript(watchWhatIsSaid)
  const errors = await opened(page, BUILD)
  await inClassicUI(page)
  await switchTo(page, 'simple')
  const words = page.locator(WORDS)
  await expect(words).toHaveText(new RegExp(`^${NOW_SIMPLE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} .+ ${WAY_BACK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
  await expect(page.locator(POPUP)).toHaveCount(0)
  await expect(page.locator(SAID)).toHaveAttribute('data-new', '')
  const whole = (await words.textContent())!
  expect(whole.length, 'the whole sentence against its first and last alone').toBeGreaterThan(NOW_SIMPLE_AGAIN.length)
  // At a rest of the pointer: the whole sentence.
  const [x, y, width, height] = await box(words)
  await page.mouse.move(x + 20, y + height + 60, { steps: 2 })
  await page.mouse.move(x + Math.min(40, width / 2), y + height / 2, { steps: 4 })
  await expect(page.locator('.k-tooltip').last()).toContainText(whole)
  await page.mouse.move(640, 400, { steps: 3 })

  await switchTo(page, 'classic')
  await expect(popup(page, NOW_CLASSIC)).toBeVisible()
  const before = (await whatWasSaid(page)).popups.length
  await switchTo(page, 'simple')
  await expect(words).toHaveText(NOW_SIMPLE_AGAIN)
  await expect(page.locator(POPUP)).toHaveCount(0)
  expect((await whatWasSaid(page)).popups.slice(before).filter((one) => one.includes(NOW_SIMPLE)), 'no pop-up of the switch’s sentence at a later switch, in any frame').toEqual([])

  // An error that stands at the right goes with the person: a pop-up of the classic UI, beside the way back's sentence.
  await say(page, 'This diagram could not be saved to the workspace.', 'error')
  await expect(words).toHaveText('This diagram could not be saved to the workspace.')
  await expect(page.locator(SAID)).toHaveAttribute('data-tone', 'error')
  await switchTo(page, 'classic')
  await expect(popup(page, 'This diagram could not be saved to the workspace.')).toBeVisible()
  await expect(popup(page, NOW_CLASSIC)).toBeVisible()
  expect(errors).toEqual([])
})

test('while a dialog is open a message pops over the dialog, as in the classic UI, whole inside the window; when the dialog closes no pop-up stays, the right part says the error, and a message that was pressed away is a row and not at the right', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  await page.keyboard.press('ControlOrMeta+e')
  const dialog = page.locator('[role="dialog"][aria-modal="true"]')
  await expect(dialog).toBeVisible()
  await say(page, 'The picture is too large to copy.', 'error')
  await say(page, 'The picture could not be written.', 'error')
  const pressed = popup(page, 'The picture is too large to copy.')
  const error = popup(page, 'The picture could not be written.')
  await expect(pressed).toBeVisible()
  await expect(error).toBeVisible()
  await expect(page.locator(SAID)).toHaveCount(0)
  // Each is whole inside the window, where the pop-ups' own rule puts it: above the dialog's top edge, or at the window's top where the dialog leaves no room.
  const [, top] = await box(dialog)
  for (const one of [pressed, error]) {
    const [x, y, wide, tall] = await box(one)
    expect(x >= 0 && y >= 0 && x + wide <= 1280 && y + tall <= 720, 'a pop-up is whole inside the window').toBe(true)
    expect(y + tall <= top + 0.5 || y < 80, 'a pop-up stands above the dialog’s top edge, or at the window’s top').toBe(true)
  }
  // One of them is pressed away by its cross, the one part of a message that takes a press.
  await press(page, pressed.locator('.chrome-toast__close'))
  await expect(pressed).toHaveCount(0)
  await expect(error).toBeVisible()
  // The dialog is closed by its key: the keyboard is inside it.
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator(`${POPUP}:not([data-leaving])`)).toHaveCount(0)
  await expect(page.locator(WORDS)).toHaveText('The picture could not be written.')
  // What was pressed away was read: it is a row, it is not counted, and it does not come to the right.
  await expect(page.locator(EARLIER)).toHaveText(SAID_EARLIER)
  await saidEarlierByMore(page)
  expect(await rowsSaid(page)).toEqual(['The picture could not be written.', 'The picture is too large to copy.'])
  expect(errors).toEqual([])
})

test('the round of the window’s parts stops at the place line after the top line, on “Undo” where it stands, and at no rail after it; on round it reaches the foot of the window and comes back to the drawing; in the classic UI the round has no such stop', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  /** Where the keyboard is: the cell of the window it is in, or the drawing. */
  const where = () =>
    page.evaluate(() => {
      const active = document.activeElement
      if (!active || active === document.body) return 'the drawing'
      const cell = active.closest('.app__top, .app__strip, .app__rail, .app__overlay, .app__dock, .app__side, .app__status')
      return cell ? String(cell.className).split(' ')[0] : 'elsewhere'
    })
  /** One step of the round, by its chord, and where the keyboard then is. */
  const round = async (): Promise<string> => {
    const was = await page.evaluate(() => document.activeElement)
    await page.keyboard.press('Alt+ControlOrMeta+.')
    await page.waitForFunction((before) => document.activeElement !== before || document.activeElement === document.body, was)
    await settled(page)
    return where()
  }
  await pressShape(page, 'Dreaming')
  await page.keyboard.press('Delete')
  await expect(page.locator(UNDO)).toBeVisible()
  expect(await where()).toBe('the drawing')
  expect(await round()).toBe('app__top')
  expect(await round()).toBe('app__strip')
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-command'))).toBe('edit.undo')
  const rest: string[] = []
  for (let n = 0; n < 8 && rest[rest.length - 1] !== 'the drawing'; n++) rest.push(await round())
  expect(rest.slice(-2)).toEqual(['app__status', 'the drawing'])
  expect(rest).not.toContain('app__strip')
  expect(rest, 'the simple UI has no rail to stop at').not.toContain('app__rail')
  expect(errors).toEqual([])

  await switchTo(page, 'classic')
  await page.mouse.move(640, 400)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const classic: string[] = []
  for (let n = 0; n < 10 && classic[classic.length - 1] !== 'the drawing'; n++) classic.push(await round())
  expect(classic[0]).toBe('app__top')
  expect(classic).not.toContain('app__strip')
  expect(classic.slice(-2)).toEqual(['app__status', 'the drawing'])
})

test('the classic UI’s messages are what they were, in a browser that kept nothing and again after a switch there and back (a guard): a message is a pop-up over the drawing, four errors stand at once, “Show recent messages” brings them back, and Delete says nothing', async ({ page }) => {
  const errors = await opened(page, BUILD)
  /** Every message that waits to be dismissed is pressed away, each by its own press. */
  const pressAway = () => page.evaluate((selector) => document.querySelectorAll<HTMLElement>(selector).forEach((toast) => toast.click()), `${POPUP}[data-sticky]:not([data-leaving])`)
  const asItWas = async (when: string): Promise<void> => {
    await inClassicUI(page)
    for (const one of await held(page)) await page.evaluate((words) => window.__app.useUI.getState().toasts.filter((toast: { message: string }) => toast.message === words).forEach((toast: { id: number }) => window.__app.useUI.getState().dismissToast(toast.id)), one)
    await expect(page.locator(`${POPUP}:not([data-leaving])`), when).toHaveCount(0)
    await say(page, `A message of the classic UI, ${when}.`)
    const message = popup(page, `A message of the classic UI, ${when}.`)
    await expect(message, when).toBeVisible()
    // Over the drawing, at its foot: inside the stage's box, in its lower half.
    const [, stageTop, , stageHeight] = await box(page.locator('[data-testid="stage"]'))
    const [, y, , tall] = await box(message)
    expect(y > stageTop + stageHeight / 2 && y + tall <= stageTop + stageHeight, `${when}: at the drawing’s foot`).toBe(true)
    for (const n of [1, 2, 3, 4]) await say(page, `Error ${n}, ${when}.`, 'error')
    await expect(page.locator(`${POPUP}[data-sticky]:not([data-leaving])`), when).toHaveCount(4)
    await page.keyboard.press('Escape')
    await pressAway()
    await expect(page.locator(`${POPUP}:not([data-leaving])`), when).toHaveCount(0)
    await page.evaluate(() => window.__app.runCommand('help.messages'))
    await expect(page.locator(`${POPUP}[data-sticky]:not([data-leaving])`), when).toHaveCount(4)
    await pressAway()
    // Delete says nothing in the classic UI.
    const before = await held(page)
    await pressShape(page, 'Dreaming')
    await page.keyboard.press('Delete')
    expect(await held(page), when).toEqual(before)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(page.locator(PLACE), when).toHaveCount(0)
  }
  await asItWas('in a browser that kept nothing')
  // The status bar's children, each with its words and its box: the same after a switch there and back.
  const bar = () =>
    page.locator('.app__status').evaluate((cell) =>
      [...cell.querySelectorAll<HTMLElement>('.chrome-status, .chrome-status__hint, .chrome-status__facts > *')].map((part) => {
        const at = part.getBoundingClientRect()
        return `${String(part.className).split(' ')[0]} | ${part.innerText.trim()} | ${[at.x, at.y, at.width, at.height].map((n) => Math.round(n * 10) / 10).join(' ')}`
      }),
    )
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
  await page.mouse.move(640, 300, { steps: 3 })
  await viewAtRest(page)
  const stood = await bar()
  expect(stood.length, 'the classic status bar’s parts').toBeGreaterThan(5)
  await switchTo(page, 'simple')
  await switchTo(page, 'classic')
  await page.mouse.move(640, 300, { steps: 3 })
  await viewAtRest(page)
  expect(await bar(), 'the classic status bar after a switch there and back').toEqual(stood)
  await asItWas('after a switch there and back')
  expect(errors).toEqual([])
})

test('a lesson runs in the classic UI though this browser keeps the simple one (a guard): a message is a pop-up, no place line is in the page, and the page asks for no file of the two lines’ folder nor of the table of rewordings', async ({ page }) => {
  const asked: string[] = []
  await page.route(/\.(js|css|ts|tsx)(\?.*)?$/, async (route) => {
    const url = route.request().url()
    // On the development server a file is named by its place; on a built copy by what it holds: the folder's own words.
    if (/\/src\/ui\/lean\/|\/src\/factory\/words\/(leanLines|reworded)/.test(url)) asked.push(url)
    if (!/\/assets\//.test(url)) return route.continue()
    const response = await route.fetch()
    if ((await response.text()).includes(PLACE_SAYS.observe)) asked.push(url)
    return route.fulfill({ response })
  })
  await page.addInitScript((key) => window.localStorage.setItem(key, 'lean'), KEY)
  const errors = await openApp(page, 'tutorial=firstSteps')
  await inClassicUI(page)
  await expect(page.locator('.chrome-status')).toBeVisible()
  await say(page, 'Said in a lesson.')
  await expect(popup(page, 'Said in a lesson.')).toBeVisible()
  await expect(page.locator(PLACE)).toHaveCount(0)
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

test('a load that has something to say: with a kept drawing that cannot be read, the start’s sentence stands at the right of the place line in the first frame that holds the lines, in the simple UI’s words; no pop-up’s node was ever in the page, and the line’s region was told it; the same where the folder’s script is held back', async ({ page }) => {
  const SAYS = /^The diagram kept in this browser is damaged and could not be opened, so it was set aside\./
  await page.addInitScript(watchWhatIsSaid)
  await page.addInitScript(() => {
    window.localStorage.setItem('superglass.autosave.v1', '{ this is no drawing')
    // The first frame that holds the place line: what stands at its right then.
    const first = { right: null as string | null }
    ;(window as unknown as { __first: typeof first }).__first = first
    const look = (): void => {
      const line = document.querySelector('[data-testid="lean-place"]')
      if (line) first.right = line.querySelector('.lean-said__words')?.textContent ?? ''
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const loaded = async (how: string): Promise<void> => {
    const errors = await openApp(page, 'shell=lean&mode=2d')
    await expect(page.locator(PLACE)).toBeVisible()
    await expect(page.locator(WORDS), how).toHaveText(SAYS)
    await expect(page.locator(SAID), how).toHaveAttribute('data-tone', 'error')
    expect(await page.evaluate(() => (window as unknown as { __first: { right: string | null } }).__first.right), `${how}: in the first frame`).toMatch(SAYS)
    // The simple UI's words: the road through the menu is by "Menu".
    await expect(page.locator(WORDS), how).toHaveText(/Menu, File, Download the diagram that could not be opened\.$/)
    expect((await whatWasSaid(page)).popups, `${how}: no pop-up’s node was ever in the page`).toEqual([])
    await expect.poll(() => toldOf(page, SAYS), how).toEqual(['lean-said-alert'])
    expect(errors).toEqual([])
  }
  await loaded('by a load')
  // The folder's script held back by this case's own route: the page is drawn when it has come, and says the same.
  let heldBack = 0
  await page.route(/\.(js|ts|tsx)(\?.*)?$/, async (route) => {
    const url = route.request().url()
    const response = /\/assets\//.test(url) ? await route.fetch() : null
    const folder = /\/src\/ui\/lean\/index\.ts/.test(url) || (response !== null && (await response.text()).includes(PLACE_SAYS.observe))
    if (folder) {
      heldBack += 1
      await new Promise((resolve) => setTimeout(resolve, 8000))
    }
    return response ? route.fulfill({ response }) : route.continue()
  })
  await page.evaluate(() => window.localStorage.setItem('superglass.autosave.v1', '{ this is no drawing'))
  await loaded('with the folder’s script held back')
  expect(heldBack).toBeGreaterThan(0)
})

test('a load that has something to say, the folder’s script held back for longer than any message lives: after twelve seconds the start’s sentence of a kept drawing that cannot be read stands at the right of the place line in the first frame that holds the lines, as an error; no pop-up’s node was ever in the page, and the line’s region was told it once', async ({ page }) => {
  const SAYS = /^The diagram kept in this browser is damaged and could not be opened, so it was set aside\./
  await page.addInitScript(watchWhatIsSaid)
  await page.addInitScript(() => {
    window.localStorage.setItem('superglass.autosave.v1', '{ this is no drawing')
    // The first frame that holds the place line: what stands at its right then.
    const first = { right: null as string | null }
    ;(window as unknown as { __first: typeof first }).__first = first
    const look = (): void => {
      const line = document.querySelector('[data-testid="lean-place"]')
      if (line) first.right = line.querySelector('.lean-said__words')?.textContent ?? ''
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  // Twelve seconds: the longest that the store keeps a message of any length.
  let heldBack = 0
  await page.route(/\.(js|ts|tsx)(\?.*)?$/, async (route) => {
    const url = route.request().url()
    const response = /\/assets\//.test(url) ? await route.fetch() : null
    const folder = /\/src\/ui\/lean\/index\.ts/.test(url) || (response !== null && (await response.text()).includes(PLACE_SAYS.observe))
    if (folder) {
      heldBack += 1
      await new Promise((resolve) => setTimeout(resolve, 12000))
    }
    return response ? route.fulfill({ response }) : route.continue()
  })
  const errors = await openApp(page, 'shell=lean&mode=2d')
  expect(heldBack).toBeGreaterThan(0)
  await expect(page.locator(PLACE)).toBeVisible()
  await expect(page.locator(WORDS)).toHaveText(SAYS)
  await expect(page.locator(SAID)).toHaveAttribute('data-tone', 'error')
  expect(await page.evaluate(() => (window as unknown as { __first: { right: string | null } }).__first.right), 'in the first frame').toMatch(SAYS)
  await expect(page.locator(WORDS)).toHaveText(/Menu, File, Download the diagram that could not be opened\.$/)
  expect((await whatWasSaid(page)).popups, 'no pop-up’s node was ever in the page').toEqual([])
  await expect.poll(() => toldOf(page, SAYS)).toEqual(['lean-said-alert'])
  expect(errors).toEqual([])
})

test('a saying is new, then quiet: while new it wears a plate, the raised ground, and after its reading time the line’s own; an error keeps its plate; the same refusal said again once the store has let go of it wears the plate again; of two sayings in one turn the second stands and “Said earlier” wears 1', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await expect(page.locator(PLACE)).toBeVisible()
  const ground = () => page.locator(SAID).evaluate((saying) => getComputedStyle(saying).backgroundColor)
  const line = await page.locator(PLACE).evaluate((place) => getComputedStyle(place).backgroundColor)
  const refusal = 'A refusal of forty letters, said by hand.'
  await say(page, refusal)
  await expect(page.locator(SAID)).toHaveAttribute('data-new', '')
  const plate = await ground()
  expect(plate).not.toBe(line)
  expect(plate).not.toBe('rgba(0, 0, 0, 0)')
  // Its reading time is its own clock's: four seconds for forty letters; waited for by what is drawn.
  await expect(page.locator(`${SAID}:not([data-new])`)).toBeVisible({ timeout: 12_000 })
  expect(await ground()).toBe('rgba(0, 0, 0, 0)')
  await expect(page.locator(WORDS)).toHaveText(refusal)
  // Said again once the store has let go of it: a plate again.
  await page.waitForFunction((words) => !(window.__app.useUI.getState().toasts as Array<{ message: string }>).some((one) => one.message === words), refusal, { timeout: 20_000 })
  await say(page, refusal)
  await expect(page.locator(SAID)).toHaveAttribute('data-new', '')
  expect(await ground()).toBe(plate)
  // An error keeps its plate, in the warning's tone.
  await say(page, 'An error of forty letters, said by a hand.', 'error')
  await expect(page.locator(SAID)).toHaveAttribute('data-tone', 'error')
  await expect(page.locator(SAID)).toHaveAttribute('data-new', '')
  expect(await ground()).not.toBe('rgba(0, 0, 0, 0)')
  // Two sayings in one turn: the second stands, and the first, which never stood in sight, is counted.
  await page.evaluate(() => {
    const { toast } = window.__app.useUI.getState()
    toast('The first of two.')
    toast('The second of two.')
  })
  await expect(page.locator(WORDS)).toHaveText('The second of two.')
  await expect(page.locator(EARLIER)).toHaveText(`${SAID_EARLIER} 2`)
  await expect(page.locator(EARLIER)).toHaveAttribute('data-unread', 'error')
  expect(errors).toEqual([])
})

test('in the simple interface a person stops their agent from the sign over the diagram, whatever stands in front: “Stop the agent” in its card, then “Stopping the agent”, then “Agent was stopped”; every request under /api is answered in the page, and the agent asked is the stand-in’s', async ({ page }) => {
  const server = await standInServer(page)
  // Laid after the house's stand-in, so asked first: every address under /api passes here and is counted; one chat's
  // stream leaves its turn open (the stand-in ends every turn at once) until the turn is stopped.
  const through: string[] = []
  let open = 0
  let stopped = false
  // The stop is asked at once; the stream says that the turn has ended only when this case lets it.
  let ended = false
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      through.push(`${method} ${pathname}`)
      const chat = /^\/api\/agent\/chats\/([^/]+)(\/.*)?$/.exec(pathname)
      if (!chat) return route.fallback()
      const [, chatId, rest = ''] = chat
      if (rest === '/turns' && method === 'POST') open += 1
      if (rest === '/events' && open > 0) {
        const events = ['retry: 300\n\n', `event: hello\ndata: ${JSON.stringify({ chatId, running: stopped && ended ? null : open, turns: open })}\n\n`]
        if (stopped && ended) events.push(`event: done\ndata: ${JSON.stringify({ turn: open, seq: 2, ok: false, stopped: true })}\n\n`)
        return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
      }
      if (rest === '/turn' && method === 'DELETE') {
        stopped = true
        return route.fulfill({ json: { chatId, turn: open, stopped: true } })
      }
      return route.fallback()
    },
  )
  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/')) asked.push(`${request.method()} ${pathname}`)
  })
  // The chat of a drawing in the stand-in's workspace, by the classic UI's own road (which lays a made microphone and no real recogniser); one sentence typed into its box.
  await madeMicrophone(page)
  const errors = await openOnWorkspaceDiagram(page)
  await page.locator('[data-agent-message]').fill('Say one thing.')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.asked).toEqual(['Say one thing.'])
  await switchTo(page, 'simple')
  const says = page.locator(`${AGENT_SIGN} .agent-sign__words`)
  await expect(says).toHaveText(SIGN_SAYS.working)
  await expect(page.locator(`${PLACE} .lean-chip`)).toHaveCount(0)
  // The side panel's key takes the chat away, or brings the panel: the sign stands whatever stands in front.
  const sideAway = () => root(page).evaluate((app) => app.classList.contains('app--no-side'))
  const was = await sideAway()
  await page.keyboard.press('Alt+\\')
  await expect.poll(sideAway).toBe(!was)
  await expect(says).toHaveText(SIGN_SAYS.working)
  // The card is folded until asked: a press on the sign, then the button, which says the command's own title.
  const stop = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'agent.stop')!.title)
  await expect(page.locator(AGENT_STOP)).toHaveCount(0)
  await press(page, page.locator(`${AGENT_SIGN} .agent-sign__row`))
  await expect(page.locator(AGENT_STOP)).toHaveText(stop)
  await press(page, page.locator(AGENT_STOP))
  await expect(says).toHaveText(SIGN_SAYS.stopping)
  await expect(page.locator(AGENT_STOP)).toHaveText(stop)
  await expect(page.locator(AGENT_STOP)).toBeDisabled()
  ended = true
  await expect(says).toHaveText(SIGN_SAYS.stopped, { timeout: 20_000 })
  await expect(page.locator(AGENT_STOP)).toHaveCount(0)
  // No request under /api left the page: each one the page made passed the routes above, which answer every one.
  expect(asked.filter((one) => !through.includes(one))).toEqual([])
  expect(server.turns.map((turn) => [turn.message, turn.harness ?? 'stand-in'])).toEqual([['Say one thing.', 'stand-in']])
  expect(errors).toEqual([])
})

test('Basic, by Shift+0: the place line says the drawing’s counts and no sentence, the foot line stands and the stage keeps the room’s width and height; a delete is said at the right, and the line then ends in “More”', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await page.mouse.move(640, 360)
  await page.keyboard.press('Shift+0')
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  await viewAtRest(page)
  await expect(page.locator(`${PLACE} .lean-place__says`)).toHaveCount(0)
  await expect(page.locator(`${PLACE} .lean-place__counts`)).toHaveText(`${await shapes(page)} shapes, ${await connectors(page)} connectors.`)
  await expect(page.locator(`${FOOT} ${SWITCH}`)).toHaveText(TO_CLASSIC)
  expect((await box(page.locator(STAGE))).slice(2), 'the stage’s width and height').toEqual([1280, 544])
  const went = await shapeCalled(page, 'Dreaming')
  await pressShape(page, 'Dreaming')
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(deletedBesideUndo({ name: 'Dreaming', shapes: 1, connectors: went.connectors }))
  await expect(page.locator(UNDO)).toBeVisible()
  await expect(page.locator(POPUP)).toHaveCount(0)
  // The line ends in "More": nothing of it stands further right, and the button is whole in the window; "Said earlier" is not in the line, for nothing waits to be read.
  await expect(page.locator(EARLIER)).toBeHidden()
  const ends = await page.locator(PLACE).evaluate((line) => {
    const parts = [...line.querySelectorAll<HTMLElement>('button, .lean-said__words, .lean-place__says, .lean-place__counts')].filter((one) => one.getClientRects().length > 0)
    const last = parts.sort((a, b) => a.getBoundingClientRect().right - b.getBoundingClientRect().right).pop()!
    return [last.closest('[data-testid]')?.getAttribute('data-testid'), last.getBoundingClientRect().right <= window.innerWidth]
  })
  expect(ends).toEqual(['lean-more', true])
  expect(errors).toEqual([])
})

test('the foot line, control by control: “Fit” says the zoom, keeps its box from a zoom of one figure to one of three, and fits; “3D” turns the view, stands lit in both themes, and turns it back; “Find” opens the list of commands, where Enter on a shape’s row and Enter again land the shape; the example by its link is “Changes will not be kept” in words and no control; after one arrow key on a shape the badge “Not kept: save to a file” stands in the foot line, no warning in the top line, and “Build” where it stood; a locked shape’s sentence names “Menu, Edit”; with shapes not shown the sentence is the keys alone; and no run’s place stands in it in Observe after Play', async ({ page }) => {
  test.slow()
  const errors = await opened(page, LEAN)
  const zoom = (): Promise<number> => page.evaluate(() => window.__app.useUI.getState().zoomPercent as number)
  const run = (command: string) => page.evaluate((id) => window.__app.runCommand(id), command)
  const park = () => page.mouse.move(640, 360, { steps: 3 })

  // "Fit": the zoom as the scene publishes it; the button is as wide at 100 per cent as at a zoom of one figure.
  const fit = page.locator(`${FOOT} button[data-command="view.fit"]`)
  const asOpened = await zoom()
  await expect(fit).toHaveText(`${FIT}${asOpened}%`)
  await run('view.zoomReset')
  await expect(fit).toHaveText(`${FIT}100%`)
  await viewAtRest(page)
  const atHundred = await box(fit)
  await expect(async () => {
    await run('view.zoomOut')
    await viewAtRest(page)
    expect(await zoom()).toBeLessThan(10)
  }).toPass()
  await expect(fit).toHaveText(`${FIT}${await zoom()}%`)
  expect(await box(fit), 'the box of “Fit” at a zoom of one figure and at 100 per cent').toEqual(atHundred)
  await press(page, fit)
  await viewAtRest(page)
  await expect(fit).toHaveText(`${FIT}${asOpened}%`)

  // "3D": lit while the view is 3D, by another ground than at rest.
  const threeD = page.locator(`${FOOT} button[data-command="view.toggleMode"]`)
  const ground = () => threeD.evaluate((button) => getComputedStyle(button).backgroundColor)
  await park()
  await expect(threeD).toHaveText('3D')
  await expect(threeD).toHaveAttribute('aria-pressed', 'false')
  const atRest = await ground()
  await press(page, threeD)
  await expect(threeD).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('3d')
  await viewAtRest(page)
  await park()
  await expect.poll(ground, 'the ground of “3D” while it is lit').not.toBe(atRest)
  await press(page, threeD)
  await expect(threeD).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => window.__app.useUI.getState().viewMode)).toBe('2d')
  await viewAtRest(page)

  // Where the work is kept: in words while nothing would be lost; a red button that saves a file once it would. The drawing is an example opened by its link: the simple UI's own words.
  await expect(page.locator(KEPT)).toHaveText(EXAMPLE_IN_FRONT.untouched.label)
  await expect(page.locator(`${KEPT} button`)).toHaveCount(0)
  const build = page.locator(TOP).getByRole('tab', { name: 'Build', exact: true })
  const buildStood = await box(build)
  await pressShape(page, 'Review agent')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator(`${KEPT} button.chrome-keeping`)).toHaveText(EXAMPLE_IN_FRONT.changed.label)
  await expect(page.locator(`${TOP} .chrome-keeping`)).toHaveCount(0)
  expect(await box(build), '“Build” stands where it stood').toEqual(buildStood)

  // "Find": the list of commands; a shape's row is picked with Enter, which lands the shape on the stage with its name open; Enter again is passed over once, and the foot line says so.
  const before = await shapes(page)
  await press(page, page.locator(`${FOOT} .lean-foot__find`))
  await expect(page.locator(`${FOOT} .lean-foot__find .k-btn__label`)).toHaveText(FIND)
  await expect(page.locator('.palette__field input')).toBeFocused()
  await page.keyboard.type('diamond')
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText('Diamond')
  await page.keyboard.press('Enter')
  await expect(page.locator('.palette__field')).toHaveCount(0)
  await expect.poll(() => shapes(page)).toBe(before + 1)
  await page.keyboard.press('Enter')
  await expect(page.locator(HINT)).toHaveText(typeItsName(ENTER_WORD, 'Decision'))
  expect(await shapes(page)).toBe(before + 1)
  await page.keyboard.press('Escape')

  // With shapes not shown a chip of the place line says so, and the foot's sentence is the keys alone.
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useUI.getState().select({ nodeIds: Object.keys(useDoc.getState().doc.nodes).slice(0, 3), edgeIds: [] })
  })
  await page.keyboard.press('Alt+q')
  await expect(page.locator(chip('not-shown'))).toBeVisible()
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
  await expect(page.locator(HINT)).toHaveText(/^Press Esc or \S+ to show everything\.$/)
  await press(page, page.locator(`${chip('not-shown')} button`, { hasText: SEE_ALL }))
  await expect(page.locator(chip('not-shown'))).toHaveCount(0)

  // Observe after Play: the bar on the drawing says the run's place, the foot line does not; the classic bar does.
  await park()
  await page.keyboard.press(PLAY_KEY)
  await expect(page.locator(`${PLACE} [data-testid="run-chip-headline"]`)).toHaveText(/^Done in /, { timeout: 60_000 })
  await page.keyboard.press('Shift+4')
  await page.waitForFunction(() => window.__app.useUI.getState().factoryView === 'observe')
  await viewAtRest(page)
  await expect(page.locator(`${FOOT} .chrome-status__playhead`)).toHaveCount(0)
  await switchTo(page, 'classic')
  await expect(page.locator('.chrome-status .chrome-status__playhead')).toBeVisible()

  // The sentence, through the table: a menu is named by "Menu" (Basic's sentence of a locked shape names the Edit menu).
  await switchTo(page, 'simple')
  await park()
  await page.keyboard.press('Shift+0')
  await page.waitForFunction(() => window.__app.useUI.getState().appMode === 'basic')
  await pressShape(page, 'Review agent')
  await run('edit.lock')
  await expect(page.locator(HINT)).toContainText('Unlock it from Menu, Edit')
  await run('edit.lock')

  // The lit look of "3D" in the light theme too.
  errors.push(...(await opened(page, `${LEAN}&theme=light`)))
  await park()
  const lightAtRest = await ground()
  await press(page, threeD)
  await expect(threeD).toHaveAttribute('aria-pressed', 'true')
  await viewAtRest(page)
  await park()
  await expect.poll(ground, 'the ground of “3D” while it is lit, in the light theme').not.toBe(lightAtRest)
  expect(errors).toEqual([])
})

test('a zoom to 100 per cent asked while a fit still glides rests at 100 per cent, and “Fit” says so: the keys 1 and 0 one after the other, and the two commands in one turn of the page', async ({ page }) => {
  const errors = await opened(page, LEAN)
  const zoom = (): Promise<number> => page.evaluate(() => window.__app.bridge.camera.getZoomPercent() as number)
  const fit = page.locator(`${FOOT} button[data-command="view.fit"]`)
  /** The view at rest at a quarter of the zoom it has: a fit asked from there glides a long way. Resolves with that zoom. */
  const farOut = async (): Promise<number> => {
    await viewAtRest(page)
    await page.evaluate(() => window.__app.bridge.camera.zoomBy(0.25, { animate: false }))
    await viewAtRest(page)
    return zoom()
  }

  // The view at rest between the two keys: the fit's own zoom, then 100 per cent.
  const far = await farOut()
  await page.keyboard.press('1')
  await viewAtRest(page)
  expect(await zoom()).toBeGreaterThan(2 * far)
  await page.keyboard.press('0')
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(100, 6)

  // The second key under the glide of the first.
  await farOut()
  await page.keyboard.press('1')
  await page.keyboard.press('0')
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(100, 6)
  await expect(fit).toHaveText(`${FIT}100%`)

  // The two commands in one turn of the page, as a script runs them.
  await farOut()
  await page.evaluate(() => {
    window.__app.runCommand('view.fit')
    window.__app.runCommand('view.zoomReset')
  })
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(100, 6)
  await expect(fit).toHaveText(`${FIT}100%`)
  expect(errors).toEqual([])
})

/** From here the page holds every frame for a tenth of a second, the most that a frame counts for in a move: a key's zoom is three frames. */
async function framesComeLate(page: Page): Promise<void> {
  await page.evaluate(() => {
    const hold = (): void => {
      const until = performance.now() + 100
      while (performance.now() < until);
      requestAnimationFrame(hold)
    }
    requestAnimationFrame(hold)
  })
}

test('in 3D “Fit” says the zoom that the view rests at where frames come late: the keys 0 and = from far out, every frame held for a tenth of a second', async ({ page }) => {
  const errors = await opened(page, 'sample=ai-software-factory&mode=3d&shell=lean')
  const zoom = (): Promise<number> => page.evaluate(() => window.__app.bridge.camera.getZoomPercent() as number)
  const fit = page.locator(`${FOOT} button[data-command="view.fit"]`)
  expect(await page.evaluate(() => window.__app.bridge.camera.getPose().projection)).toBe('perspective')
  await page.evaluate(() => window.__app.bridge.camera.zoomBy(0.25, { animate: false }))
  await viewAtRest(page)
  await framesComeLate(page)

  await page.keyboard.press('0')
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(100, 6)
  await expect(fit).toHaveText(`${FIT}100%`)

  await page.keyboard.press('=')
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(125, 6)
  await expect(fit).toHaveText(`${FIT}125%`)
  expect(errors).toEqual([])
})

test('in 3D “Fit” says the zoom that the view rests at where a pan or an orbit takes over a zoom that still glides: the keys = and → from far out, then the commands in one turn of the page, every frame held for a tenth of a second', async ({ page }) => {
  const errors = await opened(page, 'sample=ai-software-factory&mode=3d&shell=lean')
  const zoom = (): Promise<number> => page.evaluate(() => window.__app.bridge.camera.getZoomPercent() as number)
  const fit = page.locator(`${FOOT} button[data-command="view.fit"]`)
  expect(await page.evaluate(() => window.__app.bridge.camera.getPose().projection)).toBe('perspective')
  await page.evaluate(() => window.__app.bridge.camera.zoomBy(0.25, { animate: false }))
  await viewAtRest(page)
  await framesComeLate(page)
  await page.keyboard.press('0')
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(100, 6)

  // The arrow key under the glide of the zoom key.
  await page.keyboard.press('=')
  await page.keyboard.press('ArrowRight')
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(125, 6)
  await expect(fit).toHaveText(`${FIT}125%`)

  // The two commands in one turn of the page, as a script runs them: a pan, then an orbit.
  await page.evaluate(() => {
    window.__app.runCommand('view.zoomOut')
    window.__app.runCommand('view.pan.left')
  })
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(100, 6)
  await page.evaluate(() => {
    window.__app.runCommand('view.zoomIn')
    window.__app.runCommand('view.orbit.right')
  })
  await viewAtRest(page)
  expect(await zoom()).toBeCloseTo(125, 6)
  await expect(fit).toHaveText(`${FIT}125%`)
  expect(errors).toEqual([])
})

/** The foot's sentence of rest in Build on a drawing that holds a shape: the drag that selects several, then the drag that moves the view, by the arrangement of the pointer that this browser keeps: the usual one, and the box on the plain drag. */
const DRAGS = /^(Cmd|Ctrl)-drag on empty space selects several; drag on empty space moves the view\.$/
const DRAGS_WITH_THE_BOX_ON_THE_DRAG = /^Drag on empty space selects several; (Cmd|Ctrl)-drag on empty space moves the view\.$/
/** The pointer on the foot's sentence, wherever the line stands: it rests on no shape there, and the sentence is the one of the drawing at rest. */
async function parkOnTheFoot(page: Page): Promise<void> {
  const { x, y, height } = (await page.locator(HINT).boundingBox())!
  await page.mouse.move(x + 8, y + height / 2, { steps: 2 })
}

/**
 * The sentence of the two drags as it is laid: whether it stands whole, where the half that selects ends and where
 * the room of its words does (the words' own part where the sheet lays that part as a cell, else the sentence); a
 * sentence that is cut ends in "…", which takes room of its own.
 */
const halfOfTheDrags = (page: Page) =>
  page.locator(HINT).evaluate((sentence) => {
    const words = document.createTreeWalker(sentence, NodeFilter.SHOW_TEXT).nextNode() as Text
    const part = words.parentElement!
    const cuts = getComputedStyle(part).display === 'inline' ? sentence : part
    const half = document.createRange()
    half.setStart(words, 0)
    half.setEnd(words, words.data.indexOf(';') + 1)
    return { whole: cuts.scrollWidth <= cuts.clientWidth + 1, halfEnds: half.getBoundingClientRect().right, roomEnds: cuts.getBoundingClientRect().right, mark: parseFloat(getComputedStyle(sentence).fontSize) }
  })

test('with a shape on the drawing the foot names the drag that selects several, then the drag that moves the view; under another arrangement of the pointer, kept in this browser, each by its other name', async ({ page }) => {
  const errors = await opened(page, LEAN)
  await parkOnTheFoot(page)
  await expect(page.locator(HINT)).toHaveText(DRAGS)
  // As Settings keeps another arrangement: the box on the plain drag, the pan on the drag with the key.
  await page.addInitScript(() => localStorage.setItem('superglass.pointer', '{"pan":"modDrag","orbit":"rightDrag","box":"drag"}'))
  errors.push(...(await opened(page, LEAN)))
  await parkOnTheFoot(page)
  await expect(page.locator(HINT)).toHaveText(DRAGS_WITH_THE_BOX_ON_THE_DRAG)
  expect(errors).toEqual([])
})

test('where the foot’s sentence of the two drags is cut, the cut comes after the half that selects: at 1,024 px at the usual text and at 1280 px at each of the four sizes of the text', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  const errors = await opened(page, LEAN)
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  const halfStands = async (where: string): Promise<void> => {
    await settled(page)
    await settled(page)
    await expect(page.locator(HINT), where).toHaveText(DRAGS)
    const now = await halfOfTheDrags(page)
    expect(now.whole || now.halfEnds + now.mark <= now.roomEnds, `${where}: the half that selects ends at ${now.halfEnds} px, the sentence’s room at ${now.roomEnds} px`).toBe(true)
  }
  await halfStands('1,024 px at the usual text')
  await page.setViewportSize({ width: 1280, height: 720 })
  await halfStands('1280 px at the usual text')
  for (const next of ['115', '130', '150']) {
    await press(page, page.locator('.chrome-status__text-size button').last())
    await expect.poll(textSize).toBe(next)
    await halfStands(`1280 px at ${next} per cent`)
  }
  expect(errors).toEqual([])
})

test('the other parts of the foot give way before its sentence loses the half that selects: at 1,024 px at 115 per cent the layer’s button reads its word alone and the figure after “Fit” still stands, at 130 per cent the figure has left, and the half stands whole before the mark of the cut, in Build calm and at risk; at 150 per cent the half has no room and is cut, and neither the layer’s name nor the figure stands while it is; at each of the three every control of the foot and the kept words stand whole inside the window, as many controls as at the usual text', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 640 })
  const errors = await opened(page, LEAN)
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  const pair = page.locator('.chrome-status__text-size button')
  /** What gives way for the sentence, in its order: the layer's name on its button, then the figure after "Fit". */
  const stand = async (): Promise<boolean[]> => [await page.locator(`${FOOT} .lean-foot__layer-name`).isVisible(), await page.locator(`${FOOT} .lean-foot__zoom`).isVisible()]
  /** How many controls of the foot are in sight, and whether each of them and the kept words stand whole inside the window. */
  const controls = () =>
    page.locator(FOOT).evaluate((foot) => {
      const drawn = [...foot.querySelectorAll<HTMLElement>('button, .lean-foot__kept')].filter((part) => part.getClientRects().length > 0)
      const whole = drawn.every((part) => part.getBoundingClientRect().left >= 0 && part.getBoundingClientRect().right <= window.innerWidth && part.scrollWidth <= part.clientWidth + 1)
      return { count: drawn.filter((part) => part.tagName === 'BUTTON').length, whole }
    })
  async function walk(state: string): Promise<void> {
    await parkOnTheFoot(page)
    await settled(page)
    const atTheUsualText = await controls()
    for (const size of ['115', '130', '150']) {
      await press(page, pair.last())
      await expect.poll(textSize).toBe(size)
      await parkOnTheFoot(page)
      await settled(page)
      await settled(page)
      const where = `${state}, 1,024 px at ${size} per cent`
      await expect(page.locator(HINT), where).toHaveText(DRAGS)
      const now = await halfOfTheDrags(page)
      const halfWhole = now.whole || now.halfEnds + now.mark <= now.roomEnds
      // At 115 per cent the layer’s name has given way and the figure still stands; at 130 per cent the figure has left too.
      // At 150 per cent the half has no room whatever gives: what gives way before it has given, and it is cut.
      expect([halfWhole, ...(await stand())], `${where}: the half that selects ends at ${now.halfEnds} px, the room of the sentence’s words at ${now.roomEnds} px; whole, the layer’s name, the figure`).toEqual(size === '115' ? [true, false, true] : size === '130' ? [true, false, false] : [false, false, false])
      expect(await controls(), `${where}: the foot’s controls`).toEqual({ count: atTheUsualText.count, whole: true })
    }
    for (const size of ['130', '115', '100']) {
      await press(page, pair.first())
      await expect.poll(textSize).toBe(size)
    }
  }
  await walk('Build calm')
  // A change of the example opened by its link puts the work at risk: the kept words are the red button's.
  await page.evaluate(() => {
    const app = window.__app
    app.useUI.getState().select({ nodeIds: Object.keys(app.useDoc.getState().doc.nodes).slice(0, 1), edgeIds: [] })
    app.runCommand('edit.duplicate')
    app.useUI.getState().select({ nodeIds: [], edgeIds: [] })
  })
  await expect(page.locator(`${FOOT} .lean-foot__kept`)).toHaveAttribute('data-tone', 'risk')
  await walk('Build at risk')
  expect(errors).toEqual([])
})

test('on a plain diagram the foot says what the keys of the list of layers do while the list has the keyboard, as it does in Build', async ({ page }) => {
  const errors = await opened(page, `${LEAN}&app=basic`)
  await parkOnTheFoot(page)
  const atRest = await page.locator(HINT).innerText()
  await press(page, page.locator(`${FOOT} [data-testid="lean-layer"]`))
  const keys = await page.locator('.lean-layers [data-status-hint]').getAttribute('data-status-hint')
  expect(keys, 'the list says what its keys do').toBeTruthy()
  await expect(page.locator(HINT)).toHaveText(keys!)
  await page.keyboard.press('Escape')
  await expect(page.locator('.lean-layers')).toHaveCount(0)
  await expect(page.locator(HINT)).toHaveText(atRest)
  expect(errors).toEqual([])
})

/**
 * The two lines as they are laid, read in the page: which parts lie on another or outside the room, which of what
 * is never cut is cut, whether the place's sentence ends in "…", whether the foot's sentence has lost a word while
 * a word that gives way before it still stands, and whether the way back and the pair are in sight at their centres.
 */
const laid = (page: Page) =>
  page.evaluate(() => {
    const drawn = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    const cutInItself = (el: HTMLElement): boolean => el.scrollWidth > el.clientWidth + 1
    const read = (line: HTMLElement | null, words: string[], neverCut: string) => {
      if (!line) return { form: null as string | null, on: [] as string[], cut: [] as string[] }
      /** What of a part is in sight: its box inside every box that cuts it, up to the line, and inside the window. */
      const inSight = (el: HTMLElement) => {
        let { left, right } = el.getBoundingClientRect()
        for (let k = el.parentElement; k; k = k.parentElement) {
          if (getComputedStyle(k).overflowX !== 'visible') {
            const box = k.getBoundingClientRect()
            left = Math.max(left, box.left)
            right = Math.min(right, box.right)
          }
          if (k === line) break
        }
        return { left: Math.max(left, 0), right: Math.min(right, window.innerWidth) }
      }
      const nameOf = (el: HTMLElement): string => (el.getAttribute('data-testid') ?? String(el.className).split(' ').find((one) => one.startsWith('lean-') || one.startsWith('chrome-')) ?? el.tagName.toLowerCase()) + (el.tagName === 'BUTTON' ? ` “${(el.textContent ?? '').trim().slice(0, 16)}”` : '')
      const parts = [...line.querySelectorAll<HTMLElement>(['button', ...words].join(', '))].filter(drawn).map((el) => ({ el, name: nameOf(el), whole: el.getBoundingClientRect().width, ...inSight(el) }))
      const seen = parts.filter((one) => one.right - one.left > 0.5).sort((a, b) => a.left - b.left)
      const on: string[] = []
      for (let i = 0; i < seen.length; i += 1) {
        for (let j = i + 1; j < seen.length; j += 1) {
          const [a, b] = [seen[i], seen[j]]
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5) on.push(`${b.name} on ${a.name}`)
        }
      }
      const never = parts.filter((one) => one.el.matches(neverCut))
      const cut = never.filter((one) => one.right - one.left < one.whole - 0.5 || cutInItself(one.el)).map((one) => one.name)
      return { form: line.getAttribute('data-form'), on, cut }
    }
    const place = document.querySelector<HTMLElement>('[data-testid="lean-place"]')
    const foot = document.querySelector<HTMLElement>('[data-testid="lean-foot"]')
    const placeLaid = read(drawn(place) ? place : null, ['.lean-place__says', '.lean-place__counts', '.lean-place__where', '.lean-chip__words', '.lean-chip__more', '[data-testid="run-chip-headline"]', '[data-testid="run-chip-waits"]', '[data-testid="run-chip-after"]', '.lean-said__words'], '.lean-said-earlier, .lean-said button, .lean-chip button, .lean-chip__words, .lean-place__inside button')
    const footLaid = read(foot, ['.chrome-status__hint', '.lean-foot__gives > *', '.lean-foot__kept'], 'button, .lean-foot__kept')
    const says = place?.querySelector<HTMLElement>('.lean-place__says') ?? null
    /** How many letters of the place's sentence are in sight, whole or in part: those whose box meets the sentence's own, which cuts it, on its one line. */
    const inkOf = (sentence: HTMLElement | null): number => {
      if (!drawn(sentence)) return 0
      const box = sentence.getBoundingClientRect()
      const range = document.createRange()
      const walker = document.createTreeWalker(sentence, NodeFilter.SHOW_TEXT)
      let letters = 0
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (let at = 0; at < (node.textContent ?? '').length; at += 1) {
          range.setStart(node, at)
          range.setEnd(node, at + 1)
          const letter = range.getBoundingClientRect()
          const middle = (letter.top + letter.bottom) / 2
          if (Math.min(letter.right, box.right) - Math.max(letter.left, box.left) > 0.5 && middle > box.top && middle < box.bottom) letters += 1
        }
      }
      return letters
    }
    /** The place's name is drawn whole: inside the sentence's box, on its one line. */
    const wholeOnItsLine = (name: HTMLElement | null): boolean => {
      if (!drawn(name) || !drawn(says)) return false
      const [own, line] = [name.getBoundingClientRect(), says.getBoundingClientRect()]
      return own.width > 0 && own.left >= line.left - 0.5 && own.right <= line.right + 0.5 && (own.top + own.bottom) / 2 < line.bottom && !cutInItself(name)
    }
    const hint = foot?.querySelector<HTMLElement>('.chrome-status__hint') ?? null
    const inSightAtItsCentre = (button: HTMLElement | null): boolean => {
      if (!drawn(button)) return false
      const box = button.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return hit !== null && button.contains(hit) && box.left >= 0 && box.right <= window.innerWidth
    }
    return {
      forms: [placeLaid.form, footLaid.form],
      on: [...placeLaid.on, ...footLaid.on],
      cut: [...placeLaid.cut, ...footLaid.cut],
      // The sentence stands as its two parts: it is cut where what the place is for ends in "…", or where a part has left its one line.
      saysCut: drawn(says) && [says, ...says.children].some((part) => cutInItself(part as HTMLElement) || part.scrollHeight > part.clientHeight + 1),
      sentenceInk: inkOf(says),
      nameWhole: wholeOnItsLine(says?.querySelector<HTMLElement>('.lean-place__name') ?? null),
      footLost: drawn(hint) && cutInItself(hint) && (drawn(foot!.querySelector('.lean-foot__layer-rest')) || drawn(foot!.querySelector('.lean-foot__find kbd'))),
      // What “Find” reads as it is drawn: a part that a form of the line hides is not in it.
      findReads: foot?.querySelector<HTMLElement>('.lean-foot__find')?.innerText ?? '',
      wayBack: [inSightAtItsCentre(document.querySelector('button.chrome-status__shell')), ...[...document.querySelectorAll<HTMLElement>('.chrome-status__text-size button')].map(inSightAtItsCentre)],
    }
  })

test('the way back never gives way, and no control of the two lines lies on another: at 1280 px at each of the four sizes of the text and at 1,024 px at the usual text and at 115 per cent, in Build at rest, with a shape selected, with a saying of 150 letters and “Undo”, with the two chips while an agent works and its sign stands over the diagram, in Observe after Play and in the distraction-free build, calm and at risk, the way back and the pair answer a press on their centres; “Said earlier”, “Undo” and a chip’s press are whole, and a chip’s first sentence too but where two chips stand at once at 150 per cent, or at 1,024 px from 115 per cent on; the place’s sentence is whole at 1280 px at the usual text and ends in “…” only from the form in which it gives way on; with the two chips at 1280 px at the usual text both first sentences are whole and the place’s name is drawn whole or not at all; the foot’s sentence has lost no word while the rest of the layer’s name on its button or the key printed on “Find” stand, and “Find” reads its word at every size of the walk; at 1,024 px at 130 and 150 per cent the same is read, and no control lies on another there', async ({ page }) => {
  test.slow()
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  /** The walk of the sizes, each one press of the pair or one change of the window from the one before. */
  const WALK = [[1280, '100'], [1280, '115'], [1280, '130'], [1280, '150'], [1024, '150'], [1024, '130'], [1024, '115'], [1024, '100']] as const
  const heldTo = (width: number, text: string): boolean => width === 1280 || text === '100' || text === '115'
  async function toSize(width: number, text: string): Promise<void> {
    if (page.viewportSize()!.width !== width) {
      await page.setViewportSize({ width, height: width === 1280 ? 720 : 640 })
      // The lines are laid again for the new width inside the next frame: read before it, the pair's box is that of the wider window's form, and a press there meets no button.
      await settled(page)
    }
    const SIZES = ['100', '115', '130', '150']
    const pair = page.locator('.chrome-status__text-size button')
    for (let now = await textSize(); now !== text; now = await textSize()) {
      const next = SIZES[SIZES.indexOf(now) + (Number(text) > Number(now) ? 1 : -1)]
      await press(page, Number(text) > Number(now) ? pair.last() : pair.first())
      await expect.poll(textSize).toBe(next)
    }
    await settled(page)
    await settled(page)
  }
  const read: Record<string, Awaited<ReturnType<typeof laid>>> = {}
  /** A state read at every size of the walk; `lay` lays it again where a press of the pair, which says its own sentence, has taken the saying's place. */
  async function walk(state: string, lay: () => Promise<void> = async () => {}): Promise<void> {
    for (const [width, text] of WALK) {
      await toSize(width, text)
      await lay()
      await settled(page)
      const now = await laid(page)
      const where = `${state}, ${width} px at ${text} per cent (the place line ${now.forms[0]}, the foot line ${now.forms[1]})`
      read[`${width} px at ${text}: ${state}`] = now
      expect(now.on, `${where}: parts on another`).toEqual([])
      expect(now.findReads, `${where}: “Find” reads its word`).toMatch(new RegExp(`^${FIND}`))
      if (!heldTo(width, text)) continue
      expect(now.wayBack, `${where}: the way back and the pair in sight at their centres`).toEqual([true, true, true])
      // With the two chips the chips and what never gives are wider than the room by themselves at 150 per cent, and at 1,024 px from 115 per cent on: there, and there alone, a chip's first sentence ends in "…" and the place's sentence has no room.
      const chips = state === 'the two chips'
      const crowded = chips && (text === '150' || (width === 1024 && text !== '100'))
      expect(now.cut.filter((name) => !(crowded && name === 'lean-chip__words')), `${where}: what is never cut`).toEqual([])
      expect(now.footLost, `${where}: the foot’s sentence cut while the rest of the layer’s name on its button or the key printed on “Find” stand`).toBe(false)
      if (width === 1280 && text === '100' && !chips) expect(now.saysCut, `${where}: the place’s sentence`).toBe(false)
      else if (now.saysCut) expect(['short-place', 'least'], `${where}: the place’s sentence ends in “…” from the form in which it gives way on`).toContain(now.forms[0])
    }
    await page.setViewportSize({ width: 1280, height: 720 })
    await settled(page)
  }
  /** the way back pressed on its centre at each size the bar names, and the simple UI again by its command. */
  async function wayBackAnswers(state: string): Promise<void> {
    for (const [width, text] of WALK.filter(([w, t]) => heldTo(w, t))) {
      await toSize(width, text)
      await press(page, page.locator(SWITCH))
      await inClassicUI(page)
      await page.evaluate(() => window.__app.runCommand('view.shell.lean'))
      await inSimpleUI(page)
      await expect(page.locator(FOOT), `${state}, ${width} px at ${text} per cent`).toBeVisible()
    }
    await page.setViewportSize({ width: 1280, height: 720 })
  }
  const inTheMode = async (on: boolean): Promise<void> => {
    await page.keyboard.press('ControlOrMeta+Shift+\\')
    await expect(page.locator(`${FOOT} .lean-foot__mode`)).toHaveCount(on ? 1 : 0)
    await viewAtRest(page)
  }

  // One page in Build: at rest, a shape selected, the mode calm, a long saying with "Undo", the mode at risk.
  const errors = await opened(page, LEAN)
  await walk('Build at rest')
  await pressShape(page, 'Review agent')
  await walk('a shape selected')
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
  await inTheMode(true)
  await walk('the distraction-free build, calm')
  await inTheMode(false)
  // A deed of the history and its sentence in one turn, as a command says its own: the sentence names Undo.
  const LONG = 'A second Review agent stands beside the first, with a copy of everything the first holds, a step down and to the right of where the first one stands. Undo brings the drawing back as it was.'
  await pressShape(page, 'Review agent')
  const longSaying = async (): Promise<void> => {
    await page.evaluate((words) => {
      const app = window.__app
      app.runCommand('edit.duplicate')
      app.useUI.getState().toast(words, 'success')
    }, LONG)
    await expect(page.locator(WORDS)).toHaveText(LONG)
    await expect(page.locator(UNDO)).toBeVisible()
  }
  await walk('a saying of 150 letters and “Undo”', longSaying)
  await wayBackAnswers('a saying standing')
  await inTheMode(true)
  await walk('the distraction-free build, at risk')
  await wayBackAnswers('the distraction-free build')

  // Observe after Play: the run's long words stand on the line.
  errors.push(...(await opened(page, LEAN)))
  await page.mouse.move(640, 360)
  await page.keyboard.press(PLAY_KEY)
  await expect(page.locator(`${PLACE} [data-testid="run-chip-headline"]`)).toHaveText(/^Done in /, { timeout: 60_000 })
  await page.keyboard.press('Shift+4')
  await page.waitForFunction(() => window.__app.useUI.getState().factoryView === 'observe')
  await viewAtRest(page)
  await walk('Observe after Play')

  // The two chips while an agent works, with the stand-in alone: a run at a breakpoint, shapes not shown; the sign over the diagram says the agent.
  let open = 0
  await standInServer(page)
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const chat = /^\/api\/agent\/chats\/([^/]+)(\/.*)?$/.exec(new URL(route.request().url()).pathname)
      if (!chat) return route.fallback()
      if (chat[2] === '/turns' && route.request().method() === 'POST') open += 1
      if (chat[2] === '/events' && open > 0) return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ chatId: chat[1], running: open, turns: open })}\n\n` })
      return route.fallback()
    },
  )
  await madeMicrophone(page)
  // The stand-in's road begins in the classic UI: the choice the presses above kept in this browser is taken away.
  await page.evaluate((key) => window.localStorage.removeItem(key), KEY)
  errors.push(...(await openOnWorkspaceDiagram(page, { width: 1280, height: 720 }, 'dark', 'ai-software-factory')))
  await page.locator('[data-agent-message]').fill('Say one thing.')
  await page.keyboard.press('Enter')
  await switchTo(page, 'simple')
  await expect(page.locator(AGENT_SIGN)).toHaveAttribute('data-state', 'working')
  await page.keyboard.press('Shift+4')
  await page.waitForFunction(() => window.__app.useUI.getState().factoryView === 'observe')
  await runIsReady(page)
  // The run of a page that came from Build is the scenario's one piece of work, which passes “CI pipeline”: a breakpoint there stops it.
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const shape = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((one) => one.label === 'CI pipeline')!
    useUI.getState().select({ nodeIds: [shape.id], edgeIds: [] })
  })
  await page.keyboard.press('Alt+p')
  await page.keyboard.press(PLAY_KEY)
  await expect(page.locator(chip('stop'))).toBeVisible({ timeout: 100_000 })
  await viewAtRest(page)
  await page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    useUI.getState().select({ nodeIds: Object.keys(useDoc.getState().doc.nodes).slice(0, 3), edgeIds: [] })
  })
  await page.keyboard.press('Alt+q')
  for (const name of ['stop', 'not-shown'] as const) await expect(page.locator(chip(name)), name).toBeVisible()
  await expect(page.locator(`${PLACE} .lean-chip`)).toHaveCount(2)
  await expect(page.locator(AGENT_SIGN)).toHaveAttribute('data-state', 'working')
  await walk('the two chips')
  // The two chips at 1280 px at the usual text, in a form in which the place's sentence gives way: both first sentences are whole, and the place's name is drawn whole or not at all: no stroke where the sentence stood.
  await toSize(1280, '100')
  const two = await laid(page)
  expect([two.forms[0] === 'short-place' || two.forms[0] === 'least', two.cut, two.sentenceInk === 0 || two.nameWhole, two.on], `the place line ${two.forms[0]}: of the place’s sentence ${two.sentenceInk} letters are in sight`).toEqual([true, [], true, []])
  // At 130 per cent the stop's sentence is still whole; at 150 per cent it ends in "…": the page still holds the sentence whole, which is what a screen reader reads, and a rest of the pointer on it says it whole.
  const stopSays = page.locator(`${chip('stop')} .lean-chip__words`)
  const cutInItsBox = () => stopSays.evaluate((words) => words.scrollWidth > words.clientWidth)
  await toSize(1280, '130')
  expect(await cutInItsBox(), 'the stop’s sentence at 130 per cent').toBe(false)
  await toSize(1280, '150')
  const sentence = (await stopSays.textContent()) ?? ''
  expect([/^Paused at CI pipeline: .+\.$/.test(sentence), await cutInItsBox()], `the stop’s sentence, whole in the page and cut in its box: ${sentence}`).toEqual([true, true])
  const [left, top, width, height] = await box(stopSays)
  await page.mouse.move(left + width / 2, top + height / 2, { steps: 5 })
  await expect(page.locator('.k-tooltip').last()).toContainText(sentence)
  // The sign over the diagram has said the agent at work through every size.
  await expect(page.locator(AGENT_SIGN)).toHaveAttribute('data-state', 'working')
  // What was read at 1,024 px at 130 and 150 per cent, where the bar holds no more than "no control on another": said with the run.
  test.info().annotations.push({ type: 'at 1,024 px at 130 and 150 per cent', description: Object.entries(read).filter(([key]) => /^1024 px at (130|150)/.test(key)).map(([key, now]) => `${key}: ${now.forms.join('/')}${now.saysCut ? ', the place’s sentence ends in “…”' : ''}${now.cut.length > 0 ? `, cut: ${now.cut.join(', ')}` : ''}`).join(' | ') })
  expect(errors).toEqual([])
})

test('“Sheets” stands on the foot line in 3D alone, directly before the layer’s button: lit while the layer sheets are shown, under the title of its command; the flat line has no such button; at 1280 px and at 1,024 px, at each of the four sizes of the text, in Build and in the distraction-free build, a press on “3D” moves no button from the layer’s button to the line’s right end and the line keeps its form: the room of “Sheets” comes out of the sentence, whose words end that much sooner; a second press lays the line as it was; but at 1,024 px at 150 per cent in that build, where the sentence has less room than the button needs: what moves there is said with the run; in 3D no control of the two lines lies on another, and every button of the foot and the kept words stand whole inside the window, but for the mode’s own button at that one size; a press takes the sheets off the stage and the button stands plain and as wide; a second press brings them back', async ({ page }) => {
  test.slow()
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  /** The walk of the sizes, each one press of the pair or one change of the window from the one before. */
  const WALK = [[1280, '100'], [1280, '115'], [1280, '130'], [1280, '150'], [1024, '150'], [1024, '130'], [1024, '115'], [1024, '100']] as const
  async function toSize(width: number, text: string): Promise<void> {
    if (page.viewportSize()!.width !== width) {
      await page.setViewportSize({ width, height: width === 1280 ? 720 : 640 })
      // The lines are laid again for the new width inside the next frame.
      await settled(page)
    }
    const SIZES = ['100', '115', '130', '150']
    const pair = page.locator('.chrome-status__text-size button')
    for (let now = await textSize(); now !== text; now = await textSize()) {
      const next = SIZES[SIZES.indexOf(now) + (Number(text) > Number(now) ? 1 : -1)]
      await press(page, Number(text) > Number(now) ? pair.last() : pair.first())
      await expect.poll(textSize).toBe(next)
    }
    await settled(page)
    await settled(page)
  }
  const sheets = page.locator(`${FOOT} button[data-command="view.sheets"]`)
  const threeD = page.locator(`${FOOT} button[data-command="view.toggleMode"]`)
  const MODE = `${FOOT} .lean-foot__mode`
  const shown = (): Promise<boolean> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.showLayerPlanes as boolean)
  /**
   * The line as it is laid: its form; where its parts stand from the layer’s button to its right end (each button in
   * sight and the kept words, by its left and its right edge); the room that “Sheets” takes where it stands, its
   * width and the row’s gap; and how wide the sentence’s box and that room are together.
   */
  const line = () =>
    page.locator(FOOT).evaluate((foot) => {
      const tenths = (px: number) => Math.round(px * 10) / 10
      const inSight = [...foot.querySelectorAll<HTMLElement>('button, .lean-foot__kept')].filter((part) => part.getClientRects().length > 0 && getComputedStyle(part).visibility !== 'hidden')
      const edges = (part: HTMLElement) => [part.getBoundingClientRect().left, part.getBoundingClientRect().right].map(tenths)
      const button = foot.querySelector('button[data-command="view.sheets"]')
      const sheets = button ? button.getBoundingClientRect().width + Number.parseFloat(getComputedStyle(foot.querySelector('.lean-foot__row')!).columnGap) : 0
      return {
        form: foot.getAttribute('data-form'),
        from: inSight.slice(inSight.findIndex((part) => part.getAttribute('data-testid') === 'lean-layer')).map(edges),
        sheets: tenths(sheets),
        saysAndSheets: tenths(foot.querySelector('.chrome-status__hint')!.getBoundingClientRect().width + sheets),
      }
    })
  /** Whether each button of the foot in sight and the kept words stand whole inside the window; `but` leaves the buttons it names out of the reading. */
  const standWhole = (but: string | null) =>
    page.locator(FOOT).evaluate((foot, but) => {
      const drawn = [...foot.querySelectorAll<HTMLElement>('button, .lean-foot__kept')].filter((part) => part.getClientRects().length > 0 && getComputedStyle(part).visibility !== 'hidden' && !(but !== null && part.matches(but)))
      return drawn.every((part) => part.getBoundingClientRect().left >= 0 && part.getBoundingClientRect().right <= window.innerWidth && part.scrollWidth <= part.clientWidth + 1)
    }, but)
  /** The view turned by a press on “3D”, and at rest. */
  const turn = async (to: '2d' | '3d'): Promise<void> => {
    await press(page, threeD)
    await expect(threeD).toHaveAttribute('aria-pressed', String(to === '3d'))
    await viewAtRest(page)
    await settled(page)
  }
  type Line = Awaited<ReturnType<typeof line>>
  /** What 3D keeps of the flat line where the sentence can give the room of “Sheets”: the form, each part from the layer’s button on, and the room of the sentence, which the button now shares. */
  const kept = (read: Line) => [read.form, read.from, read.saysAndSheets]
  /**
   * At each size of the walk the line is read flat, in 3D and flat again. Flat it holds no “Sheets”. In 3D the button
   * stands directly before the layer’s button, the line has the flat line’s form, no part from the layer’s button on
   * has moved and the sentence’s box is narrower by the button’s room and no more, but at the size that `corner` names, where
   * what the line does is said with the run; no part of the two lines lies on another, and each button of the foot
   * and the kept words is whole inside the window, but for what `corner` leaves out there.
   */
  async function walk(state: string, corner: (width: number, text: string, flat: Line, up: Line) => string | null = () => null): Promise<void> {
    for (const [width, text] of WALK) {
      await toSize(width, text)
      const where = `${state}, ${width} px at ${text} per cent`
      await expect(sheets, `${where}, flat`).toHaveCount(0)
      const flat = await line()
      await turn('3d')
      await expect(sheets, `${where}, in 3D`).toBeVisible()
      expect(await sheets.evaluate((button) => button.nextElementSibling?.getAttribute('data-testid')), `${where}: what stands directly after “Sheets”`).toBe('lean-layer')
      const up = await line()
      const but = corner(width, text, flat, up)
      if (but === null) expect(kept(up), `${where}: in 3D the flat line’s form, its parts from the layer’s button on, and the sentence’s room less the room of “Sheets”`).toEqual(kept(flat))
      expect((await laid(page)).on, `${where}: parts on another`).toEqual([])
      expect(await standWhole(but), `${where}: the buttons of the foot and the kept words whole inside the window`).toBe(true)
      await turn('2d')
      expect(await line(), `${where}: flat again`).toEqual(flat)
    }
  }

  // Flat: the line holds no “Sheets”.
  const errors = await opened(page, LEAN)
  await expect(sheets).toHaveCount(0)

  // “3D” brings it: lit, since the example shows its sheets, under the title of its command.
  await turn('3d')
  const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'view.sheets')!.title)
  await expect(sheets).toHaveText(LAYER_SHEETS)
  await expect(sheets).toHaveAttribute('aria-pressed', 'true')
  await expect(sheets).toHaveAttribute('aria-label', title)
  await turn('2d')
  await walk('Build')

  // The text made larger while the view is 3D: the line is laid as a press on “3D” lays it at that size.
  await turn('3d')
  await toSize(1024, '115')
  const larger = await line()
  await turn('2d')
  expect(kept(larger), 'Build, 1,024 px, the text made larger in 3D: the flat line of that size, its sentence narrower by the room of “Sheets”').toEqual(kept(await line()))

  // The distraction-free build, the same walk. At 1,024 px at 150 per cent the sentence has less room than “Sheets” needs: the line gives as it always does, and what it does is said with the run.
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(MODE)).toHaveCount(1)
  await viewAtRest(page)
  await walk('the distraction-free build', (width, text, flat, up) => {
    if (width !== 1024 || text !== '150') return null
    const past = Math.round((up.from[up.from.length - 1][1] - width) * 10) / 10
    const stepped = Math.round((up.from[0][0] - flat.from[0][0]) * 10) / 10
    test.info().annotations.push({ type: 'at 1,024 px at 150 per cent in the distraction-free build, in 3D', description: `the sentence has ${flat.saysAndSheets} px and “Sheets” needs ${up.sheets} px: the line’s form is “${up.form}” (flat: “${flat.form}”), the layer’s button stands ${stepped} px further right than in the flat view, and the button that brings the windows back ends ${past} px past the window’s right edge (below nought: inside it)` })
    return '.lean-foot__mode button'
  })
  await page.setViewportSize({ width: 1280, height: 720 })
  await settled(page)
  await page.keyboard.press('ControlOrMeta+Shift+\\')
  await expect(page.locator(MODE)).toHaveCount(0)
  await viewAtRest(page)

  // In 3D a press takes the sheets off the stage and the next brings them back. The first press changes the example, so the kept words grow and the buttons before them step left: each box is taken at its press.
  await turn('3d')
  const sheetsOnStage = (): Promise<number> =>
    page.evaluate(() => {
      let held = 0
      window.__app.bridge.root.scene.traverse((object: { name: string }) => {
        if (object.name === 'layer-sheet') held += 1
      })
      return held
    })
  const ground = () => sheets.evaluate((button) => getComputedStyle(button).backgroundColor)
  const park = () => page.mouse.move(640, 360, { steps: 3 })
  expect(await sheetsOnStage(), 'sheets on the stage').toBeGreaterThan(0)
  await park()
  const lit = await ground()
  const [, , wide] = await box(sheets)
  await press(page, sheets)
  await expect(sheets).toHaveAttribute('aria-pressed', 'false')
  await expect(sheets).toHaveText(LAYER_SHEETS)
  await viewAtRest(page)
  expect([await shown(), (await box(sheets))[2]], 'the setting, and how wide the button is').toEqual([false, wide])
  await expect.poll(sheetsOnStage, 'sheets on the stage after a press').toBe(0)
  await park()
  await expect.poll(ground, 'the ground of “Sheets” while the sheets are off').not.toBe(lit)
  await press(page, sheets)
  await expect(sheets).toHaveAttribute('aria-pressed', 'true')
  expect(await shown()).toBe(true)
  await expect.poll(sheetsOnStage, 'sheets on the stage after a second press').toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('the news before the sentence that never changes, at 1280 px at the usual text: with no sign the place’s sentence and a saying of sixty letters are both whole; beside one sign a saying of eighty letters is whole, in Build and at a stop in Observe, and so is the warning of a breakpoint that will not stop; the place’s sentence gives way beside them from its end, its name whole, and a rest of the pointer says it whole; beside two signs a saying of sixty letters is whole; at a stop with nothing said the stop’s sentence and its count are whole, the place’s sentence gives way from its end with its name whole, and the scenario’s name keeps its least; and no part lies on another', async ({ page }) => {
  test.slow()
  /** A saying of so many letters. */
  const news = (letters: number): string => `${'The review of pull request 10 has ended with two findings, and both of them wait for an answer of yours before it can go on'.slice(0, letters - 1)}.`
  const said = async (words: string): Promise<Awaited<ReturnType<typeof laid>>> => {
    await say(page, words)
    await expect(page.locator(WORDS)).toHaveText(words)
    await settled(page)
    await settled(page)
    return laid(page)
  }
  const sayingWhole = () => page.locator(WORDS).evaluate((words) => words.scrollWidth <= words.clientWidth + 1 && words.scrollHeight <= words.clientHeight + 1)
  const showOnly = async (): Promise<void> => {
    await page.evaluate(() => {
      const { useDoc, useUI } = window.__app
      useUI.getState().select({ nodeIds: Object.keys(useDoc.getState().doc.nodes).slice(0, 3), edgeIds: [] })
    })
    await page.keyboard.press('Alt+q')
    await expect(page.locator(chip('not-shown'))).toBeVisible()
  }

  // Build, no sign: the sentence and a saying of sixty letters are both whole.
  const errors = await opened(page, LEAN)
  let now = await said(news(60))
  expect([news(60).length, await sayingWhole(), now.saysCut, now.on]).toEqual([60, true, false, []])

  // Build, one sign (shapes not shown): a saying of eighty letters is whole; the sentence gives way beside it, its name whole, and is whole at a rest of the pointer.
  await showOnly()
  now = await said(news(80))
  expect([news(80).length, await sayingWhole(), now.saysCut, now.nameWhole, now.sentenceInk >= 'Build'.length, now.cut, now.on], `the place line ${now.forms[0]}`).toEqual([80, true, true, true, true, [], []])
  const [left, top, , height] = await box(page.locator(`${PLACE} .lean-place__says`))
  await page.mouse.move(left + 8, top + height / 2, { steps: 5 })
  await expect(page.locator('.k-tooltip').last()).toHaveText(PLACE_SAYS.build)
  await page.mouse.move(640, 400, { steps: 5 })

  // Observe at a stop, nothing said yet: the stop's sentence and its count are whole; the place's sentence gives way from its end, and the scenario's name keeps its least.
  errors.push(...(await opened(page, `${OBSERVE}&shell=lean`)))
  await playToTheStop(page)
  await expect(page.locator(chip('stop'))).toBeVisible()
  await settled(page)
  now = await laid(page)
  const name = await scenarioName(page)
  await expect(page.locator(`${chip('stop')} .lean-chip__count`)).toBeVisible()
  expect([now.saysCut, now.nameWhole, name.letters >= 3, now.cut, now.on], `at a stop with nothing said the name shows ${name.letters} of ${name.all} letters and the row keeps ${name.spare} px empty beside it (the place line ${now.forms[0]})`).toEqual([true, true, true, [], []])

  // One sign, the stop: a saying of eighty letters is whole, and the place's name stands.
  now = await said(news(80))
  expect([await sayingWhole(), now.saysCut, now.nameWhole, now.cut, now.on], `the place line ${now.forms[0]}`).toEqual([true, true, true, [], []])
  // The app's own warning of a breakpoint where no work arrives: whole, to its point.
  await selectShape(page, (await shapeCalled(page, 'Skills')).id)
  await page.keyboard.press('Alt+p')
  await expect(page.locator(WORDS)).toHaveText(/^A breakpoint on Skills will not stop this run: .+\.$/)
  await settled(page)
  expect(await sayingWhole()).toBe(true)

  // Two signs, the stop and shapes not shown: a saying of sixty letters is whole.
  await showOnly()
  now = await said(news(60))
  expect([await sayingWhole(), now.cut, now.on], `the place line ${now.forms[0]}`).toEqual([true, [], []])
  expect(errors).toEqual([])
})

test('a saying longer than its cell is read whole on a second line, at 1280 x 720 and at 1024 x 640: its plate stands inside the place line, and the line and the stage stand where they stood beside a short saying', async ({ page }) => {
  const LONG = 'The review of pull request 10 has ended with two findings, and both of them wait for an answer of yours before the release that was planned can go on.'
  const errors = await opened(page, LEAN)
  for (const [width, height] of [[1280, 720], [1024, 640]] as const) {
    await page.setViewportSize({ width, height })
    await say(page, 'Saved.')
    await expect(page.locator(WORDS)).toHaveText('Saved.')
    await settled(page)
    const before = { line: await box(page.locator(PLACE)), stage: await box(page.locator(STAGE)) }
    await say(page, LONG)
    await expect(page.locator(WORDS)).toHaveText(LONG)
    await settled(page)
    const words = await page.locator(WORDS).evaluate((cell) => ({ whole: cell.scrollWidth <= cell.clientWidth + 1 && cell.scrollHeight <= cell.clientHeight + 1, lines: Math.round(cell.clientHeight / parseFloat(getComputedStyle(cell).lineHeight)) }))
    const [, top, , tall] = await box(page.locator(SAID))
    const [, lineTop, , lineTall] = before.line
    expect([LONG.length > 80, words, top >= lineTop && top + tall <= lineTop + lineTall, await box(page.locator(PLACE)), await box(page.locator(STAGE))], `at ${width} x ${height}`).toEqual([true, { whole: true, lines: 2 }, true, before.line, before.stage])
  }
  expect(errors).toEqual([])
})

test('a saying that two lines of its cell do not hold has “Said earlier” beside it, at 1280 x 720 and at 1024 x 640: the button takes the keyboard, one press opens the list with the saying whole in its first row, and Esc closes it; the line and the stage stand where they stood, a next short saying takes the button away, and an error that is cut has it too', async ({ page }) => {
  const LONG = `${Array.from({ length: 40 }, (_, n) => `word ${n + 1} of forty`).join(', ')}.`
  const whole = (cell: Element) => cell.scrollWidth <= cell.clientWidth + 1 && cell.scrollHeight <= cell.clientHeight + 1
  const errors = await opened(page, LEAN)
  for (const [width, height] of [[1280, 720], [1024, 640]] as const) {
    await page.setViewportSize({ width, height })
    await say(page, 'Saved.')
    await expect(page.locator(WORDS)).toHaveText('Saved.')
    await expect(page.locator(EARLIER)).toBeHidden()
    await settled(page)
    const before = { line: await box(page.locator(PLACE)), stage: await box(page.locator(STAGE)) }
    await say(page, LONG)
    await expect(page.locator(WORDS)).toHaveText(LONG)
    await expect(page.locator(EARLIER)).toBeVisible()
    await settled(page)
    const words = { lines: await page.locator(WORDS).evaluate((cell) => Math.round(cell.clientHeight / parseFloat(getComputedStyle(cell).lineHeight))), whole: await page.locator(WORDS).evaluate(whole) }
    const [left, , wide] = await box(page.locator(EARLIER))
    // The row with the button in it is no wider than the line, and the button stands inside the window.
    const rowFits = await page.locator(PLACE).evaluate((line) => line.firstElementChild!.getBoundingClientRect().width <= line.getBoundingClientRect().width + 1)
    expect([words, await page.locator(EARLIER).innerText(), rowFits, left + wide <= width, await box(page.locator(PLACE)), await box(page.locator(STAGE))], `at ${width} x ${height}`).toEqual([{ lines: 2, whole: false }, SAID_EARLIER, true, true, before.line, before.stage])
    // By the keyboard: the button is a stop of Tab, and Enter on it opens the list.
    expect(await page.locator(EARLIER).evaluate((button: HTMLButtonElement) => button.tabIndex)).toBe(0)
    await page.locator(EARLIER).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator(LIST)).toBeVisible()
    await expect(page.locator(`${ROWS} .lean-said-list__words`).first()).toHaveText(LONG)
    expect(await page.locator(`${ROWS} .lean-said-list__words`).first().evaluate(whole), `the first row at ${width} x ${height}`).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.locator(LIST)).toHaveCount(0)
    await expect(page.locator(EARLIER)).toBeVisible()
    await say(page, 'Copied.')
    await expect(page.locator(WORDS)).toHaveText('Copied.')
    await expect(page.locator(EARLIER)).toBeHidden()
    await settled(page)
    expect([await box(page.locator(PLACE)), await box(page.locator(STAGE))], `after it, at ${width} x ${height}`).toEqual([before.line, before.stage])
  }
  await say(page, `Not done: ${LONG}`, 'error')
  await expect(page.locator(WORDS)).toHaveText(`Not done: ${LONG}`)
  await expect(page.locator(EARLIER)).toBeVisible()
  await expect(page.locator(EARLIER)).toHaveText(SAID_EARLIER)
  expect(errors).toEqual([])
})

test('at the two largest sizes of the text a saying longer than its cell stays on one line with “Said earlier” beside it, at 1280 x 720 and at 1024 x 640: its plate stands inside the place line, the line and the stage stand where they stood, a short saying has no button, and at the usual text the same saying is on two lines again', async ({ page }) => {
  const LONG = `${Array.from({ length: 10 }, (_, n) => `word ${n + 1} of ten`).join(', ')}.`
  const SIZES = ['100', '115', '130', '150']
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  /** The pair of the foot line, pressed until the root wears the size. */
  async function toSize(text: string): Promise<void> {
    const pair = page.locator('.chrome-status__text-size button')
    for (let now = await textSize(); now !== text; now = await textSize()) {
      const next = SIZES[SIZES.indexOf(now) + (Number(text) > Number(now) ? 1 : -1)]
      await press(page, Number(text) > Number(now) ? pair.last() : pair.first())
      await expect.poll(textSize).toBe(next)
    }
    await settled(page)
  }
  const words = () => page.locator(WORDS).evaluate((cell) => ({ whole: cell.scrollWidth <= cell.clientWidth + 1 && cell.scrollHeight <= cell.clientHeight + 1, lines: Math.round(cell.clientHeight / parseFloat(getComputedStyle(cell).lineHeight)) }))
  const errors = await opened(page, LEAN)
  // Each state is one press of the pair or one change of the window from the one before.
  for (const [width, height, text] of [[1280, 720, '130'], [1280, 720, '150'], [1024, 640, '150'], [1024, 640, '130']] as const) {
    await page.setViewportSize({ width, height })
    await settled(page)
    await toSize(text)
    // A press of the pair says its own sentence: the sayings are laid after it.
    await say(page, 'Saved.')
    await expect(page.locator(WORDS)).toHaveText('Saved.')
    await expect(page.locator(EARLIER)).toBeHidden()
    await settled(page)
    const before = { line: await box(page.locator(PLACE)), stage: await box(page.locator(STAGE)) }
    expect(await words(), `a short saying at ${text} per cent at ${width} x ${height}`).toEqual({ whole: true, lines: 1 })
    await say(page, LONG)
    await expect(page.locator(WORDS)).toHaveText(LONG)
    await expect(page.locator(EARLIER)).toBeVisible()
    await settled(page)
    const [, top, , tall] = await box(page.locator(SAID))
    const [, lineTop, , lineTall] = before.line
    expect([await words(), await page.locator(EARLIER).innerText(), top >= lineTop && top + tall <= lineTop + lineTall, await box(page.locator(PLACE)), await box(page.locator(STAGE))], `at ${text} per cent at ${width} x ${height}`).toEqual([{ whole: false, lines: 1 }, SAID_EARLIER, true, before.line, before.stage])
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await settled(page)
  await toSize(SIZES[0])
  await say(page, LONG)
  await expect(page.locator(WORDS)).toHaveText(LONG)
  await expect(page.locator(EARLIER)).toBeHidden()
  await settled(page)
  expect(await words(), 'at the usual text').toEqual({ whole: true, lines: 2 })
  expect(errors).toEqual([])
})

/**
 * The controls a person has in sight, as this census counts them: every button, tab, link, field and row
 * of a list that has more than 4 x 4 px inside the window, is not hidden, and is the page's top thing (itself, a
 * part of it or its label) at one of five points of it; what takes no pointer counts where it is drawn.
 */
const controlsInSight = (page: Page) =>
  page.evaluate(() => {
    const LIST = 'button,[role=button],[role=tab],[role=menuitem],[role=switch],[role=slider],[role=combobox],[role=option],a,input,select,textarea,summary'
    const takesNoPointer = (el: Element, upTo: Element): boolean => {
      for (let k: Element | null = el; k && k !== upTo; k = k.parentElement) if (getComputedStyle(k).pointerEvents === 'none') return true
      return false
    }
    let seen = 0
    for (const el of document.querySelectorAll<HTMLElement>(LIST)) {
      const box = el.getBoundingClientRect()
      const [x, y] = [Math.max(0, box.left), Math.max(0, box.top)]
      const [w, h] = [Math.min(window.innerWidth, box.right) - x, Math.min(window.innerHeight, box.bottom) - y]
      const style = getComputedStyle(el)
      if (w <= 4 || h <= 4 || style.visibility === 'hidden' || style.display === 'none' || (el instanceof HTMLInputElement && el.type === 'hidden')) continue
      const atTop = (fx: number, fy: number): boolean => {
        const hit = document.elementFromPoint(x + w * fx, y + h * fy)
        if (!hit) return false
        if (hit === el || el.contains(hit) || (hit.contains(el) && takesNoPointer(el, hit))) return true
        const labels = [...((el as HTMLInputElement).labels ?? []), ...(el.closest('label') ? [el.closest('label')!] : [])]
        return labels.some((label) => label === hit || label.contains(hit))
      }
      if (style.pointerEvents === 'none' ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]].some(([fx, fy]) => atTop(fx, fy))) seen += 1
    }
    return seen
  })
/** The share of the window, in per cent, where the drawing is free: where the topmost thing is the stage's own canvas, asked on a grid of 8 px. */
const freeDrawing = (page: Page) =>
  page.locator(STAGE).evaluate((stage) => {
    const canvas = stage.querySelector('canvas')
    let free = 0
    let all = 0
    for (let y = 4; y < window.innerHeight; y += 8) {
      for (let x = 4; x < window.innerWidth; x += 8) {
        all += 1
        if (document.elementFromPoint(x, y) === canvas) free += 1
      }
    }
    return Math.round((free / all) * 1000) / 10
  })

test('the census of controls holds (a guard): each place as it opens in the simple UI, and Basic, has no more controls in sight than the look’s bar names, and Build no more once something was said and after “Back to the start”, and with a run in hand no more than were found there; the stage has the room’s width and height in every one; in Build and in Observe the drawing is free in no less of the window, and the example stands at no smaller a zoom, than the bar names', async ({ page }) => {
  test.slow()
  // Each bar of the controls counts what the census found once the rail had left the simple UI, and one more; Simulate
  // reads one more on some loads, and its bar counts that reading and one. The drawing's free share and the example's
  // zoom are held at what was found. (A stage of 1280 by 544 with nothing on it is 75.6 per cent of the window's
  // points: the strip of the open diagrams and the tool line have 70 px of the stage's height.)
  const NO_MORE: [string, string, number][] = [
    ['Build', `${BUILD}&view=build`, 31], // found 30
    ['Observe', `${BUILD}&view=observe`, 43], // found 42
    ['Story', `${BUILD}&view=story`, 41], // found 40
    ['Simulate', `${BUILD}&view=simulate`, 49], // found 47, and 48
    ['Bottleneck', `${BUILD}&view=bottleneck`, 49], // found 48
    ['Phases', `${BUILD}&view=phases`, 32], // found 31
    ['Movie', `${BUILD}&view=movie`, 39], // found 38
    ['Basic', `${BUILD}&app=basic`, 25], // found 24
  ]
  // Found: Build free in 74.9 per cent of the window, Observe in 66 per cent, the example at zoom 23 in both.
  const AT_LEAST: Record<string, [number, number]> = { Build: [74.9, 23], Observe: [66, 23] }
  const errors: string[] = []
  const figures: string[] = []
  for (const [name, query, most] of NO_MORE) {
    errors.push(...(await opened(page, `${query}&shell=lean`)))
    await expect(page.locator(FOOT)).toBeVisible()
    await viewAtRest(page)
    const controls = await controlsInSight(page)
    const free = await freeDrawing(page)
    const zoom = await page.evaluate(() => window.__app.useUI.getState().zoomPercent as number)
    figures.push(`${name}: ${controls} controls, free ${free} per cent, zoom ${zoom}`)
    expect(controls, `${name}: controls in sight as it opens`).toBeLessThanOrEqual(most)
    expect((await box(page.locator(STAGE))).slice(2), `${name}: the stage’s width and height`).toEqual([1280, 544])
    const least = AT_LEAST[name]
    if (least) expect([free >= least[0], zoom >= least[1]], `${name}: free ${free} per cent (at least ${least[0]}), zoom ${zoom} (at least ${least[1]})`).toEqual([true, true])
    if (name === 'Observe') {
      // With a run in hand, played and paused by the key: the stepping card is on the drawing beside the run bar.
      await page.keyboard.press(PLAY_KEY)
      await page.waitForFunction(() => window.__app.factory.useRun.getState().playing)
      await page.keyboard.press(PLAY_KEY)
      await page.waitForFunction(() => !window.__app.factory.useRun.getState().playing)
      await viewAtRest(page)
      const inHand = await controlsInSight(page)
      figures.push(`Observe with a run in hand: ${inHand} controls`)
      expect(inHand, 'Observe with a run in hand').toBeLessThanOrEqual(50) // found 49
      // At a stop of a breakpoint, played to by the key, with nothing pressed: the chip of the place line says the stop, with "Continue".
      await playToTheStop(page)
      await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
      await viewAtRest(page)
      const atStop = await controlsInSight(page)
      figures.push(`Observe at a stop of a breakpoint: ${atStop} controls`)
      expect(atStop, 'Observe at a stop of a breakpoint').toBeLessThanOrEqual(55) // found 54
    }
    if (name !== 'Build') continue
    // Once something was said: the saying is words, and "Said earlier" is a row of "More": no control more.
    await say(page, 'Something is said.')
    await expect(page.locator(EARLIER)).toBeHidden()
    expect(await controlsInSight(page), 'Build once something was said').toBeLessThanOrEqual(most)
    // With a run in hand, played and paused by the key: the run bar and the stepping card are on the drawing.
    await page.keyboard.press(PLAY_KEY)
    await page.waitForFunction(() => window.__app.factory.useRun.getState().playing && window.__app.factory.useRun.getState().beat >= 0)
    await page.keyboard.press(PLAY_KEY)
    await page.waitForFunction(() => !window.__app.factory.useRun.getState().playing)
    await viewAtRest(page)
    const inHand = await controlsInSight(page)
    figures.push(`Build with a run in hand: ${inHand} controls`)
    expect(inHand, 'Build with a run in hand').toBeLessThanOrEqual(45) // found 44
    // After "Back to the start", by its key as the registry says it: the run bar and the stepping card have left the drawing again.
    await page.keyboard.press(await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((command) => command.id === 'run.restart')?.keys?.[0] ?? ''))
    await page.waitForFunction(() => !window.__app.factory.useRun.getState().playing && window.__app.factory.useRun.getState().beat < 0)
    await viewAtRest(page)
    const atStart = await controlsInSight(page)
    figures.push(`Build after “Back to the start”: ${atStart} controls`)
    expect(atStart, 'Build after “Back to the start”').toBeLessThanOrEqual(most)
  }
  test.info().annotations.push({ type: 'the figures read', description: figures.join(' | ') })
  expect(errors).toEqual([])
})

/** The scenario's name in the picker: how many of its letters stand in sight, whether its ink has room and ends before the picker's arrow, and how many px the classic row keeps empty between the picker and the run's chip. */
const scenarioName = (page: Page) =>
  page.locator(`${PLACE} [data-testid="scenario-picker"] button`).evaluate((button) => {
    const node = document.createTreeWalker(button, NodeFilter.SHOW_TEXT).nextNode()!
    const style = getComputedStyle(button)
    const box = button.getBoundingClientRect()
    // The name's ink has the button's box less its paddings; the arrow is the button's last sign, drawn inside its right padding.
    const inkLeft = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)
    const inkRight = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
    const arrow = getComputedStyle(button, '::after')
    const arrowLeft = box.right - parseFloat(style.borderRightWidth) - parseFloat(arrow.right) - parseFloat(arrow.width) - 2
    const pen = document.createElement('canvas').getContext('2d')!
    pen.font = style.font
    const room = inkRight - (button.scrollWidth > button.clientWidth ? pen.measureText('…').width : 0)
    const range = document.createRange()
    const text = node.textContent ?? ''
    let letters = 0
    for (let i = 1; i <= text.length; i += 1) {
      range.setStart(node, 0)
      range.setEnd(node, i)
      if (range.getBoundingClientRect().right > room + 0.5) break
      letters = i
    }
    const row = button.closest('[data-testid="scenario-picker"]')!.parentElement!
    const chip = row.querySelector('[data-testid="run-chip"]')
    const spare = chip ? chip.getBoundingClientRect().left - button.closest('[data-testid="scenario-picker"]')!.getBoundingClientRect().right - parseFloat(getComputedStyle(row).columnGap) : 0
    return { letters, all: text.length, inkBeforeTheArrow: inkRight - inkLeft > 0 && inkRight <= arrowLeft + 0.5, spare: Math.round(spare) }
  })

test('the scenario’s name beside what was last said: after a delete in Story the name takes what the line has spare (while it is cut the classic row keeps no room empty beside it) and shows its three letters or more, and Delete’s sentence is whole; at its least, at each of the four sizes of the text, three letters of the name and its “…” stand, and the name’s ink ends before the picker’s arrow', async ({ page }) => {
  // In Story: Build's place line draws no picker (the scenario is a row of "More" there), and Story's keeps it.
  const errors = await opened(page, `${BUILD}&view=story&shell=lean`)
  const went = await shapeCalled(page, 'Dreaming')
  await pressShape(page, 'Dreaming')
  await page.keyboard.press('Delete')
  await expect(page.locator(WORDS)).toHaveText(deletedBesideUndo({ name: 'Dreaming', shapes: 1, connectors: went.connectors }))
  await settled(page)
  // The saying stands whole in its box, and the name beside it has what the row had spare.
  expect(await page.locator(WORDS).evaluate((words) => words.scrollWidth <= words.clientWidth + 1 && words.scrollHeight <= words.clientHeight + 1)).toBe(true)
  const beside = await scenarioName(page)
  expect([beside.letters >= 3, beside.letters === beside.all || beside.spare <= 1, beside.inkBeforeTheArrow], `beside Delete’s sentence the name shows ${beside.letters} of ${beside.all} letters and the row keeps ${beside.spare} px empty beside it`).toEqual([true, true, true])
  // A saying that takes all the room the line has: the name is at its least, at each size of the text.
  const LONG = 'A saying that is long enough to take all the room that the place line has, at any size of the text and in any window that a person has: it ends in the line’s own sign.'
  const textSize = () => page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')
  for (const size of ['100', '115', '130', '150']) {
    if ((await textSize()) !== size) {
      await press(page, page.locator('.chrome-status__text-size button').last())
      await expect.poll(textSize).toBe(size)
    }
    // A press of the pair says its own sentence: the long one is said again after it.
    await say(page, LONG)
    await expect(page.locator(WORDS)).toHaveText(LONG)
    await settled(page)
    await settled(page)
    const least = await scenarioName(page)
    expect([least.letters >= 3, least.letters < least.all, least.inkBeforeTheArrow], `at ${size} per cent the name shows ${least.letters} of ${least.all} letters`).toEqual([true, true, true])
  }
  expect(errors).toEqual([])
})
