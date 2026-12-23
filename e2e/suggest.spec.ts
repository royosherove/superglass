import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SHAPE } from '../src/factory/words/leanLines.ts'
import { MORE } from '../src/scene/overlay/shapeMenuWords.ts'
import { openApp, stageCentre, ui, viewAtRest } from './helpers.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/**
 * A new shape offers what usually goes with it, one press away: the things commonly attached to it, such as
 * a memory or a sandbox, hover beside it unless one is close already, and choosing one makes that shape and
 * connects it to the agent; there is such a list for what commonly sets an agent off as well.
 * That case at 1280 x 720, with a real pointer and real keys: the
 * drawing is read from the app, the offers from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Drawing {
  shapes: Array<{ id: string; label: string; concept: string | null; kind: string; x: number; z: number; width: number; depth: number; layerId: string }>
  /** Each connector as "from > to", with "(stored)" where something is stored on it for a run. */
  connectors: string[]
  selected: string[]
  typing: boolean
  steps: number
  unsaved: boolean
  whole: string
}

const drawing = (page: Page): Promise<Drawing> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const store = useDoc.getState() as { doc: { nodes: Record<string, any>; edges: Record<string, any> }; past: unknown[]; dirty: boolean }
    const ui = useUI.getState() as { selection: { nodeIds: string[] }; editing: unknown }
    const { nodes, edges } = store.doc
    return {
      shapes: Object.values(nodes).map((node) => ({ id: node.id, label: node.label, concept: node.concept ?? null, kind: node.kind, x: node.position.x, z: node.position.z, width: node.size.width, depth: node.size.depth, layerId: node.layerId })),
      connectors: Object.values(edges).map((edge) => `${nodes[edge.source.nodeId].label} > ${nodes[edge.target.nodeId].label}${edge.factory ? ' (stored)' : ''}`),
      selected: ui.selection.nodeIds.map((id) => nodes[id].label),
      typing: ui.editing !== null,
      steps: store.past.length,
      unsaved: store.dirty,
      whole: JSON.stringify(store.doc),
    }
  })

const labels = async (page: Page): Promise<string[]> => (await drawing(page)).shapes.map((shape) => shape.label)

/** The offers that stand beside the shape in hand, by their rows' names; none while no offer is drawn. */
const offered = (page: Page): Promise<string[]> => page.locator('.offers[data-shown] [data-offer]').evaluateAll((ones) => ones.map((one) => (one as HTMLElement).dataset.offer ?? ''))
const offer = (page: Page, id: string) => page.locator(`.offers[data-shown] [data-offer="${id}"]`)
const EVERY_OFFER = ['memory', 'sandbox', 'trigger', 'model', 'tools', 'more']
/** The rows of the open menu: the menu bar's own names are rows of another kind of menu. */
const rows = (page: Page) => page.getByRole('menu').getByRole('menuitem')

/** AI factory's Build on a new, empty drawing. */
async function newDrawing(page: Page, mode: '2d' | '3d' = '2d'): Promise<void> {
  await openApp(page, `app=factory&view=build&mode=${mode}`)
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => labels(page)).toEqual([])
}

/** Puts a shape from the list of commands by keys alone: its name's field is open afterwards. */
async function put(page: Page, what: string): Promise<void> {
  const before = (await labels(page)).length
  await page.keyboard.press('/')
  await page.keyboard.type(what, { delay: 20 })
  await page.keyboard.press('Enter')
  // With one shape selected the list's own Return has landed the shape, joined; else it waits in the hand for a second Return.
  await page.waitForFunction((count) => Object.keys(window.__app.useDoc.getState().doc.nodes).length === count + 1 || window.__app.useUI.getState().tool === 'place', before)
  if ((await labels(page)).length === before) await page.keyboard.press('Enter')
  await expect.poll(async () => (await labels(page)).length).toBe(before + 1)
  await expect.poll(async () => (await drawing(page)).typing).toBe(true)
}

/** Takes the pointer off the offers, onto an empty part of the stage. */
const pointerAway = (page: Page) => page.mouse.move(700, 130, { steps: 3 })

/** Where a shape's middle is on the page, by its name. */
const onPage = (page: Page, label: string) =>
  page.evaluate((name) => {
    const { useDoc, bridge } = window.__app
    const node = Object.values(useDoc.getState().doc.nodes as Record<string, any>).find((one) => one.label === name)
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = bridge.root!.gl.domElement.getBoundingClientRect()
    const v = camera.position.clone().set(node.position.x, 0, node.position.z).project(camera)
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }, label)

/** Takes a shape in hand by a press on its middle, once the view rests. */
async function pressOnStage(page: Page, label: string): Promise<void> {
  await viewAtRest(page)
  const at = await onPage(page, label)
  await page.mouse.click(at.x, at.y)
  await expect.poll(async () => (await drawing(page)).selected).toEqual([label])
}

/** Moves a shape through the app's store, as a test sets a distance to the unit. */
const moveTo = (page: Page, label: string, x: number, z: number) =>
  page.evaluate(
    ([name, toX, toZ]) => {
      const store = window.__app.useDoc.getState() as { doc: { nodes: Record<string, any> }; updateNode: (id: string, patch: unknown) => void }
      const node = Object.values(store.doc.nodes).find((one) => one.label === name)
      store.updateNode(node.id, { position: { x: toX, z: toZ } })
    },
    [label, x, z] as const,
  )

