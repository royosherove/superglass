import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A design document made from the diagram: a full document with its layers, explanations, scenarios, findings
 * and decisions. It is for a solutions architect who designs factories with a room.
 *
 * The architect ends a workshop, presses once, and mails ONE file the client opens without the app. Here a
 * person does it with real keys on the example "AI software factory", in a window of 1280 x 720: through the
 * real list of commands, through the dialog, and from the decisions' dialog.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory'
const FILE = 'AI software factory - design document'

/** Types into the list of commands and presses Enter on its first row. */
async function byTheList(page: Page, typed: string): Promise<void> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type(typed)
  await expect(page.getByRole('option').first()).toBeVisible()
  await page.keyboard.press('Enter')
}

/** What the next press saves: the file's name and its text. */
async function saved(page: Page, press: () => Promise<void>): Promise<{ name: string; text: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), press()])
  const path = await download.path()
  return { name: download.suggestedFilename(), text: readFileSync(path, 'utf8') }
}

const cover = (page: Page) => page.evaluate(() => (window as unknown as { __app: { useDoc: { getState: () => { doc: { cover?: unknown } } } } }).__app.useDoc.getState().doc.cover ?? null)

test('Ctrl+K, "design document", Enter saves one file a client opens: every picture inside, no script, no address, no id', async ({ page }) => {
  await openApp(page, SAMPLE)
  await page.keyboard.press('Control+k')
  await page.keyboard.type('design document')
  await expect(page.getByRole('option').first()).toContainText('Save the design document')
  await expect(page.getByRole('option').nth(1)).toContainText('Design document…')
  const { name, text } = await saved(page, () => page.keyboard.press('Enter'))

  expect(name).toBe(`${FILE}.html`)
  expect(text).toContain('<h1>AI software factory</h1>')
  expect(text).toContain('It is drawn on 4 layers: 42 shapes and 51 connectors, and 38 more shapes in the 3 diagrams inside.')
  expect(text).toContain('<td>A chat message becomes a release</td><td>a stream for a working day</td><td>Keeps up.</td>')
  // The drawing from above, its four layers, and the three diagrams inside with the layers of those that have several.
  expect(text.match(/<svg/g)?.length).toBeGreaterThanOrEqual(8)
  expect(text).not.toMatch(/<script|https?:\/\/|data-id=|data-layer-id=/)
  await expect(page.getByText('Saved the design document as one file (HTML): 8 sections, 2 scenarios run.')).toBeVisible()
})

test('"Design document…" opens the dialog with the keyboard in "Prepared for"; Enter in a field saves, and the three typed things are one undo step', async ({ page }) => {
  await openApp(page, SAMPLE)
  await byTheList(page, 'Design document…')
  await expect(page.locator('[data-deliver="for"]')).toBeFocused()
  await expect(page.locator('[data-deliver="holds"]')).toHaveText('42 shapes on 4 layers and 38 in 3 diagrams inside, 2 scenarios, no decision, nothing to fix. 60 shapes have nothing written on them.')
  await page.keyboard.type('Northwind')
  await page.keyboard.press('Tab')
  await page.keyboard.type('R. Example')
  await page.keyboard.press('Tab')
  await page.keyboard.type('A chat message becomes a release.')
  await expect(page.locator('[data-deliver="preview"]')).toContainText('Design document, ')
  await expect(page.locator('[data-deliver="preview"]')).toContainText('Prepared for Northwind by R. Example.')

  // Enter in a field saves the one file, with what was typed; the three fields are one undo step.
  await page.locator('[data-deliver="for"]').focus()
  const { name, text } = await saved(page, () => page.keyboard.press('Enter'))
  expect(name).toBe(`${FILE}.html`)
  expect(text).toContain('Prepared for Northwind by R. Example.</p>')
  expect(text).toContain('<p>A chat message becomes a release.</p>')
  await expect(page.locator('[data-deliver="holds"]')).toHaveCount(0)
  expect(await cover(page)).toEqual({ for: 'Northwind', by: 'R. Example', intro: 'A chat message becomes a release.' })
  await page.keyboard.press('Control+z')
  expect(await cover(page)).toBeNull()
})

test('typed words are never dropped in silence: a press beside the dialog, the "x" and Esc ask once; going on writing, "Discard them" or a second Esc answers', async ({ page }) => {
  await openApp(page, SAMPLE)
  await byTheList(page, 'Design document…')
  const field = page.locator('[data-deliver="for"]')
  const asks = page.locator('[data-deliver="asks"]')
  await page.keyboard.type('North')

  await page.mouse.click(12, 360)
  await expect(asks).toContainText('What you typed is not kept yet')
  await expect(field).toBeFocused()
  await page.keyboard.type('wind')
  await expect(field).toHaveValue('Northwind')
  await expect(asks).toBeHidden()

  await page.locator('.k-dialog__head button').click()
  await expect(asks).toContainText('What you typed is not kept yet')
  await asks.getByRole('button', { name: 'Discard them' }).click()
  await expect(field).toHaveValue('')
  await expect(field).toBeFocused()
  await expect(asks).toBeHidden()

  await page.keyboard.type('Northwind')
  await page.keyboard.press('Escape')
  await expect(asks).toContainText('What you typed is not kept yet')
  await expect(page.locator('.deliver__keys')).toContainText('Esc again closes without what you typed')
  await page.keyboard.press('Escape')
  await expect(field).toHaveCount(0)
  expect(await cover(page)).toBeNull()
})

