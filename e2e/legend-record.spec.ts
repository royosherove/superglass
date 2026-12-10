import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { dialogTitle } from '../src/ui/connectTo/words.ts'
import { nodeCount, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * How a shape comes to leave a record, said where a person looks for it: the legend is where they ask how to
 * make a shape leave one. Under "Shapes show: What leaves a record" the legend said only that an agent leaves none.
 * It now says what to do after it: a connector FROM the shape TO a record, and the road to one by the list of
 * commands. These cases read the two sentences whole inside the legend's card and then DO WHAT THE SECOND SAYS,
 * by real keys and a real pointer, in the classic UI and in the simple one, at 1280 x 720: on a drawing with no
 * record the road adds one; on a drawing whose record leads TO the agent, which leaves no record of it, the road
 * goes to that record by its name. The sentence counts no Return: a case presses one, and one more only where
 * the page then asks for it. Where several agents work, the sentence that names those that leave none carries
 * the road too: on a drawing of two agents the first road adds a record for the first, and the legend then sends
 * a person to that record by its name for the second (typed alone again, "Traces" would only go to the record
 * and join nothing). On the reference that sentence is whole in the card too. The words of the sentences are
 * held for every drawing by src/factory/lenses/read.test.ts.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const UIS = ['classic', 'simple'] as const
type UI = (typeof UIS)[number]

/** The status bar's button that changes the interface (e2e/lean-switch.spec.ts holds the switch itself). */
const SWITCH = 'button.chrome-status__shell'

const legend = (page: Page): Locator => page.getByTestId('legend')
const sentences = (page: Page): Locator => legend(page).locator('.factory-legend__says')
/** How many shapes a group of the choice holds, as its line says it. */
const counted = (page: Page, group: 'leaves' | 'records'): Locator => legend(page).locator(`.factory-legend__line[data-group="${group}"] .factory-legend__count`)
const rowsOfList = (page: Page): Locator => page.locator('.palette__rows [role="option"]')

interface Drawing {
  /** Each connector as "from > to", by the shapes' names. */
  connectors: string[]
  /** The selected shapes by their ids: two shapes may share a name. */
  selected: string[]
  typing: boolean
}

const drawing = (page: Page): Promise<Drawing> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { nodes, edges } = useDoc.getState().doc as { nodes: Record<string, { label: string }>; edges: Record<string, { source: { nodeId: string }; target: { nodeId: string } }> }
    const ui = useUI.getState() as { selection: { nodeIds: string[] }; editing: unknown }
    return {
      connectors: Object.values(edges).map((edge) => `${nodes[edge.source.nodeId].label} > ${nodes[edge.target.nodeId].label}`),
      selected: ui.selection.nodeIds,
      typing: ui.editing !== null,
    }
  })

/** The interface a case is about: the simple one by a press on the switch, as a person changes it. */
async function inUI(page: Page, ui: UI): Promise<void> {
  if (ui === 'classic') return
  await page.locator(SWITCH).click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
}

/** Build on a new, empty drawing, with "What leaves a record" as what the shapes show. */
async function newDrawing(page: Page, ui: UI): Promise<void> {
  await openApp(page, 'app=factory&view=build&mode=2d&lens=record')
  await inUI(page, ui)
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  await expect(legend(page)).toHaveAttribute('data-lens', 'record')
}

/**
 * "Press /, type <what> and press Return", for a shape of the list: where the shape is then in the hand the page
 * says what the next Return does, and that one is pressed too. The name's field opens on the new shape; Esc keeps
 * the name and leaves the shape selected.
 */
async function put(page: Page, what: string): Promise<void> {
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await expect(rowsOfList(page).first()).toBeVisible()
  await page.keyboard.type(what, { delay: 20 })
  await page.keyboard.press('Enter')
  await page.waitForFunction((count) => Object.keys(window.__app.useDoc.getState().doc.nodes).length === count + 1 || window.__app.useUI.getState().tool === 'place', before)
  if ((await nodeCount(page)) === before) await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  await expect.poll(async () => (await drawing(page)).typing).toBe(true)
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await drawing(page)).typing).toBe(false)
}

/** "Select it": a press on the middle of the shape of that name; where several share the name, of the one that was drawn after `earlier` of them. */
async function select(page: Page, label: string, earlier = 0): Promise<void> {
  await viewAtRest(page)
  const id = await page.evaluate(
    ([name, before]) => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; label: string }>).filter((node) => node.label === name)[before].id,
    [label, earlier] as const,
  )
  const at = await shapeOnPage(page, id)
  await page.mouse.move(at.x - 40, at.y - 30, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(async () => (await drawing(page)).selected).toEqual([id])
}

/** Whether each sentence of the legend is whole: every line of it inside the card and the window, with nothing over its two ends. */
const sentencesWhole = (page: Page): Promise<boolean[]> =>
  legend(page).evaluate((card) => {
    const within = card.getBoundingClientRect()
    return [...card.querySelectorAll('.factory-legend__says')].map((sentence) => {
      const words = document.createRange()
      words.selectNodeContents(sentence)
      return [...words.getClientRects()].every(
        (line) =>
          line.left >= within.left &&
          line.right <= within.right &&
          line.top >= within.top &&
          line.bottom <= within.bottom &&
          line.bottom <= window.innerHeight &&
          [line.left + 2, line.right - 2].every((x) => sentence.contains(document.elementFromPoint(x, line.top + line.height / 2))),
      )
    })
  })

