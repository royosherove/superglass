import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { LISTS_12, PARAGRAPHS_150, THREE_WORDS, listsByTurns } from '../src/ui/noteDoc/asLooks/noteLooksLongTexts.ts'
import { HANDS_KEPT } from '../src/ui/noteDoc/noteDocHandSteps.ts'
import { FIELD, LOOKS_FIELD, MODE, MODES, TEXT_WAS_LONGER, TITLE, linksGoTo } from '../src/ui/noteDoc/noteDocWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * A STICKY NOTE TYPED AS IT LOOKS. At the head of the dialog of a sticky note stands a switch of two: "Markdown"
 * is the field with the look beside it, "As it looks" the look alone, typed into. Words, Enter, Backspace and
 * the chords of Strong and Emphasis go into the look, and one Markdown stands under both. Nothing but plain text
 * is taken in: a paste and a drop of a fragment of a web page leave no element in the look and ask no host.
 * A pasted picture is drawn in the look by the app, from the picture that it drew again itself. A picture is a
 * place of the look: the caret stands before it and after it by a click and by the keys, words typed there are a
 * line beside it, and Backspace after it or Delete before it takes it away. A list and a heading are made there as
 * their marks are typed at the start of a line, and by the buttons over the look.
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

/**
 * A new drawing with one sticky note, its dialog open by a double click; every request to another host is counted
 * and refused. `pictures`: so many pictures of the page's own drawing, each of one colour, are the note's, and
 * the note is read as Markdown.
 */
async function noteOpen(page: Page, query?: string, began = BEGAN, pictures = 0): Promise<{ dialog: Locator; errors: string[]; asked: string[] }> {
  const asked: string[] = []
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => {
      asked.push(route.request().url())
      return route.abort()
    },
  )
  const errors = await openApp(page, query)
  await page.evaluate(
    ([label, count]) => {
      const store = () =>
        window.__app.useDoc.getState() as unknown as {
          doc: { layers: { id: string }[] }
          newDocument(name: string): void
          addNode(node: unknown): string
          apply(change: (draft: { nodes: Record<string, object> }) => void): void
        }
      store().newDocument('A note to type into')
      const layerId = store().doc.layers[0].id
      const drawn = ['#2f9e44', '#1971c2', '#e8590c'].slice(0, count).map((colour) => {
        const canvas = document.createElement('canvas')
        canvas.width = 240
        canvas.height = 120
        const pen = canvas.getContext('2d')!
        pen.fillStyle = colour
        pen.fillRect(0, 0, 240, 120)
        return canvas.toDataURL('image/png')
      })
      store().addNode({ id: 'note', layerId, kind: 'note', label, x: 0, z: 0 })
      if (drawn.length > 0) store().apply((draft) => void Object.assign(draft.nodes.note, { labelAs: 'markdown', pictures: drawn }))
      store().addNode({ id: 'beside', layerId, kind: 'box', label: 'Night desk', x: 320, z: 0 })
      window.__app.runCommand('view.fit')
    },
    [began, pictures] as const,
  )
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

  // After a text that ends in a mark the caret stands outside its code: the words typed next are words.
  await look.click()
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.evaluate((text) => navigator.clipboard.writeText(text), MARK)
  await page.keyboard.press('ControlOrMeta+V')
  await page.keyboard.type(' is how it is written')
  await expect(look.locator('code')).toHaveText([MARK, MARK, MARK])
  await expect(look.locator('p').last()).toHaveText(`${MARK} is how it is written`)
  expect((await markdownOf(dialog)).endsWith(`\n\n${tick}${MARK}${tick} is how it is written`)).toBe(true)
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

/** Lays a picture of the test's own drawing, a few coloured shapes, on the clipboard, and nothing else. */
const pictureCopied = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 300
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#f1f3f5'
    pen.fillRect(0, 0, 480, 300)
    pen.fillStyle = '#2f9e44'
    pen.fillRect(60, 70, 150, 150)
    pen.fillStyle = '#e03131'
    pen.beginPath()
    pen.arc(340, 150, 85, 0, Math.PI * 2)
    pen.fill()
    const png = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
  })

