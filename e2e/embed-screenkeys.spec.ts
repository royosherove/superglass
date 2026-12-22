import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Locator, Page } from '@playwright/test'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { BLOCK_CLASS } from '../src/embed/block/blockForm.ts'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE } from '../src/embed/loader/loaderStates.ts'

// The keys of an embedded diagram on the whole screen: a made-up page with the viewer's file beside it. In the
// small frame L, V and Backspace change nothing. On the whole screen L opens and closes the list of "Layers"
// and V the list of "Views", each with the keyboard left on its word; typed into the field of "Find" the three
// keys are letters and the key that takes a letter away. Inside a shape whose diagram has one layer and no
// saved view the bar has neither word, so L and V open nothing there, and Backspace brings the reader out.
// The drawing is the same after all of it. The build of this file is the build of `npm run build:viewer` with
// one thing more: the script of its frame ends with a handle that says what the drawing is as a file and which
// diagram is open, and that goes inside a shape as a press does.

test.use({ viewport: { width: 1000, height: 700 }, colorScheme: 'dark' })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDER = join(ROOT, 'test-results', 'embed-screenkeys')
const from = (file: string): string => JSON.stringify(join(ROOT, file))
const WITH_A_HANDLE = `import ${from('src/embed/viewer/viewerFrame.tsx')}
import { goInside } from ${from('src/embed/viewer/wayInside')}
import { serializeDocument } from ${from('src/model/validate')}
import { useDoc } from ${from('src/store/docStore')}
Object.assign(window, {
  __file: () => serializeDocument(useDoc.getState().doc),
  __inside: (shape) => goInside(shape),
  __open: () => useDoc.getState().doc.openDiagramId ?? null,
})
`

interface Drawing {
  nodes: Record<string, { explodesTo?: string }>
}

let blockOf: (diagram: object, options?: { height?: number }) => { div: string }
let diagram: Drawing

test.beforeAll(async () => {
  test.setTimeout(300_000)
  mkdirSync(FOLDER, { recursive: true })
  const entry = join(FOLDER, 'frame-with-a-handle.tsx')
  writeFileSync(entry, WITH_A_HANDLE)
  const build: { buildViewer: (how: { folder: string; firstPageIn: string; entry: string }) => Promise<unknown> } = await import(pathToFileURL(join(ROOT, 'scripts/build-viewer.mjs')).href)
  await build.buildViewer({ folder: FOLDER, firstPageIn: FOLDER, entry })
  ;({ blockOf } = await import(pathToFileURL(join(ROOT, 'src/embed/block/blockTestkit.ts')).href))
  diagram = JSON.parse(readFileSync(join(ROOT, 'src/embed/build/firstPageDiagram.json'), 'utf8'))
})

/** A page that holds the block. */
async function opened(page: Page): Promise<{ frame: Locator; stage: Frame; strange: () => string[]; said: string[] }> {
  const name = `page-${test.info().testId}.html`
  writeFileSync(
    join(FOLDER, name),
    `<!doctype html><meta charset="utf-8"><title>The round of the lamplighter</title><body style="margin: 0"><p style="height: 80px; margin: 0">The lamps were lit at dusk.</p><div>${blockOf(diagram, { height: 300 }).div}</div><p style="margin: 0">The ladder went back to the shed.</p><script async src="${VIEWER_FILE}"></script>`,
  )
  const home = pathToFileURL(`${FOLDER}/`).href
  const asked: string[] = []
  const said: string[] = []
  page.on('request', (request) => asked.push(request.url()))
  page.on('console', (line) => void (['error', 'warning'].includes(line.type()) && said.push(line.text())))
  page.on('pageerror', (error) => void said.push(String(error)))
  await page.goto(`${home}${name}`, { waitUntil: 'domcontentloaded' })
  const block = page.locator(`div.${BLOCK_CLASS.written}`)
  await expect(block).toHaveAttribute(STATE_ATTRIBUTE, 'shown', { timeout: 60_000 })
  const frame = block.locator(`iframe[${FRAME_ATTRIBUTE}]`)
  const stage = (await (await frame.elementHandle())!.contentFrame())!
  return { frame, stage, strange: () => asked.filter((address) => !address.startsWith(home)), said }
}

const asked = <Answer>(stage: Frame, read: string, told?: string): Promise<Answer> => stage.evaluate(({ read, told }) => (window as unknown as Record<string, (told?: string) => unknown>)[read](told), { read, told }) as Promise<Answer>
const control = (stage: Frame, name: string): Locator => stage.locator(`[data-control="${name}"]`)
/** The lists that are open under the words of the bar, each by its word. */
const open = (stage: Frame): Promise<(string | null)[]> => stage.locator('[data-open-list]').evaluateAll((all) => all.map((list) => list.getAttribute('data-open-list')))
const plate = (stage: Frame): Locator => stage.getByRole('group')
const onTheScreen = (page: Page): Promise<string | null> => page.evaluate(() => document.fullscreenElement?.tagName ?? null)
/** What a reader has before them: the open lists, the diagram that is open, and the drawing as a file. */
const met = async (stage: Frame) => ({ open: await open(stage), inside: await asked<string | null>(stage, '__open'), file: await asked<string>(stage, '__file') })