for (const mode of ['2d', '3d'] as const) {
  test(`T1 and T2, the first case, by the pointer (${mode}): offers beside a new agent; Memory, then Sandbox, one Undo each`, async ({ page }) => {
    await newDrawing(page, mode)
    await put(page, 'ai agent')
    const put1 = await drawing(page)

    // Beside it stand the offers, and nothing of the drawing has changed for them.
    await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
    await expect(offer(page, 'memory')).toHaveText('+Memory')
    const stood = await drawing(page)
    expect([stood.whole, stood.steps, stood.unsaved]).toEqual([put1.whole, put1.steps, put1.unsaved])
    const sandboxAt = await offer(page, 'sandbox').boundingBox()

    // "Ali", then one press on "Memory": the name is kept, a memory stands under the agent, called by it.
    await page.keyboard.type('Ali', { delay: 20 })
    await offer(page, 'memory').click()
    await expect.poll(() => labels(page)).toEqual(['Ali', 'Long-term memory'])
    const made = await drawing(page)
    expect(made.connectors).toEqual(['Ali > Long-term memory'])
    expect(made.selected).toEqual(['Ali'])
    expect(made.steps).toBe(put1.steps + 1)
    await expect(page.getByText('Added “Long-term memory”: “Ali” calls it.')).toBeVisible()

    // While the pointer is on them the other offers stand where they stood: the taken one left its gap.
    expect(await offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'memory'))
    expect((await offer(page, 'sandbox').boundingBox())?.y).toBe(sandboxAt?.y)
    await pointerAway(page)
    await expect(page.locator('.offers__gap')).toHaveCount(0)
    await expect.poll(async () => (await onPage(page, 'Long-term memory')).y - (await onPage(page, 'Ali')).y).toBeGreaterThan(40)

    // One Undo takes the memory and its connector away, and "Memory" is offered again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => labels(page)).toEqual(['Ali'])
    expect((await drawing(page)).connectors).toEqual([])
    await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)

    // "Sandbox": a zone round the agent, no connector, the agent still in hand.
    await offer(page, 'sandbox').click()
    await expect.poll(() => labels(page)).toEqual(['Ali', 'Sandbox'])
    const round = await drawing(page)
    const [agent, zone] = round.shapes
    expect(zone.kind).toBe('zone')
    expect([Math.abs(agent.x - zone.x) < zone.width / 2, Math.abs(agent.z - zone.z) < zone.depth / 2, zone.layerId === agent.layerId]).toEqual([true, true, true])
    expect(round.connectors).toEqual([])
    expect(round.selected).toEqual(['Ali'])
    await pointerAway(page)
    await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'sandbox'))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => labels(page)).toEqual(['Ali'])
  })
}

test('T3, several in a row by keys alone: the menu opens at the shape with its first row lit, the agent stays in hand, Escape is one press', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await page.keyboard.type('Ali', { delay: 20 })

  // While the name is typed the key is the name's (a key that types is never taken from a field): no menu.
  await page.keyboard.press('Alt+r')
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect((await drawing(page)).typing).toBe(true)

  await page.keyboard.press('Enter')
  await page.keyboard.press('Alt+r')
  await expect(page.getByRole('menu', { name: 'What goes with this shape' })).toBeVisible()
  await expect(rows(page)).toHaveCount(13)
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Ali', 'Long-term memory'])

  await page.keyboard.press('Alt+r')
  await page.keyboard.type('mo', { delay: 40 })
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Ali', 'Long-term memory', 'Model'])

  await page.keyboard.press('Alt+r')
  await page.keyboard.type('to', { delay: 40 })
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Ali', 'Long-term memory', 'Model', 'MCP server'])

  const built = await drawing(page)
  expect(built.connectors).toEqual(['Ali > Long-term memory', 'Ali > Model', 'Ali > MCP server'])
  expect(built.selected).toEqual(['Ali'])

  // A row the shape has already is greyed and names the shape that counts.
  await page.keyboard.press('Alt+r')
  await expect(page.getByRole('menuitem', { name: /Memory/ })).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('menuitem', { name: /Memory/ })).toContainText('“Long-term memory” is connected already')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  // Escape lets go of the selection and the offers go with it, in one press.
  await expect.poll(() => offered(page)).not.toEqual([])
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await drawing(page)).selected).toEqual([])
  expect(await offered(page)).toEqual([])
})

test('T4, close: an item that is connected, or within 120 units on the layer, is not offered; on another layer it is', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'long-term memory')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await put(page, 'ai agent')
  await page.keyboard.press('Enter')
  expect((await drawing(page)).connectors).toEqual([])
  const [memory, agent] = (await drawing(page)).shapes
  /** The x of the memory's middle that leaves `air` units between the two footprints, the agent standing at 0, 0. */
  const beside = (air: number): number => agent.width / 2 + air + memory.width / 2
  await moveTo(page, 'Agent', 0, 0)

  // 100 units from it on its layer: no "Memory", and the menu says why.
  await moveTo(page, 'Long-term memory', beside(100), 0)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'memory'))
  await page.keyboard.press('Alt+r')
  await expect(page.getByRole('menuitem', { name: /Memory/ })).toContainText('“Long-term memory” stands beside it, not connected')
  await page.keyboard.press('Escape')

  // 120 against 121 units, and 400.
  await moveTo(page, 'Long-term memory', beside(120), 0)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'memory'))
  await moveTo(page, 'Long-term memory', beside(121), 0)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
  await moveTo(page, 'Long-term memory', beside(400), 0)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)

  // 100 units away in plan on ANOTHER layer: offered.
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState() as { doc: { nodes: Record<string, any> }; addLayer: () => string; updateNode: (id: string, patch: unknown) => void }
    const node = Object.values(store.doc.nodes).find((one) => one.label === 'Long-term memory')
    store.updateNode(node.id, { layerId: store.addLayer() })
  })
  await moveTo(page, 'Long-term memory', beside(100), 0)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)

  // Chosen and then dragged 600 units away, still connected: not offered.
  await offer(page, 'memory').click()
  await pointerAway(page)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'memory'))
  const made = (await drawing(page)).shapes.at(-1)!
  await page.evaluate(([id]) => (window.__app.useDoc.getState() as { updateNode: (id: string, patch: unknown) => void }).updateNode(id, { position: { x: 0, z: 900 } }), [made.id])
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'memory'))
})