test('a picture pasted into the look of a sticky note is drawn there by the app, with a line under it to type on; a fragment of a web page with a picture by its address then lays its words alone, and no host is asked', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { dialog, errors, asked } = await noteOpen(page)
  const look = await looksOf(page, dialog)

  await pictureCopied(page)
  await page.keyboard.press('ControlOrMeta+v')
  const pictures = look.locator('img')
  await expect(pictures).toHaveCount(1)
  // What is drawn is embedded and of the app's own writing: nothing of it is an address.
  expect(await pictures.first().getAttribute('src')).toMatch(/^data:image\/(png|jpeg);base64,/)
  await expect.poll(() => pictures.first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480)
  await page.keyboard.type('Seen at six')

  await page.evaluate(
    ([html, plain]) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]),
    [FRAGMENT, FRAGMENT_PLAIN],
  )
  await page.keyboard.press('ControlOrMeta+v')
  await expect(look).toContainText(`Seen at six${FRAGMENT_PLAIN}`)
  await expect(pictures).toHaveCount(1)
  expect((await tagsOf(look)).filter((tag) => !KNOWN.includes(tag))).toEqual(['IMG'])
  expect(await markdownOf(dialog)).toBe(`${BEGAN}\n\n![](picture 1)\n\nSeen at six${FRAGMENT_PLAIN}`)
  expect(asked).toEqual([])

  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => ((window.__app.useDoc.getState().doc.nodes.note as { pictures?: string[] }).pictures ?? []).length)).toBe(1)
  expect(errors).toEqual([])
})

/** A picture among the lines of the look, as `linesSeen` says one. */
const PICTURE = '(a picture)'
/** The lines of the look as a person sees them, from the first: the words of each, and each picture. */
const linesSeen = (look: Locator) =>
  look.evaluate((el, picture) => [...el.querySelectorAll('.explain > p, .explain li, .explain > img')].map((one) => (one.tagName === 'IMG' ? picture : (one.textContent ?? ''))).filter((words) => words !== ''), PICTURE)
/** What each picture of the look is drawn from, in their order: two pictures are told apart by it. */
const drawnFrom = (look: Locator) => look.locator('img').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src')))
const picturesKept = (page: Page) => page.evaluate(() => ((window.__app.useDoc.getState().doc.nodes.note as { pictures?: string[] }).pictures ?? []).length)

test('under a picture that stands last the key to the end and a click put the caret after it: a letter typed there is a line under it, and Backspace takes the picture only once the caret stands at it, as one step', async ({ page }) => {
  const NOTE = `${BEGAN}\n\n![](picture 1)`
  const { dialog, errors } = await noteOpen(page, undefined, NOTE, 1)
  const look = await looksOf(page, dialog)
  await page.keyboard.type('x')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE, 'x'])

  // The letter goes; then the caret goes to stand at the picture; only the third press takes the picture.
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE])
  await page.keyboard.press('Backspace')
  expect(await linesSeen(look)).toEqual([BEGAN])
  await page.keyboard.press('ControlOrMeta+z')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE])

  // A click under the picture, where nothing is drawn.
  const box = (await look.locator('img').boundingBox())!
  await page.keyboard.press('ControlOrMeta+Home')
  await page.mouse.click(box.x + 30, box.y + box.height + 8)
  await page.keyboard.type('y')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE, 'y'])
  expect(await markdownOf(dialog)).toBe(`${NOTE}\n\ny`)

  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await picturesKept(page)).toBe(1)
  expect(errors).toEqual([])
})

test('before a picture that stands first the key to the start puts the caret, and End after it: a letter typed there is a line beside it, an arrow from the line above stands before the picture again, Delete takes the picture and Enter opens a line above it', async ({ page }) => {
  const NOTE = `![](picture 1)\n\n${BEGAN}`
  const { dialog, errors } = await noteOpen(page, undefined, NOTE, 1)
  const look = await looksOf(page, dialog)
  // End on the line of the picture stands after it.
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('End')
  await page.keyboard.type('e')
  expect(await linesSeen(look)).toEqual([PICTURE, 'e', BEGAN])
  await page.keyboard.press('ControlOrMeta+z')

  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.type('A')
  expect(await linesSeen(look)).toEqual(['A', PICTURE, BEGAN])

  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Delete')
  expect(await linesSeen(look)).toEqual(['A', BEGAN])
  await page.keyboard.press('ControlOrMeta+z')
  expect(await linesSeen(look)).toEqual(['A', PICTURE, BEGAN])

  await page.keyboard.press('Enter')
  await page.keyboard.type('B')
  expect(await linesSeen(look)).toEqual(['A', 'B', PICTURE, BEGAN])
  expect(await markdownOf(dialog)).toBe(`A\n\nB\n\n${NOTE}`)
  expect(errors).toEqual([])
})

