import { useLayoutEffect } from 'react'

/**
 * From the key or the press that opens the chat until the message box has the keyboard, the keyboard is never on
 * the page, however long the server takes over its answers: on the page a letter is a key of the drawing. The
 * chat's panel keeps it. While the panel only waits (it looks for its server, saves the drawing, brings a chat
 * back) the keyboard stands on the wait, and what is typed there is kept for the box (./wordsIntoBox.ts). Each
 * time the panel is drawn anew and takes off the page the thing that had the keyboard, it puts the keyboard, in
 * that same redraw, on what it shows now: the message box, else the wait, else the way out of a state that has
 * no box. Nothing runs between the two halves of a redraw, so no key can fall on the page between them: no timer
 * looks for the box. Someone who was writing in the box as it left stays in the chat whatever door they came by:
 * at the card that then stands in the box's place a door of the chat brings the box again (`doorAtTheCard` of
 * ./actions).
 */

export const PANEL = '[data-agent-panel]'
export const MESSAGE_BOX = '[data-agent-message]:not(:disabled)'
/** The way out of a state that has no message box: its button. */
export const WAY_OUT = '[data-agent-focus]:not(:disabled)'
/** A state that only waits for what the panel shows next. */
export const WAIT = '[data-agent-wait]'
/** The button of a state that brings the message box once it is pressed: it saves the drawing to the workspace. */
export const TO_BOX = '[data-agent-to-box]'
/** That button once its save has failed: a press alone asks the save again, and what is typed on it is kept for the box and presses nothing. */
export const TRIED = '[data-agent-to-box="tried"]'

/** Whether something is on the screen: what stands in a tab that is not showing cannot take the keyboard. */
export const shows = (thing: Element): boolean => thing.getClientRects().length > 0

/** The words kept for a message box that is not there yet, as the chat's store holds them. */
type Kept = { keep: (change: (kept: string) => string) => void; handKept: () => void }

/** What had the keyboard in a panel as a part of that panel began to leave the page. */
let leaving: { panel: Element; had: Element } | null = null

/** Whether the keyboard last came to the chat by a press of the pointer: a wait that then ends in a state that no box follows does not leave it on a button nobody tabbed to. */
let cameByPress = false

/** Says how the keyboard comes to the chat, as a door asks for it (`focusAgentChat` of ./actions). */
export function keyboardComes(byPress: boolean): void {
  cameByPress = byPress
}

/**
 * For a part of the panel that holds the keyboard for the message box, or holds the box: a wait, the button that
 * saves the drawing, the composer. As the part leaves the page it says what had the keyboard, for the panel's
 * root to put the keyboard on what it shows next (`keepKeyboard`).
 */
export function useKeyboardStays(): void {
  useLayoutEffect(
    () => () => {
      // A layout effect is taken down before its part is taken off the page: what has the keyboard still has it.
      const had = document.activeElement
      const panel = had?.closest(PANEL)
      if (!had || !panel) return
      const said = { panel, had }
      leaving = said
      // Heard by the root in this same redraw or not at all: a part that was only taken down to be put up again
      // (React's strict mode), or went with its whole panel, must not move the keyboard at a later redraw.
      queueMicrotask(() => {
        if (leaving === said) leaving = null
      })
    },
    [],
  )
}

/**
 * What the panel's root does each time it has been drawn anew. Where the thing that had the keyboard went off
 * the page with this redraw, the keyboard goes on to the message box, with the cursor after what the box holds;
 * else to the wait; else to the way out of the state that stands now, for someone who was writing in the box and
 * for someone who came by a key; and for whoever came, where that state is the one a box follows (the save it
 * waited for failed, and its button tries again): what is typed next is kept for the box there, and on the page
 * it would work the drawing. And the words kept for the box are handed to the box that is there, or dropped
 * where no box can follow any more: kept on, they would stand before a later message.
 */
export function keepKeyboard(panel: HTMLElement, chat: Kept): void {
  const went = leaving !== null && leaving.panel === panel && !leaving.had.isConnected ? leaving.had : null
  const fell = went !== null
  leaving = null
  if (!shows(panel)) return
  const box = panel.querySelector<HTMLTextAreaElement>(MESSAGE_BOX)
  if (box !== null) {
    chat.handKept()
    if (!fell) return
    box.focus({ preventScroll: true })
    box.setSelectionRange(box.value.length, box.value.length)
    return
  }
  const wait = panel.querySelector<HTMLElement>(WAIT)
  if (wait !== null) {
    if (fell) wait.focus({ preventScroll: true })
    return
  }
  const boxFollows = panel.querySelector(TO_BOX) !== null
  if (went !== null && (boxFollows || went.matches(MESSAGE_BOX) || !cameByPress)) panel.querySelector<HTMLElement>(WAY_OUT)?.focus({ preventScroll: true })
  if (!boxFollows) chat.keep(() => '')
}
