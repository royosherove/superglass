import { useEffect, useSyncExternalStore } from 'react'
import { leanDidNotCome } from '../commands/shellSwitch'
import { leanInUse } from '../store/shellChoice'

/**
 * The door of the simple UI's (UI-v2's) two lines of words, the top line and the place line. They live in one
 * folder, src/ui/lean, which is fetched when it is first wanted: a page in the classic UI downloads not one
 * byte of it. This file is the folder's one way in from the rest of the app, and it is in the first download
 * (src/ui/lean/firstPaint.test.ts holds both).
 *
 * The folder is asked for once in a page. Where the request failed the classic UI stays for the page's life
 * and says so (`leanDidNotCome`), and the next load tries again: a second try in the same page could bring
 * the folder's script without its sheet, since the built app notes every file it has asked for, a sheet whose
 * fetch failed among them, and asks for none a second time.
 *
 * THE LINES TAKE THE CLASSIC BARS' CELLS ONLY WHEN NO MENU OF A CLASSIC BAR IS OPEN. At a page's first switch
 * the folder is on its way for a moment (longer on a slow link), and the classic parts stand on in their cells:
 * a person may open a menu of the top bar, the strip or the status bar meanwhile, and a bar that leaves takes
 * its open menu with it. So where one is open as the folder comes, the lines are held back, and handed over
 * when it has closed. Whoever asked is told at once that the folder has come: only the handing waits.
 */

const folder = () => import('../ui/lean')

/** The two lines of words, the tool line, the foot line and the head of the sheet at the right, as the folder hands them over. */
type LeanLines = Pick<Awaited<ReturnType<typeof folder>>, 'TopLine' | 'PlaceLine' | 'ToolLine' | 'FootLine' | 'SheetHead'>

let lines: LeanLines | null = null
let asked: Promise<boolean> | null = null
const listeners = new Set<() => void>()

/**
 * A control of a classic bar whose own menu or list is open: the kit's mark on the control that opened it, inside
 * the top bar's, the strip's or the status bar's cell. (A part that is only unfolded names no list and is none.)
 */
const OPEN_FROM_A_CLASSIC_BAR = ['.app__top', '.app__strip', '.app__status'].map((cell) => `${cell} [aria-expanded="true"][aria-haspopup]:not([aria-haspopup="false"])`).join(', ')

const menuOfAClassicBarIsOpen = (): boolean => document.querySelector(OPEN_FROM_A_CLASSIC_BAR) !== null

/** Runs `then` now where no menu of a classic bar is open; else when the last one has closed, or left the page with its bar. */
function onceNoMenuIsOpen(then: () => void): void {
  if (!menuOfAClassicBarIsOpen()) {
    then()
    return
  }
  const watch = new MutationObserver(() => {
    if (menuOfAClassicBarIsOpen()) return
    watch.disconnect()
    then()
  })
  watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-expanded'] })
}

function arrived({ TopLine, PlaceLine, ToolLine, FootLine, SheetHead }: LeanLines): boolean {
  onceNoMenuIsOpen(() => {
    lines = { TopLine, PlaceLine, ToolLine, FootLine, SheetHead }
    for (const listener of [...listeners]) listener()
  })
  return true
}

/**
 * Asks for the folder, once in a page, and answers whether it came. Every ask that is answered "no", the first
 * and each later one, tells the switch's deed, which goes back to the classic UI where the simple one is in use.
 */
export function fetchLean(): Promise<boolean> {
  asked ??= folder().then(arrived, () => false)
  return asked.then((came) => {
    if (!came) leanDidNotCome()
    return came
  })
}

/** The page's start: where the simple UI is in use the folder is asked for now, ahead of everything else the start fetches. */
export function fetchLeanInUse(): void {
  if (leanInUse()) void fetchLean()
}

/** The ask as it stands: null until someone asked. It settles when the folder has come, or has not. */
export function leanAsked(): Promise<boolean> | null {
  return asked
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const linesNow = (): LeanLines | null => lines

/**
 * The two lines, for the app's shell: it asks for them the moment `wanted` is true, draws again when they have
 * come, and has them only while they are wanted, so that at the switch back the classic UI's parts stand at once.
 */
export function useLeanLines(wanted: boolean): LeanLines | null {
  useEffect(() => {
    if (wanted) void fetchLean()
  }, [wanted])
  const came = useSyncExternalStore(subscribe, linesNow, linesNow)
  return wanted ? came : null
}
