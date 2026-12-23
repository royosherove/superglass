import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { onPage, openApp, viewAtRest } from './helpers.ts'

/**
 * A shape whose file gives it another name from a later phase on: the first phase draws it with the name it
 * starts with and the later phase with the name of the entry, on the stage and in the SVG of that phase, and
 * its options say so with "Take it back". A made drawing, opened by File, Open diagram, in the view "Phases",
 * in both interfaces, with a real pointer and real keys. What the stage draws is read from the scene: the texts
 * on the body of the shape.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const MADE_FROM = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
/** The names of the first two phases of the made drawing, and the two names of the shape: each one word, so that it stands on one line. */
const EARLY = 'First harvest'
const LATE = 'Second harvest'
const NAME = 'Threshing'
const LATER_NAME = 'Winnowing'
/** The names of a second shape: the one that it starts with and the one typed for it. */
const OTHER_NAME = 'Milling'
const OTHER_LATER_NAME = 'Sifting'
const RENAMED_LINE = `From “${LATE}” on: renamed.`
const RENAMED_SAID = `“${LATER_NAME}” renamed from “${LATE}” on. Earlier phases keep it as it was.`
const TAKE_IT_BACK = 'Take it back'
const UNDO_KEY = process.platform === 'darwin' ? '⌘Z' : 'Ctrl+Z'

type Place = { x: number; z: number }
type Scene = { getObjectByName(name: string): { traverse(visit: (child: { text?: unknown }) => void): void } | undefined }

const phase = (page: Page, name: string) => page.getByTestId('phase-bar').getByRole('radio', { name, exact: true })
const text = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const stepsOfUndo = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState() as unknown as { past: unknown[] }).past.length)
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)
/** What the app said since it was last asked: each sentence, and the list is emptied. */
const saidSince = (page: Page) =>
  page.evaluate(() => {
    const said = (window.__app.useUI.getState() as unknown as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message)
    window.__app.useUI.setState({ toasts: [] } as never)
    return said
  })

/** The texts that the stage draws on the body of a shape. */
const drawnOn = (page: Page, id: string): Promise<string[]> =>
  page.evaluate((shapeId) => {
    const texts: string[] = []
    ;(window.__app.bridge.root!.scene as unknown as Scene).getObjectByName(`node:${shapeId}`)?.traverse((child) => {
      if (typeof child.text === 'string') texts.push(child.text)
    })
    return texts
  }, id)

const svgOfThePhase = (page: Page): Promise<string> => page.evaluate(async () => (await window.__app.exportApi.exportDiagram('svg', {})).blob.text())

async function show(page: Page, name: string): Promise<void> {
  await phase(page, name).click()
  await expect(phase(page, name)).toBeChecked()
  await viewAtRest(page)
}

/** A press on a shape where it is drawn: the shape alone is selected. */
async function pressShape(page: Page, id: string, at: Place): Promise<void> {
  const body = await onPage(page, at)
  await page.mouse.click(body.x, body.y)
  await expect.poll(() => selected(page)).toEqual([id])
}

/** That tab of the options, shown. The window may still find its place when it is first pressed: the press is made until the tab is the one shown. */
async function showTab(page: Page, name: string): Promise<void> {
  const tab = page.getByRole('dialog').getByRole('tab', { name })
  await expect(async () => {
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 })
  }).toPass()
}

/** A press on a shape where it is drawn, Enter for its options, and that tab of them. */
async function openOptions(page: Page, id: string, at: Place, tab: string): Promise<void> {
  await pressShape(page, id, at)
  await page.keyboard.press('Enter')
  await showTab(page, tab)
}

const openAbout = (page: Page, id: string, at: Place): Promise<void> => openOptions(page, id, at, 'About it')

/**
 * A drawing made from an example with classic shapes: its first two phases and two shapes bear names of their
 * own, and where `renamed` the file says that the first shape has another name from the second phase on. The
 * shapes are ones that both phases draw and that are no zone and no note. Answers the ids of the shapes and
 * where they stand.
 */