test('Esc with nothing typed closes at once; a section that is unticked is not in the file; the text is saved as Markdown', async ({ page }) => {
  await openApp(page, SAMPLE)
  await byTheList(page, 'Design document…')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-deliver="for"]')).toHaveCount(0)
  expect(await cover(page)).toBeNull()

  await byTheList(page, 'Design document…')
  await page.getByRole('checkbox', { name: 'Scenarios' }).uncheck()
  await expect(page.locator('[data-deliver="holds"]')).toContainText('no scenario')
  const { name, text } = await saved(page, () => page.locator('[data-deliver="md"]').click())
  expect(name).toBe(`${FILE}.md`)
  expect(text.startsWith('# AI software factory\n\nDesign document, ')).toBe(true)
  expect(text).not.toContain('## Scenarios')
  expect(text).not.toContain('| Scenario |')
  expect(text).toContain('## How this document was made')
})

test('Ctrl+P in the dialog prints the document through a hidden frame of the page: no new window, and the app is not printed', async ({ page, context }) => {
  // The print window itself is the browser's: here every frame's `print` counts its calls in the top window.
  await context.addInitScript(() => {
    window.print = () => {
      const top = window.top as unknown as { printed?: string[] }
      top.printed = [...(top.printed ?? []), document.querySelector('h1')?.textContent ?? 'the app']
    }
  })
  const opened: Page[] = []
  context.on('page', (one) => opened.push(one))
  await openApp(page, SAMPLE)
  await byTheList(page, 'Design document…')
  await expect(page.locator('[data-deliver="holds"]')).toContainText('42 shapes')
  await page.keyboard.press('Control+p')
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed?: string[] }).printed)).toEqual(['AI software factory'])
  expect(opened).toHaveLength(0)
  await expect(page.locator('iframe[aria-hidden="true"]')).toHaveCount(1)
  await expect(page.getByText('The print window is open: choose Save as PDF there.')).toBeVisible()
})

test('the decisions’ dialog has the way in: "Design document…" at its foot', async ({ page }) => {
  await openApp(page, SAMPLE)
  await byTheList(page, 'Decisions…')
  await page.locator('[data-decisions="document"]').click()
  await expect(page.locator('[data-deliver="for"]')).toBeFocused()
})

test('in Basic the same walk makes the document of a drawing with no scenario, told by the same rule as in every interface', async ({ page }) => {
  await openApp(page, 'sample=dev-workflow&app=basic')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('design document')
  await expect(page.getByRole('option').first()).toContainText('Save the design document')
  const { name, text } = await saved(page, () => page.keyboard.press('Enter'))
  expect(name).toBe('Delivery workflow - design document.html')
  expect(text).not.toContain('<h2>Scenarios</h2>')
  // One rule in every interface: this drawing says how work runs (its shapes take part), so the document tells it
  // as a factory and says what the check found, in Basic as in AI factory. It holds no scenario, so none is told.
  expect(text).toContain('<h2>The factory at a glance</h2>')
  expect(text).toContain('<h2>What the check found</h2>')
  expect(text).not.toContain('<h2>The drawing at a glance</h2>')
  expect(text).toContain('<h2>How this document was made</h2>')
})

test('on a drawing with phases the document is of the phase on the stage and says so: Scale keeps up at 42 a day, as the roadmap says', async ({ page }) => {
  // Made in the view Phases: there a phase holds the stage. Made in Build it is of all phases at once.
  await openApp(page, 'sample=ticket-in-three-phases&mode=2d&view=phases')
  const bar = page.getByTestId('phase-bar')
  const press = async (): Promise<string> => {
    await page.keyboard.press('Control+k')
    await page.keyboard.type('design document')
    await expect(page.getByRole('option').first()).toContainText('Save the design document')
    return (await saved(page, () => page.keyboard.press('Enter'))).text
  }

  await bar.getByRole('radio', { name: 'Scale', exact: true }).click()
  await expect(page.getByTestId('phase-news')).toContainText('Scale')
  const scale = await press()
  expect(scale).toMatch(/<p>Design document, [^<]* As of Scale\.<\/p>/)
  expect(scale).toContain('As of Scale: the drawing, its pictures and every figure in this document are of that phase.')
  expect(scale).toContain('It is drawn on 1 layer: 6 shapes and 5 connectors, and 2 more shapes in the diagram inside.')
  expect(scale).toMatch(/<td>Scale: a pipeline deploys the change<\/td><td>a stream for 5 days<\/td><td>Keeps up\.<\/td><td>6 h typical[^<]*<\/td><td>[^<]*42 a day<\/td>/)
  // What Scale takes away is neither told nor drawn: the pictures are of the phase too.
  expect(scale).toContain('as of Scale, from above')
  expect(scale).toContain('Deploy pipeline')
  expect(scale).not.toContain('Manual deploy')

  await page.getByTestId('phase-all').click()
  await expect(page.getByTestId('phase-all')).toHaveAttribute('aria-pressed', 'true')
  const all = await press()
  expect(all).toMatch(/<p>Design document, [^<]* All phases at once\.<\/p>/)
  expect(all).toContain('<li>Scale: 5 new, 5 taken away, 1 changed</li>')
  expect(all).toContain('Manual deploy')
  expect(all).toMatch(/<td>Scale: a pipeline deploys the change<\/td><td>Today<\/td><td>a stream for 5 days<\/td><td>Falls behind at Review[^<]*<\/td><td>[^<]*<\/td><td>[^<]*16 a day<\/td>/)
  expect(all).toMatch(/<td>Scale: a pipeline deploys the change<\/td><td>Scale<\/td><td>a stream for 5 days<\/td><td>Keeps up\.<\/td><td>6 h typical[^<]*<\/td><td>[^<]*42 a day<\/td>/)
})
