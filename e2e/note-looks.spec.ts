import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { LISTS_12, PARAGRAPHS_150, THREE_WORDS, listsByTurns } from '../src/ui/noteDoc/asLooks/noteLooksLongTexts.ts'
import { FIELD, LOOKS_FIELD, MODE, MODES, TEXT_WAS_LONGER, TITLE } from '../src/ui/noteDoc/noteDocWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * A STICKY NOTE TYPED AS IT LOOKS. At the head of the dialog of a sticky note stands a switch of two: "Markdown"
 * is the field with the look beside it, "As it looks" the look alone, typed into. Words, Enter, Backspace and
 * the chords of Strong and Emphasis go into the look, and one Markdown stands under both. Nothing but plain text
 * is taken in: a paste and a drop of a fragment of a web page leave no element in the look and ask no host.
 * By real keys, a real pointer, the real clipboard and a real drag of the browser, at 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BEGAN = 'Ask the night shift'
const [AS_IT_LOOKS, MARKDOWN] = MODES.map((mode) => mode.label)
/** Where the browser keeps the size of the interface text. */
const TEXT_SIZE = 'superglass.textSize'
const LARGEST_TEXT = TEXT_STEPS[TEXT_STEPS.length - 1].step
const sign = (...points: number[]): string => String.fromCodePoint(...points)
const HEBREW = sign(0x5e9, 0x5dc, 0x5d5, 0x5dd)
const FACE = sign(0x1f600)
const LT = sign(0x3c)
/** A host that no test may reach: a fragment of a web page names a picture there. */
const ELSEWHERE = 'pictures.example'
/** A fragment of a web page: a picture by its address, strong words, a link. */
const FRAGMENT = `${LT}p>Seen ${LT}b>elsewhere${LT}/b> ${LT}img src="https://${ELSEWHERE}/seen.png" alt="a picture">${LT}a href="https://${ELSEWHERE}/page">a link${LT}/a>${LT}/p>`
/** What the same fragment says as plain text. */
const FRAGMENT_PLAIN = 'Seen elsewhere a link'
/** The elements that the look of a note may hold: what the one renderer draws, and the line with no words yet. */
const KNOWN = ['BR', 'CODE', 'DIV', 'EM', 'LI', 'OL', 'P', 'SPAN', 'STRONG', 'UL']

const labelOf = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.nodes.note as { label: string }).label)

/** A new drawing with one sticky note, its dialog open by a double click; every request to another host is counted and refused. */
async function noteOpen(page: Page, query?: string, began = BEGAN): Promise<{ dialog: Locator; errors: string[]; asked: string[] }> {
  const asked: string[] = []
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => {
      asked.push(route.request().url())
      return route.abort()
    },
  )
  const errors = await openApp(page, query)
  await page.evaluate((label) => {
    const store = () => window.__app.useDoc.getState() as unknown as { doc: { layers: { id: string }[] }; newDocument(name: string): void; addNode(node: unknown): string }
    store().newDocument('A note to type into')
    const layerId = store().doc.layers[0].id
    store().addNode({ id: 'note', layerId, kind: 'note', label, x: 0, z: 0 })
    store().addNode({ id: 'beside', layerId, kind: 'box', label: 'Night desk', x: 320, z: 0 })
    window.__app.runCommand('view.fit')
  }, began)
  await viewAtRest(page)
  const at = await shapeOnPage(page, 'note')
  await page.mouse.dblclick(at.x, at.y)
  const dialog = page.getByRole('dialog', { name: TITLE })
  await expect(dialog.getByRole('textbox', { name: FIELD })).toBeFocused()
  return { dialog, errors, asked }
}

const way = (dialog: Locator, name: string) => dialog.getByRole('radiogroup', { name: MODE }).getByRole('radio', { name, exact: true })

