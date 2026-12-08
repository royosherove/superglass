// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setStageElement } from '../scene/interaction/stage'
import { useUI } from '../store/uiStore'
import { endTextSelection, installTextSelection, textIsSelected } from './textSelection'

/**
 * Text selected on the page is the person's to copy for as long as they are with it, and no longer: the cases
 * of the rule on a page with an answer of the agent chat (text that can be selected), a message box (a field)
 * and nothing else.
 */

let answer: HTMLElement
let sentence: HTMLElement
let box: HTMLTextAreaElement

/** Selects the sentence of the answer, as a drag of the mouse over it does. */
function selectSentence(): void {
  const range = document.createRange()
  range.selectNodeContents(sentence)
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
}

const selectedText = () => String(window.getSelection())

function key(init: KeyboardEventInit, on: Element = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  on.dispatchEvent(event)
  return event
}

const escape = (on: Element = document.body) => key({ key: 'Escape', code: 'Escape' }, on)

function pointer(type: 'pointerdown' | 'pointerup' | 'pointercancel', on: Element = document.body): void {
  on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true }))
}

/** The press is over: everything on the page has dealt with it. */
const later = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const pick = (nodeIds: string[]) => useUI.getState().select({ nodeIds, edgeIds: [] })

/**
 * What Chromium answers while the text that was selected is not drawn (the interface hidden with Mod+\: the
 * side panel is `display: none`): nothing selected, not even a caret. It keeps the selection all the same and
 * gives it back when the text is drawn again, unless it was told to let go meanwhile.
 */
function notDrawn() {
  return { isCollapsed: true, rangeCount: 0, anchorNode: null, focusNode: null, removeAllRanges: vi.fn(), toString: () => '' }
}

beforeEach(() => {
  answer = document.createElement('div')
  answer.tabIndex = -1
  sentence = document.createElement('p')
  sentence.textContent = 'CI pipeline waits 12 min for a runner.'
  answer.append(sentence)
  box = document.createElement('textarea')
  document.body.append(answer, box)
  useUI.setState({ dialog: null, presenting: false, selection: { nodeIds: [], edgeIds: [] } })
})

afterEach(() => {
  window.getSelection()?.removeAllRanges()
  answer.remove()
  box.remove()
  useUI.setState({ dialog: null, presenting: false, selection: { nodeIds: [], edgeIds: [] } })
})

describe('text selected on the page', () => {
  it('is known as selected while it holds more than white space', () => {
    expect(textIsSelected()).toBe(false)
    selectSentence()
    expect(textIsSelected()).toBe(true)
    sentence.textContent = '  \n '
    selectSentence()
    expect(textIsSelected()).toBe(false)
  })

  it('ends when it is asked to, once', () => {
    selectSentence()
    expect(endTextSelection()).toBe(true)
    expect(selectedText()).toBe('')
    expect(textIsSelected()).toBe(false)
    expect(endTextSelection()).toBe(false)
  })

  it('gives the keyboard back to the stage when it was on the text that was selected', () => {
    answer.focus()
    selectSentence()
    expect(document.activeElement).toBe(answer)
    expect(endTextSelection()).toBe(true)
    expect(document.activeElement).toBe(document.body)
  })

  it('leaves the keyboard where it is when it is on something else', () => {
    const button = document.createElement('button')
    document.body.append(button)
    button.focus()
    selectSentence()
    expect(endTextSelection()).toBe(true)
    expect(document.activeElement).toBe(button)
    button.remove()
  })

  it('is never touched inside a field (case f)', () => {
    // The chat's message box: what is selected in it is the browser's business, and its value stays.
    box.value = 'hello world'
    box.focus()
    box.setSelectionRange(0, 11)
    expect(endTextSelection()).toBe(false)
    expect([box.value, box.selectionStart, box.selectionEnd]).toEqual(['hello world', 0, 11])
    expect(document.activeElement).toBe(box)

    // A label being edited on the stage: a text that is edited in place.
    const label = document.createElement('div')
    label.setAttribute('contenteditable', 'true')
    label.textContent = 'Coding agent'
    document.body.append(label)
    const range = document.createRange()
    range.selectNodeContents(label)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)
    expect(endTextSelection()).toBe(false)
    expect(selectedText()).toBe('Coding agent')
    label.remove()
  })

  it('is left alone while a dialog is open and while the AI factory is presenting (case h)', () => {
    selectSentence()
    useUI.setState({ dialog: 'export' })
    expect(endTextSelection()).toBe(false)
    useUI.setState({ dialog: null, presenting: true })
    expect(endTextSelection()).toBe(false)
    expect(selectedText()).toBe(sentence.textContent)
    useUI.setState({ presenting: false })
    expect(endTextSelection()).toBe(true)
  })

  it('is let go as well when it is not drawn and the page reads nothing at all (the interface hidden)', () => {
    const selection = notDrawn()
    const page = { getSelection: () => selection, document } as unknown as Window
    expect(textIsSelected(page)).toBe(false)
    // Nobody could see it, so the answer is that there was none to end: but it does not come back.
    expect(endTextSelection(page)).toBe(false)
    expect(selection.removeAllRanges).toHaveBeenCalledTimes(1)

    // One collapsed range is a caret, or a field that lost the keyboard and keeps its own selection (case f).
    selection.rangeCount = 1
    expect(endTextSelection(page)).toBe(false)
    expect(selection.removeAllRanges).toHaveBeenCalledTimes(1)

    // Case h holds for it too.
    selection.rangeCount = 0
    useUI.setState({ dialog: 'export' })
    expect(endTextSelection(page)).toBe(false)
    useUI.setState({ dialog: null, presenting: true })
    expect(endTextSelection(page)).toBe(false)
    expect(selection.removeAllRanges).toHaveBeenCalledTimes(1)
  })
})