test('T5, what starts an agent: "Trigger" opens one list of fifteen; the chosen one stands at the left and leads into the agent', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await page.keyboard.type('Ali', { delay: 20 })
  await offer(page, 'trigger').click()
  await expect(page.getByRole('menu', { name: 'What starts “Ali”' })).toBeVisible()
  expect(await rows(page).allTextContents()).toEqual([
    'Chat message',
    'New ticket',
    'Schedule',
    'Webhook',
    'Alarm',
    'PR event',
    'Code push',
    'Failed build',
    'Monitor',
    'Event',
    'Incoming email',
    'File change',
    'API call',
    'Manual run',
    'Agent handoff',
  ])
  // Enter after the press on "Trigger" presses no offer and makes nothing.
  await page.keyboard.press('Enter')
  expect(await labels(page)).toEqual(['Ali'])

  for (const trigger of ['Schedule', 'Chat message', 'Webhook']) {
    if (!(await page.getByRole('menu').count())) await offer(page, 'trigger').click()
    await page.getByRole('menuitem', { name: trigger, exact: true }).click()
    await expect.poll(() => labels(page)).toEqual(['Ali', trigger])
    const made = await drawing(page)
    expect(made.connectors).toEqual([`${trigger} > Ali`])
    expect(made.selected).toEqual(['Ali'])
    await expect(page.getByText(`Added “${trigger}” in front of “Ali”: work starts there now.`)).toBeVisible()
    expect((await onPage(page, trigger)).x).toBeLessThan((await onPage(page, 'Ali')).x)
    // "Trigger" no longer stands beside the agent; the menu still has it, with that trigger greyed.
    await pointerAway(page)
    await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'trigger'))
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => labels(page)).toEqual(['Ali'])
    await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
  }
})

test('the pack Open Factory Spec: a new Foreman is offered its runner and its automation; one press adds each, the runner used and the automation in front', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'foreman')
  await expect.poll(() => offered(page)).toEqual(['runner', 'automation', 'more'])
  await expect(offer(page, 'runner')).toHaveText('+Runner')
  await expect(offer(page, 'automation')).toHaveText('+Automation')

  await offer(page, 'runner').click()
  await expect.poll(() => labels(page)).toEqual(['Foreman', 'Runner'])
  await expect(page.getByText('Added “Runner”: “Foreman” uses it.')).toBeVisible()
  await offer(page, 'automation').click()
  await expect.poll(() => labels(page)).toEqual(['Foreman', 'Runner', 'Automation'])
  expect((await drawing(page)).connectors).toEqual(['Foreman > Runner', 'Automation > Foreman'])
  await expect(page.getByText('Added “Automation” in front of “Foreman”: work starts there now.')).toBeVisible()
})

test('the pack Open Factory Spec: a new stage is offered the worker that does it and a human gate; one press adds each', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'blueprint stage')
  await expect.poll(() => offered(page)).toEqual(['stage-worker', 'gate', 'more'])
  await expect(offer(page, 'stage-worker')).toHaveText('+Worker')
  await expect(offer(page, 'gate')).toHaveText('+Human gate')

  await offer(page, 'stage-worker').click()
  await expect.poll(() => labels(page)).toEqual(['Stage', 'Worker'])
  await expect(page.getByText('Added “Worker”: “Stage” uses it.')).toBeVisible()
  await offer(page, 'gate').click()
  await expect.poll(() => labels(page)).toEqual(['Stage', 'Worker', 'Human gate'])
  expect((await drawing(page)).connectors).toEqual(['Stage > Worker', 'Stage > Human gate'])
  await expect(page.getByText('Added “Human gate”: “Stage” calls it.')).toBeVisible()
})

test('a new LLM gateway and a new Tool gateway are each offered what goes with them: one press adds it, connected, and the app says so; an Approval gate has its inbox in the menu alone', async ({ page }) => {
  for (const [what, host, row, word, made] of [
    ['llm gateway', 'LLM gateway', 'gateway-model', 'Model', 'LLM inference'],
    ['tool gateway', 'Tool gateway', 'gateway-tools', 'Tools', 'MCP server'],
  ] as const) {
    // Each on a drawing of its own: no shape of one counts as close to the next.
    await newDrawing(page)
    await put(page, what)
    await expect.poll(() => offered(page)).toEqual([row, 'more'])
    await expect(offer(page, row)).toHaveText(`+${word}`)

    await offer(page, row).click()
    await expect.poll(() => labels(page)).toEqual([host, made])
    const built = await drawing(page)
    expect(built.connectors).toEqual([`${host} > ${made}`])
    expect(built.selected).toEqual([host])
    await expect(page.getByText(`Added “${made}”: “${host}” calls it.`)).toBeVisible()
    await pointerAway(page)
    await expect.poll(() => offered(page)).toEqual([])

    // The menu has the one row, greyed now, and names the shape that counts.
    await page.keyboard.press('Alt+r')
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).first()).toHaveAttribute('aria-disabled', 'true')
    await expect(rows(page).first()).toContainText(`“${made}” is connected already`)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => labels(page)).toEqual([host])
    expect((await drawing(page)).connectors).toEqual([])
    await expect.poll(() => offered(page)).toEqual([row, 'more'])
  }

  // An approval gate: its one row is in the menu, where it says what the inbox is to the gate.
  await newDrawing(page)
  await put(page, 'approval gate')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await drawing(page)).typing).toBe(false)
  await page.keyboard.press('Alt+r')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toContainText('Inbox')
  await expect(rows(page).first()).toContainText('where the question waits')
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Approval', 'Inbox'])
  const asked = await drawing(page)
  expect(asked.connectors).toEqual(['Approval > Inbox'])
  expect(asked.selected).toEqual(['Approval'])
  await expect(page.getByText('Added “Inbox”: “Approval” calls it.')).toBeVisible()
  // Nothing stood beside the gate, and nothing stands beside it now.
  expect(await offered(page)).toEqual([])
})

