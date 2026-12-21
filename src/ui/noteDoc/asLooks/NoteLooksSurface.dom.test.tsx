// @vitest-environment jsdom
import { act, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks } from '../../../model/explanationMarks'
import type { PicturesInHand } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { JPEG_ONE_PIXEL, PNG } from '../../../model/testing/pictures'
import { TOOLS } from '../../explain/words'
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
function Note({ began, pictures }: { began: string; pictures?: PicturesInHand }) {
  const [text, setText] = useState(began)
  const blocks = useMemo(() => (pictures ? blocksOfMarks(text, pictures, AS_NOTE).blocks : blocksOfNote(text)), [text, pictures])
  const steps = useRef(noSteps())
  return (
    <>
      <NoteLooksSurface text={text} blocks={blocks} pictures={pictures} onType={setText} label="The note as it looks" steps={steps} />
      <output>{text}</output>
    </>
  )
}

/** The Markdown as the note holds it now. */
const markdown = () => document.querySelector('output')!.textContent
const surface = () => document.querySelector<HTMLElement>('[data-testid="note-looks"]')!
const said = () => [...document.querySelectorAll('[role="status"]')].map((one) => one.textContent ?? '')
const shows = (began: string, pictures?: PicturesInHand) => act(() => root.render(<Note began={began} pictures={pictures} />))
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

describe('the buttons over the look', () => {
  it('are those of the Markdown field but Link, in its order', () => {
    shows(NOTE)
    const words = [...document.querySelectorAll('[aria-label="Marks"] button')].map((one) => one.textContent ?? '')
    const asked = TOOLS.filter((tool) => tool.id !== 'link').map((tool) => tool.label)
    expect(asked).toEqual(['Strong', 'Emphasis', 'Code', 'List', 'Heading'])
    expect(words).toHaveLength(asked.length)
    words.forEach((one, at) => expect(one.startsWith(asked[at]), `${one} at ${at}`).toBe(true))
  })

  it('make code of the selected words by Code, keep them selected, and take the code off at a second press', () => {
    shows(NOTE)
    select(0, 6, 0, 9)
    act(() => button('Code').click())
    expect(markdown()).toBe(NOTE.replace('the', '`the`'))
    expect(selection().toString()).toBe('the')
    expect(surface().querySelector('code')?.textContent).toBe('the')
    act(() => button('Code').click())
    expect(markdown()).toBe(NOTE)
    expect(selection().toString()).toBe('the')
  })

  it('say what to do first where Code is pressed with a caret alone, and change no letter', () => {
    shows(NOTE)
    select(0, 3)
    act(() => button('Code').click())
    expect(said()).toEqual([NOTHING_SELECTED])
    expect(markdown()).toBe(NOTE)
  })
})