test('between two pictures on end Home and one press of an arrow put the caret: a letter typed there is a line between them, Backspace takes the first and Delete the second, and a selection over both takes them with the words, each as one step', async ({ page }) => {
  const NOTE = `${BEGAN}\n\n![](picture 1)\n\n![](picture 2)`
  const { dialog, errors } = await noteOpen(page, undefined, NOTE, 2)
  const look = await looksOf(page, dialog)
  const [first, second] = await drawnFrom(look)
  expect(first).not.toBe(second)

  // Home on the line of the last picture stands before it: between the two.
  await page.keyboard.press('Home')
  await page.keyboard.type('h')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE, 'h', PICTURE])
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+End')

  // From after the last picture one press crosses it.
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('m')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE, 'm', PICTURE])
  await page.keyboard.press('ControlOrMeta+z')

  await page.keyboard.press('Backspace')
  expect(await drawnFrom(look)).toEqual([second])
  await page.keyboard.press('ControlOrMeta+z')
  expect(await drawnFrom(look)).toEqual([first, second])
  await page.keyboard.press('Delete')
  expect(await drawnFrom(look)).toEqual([first])
  await page.keyboard.press('ControlOrMeta+z')
  expect(await drawnFrom(look)).toEqual([first, second])

  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  expect(await linesSeen(look)).toEqual([])
  await page.keyboard.press('ControlOrMeta+z')
  expect(await drawnFrom(look)).toEqual([first, second])
  expect(await markdownOf(dialog)).toBe(NOTE)

  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await picturesKept(page)).toBe(2)
  expect(errors).toEqual([])
})

/** The pictures that the note keeps, each whole. */
const picturesOfNote = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().doc.nodes.note as { pictures?: string[] }).pictures ?? [])
const THREE_PICTURES = `${BEGAN}\n\n![](picture 1)\n\n![](picture 2)\n\n![](picture 3)`

test('a step back in the look brings each line back with its own picture: after two letters, Backspace behind the second of three pictures and a paste of another, the steps back show the three of the start, the steps ahead the pasted one, and Done keeps what the lines name', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { dialog, errors } = await noteOpen(page, undefined, THREE_PICTURES, 3)
  const look = await looksOf(page, dialog)
  const began = await drawnFrom(look)
  expect(new Set(began).size).toBe(3)

  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.type('ab')
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Backspace')
  expect(await drawnFrom(look)).toEqual([began[0], began[2]])
  await pictureCopied(page)
  await page.keyboard.press('ControlOrMeta+v')
  await expect(look.locator('img')).toHaveCount(3)
  const pasted = await drawnFrom(look)
  const fourth = pasted.find((src) => !began.includes(src))

  for (let step = 0; step < 4; step += 1) await page.keyboard.press('ControlOrMeta+z')
  expect(await drawnFrom(look)).toEqual(began)
  expect(await markdownOf(dialog)).toBe(THREE_PICTURES)

  await look.focus()
  for (let step = 0; step < 4; step += 1) await page.keyboard.press('ControlOrMeta+y')
  expect(await drawnFrom(look)).toEqual(pasted)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await picturesOfNote(page)).toEqual([began[0], fourth, began[2]])
  expect(errors).toEqual([])
})

test('a step back in the Markdown field brings each line back with its own picture: after two letters, the line of the second of three pictures taken out and a paste of another, the undo of the browser shows the three of the start, its redo the pasted one, and Done keeps what the lines name', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { dialog, errors } = await noteOpen(page, undefined, THREE_PICTURES, 3)
  const field = dialog.getByRole('textbox', { name: FIELD })
  const seen = dialog.getByTestId('note-doc-look')
  const began = await drawnFrom(seen)
  /** A chord of the field, pressed until the field holds a text; a dozen presses at the most. */
  const until = async (chord: string, text: string): Promise<void> => {
    for (let press = 0; press < 12 && (await field.inputValue()) !== text; press += 1) await page.keyboard.press(chord)
    await expect(field).toHaveValue(text)
  }

  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.type('ab')
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Home')
  await page.keyboard.press('Backspace')
  await expect(seen.locator('img')).toHaveCount(2)
  expect(await drawnFrom(seen)).toEqual([began[0], began[2]])
  await pictureCopied(page)
  await page.keyboard.press('ControlOrMeta+v')
  await expect(seen.locator('img')).toHaveCount(3)
  const [pasted, after] = [await drawnFrom(seen), await field.inputValue()]
  const fourth = pasted.find((src) => !began.includes(src))

  await until('ControlOrMeta+z', THREE_PICTURES)
  expect(await drawnFrom(seen)).toEqual(began)
  await until('ControlOrMeta+Shift+z', after)
  expect(await drawnFrom(seen)).toEqual(pasted)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await picturesOfNote(page)).toEqual([began[0], fourth, began[2]])
  expect(errors).toEqual([])
})