async function openTheFile(page: Page, query: string, renamed = true): Promise<{ errors: string[]; shape: string; home: Place; other: string; otherHome: Place }> {
  const errors = await openApp(page, query)
  const file = await page.evaluate(
    ([early, late, name, laterName, otherName]) => {
      const store = window.__app.useDoc.getState() as unknown as { setShapeTheme(id: string): void }
      store.setShapeTheme('classic')
      type Shape = { id: string; kind: string; label: string; phase?: string; until?: string; position: { x: number; z: number }; later?: unknown }
      const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as { phases: Array<{ id: string; name: string }>; nodes: Record<string, Shape> }
      const [first, second] = doc.phases
      const [shape, other] = Object.values(doc.nodes).filter((one) => (one.phase === undefined || one.phase === first.id) && one.until === undefined && one.kind !== 'zone' && one.kind !== 'note')
      first.name = early
      second.name = late
      shape.label = name
      other.label = otherName
      if (laterName !== null) shape.later = [{ from: second.id, label: laterName }]
      return { text: JSON.stringify({ ...doc, id: 'd_named_later', name: 'A floor that changes its sign' }), shape: shape.id, home: { ...shape.position }, other: other.id, otherHome: { ...other.position } }
    },
    [EARLY, LATE, NAME, renamed ? LATER_NAME : null, OTHER_NAME] as const,
  )
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await page.keyboard.press('ControlOrMeta+o')
  await (await chooser).setFiles({ name: 'floor-sign.superglass.json', mimeType: 'application/json', buffer: Buffer.from(file.text) })
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.name), { timeout: 60_000 }).toBe('A floor that changes its sign')
  await expect(page.getByTestId('phase-bar')).toBeVisible()
  await viewAtRest(page)
  return { errors, shape: file.shape, home: file.home, other: file.other, otherHome: file.otherHome }
}

for (const [ui, shell] of INTERFACES) {
  test(`in ${ui} a shape whose file gives it another name from a later phase on is drawn with that name while that phase is shown, in the SVG of that phase too; its options say renamed with Take it back, and a press draws the name of the phase before, in one step of Undo`, async ({ page }, testInfo) => {
    const { errors, shape, home } = await openTheFile(page, `${MADE_FROM}${shell}`)
    const opening = await text(page)
    const options = page.getByRole('dialog')
    const row = options.locator('.ph-later__line')
    const button = options.getByRole('button', { name: TAKE_IT_BACK, exact: true })
    const close = async (): Promise<void> => {
      await page.keyboard.press('Escape')
      await expect(options).toHaveCount(0)
    }
    /** The stage and the SVG of the phase shown both draw this name on the shape, and not the other. */
    const draws = async (name: string, other: string): Promise<void> => {
      await expect.poll(() => drawnOn(page, shape)).toContain(name)
      expect(await drawnOn(page, shape)).not.toContain(other)
      const svg = await svgOfThePhase(page)
      expect(svg).toContain(name)
      expect(svg).not.toContain(other)
    }

    // The first phase draws the name that the file has; the later phase the name of the entry. A press on a phase writes nothing.
    await show(page, EARLY)
    await draws(NAME, LATER_NAME)
    await page.screenshot({ path: testInfo.outputPath('first-phase.png') })
    await show(page, LATE)
    await draws(LATER_NAME, NAME)
    expect(await text(page)).toBe(opening)

    // The options say the row of that phase, to the letter, with its button.
    await openAbout(page, shape, home)
    await expect(row.locator('p')).toHaveText([RENAMED_LINE])
    await expect(button).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('later-phase.png') })

    // The button, taken by Tab and pressed by Enter: the shape bears the name of the phase before, in one step of Undo.
    await saidSince(page)
    for (let presses = 0; presses < 60 && !(await button.evaluate((el) => el === document.activeElement)); presses++) await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(row).toHaveCount(0)
    expect(await saidSince(page)).toEqual([`${NAME} is the same in every phase again. ${UNDO_KEY} turns it back.`])
    expect(await stepsOfUndo(page)).toBe(1)
    await close()
    await viewAtRest(page)
    await draws(NAME, LATER_NAME)

    // One Undo: the later phase draws the name of the entry again, the document is the one that was opened, and the row is back.
    await page.keyboard.press('ControlOrMeta+z')
    await viewAtRest(page)
    await draws(LATER_NAME, NAME)
    expect(await text(page)).toBe(opening)
    await openAbout(page, shape, home)
    await expect(row.locator('p')).toHaveText([RENAMED_LINE])
    await close()
    expect(errors).toEqual([])
  })
}

