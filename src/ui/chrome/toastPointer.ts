/** A message of the app as the chrome draws it (src/ui/Toasts.tsx). */
const MESSAGE = '.chrome-toast'

/**
 * Where the app's messages stand on the page, in pixels of the window: all of them, or those in `within`. One
 * that is fading out is still there, so what gives way to a message goes back to its place when the message has
 * left the page and never onto its last frames; `leaving: false` leaves those out, for what a message that is
 * going no longer does. The ONE reader of the messages' boxes.
 */
export function messageBoxes(within: ParentNode = document, { leaving = true }: { leaving?: boolean } = {}): DOMRect[] {
  return [...within.querySelectorAll(leaving ? MESSAGE : `${MESSAGE}:not([data-leaving])`)].map((message) => message.getBoundingClientRect())
}

/**
 * Whether a point of the window is on one of the messages still up.
 *
 * The messages let the pointer through to what lies under them (chrome.css), so a press lands on the stage or
 * on a dialog. They cannot hear the pointer arrive or leave, and resting the pointer on a message must hold it
 * there (finding a11y-11): so the window's pointer is checked against the messages' boxes instead.
 */
export function pointIsOnMessage(list: Element | null | undefined, x: number, y: number): boolean {
  if (!list) return false
  return messageBoxes(list, { leaving: false }).some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)
}
