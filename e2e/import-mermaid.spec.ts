import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { letGo, openByKeys, said, tabs } from './fileKit.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

test.use({ viewport: { width: 1280, height: 720 } })

/*
 * A Mermaid flowchart opens as a new diagram: let go on the drawing, or picked in File, Open diagram. A Mermaid
 * file that is not opened is kept as the file it is when it is let go, and said in one sentence. The files are
 * made here, a few lines each.
 */

/** Three shapes, two links with words on one of them, and a subgraph around the last shape. */
const PLAN = ['flowchart LR', '  A[Orders] --> B{Paid}', '  B -->|yes| C[(Ledger)]', '  subgraph office [Back office]', '    C', '  end', ''].join('\n')
/** A Mermaid sequence diagram: an actor and a participant, and a message each way. */
const SEQUENCE = ['sequenceDiagram', '  actor Shop', '  Shop->>Bank: charge', '  Bank-->>Shop: paid', ''].join('\n')
/** A Mermaid sequence diagram with a block of two branches and a note over two participants between its messages. */
const GATE = ['sequenceDiagram', '  actor Rider', '  Rider->>Gate: Ticket', '  alt the ticket is good', '    Gate->>Platform: Open', '    Note over Gate,Platform: The bar lifts', '  else', '    Gate-->>Rider: Try again', '  end', ''].join('\n')
/** A Mermaid diagram of a kind that is not opened. */
const GIT_GRAPH = ['gitGraph', '  commit', ''].join('\n')
/** A text that only has the ending of a Mermaid file. */
const NOTES = 'Call the bank back on Monday.\n'

/** What the sentence says of the story of the two messages. */
const STORY_OF_TWO = 'Its 2 steps are a story: press Play to walk them, and open Story to read their words.'

const opened = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. The Mermaid file stays as it is.`
const keptAs = (file: string, label: string, why: string): string => `“${file}” was added as the file “${label}”, kept inside this drawing. It ${why}, so it was kept as a file.`
const GIT_GRAPH_IS = 'is a Mermaid git graph, which Superglass does not open'

/** What the stage holds, as the page tells it: its shapes by their words and kinds in the order of the letters, and the files that the drawing keeps. */
const onStage = (page: Page) =>
  page.evaluate(() => {
    const { doc, dirty } = window.__app.useDoc.getState()
    const nodes = Object.values(doc.nodes as Record<string, { label: string; kind: string }>)
    const files = Object.values((doc.files ?? {}) as Record<string, { name: string; type: string }>)
    return {
      name: doc.name as string,
      labels: nodes.map((node) => node.label).sort(),
      kinds: [...new Set(nodes.map((node) => node.kind))].sort(),
      connectors: Object.keys(doc.edges).length,
      files: files.map((file) => `${file.name} ${file.type}`),
      unsaved: dirty as boolean,
    }
  })

/** The diagram that the flowchart opens as, under the name of its file. */
const plan = (name: string) => ({ name, labels: ['Back office', 'Ledger', 'Orders', 'Paid'], kinds: ['box', 'cylinder', 'diamond', 'zone'], connectors: 2, files: [], unsaved: true })

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a Mermaid flowchart that is let go on the drawing opens as a new diagram in a tab of its own, File, Open diagram opens it too, and with Alt held it is kept as a file`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    const first = await onStage(page)

    await letGo(page, [{ name: 'plan.mmd', text: PLAN }])
    await expect(said(page, shell, 'plan.mmd')).toContainText(opened('plan.mmd'), { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('plan'))
    expect(await tabs(page)).toEqual([first.name, 'plan*'])
    // Nothing was asked on the way: no dialog stands.
    await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

    // Picked in Open, a file under the other ending opens the same way.
    await openByKeys(page, 'second.mermaid', PLAN)
    await expect(said(page, shell, 'second.mermaid')).toContainText(opened('second.mermaid'), { timeout: 60_000 })
    await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(plan('second'))

    // With Alt held the file is kept in the drawing in front as the file it is, and nothing is opened.
    const before = await tabs(page)
    await letGo(page, [{ name: 'kept.mmd', text: PLAN }], true)
    await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['kept.mmd text/plain'])
    expect((await onStage(page)).name).toBe('second')
    expect(await tabs(page)).toEqual(before)

    // The command that opens a diagram is found by typing the format's name.
    const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'file.open')!.title)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('mermaid')
    await expect(page.locator('.palette__rows [role="option"][data-command="file.open"]')).toContainText(title, { timeout: 60_000 })
    await page.keyboard.press('Escape')
    expect(errors).toEqual([])
  })
}

