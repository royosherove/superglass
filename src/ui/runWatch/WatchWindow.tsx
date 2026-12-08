import { ChevronDown, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { KeyboardEvent, MouseEvent, RefObject } from 'react'
import { flushSync } from 'react-dom'
import { MOVE_WATCH, WATCH_FOLD, WATCH_KEYS, WATCH_KEYS_HERE, WATCH_SAYS, WATCH_WINDOW, watchTitle } from '../../factory/words/watch'
import { stageOnPage } from '../../scene/bridge'
import { useUI } from '../../store/uiStore'
import { Boundary } from '../Boundary'
import { FloatWindow, IconButton } from '../kit'
import type { WindowFrame } from '../kit'
import { useStageFrame } from '../phases/windowFrame'
import { watchGroups } from './groups'
import { watchRows } from './rows'
import type { WatchList } from './rows'
import { useStopFacts } from './useStopFacts'
import { foldWatch, hearsWatchInSight, pausedAtStop, placeWatch, putWatchAway, useWatchWindow, watchInSight } from './windowKept'
import './watchWindow.css'

/** The most the window's body is tall, of the stage's height: past it the body scrolls under a head that stays. */
const BODY_MOST = 0.6

/** What holds what the window says, and the keyboard while the window keeps its keys: the one box in the kit's body. */
type Rows = RefObject<HTMLDivElement | null>

/** One press of Arrow Down or Arrow Up scrolls the rows this far, in px: about two of their lines. */
const LINE = 40

/** The keys the rows keep beside the arrows: the rest of what the commands leave a control (`isWidget` of src/commands/registry.ts), but Space and Tab. */
const KEPT = new Set(['PageDown', 'PageUp', 'End', 'Home', 'Enter', 'Backspace', 'Delete'])

/** The keys that take the rows down; each has a twin that takes them up. */
const DOWN = new Set(['ArrowDown', 'PageDown', 'End'])

/** How far a key takes the rows: a line, a page, or all the way to the foot or the top; null where it scrolls nothing. */
function reachOf(event: KeyboardEvent): 'line' | 'page' | 'all' | null {
  const mod = event.metaKey || event.ctrlKey
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      // On a Mac's keyboard, which has no Page keys: Option with an arrow is a page, Cmd with an arrow the foot or the top.
      if (mod) return event.altKey ? null : 'all'
      return event.altKey ? 'page' : 'line'
    case 'PageDown':
    case 'PageUp':
      return 'page'
    case 'End':
    case 'Home':
      return 'all'
    default:
      return null
  }
}

/** The key's scroll, by hand: the key is prevented, so the px are these and nothing above the window scrolls in its place. The browser holds the box at its top and at its foot. */
function scrollByKey(box: HTMLElement, event: KeyboardEvent): void {
  const reach = reachOf(event)
  if (!reach) return
  const down = DOWN.has(event.key)
  if (reach === 'all') box.scrollTop = down ? box.scrollHeight : 0
  else box.scrollTop += (down ? 1 : -1) * (reach === 'line' ? LINE : Math.max(box.clientHeight - LINE, LINE))
}

/**
 * THE WINDOW KEEPS ITS KEYS. A key pressed while the keyboard is on the
 * rows, or on the box that scrolls them, is heard here on its way up, before the stage's and the commands'
 * listeners: there an arrow moves the selected shape, Delete removes it, Cmd with an arrow adds a shape and Tab
 * selects the next one. So:
 * - EVERY ARROW IS THE WINDOW'S, whatever is held (the commands keep no chord of Cmd or Option for a control),
 *   and with them the Page keys, Home, End, Return, Backspace and Delete: each scrolls the rows or does nothing,
 *   and goes no further.
 * - Tab goes no further either and is left to the browser, which moves the keyboard on: no shape is selected.
 * - Escape gives the keyboard back to the stage, as on every bar: the selection stays.
 * - Space is the stage's: held, the pointer pans the view. The stage leaves Space to whatever has the keyboard
 *   and a role, so it is handed on here as Observe's dock hands it on (src/ui/factory/observe/dock/Rows.tsx),
 *   and the stage lets go of the view when the key comes up. The rows are not paged by it.
 * - Every other key runs as from the page: P, Option+J, Cmd+K, Cmd+Z.
 * The keys of the head (the grip, the fold, the x) are the kit's and never come here.
 */
