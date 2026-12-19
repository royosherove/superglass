// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { blocksOfMarks } from '../../model/explanationMarks'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LOOK_EMPTY } from '../explain/words'
import { CUT } from './noteDocBound'
import { NOTE_DOC } from './noteDocCommands'
import { NoteDocDialog } from './NoteDocDialog'
import { linksGoTo, LOOK, TITLE } from './noteDocWords'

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