/** The look that is typed into, with the keyboard in it and the caret after its last word. */
async function looksOf(page: Page, dialog: Locator): Promise<Locator> {
  await way(dialog, AS_IT_LOOKS).click()
  const look = dialog.getByRole('textbox', { name: LOOKS_FIELD })
  await look.click()
  await page.keyboard.press('ControlOrMeta+End')
  return look
}

const tagsOf = (look: Locator) => look.evaluate((el) => [...new Set([...el.querySelectorAll('*')].map((one) => one.tagName))].sort())

/** The Markdown under both ways, read where a person reads it: in the field. */
async function markdownOf(dialog: Locator): Promise<string> {
  await way(dialog, MARKDOWN).click()
  const value = await dialog.getByRole('textbox', { name: FIELD }).inputValue()
  await way(dialog, AS_IT_LOOKS).click()
  return value
}

test('words, Enter, Backspace, Strong and Emphasis are typed into the look of a sticky note, and Done keeps them in the note as its Markdown', async ({ page }) => {
  const { dialog, errors } = await noteOpen(page)
  await expect(way(dialog, MARKDOWN)).toBeChecked()
  const look = await looksOf(page, dialog)
  await expect(look).toBeFocused()
  await expect(look).toHaveText(BEGAN)

  // Words at the end of the line, with the space that waits for its word.
  await page.keyboard.type(' at ten')
  await expect(look.locator('p')).toHaveText([`${BEGAN} at ten`])
  // Enter opens a line, words go into it; Backspace takes a letter, and at the start of a line joins it to the line before.
  await page.keyboard.press('Enter')
  await page.keyboard.type('Then call Danas')
  await page.keyboard.press('Backspace')
  await expect(look.locator('p')).toHaveText([`${BEGAN} at ten`, 'Then call Dana'])
  await page.keyboard.press('Enter')
  await page.keyboard.type('x')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await expect(look.locator('p')).toHaveText([`${BEGAN} at ten`, 'Then call Dana'])

  // The last word selected by the keyboard: Strong by its chord, then Emphasis; the chord again takes Emphasis off.
  for (let i = 0; i < 'Dana'.length; i += 1) await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('ControlOrMeta+b')
  await expect(look.locator('strong')).toHaveText('Dana')
  await page.keyboard.press('ControlOrMeta+i')
  await expect(look.locator('em')).toHaveText('Dana')
  await page.keyboard.press('ControlOrMeta+i')
  await expect(look.locator('em')).toHaveCount(0)
  // Words before the first line, where the pointer is pressed at its start.
  const first = (await look.locator('p').first().boundingBox())!
  await page.mouse.click(first.x + 2, first.y + first.height / 2)
  await page.keyboard.type('Please ')
  await expect(look.locator('p').first()).toHaveText(`Please ${BEGAN} at ten`)
  // One step back and forward again by the chords of Undo and Redo.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(look.locator('p').first()).toHaveText(`Please${BEGAN} at ten`)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(look.locator('p').first()).toHaveText(`Please ${BEGAN} at ten`)

  const kept = `Please ${BEGAN} at ten\n\nThen call **Dana**`
  expect(await markdownOf(dialog)).toBe(kept)
  expect(KNOWN).toEqual(expect.arrayContaining(await tagsOf(look)))
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await labelOf(page)).toBe(kept)
  expect(errors).toEqual([])
})