function keysOfRows(event: KeyboardEvent, rows: HTMLElement | null): void {
  const box = rows?.parentElement
  const on = event.target
  if (!box || !(on instanceof HTMLElement) || !box.contains(on)) return
  const arrow = event.key.startsWith('Arrow')
  if (!arrow && (event.metaKey || event.ctrlKey || event.altKey)) return
  if (event.key === ' ' || event.code === 'Space') {
    event.preventDefault()
    if (!event.repeat) useUI.getState().setPanHeld(true)
    return
  }
  const escape = event.key === 'Escape' && !event.shiftKey
  if (event.key !== 'Tab' && !arrow && !escape && !KEPT.has(event.key)) return
  event.stopPropagation()
  if (event.key === 'Tab') return
  event.preventDefault()
  if (escape) on.blur()
  else scrollByKey(box, event)
}

/**
 * FROM ONE STOP TO THE NEXT: the memory that the rows held the keyboard as the run went on. While it stands this
 * holds what lets it go; null where there is none. Kept by the part that outlives the window.
 */
type Again = RefObject<(() => void) | null>

/**
 * Lays that memory, and with it the one thing that lets it go while the window is away: a press of the pointer
 * anywhere on the page. A person who presses a shape while the run plays on has turned to the drawing: at the
 * next stop the arrow keys are the drawing's. What hears the press stands only while the memory does.
 */
function remember(again: Again): void {
  const forget = (): void => {
    window.removeEventListener('pointerdown', forget, true)
    again.current = null
  }
  window.addEventListener('pointerdown', forget, true)
  again.current = forget
}

/** The rows take the keyboard only from the stage: a thing that holds it by then keeps it. */
function takeFromTheStage(rows: Rows): void {
  if (document.activeElement === document.body) rows.current?.focus({ preventScroll: true })
}

/**
 * A PRESS OF THE POINTER ON THE WINDOW THAT PUTS THE KEYBOARD NOWHERE BY ITSELF GIVES IT TO THE ROWS:
 * on the head, which the kit takes for a move and marks as prevented (a press, a drag,
 * by any button), or on the bar of the box that scrolls. Left on the stage, the next arrow would move the
 * selected shape. From the stage alone: a field that is being typed in, the grip (whose arrows move the window),
 * a list or a button that holds the keyboard keeps it. A press on the fold or on the x is not prevented and is
 * not heard here.
 */
function pressOffTheRows(press: MouseEvent, rows: Rows): void {
  if (press.defaultPrevented || press.target === rows.current?.parentElement) takeFromTheStage(rows)
}

/**
 * THE WINDOW GOES BY ITSELF, AND THE KEYBOARD MAY BE INSIDE IT (on its grip, on its x, on its rows). The moment
 * the window is no longer in sight, before the page is drawn without it, the keyboard goes back to the stage as
 * a kit control gives it back: the grip then tells the place its arrows left, and no key falls on a control that
 * is gone. (Not as the window is taken off the page: React hears no event while it changes the page.)
 *
 * WHERE THE ROWS HELD THE KEYBOARD AS THE RUN WENT ON, THEY TAKE IT AGAIN AT THE NEXT STOP:
 * a person who scrolls the rows, plays on and scrolls again moves no shape by the second arrow.
 * It is the one time the window takes the keyboard by itself: only where a person had put it on the rows (by a
 * press on any part of the window that leaves it standing, or by keys), and only from the stage
 * (`takeFromTheStage`). The window is in sight again either
 * as a new part of the page (the run played to its next stop) or without ever leaving it (the run went to its
 * next pause at once: the stop is written a moment after the run).
 */
