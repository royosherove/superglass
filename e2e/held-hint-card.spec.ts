import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { nodeCount, openApp, stageCentre, viewAtRest } from './helpers.ts'

/*
 * THE HINT OF A HELD FILE AND THE CARD "START A FACTORY" on an empty drawing in AI factory. The card stands at the
 * top left of the stage and the hint at its top: while a file is held over the drawing the card is not drawn, so
 * that the hint is read from its first word, and it stands again where it stood when the file leaves. The box of
 * the card stays all the while: the camera does not move, and a focus on one of its buttons is kept. A file that
 * was taken before is taken as before, also where it comes in over the card. The file is held as a browser tells
 * a page of it (a DataTransfer with one File, a dragenter and a dragover); a real drag from a folder cannot be
 * made here. What is counted: the px that the hint's line and a drawn card have in common, the boxes and the pose.
 */

/** AI factory's Build, in the classic interface and in the simple one. */
const FACTORY = 'app=factory&view=build&mode=2d'
const INTERFACES = { classic: FACTORY, simple: `shell=lean&${FACTORY}` }
type Interface = keyof typeof INTERFACES

const HINT = '[data-testid="drop-hint"]'
const CARD = '[data-testid="build-start"]'
const PRESSED = 'data-pressed-here'
/** The dialog that opens for a recorded run, before its spans are placed. */
const RUN_DIALOG = '.traces-dialog'

/** A file as this test hands it to the page. */
interface Carried {
  name: string
  type: string
  text?: string
}

/** A file whose hint is the longest, and one of another 3D program, which is told what to export instead. */
const JSON_FILE: Carried = { name: 'plant-floor.json', type: 'application/json' }
const COLLADA_FILE: Carried = { name: 'conveyor.dae', type: 'model/vnd.collada+xml' }
const NOTES: Carried = { name: 'shift-notes.md', type: 'text/markdown', text: '# Shift notes\n' }
/** A recorded run of the repository's own pages, as a person drags it in. */
const RECORDED: Carried = { name: 'recorded-request.json', type: 'application/json', text: readFileSync(fileURLToPath(new URL('../docs/live-aws/recorded-request.json', import.meta.url)), 'utf8') }

/** Which file is held at which size of the window, in which interface. */
const HELD: [file: Carried, width: number, height: number, shell: Interface][] = [
  [JSON_FILE, 1280, 720, 'classic'],
  [JSON_FILE, 1280, 720, 'simple'],
  [JSON_FILE, 1024, 720, 'classic'],
  [JSON_FILE, 1024, 720, 'simple'],
  [JSON_FILE, 1920, 1080, 'classic'],
  [JSON_FILE, 1920, 1080, 'simple'],
  [COLLADA_FILE, 1280, 720, 'classic'],
  [COLLADA_FILE, 1280, 720, 'simple'],
]

/** A new, empty drawing in AI factory's Build, by the command's own key, with the view at rest. */
async function emptyDrawing(page: Page, shell: Interface = 'classic', width = 1280, height = 720): Promise<void> {
  await page.setViewportSize({ width, height })
  await openApp(page, INTERFACES[shell])
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page), { message: 'the drawing is empty' }).toBe(0)
  await expect(page.locator(CARD)).toBeVisible()
  await viewAtRest(page)
}

/** Says to what lies under a point what a browser says of a file dragged from a folder, one thing after the other. */
const tell = (page: Page, file: Carried, at: { x: number; y: number }, said: Array<'dragenter' | 'dragover' | 'dragleave' | 'drop'>) =>
  page.evaluate(
    ({ file, at, said }) => {
      const carried = new DataTransfer()
      carried.items.add(new File([file.text ?? ''], file.name, { type: file.type }))
      for (const type of said) document.elementFromPoint(at.x, at.y)!.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried }))
    },
    { file, at, said },
  )

/** A file comes over the middle of the stage and stays held there: the hint shows and the view is at rest. */
async function hold(page: Page, file: Carried): Promise<void> {
  await tell(page, file, await stageCentre(page), ['dragenter', 'dragover'])
  await expect(page.locator(HINT)).toBeVisible()
  await viewAtRest(page)
}

/**
 * A file comes in over the first button of the card, is moved ten times there, and is let go there where asked.
 * A browser tells the element under the pointer: once the card lets the pointer through, that is what lies under
 * it, which hears that the file came before the button hears that it left. Answers whether the hint stood after
 * each of the ten moves.
 */
const overTheCard = (page: Page, file: Carried, letGo: boolean) =>
  page.evaluate(
    async ({ file, letGo, card }) => {
      const drawn = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
      const carried = new DataTransfer()
      carried.items.add(new File([file.text ?? ''], file.name, { type: file.type }))
      const button = document.querySelector(`${card} button`)!
      const box = button.getBoundingClientRect()
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      const under = () => document.elementFromPoint(at.x, at.y)!
      const say = (type: string, to: Element) => to.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried }))
      say('dragenter', button)
      await drawn()
      if (!button.contains(under())) {
        say('dragenter', under())
        say('dragleave', button)
      }
      const stood: boolean[] = []
      for (let move = 0; move < 10; move++) {
        say('dragover', under())
        await drawn()
        stood.push(document.querySelector('[data-testid="drop-hint"]') !== null)
      }
      if (letGo) say('drop', under())
      return stood
    },
    { file, letGo, card: CARD },
  )