for (const ui of UIS) {
  test(`the ${ui} UI, an agent and no record anywhere: the legend says what makes a shape leave one and the road that adds a record; done as it says, the agent leaves a record`, { tag: '@smoke' }, async ({ page }) => {
    await newDrawing(page, ui)
    await put(page, 'AI agent')
    await expect(counted(page, 'leaves')).toHaveText('0')
    await expect(counted(page, 'records')).toHaveText('0')
    await expect(sentences(page)).toHaveText([
      'Nothing here keeps a record of what the agents do.',
      'A connector from a shape to a record makes it leave one: select the shape, press /, type Traces and press Return.',
    ])
    expect(await sentencesWhole(page)).toEqual([true, true])

    await select(page, 'Agent')
    await put(page, 'Traces')

    expect((await drawing(page)).connectors).toEqual(['Agent > Traces'])
    await expect(counted(page, 'leaves')).toHaveText('1')
    await expect(counted(page, 'records')).toHaveText('1')
    await expect(sentences(page)).toHaveText(['The one agent here leaves a record.'])
  })

  test(`the ${ui} UI, a record that leads to the agent: the agent leaves no record, and the legend sends a person to that record by its name; done as it says, the agent leaves a record`, async ({ page }) => {
    await newDrawing(page, ui)
    await put(page, 'Traces')
    // The agent comes in after the selected Traces, joined FROM it: the direction that leaves no record.
    await put(page, 'AI agent')
    expect((await drawing(page)).connectors).toEqual(['Traces > Agent'])
    await expect(counted(page, 'leaves')).toHaveText('0')
    await expect(counted(page, 'records')).toHaveText('1')
    await expect(sentences(page)).toHaveText([
      'The one agent here leaves no record.',
      'A connector from it to a record makes it leave one: select it, press /, type connect to Traces and press Return.',
    ])
    expect(await sentencesWhole(page)).toEqual([true, true])

    await select(page, 'Agent')
    await page.keyboard.press('/')
    await expect(rowsOfList(page).first()).toBeVisible()
    await page.keyboard.type('connect to Traces', { delay: 20 })
    await page.keyboard.press('Enter')
    // The dialog has the record that was named marked, and asks for its own Return.
    await expect(page.locator('.connect-to__title')).toHaveText(dialogTitle('Agent'))
    await page.keyboard.press('Enter')

    await expect.poll(async () => (await drawing(page)).connectors).toEqual(['Traces > Agent', 'Agent > Traces'])
    await expect(counted(page, 'leaves')).toHaveText('1')
    await expect(sentences(page)).toHaveText(['The one agent here leaves a record.'])
  })

  test(`the ${ui} UI, two agents and no record: the road that adds a record serves the first, and the legend then sends a person to that record by its name for the second; done as it says, both agents leave a record`, async ({ page }) => {
    await newDrawing(page, ui)
    await put(page, 'AI agent')
    // The second agent comes in after the selected first, joined from it.
    await put(page, 'AI agent')
    await expect(sentences(page)).toHaveText([
      'Nothing here keeps a record of what the agents do.',
      'A connector from a shape to a record makes it leave one: select the shape, press /, type Traces and press Return.',
    ])

    await select(page, 'Agent')
    await put(page, 'Traces')

    expect((await drawing(page)).connectors).toEqual(['Agent > Agent', 'Agent > Traces'])
    await expect(counted(page, 'leaves')).toHaveText('1')
    await expect(sentences(page)).toHaveText(['1 of 2 agents leaves a record.', 'Agent leaves none: select it, press /, type connect to Traces and press Return.'])
    expect(await sentencesWhole(page)).toEqual([true, true])

    await select(page, 'Agent', 1)
    await page.keyboard.press('/')
    await expect(rowsOfList(page).first()).toBeVisible()
    await page.keyboard.type('connect to Traces', { delay: 20 })
    await page.keyboard.press('Enter')
    await expect(page.locator('.connect-to__title')).toHaveText(dialogTitle('Agent'))
    await page.keyboard.press('Enter')

    await expect.poll(async () => (await drawing(page)).connectors).toEqual(['Agent > Agent', 'Agent > Traces', 'Agent > Traces'])
    await expect(counted(page, 'leaves')).toHaveText('2')
    await expect(sentences(page)).toHaveText(['2 of 2 agents leave a record.'])
  })

  test(`the ${ui} UI, the reference, where several agents leave no record: the legend's second sentence names them and ends with the road to a record of the drawing, whole in its card`, async ({ page }) => {
    await openApp(page, 'sample=agent-platform-2027&mode=2d&lens=record')
    await inUI(page, ui)
    await expect(sentences(page)).toHaveText([/ agents? leaves? a record\.$/, / leave none: select one, press \/, type connect to Agent console and press Return\.$/])
    expect(await sentencesWhole(page)).toEqual([true, true])
  })
}