function useKeyboardGivenBack(rows: Rows, again: Again): void {
  useEffect(() => {
    const inSightAgain = (): void => {
      const forget = again.current
      forget?.()
      if (forget) takeFromTheStage(rows)
    }
    inSightAgain()
    return hearsWatchInSight(() => {
      if (watchInSight()) {
        inSightAgain()
        return
      }
      const held = document.activeElement
      if (!(held instanceof HTMLElement) || !held.closest('.watch-window')) return
      if (!pausedAtStop() && rows.current?.contains(held)) remember(again)
      held.blur()
    })
  }, [rows, again])
}

/**
 * THE FOLD: the one control in the window's head beside its x. THE SAME ELEMENT whole and folded, so the keyboard
 * stays on it through a key's press; its empty `title` keeps the head's tooltip off it, as the kit does for its x.
 *
 * A PRESS BY THE POINTER LEAVES THE KEYBOARD ON THE ROWS: the kit gives the keyboard of
 * a control the pointer pressed back to the stage, where the next arrow would move the selected shape. The
 * window is drawn at once, so that the rows are on the page as the press ends (folded at a stop with no piece of
 * work to name it held none). A key's press says no pointer (`detail` 0) and the control keeps the keyboard.
 */
function Fold({ folded, rows }: { folded: boolean; rows: Rows }) {
  return (
    <IconButton
      className="watch-window__fold"
      icon={folded ? <ChevronRight /> : <ChevronDown />}
      label={folded ? WATCH_FOLD.unfold : WATCH_FOLD.fold}
      aria-expanded={!folded}
      size="sm"
      tooltipSide="bottom"
      title=""
      onClick={(press) => {
        flushSync(() => foldWatch(!folded))
        if (press.detail > 0) rows.current?.focus({ preventScroll: true })
      }}
    />
  )
}

function Shown({ list, frame, within, again }: { list: WatchList; frame: WindowFrame; within: () => WindowFrame | null; again: Again }) {
  const at = useWatchWindow((s) => s.at)
  const folded = useWatchWindow((s) => s.folded)
  const stage = stageOnPage()
  const rows = useRef<HTMLDivElement>(null)
  useKeyboardGivenBack(rows, again)
  const work = list.head.work === '' ? null : <span className="watch-window__work">{list.head.work}</span>
  // Whole: every row under the name of what it is about. Folded: the piece of work, or nothing where the run lists none.
  // The first name, whichever group it is, carries the window's own line of its keys: the sheet shows it on that name's line while the rows hold the keyboard.
  const says = folded
    ? work
    : watchGroups(list.rows).map((group, nth) => (
        <section key={group.id} className="watch-group" aria-label={group.name}>
          <span className="watch-group__name" data-keys-here={nth === 0 ? WATCH_KEYS_HERE : undefined}>
            {group.name}
          </span>
          {group.rows.map((row, index) => (
            <span key={`${row.id}-${index}`} className="watch-group__row">
              {row.words}
            </span>
          ))}
        </section>
      ))
  return (
    // The seat stands in the frame's top left corner and goes with it; the page's overlay begins at the stage's corner, from which the frame's box is counted.
    <div className="watch-seat" style={{ left: frame.box.x, top: frame.box.y }}>
      <FloatWindow
        className="watch-window"
        title={watchTitle(list.head.shape)}
        data-folded={folded ? '' : undefined}
        head={
          // Whole: the piece of work, then the fold. Folded: the fold alone, so the head is one line whatever the names are.
          <div className="watch-window__held">
            {!folded && work}
            <Fold folded={folded} rows={rows} />
          </div>
        }
        closeLabel={WATCH_WINDOW.away.title}
        onClose={putWatchAway}
        bodyMost={stage ? Math.round(stage.height * BODY_MOST) : undefined}
        moveTitle={MOVE_WATCH}
        at={at}
        onPlace={placeWatch}
        within={within}
        onKeyDown={(event) => keysOfRows(event, rows.current)}
        onMouseDown={(press) => pressOffTheRows(press, rows)}
      >
        {/* THE SAME ELEMENT whole and folded: Tab stops at it, and a press on any line of the window puts the keyboard on it. Where the window holds nothing it is not laid. */}
        {says && (
          <div ref={rows} className="watch-window__rows" tabIndex={0} role="group" aria-label={WATCH_SAYS} data-status-hint={WATCH_KEYS}>
            {says}
          </div>
        )}
      </FloatWindow>
    </div>
  )
}