for (const mode of ['2d', '3d'] as const) {
  test(`a new Inbox is offered a person (${mode}): one press adds Human in the loop at its side, handed its work, and the app says so; the list greys the row; Undo takes the person away and the offer stands again; the Inbox that the list of an Approval gate made is offered the same; an Inbox that hands its work on already is offered nothing`, async ({ page }) => {
    await newDrawing(page, mode)
    await put(page, 'inbox')
    await expect.poll(() => offered(page)).toEqual(['inbox-person', 'more'])
    await expect(offer(page, 'inbox-person')).toHaveText('+Person')

    await offer(page, 'inbox-person').click()
    await expect.poll(() => labels(page)).toEqual(['Inbox', 'Human in the loop'])
    const built = await drawing(page)
    expect(built.connectors).toEqual(['Inbox > Human in the loop'])
    expect(built.selected).toEqual(['Inbox'])
    // The person stands on the inbox's layer, in the inbox's own row of it.
    expect(built.shapes[1].layerId).toBe(built.shapes[0].layerId)
    expect(Math.abs(built.shapes[1].z - built.shapes[0].z)).toBe(0)
    await expect(page.getByText('Added “Human in the loop”: “Inbox” hands work to it.')).toBeVisible()
    // On the page it stands at the right of the inbox: level with it in the flat view, and in 3D, where a row of the layer runs down the page at a slant, further to the side than down.
    await viewAtRest(page)
    const [inbox, person] = [await onPage(page, 'Inbox'), await onPage(page, 'Human in the loop')]
    expect(person.x).toBeGreaterThan(inbox.x)
    expect(Math.abs(person.y - inbox.y)).toBeLessThanOrEqual(mode === '2d' ? 2 : person.x - inbox.x)
    await pointerAway(page)
    await expect.poll(() => offered(page)).toEqual([])

    // The list has the one row, greyed now, and names the shape that counts.
    await page.keyboard.press('Alt+r')
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).first()).toHaveAttribute('aria-disabled', 'true')
    await expect(rows(page).first()).toContainText('“Human in the loop” is connected already')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)

    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => labels(page)).toEqual(['Inbox'])
    expect((await drawing(page)).connectors).toEqual([])
    await expect.poll(() => offered(page)).toEqual(['inbox-person', 'more'])

    // The inbox that the list of an approval gate made: pressed on the stage, it is offered its person.
    await newDrawing(page, mode)
    await put(page, 'approval gate')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await drawing(page)).typing).toBe(false)
    await page.keyboard.press('Alt+r')
    await expect(rows(page)).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect.poll(() => labels(page)).toEqual(['Approval', 'Inbox'])
    await pressOnStage(page, 'Inbox')
    await expect.poll(() => offered(page)).toEqual(['inbox-person', 'more'])

    // An inbox that hands its work to an agent already: nothing stands beside it, and the list says why.
    await newDrawing(page, mode)
    await put(page, 'inbox')
    await put(page, 'ai agent')
    expect((await drawing(page)).connectors).toEqual(['Inbox > Agent'])
    await page.keyboard.press('Enter')
    await pressOnStage(page, 'Inbox')
    await expect.poll(() => offered(page)).toEqual([])
    await page.keyboard.press('Alt+r')
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).first()).toHaveAttribute('aria-disabled', 'true')
    await expect(rows(page).first()).toContainText('It hands work to “Agent” already')
  })
}

test('the list of what goes with an agent has the row Identity: by keys alone it adds an Identity under the agent, connected, and the app says so; the row is then greyed; Undo takes the Identity away; nothing new stands beside the agent', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await page.keyboard.type('Ali', { delay: 20 })
  await page.keyboard.press('Enter')
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)

  await page.keyboard.press('Alt+r')
  await expect(rows(page)).toHaveCount(13)
  const identity = rows(page).filter({ hasText: 'Identity' })
  await expect(identity).toContainText('who it acts as')
  await page.keyboard.type('id', { delay: 40 })
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Ali', 'Identity'])

  const built = await drawing(page)
  expect(built.connectors).toEqual(['Ali > Identity'])
  expect(built.selected).toEqual(['Ali'])
  await expect(page.getByText('Added “Identity”: “Ali” is connected to it.')).toBeVisible()
  // The Identity stands on the agent's layer, further down it.
  const [agent, made] = built.shapes
  expect(made.layerId).toBe(agent.layerId)
  expect(made.z).toBeGreaterThan(agent.z)
  // The row is in the menu alone: the offers beside the agent are the six they were.
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)

  await page.keyboard.press('Alt+r')
  await expect(identity).toHaveAttribute('aria-disabled', 'true')
  await expect(identity).toContainText('“Identity” is connected already')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => labels(page)).toEqual(['Ali'])
  expect((await drawing(page)).connectors).toEqual([])
})

