/**
 * The browser's whole screen, in one place. Presenting (./present.ts), "Full screen" (./defs/modes.ts) and the
 * bar over an embedded diagram (src/embed/viewer/readerBarActs.ts) all ask here, so that what is asked of the
 * browser, what counts as a refusal and how Escape is kept for the page are each said once.
 *
 * Nothing is remembered here: the browser holds whether the page has the whole screen, and whoever asked for it
 * remembers that it did.
 */

function page(): Document | null {
  return typeof document === 'undefined' ? null : document
}

/** True while the page has the whole screen, whoever asked for it. */
export function onScreen(): boolean {
  return !!page()?.fullscreenElement
}

/** Leaves the whole screen, where the page has it. */
export function leaveScreen(): void {
  const doc = page()
  if (!doc?.fullscreenElement || typeof doc.exitFullscreen !== 'function') return
  try {
    void Promise.resolve(doc.exitFullscreen()).catch(() => {})
  } catch {
    /* the browser left it by itself meanwhile */
  }
}

/**
 * Whether the browser could give this page the whole screen at all: it says a plain yes, and there is a thing to
 * ask with. A page in a frame may have it only where the page around it allows it, and some browsers give it to
 * no page. Nothing is asked for by this.
 */
export function screenCouldBeGiven(): boolean {
  const doc = page()
  return doc?.fullscreenEnabled === true && typeof doc.documentElement?.requestFullscreen === 'function'
}

/**
 * Asks the browser for the whole screen, and answers whether it was given. The request is made before this
 * returns. Refused (a browser gives the whole screen only in answer to a key or a click), or with no such thing
 * to ask for, the answer is false and the page stays in its window.
 */
export function askForScreen(): Promise<boolean> {
  const root = page()?.documentElement
  if (!root || !screenCouldBeGiven()) return Promise.resolve(false)
  try {
    return Promise.resolve(root.requestFullscreen({ navigationUI: 'hide' })).then(
      () => true,
      () => false,
    )
  } catch {
    return Promise.resolve(false)
  }
}

/**
 * Tells `listener` each time the page gets the whole screen or loses it, by whoever's doing: a command here, the
 * browser's own Esc, its own button. Returns the way to stop listening.
 */
export function onScreenChanged(listener: () => void): () => void {
  const doc = page()
  if (!doc) return () => {}
  doc.addEventListener('fullscreenchange', listener)
  return () => doc.removeEventListener('fullscreenchange', listener)
}

/* ------------------------------------------------------------ Escape on the whole screen */

/** The browser's lock on keys, which the page's own types do not know: Chromium has it, on a page served safely. */
interface KeyLock {
  lock(keys: readonly string[]): Promise<void>
  unlock(): void
}

function keyLock(): KeyLock | null {
  const lock = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { keyboard?: Partial<KeyLock> }).keyboard
  return typeof lock?.lock === 'function' && typeof lock.unlock === 'function' ? (lock as KeyLock) : null
}

/**
 * Keeps Escape for the page while it has the whole screen, and answers whether the browser agreed. On the whole
 * screen a browser takes Escape for itself and leaves; kept, a press of Escape is the app's key again (it puts a
 * tool down, clears the selection), and HOLDING it leaves the whole screen, which is the browser's own rule.
 * Where the browser has no such lock the answer is false, and Escape leaves the whole screen as it always did.
 */
export function keepEscape(): Promise<boolean> {
  const lock = keyLock()
  if (!lock) return Promise.resolve(false)
  try {
    return Promise.resolve(lock.lock(['Escape'])).then(
      () => true,
      () => false,
    )
  } catch {
    return Promise.resolve(false)
  }
}

/* Escape is the browser's again the moment the page leaves the whole screen, however it was left. */
onScreenChanged(() => {
  if (!onScreen()) keyLock()?.unlock()
})
