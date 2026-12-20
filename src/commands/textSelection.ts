import { isOnStage } from '../scene/interaction/stage'
import { useUI } from '../store/uiStore'
import { isImeKey } from '../ui/kit/chord'

/**
 * Text selected on the page is the person's to copy for as long as they are with it, and no longer.
 *
 * The owner asked to copy what the agent chat answers. So while text is selected on the page and the keyboard is
 * not in a field, Mod+C is the browser's and copies that text (`textIsSelected`: the hotkeys ask, and so do the
 * clipboard's copy and cut). On an ordinary page such a selection ends by itself at the next press anywhere
 * else. Here it does not: next to nothing on this page can be selected, and a press on what cannot be selected
 * leaves the browser's selection where it is. A sentence selected in the chat therefore stayed selected while
 * the person went on drawing, Mod+C went on copying the sentence instead of the selected shapes, and Mod+V then
 * made a shape of it.
 *
 * So the page's selection of text ends (`endTextSelection`):
 *
 * 1. at a press on the stage, whatever it lands on: the interaction controller says so as the press arrives;
 *    and when files are let go on the stage (`installTextSelection`);
 * 2. when the selection of shapes changes by the person's doing (Select all, the keys that move the selection,
 *    a shape picked in the layers pane or the outline): `installTextSelection` watches for it. What the person
 *    pastes arrives, much of it, later than the click or the key (a menu's Paste reads the clipboard first, a
 *    picture is decoded first): the clipboard says so itself as it pastes (./clipboard.ts);
 * 3. at Escape, before the key does anything else: that press ends the selection of text and nothing more
 *    (`installTextSelection`).
 *
 * Never touched: what is selected inside a field (an input, a text area, a label being edited on the stage:
 * that is the field's business and the browser's), and anything at all while a dialog is open or the AI factory
 * is presenting.
 *
 * One more way the selected text came onto the stage is closed here (`installTextSelection`): on Linux the
 * browser pastes the text last selected when the middle button is let go, and a pan made a shape of it.
 */

/** A text field, a list to choose from, a text that is edited in place: what is selected in one is its own. */
const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'

/** A menu, a popover or a dialog, and a control whose own popup is open: Escape closes those first, as ever. */
const LAYER = '[data-k-layer], [role="dialog"], [role="menu"], [aria-expanded="true"][aria-haspopup]:not([aria-haspopup="false"])'

/** What a person does with the pointer or the keyboard that can change the selection of shapes. */
const INPUTS = ['keydown', 'pointerdown', 'pointerup', 'click'] as const

function elementOf(node: Node | null | undefined): Element | null {
  if (!node) return null
  return node.nodeType === 1 ? (node as Element) : node.parentElement
}

function inField(node: Node | null | undefined): boolean {
  const el = elementOf(node)
  return !!el && ((el as HTMLElement).isContentEditable === true || el.closest(FIELD) !== null)
}

/** The page's selection, whatever it holds. */
function pageSelection(target: Window): Selection | null {
  return typeof target.getSelection === 'function' ? target.getSelection() : null
}

/** The page's selection, when something is selected in it. */
function selectionOf(target: Window): Selection | null {
  const selection = pageSelection(target)
  return selection && !selection.isCollapsed ? selection : null
}

/** True when text is selected on the page: copying it is then the browser's, not a command's. */
export function textIsSelected(target: Window = window): boolean {
  const selection = selectionOf(target)
  return !!selection && selection.toString().trim().length > 0
}

/**
 * Ends the page's selection of text, and answers whether there was one to end. Nothing is done, and false is
 * the answer, when nothing is selected, when what is selected is inside a field, while a dialog is open and
 * while the AI factory is presenting.
 *
 * Text that was selected and is not drawn now (the interface is hidden, its panel is folded away) is let go as
 * well, and the answer is still false: nobody could see it. Chromium reads such a selection as nothing at all,
 * not even a caret, yet keeps it and gives it back when the text is drawn again: a sentence let go of while the
 * interface was hidden came back with the interface and took Mod+C again. One collapsed range is never touched:
 * that is a caret, or a field that lost the keyboard and keeps its own selection.
 *
 * The keyboard goes back to the stage with it when it was on the text that was selected. A message of the chat
 * takes the keyboard when it is pressed, and Mod+C on a message copies that message: left there, the keyboard
 * would have Mod+C copy the answer instead of the shapes the person has just selected.
 */