describe('what ends it besides a press on the stage', () => {
  let uninstall = () => {}
  /** What the rest of the page hears of a key: the stage's own Escape among it. */
  let heard: string[] = []
  const hear = (e: KeyboardEvent) => void heard.push(e.key)

  beforeEach(() => {
    heard = []
    uninstall = installTextSelection(window)
    document.addEventListener('keydown', hear)
  })

  afterEach(() => {
    document.removeEventListener('keydown', hear)
    uninstall()
  })

  it('Escape ends it and does nothing else; a second Escape does what Escape did (case e)', () => {
    pick(['a'])
    selectSentence()
    const first = escape()
    expect(selectedText()).toBe('')
    expect(first.defaultPrevented).toBe(true)
    expect(heard).toEqual([])
    expect(useUI.getState().selection.nodeIds).toEqual(['a'])

    const second = escape()
    expect(second.defaultPrevented).toBe(false)
    expect(heard).toEqual(['Escape'])
  })

  it('Escape with the keyboard on the message that was pressed: the keyboard is the stage\'s again', () => {
    answer.focus()
    selectSentence()
    expect(escape(answer).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(document.body)
    expect(heard).toEqual([])
  })

  it('Escape with nothing selected, or with another key held, is not taken', () => {
    expect(escape().defaultPrevented).toBe(false)
    selectSentence()
    expect(key({ key: 'Escape', code: 'Escape', shiftKey: true }).defaultPrevented).toBe(false)
    expect(key({ key: 'a', code: 'KeyA' }).defaultPrevented).toBe(false)
    expect(selectedText()).toBe(sentence.textContent)
    expect(heard).toEqual(['Escape', 'Escape', 'a'])
  })

  it('Escape takes that press for whatever shows as selected, a single space too', () => {
    // A drag across the gap between two words: no text to copy (Mod+C copies the shapes), but a highlight to see.
    pick(['a'])
    sentence.textContent = ' '
    selectSentence()
    expect(textIsSelected()).toBe(false)
    expect(escape().defaultPrevented).toBe(true)
    expect(heard).toEqual([])
    expect(window.getSelection()?.rangeCount).toBe(0)
    expect(useUI.getState().selection.nodeIds).toEqual(['a'])
    expect(escape().defaultPrevented).toBe(false)
    expect(heard).toEqual(['Escape'])
  })

  it('what is not drawn is let go at the same moments, and Escape is not spent on it (the interface hidden)', () => {
    const selection = notDrawn()
    const read = vi.spyOn(window, 'getSelection').mockReturnValue(selection as unknown as Selection)
    try {
      // Rule 2: Select all while the interface is hidden.
      const selectAll = (e: KeyboardEvent) => {
        if (e.key === 'a') pick(['a', 'b'])
      }
      window.addEventListener('keydown', selectAll)
      key({ key: 'a', code: 'KeyA', ctrlKey: true, metaKey: true })
      window.removeEventListener('keydown', selectAll)
      expect(selection.removeAllRanges).toHaveBeenCalledTimes(1)

      // Rule 3: Escape does what Escape does (nothing is seen selected), and what was selected does not come back.
      expect(escape().defaultPrevented).toBe(false)
      expect(heard).toEqual(['a', 'Escape'])
      expect(selection.removeAllRanges).toHaveBeenCalledTimes(2)
    } finally {
      read.mockRestore()
    }
  })

  it('Escape stays with a field, a menu, a dialog and a drag of the pointer (cases f and h)', () => {
    /** Escape, pressed there with the sentence selected, goes on to the page and the sentence stays selected. */
    const staysWith = (on: Element = document.body): void => {
      selectSentence()
      heard = []
      expect(escape(on).defaultPrevented).toBe(false)
      expect(heard).toEqual(['Escape'])
      expect(selectedText()).toBe(sentence.textContent)
    }
    // The keyboard is in the message box.
    box.focus()
    staysWith(box)
    box.blur()
    // A menu has the keyboard.
    const menu = document.createElement('div')
    menu.setAttribute('data-k-layer', '')
    const item = document.createElement('button')
    menu.append(item)
    document.body.append(menu)
    item.focus()
    staysWith(item)
    menu.remove()
    // A control whose own list is open keeps the keyboard on itself.
    const chooser = document.createElement('button')
    chooser.setAttribute('aria-haspopup', 'listbox')
    chooser.setAttribute('aria-expanded', 'true')
    document.body.append(chooser)
    chooser.focus()
    staysWith(chooser)
    chooser.remove()
    // A dialog is open; the AI factory is presenting.
    useUI.setState({ dialog: 'export' })
    staysWith()
    useUI.setState({ dialog: null, presenting: true })
    staysWith()
    useUI.setState({ presenting: false })
    // A button of the pointer is down (a shape dragged out of the rail, a row of the layers pane): Escape calls that off.
    pointer('pointerdown')
    staysWith()
    // The button is up again: the next Escape ends the selection.
    pointer('pointerup')
    expect(escape().defaultPrevented).toBe(true)
    expect(selectedText()).toBe('')
  })

  it('ends when a key press of the person changes the selection of shapes (case c)', () => {
    // Select all, the arrows that move the selection: a command run by a key.
    const selectAll = (e: KeyboardEvent) => {
      if (e.key === 'a') pick(['a', 'b', 'c'])
    }
    window.addEventListener('keydown', selectAll)
    selectSentence()
    key({ key: 'a', code: 'KeyA', ctrlKey: true, metaKey: true })
    window.removeEventListener('keydown', selectAll)
    expect(useUI.getState().selection.nodeIds).toEqual(['a', 'b', 'c'])
    expect(selectedText()).toBe('')
  })

  it('ends when a click of the person changes the selection of shapes (the layers pane, the outline)', () => {
    const row = document.createElement('button')
    row.addEventListener('click', () => pick(['a']))
    document.body.append(row)
    selectSentence()
    pointer('pointerdown', row)
    pointer('pointerup', row)
    row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    row.remove()
    expect(selectedText()).toBe('')
  })

  it('ends when files are let go on the stage, and stays when they are let go anywhere else', () => {
    // The picture that comes of a dropped file is selected later than any press: the drop itself is the person at the stage.
    const stage = document.createElement('div')
    const canvas = document.createElement('canvas')
    stage.append(canvas)
    const legend = document.createElement('div')
    document.body.append(stage, legend)
    setStageElement(stage)
    const drop = (on: Element, types: string[]): void => {
      const event = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { types } })
      on.dispatchEvent(event)
    }
    try {
      selectSentence()
      drop(legend, ['Files'])
      drop(canvas, ['text/plain'])
      expect(selectedText()).toBe(sentence.textContent)
      drop(canvas, ['Files'])
      expect(selectedText()).toBe('')
    } finally {
      setStageElement(null)
      stage.remove()
      legend.remove()
    }
  })

  it('keeps the release of the middle button from pasting the text last selected, except into a field', () => {
    // Chromium on Linux pastes that text when the middle button is let go: a pan ended with a shape made of it.
    const release = (on: Element, button: number): boolean => {
      const event = new MouseEvent('mouseup', { bubbles: true, cancelable: true, button })
      on.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(release(document.body, 1)).toBe(true)
    expect(release(sentence, 1)).toBe(true)
    // A field keeps the browser's own way with that button, and the other buttons are not touched.
    expect(release(box, 1)).toBe(false)
    expect(release(document.body, 0)).toBe(false)
    expect(release(document.body, 2)).toBe(false)
    // Nor is the sentence, whichever button it was.
    selectSentence()
    release(document.body, 1)
    expect(selectedText()).toBe(sentence.textContent)
    uninstall()
    expect(release(document.body, 1)).toBe(false)
  })

  it('stays when the selection of shapes changes by somebody else\'s doing', async () => {
    // The agent picks a shape while the person has a sentence of its last answer selected.
    selectSentence()
    pick(['a'])
    expect(selectedText()).toBe(sentence.textContent)

    // A key that changes no selection, and then the agent's pick once the press is over.
    key({ key: 'c', code: 'KeyC', ctrlKey: true, metaKey: true })
    expect(selectedText()).toBe(sentence.textContent)
    await later()
    pick(['b'])
    expect(selectedText()).toBe(sentence.textContent)
  })

  it('stays, whatever the person does, while a dialog is open or the AI factory is presenting (case h)', () => {
    selectSentence()
    const selectAll = () => pick(['a', 'b'])
    window.addEventListener('keydown', selectAll)
    useUI.setState({ presenting: true })
    key({ key: 'a', code: 'KeyA', ctrlKey: true })
    useUI.setState({ presenting: false, dialog: 'export' })
    key({ key: 'a', code: 'KeyA', ctrlKey: true })
    window.removeEventListener('keydown', selectAll)
    expect(selectedText()).toBe(sentence.textContent)
  })

  it('stops watching when it is taken out', async () => {
    uninstall()
    selectSentence()
    expect(escape().defaultPrevented).toBe(false)
    const selectAll = () => pick(['a', 'b', 'c', 'd'])
    window.addEventListener('keydown', selectAll)
    key({ key: 'a', code: 'KeyA', ctrlKey: true })
    window.removeEventListener('keydown', selectAll)
    await later()
    expect(selectedText()).toBe(sentence.textContent)
  })
})
