// @vitest-environment jsdom
import { act, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TEXT_CUT } from '../noteDocBound'
import { EMPTY_ALREADY, NOTHING_SELECTED } from './noteDocSteps'
import { blocksOfNote, HEBREW, sign } from './noteDocStepsTexts'
import { pointOf, standOf, wordsRead } from './noteLooksPlaces'
import { NoteLooksSurface } from './NoteLooksSurface'
import { noSteps } from './noteLooksTyping'

/*
 * The look of a sticky note that is typed into, in a DOM without layout and without editing: what each event of
 * a browser does to the Markdown, and that nothing reaches the page but as a step. Real keys, a real paste and a
 * real drop are held in the running app (e2e/note-looks.spec.ts).
 */

const NOTE = 'Count the tickets\n\n- open ones\n- closed ones\n\nThen call **Dana**.'
/** A fragment of a web page with an element that would ask a host, written by its signs. */
const LT = sign(0x3c)
const FRAGMENT = `${LT}img src="https://pictures.example/a.png" onerror="alert(1)">${LT}b>bold${LT}/b>`

let host: HTMLElement
let root: Root
/** What holds the note as the dialog does: the Markdown, written out beside the look so that a row reads it. */
function Note({ began }: { began: string }) {
  const [text, setText] = useState(began)
  const blocks = useMemo(() => blocksOfNote(text), [text])
  const steps = useRef(noSteps())
  return (
    <>
      <NoteLooksSurface text={text} blocks={blocks} onType={setText} label="The note as it looks" steps={steps} />
      <output>{text}</output>
    </>
  )
}

/** The Markdown as the note holds it now. */
const markdown = () => document.querySelector('output')!.textContent
const surface = () => document.querySelector<HTMLElement>('[data-testid="note-looks"]')!
const said = () => [...document.querySelectorAll('[role="status"]')].map((one) => one.textContent ?? '')
const shows = (began: string) => act(() => root.render(<Note began={began} />))
const selection = () => window.getSelection()!

/** The caret of the page at a place of a line, or a range from there to a second place. */
function select(line: number, offset: number, toLine = line, toOffset = offset): void {
  const [from, to] = [pointOf(surface(), { line, offset })!, pointOf(surface(), { line: toLine, offset: toOffset })!]
  act(() => selection().setBaseAndExtent(from[0], from[1], to[0], to[1]))
}

/** A change that a browser is about to make: true where the look cancelled it. */
function about(inputType: string, data: string | null = null, isComposing = false): boolean {
  const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data, isComposing })
  act(() => void surface().dispatchEvent(event))
  return event.defaultPrevented
}

/** A word that a spell check is about to lay over the words of a line from one offset to another, as a browser says it: the range and the word are the event's. */
function replaced(line: number, from: number, to: number, word: string): void {
  const [start, end] = [pointOf(surface(), { line, offset: from })!, pointOf(surface(), { line, offset: to })!]
  const named = { startContainer: start[0], startOffset: start[1], endContainer: end[0], endOffset: end[1] }
  const event = Object.assign(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertReplacementText' }), {
    dataTransfer: { getData: (kind: string) => (kind === 'text/plain' ? word : '') },
    getTargetRanges: () => [named],
  })
  act(() => void surface().dispatchEvent(event))
}

/** An event that carries what a clipboard or a drag holds: true where the look cancelled it. */
function carried(type: 'paste' | 'drop' | 'dragover' | 'cut', held: Record<string, string>): boolean {
  const data = { getData: (kind: string) => held[kind] ?? '', setData: (kind: string, text: string) => void (held[kind] = text), dropEffect: 'none' }
  const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clipboardData: data, dataTransfer: data, clientX: 0, clientY: 0 })
  act(() => void surface().dispatchEvent(event))
  return event.defaultPrevented
}

/** The input method ends; the look reads the page once the browser has written what it composed. */
async function composed(data = ''): Promise<void> {
  act(() => void surface().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data })))
  await act(() => new Promise<void>((done) => setTimeout(done, 0)))
}