test('a new AI model is offered a gateway in front: one press adds an LLM gateway at its left that calls it, and the app says so; the list greys the row; Undo takes the gateway away', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai model')
  await expect.poll(() => offered(page)).toEqual(['model-gateway', 'more'])
  await expect(offer(page, 'model-gateway')).toHaveText('+Gateway in front')

  await offer(page, 'model-gateway').click()
  await expect.poll(() => labels(page)).toEqual(['Model', 'LLM gateway'])
  const built = await drawing(page)
  // The connector leads from the gateway into the model, with nothing stored for a run.
  expect(built.connectors).toEqual(['LLM gateway > Model'])
  expect(built.selected).toEqual(['Model'])
  const [model, gateway] = built.shapes
  expect([gateway.x < model.x, gateway.z === model.z]).toEqual([true, true])
  await expect(page.getByText('Added “LLM gateway”: it calls “Model”.')).toBeVisible()
  await pointerAway(page)
  await expect.poll(() => offered(page)).toEqual([])

  await page.keyboard.press('Alt+r')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page).first()).toHaveAttribute('aria-disabled', 'true')
  await expect(rows(page).first()).toContainText('“LLM gateway” is connected already')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => labels(page)).toEqual(['Model'])
  expect((await drawing(page)).connectors).toEqual([])
  await expect.poll(() => offered(page)).toEqual(['model-gateway', 'more'])
})

test('a new Schedule is offered an agent and a guardrail and takes one of the two; that agent has thirteen rows with Guardrail greyed; a guardrail in front of a lone agent says what is still to draw and is offered a trigger', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'schedule')
  await expect.poll(() => offered(page)).toEqual(['trigger-agent', 'trigger-guardrail', 'more'])

  await offer(page, 'trigger-agent').click()
  await expect.poll(() => labels(page)).toEqual(['Schedule', 'Agent'])
  const built = await drawing(page)
  expect(built.connectors).toEqual(['Schedule > Agent'])
  expect(built.selected).toEqual(['Schedule'])
  const [schedule, agent] = built.shapes
  expect([agent.x > schedule.x, agent.z === schedule.z]).toEqual([true, true])
  await expect(page.getByText('Added “Agent”: “Schedule” hands work to it.')).toBeVisible()
  await pointerAway(page)
  await expect.poll(() => offered(page)).toEqual([])

  // The list of the Schedule: the guardrail would make a fork, so its row is greyed and says why.
  await page.keyboard.press('Alt+r')
  await expect(rows(page)).toHaveCount(2)
  await expect(rows(page).nth(1)).toHaveAttribute('aria-disabled', 'true')
  await expect(rows(page).nth(1)).toContainText('It hands work to “Agent” already')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  // That agent in hand: the Schedule hands work to it already, so no guardrail goes in front of it.
  await pressOnStage(page, 'Agent')
  await page.keyboard.press('Alt+r')
  await expect(rows(page)).toHaveCount(13)
  const greyed = rows(page).filter({ hasText: 'Guardrail' })
  await expect(greyed).toHaveAttribute('aria-disabled', 'true')
  await expect(greyed).toContainText('“Schedule” hands work to it already')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  // A lone agent on a drawing of its own: Guardrail from the list, by keys.
  await newDrawing(page)
  await put(page, 'ai agent')
  await page.keyboard.type('Ali', { delay: 20 })
  await page.keyboard.press('Enter')
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
  await page.keyboard.press('Alt+r')
  await expect(rows(page)).toHaveCount(13)
  await page.keyboard.type('gu', { delay: 40 })
  await page.keyboard.press('Enter')
  await expect.poll(() => labels(page)).toEqual(['Ali', 'Guardrail'])
  const guarded = await drawing(page)
  expect(guarded.connectors).toEqual(['Guardrail > Ali'])
  expect(guarded.selected).toEqual(['Ali'])
  await expect(page.getByText('Added “Guardrail”: it hands work to “Ali”. Still to draw: what starts work at the guardrail, and where denied work goes.')).toBeVisible()
  // What starts the work is added at the guardrail now: "Trigger" stands beside it, and no longer beside the agent.
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((one) => one !== 'trigger'))
  await pressOnStage(page, 'Guardrail')
  await expect.poll(() => offered(page)).toEqual(['guardrail-trigger', 'more'])
  await expect(offer(page, 'guardrail-trigger')).toHaveText('+Trigger')
})

for (const [where, query] of [
  ['AI factory', 'app=factory&view=build'],
  ['Basic', 'app=basic'],
] as const) {
  test(`a shape of a drawing that was opened is offered nothing by itself: the key opens the menu (${where})`, async ({ page }) => {
    await openApp(page, `${query}&sample=ticket-to-pull-request&mode=2d`)
    const agent = await page.evaluate(() => {
      const { useDoc, useUI } = window.__app
      const nodes = Object.values(useDoc.getState().doc.nodes as Record<string, any>)
      const one = nodes.find((node) => node.concept === 'ephemeral-agent')
      ;(useUI.getState() as { select: (selection: { nodeIds: string[] }) => void }).select({ nodeIds: [one.id] })
      return one.label as string
    })
    expect((await drawing(page)).selected).toEqual([agent])
    await page.waitForTimeout(600)
    expect(await offered(page)).toEqual([])
    await page.keyboard.press('Alt+r')
    await expect(rows(page)).toHaveCount(13)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
  })
}