/** What a person sees of the card and of the hint, in px of the page, and where the camera stands. */
const seen = (page: Page) =>
  page.evaluate((card) => {
    const boxOf = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x, y, width, height }
    }
    const frame = document.querySelector('[data-testid="stage-card"]')
    const dashed = document.querySelector('[data-testid="drop-hint"]')
    const pill = dashed?.querySelector('.so-drop__note') ?? null
    const style = frame && getComputedStyle(frame)
    // A card counts as drawn where it has some opacity and is not hidden; its box is read all the same.
    const cardDrawn = !!style && Number.parseFloat(style.opacity) !== 0 && style.visibility !== 'hidden'
    let lines = 0
    let common = 0
    if (pill) {
      const words = document.createRange()
      words.selectNodeContents(pill)
      lines = new Set([...words.getClientRects()].map((line) => Math.round(line.top))).size
    }
    if (pill && frame && cardDrawn) {
      const [a, b] = [boxOf(pill), boxOf(frame)]
      const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      common = across > 0 && down > 0 ? Math.round(across) : 0
    }
    return {
      card: frame && boxOf(frame),
      cardDrawn,
      cardWords: document.querySelector(card)?.textContent ?? null,
      hint: pill?.textContent ?? null,
      pill: pill && boxOf(pill),
      dashed: dashed && boxOf(dashed),
      lines,
      /** How many px of the hint's width lie under a card that is drawn. */
      common,
      pose: JSON.stringify(window.__app.bridge.camera.getPose()),
      focusOnFirstButton: document.activeElement === document.querySelector(`${card} button`),
    }
  }, CARD)

/** The messages a person was told, oldest first. */
const messages = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState() as { toasts: Array<{ message: string }> }).toasts.map((toast) => toast.message))

for (const [file, width, height, shell] of HELD) {
  test(`a held ${file.name} shows its whole hint on an empty drawing, and the card stands again after Escape: ${shell} interface at ${width} by ${height}`, async ({ page }) => {
    await emptyDrawing(page, shell, width, height)
    const before = await seen(page)
    expect(before.cardDrawn).toBe(true)

    await hold(page, file)
    const held = await seen(page)
    expect(held.common, 'px of the hint under a drawn card').toBe(0)
    expect(held.lines, 'the hint stands on one line').toBe(1)
    expect(held.pill!.x).toBeGreaterThanOrEqual(held.dashed!.x)
    expect(held.pill!.x + held.pill!.width).toBeLessThanOrEqual(held.dashed!.x + held.dashed!.width)
    expect(held.hint).not.toBe('')
    // The box of the card stays, with its words, and the camera stands where it stood.
    expect([held.card, held.cardWords, held.pose]).toEqual([before.card, before.cardWords, before.pose])

    await page.keyboard.press('Escape')
    await expect(page.locator(HINT)).toHaveCount(0)
    await viewAtRest(page)
    const after = await seen(page)
    expect([after.cardDrawn, after.card, after.cardWords, after.pose]).toEqual([true, before.card, before.cardWords, before.pose])
  })
}

test('a focus on the first button of the card is there after the file has left, and the button takes a press again', async ({ page }) => {
  await emptyDrawing(page)
  const button = page.locator(`${CARD} button`).first()
  await button.focus()
  const before = await seen(page)
  expect(before.focusOnFirstButton).toBe(true)

  await hold(page, JSON_FILE)
  expect((await seen(page)).focusOnFirstButton).toBe(true)
  await tell(page, JSON_FILE, await stageCentre(page), ['dragleave'])
  await expect(page.locator(HINT)).toHaveCount(0)
  await viewAtRest(page)

  const after = await seen(page)
  expect([after.cardDrawn, after.card, after.focusOnFirstButton]).toEqual([true, before.card, true])
  await button.evaluate((element, mark) => element.addEventListener('pointerdown', () => element.setAttribute(mark, ''), { once: true }), PRESSED)
  const box = (await button.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(button).toHaveAttribute(PRESSED, '')
})

test('a file that comes in over the card itself shows the hint, and the hint stands through ten moves there', async ({ page }) => {
  await emptyDrawing(page)
  const stood = await overTheCard(page, JSON_FILE, false)
  expect(stood).toEqual(Array.from({ length: 10 }, () => true))
  expect((await seen(page)).common).toBe(0)
})

test('a file let go inside the box of the card is taken as one let go in the middle of the stage: one shape, the same message, and the card is gone', async ({ page }) => {
  await emptyDrawing(page)
  await overTheCard(page, NOTES, true)
  await expect.poll(() => nodeCount(page)).toBe(1)
  await expect.poll(async () => (await messages(page)).length).toBe(1)
  const overCard = await messages(page)
  await expect(page.locator(CARD)).toHaveCount(0)

  await emptyDrawing(page)
  await tell(page, NOTES, await stageCentre(page), ['dragenter', 'dragover', 'drop'])
  await expect.poll(() => nodeCount(page)).toBe(1)
  await expect.poll(() => messages(page)).toEqual(overCard)
  await expect(page.locator(CARD)).toHaveCount(0)
  await expect(page.locator(HINT)).toHaveCount(0)
})

test('a recorded run let go on an empty drawing is offered as a recorded run, in its dialog', async ({ page }) => {
  await emptyDrawing(page)
  await tell(page, RECORDED, await stageCentre(page), ['dragenter', 'dragover', 'drop'])
  await expect(page.locator(RUN_DIALOG)).toContainText(RECORDED.name)
  await expect(page.locator(HINT)).toHaveCount(0)
})