test('a pasted and a dropped fragment of a web page leave no element in the look and ask no host: their plain text is typed', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { dialog, errors, asked } = await noteOpen(page)
  await page.evaluate(
    ([html, plain]) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]),
    [FRAGMENT, FRAGMENT_PLAIN],
  )

  // What this clipboard does to an editable element of a page that takes it as it comes: elements, and a host is asked.
  await dialog.evaluate((el) => {
    const plainly = document.createElement('div')
    plainly.contentEditable = 'true'
    plainly.id = 'takes-it-as-it-comes'
    plainly.tabIndex = 0
    el.append(plainly)
    plainly.focus()
  })
  await page.keyboard.press('ControlOrMeta+v')
  await expect(page.locator('#takes-it-as-it-comes b')).toHaveText('elsewhere')
  await expect.poll(() => asked.some((url) => url.includes(ELSEWHERE))).toBe(true)
  await page.locator('#takes-it-as-it-comes').evaluate((el) => el.remove())
  asked.length = 0

  // The same clipboard pasted into the look of the note.
  const look = await looksOf(page, dialog)
  await page.keyboard.type('. ')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(look.locator('p')).toHaveText([`${BEGAN}. ${FRAGMENT_PLAIN}`])
  expect(KNOWN).toEqual(expect.arrayContaining(await tagsOf(look)))
  await expect(look.locator('img, b, a')).toHaveCount(0)

  // The same fragment dragged from another window and dropped on the look, by the browser's own drag.
  const box = (await look.boundingBox())!
  const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height - 12)]
  const data = { items: [{ mimeType: 'text/html', data: FRAGMENT }, { mimeType: 'text/plain', data: ' Dropped words' }], dragOperationsMask: 1 }
  const browser = await context.newCDPSession(page)
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await browser.send('Input.dispatchDragEvent', { type, x, y, data })
  await expect(look.locator('p')).toHaveText([`${BEGAN}. ${FRAGMENT_PLAIN} Dropped words`])
  expect(KNOWN).toEqual(expect.arrayContaining(await tagsOf(look)))
  await expect(look.locator('img, b, a')).toHaveCount(0)

  // Markup that comes as plain text is the words that it is.
  await page.evaluate((text) => navigator.clipboard.writeText(text), FRAGMENT)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(look).toHaveText(FRAGMENT)
  await expect(look.locator('img, b, a')).toHaveCount(0)

  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

test('a pasted mark of a picture stays in the look as its letters, and the note is still typed as it looks', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { dialog, errors, asked } = await noteOpen(page)
  const look = await looksOf(page, dialog)
  const MARK = '![what it shows](picture 1)'
  await page.evaluate((text) => navigator.clipboard.writeText(text), `\nSee ${MARK} here\n${MARK}\nand on`)
  await page.keyboard.press('ControlOrMeta+V')
  await expect(look.locator('code')).toHaveText([MARK, MARK])
  await expect(dialog.getByRole('status')).toHaveCount(0)
  expect(KNOWN).toEqual(expect.arrayContaining(await tagsOf(look)))
  // The look is still typed into.
  await expect(look).toBeFocused()
  await page.keyboard.type(' typed')
  await expect(look.locator('p').last()).toHaveText('and on typed')
  const tick = sign(0x60)
  expect(await markdownOf(dialog)).toBe(`${BEGAN}\n\nSee ${tick}${MARK}${tick} here\n\n${tick}${MARK}${tick}\n\nand on typed`)
  await expect(dialog.getByRole('textbox', { name: LOOKS_FIELD })).toBeVisible()
  expect(asked).toEqual([])
  expect(errors).toEqual([])
})

test('the chords that take a word away take one away in the look, before the caret and after it', async ({ page }) => {
  const { dialog, errors } = await noteOpen(page)
  await looksOf(page, dialog)
  // The chord of a word is Option on a Mac and Control elsewhere.
  const word = process.platform === 'darwin' ? 'Alt' : 'Control'
  await page.keyboard.press(`${word}+Backspace`)
  expect(await markdownOf(dialog)).toBe('Ask the night')
  await dialog.getByRole('textbox', { name: LOOKS_FIELD }).click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press(`${word}+Delete`)
  expect(await markdownOf(dialog)).toBe('the night')
  await dialog.getByRole('textbox', { name: LOOKS_FIELD }).click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press(`${word}+Backspace`)
  expect(await markdownOf(dialog)).toBe('e night')
  expect(errors).toEqual([])
})