test('by the pointer: the Library, By pack, a press on "Blueprint stage" and a press on the stage put a stage with its worker and a human gate offered beside it', async ({ page }) => {
  await newDrawing(page)
  await page.locator('[data-rail="library"]').click()
  await page.getByRole('radiogroup', { name: 'Group shapes' }).getByRole('radio', { name: 'By pack', exact: true }).click()
  await page.locator('.rail-library [data-pick="open-factory-stage"]').click()
  await expect.poll(() => ui<string>(page, 'tool')).toBe('place')
  const middle = await stageCentre(page)
  await page.mouse.move(middle.x, middle.y, { steps: 4 })
  await page.mouse.click(middle.x, middle.y)

  await expect.poll(() => labels(page)).toEqual(['Stage'])
  await expect.poll(() => offered(page)).toEqual(['stage-worker', 'gate', 'more'])
  await expect(offer(page, 'stage-worker')).toHaveText('+Worker')
  await expect(offer(page, 'gate')).toHaveText('+Human gate')
})

test('the simple UI at its first coming, which is to Basic: nothing stands beside a new stage; the command opens the list from the right-click menu, the list of commands and its key, and a press adds the worker, connected; in AI factory the offers stand beside that stage', async ({ page }) => {
  // `openApp` keeps "AI factory" as where the simple UI was last; a browser that never was in it has no such word.
  await page.goto('/?shell=lean&mode=2d')
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await viewAtRest(page)
  expect(await ui<string>(page, 'appMode')).toBe('basic')
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => labels(page)).toEqual([])
  const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((command) => command.id === 'suggest.open')?.title ?? '')
  const list = page.getByRole('menu', { name: 'What goes with this shape', exact: true }).getByRole('menuitem')

  await page.locator(`[data-testid="lean-tools"] button:has(.k-btn__label:text-is("${SHAPE}"))`).click()
  await page.locator('.lean-shapes .lean-shapes__group', { hasText: 'Open Factory Spec' }).click()
  await page.locator('.lean-shapes [role="option"]', { hasText: 'Blueprint stage' }).click()
  await expect.poll(() => labels(page)).toEqual(['Stage'])
  await expect.poll(async () => (await drawing(page)).typing).toBe(true)
  await page.keyboard.press('Enter')
  expect((await drawing(page)).selected).toEqual(['Stage'])
  await viewAtRest(page)
  await expect(page.locator('.offers')).toHaveCount(0)
  await expect(page.getByRole('menu')).toHaveCount(0)

  // The right-click menu of the shape, under "More".
  const at = await onPage(page, 'Stage')
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await expect(shapeMenu(page)).toBeVisible()
  await (await openUnder(page, MORE)).getByRole('menuitem', { name: title }).click()
  await expect(list.locator('.k-menu__label')).toHaveText(['Worker', 'Human gate'])
  await list.filter({ hasText: 'Worker' }).click()
  await expect.poll(() => labels(page)).toEqual(['Stage', 'Worker'])
  expect(await drawing(page)).toMatchObject({ connectors: ['Stage > Worker'], selected: ['Stage'] })
  await expect(page.locator('.offers[data-shown]')).toHaveCount(0)

  // The list of commands, then the key.
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(title, { delay: 10 })
  await page.keyboard.press('Enter')
  await expect(list).toHaveCount(2)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+r')
  await expect(list).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  await page.locator('.lean-top__places').getByRole('tab', { name: 'AI factory', exact: true }).click()
  await expect.poll(() => offered(page)).toEqual(['gate', 'more'])
  await expect(offer(page, 'gate')).toHaveText('+Human gate')
})

/** The box of the first thing on the page that answers `selector`. */
const boxOn = (page: Page, selector: string) =>
  page.evaluate((what) => {
    const box = document.querySelector(what)?.getBoundingClientRect()
    return box ? { left: box.left, top: box.top, right: box.right, bottom: box.bottom } : null
  }, selector)

test('in a line of shapes in 3D the offers stand on no layer\'s name tag, and after one press the others still stand', async ({ page }) => {
  await newDrawing(page, '3d')
  await put(page, 'ai agent')
  await page.keyboard.type('Ali')
  await page.keyboard.press('Enter')
  await put(page, 'queue')
  await page.keyboard.press('Enter')
  const ali = await onPage(page, 'Ali')
  await page.mouse.click(ali.x, ali.y)
  await pointerAway(page)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)

  // The tag's middle, read from the scene: a press there is the stage's, as with no shape in hand.
  const underTag = () =>
    page.evaluate(() => {
      const { scene, camera, gl } = window.__app.bridge.root!
      const rect = gl.domElement.getBoundingClientRect()
      let tag: any = null
      scene.traverse((object: any) => {
        if (object.name === 'sheet-tab') tag = object
      })
      const middle = tag.position.clone().set(tag.userData.width / 2, tag.userData.height / 2, 0).applyMatrix4(tag.matrixWorld).project(camera)
      return document.elementFromPoint(rect.left + ((middle.x + 1) / 2) * rect.width, rect.top + ((1 - middle.y) / 2) * rect.height)?.tagName
    })
  await expect.poll(underTag).toBe('CANVAS')

  await offer(page, 'memory').click()
  await pointerAway(page)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'memory'))
  await expect.poll(underTag).toBe('CANVAS')
})