test('with a later phase shown a shape renamed in the field on the stage and another in the Name field of its options bear the new names from that phase on: the first phase keeps both names, the status line says so once, the options show the name of the phase shown, and one Undo takes each rename back', async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  const { errors, shape, home, other, otherHome } = await openTheFile(page, MADE_FROM, false)
  const opening = await text(page)
  const options = page.getByRole('dialog')
  const nameField = options.getByRole('textbox', { name: 'Name', exact: true })
  const statusLine = page.locator('.chrome-status__hint')
  const nameInFile = (id: string) => page.evaluate((shapeId) => window.__app.useDoc.getState().doc.nodes[shapeId].label, id)
  await show(page, LATE)

  // The field on the stage: the key that opens the name, a name typed in the place of its own, Return.
  await pressShape(page, shape, home)
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type(LATER_NAME)
  await page.keyboard.press('Enter')
  await expect.poll(() => drawnOn(page, shape)).toContain(LATER_NAME)
  expect(await nameInFile(shape)).toBe(NAME)
  expect(await stepsOfUndo(page)).toBe(1)
  await expect(statusLine).toHaveText(RENAMED_SAID)
  expect(await statusLine.evaluate((line) => line.scrollWidth - line.clientWidth)).toBeLessThanOrEqual(0)
  // Once in a visit: the sentence leaves with its time and the second rename does not bring it back.
  await expect(statusLine).not.toContainText('renamed', { timeout: 15_000 })

  // The Name field of the options: it shows the name that the phase draws, and Return writes the one typed.
  await openOptions(page, other, otherHome, 'Look')
  await expect(nameField).toHaveValue(OTHER_NAME)
  await nameField.fill(OTHER_LATER_NAME)
  await nameField.press('Enter')
  await expect.poll(() => drawnOn(page, other)).toContain(OTHER_LATER_NAME)
  expect(await nameInFile(other)).toBe(OTHER_NAME)
  expect(await stepsOfUndo(page)).toBe(2)
  await expect(statusLine).not.toContainText('renamed')
  if ((await options.count()) > 0) await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)
  const renamedBoth = await text(page)

  // The options of the first shape show the name of the phase shown, and say the row of that phase.
  await openOptions(page, shape, home, 'Look')
  await expect(nameField).toHaveValue(LATER_NAME)
  await page.screenshot({ path: testInfo.outputPath('later-phase-name-field.png') })
  await showTab(page, 'About it')
  await expect(options.locator('.ph-later__line p')).toHaveText([RENAMED_LINE])
  await page.screenshot({ path: testInfo.outputPath('later-phase-row.png') })
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)

  // The first phase keeps both names, on the stage and in the Name field.
  await show(page, EARLY)
  await expect.poll(() => drawnOn(page, shape)).toContain(NAME)
  expect(await drawnOn(page, shape)).not.toContain(LATER_NAME)
  expect(await drawnOn(page, other)).toContain(OTHER_NAME)
  await page.screenshot({ path: testInfo.outputPath('first-phase-old-name.png') })
  await openOptions(page, shape, home, 'Look')
  await expect(nameField).toHaveValue(NAME)
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)
  expect(await text(page)).toBe(renamedBoth)

  // One Undo for each rename: the second shape, then the first, and the document is the one that was opened.
  await show(page, LATE)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => drawnOn(page, other)).toContain(OTHER_NAME)
  expect(await drawnOn(page, shape)).toContain(LATER_NAME)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => drawnOn(page, shape)).toContain(NAME)
  expect(await text(page)).toBe(opening)
  expect(errors).toEqual([])
})

test('with a later phase shown the options of a shape that the phase renames are titled with the name that the phase draws, as their Name field says it, and the roadmap lists the shape as renamed under Changed and counts it in the line of the phase', async ({ page }, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  const { errors, shape, home } = await openTheFile(page, MADE_FROM)
  const options = page.getByRole('dialog')
  const title = options.locator('h2')
  const nameField = options.getByRole('textbox', { name: 'Name', exact: true })
  const lineOfPhase = page.getByTestId('phase-news')

  // The later phase: its line counts the rename (the line stands while nothing is selected), and the title and the field say the name that it draws.
  await show(page, LATE)
  await expect(lineOfPhase).toContainText('1 changed')
  await openOptions(page, shape, home, 'Look')
  await expect(title).toHaveText(`${LATER_NAME}: options`)
  await expect(nameField).toHaveValue(LATER_NAME)
  await page.screenshot({ path: testInfo.outputPath('later-phase-title.png') })
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)

  // The first phase: both say the name of the file.
  await show(page, EARLY)
  await openOptions(page, shape, home, 'Look')
  await expect(title).toHaveText(`${NAME}: options`)
  await expect(nameField).toHaveValue(NAME)
  await page.keyboard.press('Escape')
  await expect(options).toHaveCount(0)
  await show(page, LATE)

  // The roadmap, from Build: the row of the later phase is in hand and lists the shape under Changed by the name it bore before.
  const steps = await stepsOfUndo(page)
  await page.locator('.factory-tabs [role="tab"]', { hasText: /^Build$/ }).click()
  await page.evaluate(() => window.__app.runCommand('roadmap.show'))
  const changed = page.locator('[data-roadmap="lists"] .roadmap__list').filter({ has: page.locator('h4', { hasText: /^Changed$/ }) })
  await expect(page.locator('[data-roadmap="lists"]')).toHaveAttribute('aria-label', LATE)
  await expect(changed.locator('li')).toHaveText([`${NAME}: renamed`])
  // The picture is of the sheet as it stands, not of its way in.
  await expect.poll(() => page.getByRole('dialog').evaluate((sheet) => sheet.getAnimations({ subtree: true }).filter((each) => each.playState === 'running').length)).toBe(0)
  await page.screenshot({ path: testInfo.outputPath('later-phase-roadmap.png') })
  await page.keyboard.press('Escape')
  expect(await stepsOfUndo(page)).toBe(steps)
  expect(errors).toEqual([])
})
