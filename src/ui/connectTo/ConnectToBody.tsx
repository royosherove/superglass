import { Search } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, UIEvent } from 'react'
import { flushSync } from 'react-dom'
import { onlySelectedNode } from '../../commands/context'
import type { ID } from '../../model/types'
import { besideOver, restBeside, showBesideSoon, viewStays } from '../../scene/stage/marked'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useShapesDoorStands } from '../chrome/leanStands'
import { Dialog, isImeKey, Kbd, TextField } from '../kit'
import type { TypedAhead } from '../kit'
import { stepIndex } from '../rail/library'
import { andMore } from '../../find/words'
import { ringedForTheRoom } from '../find/go'
import { pickRowId } from '../rail/pick'
import { PickList } from '../rail/PickList'
import { asked } from './asks'
import { choiceList, HANDS_ON } from './choices'
import type { ConnectChoice, Listing } from './choices'
import type { Ask } from './commands'
import { choosesNothing } from './words'
import './connectTo.css'

const nothing = (): void => {}
const close = (): void => useUI.getState().openDialog(null)
const NOTHING_LISTED: Listing = { index: { items: [] }, barred: new Map(), reasons: new Map() }
/** The dialog that something of this body stands in, as it lies on the page: what the stage is told hangs over it. */
const dialogOf = (inside: Element | null): Element | null => inside?.closest('[role="dialog"]') ?? null

/**
 * How long the list must have been on the screen before an Enter that follows no typed name counts, in ms: less
 * than a person needs to see a list and press a key. An Enter that comes sooner has seen nothing: it is the
 * press that asked for the dialog, made twice. A typed name says by itself what is meant, so Enter after
 * letters counts at once (as it does while the body is on its way, the kit's `TypingAhead`).
 */
const SEEN_AFTER = 300

/**
 * How many rows Page Up and Page Down move the highlight: what the list shows at a time, less one, so that the
 * row the highlight left is still in sight when the page has turned. One row where the list has no height.
 */
function pageOf(list: HTMLElement | null): number {
  const row = list?.querySelector<HTMLElement>('[data-pick]')
  const shown = list && row && row.offsetHeight > 0 ? Math.floor(list.clientHeight / row.offsetHeight) : 0
  return Math.max(1, shown - 1)
}

/** The keys of the dialog, said under the list: nothing here needs a key that is not on the screen. */
function Keys({ enter }: { enter: string }) {
  return (
    <div className="connect-to__keys">
      <span>
        <Kbd chord="ArrowUp" />
        <Kbd chord="ArrowDown" />
        Choose
      </span>
      <span>
        <Kbd chord="Enter" />
        {enter}
      </span>
      <span>
        <Kbd chord="Escape" />
        Close
      </span>
    </div>
  )
}

/**
 * A shape found by its name: a search field that keeps the keyboard, over a list of shapes of the open diagram.
 * It asks one of three things (./asks.ts): "Connect {name} to…", the shape to draw a connector to from the one in
 * hand, "Add a loop from {name} to…", the shape a loop from it goes to, or "Go to", the shape to highlight and
 * bring into view. Typing narrows the list and the highlight
 * goes to the best match; the arrows, the page keys, Home and End walk the shapes that can be chosen; Enter
 * chooses and closes; a click chooses too. Esc closes and nothing has changed. A shape that cannot be chosen (a
 * connector already leads to it from the one in hand, or the keyboard cannot reach it) is listed greyed and
 * says why.
 *
 * The list has ONE highlight, as the rail's lists have: the keys move it and so does the pointer, so the row
 * that is drawn highlighted is always the row Enter chooses. It is a SHAPE's, not a row's place: a live change
 * may put a row above it or take one, and Enter still chooses the shape the person chose. That shape wears the
 * hover's ring on the stage meanwhile: two rows that say the same words are told apart there.
 *
 * “Go to” ends in a row that names no shape, where the list that adds a shape can be opened (./asks.ts): it is
 * lit by itself where the typing finds nothing, the arrows reach it after the last shape, and Enter on it closes
 * this dialog and opens that list with what was typed. Nothing is added by that Enter.
 */