test('after "Memory" in the flat view the offers are as wide as with the name open, and the list at "Trigger" stands in the stage', async ({ page }) => {
  await newDrawing(page)
  await put(page, 'ai agent')
  await page.keyboard.type('Ali')
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
  const before = (await boxOn(page, '.offers[data-shown]'))!

  await offer(page, 'memory').click()
  await pointerAway(page)
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER.filter((id) => id !== 'memory'))
  const after = (await boxOn(page, '.offers[data-shown]'))!
  expect([after.left, after.right]).toEqual([before.left, before.right])

  await offer(page, 'trigger').click()
  await expect(rows(page)).toHaveCount(15)
  const list = (await boxOn(page, '[role="menu"]'))!
  const stage = await page.evaluate(() => {
    const box = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { top: box.top, bottom: box.bottom }
  })
  expect(list.top).toBeGreaterThanOrEqual(stage.top)
  expect(list.bottom).toBeLessThanOrEqual(stage.bottom)
})

type Edges = { left: number; top: number; right: number; bottom: number }
const apart = (a: Edges, b: Edges): boolean => a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right

/** Takes the first shape of the left bar in hand (an agent) and puts it by a click at a point of the stage: its name's field is open afterwards. */
async function putByPointer(page: Page, x: number, y: number): Promise<void> {
  const before = (await labels(page)).length
  await page.locator('button.rail__group').first().click({ position: { x: 18, y: 18 } })
  await expect(page.getByText('to drop the shape')).toBeVisible()
  // The stage drops a shape in hand where its ghost stands, and the ghost comes with the frame after the pointer: a
  // press that is quicker than a person's finds none, so the pointer comes again until the shape stands.
  await expect(async () => {
    await page.mouse.move(x, y - 4)
    await page.mouse.move(x, y, { steps: 4 })
    await page.mouse.click(x, y)
    expect((await labels(page)).length).toBe(before + 1)
  }).toPass()
}

/** The stage as the page shows it. */
const stageOnPage = (page: Page): Promise<Edges> =>
  page.evaluate(() => {
    const box = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    return { left: box.left, top: box.top, right: box.right, bottom: box.bottom }
  })

for (const mode of ['2d', '3d'] as const) {
  test(`the app's message lies on neither the offers nor the item a press made (${mode}): an agent put at the stage's middle, then "Memory"`, async ({ page }) => {
    await newDrawing(page, mode)
    const stage = await stageOnPage(page)
    await putByPointer(page, (stage.left + stage.right) / 2, (stage.top + stage.bottom) / 2)
    await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
    await offer(page, 'memory').click()
    await pointerAway(page)
    await expect(page.getByText('Added “Long-term memory”')).toBeVisible()

    // Where a message usually stands (the stage's foot, in the middle) the new memory or the offers' last rows
    // stand now: `.offers` in `NEVER_UNDER` of src/ui/Toasts.tsx lifts it clear of both, and without that word it lies on one.
    const lies = async () => {
      const [message, offers, made] = await Promise.all(['.chrome-toast', '.offers[data-shown]', '.offers--made'].map((selector) => boxOn(page, selector)))
      if (!message || !offers || !made) return { drawn: { message: message !== null, offers: offers !== null, made: made !== null } }
      return { onTheOffers: !apart(message, offers), onWhatWasMade: !apart(message, made) }
    }
    // Within the message's own time on the page: it is lifted in the frame after it is drawn.
    await expect.poll(lies, { timeout: 2_000 }).toEqual({ onTheOffers: false, onWhatWasMade: false })
  })
}

/** The middles of the nine parts of a stage cut in three across and three down. */
const NINTHS = [1 / 6, 1 / 2, 5 / 6].flatMap((down) => [1 / 6, 1 / 2, 5 / 6].map((across) => ({ across, down })))

/**
 * The point of the stage at or straight over `y`, down to the stage's `top`, that a press reaches: the legend and
 * the stage's bars lie on the middles of some ninths. Looked for by steps of 16 px, then px by px: over the card
 * "Start a factory" the free stage may be a band lower than a step.
 */
async function reachedOver(page: Page, x: number, y: number, top: number): Promise<number> {
  const at = await page.evaluate(
    ([px, from, to]) => {
      const isStage = (py: number) => document.elementFromPoint(px, py)?.tagName === 'CANVAS'
      for (const step of [16, 1]) for (let py = from; py >= to; py -= step) if (isStage(py)) return py
      return null
    },
    [x, y, top],
  )
  expect(at, `no point of the stage straight over ${x}, ${y} takes a press`).not.toBeNull()
  return at!
}