test('a Mermaid file that is not opened is kept as a file when it is let go, with a sentence that says why, and picked in Open diagram it opens nothing: a git graph, and a text that only has the ending', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)

  // Let go: kept as plain text, which an agent can be handed, and no tab is added.
  await letGo(page, [{ name: 'graph.mmd', text: GIT_GRAPH }])
  await expect(said(page, 'full', 'graph.mmd')).toContainText(keptAs('graph.mmd', 'Graph', GIT_GRAPH_IS), { timeout: 60_000 })
  await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['graph.mmd text/plain'])

  await letGo(page, [{ name: 'notes.mmd', text: NOTES }])
  await expect(said(page, 'full', 'notes.mmd')).toContainText(keptAs('notes.mmd', 'Notes', 'is not a Mermaid diagram'), { timeout: 60_000 })
  await expect.poll(async () => (await onStage(page)).files, { timeout: 60_000 }).toEqual(['graph.mmd text/plain', 'notes.mmd text/plain'])
  expect([(await onStage(page)).name, await tabs(page)]).toEqual([first.name, [`${first.name}*`]])

  // Picked in Open: one sentence, and the drawing stays as it is.
  const kept = await onStage(page)
  await openByKeys(page, 'graph.mmd', GIT_GRAPH)
  await expect(said(page, 'full', 'so nothing was opened')).toContainText(`“graph.mmd” ${GIT_GRAPH_IS}, so nothing was opened.`, { timeout: 60_000 })
  expect(await onStage(page)).toEqual(kept)
  expect(errors).toEqual([])
})

test('a Mermaid sequence diagram opens as a new diagram, let go on the drawing and picked in Open diagram: a shape for each participant, a connector for each sender and receiver, and the sentence says that its messages are a story', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  const first = await onStage(page)
  const talk = (name: string) => ({ name, labels: ['Bank', 'Shop'], kinds: ['box', 'person'], connectors: 2, files: [], unsaved: true })
  const openedAs = (file: string): string => `Opened “${file}” as a new diagram, laid out by Superglass in its own colours. ${STORY_OF_TWO} The Mermaid file stays as it is.`

  await letGo(page, [{ name: 'seq.mmd', text: SEQUENCE }])
  await expect(said(page, 'full', 'seq.mmd')).toContainText(openedAs('seq.mmd'), { timeout: 60_000 })
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(talk('seq'))
  expect(await tabs(page)).toEqual([first.name, 'seq*'])
  await expect(page.locator('[role="dialog"], [role="alertdialog"]')).toHaveCount(0)

  await openByKeys(page, 'calls.mermaid', SEQUENCE)
  await expect(said(page, 'full', 'calls.mermaid')).toContainText(openedAs('calls.mermaid'), { timeout: 60_000 })
  await expect.poll(() => onStage(page), { timeout: 60_000 }).toEqual(talk('calls'))
  expect(errors).toEqual([])
})

test('the messages of a Mermaid sequence diagram are a story: after the drop Space walks them in the order of the file, and Story counts its steps', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  await letGo(page, [{ name: 'seq.mmd', text: SEQUENCE }])
  await expect(said(page, 'full', 'seq.mmd')).toContainText(STORY_OF_TWO, { timeout: 60_000 })
  const captions = () => page.evaluate(() => (window.__app.useDoc.getState().doc.factory?.scenarios ?? []).map((story: { steps: Array<{ say: string }> }) => story.steps.map((step) => step.say)))
  expect(await captions()).toEqual([['Shop to Bank: charge', 'Bank to Shop: paid']])

  // Space plays the story of the file: the run has a beat for each message and comes to the last.
  await page.waitForFunction(() => !!window.__app.factory?.build)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(
    () => {
      const run = window.__app.factory.useRun.getState()
      return run.status === 'ready' && run.beats === 2 && run.beat === 1
    },
    null,
    { timeout: 30_000 },
  )

  // Story counts the step in hand of the steps of the file.
  await page.keyboard.press('Shift+Digit2')
  await expect(page.getByText('Step 2 of 2').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('the notes and the heads of the blocks of a Mermaid sequence diagram are steps of its story: after the drop its captions stand in the order of the file, Space walks them to the last, and Story counts the step in hand', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=full')
  await viewAtRest(page)
  await letGo(page, [{ name: 'gate.mmd', text: GATE }])
  await expect(said(page, 'full', 'gate.mmd')).toContainText('Its 6 steps are a story: press Play to walk them, and open Story to read their words. Left out: 1 block, read as one run of messages. The Mermaid file stays as it is.', { timeout: 60_000 })
  const steps = () => page.evaluate(() => (window.__app.useDoc.getState().doc.factory?.scenarios ?? []).flatMap((story: { steps: Array<{ say: string; lights?: unknown[] }> }) => story.steps.map((step) => `${step.say} (${step.lights?.length ?? 0})`)))
  // Each caption with the count of the shapes that it lights: a head stands at the sender of the next message, the note at its two shapes.
  expect(await steps()).toEqual(['Rider to Gate: Ticket (0)', 'If the ticket is good: (1)', 'Gate to Platform: Open (0)', 'Note at Gate and Platform: The bar lifts (2)', 'Else: (1)', 'Gate to Rider: Try again (0)'])

  // Space plays the story of the file: the run has a beat for each step, a caption too, and comes to the last.
  await page.waitForFunction(() => !!window.__app.factory?.build)
  await page.keyboard.press(PLAY_KEY)
  await page.waitForFunction(
    () => {
      const run = window.__app.factory.useRun.getState()
      return run.status === 'ready' && run.beats === 6 && run.beat === 5
    },
    null,
    { timeout: 30_000 },
  )

  // Story counts the step in hand of the steps of the file.
  await page.keyboard.press('Shift+Digit2')
  await expect(page.getByText('Step 6 of 6').first()).toBeVisible()
  expect(errors).toEqual([])
})
