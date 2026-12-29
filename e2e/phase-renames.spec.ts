import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, sideTab, viewAtRest } from './helpers.ts'

/**
 * Where a phase gives a shape another name, the sentences of the app call the shape what the drawing calls it: the
 * hint of a connector that goes in at a shape of a diagram inside, the message that refuses a second loop, and the
 * list of steps with the recording card in Story. The file keeps every name. On the example "AI software factory",
 * here with two phases of which the second names three shapes otherwise, with a real pointer on the phases.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What the second phase calls each shape that the file calls so: the first two of the main diagram, the third inside the second. */
const LATER = { 'Source control': 'Code vault', 'CI pipeline': 'Proving ground', 'PR event': 'Change arrives' }
/** The three of them. The story of the example has a step from the first to the second, told with the step before it. */
const [FIRST, SECOND, INSIDE] = Object.entries(LATER).map(([file, drawn]) => ({ file, drawn }))

interface Shape {
  id: string
  label: string
  explodesTo?: string
  later?: Array<{ from: string; label: string }>
}
interface Drawing {
  nodes: Record<string, Shape>
  edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string; inside?: string } }>
  diagrams: Record<string, { nodes: Record<string, Shape> }>
  phases?: Array<{ id: string; name: string }>
}

const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const hint = (page: Page) => page.locator('.chrome-status__hint')
const messages = (page: Page) => page.evaluate(() => (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))
const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const select = (page: Page, nodeIds: string[], edgeIds: string[] = []) => page.evaluate((selection) => window.__app.useUI.getState().select(selection), { nodeIds, edgeIds })

/** Opens the example with its two phases and answers the two shapes and the connector between them, which goes in at the third. */
async function openRenamed(page: Page, view: string): Promise<{ first: string; second: string; connector: string; errors: string[] }> {
  const errors = await openApp(page, `sample=ai-software-factory&mode=2d&view=${view}`)
  const ids = await page.evaluate((names) => {
    const store = window.__app.useDoc.getState() as unknown as { doc: Drawing; setDocument(doc: Drawing): void }
    const doc = JSON.parse(JSON.stringify(store.doc)) as Drawing
    doc.phases = [
      { id: 'p_today', name: 'Today' },
      { id: 'p_autumn', name: 'Autumn' },
    ]
    const rename = (nodes: Record<string, Shape>, file: string): Shape => {
      const shape = Object.values(nodes).find((one) => one.label === file)!
      shape.later = [{ from: 'p_autumn', label: names[file] }]
      return shape
    }
    const [first, second] = Object.keys(names).slice(0, 2).map((file) => rename(doc.nodes, file))
    const inside = rename(doc.diagrams[second.explodesTo!].nodes, Object.keys(names)[2])
    const connector = Object.values(doc.edges).find((edge) => edge.source.nodeId === first.id && edge.target.nodeId === second.id)!
    connector.target.inside = inside.id
    store.setDocument(doc)
    return { first: first.id, second: second.id, connector: connector.id }
  }, LATER as Record<string, string>)
  await expect(phase(page, 'Today')).toBeVisible()
  await viewAtRest(page)
  return { ...ids, errors }
}

test('the hint of a connector into a diagram inside and the refusal of a second loop say the names of the phase shown', async ({ page }) => {
  const { first, second, connector, errors } = await openRenamed(page, 'build')

  await select(page, [], [connector])
  await expect(hint(page)).toHaveText(`Goes in at ${INSIDE.file}, inside ${SECOND.file}.`)
  await phase(page, 'Autumn').click()
  await select(page, [], [connector])
  await expect(hint(page)).toHaveText(`Goes in at ${INSIDE.drawn}, inside ${SECOND.drawn}.`)

  const loop = async (): Promise<void> => {
    await select(page, [first, second])
    await page.evaluate(() => window.__app.runCommand('insert.homeLoop'))
  }
  await loop()
  const kept = await drawing(page)
  await loop()
  await expect.poll(() => messages(page)).toContain(`There is already a loop from "${FIRST.drawn}" to "${SECOND.drawn}".`)
  await phase(page, 'Today').click()
  await loop()
  await expect.poll(() => messages(page)).toContain(`There is already a loop from "${FIRST.file}" to "${SECOND.file}".`)
  expect(await drawing(page)).toBe(kept)
  expect(errors).toEqual([])
})

test('Story lists its steps and asks where the work goes next by the names of the phase shown', async ({ page }) => {
  const { second, errors } = await openRenamed(page, 'story')
  await sideTab(page, 'Story').click()
  const step = (from: string, to: string) => page.locator('.story-steps__title').getByText(`${from} to ${to}`, { exact: true })
  await expect(step(FIRST.file, SECOND.file)).toBeVisible()
  const kept = await drawing(page)

  await phase(page, 'Autumn').click()
  await expect(step(FIRST.drawn, SECOND.drawn)).toBeVisible()
  await expect(step(FIRST.file, SECOND.file)).toHaveCount(0)

  await page.evaluate(() => window.__app.runCommand('story.record'))
  const card = page.getByTestId('recording-card')
  await expect(card).toBeVisible()
  await select(page, [second])
  await page.evaluate(() => window.__app.runCommand('story.addStep'))
  await expect(card).toContainText(new RegExp(`No connector leads from .+ to ${SECOND.drawn}\\.`))
  await card.getByRole('button', { name: 'Not now' }).click()
  await page.evaluate(() => window.__app.runCommand('story.record'))

  await phase(page, 'Today').click()
  await expect(step(FIRST.file, SECOND.file)).toBeVisible()
  expect(await drawing(page)).toBe(kept)
  expect(errors).toEqual([])
})