/** Nothing tells that the page's frame is another: it is asked (below), and watched by the phases' clock. */
const nothingTells = (): (() => void) => () => {}

/**
 * The window of the stop the run stands at, in its frame: the stage's free part, looked at again for as long as
 * the window is on the page (the phases' window's own frame and clock). THE FRAME THE SEAT IS LAID BY is read
 * from the page as the window is drawn AND ASKED AGAIN ONCE IT IS DRAWN (React's own second look at a reading
 * that may have turned meanwhile): a card may come back in the very drawing the window comes in (the card of the
 * piece of work as presenting ends), and the watch would never see a change it did not live through. After that
 * the watch hands another function whenever the frame is another. Read as text, so that the same frame is the
 * same answer.
 */
function AtStop({ again }: { again: Again }) {
  const facts = useStopFacts()
  const within = useStageFrame(true)
  const laid = useSyncExternalStore(nothingTells, () => JSON.stringify(within()))
  const frame = useMemo((): WindowFrame | null => JSON.parse(laid), [laid])
  return facts && frame ? <Shown list={watchRows(facts)} frame={frame} within={within} again={again} /> : null
}

/**
 * The watch window of a paused breakpoint (as a debugger's watch window, for the shape a run stands at):
 * with a run stopped at a breakpoint, a window that STAYS
 * and says everything the run has there: every row of the stop's list (./rows.ts), each under the name of what
 * it is about (./groups.ts). It is the kit's one window: a head a person drags, an x, a grip the arrow keys move.
 *
 * It comes when a person asks for it ("Watch this stop", ./commands.ts) and from then by itself at every stop,
 * until its x puts it away; between two stops, while the run plays, it is not on the page. Never in Basic, with
 * the interface hidden, before a room or in a picture. Its first place is the top left corner of its frame; it
 * never moves by itself for a shape, and nothing on the stage steps for it (`watch-window` of
 * src/stageRoom/ranks.ts). Whether it is wanted and where a person put it is kept in this browser
 * (./windowKept.ts). The hover at the stop's sign (./WatchHover.tsx) comes with the window up too.
 *
 * IT FOLDS, BY A PERSON'S PRESS AND NEVER BY ITSELF: where the stopped shape stands in
 * the middle of a small frame the window lies on it and no drag clears it. Folded by the control in its head it
 * is one line of head (its name, the control, the x) and one line under it (the piece of work), at the same
 * corner and width; the same control brings every row back. Folded it is still in sight for its two commands,
 * and it is no move.
 *
 * IT KEEPS ITS KEYS: a press on any line of it, Tab from its x, and from
 * the stage a press or a drag on its head or on the bar of its body (`pressOffTheRows`) put the keyboard on its
 * rows, and there the arrow keys scroll the window and move no shape (`keysOfRows`); a ring inside its body, one
 * line of words on the window's own first line and the status bar say so (./watchWindow.css; `WATCH_KEYS_HERE`,
 * `WATCH_KEYS`). Escape gives the keyboard back to the stage, Tab leaves the window.
 */
export function WatchWindow() {
  // ONE boolean: the part is drawn again when the answer turns and not at every move of the playhead, so a window that is wanted costs a playing run nothing.
  const inSight = useSyncExternalStore(hearsWatchInSight, watchInSight)
  // Kept here, where the window's going does not take it; what lets the memory go leaves the page with this part.
  const again: Again = useRef(null)
  useEffect(() => () => again.current?.(), [again])
  return <Boundary name="The watch window">{inSight && <AtStop again={again} />}</Boundary>
}
