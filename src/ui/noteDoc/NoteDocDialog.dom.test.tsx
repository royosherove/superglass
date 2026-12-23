// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { styleCommands } from '../../commands/defs/style'
import { installHotkeys, registerCommands } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { blocksOfMarks } from '../../model/explanationMarks'
import { PNG } from '../../model/testing/pictures'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ADD_PICTURE, LINK_HELP, LOOK_EMPTY, TOOLS } from '../explain/words'
import { ariaKeyShortcut } from '../kit'
import { FACE, HEBREW } from './asLooks/noteDocStepsTexts'
import { CUT, NO_ROOM } from './noteDocBound'
import { NOTE_DOC } from './noteDocCommands'
import { NoteDocDialog } from './NoteDocDialog'
import { linksGoTo, LOOK, LOOKS_FIELD, MODE, MODES, NOT_AS_IT_LOOKS, TITLE } from './noteDocWords'

/*
 * The dialog of a sticky note in a DOM without layout: what it opens with, what the look shows after a key, what
 * every way out writes, and what a text of a stranger can and cannot put on the page. How it looks is seen in
 * the running app.
 */

// The one reader, itself, with every text it is handed counted.
vi.mock('../../model/explanationMarks', async (original) => {
  const real = await original<typeof import('../../model/explanationMarks')>()
  return { ...real, blocksOfMarks: vi.fn(real.blocksOfMarks) }
})

const BEGAN = 'Ask the night shift'

function drawing(): ArchDocument {
  const doc = createDocument()
  doc.nodes.note = createNode({ layerId: doc.layers[0].id, id: 'note', kind: 'note', label: BEGAN })
  return doc
}

let root: Root
let host: HTMLElement
const label = () => useDoc.getState().doc.nodes.note.label
/** The word by which the note says that it reads as Markdown; undefined on a plain note. */
const word = () => useDoc.getState().doc.nodes.note.labelAs
const steps = () => useDoc.getState().past.length
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const field = () => dialog()!.querySelector('textarea')!
const look = () => dialog()!.querySelector<HTMLElement>('[data-testid="note-doc-look"]')!
const said = () => [...dialog()!.querySelectorAll('p')].map((one) => one.textContent ?? '')
/** What the dialog says under its field about the look. */
const sentences = () => [...dialog()!.querySelectorAll('[role="status"]')].map((one) => one.textContent ?? '')
const button = (words: string) => [...dialog()!.querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!
const key = (target: EventTarget, init: KeyboardEventInit) => act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })))
/** The body has come: its chunk is asked for by `import()`. */
const bodyHere = () =>
  act(async () => {
    await import('./NoteDocBody')
    await Promise.resolve()
  })
