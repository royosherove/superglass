import { writeFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import type { Object3D } from 'three'
import { lastNodeIds, nodeCount, openApp, settled, viewAtRest } from './helpers.ts'
import { CODE_ON_DARK, CODE_ON_PALE, SHELL_ON_DARK } from './inkColours.ts'

/*
 * While the text of a Code block or of a Terminal is typed, its field shows the colours that the stage draws
 * when the typing ends: a layer over the field holds the typed words as spans in those colours, each letter on
 * the letter of the field. A block that the stage draws in one colour is typed in the field as it was, in a box
 * of the same sides. Every line is of a made-up brewery.
 */

const DARK = '#1d1f24'
/** The first line begins with a word: in the untouched name of a new shape the key of the list of commands is no letter. */
const LINES = ['cask = "oak"', '// weigh the malt', 'kegs = 24']
const LABEL = LINES.join('\n')
/** The spans of `LABEL`: the words of the first line, the quoted text, the comment, the words of the third line and the number. */
const SPANS_OF_LABEL: [text: string, ink: number][] = [
  ['cask = ', 0],
  ['"oak"', 2],
  ['\n// weigh the malt', 1],
  ['\nkegs = ', 0],
  ['24', 3],
]
const SHELL_LINES = ['$ rack the ale', 'racked 3 casks', '$ count kegs', '24 full']
/** The spans of a Terminal: each sign with the blank behind it, each command and each answer. */
const SPANS_OF_SHELL: [text: string, ink: number][] = [
  ['$ ', 2],
  ['rack the ale', 0],
  ['\nracked 3 casks', 1],
  ['\n$ ', 2],
  ['count kegs', 0],
  ['\n24 full', 1],
]
/** Lines that break at the room of a note of 420 units; the last is the longest. */
const LONG_LINES = ['// the loft holds nine sacks of pale malt and four sacks of crystal malt', 'ledger = "one cask of oak, two of ash and a keg of elm" and 1280 kilograms of barley in the loft']

/** The least pixels of a colour that count as letters in it: the smallest ink here is two digits or two signs. */
const LETTERS = 8
/** How far a letter of a name in the monospace font may stand from where the stage draws it, as the standing case of such a name allows. */
const FROM_THE_STAGE = 2

interface Span {
  text: string
  colour: string
}

/** The open field as the page lays it. */
interface Field {
  value: string
  selected: [from: number, to: number]
  inked: boolean
  spans: Span[]
  /** The left edge and the top of each letter of the layer, across its spans. */
  letters: [across: number, down: number][]
  /** The same of a copy of the field in one piece, laid in the place and the styles of the field. */
  inOnePiece: [across: number, down: number][]
  sides: [width: number, height: number]
  clip: { x: number; y: number; width: number; height: number }
  scrolled: [top: number, left: number]
  size: number
}

/** Reads the open field: its layer by a range a letter, and a copy of its words in one piece. Null until the field is placed. */
const fieldNow = (page: Page): Promise<Field | null> =>
  page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('.so-editor')
    const input = box?.querySelector<HTMLTextAreaElement>('.so-editor__input')
    if (!box || !input || getComputedStyle(box).opacity !== '1') return null
    const layer = box.querySelector<HTMLElement>('.so-editor__inks')
    const spans = Array.from(layer?.children ?? [], (span) => {
      const [red, green, blue] = ((span as HTMLElement).style.color.match(/\d+/g) ?? []).map(Number)
      return { text: span.textContent ?? '', colour: `#${[red, green, blue].map((part) => part.toString(16).padStart(2, '0')).join('')}` }
    })
    const range = document.createRange()
    const lettersOf = (texts: Node[]): [number, number][] =>
      texts.flatMap((text) =>
        Array.from({ length: (text as Text).length }, (_, at): [number, number] => {
          range.setStart(text, at)
          range.setEnd(text, at + 1)
          const letter = range.getBoundingClientRect()
          return [letter.left, letter.top]
        }),
      )
    const styles = getComputedStyle(input)
    const place = input.getBoundingClientRect()
    const copy = document.createElement('div')
    for (const property of ['font', 'letter-spacing', 'text-align', 'white-space', 'overflow-wrap', 'line-height', 'padding', 'text-rendering']) copy.style.setProperty(property, styles.getPropertyValue(property))
    Object.assign(copy.style, { position: 'fixed', left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px`, boxSizing: 'border-box', margin: '0', visibility: 'hidden' })
    copy.textContent = input.value
    document.body.append(copy)
    const inOnePiece = lettersOf([copy.firstChild!])
    copy.remove()
    const around = box.getBoundingClientRect()
    return {
      value: input.value,
      selected: [input.selectionStart, input.selectionEnd] as [number, number],
      inked: box.hasAttribute('data-inked'),
      spans,
      letters: lettersOf(Array.from(layer?.children ?? [], (span) => span.firstChild!)),
      inOnePiece,
      sides: [box.offsetWidth, box.offsetHeight] as [number, number],
      clip: { x: Math.floor(around.left), y: Math.floor(around.top), width: Math.ceil(around.width) + 1, height: Math.ceil(around.height) + 1 },
      scrolled: [input.scrollTop, input.scrollLeft] as [number, number],
      size: parseFloat(styles.fontSize),
    }
  })

/** The field once it stands still on its shape. */
async function field(page: Page): Promise<Field> {
  await expect.poll(() => fieldNow(page), 'the field is open on its shape').not.toBeNull()
  await settled(page)
  return (await fieldNow(page))!
}

/** Opens the name of a shape for typing: the field comes with all its words selected. */
async function opened(page: Page, id: string): Promise<Field> {
  await page.evaluate((id) => window.__app.useUI.getState().setEditing({ type: 'node', id }), id)
  return field(page)
}

/** Ends the typing with Return. */
async function closed(page: Page): Promise<void> {
  await page.locator('.so-editor__input').press('Enter')
  await expect(page.locator('.so-editor')).toHaveCount(0)
}

/** A picture of a place of the page, kept under `name`, and the count of its pixels near each colour. */
async function pixelsNear(page: Page, testInfo: TestInfo, name: string, clip: Field['clip'], colours: string[]): Promise<number[]> {
  const picture = await page.screenshot({ clip })
  await writeFile(testInfo.outputPath(`${name}.png`), picture)
  return page.evaluate(
    async ([png, colours]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (one) => one.charCodeAt(0))], { type: 'image/png' }))
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
      const channels = colours.map((colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)))
      const counts = colours.map(() => 0)
      for (let at = 0; at < data.length; at += 4) {
        const near = channels.findIndex((channel) => channel.every((value, part) => Math.abs(data[at + part] - value) <= 6))
        if (near >= 0) counts[near]++
      }
      return counts
    },
    [picture.toString('base64'), colours] as const,
  )
}

/** The words of a shape as the stage has laid them out: the left edge and the top of each letter on the page, and where its runs of colour start. Null until it has. */
const onStage = (page: Page, id: string, label: string): Promise<{ letters: [number, number][]; starts: number[] } | null> =>
  page.evaluate(
    ([id, label]) => {
      const { camera, scene, gl } = window.__app.bridge.root!
      const stage = gl.domElement.getBoundingClientRect()
      let drawn: { letters: [number, number][]; starts: number[] } | null = null
      scene.getObjectByName(`node:${id}`)?.traverse((object: Object3D) => {
        const words = object as Object3D & { text?: unknown; colorRanges?: Record<string, number> | null; textRenderInfo?: { parameters: { text: string }; caretPositions: ArrayLike<number>; glyphColors?: unknown } | null }
        if (words.text !== label || words.textRenderInfo?.parameters.text !== label) return
        const { caretPositions, glyphColors } = words.textRenderInfo
        const letters: [number, number][] = []
        // Four figures a letter: its left and right edges, its foot and its top.
        for (let at = 0; at < label.length; at++) {
          const spot = object.localToWorld(camera.position.clone().set(caretPositions[at * 4], caretPositions[at * 4 + 3], 0)).project(camera)
          letters.push([stage.left + ((spot.x + 1) / 2) * stage.width, stage.top + ((1 - spot.y) / 2) * stage.height])
        }
        drawn = { letters, starts: glyphColors ? Object.keys(words.colorRanges ?? {}).map(Number) : [] }
      })
      return drawn
    },
    [id, label] as const,
  )

/** The first letter that is no blank at or after each of these places of the words: where a colour is first seen. */
const firstInked = (words: string, starts: number[]): number[] => starts.map((start) => start + words.slice(start).search(/\S/)).toSorted((a, b) => a - b)

/** Where the spans of a layer start in its words. */
const startsOf = (spans: Span[]): number[] => spans.map((_, at) => spans.slice(0, at).reduce((sum, span) => sum + span.text.length, 0))

/** The furthest that a letter which is no blank stands from its place in another laying of the same words. */
function furthest(words: string, here: [number, number][], there: [number, number][]): number {
  const apart = Array.from(words, (letter, at) => (/\s/.test(letter) ? 0 : Math.max(Math.abs(here[at][0] - there[at][0]), Math.abs(here[at][1] - there[at][1]))))
  return Math.max(...apart)
}

/** Holds the spans of the layer to the letter and by their colours. */
function expectSpans(now: Field, spans: [text: string, ink: number][], colours: string[], where: string): void {
  expect(now.inked, `${where}: the box says that its layer holds the words`).toBe(true)
  expect(now.spans.map((span) => span.text).join(''), `${where}: the spans joined are the words of the field`).toBe(now.value)
  expect(now.spans, where).toEqual(spans.map(([text, ink]) => ({ text, colour: colours[ink] })))
}

/** An empty drawing in the simple interface: what is laid next is all that the view holds. */
async function emptyDrawing(page: Page): Promise<string[]> {
  const errors = await openApp(page, 'sample=tiny&mode=2d&shell=lean')
  await page.evaluate(() => {
    const store = window.__app.useDoc.getState()
    const empty = JSON.parse(JSON.stringify(store.doc))
    empty.nodes = {}
    empty.edges = {}
    store.setDocument(empty)
  })
  return errors
}

/** Takes a shape from the list after "/" and types its lines, a line break between them: the field stays open. */
async function typedFromTheList(page: Page, find: string, name: string, lines: string[]): Promise<string> {
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(find)
  await expect(page.locator('[role="dialog"] [role="option"][aria-selected="true"]')).toContainText(name)
  await page.keyboard.press('Enter')
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea')).toBeFocused()
  for (const [at, line] of lines.entries()) {
    if (at > 0) await page.keyboard.press('Shift+Enter')
    await page.keyboard.type(line)
  }
  return (await lastNodeIds(page, 1))[0]
}

/** Shows all that the drawing holds, large enough to type in. */
async function fitted(page: Page): Promise<void> {
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
}

const figures = (testInfo: TestInfo, said: unknown): Promise<void> => writeFile(testInfo.outputPath('figures.json'), JSON.stringify(said, null, 1))

test('a Code block shows its comment, its quoted text and its number in their colours while it is typed, on its pale fill and on a dark one, each letter where the stage draws it after Return; a twin that says no colours is typed in one colour in a box of the same sides', async ({ page }, testInfo) => {
  const errors = await emptyDrawing(page)
  const id = await typedFromTheList(page, 'code block', 'Code block', LINES)

  // While the field is open, the caret behind the last letter.
  const typed = await field(page)
  expectSpans(typed, SPANS_OF_LABEL, CODE_ON_PALE, 'typed on the pale fill')
  expect(typed.selected).toEqual([LABEL.length, LABEL.length])
  const typedPixels = await pixelsNear(page, testInfo, 'pale-typed', typed.clip, CODE_ON_PALE)
  for (const [at, count] of typedPixels.entries()) expect(count, `typed on the pale fill: pixels near ${CODE_ON_PALE[at]}`).toBeGreaterThanOrEqual(LETTERS)

  // After Return the stage wears the same starts, and each letter stands where it stood in the layer.
  await closed(page)
  await expect.poll(async () => (await onStage(page, id, LABEL))?.starts.length, 'the stage wears the inks').toBe(SPANS_OF_LABEL.length)
  const drawn = (await onStage(page, id, LABEL))!
  expect(firstInked(LABEL, drawn.starts)).toEqual(firstInked(LABEL, startsOf(typed.spans)))
  const fromTheStage = furthest(LABEL, typed.letters, drawn.letters)
  expect(fromTheStage, 'a letter of the layer from its place on the stage').toBeLessThanOrEqual(FROM_THE_STAGE)

  // The twin: a copy of the block, selected as a copy is, that gives its colours up by the command of the list.
  await page.evaluate(() => {
    window.__app.runCommand('edit.duplicate')
    window.__app.runCommand('look.inks.none')
  })
  const [twinId] = await lastNodeIds(page, 1)
  expect(twinId).not.toBe(id)
  expect(await page.evaluate((twinId) => [window.__app.useDoc.getState().doc.nodes[twinId].label, window.__app.useDoc.getState().doc.nodes[twinId].style.inks ?? null], twinId)).toEqual([LABEL, null])
  await fitted(page)

  // The finished block opens again with all its words selected, then with the caret behind the last letter.
  const selected = await opened(page, id)
  expectSpans(selected, SPANS_OF_LABEL, CODE_ON_PALE, 'opened again on the pale fill')
  expect(selected.selected).toEqual([0, LABEL.length])
  const selectedPixels = await pixelsNear(page, testInfo, 'pale-selected', selected.clip, CODE_ON_PALE)
  for (const [at, count] of selectedPixels.entries()) expect(count, `selected on the pale fill: pixels near ${CODE_ON_PALE[at]}`).toBeGreaterThanOrEqual(LETTERS)
  await page.keyboard.press('ArrowRight')
  const caretPixels = await pixelsNear(page, testInfo, 'pale-caret', selected.clip, CODE_ON_PALE)
  for (const [at, count] of caretPixels.entries()) expect(count, `the caret behind the last letter on the pale fill: pixels near ${CODE_ON_PALE[at]}`).toBeGreaterThanOrEqual(LETTERS)
  await closed(page)
  await expect.poll(async () => (await onStage(page, id, LABEL))?.starts.length).toBe(SPANS_OF_LABEL.length)
  await settled(page)
  const closedPixels = await pixelsNear(page, testInfo, 'pale-closed', selected.clip, CODE_ON_PALE)

  // The twin is the field of before: no word on the box, an empty layer, one colour, the same sides.
  const twin = await opened(page, twinId)
  expect([twin.value, twin.inked, twin.spans]).toEqual([LABEL, false, []])
  expect(twin.sides).toEqual(selected.sides)
  const [twinText, ...twinInks] = await pixelsNear(page, testInfo, 'twin-selected', twin.clip, CODE_ON_PALE)
  expect(twinText).toBeGreaterThanOrEqual(LETTERS)
  expect(twinInks).toEqual([0, 0, 0])
  await closed(page)

  // The same block on a dark fill wears the inks of a dark ground.
  await page.evaluate(([id, fill]) => window.__app.useDoc.getState().updateNode(id, { style: { fill } }), [id, DARK] as const)
  const dark = await opened(page, id)
  expectSpans(dark, SPANS_OF_LABEL, CODE_ON_DARK, 'opened on the dark fill')
  const darkSelectedPixels = await pixelsNear(page, testInfo, 'dark-selected', dark.clip, CODE_ON_DARK)
  await page.keyboard.press('ArrowRight')
  const darkPixels = await pixelsNear(page, testInfo, 'dark-caret', dark.clip, CODE_ON_DARK)
  for (const [at, count] of darkPixels.entries()) expect(count, `the caret behind the last letter on the dark fill: pixels near ${CODE_ON_DARK[at]}`).toBeGreaterThanOrEqual(LETTERS)
  for (const [at, count] of darkSelectedPixels.entries()) expect(count, `selected on the dark fill: pixels near ${CODE_ON_DARK[at]}`).toBeGreaterThanOrEqual(LETTERS)
  await closed(page)
  await expect.poll(async () => (await onStage(page, id, LABEL))?.starts.length).toBe(SPANS_OF_LABEL.length)
  await settled(page)
  const darkClosedPixels = await pixelsNear(page, testInfo, 'dark-closed', dark.clip, CODE_ON_DARK)

  await figures(testInfo, {
    spans: typed.spans,
    sides: { inked: selected.sides, twin: twin.sides },
    letters: { size: typed.size, fromTheStage, sizeFitted: selected.size },
    pixels: { typedPixels, selectedPixels, caretPixels, closedPixels, twin: [twinText, ...twinInks], darkSelectedPixels, darkPixels, darkClosedPixels },
  })
  expect(errors).toEqual([])
})

test('each letter of the layer stands where the field lays it in one piece, in the monospace font and in the usual font, on lines that break at their room; the field has scrolled by nothing', async ({ page }, testInfo) => {
  const errors = await emptyDrawing(page)
  await page.evaluate((label) => {
    const store = window.__app.useDoc.getState()
    const layerId = store.doc.layers[0].id
    const size = { width: 420, depth: 260, height: 8 }
    store.addNode({ id: 'in_mono', layerId, kind: 'note', x: 0, z: 0, label, size, style: { fill: '#dfe5ee', font: 'mono', inks: 'code' } })
    store.addNode({ id: 'in_usual', layerId, kind: 'note', x: 520, z: 0, label, size, style: { fill: '#dfe5ee', inks: 'code' } })
  }, LONG_LINES.join('\n'))
  await fitted(page)

  const said: Record<string, unknown> = {}
  for (const [id, least] of [['in_mono', 0.1], ['in_usual', 0.5]] as const) {
    await opened(page, id)
    await page.keyboard.press('ArrowRight')
    const now = await field(page)
    expect(now.inked, id).toBe(true)
    expect(now.spans.map((span) => span.text).join(''), id).toBe(now.value)
    expect(now.selected, `${id}: the caret behind the last letter`).toEqual([now.value.length, now.value.length])
    // The lines broke at their room: the letters stand on more lines than were typed.
    expect(new Set(now.inOnePiece.map(([, down]) => Math.round(down))).size, `${id}: lines on the page`).toBeGreaterThan(LONG_LINES.length)
    const apart = furthest(now.value, now.letters, now.inOnePiece)
    said[id] = { apart, size: now.size, spans: now.spans.length, scrolled: now.scrolled }
    expect(apart, `${id}: a letter of the layer from its place in the field`).toBeLessThan(least)
    expect(now.scrolled, id).toEqual([0, 0])
    await closed(page)
  }
  await figures(testInfo, said)
  expect(errors).toEqual([])
})

test('a Terminal typed with its sign shows the sign, each command and each answer in their colours while it is typed, and the stage wears the same after Return', async ({ page }, testInfo) => {
  const errors = await emptyDrawing(page)
  const id = await typedFromTheList(page, 'terminal', 'Terminal', SHELL_LINES)
  const label = SHELL_LINES.join('\n')

  const typed = await field(page)
  expectSpans(typed, SPANS_OF_SHELL, SHELL_ON_DARK, 'a Terminal while it is typed')
  const open = await pixelsNear(page, testInfo, 'terminal-open', typed.clip, SHELL_ON_DARK)
  for (const [at, count] of open.entries()) expect(count, `a Terminal while it is typed: pixels near ${SHELL_ON_DARK[at]}`).toBeGreaterThanOrEqual(LETTERS)

  await closed(page)
  await expect.poll(async () => (await onStage(page, id, label))?.starts.length, 'the stage wears the inks').toBe(SPANS_OF_SHELL.length)
  const drawn = (await onStage(page, id, label))!
  expect(firstInked(label, drawn.starts)).toEqual(firstInked(label, startsOf(typed.spans)))
  const fromTheStage = furthest(label, typed.letters, drawn.letters)
  expect(fromTheStage, 'a letter of the layer from its place on the stage').toBeLessThanOrEqual(FROM_THE_STAGE)
  await settled(page)
  const shut = await pixelsNear(page, testInfo, 'terminal-closed', typed.clip, SHELL_ON_DARK)

  await figures(testInfo, { spans: typed.spans, size: typed.size, fromTheStage, pixels: { open, shut } })
  expect(errors).toEqual([])
})

/** Where the letters of the layer from `from` up to `to` stand on the page: the box round them, across the spans. */
const placeInLayer = (page: Page, from: number, to: number): Promise<{ left: number; top: number; right: number; bottom: number }> =>
  page.evaluate(
    ([from, to]) => {
      const range = document.createRange()
      let before = 0
      for (const span of document.querySelector('.so-editor__inks')!.children) {
        const text = span.firstChild as Text
        if (from >= before && from < before + text.length) range.setStart(text, from - before)
        if (to > before && to <= before + text.length) range.setEnd(text, to - before)
        before += text.length
      }
      const { left, top, right, bottom } = range.getBoundingClientRect()
      return { left, top, right, bottom }
    },
    [from, to] as const,
  )

/** The pixels in which two pictures of one place differ: their count and the box round them. Null where none differs. */
const differing = (page: Page, one: Buffer, other: Buffer): Promise<{ count: number; left: number; top: number; right: number; bottom: number } | null> =>
  page.evaluate(
    async (pictures) => {
      const [first, second] = await Promise.all(
        pictures.map(async (png) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (one) => one.charCodeAt(0))], { type: 'image/png' }))
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
          context.drawImage(bitmap, 0, 0)
          return context.getImageData(0, 0, bitmap.width, bitmap.height)
        }),
      )
      let found: { count: number; left: number; top: number; right: number; bottom: number } | null = null
      for (let at = 0; at < first.data.length; at += 4) {
        if ([0, 1, 2].every((part) => Math.abs(first.data[at + part] - second.data[at + part]) <= 8)) continue
        const across = (at / 4) % first.width
        const down = Math.floor(at / 4 / first.width)
        found = found
          ? { count: found.count + 1, left: Math.min(found.left, across), top: Math.min(found.top, down), right: Math.max(found.right, across), bottom: Math.max(found.bottom, down) }
          : { count: 1, left: across, top: down, right: across, bottom: down }
      }
      return found
    },
    [one.toString('base64'), other.toString('base64')],
  )

test('the tint of a selection lies on the selected letters of the layer and nowhere else: the last word of a line that broke at its room', async ({ page }, testInfo) => {
  const errors = await emptyDrawing(page)
  await page.evaluate((label) => {
    const store = window.__app.useDoc.getState()
    store.addNode({ id: 'in_mono', layerId: store.doc.layers[0].id, kind: 'note', x: 0, z: 0, label, size: { width: 420, depth: 260, height: 8 }, style: { fill: '#dfe5ee', font: 'mono', inks: 'code' } })
  }, LONG_LINES.join('\n'))
  await fitted(page)
  await opened(page, 'in_mono')
  await page.keyboard.press('ArrowRight')
  const plain = await field(page)
  const unselected = await page.screenshot({ clip: plain.clip })

  // The first line on the page ended where its room ended: its last word, without the blank behind it.
  const firstLine = plain.letters.filter(([, down]) => Math.round(down) === Math.round(plain.letters[0][1])).length
  const to = plain.value.slice(0, firstLine).trimEnd().length
  const from = plain.value.lastIndexOf(' ', to - 1) + 1
  expect(plain.value[firstLine - 1], 'the first line on the page ends in a blank, not in a typed break').toBe(' ')
  await page.locator('.so-editor__input').evaluate((input: HTMLTextAreaElement, [from, to]) => input.setSelectionRange(from, to), [from, to] as const)
  await settled(page)
  const selected = await page.screenshot({ clip: plain.clip })
  await writeFile(testInfo.outputPath('word-selected.png'), selected)

  const tint = (await differing(page, unselected, selected))!
  const word = await placeInLayer(page, from, to)
  expect(tint, 'the selection is seen').not.toBeNull()
  // Across, the tint ends where the word ends, to a pixel; down, it fills the line of the word and no line beside it.
  const line = plain.size * 1.2
  expect(plain.clip.x + tint.left).toBeGreaterThanOrEqual(Math.floor(word.left) - 1)
  expect(plain.clip.x + tint.right).toBeLessThanOrEqual(Math.ceil(word.right) + 1)
  expect(plain.clip.y + tint.top).toBeGreaterThanOrEqual(word.top - line / 4)
  expect(plain.clip.y + tint.bottom).toBeLessThanOrEqual(word.bottom + line / 4)
  expect(tint.right - tint.left).toBeGreaterThan((word.right - word.left) * 0.9)
  await figures(testInfo, { word: plain.value.slice(from, to), tint, word_in_layer: word, clip: plain.clip })
  expect(errors).toEqual([])
})