test('after more keys in the Markdown field than the dialog keeps texts, the redo of the browser still draws a pasted picture: 600 letters, the line of the second picture taken out and another pasted, 500 letters, every step back that the browser has, every step ahead, and Done keeps the pasted one', async ({ page, context }) => {
  test.setTimeout(170_000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const NOTE = `${BEGAN}\n\n![](picture 1)\n\n![](picture 2)`
  const [BEFORE, AFTER] = [600, 500]
  const { dialog, errors, asked } = await noteOpen(page, undefined, NOTE, 2)
  const field = dialog.getByRole('textbox', { name: FIELD })
  const seen = dialog.getByTestId('note-doc-look')
  const began = await drawnFrom(seen)
  /** A chord of the field, held: pressed fifty times on end until the field holds `text` or stands still. */
  const held = async (chord: string, text?: string): Promise<string> => {
    let [stood, now] = ['', await field.inputValue()]
    for (let round = 0; round < 30 && now !== text && now !== stood; round += 1) {
      for (let press = 0; press < 50; press += 1) await page.keyboard.press(chord)
      ;[stood, now] = [now, await field.inputValue()]
    }
    return now
  }

  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('End')
  await page.keyboard.type('j'.repeat(BEFORE))
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Shift+Home')
  await page.keyboard.press('Backspace')
  await expect(seen.locator('img')).toHaveCount(1)
  await pictureCopied(page)
  await page.keyboard.press('ControlOrMeta+v')
  await expect(seen.locator('img')).toHaveCount(2)
  const pasted = await drawnFrom(seen)
  expect(pasted[1]).not.toBe(began[1])
  await page.keyboard.press('ControlOrMeta+End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('k'.repeat(AFTER))
  const end = await field.inputValue()

  // Every key was a step of the browser: the last letters, Enter twice, the paste, the line taken, then the first letters.
  const bottom = await held('ControlOrMeta+z')
  const stepsBack = AFTER + 4 + BEFORE - (bottom.split('j').length - 1)
  expect(stepsBack).toBeGreaterThanOrEqual(HANDS_KEPT)
  expect(await drawnFrom(seen)).toEqual(began)
  expect(await held('ControlOrMeta+y', end)).toBe(end)
  expect(await drawnFrom(seen)).toEqual(pasted)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(dialog).toBeHidden()
  expect(await picturesOfNote(page)).toEqual(pasted)
  expect([errors, asked]).toEqual([[], []])
})

test('an input method beside a picture: the words that it ends with are a line under the picture, one step back takes them away, and a letter that a dead key composes is a line there too', async ({ page }) => {
  const NOTE = `${BEGAN}\n\n![](picture 1)`
  const [COMPOSED, ACUTE, E_ACUTE] = [sign(0x65e5, 0x672c), sign(0xb4), sign(0xe9)]
  const { dialog, errors } = await noteOpen(page, undefined, NOTE, 1)
  const look = await looksOf(page, dialog)
  const method = await page.context().newCDPSession(page)
  /** What an input method sends: its letters as they are composed, one more at a time, then the words it ends with. */
  const composes = async (letters: string, ends: string): Promise<void> => {
    for (let length = 1; length <= letters.length; length += 1) await method.send('Input.imeSetComposition', { text: letters.slice(0, length), selectionStart: length, selectionEnd: length })
    await method.send('Input.insertText', { text: ends })
  }

  await composes(sign(0x306b, 0x307b, 0x3093), COMPOSED)
  await expect.poll(() => linesSeen(look)).toEqual([BEGAN, PICTURE, COMPOSED])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => linesSeen(look)).toEqual([BEGAN, PICTURE])

  await page.keyboard.press('ControlOrMeta+End')
  await composes(ACUTE, E_ACUTE)
  await expect.poll(() => linesSeen(look)).toEqual([BEGAN, PICTURE, E_ACUTE])
  expect(await markdownOf(dialog)).toBe(`${NOTE}\n\n${E_ACUTE}`)
  expect(errors).toEqual([])
})

test('with a line with no words yet between two pictures, Backspace before the second closes that line: both pictures stand, and the next press takes the first', async ({ page }) => {
  const NOTE = `${BEGAN}\n\n![](picture 1)\n\nc\n\n![](picture 2)`
  const { dialog, errors } = await noteOpen(page, undefined, NOTE, 2)
  const look = await looksOf(page, dialog)
  const [first, second] = await drawnFrom(look)

  // To the end of the one letter between the pictures, and the letter away: its line stands open.
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Backspace')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE, PICTURE])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Backspace')
  expect(await drawnFrom(look)).toEqual([first, second])
  await page.keyboard.type('m')
  expect(await linesSeen(look)).toEqual([BEGAN, PICTURE, 'm', PICTURE])
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('Backspace')
  expect(await drawnFrom(look)).toEqual([second])
  expect(errors).toEqual([])
})