test('the chord that takes a line away to its start takes the words of the line that the page draws, as one step', async ({ page }) => {
  // A paragraph that the look wraps into several lines.
  const long = `${BEGAN} ${'to count the open tickets '.repeat(14)}today`
  const { dialog, errors } = await noteOpen(page, undefined, long)
  const look = await looksOf(page, dialog)
  const paragraph = look.locator('p')
  await expect(paragraph).toHaveText(long)
  // Command and Backspace on a Mac; Control, Shift and Backspace elsewhere.
  const toLineStart = process.platform === 'darwin' ? 'Meta+Backspace' : 'Control+Shift+Backspace'
  const words = async (): Promise<string> => ((await paragraph.textContent()) ?? '').trimEnd()
  await page.keyboard.press(toLineStart)
  const once = await words()
  // The words of the last line of the page went, and no line before it.
  expect(long.startsWith(once)).toBe(true)
  expect(once.length).toBeLessThan(long.length)
  expect(once.length).toBeGreaterThan(long.length / 2)
  // The caret ends the line before now: the chord takes the words of that line, as a field does.
  await page.keyboard.press(toLineStart)
  const twice = await words()
  expect(once.startsWith(twice)).toBe(true)
  expect(twice.length).toBeLessThan(once.length)
  expect(twice.length).toBeGreaterThan(0)
  // Each was one step.
  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(words).toBe(once)
  await page.keyboard.press('ControlOrMeta+Z')
  await expect.poll(words).toBe(long)
  // At the start of a line of the page the chord is Backspace: one sign goes.
  await page.keyboard.press('Home')
  await page.keyboard.press(toLineStart)
  await expect.poll(async () => (await words()).length).toBe(long.length - 1)
  await page.keyboard.press('ControlOrMeta+Z')
  expect(await markdownOf(dialog)).toBe(long)
  expect(errors).toEqual([])
})

test('a paste of any length into the look of a full note is over at once: what a note holds of it is read, and the look says that the rest was left out', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const full = Array.from({ length: 199 }, (_, i) => `paragraph ${i} ${'w'.repeat(30)}`).join('\n\n')
  const { dialog, errors } = await noteOpen(page, undefined, full)
  const look = await looksOf(page, dialog)

  /** A text of that many times a line on the real clipboard, pasted by the chord: the ms until the page draws again. */
  const pasteTakes = async (line: string, times: number): Promise<number> => {
    await page.evaluate(([unit, count]) => navigator.clipboard.writeText((unit as string).repeat(count as number)), [line, times] as const)
    const began = Date.now()
    await page.keyboard.press('ControlOrMeta+V')
    await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(drawn)))
    return Date.now() - began
  }
  const LINE_FEED = '\n'
  const MB5 = 5_000_000
  const pastes: Array<[line: string, times: number]> = [
    [LINE_FEED, MB5],
    [` ${LINE_FEED}`, MB5 / 2],
    [`${sign(0x9)}${LINE_FEED}`, MB5 / 2],
    [`${sign(0x85)}${LINE_FEED}`, MB5 / 2],
    [` ${LINE_FEED}`, 10_000],
  ]
  for (const [line, times] of pastes) {
    expect(await pasteTakes(line, times), `${times} lines of U+${line.codePointAt(0)?.toString(16)}`).toBeLessThan(5000)
    // Nothing that is seen was left out: the look says nothing.
    await expect(dialog.getByRole('status')).toHaveCount(0)
  }
  expect(await markdownOf(dialog)).toBe(full)

  await look.click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.evaluate((text) => navigator.clipboard.writeText(text), ` kept${LINE_FEED}${` ${LINE_FEED}`.repeat(6_000)}never read`)
  await page.keyboard.press('ControlOrMeta+V')
  await expect(dialog.getByRole('status')).toContainText(TEXT_WAS_LONGER)
  expect(await markdownOf(dialog)).toBe(`${full} kept`)
  expect(errors).toEqual([])
})

/** Notes by what they hold already, and how many short lines, laid as lists of a hundred by turns, each still has room for. */
const NOTES_BY_ROOM: Array<[holds: string, markdown: string, fits: number]> = [
  ['three words', THREE_WORDS, 1_600],
  ['150 paragraphs', PARAGRAPHS_150, 1_300],
  ['twelve lists of a hundred items', LISTS_12, 500],
]