/** The offers, the shape in hand with its name (the app's own answer, served by the page's dev server) and the stage, read in one frame. */
const stood = (page: Page) =>
  page.evaluate(async (onStage) => {
    const { shapeOnScreen } = await import(/* @vite-ignore */ onStage)
    const edges = (box: { left: number; top: number; width: number; height: number }) => ({ left: box.left, top: box.top, right: box.left + box.width, bottom: box.top + box.height })
    const { bridge, useUI } = window.__app
    return {
      offers: edges(document.querySelector('.offers[data-shown]')!.getBoundingClientRect()),
      shape: edges(shapeOnScreen((useUI.getState() as { selection: { nodeIds: string[] } }).selection.nodeIds[0])),
      stage: edges(bridge.root!.gl.domElement.getBoundingClientRect()),
    }
  }, '/src/ui/whatIs/onStage.ts')

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  for (const mode of ['2d', '3d'] as const) {
    for (const [where, query] of [['alone on a new drawing', ''], ['on "Agent platform 2027"', '&sample=agent-platform-2027']] as const) {
      test(`an agent put at every ninth of the stage is offered what goes with it, whole on the stage and never on itself (${size.width} x ${size.height}, ${mode}, ${where})`, async ({ page }) => {
        await page.setViewportSize(size)
        await openApp(page, `app=factory&view=build&mode=${mode}${query}`)
        if (query === '') await page.keyboard.press('Alt+ControlOrMeta+n')
        await expect.poll(async () => (await drawing(page)).steps).toBe(0)
        const shapes = (await labels(page)).length
        const stage = await stageOnPage(page)

        for (const { across, down } of NINTHS) {
          // An empty drawing wears the card "Start a factory" over its first ninths, and a press there is the card's: the
          // point to press is asked for once the card stands (drawn in software at 1920 x 1080 it comes a frame after the drawing is empty).
          if (shapes === 0) await expect(page.getByTestId('build-start')).toBeVisible()
          const x = stage.left + (stage.right - stage.left) * across
          await putByPointer(page, x, await reachedOver(page, x, stage.top + (stage.bottom - stage.top) * down, stage.top))
          const said = `the agent put at ${across * 6}/6 across, ${down * 6}/6 down`
          await expect.poll(async () => (await offered(page)).at(-1), { message: `${said} is offered nothing` }).toBe('more')
          const now = await stood(page)
          expect([now.offers.left >= now.stage.left, now.offers.top >= now.stage.top, now.offers.right <= now.stage.right, now.offers.bottom <= now.stage.bottom], `${said}: the offers stand whole on the stage`).toEqual([true, true, true, true])
          expect(apart(now.offers, now.shape), `${said}: the offers stand off their shape and its name`).toBe(true)

          // The put and its name are one step: taken back, the next agent comes to a drawing as it was.
          await page.keyboard.press('Escape')
          await page.keyboard.press('Escape')
          await page.keyboard.press('ControlOrMeta+z')
          await expect.poll(async () => (await labels(page)).length).toBe(shapes)
        }
      })
    }
  }
}

test('"More…", "Do not offer these again": the offers go and stay away after a reload while the key still opens the list; the ticked command of the list of commands brings them back', async ({ page }) => {
  const switchId = 'suggest.switch'
  const titleOf = (id: string) => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)?.title ?? '', id)
  /** What the browser keeps of the switch: each key of the app that ends with its word, and the word kept under it. */
  const kept = () => page.evaluate(() => Object.keys(localStorage).flatMap((key) => (key.endsWith('.offers') ? [localStorage.getItem(key)] : [])))
  const on = 'Offers are on: what goes with a new shape is offered beside it, in Build of AI factory.'
  /** What the app says of the switch now: its two sentences begin as no other message does. */
  const saidNow = () =>
    page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((toast) => toast.message).filter((message) => /^(Offers are on|Nothing is offered)/.test(message)))
  const list = page.getByRole('menu', { name: 'What goes with this shape', exact: true })
  /** A new agent with its name closed, alone in hand, the view at rest: where offers stand if any come. */
  const newAgent = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    await put(page, 'ai agent')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await drawing(page)).typing).toBe(false)
    await viewAtRest(page)
  }

  await newDrawing(page)
  await newAgent()
  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
  expect(await kept()).toEqual([])

  // The list that "More…" opened ends with the row; a list that the key opened has the same rows without it.
  await offer(page, 'more').click()
  await expect(list.getByRole('menuitem')).toHaveCount(14)
  await expect(list.getByRole('separator')).toHaveCount(1)
  await expect(list.getByRole('menuitem').last()).toHaveText('Do not offer these again')
  const before = await drawing(page)
  await list.getByRole('menuitem').last().click()

  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('.offers')).toHaveCount(0)
  const off = `Nothing is offered beside a new shape any more. “${await titleOf('suggest.open')}” (Alt+R) still opens the list; the command “${await titleOf(switchId)}” brings the offers back.`
  expect(await saidNow()).toEqual([off])
  expect(await drawing(page)).toMatchObject({ steps: before.steps, unsaved: before.unsaved, whole: before.whole })
  expect(await kept()).toEqual(['off'])

  await newAgent()
  expect(await labels(page)).toHaveLength(2)
  await expect(page.locator('.offers')).toHaveCount(0)
  await page.keyboard.press('Alt+r')
  await expect(list.getByRole('menuitem')).toHaveCount(13)
  await expect(list.getByRole('separator')).toHaveCount(0)
  await expect(list.getByRole('menuitem').filter({ hasText: 'Do not offer these again' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await page.evaluate(() => document.fonts.ready)
  await viewAtRest(page)
  expect(await ui<string>(page, 'factoryView')).toBe('build')
  await newAgent()
  await expect(page.locator('.offers')).toHaveCount(0)

  // The command, by its title as the registry says it: unticked now; a run ticks it, and the agent in hand has its offers.
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(await titleOf(switchId), { delay: 10 })
  const row = page.locator(`.palette__row[data-command="${switchId}"]`)
  await expect(row).toHaveClass(/is-active/)
  await expect(row.locator('.palette__lead svg')).toHaveCount(0)
  await page.keyboard.press('Enter')

  await expect.poll(() => offered(page)).toEqual(EVERY_OFFER)
  expect(await kept()).toEqual(['on'])
  expect(await saidNow()).toEqual([on])
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(await titleOf(switchId), { delay: 10 })
  await expect(row.locator('.palette__lead svg')).toHaveCount(1)
})