const key = (init: KeyboardEventInit) => act(() => void surface().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })))
const button = (words: string) => [...document.querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!
/** Every element of the look by its tag, so that one made of a stranger's text would be seen. */
const tags = () => [...new Set([...surface().querySelectorAll('*')].map((el) => el.tagName))].sort()

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the look of a note that is typed into', () => {
  it('is a field of plain text that says its name', () => {
    shows(NOTE)
    expect(surface().getAttribute('role')).toBe('textbox')
    expect(surface().getAttribute('aria-multiline')).toBe('true')
    expect(surface().getAttribute('aria-label')).toBe('The note as it looks')
    expect(['plaintext-only', 'true']).toContain(surface().getAttribute('contenteditable'))
    expect(wordsRead(surface())).toEqual(['Count the tickets', 'open ones', 'closed ones', 'Then call Dana.'])
  })

  it('types a letter as a step: the change of the browser is cancelled and the Markdown holds the letter', () => {
    shows(NOTE)
    select(0, 5)
    expect(about('insertText', 's')).toBe(true)
    expect(markdown()).toBe(NOTE.replace('Count', 'Counts'))
    expect(standOf(surface(), selection().anchorNode!, selection().anchorOffset)).toEqual({ line: 0, offset: 6 })
    expect(about('insertText', HEBREW)).toBe(true)
    expect(markdown()).toBe(NOTE.replace('Count', `Counts${HEBREW}`))
  })

  it('lays the word of a spell check in place of the word it replaces, wherever in the word the caret stands', () => {
    shows(NOTE)
    select(0, 7)
    replaced(0, 6, 9, 'these')
    expect(markdown()).toBe(NOTE.replace('Count the', 'Count these'))
    select(1, 2)
    replaced(1, 0, 4, 'old')
    expect(markdown()).toBe(NOTE.replace('Count the', 'Count these').replace('open ones', 'old ones'))
  })

  it('lays the word of a spell check nowhere where it names no words of the look: no range, an empty one, one outside the look', () => {
    shows(NOTE)
    select(0, 5)
    about('insertReplacementText', 'Tally')
    replaced(0, 5, 5, 'Tally')
    const outside = { startContainer: document.body, startOffset: 0, endContainer: document.body, endOffset: 1 }
    const event = Object.assign(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertReplacementText', data: 'Tally' }), { getTargetRanges: () => [outside] })
    act(() => void surface().dispatchEvent(event))
    expect(event.defaultPrevented).toBe(true)
    expect(markdown()).toBe(NOTE)
    // Over words that are selected it is laid, as typing is.
    select(0, 0, 0, 5)
    about('insertReplacementText', 'Tally')
    expect(markdown()).toBe(NOTE.replace('Count', 'Tally'))
  })

  it('deletes back and forward, and joins a line to the one before it', () => {
    shows(NOTE)
    select(0, 5)
    expect(about('deleteContentBackward')).toBe(true)
    expect(about('deleteContentForward')).toBe(true)
    expect(markdown()).toBe(NOTE.replace('Count the', 'Counthe'))
    select(2, 0)
    about('deleteContentBackward')
    expect(markdown()).toBe(NOTE.replace('Count the', 'Counthe').replace('ones\n- closed', 'onesclosed'))
  })

  it('opens a line with no words at Enter, types into it, and closes it again at Backspace', () => {
    shows(NOTE)
    select(0, 17)
    expect(about('insertParagraph')).toBe(true)
    expect(markdown()).toBe(NOTE)
    const open = surface().querySelector('[data-note-looks-open]')!
    expect(open.tagName).toBe('P')
    expect(open.contains(selection().anchorNode)).toBe(true)
    about('insertParagraph')
    expect(said()).toEqual([EMPTY_ALREADY])
    about('deleteContentBackward')
    expect(surface().querySelector('[data-note-looks-open]')).toBeNull()
    expect(said()).toEqual([])
    about('insertParagraph')
    about('insertText', 'Twice')
    expect(markdown()).toBe(NOTE.replace('tickets', 'tickets\n\nTwice'))
    expect(surface().querySelector('[data-note-looks-open]')).toBeNull()
  })

  it('opens the next item of a list with its number, and the items after it keep theirs', () => {
    shows('1. one\n2. two\n3. three')
    select(0, 3)
    about('insertParagraph')
    const open = surface().querySelector('[data-note-looks-open]')!
    expect([open.tagName, open.parentElement!.tagName, open.parentElement!.getAttribute('start')]).toEqual(['LI', 'OL', '2'])
    expect(surface().style.getPropertyValue('--note-looks-counts')).toBe('2')
    about('insertText', 'more')
    expect(markdown()).toBe('1. one\n2. more\n3. two\n4. three')
  })

  it('types the first words of a note that has none', () => {
    shows('')
    act(() => selection().collapse(surface(), 0))
    about('insertText', 'First')
    expect(markdown()).toBe('First')
  })

  it('keeps a space that was typed at the end of a line until its word comes', () => {
    shows(NOTE)
    select(0, 17)
    about('insertText', ' ')
    expect(markdown()).toBe(NOTE)
    expect(wordsRead(surface())[0]).toBe('Count the tickets ')
    about('insertText', 'now')
    expect(markdown()).toBe(NOTE.replace('tickets', 'tickets now'))
  })

  it('puts Strong and Emphasis on the selected words by their chords and by their buttons, and keeps the words selected', () => {
    shows(NOTE)
    select(0, 0, 0, 5)
    key({ key: 'b', ctrlKey: true })
    expect(markdown()).toBe(NOTE.replace('Count', '**Count**'))
    expect(selection().toString()).toBe('Count')
    key({ key: 'i', metaKey: true })
    expect(markdown()).toBe(NOTE.replace('Count', '***Count***'))
    act(() => button('Strong').click())
    expect(markdown()).toBe(NOTE.replace('Count', '*Count*'))
    act(() => button('Emphasis').click())
    expect(markdown()).toBe(NOTE)
    select(0, 3)
    act(() => button('Strong').click())
    expect(said()).toEqual([NOTHING_SELECTED])
  })

  it('takes a step back and forward by the chords of Undo and Redo', () => {
    shows(NOTE)
    select(0, 5)
    about('insertText', 's')
    about('insertText', '!')
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE.replace('Count', 'Counts'))
    key({ key: 'z', metaKey: true })
    expect(markdown()).toBe(NOTE)
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE)
    key({ key: 'z', ctrlKey: true, shiftKey: true })
    expect(markdown()).toBe(NOTE.replace('Count', 'Counts'))
    key({ key: 'y', ctrlKey: true })
    expect(markdown()).toBe(NOTE.replace('Count', 'Counts!'))
  })
})