for (const [where, query] of [
  ['the classic UI', undefined],
  ['the simple UI', 'shell=lean&sample=tiny&mode=2d'],
] as const) {
  test(`${where}: headings and a list are made in the look of a sticky note as their marks are typed and by the buttons over it, each one step back, and the picture of the note stays`, async ({ page }) => {
    const { dialog, errors } = await noteOpen(page, query, `${BEGAN}\n\n![](picture 1)`, 1)
    const look = await looksOf(page, dialog)
    const pictures = await drawnFrom(look)
    const open = look.locator('[data-note-looks-open]')

    // Two hashes and a blank under the picture: a heading of the second size stands open at once, and takes the words.
    await page.keyboard.type('## ')
    await expect(open).toHaveClass('explain__heading explain__heading--2')
    await page.keyboard.type('Tonight')
    await expect(look.locator('p.explain__heading--2')).toHaveText('Tonight')

    // A dash and a blank at the start of the next line: an item stands open. One step back is the dash again, one forward the item.
    await page.keyboard.press('Enter')
    await page.keyboard.type('- ')
    await expect(look.locator('ul > li[data-note-looks-open]')).toHaveCount(1)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(look.locator('ul')).toHaveCount(0)
    expect(await linesSeen(look)).toEqual([BEGAN, PICTURE, 'Tonight', '-'])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(look.locator('ul > li[data-note-looks-open]')).toHaveCount(1)

    // Enter in an item makes the next; Enter in an item with no words ends the list.
    await page.keyboard.type('Count the tickets')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Call Dana')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Lock the desk')
    await expect(look.locator('ul > li')).toHaveText(['Count the tickets', 'Call Dana', 'Lock the desk'])
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('1. Go home')
    await expect(look.locator('ol > li')).toHaveText(['Go home'])

    // The buttons over the look turn the line of the caret and turn it back; the keyboard stays in the look.
    await dialog.getByRole('button', { name: 'Heading', exact: true }).click()
    await expect(look).toBeFocused()
    await page.keyboard.type(' early')
    await expect(look.locator('p.explain__heading--1')).toHaveText('Go home early')
    await dialog.getByRole('button', { name: 'List', exact: true }).click()
    await expect(look.locator('ul > li')).toHaveText(['Count the tickets', 'Call Dana', 'Lock the desk', 'Go home early'])
    await dialog.getByRole('button', { name: 'List', exact: true }).click()
    await expect(look.locator('ul > li')).toHaveCount(3)
    await page.keyboard.press('ControlOrMeta+z')
    await expect(look.locator('ul > li')).toHaveCount(4)

    expect(await drawnFrom(look)).toEqual(pictures)
    expect(KNOWN).toEqual(expect.arrayContaining((await tagsOf(look)).filter((tag) => tag !== 'IMG')))
    const kept = `${BEGAN}\n\n![](picture 1)\n\n## Tonight\n\n- Count the tickets\n- Call Dana\n- Lock the desk\n- Go home early`
    expect(await markdownOf(dialog)).toBe(kept)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(dialog).toBeHidden()
    expect(await labelOf(page)).toBe(kept)
    expect(await picturesKept(page)).toBe(1)
    expect(errors).toEqual([])
  })
}

const GUIDE_HOST = 'guide.example'
const GUIDE = `https://${GUIDE_HOST}/night`