describe('code and a link typed by hand in the look', () => {
  const GUIDE = 'https://notes.example/guide'
  /** Letters typed one by one, each as the change that a browser is about to make. */
  const types = (letters: string): void => {
    for (const letter of letters) about('insertText', letter)
  }
  const back = () => key({ key: 'z', ctrlKey: true })
  /** The words that the look draws as a link, and as code. */
  const links = () => [...surface().querySelectorAll('.explain__link')].map((one) => one.textContent)
  const codes = () => [...surface().querySelectorAll('code')].map((one) => one.textContent)
  /** What every look is held to: no address stands in the page, and the Markdown is what the reader reads back. */
  function heldToTheNote(drawn: string[]): void {
    expect(surface().querySelector('a, [href], [src]')).toBeNull()
    expect(tags()).toEqual(drawn)
    expect(marksOfBlocks(blocksOfNote(markdown()))).toBe(markdown())
  }

  it('draws code at the second backtick and the next letter outside it; a step back gives the letters of before', () => {
    shows('Run')
    select(0, 3)
    types(' `npm')
    expect(codes()).toEqual([])
    types('`')
    expect(markdown()).toBe('Run `npm`')
    expect(codes()).toEqual(['npm'])
    heldToTheNote(['CODE', 'DIV', 'P'])
    types('s')
    expect(markdown()).toBe('Run `npm`s')
    expect(codes()).toEqual(['npm'])
    back()
    back()
    expect(markdown()).toBe('Run `npm')
    expect(codes()).toEqual([])
  })

  it('draws a link, which is no element that can be pressed, at its closing bracket and the next letter outside it; a step back gives the letters of before', () => {
    shows('See')
    select(0, 3)
    types(` [the guide](${GUIDE}`)
    expect(links()).toEqual([])
    types(')')
    expect(markdown()).toBe(`See [the guide](${GUIDE})`)
    expect(links()).toEqual(['the guide'])
    heldToTheNote(['DIV', 'P', 'SPAN'])
    types('!')
    expect(markdown()).toBe(`See [the guide](${GUIDE})!`)
    expect(links()).toEqual(['the guide'])
    heldToTheNote(['DIV', 'P', 'SPAN'])
    back()
    back()
    expect(markdown()).toBe(`See [the guide](${GUIDE}`)
    expect(links()).toEqual([])
  })

  it('writes the address of a typed link as the reader spells it', () => {
    shows('')
    act(() => selection().collapse(surface(), 0))
    types('[Site](HTTPS://Notes.EXAMPLE)')
    expect(markdown()).toBe('[Site](https://notes.example/)')
    expect(links()).toEqual(['Site'])
  })

  it('draws a link of a pasted text only where the reader reads one, and leaves the caret outside it', () => {
    shows('See')
    select(0, 3)
    carried('paste', { 'text/plain': ` [a script](javascript:void0) or [the guide](${GUIDE})` })
    expect(links()).toEqual(['the guide'])
    heldToTheNote(['DIV', 'P', 'SPAN'])
    types('s')
    expect(markdown()).toBe(`See [a script](javascript:void0) or [the guide](${GUIDE})s`)
    expect(links()).toEqual(['the guide'])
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

describe('the places beside a picture in the look of a note', () => {
  const shown = (place: number) => `![shown](picture ${place})`
  const TWO = `One\n\n${shown(1)}\n\n${shown(2)}`
  const drawn = () => [...surface().querySelectorAll('img')].map((img) => img.getAttribute('src'))

  it('are the points before and after it in what holds it: the page says them as places of its line, and the caret is put there', () => {
    shows(TWO, [PNG, JPEG_ONE_PIXEL])
    const [first] = surface().querySelectorAll('img')
    const holds = first.parentElement!
    const at = [...holds.childNodes].indexOf(first)
    expect(wordsRead(surface())).toEqual(['One', null, null])
    expect(standOf(surface(), holds, at)).toEqual({ line: 1, offset: 0 })
    // Between two pictures the one point is after the first.
    expect(standOf(surface(), holds, at + 1)).toEqual({ line: 1, offset: 1 })
    expect(standOf(surface(), holds, at + 2)).toEqual({ line: 2, offset: 1 })
    expect(standOf(surface(), surface(), surface().childNodes.length)).toEqual({ line: 2, offset: 1 })
    expect(pointOf(surface(), { line: 1, offset: 0 })).toEqual([holds, at])
    expect(pointOf(surface(), { line: 2, offset: 1 })).toEqual([holds, at + 2])
    expect(first.isContentEditable).toBe(surface().isContentEditable)
    expect(first.hasAttribute('contenteditable')).toBe(false)
  })

  it('are beside a picture that says its number in the note where its line has no words for what it shows, also under a line with no words yet', () => {
    shows(`![](picture 1)\n\nOne\n\n![](picture 2)\n\n${shown(3)}`, [PNG, JPEG_ONE_PIXEL, PNG])
    const says = () => [...surface().querySelectorAll('img')].map((img) => img.getAttribute('alt'))
    expect(says()).toEqual(['Picture 1', 'Picture 2', 'shown'])
    select(1, 3)
    about('insertParagraph')
    expect(surface().querySelectorAll('.explain')).toHaveLength(3)
    expect(says()).toEqual(['Picture 1', 'Picture 2', 'shown'])
  })

  it('take typing: a letter after the last picture opens a line of words under it, one before the first a line above it', () => {
    shows(`${shown(1)}\n\nOne\n\n${shown(2)}`, [PNG, JPEG_ONE_PIXEL])
    select(2, 1)
    expect(about('insertText', 'x')).toBe(true)
    expect(markdown()).toBe(`${shown(1)}\n\nOne\n\n${shown(2)}\n\nx`)
    select(0, 0)
    about('insertText', 'y')
    expect(markdown()).toBe(`y\n\n${shown(1)}\n\nOne\n\n${shown(2)}\n\nx`)
    expect(said()).toEqual([])
  })

  it.each([
    ['after the last picture: a line under it', 1, (words: string) => `One\n\n${shown(1)}\n\n${words}`],
    ['before the picture: a line above it', 0, (words: string) => `One\n\n${words}\n\n${shown(1)}`],
  ])('take what an input method composed %s, as typed words are, and one step back takes them away', async (_where, offset, reads) => {
    shows(`One\n\n${shown(1)}`, [PNG])
    select(1, offset)
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    // The input method writes its letters into the page itself, beside the picture, where no line of words stands.
    surface().querySelector('img')!.after(HEBREW)
    await composed(HEBREW)
    expect(markdown()).toBe(reads(HEBREW))
    expect(wordsRead(surface())).toContain(HEBREW)
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(`One\n\n${shown(1)}`)
  })

  it('keep the words of two input methods that end in one turn beside a picture: each is typed there as a step of its own, the second where the first left the caret', async () => {
    const NOTE = `One\n\n${shown(1)}`
    const [FIRST, SECOND] = [HEBREW, 'next']
    const sends = (type: 'compositionstart' | 'compositionend', data = '') => act(() => void surface().dispatchEvent(new CompositionEvent(type, { bubbles: true, data })))
    shows(NOTE, [PNG])
    select(1, 1)
    sends('compositionstart')
    sends('compositionend', FIRST)
    sends('compositionstart')
    await composed(SECOND)
    expect(markdown()).toBe(`${NOTE}\n\n${FIRST}${SECOND}`)
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(`${NOTE}\n\n${FIRST}`)
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE)
  })

  it('keep the words of an input method that ends after one that ended with none, beside a picture', async () => {
    const NOTE = `One\n\n${shown(1)}`
    shows(NOTE, [PNG])
    select(1, 1)
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' })))
    await composed(HEBREW)
    expect(markdown()).toBe(`${NOTE}\n\n${HEBREW}`)
  })

  it.each([
    ['from the words above it to those under it', 0, 2],
    ['from the words under it back to those above it', 2, 0],
  ])('lay the words that an input method ends with over a selection that holds a picture, %s, as a typed letter is laid there: one step back brings the words and the picture back', async (_which, line, toLine) => {
    const NOTE = `One\n\n${shown(1)}\n\nTwo`
    shows(NOTE, [PNG])
    select(line, 1, toLine, 1)
    about('insertText', HEBREW)
    const typed = markdown()
    expect([typed.includes(HEBREW), typed.includes('picture')]).toEqual([true, false])
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE)

    select(line, 1, toLine, 1)
    act(() => void surface().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))
    await composed(HEBREW)
    expect(markdown()).toBe(typed)
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE)
  })

  it.each([
    ['Backspace before the second', 2, 0, 'deleteContentBackward'],
    ['the chord that takes a word back, before the second', 2, 0, 'deleteWordBackward'],
    ['Delete after the first', 1, 1, 'deleteContentForward'],
  ])('with a line with no words yet between two pictures, %s closes that line and takes no picture', (_key, line, side, inputType) => {
    const BOTH = `One\n\n${shown(1)}\n\n${shown(2)}`
    const open = () => surface().querySelector('[data-note-looks-open]')
    shows(`One\n\n${shown(1)}\n\nc\n\n${shown(2)}`, [PNG, JPEG_ONE_PIXEL])
    select(2, 1)
    about('deleteContentBackward')
    expect([markdown(), open() !== null]).toEqual([BOTH, true])
    select(line, side)
    about(inputType)
    expect([markdown(), open()]).toEqual([BOTH, null])
  })

  it.each([
    ['Backspace at the start of its words', 0, 'deleteContentBackward'],
    ['Delete after its first letters', 3, 'deleteContentForward'],
    ['the chord that takes a word back, after its first letters', 3, 'deleteWordBackward'],
  ])('with the caret among the words of the plate of a picture that is gone, %s takes that plate and no picture beside it', (_key, offset, inputType) => {
    shows(`${shown(1)}\n\n![was a chart](picture 2)\n\n${shown(3)}`, [PNG, undefined, JPEG_ONE_PIXEL])
    const words = surface().querySelector('.explain__missing strong')!.firstChild!
    act(() => selection().collapse(words, offset))
    about(inputType)
    expect(markdown()).toBe(`${shown(1)}\n\n${shown(3)}`)
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(`${shown(1)}\n\n![was a chart](picture 2)\n\n${shown(3)}`)
  })

  it('take the picture away by Backspace right after it and by Delete right before it, each as one step that is taken back whole', () => {
    shows(TWO, [PNG, JPEG_ONE_PIXEL])
    select(2, 1)
    about('deleteContentBackward')
    expect(markdown()).toBe(`One\n\n${shown(1)}`)
    expect(drawn()).toEqual([PNG])
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(TWO)
    expect(drawn()).toEqual([PNG, JPEG_ONE_PIXEL])
    select(1, 0)
    about('deleteContentForward')
    expect(markdown()).toBe(`One\n\n${shown(2)}`)
    expect(drawn()).toEqual([JPEG_ONE_PIXEL])
    key({ key: 'z', metaKey: true })
    expect(markdown()).toBe(TWO)
    expect(said()).toEqual([])
  })

  it('are where Backspace in the line under a picture puts the caret first: the picture goes only by the second press', () => {
    shows(`${shown(1)}\n\nOne`, [PNG])
    select(1, 0)
    about('deleteContentBackward')
    expect(drawn()).toEqual([PNG])
    expect(standOf(surface(), selection().focusNode!, selection().focusOffset)).toEqual({ line: 0, offset: 1 })
    about('deleteContentBackward')
    expect(markdown()).toBe('One')
    expect(drawn()).toEqual([])
  })

  it('are where Home and End put the caret from the other side of the picture, and on a Mac the arrows with the command key', () => {
    shows(`One\n\n${shown(1)}`, [PNG])
    const stands = () => standOf(surface(), selection().focusNode!, selection().focusOffset)
    select(1, 1)
    key({ key: 'Home' })
    expect(stands()).toEqual({ line: 1, offset: 0 })
    key({ key: 'End' })
    expect(stands()).toEqual({ line: 1, offset: 1 })
    key({ key: 'ArrowLeft', metaKey: true })
    expect(stands()).toEqual({ line: 1, offset: 0 })
    key({ key: 'ArrowRight', metaKey: true })
    expect(stands()).toEqual({ line: 1, offset: 1 })
    // With Shift the selection is the browser's to stretch, and in words the line is the page's own.
    const stretched = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Home', shiftKey: true })
    act(() => void surface().dispatchEvent(stretched))
    select(0, 2)
    const inWords = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Home' })
    act(() => void surface().dispatchEvent(inWords))
    expect([stretched.defaultPrevented, inWords.defaultPrevented]).toEqual([false, false])
  })

  it('are the ends of a selection: the pictures between them go with the words in one step', () => {
    shows(`One\n\n${shown(1)}\n\n${shown(2)}\n\nTwo`, [PNG, JPEG_ONE_PIXEL])
    select(0, 1, 3, 2)
    about('deleteContentBackward')
    expect(markdown()).toBe('Oo')
    key({ key: 'z', ctrlKey: true })
    expect(drawn()).toEqual([PNG, JPEG_ONE_PIXEL])
    select(1, 0, 2, 1)
    about('insertText', 'Both gone')
    expect(markdown()).toBe('One\n\nBoth gone\n\nTwo')
  })
})