export default function ConnectToBody({ ask, typedAhead }: { ask: Ask; typedAhead?: TypedAhead }) {
  const doc = useDoc((s) => s.doc)
  // The shape that was in hand when the dialog opened to connect it or to lay a loop from it: for another one, close and select it.
  const [fromId] = useState<ID | null>(() => (ask === 'shapeByName' ? null : (onlySelectedNode()?.id ?? null)))
  const from = fromId ? doc.nodes[fromId] : undefined
  const listId = useId()
  // What was typed while this body was on its way is where the search begins (the kit's `TypingAhead`).
  const [query, setQuery] = useState(typedAhead?.text ?? '')
  // Read again whenever the drawing changes: a live change may add a shape, take one or join two.
  const adds = useShapesDoorStands()
  const phase = useUI((s) => s.phaseHolds?.phase)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- what the phase in hand calls a shape is read from the store
  const what = useMemo(() => asked(ask, doc, from, adds), [ask, doc, from, adds, phase])
  const list = useMemo(() => choiceList(what?.listing ?? NOTHING_LISTED, query, what?.handsOn), [what, query])
  // The shape the person highlighted, and whether the keys did it. Null until they do, and again when they
  // type: the best match has the highlight then, as it has where a live change took their shape or joined it.
  const [chosen, setChosen] = useState<{ id: ID; byKeys: boolean } | null>(null)
  const chosenAt = chosen ? list.rows.findIndex((row) => row.id === chosen.id) : -1
  const stillTheirs = chosen !== null && chosenAt >= 0 && chosenAt < list.walked
  const active = stillTheirs ? chosenAt : list.best
  /** The lit row hands what was typed on: it is no shape's. */
  const handsOn = active >= 0 && active === list.handsOn
  // Who moved the highlight last: the keys' row carries the accent mark and is kept in view.
  const keyboard = stillTheirs ? chosen.byKeys : true
  const [shownAt] = useState(() => performance.now())

  const listBox = useRef<HTMLDivElement>(null)
  /** Where the pointer last was over the list, so that the highlight can go with it when the list is scrolled under it. */
  const pointer = useRef<{ x: number; y: number } | null>(null)
  // A wheel says where the pointer is as a move does: a pointer that was at rest before the list came has not moved.
  const pointerIsAt = (e: { clientX: number; clientY: number }): void => {
    pointer.current = { x: e.clientX, y: e.clientY }
  }
  /** Where the list stood once the keys' row was in view: the scroll that reports it is not the person's. */
  const keysScroll = useRef<number | null>(null)
  // The list keeps the keys' row in view in an effect of its own, which, being a child's, has run before this one.
  useEffect(() => {
    if (keyboard) keysScroll.current = listBox.current?.scrollTop ?? null
  }, [list, active, keyboard])

  // The highlighted row's shape is marked on the stage for as long as the row is highlighted, and no longer.
  const marked = handsOn ? null : (list.rows[active]?.id ?? null)
  useEffect(() => useUI.getState().setHovered({ nodeId: marked }), [marked])
  // Not where going to the chosen shape left it ringed for the room: that ring is the going's to take off.
  useEffect(
    () => () => {
      if (ringedForTheRoom() === null) useUI.getState().setHovered({ nodeId: null })
    },
    [],
  )
  // Once the highlight has rested on the row, the camera brings its shape out from under this dialog, or onto
  // the stage, by its least move: none for a shape that is in view beside the dialog (scene/stage/marked.ts).
  // A view the person placed comes back when this dialog goes with nothing chosen.
  useEffect(() => (marked ? showBesideSoon(marked, () => dialogOf(listBox.current)) : undefined), [marked])
  useEffect(() => besideOver, [])

  const choose = (id: ID): void => {
    if (!what || !list.rows.some((row) => row.id === id && !row.disabled)) return
    // The view stays, and the chosen shape rests where its mark would have brought it, beside where this dialog
    // hung: an Enter that follows the name at once has not waited for the mark's move.
    viewStays()
    restBeside(id, dialogOf(listBox.current))
    close()
    what.choose(id)
  }

  /** The dialog goes with no shape chosen, and what was typed is the other list's: drawn gone first, so that list takes the keyboard from where this dialog gave it back. */
  const handOn = (): void => {
    flushSync(close)
    what?.handsOn?.open(query)
  }

  const pressEnter = (): void => {
    const row = list.rows[active]
    if (handsOn) handOn()
    else if (row) choose(row.id)
  }

  // An Enter typed while this body was on its way (the kit's `TypingAhead`) is pressed now that the list is made,
  // before anything is painted: where it chooses, the dialog is not seen at all.
  const enterWaits = useRef(typedAhead?.enter ?? false)
  useLayoutEffect(() => {
    if (!enterWaits.current) return
    // Once, at the first drawing: it waits no longer. It chooses a shape alone: the row that hands on waits for an Enter that has seen it.
    enterWaits.current = false
    if (!handsOn) pressEnter()
  })

  // A live change took the shape in hand: there is nothing left to ask about.
  const gone = !what
  useEffect(() => {
    if (gone) close()
  }, [gone])
  if (!what) return null

  /** The pointer is on a row. A greyed row takes no highlight: it stays on the last row that can be chosen. */
  const pointAt = (row: ConnectChoice | undefined): void => {
    if (row && !row.disabled) setChosen({ id: row.id, byKeys: false })
  }

  const search = (text: string): void => {
    setQuery(text)
    setChosen(null)
  }

  const byKeys = (row: ConnectChoice | undefined): void => {
    if (row) setChosen({ id: row.id, byKeys: true })
  }

  /** The arrow keys walk the rows that can be chosen, round their ends. */
  const walk = (step: number): void => byKeys(list.rows[stepIndex(list.walked, active, step)])

  /** Page Up and Page Down take the highlight a page on and stop at the ends: it is never left behind, out of sight. */
  const turnPage = (direction: 1 | -1): void => {
    if (active < 0) walk(direction)
    else byKeys(list.rows[Math.min(list.walked - 1, Math.max(0, active + direction * pageOf(listBox.current)))])
  }

  /** Home and End take the highlight to the first and the last row that can be chosen, as in the list of commands. */
  const goTo = (at: number): void => byKeys(at < list.walked ? list.rows[at] : undefined)

  /** True once Enter means the highlighted row: a name was typed, or the list has been on the screen long enough to be seen. */
  const enterMeansTheRow = (): boolean => query.trim() !== '' || performance.now() - shownAt >= SEEN_AFTER

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    // A key that an input method takes to compose a word (Enter picks its candidate) is not ours.
    if (isImeKey(e.nativeEvent) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'ArrowDown') walk(1)
    else if (e.key === 'ArrowUp') walk(-1)
    else if (e.key === 'PageDown' && !e.shiftKey) turnPage(1)
    else if (e.key === 'PageUp' && !e.shiftKey) turnPage(-1)
    // With Shift, Home and End select what was typed, as in any field.
    else if (e.key === 'Home' && !e.shiftKey) goTo(0)
    else if (e.key === 'End' && !e.shiftKey) goTo(list.walked - 1)
    else if (e.key === 'Enter') {
      // A held Enter is the press that asked for the dialog, still down; one that names nothing before the list
      // could be seen is that press made twice. Neither answers anything.
      if (!e.repeat && enterMeansTheRow()) pressEnter()
    } else return
    e.preventDefault()
  }

  // The wheel slides rows under a pointer that is standing still: the highlight goes with the pointer, as in the
  // list of commands, so that Enter never chooses a row that has been scrolled out of sight. (Not when the list
  // moved to keep the keys' row in view: then the keys decide.)
  const onScroll = (e: UIEvent<HTMLDivElement>): void => {
    const box = e.currentTarget
    const keys = keysScroll.current !== null && Math.abs(box.scrollTop - keysScroll.current) < 1
    keysScroll.current = null
    if (keys || !pointer.current) return
    const under = document.elementFromPoint(pointer.current.x, pointer.current.y)?.closest('[data-pick]')
    if (under && box.contains(under)) pointAt(list.rows.find((row) => row.id === under.getAttribute('data-pick')))
  }

  return (
    <Dialog
      open
      onClose={close}
      title={<span className="connect-to__title">{what.title}</span>}
      width={480}
      footer={<Keys enter={handsOn && what.handsOn ? what.handsOn.enter : what.enter} />}
      className="connect-to-dialog"
    >
      <div className="connect-to" data-connect-to="">
        <TextField
          icon={<Search />}
          value={query}
          onChange={search}
          onKeyDown={onKeyDown}
          placeholder={what.search}
          role="combobox"
          aria-label={what.search}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? pickRowId(listId, active) : undefined}
          autoComplete="off"
          spellCheck={false}
          data-autofocus=""
          data-connect-to-search=""
        />
        {/* Always on the page, so that what it comes to say is read out: empty, it takes no room (connectTo.css). */}
        <p className="connect-to__says" role="status">
          {list.taken?.barred ? choosesNothing(list.taken.barred, what.nothing, list.free > 0) : null}
        </p>
        {list.none && (
          <p className="connect-to__none" role="status">
            {what.none(query)}
          </p>
        )}
        {list.rows.length > 0 && (
          <div
            ref={listBox}
            className="connect-to__list"
            // A press on the list leaves the keyboard in the search field: the next key typed still narrows the list.
            onMouseDown={(e) => e.preventDefault()}
            onPointerMove={pointerIsAt}
            onWheel={pointerIsAt}
            onPointerLeave={() => {
              pointer.current = null
            }}
            onScroll={onScroll}
          >
            <PickList
              id={listId}
              aria-label={what.search}
              sections={list.sections}
              active={active}
              keyboard={keyboard}
              onHover={(at) => pointAt(list.rows[at])}
              onPress={nothing}
              onCarry={nothing}
              onPick={(entry) => (entry.id === HANDS_ON ? handOn() : choose(entry.id))}
            />
            {list.more > 0 && <p className="connect-to__more">{andMore(list.more)}</p>}
          </div>
        )}
      </div>
    </Dialog>
  )
}
