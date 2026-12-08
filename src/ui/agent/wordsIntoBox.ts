import type { ClipboardEvent as PasteHeard, KeyboardEvent as KeyHeard } from 'react'
import { isTextInput } from '../../commands/registry'
import { pastedWithWords } from '../explain/pictures'
import { isImeKey, typesText } from '../kit/chord'
import { TO_BOX, TRIED, WAIT } from './keyboardStays'
import { takePaste } from './pictures'

/**
 * In the chat's panel a person is writing a message. A character typed with the keyboard on one of its buttons
 * (in the foot: a waiting picture, its x, "Put away", the microphone, Send, a thing to ask; above it: a sent
 * picture's square, "Copy", a button of the chat's head) goes into the message box, and so do words pasted there;
 * the keyboard goes with them. Nothing can be typed on a button, and anywhere else on the page a letter is a key
 * of the drawing and pasted words are a shape: from the chat the drawing takes neither.
 *
 * So it is where the panel shows no message box, too (a card with its way out, a wait). Where a box follows, what
 * is written is kept for it; where none can follow, it is dropped. And on a wait no plain key is the drawing's:
 * the person is writing the message that the box will hold.
 */

/** The part of the chat that holds what the message box says: its draft. */
type Draft = { setDraft: (text: string) => void }

/** The part of the chat that keeps what is written where no message box stands, for the box that follows: `change` makes the kept words anew, and what is kept then is answered. */
type Kept = { keep: (change: (kept: string) => string) => string }

/** The message box of the chat's panel, or of a part of it that holds the box; null where none is shown. */
export const messageBox = (part: Element): HTMLTextAreaElement | null => part.querySelector<HTMLTextAreaElement>('[data-agent-message]')

/** A control that takes what is typed or pasted for itself: a field, and a select, which chooses by the letter. */
const takesItsOwn = (control: Element): boolean => isTextInput(control) || control.closest('[role="combobox"]') !== null

/** Whether a key or a paste was heard on a button of the chat's panel: on anything of it but a field or a select. */
export const heardOnAButton = (panel: Element, target: EventTarget | null): boolean => target instanceof Element && panel.contains(target) && !takesItsOwn(target)

/**
 * Whether a key types a character of the message: what the app reckons as typing (the kit's `typesText`), but
 * for Space, which on a button presses the button as Return does, and not while an input method puts a word together.
 */
export const typesACharacter = (key: KeyboardEvent): boolean => typesText(key) && key.key !== ' ' && !isImeKey(key)

/**
 * Lays words in the message box where its cursor stood and gives it the keyboard: as the keyboard would, so that
 * the box's own Ctrl+Z takes them back; as the box's text where the browser has no such command.
 */
export function typeInto(box: HTMLTextAreaElement, words: string, setDraft: (text: string) => void): void {
  box.focus()
  if (typeof document.execCommand === 'function' && document.execCommand('insertText', false, words)) return
  setDraft(box.value.slice(0, box.selectionStart) + words + box.value.slice(box.selectionEnd))
}

/**
 * Where the panel shows no message box: the thing of it that a box follows. A wait is followed by one (the tab
 * looks for its server, saves the drawing, brings a chat back), and so is the button that saves a drawing of the
 * browser to the workspace, once it is pressed. A state that can only be left has neither (a practice drawing,
 * no server).
 */
const boxFollows = (panel: Element): HTMLElement | null => panel.querySelector<HTMLElement>(`${WAIT}, ${TO_BOX}`)

/**
 * Words written where the panel shows no message box. Where a box follows they are kept for it, and the button
 * that brings it is pressed for them, as the person would have to; where none can follow they are dropped. A
 * button whose save has failed is not pressed for them: each letter of a sentence would ask the server again.
 */
function keepForTheBox(panel: Element, words: string, chat: Kept): void {
  const before = boxFollows(panel)
  if (before === null) return
  chat.keep((kept) => kept + words)
  if (before instanceof HTMLButtonElement && !before.matches(TRIED)) before.click()
}

/**
 * A space typed on the button whose save has failed, once words are kept there: the space between two words of
 * the message, kept with them. Before any word it is the button's own press, as on every button.
 */