describe('lists and headings made in the look', () => {
  it('begins a list at the blank after a dash at the start of a line: one step, taken back and done again by the chords', () => {
    shows('Shopping')
    select(0, 8)
    about('insertParagraph')
    about('insertText', '-')
    expect(markdown()).toBe('Shopping\n\n-')
    expect(about('insertText', ' ')).toBe(true)
    expect(markdown()).toBe('Shopping')
    expect(surface().querySelector('ul > li[data-note-looks-open]')).not.toBeNull()
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe('Shopping\n\n-')
    expect(surface().querySelector('ul')).toBeNull()
    key({ key: 'z', ctrlKey: true, shiftKey: true })
    expect(surface().querySelector('ul > li[data-note-looks-open]')).not.toBeNull()
    about('insertText', 'Oats')
    about('insertParagraph')
    about('insertText', 'Pears')
    expect(markdown()).toBe('Shopping\n\n- Oats\n- Pears')
    about('insertParagraph')
    about('insertParagraph')
    about('insertText', 'Done')
    expect(markdown()).toBe('Shopping\n\n- Oats\n- Pears\n\nDone')
  })

  it('opens a heading in its size at the blank after its hashes', () => {
    shows('')
    act(() => selection().collapse(surface(), 0))
    about('insertText', '#')
    about('insertText', '#')
    about('insertText', ' ')
    expect(markdown()).toBe('')
    expect(surface().querySelector('p[data-note-looks-open]')?.className).toBe('explain__heading explain__heading--2')
    about('insertText', 'Plan')
    expect(markdown()).toBe('## Plan')
    expect(surface().querySelector('p')?.className).toBe('explain__heading explain__heading--2')
  })

  it('has the buttons of a list and of a heading, which turn the line of the caret and turn it back', () => {
    shows(NOTE)
    select(3, 4)
    act(() => button('List').click())
    expect(markdown()).toBe('Count the tickets\n\n- open ones\n- closed ones\n- Then call **Dana**.')
    expect(standOf(surface(), selection().anchorNode!, selection().anchorOffset)).toEqual({ line: 3, offset: 4 })
    act(() => button('List').click())
    expect(markdown()).toBe(NOTE)
    act(() => button('Heading').click())
    expect(markdown()).toBe('Count the tickets\n\n- open ones\n- closed ones\n\n# Then call **Dana**.')
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe(NOTE)
  })

  it('makes a list of the lines that are selected and keeps them selected', () => {
    shows('Oats\n\nPears\n\nPlums')
    select(0, 1, 1, 2)
    act(() => button('List').click())
    expect(markdown()).toBe('- Oats\n- Pears\n\nPlums')
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection()
    expect([standOf(surface(), anchorNode!, anchorOffset), standOf(surface(), focusNode!, focusOffset)]).toEqual([
      { line: 0, offset: 1 },
      { line: 1, offset: 2 },
    ])
  })

  it('keeps the pictures of a note where a line under one becomes an item', () => {
    shows('![a dot](picture 1)\n\n-', [PNG])
    select(1, 1)
    about('insertText', ' ')
    about('insertText', 'Oats')
    expect(markdown()).toBe('![a dot](picture 1)\n\n- Oats')
    expect(surface().querySelector('img')?.getAttribute('src')).toBe(PNG)
  })
})
