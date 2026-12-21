// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { beginPractice, leavePracticePage } from '../../persistence/practice'
import { storedKey } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { NOTE_DOC } from './noteDocCommands'
import { NoteDocDialog } from './NoteDocDialog'
import { keepModeUsed, LAST_MODE_KEY, modeLastUsed } from './noteDocLastMode'
import { MODES } from './noteDocWords'
import type { Mode } from './noteDocWords'

/*
 * The dialog of a sticky note opens the way it was last typed in this browser, in a DOM without layout: which of
 * the two stands at an opening, where the keyboard is, and when the browser's storage is written.
 */

const WROTE = 'Order two crates'
/** More paragraphs than the look shows of one note: such a note is not typed as it looks. */
const TOO_MANY = Array.from({ length: 201 }, (_, at) => `Crate ${at + 1}`).join('\n\n')

function drawing(label: string): ArchDocument {
  const doc = createDocument()
  doc.nodes.note = createNode({ layerId: doc.layers[0].id, id: 'note', kind: 'note', label })
  return doc
}

let root: Root
let host: HTMLElement
const label = () => useDoc.getState().doc.nodes.note.label
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const field = () => dialog()!.querySelector('textarea')
const typedInto = () => dialog()!.querySelector<HTMLElement>('[data-testid="note-looks"]')
const press = (words: string) => act(() => [...dialog()!.querySelectorAll('button')].find((one) => one.textContent?.trim().startsWith(words))!.click())
const wordsOf = (mode: Mode) => MODES.find((one) => one.value === mode)!.label
const choose = (mode: Mode) => press(wordsOf(mode))
const key = (target: EventTarget, pressed: string) => act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: pressed })))
/** A letter that a browser is about to type where the page's selection stands in the look. */
const typeInLook = (letter: string) => act(() => void typedInto()!.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: letter })))
/** The body has come: its chunk is asked for by `import()`. */
const bodyHere = () =>
  act(async () => {
    await import('./NoteDocBody')
    await Promise.resolve()
  })
function ask(): void {
  act(() => {
    useUI.getState().select({ nodeIds: ['note'] })
    useUI.getState().openDialog(NOTE_DOC)
  })
}
async function open(): Promise<void> {
  ask()
  await bodyHere()
}
/** The words of the look that stand behind the caret: none where the next letter comes after the last word. */
function behindTheCaret(): string | null {
  const [selection, look] = [window.getSelection()!, typedInto()!]
  if (!selection.isCollapsed || !look.contains(selection.focusNode)) return null
  const rest = document.createRange()
  rest.setStart(selection.focusNode!, selection.focusOffset)
  rest.setEnd(look, look.childNodes.length)
  return rest.toString()
}
/** How often the storage was written under the key of the way. */
const writesOf = (written: { mock: { calls: unknown[][] } }) => written.mock.calls.filter(([under]) => under === storedKey(LAST_MODE_KEY)).length

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useDoc.getState().setDocument(drawing(WROTE))
  useUI.setState({ dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<NoteDocDialog />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('before the body of the dialog has come, in a browser that last typed as it looks', () => {
  // FIRST in this file: nothing has asked for the body yet, so this opening shows what stands in for it.
  it('lays what is typed meanwhile at the end of the look, before the caret, and Done keeps it in the note', async () => {
    keepModeUsed('looks')
    ask()
    expect(dialog()).toBeNull()
    for (const typed of ['!', '?']) key(window, typed)
    await bodyHere()
    expect(field()).toBeNull()
    expect(typedInto()!.textContent).toBe(`${WROTE}!?`)
    expect(document.activeElement).toBe(typedInto())
    expect(behindTheCaret()).toBe('')
    press('Done')
    expect(label()).toBe(`${WROTE}!?`)
  })
})

describe('the dialog of a sticky note, opened the way it was last typed in this browser', () => {
  it('opens under Markdown, the keyboard in the field, in a browser that keeps nothing', async () => {
    await open()
    expect(typedInto()).toBeNull()
    expect(document.activeElement).toBe(field())
  })

  it('after a press on "As it looks" and Esc opens with the look alone: the keyboard is in it and a letter comes after the last word', async () => {
    await open()
    choose('looks')
    key(typedInto()!, 'Escape')
    expect(dialog()).toBeNull()
    await open()
    expect(field()).toBeNull()
    expect(document.activeElement).toBe(typedInto())
    expect(behindTheCaret()).toBe('')
    typeInLook('!')
    press('Done')
    expect(label()).toBe(`${WROTE}!`)
  })

  it('after a press on "Markdown" and Done opens with the field again, the keyboard in it', async () => {
    keepModeUsed('looks')
    await open()
    choose('markdown')
    press('Done')
    await open()
    expect(typedInto()).toBeNull()
    expect(document.activeElement).toBe(field())
  })

  it('opens a note that is not typed as it looks under Markdown this once, and keeps the way as it was', async () => {
    keepModeUsed('looks')
    useDoc.getState().setDocument(drawing(TOO_MANY))
    await open()
    expect(typedInto()).toBeNull()
    expect(document.activeElement).toBe(field())
    press('Done')
    expect(modeLastUsed()).toBe('looks')
  })

  it('leaves the keyboard where it is when a press of the switch brings the look, also in a dialog that opened with it', async () => {
    await open()
    choose('looks')
    expect(document.activeElement).not.toBe(typedInto())
    press('Done')
    await open()
    expect(document.activeElement).toBe(typedInto())
    choose('markdown')
    const held = document.activeElement
    choose('looks')
    expect(document.activeElement).toBe(held)
  })

  it('writes the storage once at a press of the switch, and never at an opening or at Done', async () => {
    const written = vi.spyOn(Storage.prototype, 'setItem')
    await open()
    press('Done')
    await open()
    expect(writesOf(written)).toBe(0)
    choose('looks')
    expect(writesOf(written)).toBe(1)
    expect(modeLastUsed()).toBe('looks')
    press('Done')
    await open()
    press('Done')
    expect(writesOf(written)).toBe(1)
  })
})

describe('a practice session', () => {
  afterEach(() => {
    leavePracticePage()
    window.history.replaceState(null, '', '/')
  })
  const begin = () => {
    window.history.replaceState(null, '', '/?tutorial=crates')
    expect(beginPractice()).not.toBeNull()
  }

  it('asks for the way as a browser that keeps nothing does, and leaves what the browser keeps as it was', () => {
    keepModeUsed('looks')
    begin()
    expect(modeLastUsed()).toBe('markdown')
    leavePracticePage()
    expect(modeLastUsed()).toBe('looks')
  })

  it('keeps a press of its own to itself: the browser keeps nothing of it', () => {
    begin()
    keepModeUsed('looks')
    expect(modeLastUsed()).toBe('looks')
    leavePracticePage()
    expect(localStorage.getItem(storedKey(LAST_MODE_KEY))).toBeNull()
  })
})