/** Types into the field as a person does: the browser's own setter, then the event React listens for. */
function type(value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setter.call(field(), value)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function open(): Promise<void> {
  act(() => {
    useUI.getState().select({ nodeIds: ['note'] })
    useUI.getState().openDialog(NOTE_DOC)
  })
  await bodyHere()
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useDoc.getState().setDocument(drawing())
  useUI.setState({ dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  vi.mocked(blocksOfMarks).mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<NoteDocDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('before the body of the dialog has come', () => {
  // FIRST in this file: nothing has asked for the body yet, so this opening shows what stands in for it.
  it('keeps what is typed meanwhile: it stands in the field after the words of the note', async () => {
    act(() => {
      useUI.getState().select({ nodeIds: ['note'] })
      useUI.getState().openDialog(NOTE_DOC)
    })
    expect(dialog()).toBeNull()
    for (const typed of ['!', '!']) key(window, { key: typed })
    await bodyHere()
    expect(field().value).toBe(`${BEGAN}!!`)
    expect(document.activeElement).toBe(field())
  })
})

describe('the dialog of a sticky note', () => {
  it('opens with the words of the note in the field, the keyboard in it, and the look beside it', async () => {
    await open()
    expect(dialog()!.textContent).toContain(TITLE)
    expect(field().value).toBe(BEGAN)
    expect(document.activeElement).toBe(field())
    expect(said()).toContain(LOOK)
    expect(look().textContent).toBe(BEGAN)
  })

  it('draws the look again after every key: a heading, a list, strong words', async () => {
    await open()
    type('# Before the shift\n\n- count the **open** tickets\n- ask who is on call')
    expect(look().querySelector('.explain__heading')!.textContent).toBe('Before the shift')
    expect([...look().querySelectorAll('li')].map((item) => item.textContent)).toEqual(['count the open tickets', 'ask who is on call'])
    expect(look().querySelector('strong')!.textContent).toBe('open')
    type('')
    expect(look().textContent).toBe(LOOK_EMPTY)
  })

  it('at Done keeps the text in the note as one step of Undo, cleaned as a label is', async () => {
    await open()
    const before = steps()
    type('# Rota  \n\n- Mon: Ada\n\n')
    act(() => button('Done').click())
    expect(dialog()).toBeNull()
    expect([label(), steps() - before]).toEqual(['# Rota\n\n- Mon: Ada', 1])
    act(() => useDoc.getState().undo())
    expect(label()).toBe(BEGAN)
  })

  it.each([
    ['Mod+Enter in the field', () => key(field(), { key: 'Enter', ctrlKey: true })],
    ['Esc', () => key(field(), { key: 'Escape' })],
    ['the close button', () => act(() => dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click())],
  ])('keeps what was typed by %s too, as the field on the stage does', async (_, leave) => {
    await open()
    const before = steps()
    type('*Later*: ask again')
    leave()
    expect(dialog()).toBeNull()
    expect([label(), steps() - before]).toEqual(['*Later*: ask again', 1])
  })

  it.each([
    ['Done', () => act(() => button('Done').click())],
    ['Mod+Enter', () => key(field(), { key: 'Enter', ctrlKey: true })],
    ['Esc', () => key(field(), { key: 'Escape' })],
  ])('by %s the note reads as Markdown from then on where the kept text holds a mark, in the one step that keeps the text', async (_, leave) => {
    await open()
    const before = steps()
    type('# Rota\n\n- Mon: Ada')
    leave()
    expect([label(), word(), steps() - before]).toEqual(['# Rota\n\n- Mon: Ada', 'markdown', 1])
    act(() => useDoc.getState().undo())
    expect([label(), word()]).toEqual([BEGAN, undefined])
    act(() => useDoc.getState().redo())
    expect([label(), word()]).toEqual(['# Rota\n\n- Mon: Ada', 'markdown'])
  })

  it('at Done the note is plain again where the kept text holds no mark, in the one step that keeps the text', async () => {
    act(() => useDoc.getState().updateNode('note', { label: '# Rota', labelAs: 'markdown' }))
    await open()
    const before = steps()
    type('Rota')
    act(() => button('Done').click())
    expect([label(), 'labelAs' in useDoc.getState().doc.nodes.note, steps() - before]).toEqual(['Rota', false, 1])
    act(() => useDoc.getState().undo())
    expect([label(), word()]).toEqual(['# Rota', 'markdown'])
  })

  it('at Done with nothing typed a plain note whose text holds a mark reads as Markdown: one step of Undo', async () => {
    act(() => useDoc.getState().updateNode('note', { label: '- milk' }))
    await open()
    const before = steps()
    act(() => button('Done').click())
    expect([label(), word(), steps() - before]).toEqual(['- milk', 'markdown', 1])
    act(() => useDoc.getState().undo())
    expect([label(), word()]).toEqual(['- milk', undefined])
  })

  it.each([
    ['Esc', () => key(field(), { key: 'Escape' })],
    ['the close button', () => act(() => dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click())],
  ])('by %s with nothing typed the same note stays plain: nothing is written', async (_, leave) => {
    act(() => useDoc.getState().updateNode('note', { label: '- milk' }))
    await open()
    const [before, drawing] = [steps(), useDoc.getState().doc]
    leave()
    expect(dialog()).toBeNull()
    expect([useDoc.getState().doc === drawing, steps() - before]).toEqual([true, 0])
  })

  it('at Done with nothing typed writes nothing where the word already says what the text holds', async () => {
    await open()
    const [before, drawing] = [steps(), useDoc.getState().doc]
    act(() => button('Done').click())
    expect([useDoc.getState().doc === drawing, steps() - before]).toEqual([true, 0])
  })

  it('writes nothing where nothing was typed: no step of Undo, and what another wrote meanwhile stays', async () => {
    await open()
    const before = steps()
    act(() => useDoc.getState().updateNode('note', { label: 'Written by another window' }))
    act(() => button('Done').click())
    expect([label(), steps() - before]).toEqual(['Written by another window', 1])
  })

  it('at Done with nothing typed leaves a picture that another laid meanwhile, with its line and the word', async () => {
    await open()
    const pictured = { label: `${BEGAN}\n\n![the gate](picture 1)`, labelAs: 'markdown', pictures: [PNG] } as const
    act(() => useDoc.getState().updateNode('note', { ...pictured, pictures: [...pictured.pictures] }))
    const [before, drawing] = [steps(), useDoc.getState().doc]
    act(() => button('Done').click())
    expect([useDoc.getState().doc === drawing, steps() - before, useDoc.getState().doc.nodes.note]).toEqual([true, 0, expect.objectContaining(pictured)])
  })

  it('holds as many characters as a label and says so when more came: the reader is never handed more', async () => {
    await open()
    expect(said()).not.toContain(CUT)
    // A heading past the bound: were it read, the look would show it.
    type(`${'n'.repeat(LIMITS.label)}\n\n# Past the bound`)
    expect(field().value).toHaveLength(LIMITS.label)
    expect(said()).toContain(CUT)
    expect(look().querySelector('.explain__heading')).toBeNull()
    // More into a field that is full already: the field stays as it is, and still says so.
    type(`${field().value}\n\n# Past the bound again`)
    expect(field().value).toHaveLength(LIMITS.label)
    expect(said()).toContain(CUT)
    const handed = vi.mocked(blocksOfMarks).mock.calls.map(([text]) => text.length)
    expect(handed.length).toBeGreaterThan(1)
    expect(Math.max(...handed)).toBe(LIMITS.label)
    act(() => button('Done').click())
    expect(label()).toHaveLength(LIMITS.label)
  })

  it('draws a link as a link that cannot be pressed and says where it goes: no `a` is in the look', async () => {
    await open()
    type('Read [the plan](https://plans.example/q3) and [the rota](https://rota.example/week).')
    expect(look().querySelector('a')).toBeNull()
    expect([...look().querySelectorAll('.explain__link')].map((link) => link.textContent)).toEqual(['the plan', 'the rota'])
    expect(said()).toContain(linksGoTo(['plans.example', 'rota.example']))
  })

  it('fetches nothing: a picture by its address is words, and the dialog says so in the sentence of a note', async () => {
    await open()
    type('![the board](https://pictures.example/board.png)')
    expect(look().querySelector('img')).toBeNull()
    expect(said()).toContain('A picture by its address is shown as a link: nothing is loaded from elsewhere when a note shows.')
  })

  it('shows a note of 6,000 characters whole: every one of its sixty paragraphs, and nothing is said under the field', async () => {
    await open()
    const paragraphs = Array.from({ length: 60 }, (_, i) => `Paragraph ${String(i + 1).padStart(2, '0')} ${'of the night desk '.repeat(5)}`.trim())
    const text = `# The handover\n\n${paragraphs.join('\n\n')}`
    expect(text.length).toBeGreaterThan(6000)
    type(text)
    const drawn = [...look().querySelectorAll('.explain p')].map((one) => one.textContent)
    expect(drawn).toEqual(['The handover', ...paragraphs])
    expect(dialog()!.querySelectorAll('[role="status"]')).toHaveLength(0)
  })

  it('says what the look leaves out as the reader says it of a note: 201 blocks', async () => {
    await open()
    type(Array.from({ length: 201 }, (_, i) => `Line ${i + 1}`).join('\n\n'))
    expect(look().querySelectorAll('.explain p')).toHaveLength(200)
    expect(sentences()).toEqual(['A note has 200 blocks at most: the rest was left out.'])
  })

  it('prints three of the reader\'s sentences at the most, and how many more there are', async () => {
    await open()
    type(Array.from({ length: 5 }, (_, i) => `![a plan](picture ${i + 1})`).join('\n'))
    expect(sentences()).toEqual([
      'There is no picture 1: that line is kept as words.',
      'There is no picture 2: that line is kept as words.',
      'There is no picture 3: that line is kept as words.',
      'And 2 more.',
    ])
    type('Plain words')
    expect(sentences()).toEqual([])
  })

  it('makes no element of what a stranger wrote: markup in the text is shown as its letters', async () => {
    await open()
    // An element with a script in an attribute, and a script element, each made from its code points.
    const [lt, gt] = [String.fromCodePoint(60), String.fromCodePoint(62)]
    const hostile = `${lt}img src=x onerror=alert(1)${gt} ${lt}script${gt}alert(2)${lt}/script${gt}`
    type(hostile)
    expect(look().textContent).toBe(hostile)
    expect(look().querySelectorAll('img, script, a, iframe')).toHaveLength(0)
    act(() => button('Done').click())
    expect(label()).toBe(hostile)
  })
})

describe('the six buttons over the field of a sticky note', () => {
  const tools = () => [...dialog()!.querySelectorAll<HTMLButtonElement>('[role="toolbar"][aria-label="Marks"] button')]
  const selectedWords = () => field().value.slice(field().selectionStart, field().selectionEnd)
  /** A text in the field with some of its words selected, as a person selects them. */
  async function selectedIn(text: string, chosen: string): Promise<void> {
    await open()
    type(text)
    const at = text.indexOf(chosen)
    field().setSelectionRange(at, at + chosen.length)
  }

  it('are the six of an explanation, in its order, each with its chord, and after them the one button that adds a picture', async () => {
    await open()
    expect(tools().map((tool) => tool.textContent).slice(TOOLS.length)).toEqual([ADD_PICTURE])
    TOOLS.forEach((tool, i) => {
      expect(tools()[i].textContent).toMatch(new RegExp(`^${tool.label}`))
      expect(tools()[i].getAttribute('aria-keyshortcuts')).toBe(tool.chord ? ariaKeyShortcut(tool.chord) : null)
    })
  })

  it('wraps what is selected in the marks of the button and leaves the words selected: the look shows them strong', async () => {
    await selectedIn('one two three', 'two')
    act(() => button('Strong').click())
    expect(field().value).toBe('one **two** three')
    expect(document.activeElement).toBe(field())
    expect(selectedWords()).toBe('two')
    expect(look().querySelector('strong')!.textContent).toBe('two')
  })

  it('with nothing selected lays the marks round words to type over, selected between them', async () => {
    await selectedIn('one ', '')
    field().setSelectionRange(4, 4)
    act(() => button('Code').click())
    expect(field().value).toBe('one `code`')
    expect(selectedWords()).toBe('code')
  })

  it('makes each selected line an item of a list, and a heading begins on a line of its own', async () => {
    await selectedIn('milk\nbread', 'milk\nbread')
    act(() => button('List').click())
    expect(field().value).toBe('- milk\n- bread')
    expect([...look().querySelectorAll('li')].map((item) => item.textContent)).toEqual(['milk', 'bread'])
    type('one two')
    field().setSelectionRange(4, 7)
    act(() => button('Heading').click())
    expect(field().value).toBe('one \n# two')
  })

  it.each([
    ['Ctrl+B', { key: 'b', ctrlKey: true }, 'one **two** three'],
    ['Cmd+I', { key: 'i', metaKey: true }, 'one *two* three'],
  ])('%s in the field presses its button', async (_chord, init, kept) => {
    await selectedIn('one two three', 'two')
    key(field(), init)
    expect(field().value).toBe(kept)
    expect(selectedWords()).toBe('two')
  })

  it('lays a press as the keyboard would, so that the undo of the field takes it back', async () => {
    // What a browser does for this command: the words in the place of the selection, and the event of a key.
    const typedByTheBrowser = vi.fn((_command: string, _ui: boolean, words: string) => {
      const el = document.activeElement as HTMLTextAreaElement
      el.setRangeText(words, el.selectionStart, el.selectionEnd, 'end')
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })
    Object.assign(document, { execCommand: typedByTheBrowser })
    try {
      await selectedIn('one two three', 'two')
      act(() => button('Emphasis').click())
      expect(typedByTheBrowser.mock.calls).toEqual([['insertText', false, '*two*']])
      expect(field().value).toBe('one *two* three')
      expect(selectedWords()).toBe('two')
    } finally {
      Reflect.deleteProperty(document, 'execCommand')
    }
  })

  it('refuses a press that would go past what a label holds: nothing is laid, the dialog says so, and the keyboard is in the field', async () => {
    const full = `${'n'.repeat(LIMITS.label - 7)} two`
    await selectedIn(full, 'two')
    act(() => button('Strong').click())
    expect(field().value).toBe(full)
    expect(sentences()).toEqual([NO_ROOM])
    expect(document.activeElement).toBe(field())
    expect(selectedWords()).toBe('two')
    // One character fewer, and the same press has its room: the sentence goes with the next change of the field.
    const fits = full.slice(1)
    type(fits)
    expect(sentences()).toEqual([])
    field().setSelectionRange(fits.length - 3, fits.length)
    act(() => button('Strong').click())
    expect(field().value).toHaveLength(LIMITS.label)
    expect(field().value.endsWith(' **two**')).toBe(true)
    expect(sentences()).toEqual([])
  })

  it('goes by Tab from the words of a link to its address, and says so while a link waits for one', async () => {
    await selectedIn('read the rota', '')
    expect(said()).not.toContain(LINK_HELP)
    field().setSelectionRange(13, 13)
    act(() => button('Link').click())
    expect(field().value).toBe('read the rota[words of the link](https://)')
    expect(said()).toContain(LINK_HELP)
    key(field(), { key: 'Tab' })
    expect(selectedWords()).toBe('https://')
  })

  describe('with the keys of the app listening', () => {
    let uninstall: () => void
    const bold = () => useDoc.getState().doc.nodes.note.style.bold === true
    beforeEach(() => {
      registerCommands(styleCommands())
      uninstall = installHotkeys(window)
    })
    afterEach(() => uninstall())

    it('never makes the note itself bold: Mod+B is the field’s, and beside the field it does nothing', async () => {
      await selectedIn('one two three', 'two')
      key(field(), { key: 'b', ctrlKey: true })
      expect(field().value).toBe('one **two** three')
      key(button('Done'), { key: 'b', ctrlKey: true })
      expect(bold()).toBe(false)
      // The same key with no dialog open is the shape's own: the note is selected still.
      act(() => button('Done').click())
      key(document.body, { key: 'b', ctrlKey: true })
      expect(bold()).toBe(true)
    })
  })
})

describe('the switch of two at the head of the dialog', () => {
  const modes = () => dialog()!.querySelector<HTMLElement>(`[aria-label="${MODE}"]`)!
  const choose = (words: string) => act(() => [...modes().querySelectorAll('button')].find((one) => one.textContent === words)!.click())
  const typedInto = () => dialog()!.querySelector<HTMLElement>('[data-testid="note-looks"]')
  /** A change that a browser is about to make in the look that is typed into. */
  const about = (inputType: string, data: string | null = null) =>
    act(() => void typedInto()!.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data })))
  /** Spelled as the app would not spell it: a star for a dot, three blank lines, a long line, Hebrew and a face. */
  const ODD = `* ${HEBREW} first\n* second ${FACE}\n\n\n\n${'A long line of words. '.repeat(40).trim()}`

  it('says its two ways in the words of the page, and opens with the note as Markdown', async () => {
    await open()
    expect([...modes().querySelectorAll('button')].map((one) => one.textContent)).toEqual(['As it looks', 'Markdown'])
    expect(MODES.map((one) => one.label)).toEqual(['As it looks', 'Markdown'])
    expect(document.activeElement).toBe(field())
    expect(typedInto()).toBeNull()
  })

  it('shows the look alone to be typed into, and changes no letter of the Markdown by itself', async () => {
    await open()
    type(ODD)
    choose('As it looks')
    expect(dialog()!.querySelector('textarea')).toBeNull()
    expect(typedInto()!.getAttribute('aria-label')).toBe(LOOKS_FIELD)
    expect([...typedInto()!.querySelectorAll('li')].map((item) => item.textContent)).toEqual([`${HEBREW} first`, `second ${FACE}`])
    choose('Markdown')
    expect(field().value).toBe(ODD)
    expect(typedInto()).toBeNull()
  })

  it('writes a letter typed into the look into the one Markdown, which Done keeps in the note as one step of Undo', async () => {
    await open()
    const before = steps()
    choose('As it looks')
    const words = typedInto()!.querySelector('p')!.firstChild!
    act(() => window.getSelection()!.collapse(words, BEGAN.length))
    about('insertText', '!')
    about('insertParagraph')
    about('insertText', `${HEBREW} ${FACE}`)
    choose('Markdown')
    expect(field().value).toBe(`${BEGAN}!\n\n${HEBREW} ${FACE}`)
    choose('As it looks')
    act(() => button('Done').click())
    expect([label(), steps() - before]).toEqual([`${BEGAN}!\n\n${HEBREW} ${FACE}`, 1])
  })

  /** The look chosen and a mark typed at the end of the words of the note. */
  const markTyped = (): void => {
    choose('As it looks')
    act(() => window.getSelection()!.collapse(typedInto()!.querySelector('p')!.firstChild!, BEGAN.length))
    about('insertText', '!')
  }

  it('keeps the steps of the look while the way is switched there and back: a step back still takes the letter away', async () => {
    await open()
    markTyped()
    choose('Markdown')
    choose('As it looks')
    key(typedInto()!, { key: 'z', ctrlKey: true })
    choose('Markdown')
    expect(field().value).toBe(BEGAN)
    choose('As it looks')
    key(typedInto()!, { key: 'z', ctrlKey: true, shiftKey: true })
    choose('Markdown')
    expect(field().value).toBe(`${BEGAN}!`)
  })

  it('lets the steps of the look go where the Markdown is typed into meanwhile: a step back in the look changes nothing then', async () => {
    await open()
    markTyped()
    choose('Markdown')
    type(`${BEGAN}! And more`)
    choose('As it looks')
    key(typedInto()!, { key: 'z', ctrlKey: true })
    choose('Markdown')
    expect(field().value).toBe(`${BEGAN}! And more`)
  })

  it('does not type into a look that does not show the whole note, and says so', async () => {
    await open()
    const long = Array.from({ length: 201 }, (_, i) => `Line ${i + 1}`).join('\n\n')
    type(long)
    choose('As it looks')
    expect(typedInto()).toBeNull()
    expect(sentences()).toEqual([NOT_AS_IT_LOOKS])
    expect(look().querySelectorAll('p').length).toBe(200)
    choose('Markdown')
    expect(field().value).toBe(long)
  })

  /** A made-up tally of crates between two fences, under a line of words. */
  const FENCE = '`'.repeat(3)
  const WITH_CODE = `Counted at noon\n\n${FENCE}\nplums  **4**\n  figs 3\n${FENCE}`

  it('shows a block of code in the look beside the field to the letter, as one element with no mark read in it', async () => {
    await open()
    type(WITH_CODE)
    expect([...look().querySelectorAll('pre')].map((one) => one.textContent)).toEqual(['plums  **4**\n  figs 3'])
    expect(look().querySelectorAll('strong')).toHaveLength(0)
    expect(sentences()).toEqual([])
  })

  it('types into the look of a note that holds a block of code, says no sentence, and the switch alone keeps the Markdown to the letter', async () => {
    await open()
    type(WITH_CODE)
    choose('As it looks')
    expect(typedInto()!.querySelector('pre')!.textContent).toBe('plums  **4**\n  figs 3')
    expect(sentences()).toEqual([])
    choose('Markdown')
    expect(field().value).toBe(WITH_CODE)
    // A fence of tildes stays one of tildes while no key is pressed in the look.
    const tildes = WITH_CODE.replaceAll(FENCE, '~~~~')
    type(tildes)
    choose('As it looks')
    expect(typedInto()).not.toBeNull()
    choose('Markdown')
    expect(field().value).toBe(tildes)
  })

  it('opens a note that holds a block of code the way that was pressed last', async () => {
    await open()
    choose('As it looks')
    act(() => button('Done').click())
    act(() => useDoc.getState().updateNode('note', { label: WITH_CODE, labelAs: 'markdown' }))
    await open()
    expect(typedInto()!.querySelector('pre')!.textContent).toBe('plums  **4**\n  figs 3')
    expect(sentences()).toEqual([])
  })

  it.each([
    ['whose opening fence carries a word, which the look would write the note without', WITH_CODE.replace(FENCE, `${FENCE}tally`)],
    ['with a letter that is not seen in its block of code', WITH_CODE.replace('figs', `figs${String.fromCharCode(8238)}`)],
  ])('does not type into the look of a note %s, and says the sentence that stands', async (_name, text) => {
    await open()
    type(text)
    choose('As it looks')
    expect(typedInto()).toBeNull()
    expect(sentences()).toEqual([NOT_AS_IT_LOOKS])
    expect(look().querySelectorAll('pre')).toHaveLength(1)
    choose('Markdown')
    expect(field().value).toBe(text)
  })

  it('at Done makes a note whose only mark is a block of code a document, and a plain note again where the fences go', async () => {
    await open()
    type(`${FENCE}\nplums 4\n${FENCE}`)
    act(() => button('Done').click())
    expect([label(), word()]).toEqual([`${FENCE}\nplums 4\n${FENCE}`, 'markdown'])
    await open()
    type('plums 4')
    act(() => button('Done').click())
    expect([label(), word()]).toEqual(['plums 4', undefined])
  })
})