function spaceBetweenKeptWords(key: KeyboardEvent, chat: Kept): boolean {
  if (key.key !== ' ' || !typesText(key) || isImeKey(key) || !(key.target instanceof Element) || !key.target.matches(TRIED)) return false
  return chat.keep((kept) => (kept === '' ? kept : `${kept} `)) !== ''
}

/** The keys that are only held for another: by themselves they do nothing, here as anywhere. */
const HELD_FOR_ANOTHER: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'])

const withoutTheLastCharacter = (words: string): string => [...words].slice(0, -1).join('')

/**
 * A key heard on a wait. A character is kept for the box, a space too: a wait is no button to press. Backspace
 * takes the last kept character. Return, the arrows, Tab and every other key that types nothing are dropped: on
 * the page they would work the drawing (Backspace deletes what is selected). Esc and a chord with Cmd, Ctrl or
 * Option go on to the app as they did, and so does a key that is only held for another. A function key is kept
 * from the app as the others are, and what the browser does with it stays the browser's.
 */
function typedOnAWait(key: KeyHeard<HTMLElement>, chat: Kept): void {
  const pressed = key.nativeEvent
  if (pressed.metaKey || pressed.ctrlKey || pressed.altKey || pressed.key === 'Escape' || HELD_FOR_ANOTHER.has(pressed.key)) return
  key.stopPropagation()
  if (!/^F\d+$/.test(pressed.key)) key.preventDefault()
  if (typesText(pressed) && !isImeKey(pressed)) chat.keep((kept) => kept + pressed.key)
  else if (pressed.key === 'Backspace') chat.keep(withoutTheLastCharacter)
}

/**
 * What the panel's root does with a key heard on its way up, before the window hears it, where a letter is a key
 * of the drawing (the commands' registry): a character typed on a button of the panel is the message's, and is
 * taken before it is any command's key. A control that types for itself (a select of the chat's head choosing by
 * the letter) has stopped the key before it comes here, and a list or a dialog the chat opened is not in the panel.
 */
export function typedOnAButton(key: KeyHeard<HTMLElement>, chat: Draft & Kept): void {
  if (!heardOnAButton(key.currentTarget, key.target)) return
  if (key.target instanceof Element && key.target.matches(WAIT)) return typedOnAWait(key, chat)
  const keptASpace = spaceBetweenKeptWords(key.nativeEvent, chat)
  if (!keptASpace && !typesACharacter(key.nativeEvent)) return
  key.preventDefault()
  key.stopPropagation()
  if (keptASpace) return
  const box = messageBox(key.currentTarget)
  if (box === null) keepForTheBox(key.currentTarget, key.key, chat)
  else typeInto(box, key.key, chat.setDraft)
}

/**
 * What the panel's root does with a paste heard on its way up, before the window hears it, where pasted words are
 * a shape on the drawing: in the message box and on a button of the panel the paste is the chat's (./pictures.ts),
 * and from a button its words are laid in the box. A paste in another field of the panel, or on a select, is theirs.
 *
 * Whatever the chat takes of a paste made on a button brings the keyboard to the box: a picture as its words do.
 * (Send stands dead while a picture is read, and a browser hands the keyboard of a button that goes dead to the page.)
 *
 * Where the panel shows no box, words pasted on a button of it are the chat's as typed ones are (`keepForTheBox`).
 * A picture that comes without words of the person's own is left to the page, as it was: the chat shows one
 * waiting only above a box.
 */
export function pastedInTheChat(paste: PasteHeard<HTMLElement>, chat: Parameters<typeof takePaste>[2] & Draft & Kept): void {
  const box = messageBox(paste.currentTarget)
  const onAButton = heardOnAButton(paste.currentTarget, paste.target)
  if (box === null) {
    const data: DataTransfer | null = paste.clipboardData
    if (!onAButton || data === null) return
    const { pictures, others, ownWords } = pastedWithWords(data)
    const words = data.getData('text/plain')
    if (words.trim() === '' || (!ownWords && pictures.length + others.length > 0)) return
    paste.preventDefault()
    keepForTheBox(paste.currentTarget, words, chat)
    return
  }
  if (onAButton || paste.target === box) takePaste(paste, box, chat, onAButton ? (words) => typeInto(box, words, chat.setDraft) : null)
  if (onAButton && paste.defaultPrevented) box.focus()
}