for (const [holds, markdown, fits] of NOTES_BY_ROOM) {
  test(`a paste of 2,400 short lines of words into the look of a note of ${holds} is over in under three seconds, and one step back takes away a paste that was laid`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const { dialog, errors } = await noteOpen(page, undefined, markdown)
    const look = await looksOf(page, dialog)
    const items = look.locator('li')
    const before = await items.count()

    /** Short lines on the real clipboard, begun on a line of their own, pasted by the chord: the ms until the page draws again. */
    const pasteTakes = async (lines: number): Promise<number> => {
      await page.evaluate((text) => navigator.clipboard.writeText(text), `\n${listsByTurns(lines)}`)
      const began = Date.now()
      await page.keyboard.press('ControlOrMeta+V')
      await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(drawn)))
      return Date.now() - began
    }

    // More lines than the note has room for: none is laid, and the look says why.
    expect(await pasteTakes(2_400)).toBeLessThan(3000)
    await expect(dialog.getByRole('status').filter({ hasText: 'no room' })).toBeVisible()
    await expect(items).toHaveCount(before)

    // As many as it has room for: each is an item of a list, and one step back takes all of them away.
    expect(await pasteTakes(fits)).toBeLessThan(3000)
    await expect(items).toHaveCount(before + fits)
    await page.keyboard.press('ControlOrMeta+Z')
    await expect(items).toHaveCount(before)
    expect(await markdownOf(dialog)).toBe(markdown)
    expect(errors).toEqual([])
  })
}

test('after a paste of many lines the look scrolls so that the caret is seen, and again after a step back and forward', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { dialog, errors } = await noteOpen(page)
  const look = await looksOf(page, dialog)
  /** How far the caret stands outside the look, above it and below it (0 or less: inside), and how far the look is scrolled. */
  const caretSeen = () =>
    look.evaluate((el) => {
      const selection = window.getSelection()
      const node = selection?.focusNode
      if (!selection || !node) return null
      const caret = document.createRange()
      caret.setStart(node, selection.focusOffset)
      const at = caret.getClientRects()[0] ?? (node instanceof Element ? node : node.parentElement)?.getBoundingClientRect()
      const frame = el.getBoundingClientRect()
      return at ? { above: Math.round(frame.top - at.top), below: Math.round(at.bottom - frame.bottom), scrolled: Math.round(el.scrollTop) } : null
    })
  const inside = { above: expect.any(Number), below: expect.any(Number), scrolled: expect.any(Number) }

  await page.evaluate((text) => navigator.clipboard.writeText(text), `\n${Array.from({ length: 120 }, (_, line) => `line ${line}`).join('\n')}`)
  await page.keyboard.press('ControlOrMeta+V')
  await expect(look.locator('p')).toHaveCount(121)
  const pasted = await caretSeen()
  expect(pasted).toEqual(inside)
  expect(pasted?.below).toBeLessThanOrEqual(0)
  expect(pasted?.above).toBeLessThanOrEqual(0)
  expect(pasted?.scrolled).toBeGreaterThan(0)

  await page.keyboard.press('ControlOrMeta+Z')
  await expect(look.locator('p')).toHaveCount(1)
  await page.keyboard.press('ControlOrMeta+Shift+Z')
  await expect(look.locator('p')).toHaveCount(121)
  const again = await caretSeen()
  expect(again?.below).toBeLessThanOrEqual(0)
  expect(again?.above).toBeLessThanOrEqual(0)
  // A word typed there is seen where it is typed.
  await page.keyboard.type(' and on')
  await expect(look.locator('p').last()).toHaveText('line 119 and on')
  await expect(look.locator('p').last()).toBeInViewport()
  expect(errors).toEqual([])
})