/** Presses the control of the whole screen and waits until the frame has it, or has it no more, and the bar has heard so. */
async function turnTheScreen(page: Page, stage: Frame, frame: Locator, to: 'IFRAME' | null): Promise<void> {
  await frame.hover()
  await control(stage, 'screen').click()
  await expect.poll(() => onTheScreen(page)).toBe(to)
  await expect(control(stage, 'screen')).toHaveAttribute('aria-pressed', String(to !== null))
}

test('in the small frame L, V and Backspace change nothing; on the whole screen L and V open and close their lists and are letters in the field of Find; inside a shape Backspace brings the reader out', async ({ page }) => {
  test.setTimeout(120_000)
  const { frame, stage, strange, said } = await opened(page)
  const before = await met(stage)
  const oven = diagram.nodes.n_oven.explodesTo!

  // The small frame: with the keyboard in the frame the three keys are the page's, at the top and inside a shape.
  await control(stage, 'fit').focus()
  for (const key of ['l', 'v', 'Backspace']) await page.keyboard.press(key)
  expect(await met(stage)).toEqual(before)
  await asked(stage, '__inside', 'n_oven')
  await expect(plate(stage)).toHaveCount(1)
  for (const key of ['l', 'v', 'Backspace']) await page.keyboard.press(key)
  expect(await met(stage)).toEqual({ open: [], inside: oven, file: before.file })
  await page.keyboard.press('Escape')
  await expect(plate(stage)).toHaveCount(0)

  // The whole screen: L opens Layers and has its word under the keyboard; V closes it and opens Views; V again closes Views.
  await turnTheScreen(page, stage, frame, 'IFRAME')
  expect([await control(stage, 'layers').getAttribute('aria-keyshortcuts'), await control(stage, 'views').getAttribute('aria-keyshortcuts')]).toEqual(['L', 'V'])
  await page.keyboard.press('l')
  await expect(control(stage, 'layers')).toBeFocused()
  expect(await met(stage)).toEqual({ ...before, open: ['layers'] })
  await page.screenshot({ path: join(FOLDER, 'layers-by-the-key.png') })
  await page.keyboard.press('v')
  await expect(control(stage, 'views')).toBeFocused()
  expect(await met(stage)).toEqual({ ...before, open: ['views'] })
  await page.keyboard.press('v')
  expect(await met(stage)).toEqual(before)

  // The field of Find: the two letters are typed, Backspace takes one away, and no list of Layers or Views opens.
  await control(stage, 'find').click()
  const field = stage.locator('[data-open-list="find"] input')
  await expect(field).toBeFocused()
  await page.keyboard.type('lv')
  await page.keyboard.press('Backspace')
  expect([await field.inputValue(), await open(stage), await asked<string | null>(stage, '__open')]).toEqual(['l', ['find'], null])
  await page.keyboard.press('Escape')
  await expect(control(stage, 'find')).toBeFocused()
  expect(await met(stage)).toEqual(before)

  // Inside the shape the diagram has one layer and no saved view: the bar has neither word, L and V open nothing, and Backspace goes out.
  await asked(stage, '__inside', 'n_oven')
  await expect(plate(stage)).toHaveCount(1)
  await expect(plate(stage).getByRole('button')).toHaveAttribute('aria-keyshortcuts', 'Backspace')
  expect([await control(stage, 'layers').count(), await control(stage, 'views').count()]).toEqual([0, 0])
  await page.keyboard.press('l')
  await page.keyboard.press('v')
  expect(await met(stage)).toEqual({ open: [], inside: oven, file: before.file })
  await page.keyboard.press('Backspace')
  await expect(plate(stage)).toHaveCount(0)
  expect([await onTheScreen(page), await met(stage)]).toEqual(['IFRAME', before])
  // At the top diagram nobody takes the key: the reader stays where they are, on the whole screen.
  await page.keyboard.press('Backspace')
  expect([await onTheScreen(page), await met(stage)]).toEqual(['IFRAME', before])

  await turnTheScreen(page, stage, frame, null)
  expect(await met(stage)).toEqual(before)
  expect([strange(), said, await page.evaluate(() => [localStorage.length, sessionStorage.length, location.hash, location.search])]).toEqual([[], [], [0, 0, '', '']])
})