describe('where the caret stands after a step back', () => {
  /** Where the caret of the page stands among the lines of the look. */
  const stands = () => standOf(surface(), selection().focusNode!, selection().focusOffset)

  it('is where the change was, so that the next letter is laid there: after the first step and after a click elsewhere', () => {
    shows(NOTE)
    select(0, 5)
    about('insertText', 's')
    key({ key: 'z', ctrlKey: true })
    expect(stands()).toEqual({ line: 0, offset: 5 })
    about('insertText', 'ed')
    expect(markdown()).toBe(NOTE.replace('Count', 'Counted'))
    // The caret is set elsewhere by the pointer, and a letter is typed there and taken back.
    select(2, 6)
    about('insertText', '!')
    key({ key: 'z', ctrlKey: true })
    expect(stands()).toEqual({ line: 2, offset: 6 })
  })

  it('is the selection that a text was typed over', () => {
    shows(NOTE)
    select(0, 0, 0, 5)
    about('insertText', 'Close')
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE)
    expect(selection().toString()).toBe('Count')
  })
})

describe('what a stranger can put into the look', () => {
  it('reads a paste as its plain text alone: the paste is cancelled and no element comes of it', () => {
    shows(NOTE)
    const before = tags()
    select(0, 17)
    expect(carried('paste', { 'text/html': FRAGMENT, 'text/plain': ' today' })).toBe(true)
    expect(markdown()).toBe(NOTE.replace('tickets', 'tickets today'))
    expect(tags()).toEqual(before)
    expect(carried('paste', { 'text/html': FRAGMENT })).toBe(true)
    expect(markdown()).toBe(NOTE.replace('tickets', 'tickets today'))
    expect(tags()).toEqual(before)
  })

  it('lays of a longer paste what a note holds and says under the look that the rest was left out; the next key takes the sentence away', () => {
    shows(NOTE)
    select(0, 17)
    carried('paste', { 'text/plain': ` today\n${' \n'.repeat(6_000)}never read` })
    expect(markdown()).toBe(NOTE.replace('tickets', 'tickets today'))
    expect(said()).toEqual([TEXT_CUT])
    about('insertText', '!')
    expect(said()).toEqual([])
  })

  it('keeps the Markdown to the letter where a paste lays nothing, and says nothing was left out where nothing that is seen was', () => {
    // Spelled as the app would not spell it: two blanks before a line end, three blank lines, a list numbered from 5, an item set in.
    const odd = 'one  \r\ntwo\r\n\r\n\r\n5. five\r\n6. six\r\n\r\n  - inner'
    shows(odd)
    select(3, 5)
    carried('paste', { 'text/plain': '\n'.repeat(20_000) })
    expect(markdown()).toBe(odd)
    expect(said()).toEqual([])
    select(0, 3)
    about('insertParagraph')
    expect(markdown()).not.toBe(odd)
  })

  it('reads a drop as its plain text alone, and cancels the drag over it', () => {
    shows(NOTE)
    const before = tags()
    select(3, 15)
    expect(carried('dragover', {})).toBe(true)
    expect(carried('drop', { 'text/html': FRAGMENT, 'text/uri-list': 'https://pictures.example/a.png', 'text/plain': ' Soon.' })).toBe(true)
    expect(markdown()).toBe(`${NOTE} Soon.`)
    expect(tags()).toEqual(before)
  })

  it('lays the plain text of markup as the words that it is', () => {
    shows('')
    act(() => selection().collapse(surface(), 0))
    carried('paste', { 'text/plain': FRAGMENT })
    expect(surface().querySelector('img, b')).toBeNull()
    expect(surface().textContent).toBe(FRAGMENT)
  })

  it('cuts the selected words out as plain text', () => {
    shows(NOTE)
    select(0, 0, 0, 6)
    const held: Record<string, string> = {}
    expect(carried('cut', held)).toBe(true)
    expect(held).toEqual({ 'text/plain': 'Count ' })
    expect(markdown()).toBe(NOTE.replace('Count the', 'the'))
  })

  it.each(['insertFromPaste', 'insertFromDrop', 'insertFromYank', 'insertLink', 'insertHorizontalRule', 'insertOrderedList', 'formatUnderline', 'formatFontName', 'formatIndent', 'historyUndo', 'somethingNew'])(
    'cancels %s of the browser and changes nothing',
    (inputType) => {
      shows(NOTE)
      select(0, 0, 0, 5)
      expect(about(inputType, FRAGMENT)).toBe(true)
      expect(markdown()).toBe(NOTE)
    },
  )

  it('reads back what an input method wrote into a line, from the text of known elements alone, and draws the note anew', async () => {
    shows(NOTE)
    select(0, 5)
    const was = surface()
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    expect(about('insertCompositionText', HEBREW, true)).toBe(false)
    // The input method writes into the page itself; beside it stands an element that no step made.
    const [text] = pointOf(surface(), { line: 0, offset: 5 })!
    ;(text as Text).insertData(5, HEBREW)
    const stray = document.createElement('font')
    stray.append('not of the note')
    text.parentElement!.append(stray)
    await composed(HEBREW)
    expect(markdown()).toBe(NOTE.replace('Count', `Count${HEBREW}`))
    expect(surface()).not.toBe(was)
    expect(surface().querySelector('font')).toBeNull()
    expect(wordsRead(surface())[0]).toBe(`Count${HEBREW} the tickets`)
    expect(document.activeElement).toBe(surface())
  })

  it('reads back what an input method wrote into the line with no words yet', async () => {
    shows(NOTE)
    select(0, 17)
    about('insertParagraph')
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    surface().querySelector('[data-note-looks-open]')!.prepend(HEBREW)
    await composed(HEBREW)
    expect(markdown()).toBe(NOTE.replace('tickets', `tickets\n\n${HEBREW}`))
    expect(surface().querySelector('[data-note-looks-open]')).toBeNull()
    expect(standOf(surface(), selection().anchorNode!, selection().anchorOffset)).toEqual({ line: 1, offset: HEBREW.length })
  })

  it('draws the note as it was where an input method changed more than the words of one line', async () => {
    shows(NOTE)
    select(0, 5)
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    surface().querySelector('ul')!.remove()
    await composed()
    expect(markdown()).toBe(NOTE)
    expect(wordsRead(surface())).toEqual(['Count the tickets', 'open ones', 'closed ones', 'Then call Dana.'])
  })
})

describe('where the caret of the page stands among the lines', () => {
  it('counts the words of a line through its marked words, and goes back to the same point', () => {
    shows(NOTE)
    const strong = surface().querySelector('strong')!.firstChild!
    expect(standOf(surface(), strong, 2)).toEqual({ line: 3, offset: 12 })
    expect(pointOf(surface(), { line: 3, offset: 12 })).toEqual([strong, 2])
    expect(pointOf(surface(), { line: 9, offset: 0 })).toBeNull()
  })

  it('is the start of the first line at the start of the look, the end of the last at its end, and nowhere outside it', () => {
    shows(NOTE)
    expect(standOf(surface(), surface(), 0)).toEqual({ line: 0, offset: 0 })
    expect(standOf(surface(), surface(), surface().childNodes.length)).toEqual({ line: 3, offset: 15 })
    expect(standOf(surface(), document.body, 0)).toBeNull()
  })

  it('reads no word from an element that the renderer does not draw', () => {
    shows(NOTE)
    const stray = document.createElement('span')
    stray.append('hidden')
    surface().querySelector('li')!.append(stray)
    expect(wordsRead(surface())[1]).toBe('open ones')
  })
})