export function endTextSelection(target: Window = window): boolean {
  const ui = useUI.getState()
  if (ui.dialog !== null || ui.presenting) return false
  const selection = pageSelection(target)
  if (!selection) return false
  if (selection.isCollapsed) {
    if (selection.rangeCount === 0) selection.removeAllRanges()
    return false
  }
  if (inField(selection.anchorNode) || inField(selection.focusNode)) return false
  const from = selection.anchorNode
  selection.removeAllRanges()
  const active = target.document.activeElement as HTMLElement | null
  if (active && active !== target.document.body && !inField(active) && active.contains(from)) active.blur()
  return true
}

/**
 * Watches for the moments a person leaves selected text without pressing on the stage, and ends the selection
 * then (`endTextSelection`). Returns a function that stops watching.
 *
 * - Escape, with text selected on the page: that press ends the selection and nothing else, so it is taken
 *   before anything on the page hears of it, and the next Escape does what Escape does. Escape stays with a
 *   field, a menu, a popover or a dialog that has the keyboard, and with whatever the pointer is dragging
 *   while a button is down. Whatever shows as selected takes that press, a single space too (its highlight is
 *   there to see). Text that is not drawn takes none: it is let go, and the same press goes on to do what
 *   Escape does.
 * - The selection of shapes changes while a key press or a press of the pointer is being dealt with: that was
 *   the person's doing. What changes it at any other moment (the agent picks a shape while the person selects a
 *   sentence of its last answer, a diagram arrives from somewhere else) takes nothing away from the person.
 * - Files are let go on the stage: the person is at the stage, as at a press on it, and the picture that comes
 *   of a file is selected later than any press.
 *
 * And it keeps the release of the middle button from pasting, except into a field. Chromium on Linux pastes the
 * text last selected anywhere (the "primary selection") at that release, as a paste like any other: the end of
 * a pan put the sentence on the stage as a shape, also after the sentence had been let go. A field keeps the
 * browser's way; no other machine has such a paste, and nothing changes there.
 */
export function installTextSelection(target: Window = window): () => void {
  // True from the moment a key press or a press of the pointer arrives until everything on the page has dealt with it.
  let acting = false
  let over: number | null = null
  // A button of the pointer is down.
  let pressed = false

  const onInput = (e: Event): void => {
    if (e.type === 'pointerdown') pressed = true
    else if (e.type === 'pointerup') pressed = false
    acting = true
    if (over !== null) return
    over = target.setTimeout(() => {
      acting = false
      over = null
    }, 0)
  }
  const onCancel = (): void => {
    pressed = false
  }
  const onEscape = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || isImeKey(e)) return
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || pressed) return
    const active = target.document.activeElement
    if (active && (inField(active) || active.closest(LAYER) !== null)) return
    if (!endTextSelection(target)) return
    e.preventDefault()
    e.stopPropagation()
  }
  const onDrop = (e: DragEvent): void => {
    if (isOnStage(e.target) && Array.from(e.dataTransfer?.types ?? []).includes('Files')) endTextSelection(target)
  }
  const onRelease = (e: MouseEvent): void => {
    if (e.button === 1 && !inField(e.target as Node | null)) e.preventDefault()
  }
  const offUI = useUI.subscribe((ui, prev) => {
    if (acting && ui.selection !== prev.selection) endTextSelection(target)
  })

  const capture = { capture: true }
  for (const type of INPUTS) target.addEventListener(type, onInput, capture)
  target.addEventListener('pointercancel', onCancel, capture)
  target.addEventListener('keydown', onEscape, capture)
  target.addEventListener('drop', onDrop, capture)
  target.addEventListener('mouseup', onRelease, capture)
  return () => {
    offUI()
    if (over !== null) target.clearTimeout(over)
    for (const type of INPUTS) target.removeEventListener(type, onInput, capture)
    target.removeEventListener('pointercancel', onCancel, capture)
    target.removeEventListener('keydown', onEscape, capture)
    target.removeEventListener('drop', onDrop, capture)
    target.removeEventListener('mouseup', onRelease, capture)
  }
}