for (const [where, query] of [
  ['the classic UI', undefined],
  ['the simple UI', 'shell=lean&sample=tiny&mode=2d'],
] as const) {
  test(`${where}: code is made in the look of a sticky note at its second backtick and by the button Code, a link at its closing bracket; what is typed next stands outside them, each is one step back, and no host is asked`, async ({ page }) => {
    const { dialog, errors, asked } = await noteOpen(page, query)
    const look = await looksOf(page, dialog)
    const code = look.locator('code')
    const link = look.locator('.explain__link')
    const whereLinksGo = dialog.getByText(linksGoTo([GUIDE_HOST]))

    // The second backtick makes code of the words between the two; one step back is the letters again.
    await page.keyboard.type(' with `npm test')
    await expect(code).toHaveCount(0)
    await page.keyboard.type('`')
    await expect(code).toHaveText(['npm test'])
    await page.keyboard.press('ControlOrMeta+z')
    await expect(code).toHaveCount(0)
    await expect(look.locator('p')).toHaveText([`${BEGAN} with \`npm test`])
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(code).toHaveText(['npm test'])
    // What is typed next is no code.
    await page.keyboard.type(' first, see ')
    await expect(code).toHaveText(['npm test'])

    // The closing bracket makes a link of the words, and the sentence under the look names its host; one step back is the letters again.
    await page.keyboard.type(`[the guide](${GUIDE}`)
    await expect(link).toHaveCount(0)
    await expect(whereLinksGo).toHaveCount(0)
    await page.keyboard.type(')')
    await expect(link).toHaveText(['the guide'])
    await expect(whereLinksGo).toBeVisible()
    await page.keyboard.press('ControlOrMeta+z')
    await expect(link).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect(link).toHaveText(['the guide'])
    // What is typed next is no more of the link, and nothing of the look holds an address.
    await page.keyboard.type(' today')
    await expect(link).toHaveText(['the guide'])
    await expect(look.locator('a, [href]')).toHaveCount(0)

    // The last word selected by the keyboard: Code by its button, off at a second press, on at a third; the keyboard stays in the look.
    for (let i = 0; i < 'today'.length; i += 1) await page.keyboard.press('Shift+ArrowLeft')
    const button = dialog.getByRole('button', { name: 'Code', exact: true })
    await button.click()
    await expect(look).toBeFocused()
    await expect(code).toHaveText(['npm test', 'today'])
    await button.click()
    await expect(code).toHaveText(['npm test'])
    await button.click()
    await expect(code).toHaveText(['npm test', 'today'])

    expect(KNOWN).toEqual(expect.arrayContaining(await tagsOf(look)))
    const kept = `${BEGAN} with \`npm test\` first, see [the guide](${GUIDE}) \`today\``
    expect(await markdownOf(dialog)).toBe(kept)
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(dialog).toBeHidden()
    expect(await labelOf(page)).toBe(kept)
    expect(await page.evaluate(() => (window.__app.useDoc.getState().doc.nodes.note as { labelAs?: string }).labelAs)).toBe('markdown')
    expect(asked).toEqual([])
    expect(errors).toEqual([])
  })
}

test('the five buttons over the look and the one that adds a picture stand whole in one row inside the dialog at the largest text in a window of 1,024 px', async ({ page }) => {
  await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_SIZE, LARGEST_TEXT] as const)
  await page.setViewportSize({ width: 1024, height: 720 })
  const { dialog, errors } = await noteOpen(page)
  await way(dialog, AS_IT_LOOKS).click()
  // The dialog grows as it opens: it is measured once nothing of the page moves that comes to an end.
  await page.evaluate(() => Promise.all(document.getAnimations().flatMap((one) => (one.effect?.getComputedTiming().iterations === Infinity ? [] : [one.finished]))))
  const around = (await dialog.boundingBox())!
  const row = dialog.getByRole('toolbar', { name: 'Marks' })
  const boxes = await row.getByRole('button').evaluateAll((all) =>
    all.map((one) => {
      const { x, y, right } = one.getBoundingClientRect()
      return { words: one.textContent, x, y, right, whole: one.scrollWidth <= one.clientWidth }
    }),
  )
  expect(boxes).toHaveLength(6)
  for (const [at, box] of boxes.entries()) {
    // Its words are not cut, it stands on the line of the first, and after the one before it.
    expect(box.whole, `${box.words}`).toBe(true)
    expect(Math.abs(box.y - boxes[0].y), `${box.words}`).toBeLessThan(1)
    if (at > 0) expect(box.x, `${box.words}`).toBeGreaterThanOrEqual(boxes[at - 1].right)
  }
  expect(boxes[0].x).toBeGreaterThanOrEqual(around.x)
  expect(boxes[5].right).toBeLessThanOrEqual(around.x + around.width)
  expect(errors).toEqual([])
})