test('the switch changes no letter of a note with Hebrew, a face and a long line, and what an input method composes in the look joins its Markdown', async ({ page, context }) => {
  const { dialog, errors } = await noteOpen(page)
  const long = 'A long line of words that goes on. '.repeat(30).trim()
  // Spelled as the app would not spell it: a star for a dot and three blank lines.
  const typed = `* ${HEBREW} ${FACE}\n* second\n\n\n\n${long}`
  await dialog.getByRole('textbox', { name: FIELD }).fill(typed)
  const look = await looksOf(page, dialog)
  await expect(look.locator('li')).toHaveText([`${HEBREW} ${FACE}`, 'second'])
  // A line of Hebrew is set from the right.
  expect(await look.locator('li').first().evaluate((el) => getComputedStyle(el).direction)).toBe('rtl')
  expect(await markdownOf(dialog)).toBe(typed)

  // An input method composes a word at the end of the long line, then lays it: the browser writes into the page itself.
  await look.click()
  await page.keyboard.press('ControlOrMeta+End')
  await look.evaluate((el) => el.setAttribute('data-before-composing', ''))
  const browser = await context.newCDPSession(page)
  await browser.send('Input.imeSetComposition', { text: HEBREW, selectionStart: HEBREW.length, selectionEnd: HEBREW.length })
  await browser.send('Input.insertText', { text: HEBREW })
  await expect(look.locator('p')).toHaveText([`${long}${HEBREW}`])
  // The look was made anew from the note after the browser wrote into it.
  await expect(dialog.locator('[data-before-composing]')).toHaveCount(0)
  expect(KNOWN).toEqual(expect.arrayContaining(await tagsOf(look)))
  await expect(look).toBeFocused()
  // The app's own spelling from the first key on; every word as it was.
  expect(await markdownOf(dialog)).toBe(`- ${HEBREW} ${FACE}\n- second\n\n${long}${HEBREW}`)
  expect(errors).toEqual([])
})

test('the switch stands whole at the head of the dialog at the largest text in a window of 1,024 px, and the arrow keys choose between its two', async ({ page }) => {
  await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_SIZE, LARGEST_TEXT] as const)
  await page.setViewportSize({ width: 1024, height: 720 })
  const { dialog, errors } = await noteOpen(page)
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(LARGEST_TEXT)
  // The dialog grows as it opens: it is measured once nothing of the page moves that comes to an end.
  await page.evaluate(() => Promise.all(document.getAnimations().flatMap((one) => (one.effect?.getComputedTiming().iterations === Infinity ? [] : [one.finished]))))
  const around = (await dialog.boundingBox())!
  expect(around.x).toBeGreaterThanOrEqual(0)
  expect(around.x + around.width).toBeLessThanOrEqual(1024)
  const field = (await dialog.getByRole('textbox', { name: FIELD }).boundingBox())!
  const boxes = []
  for (const name of [AS_IT_LOOKS, MARKDOWN]) {
    const option = way(dialog, name)
    // Its words are whole, on one line, inside the dialog and over the field.
    expect(await option.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
    const box = (await option.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(around.x)
    expect(box.x + box.width).toBeLessThanOrEqual(around.x + around.width)
    expect(box.y + box.height).toBeLessThanOrEqual(field.y)
    boxes.push(box)
  }
  // Side by side on one line.
  expect(boxes[0].x + boxes[0].width).toBeLessThanOrEqual(boxes[1].x + 1)
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(1)

  // By the keyboard: the switch is one stop before the field, and its arrows choose.
  await way(dialog, MARKDOWN).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(way(dialog, AS_IT_LOOKS)).toBeChecked()
  const look = dialog.getByRole('textbox', { name: LOOKS_FIELD })
  await expect(look).toBeVisible()
  const typedInto = (await look.boundingBox())!
  expect(typedInto.x + typedInto.width).toBeLessThanOrEqual(around.x + around.width)
  await page.keyboard.press('ArrowRight')
  await expect(way(dialog, MARKDOWN)).toBeChecked()
  await expect(look).toHaveCount(0)
  expect(errors).toEqual([])
})
